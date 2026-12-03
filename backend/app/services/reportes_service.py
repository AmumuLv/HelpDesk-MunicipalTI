"""Datos y presentación de informes: filas completas, filtros comunes y alcance explícito."""
from __future__ import annotations

from collections import defaultdict
from datetime import date, datetime
from typing import Any

from app.core.audit import accion_legible, consulta_movimientos, movimiento_visible
from app.core.db import get_db
from app.core.errors import Validacion
from app.core.ids import id_requerido
from app.core.time import business_tz, local_date
from app.domain.constants import ESTADOS_CERRADOS
from app.services import analitica_service, excel_service, inventario_service, pdf_service, ticket_service
from starlette.concurrency import run_in_threadpool


async def preparar_filtros(tipo: str, originales: dict[str, Any]) -> dict[str, Any]:
    filtros = {k: v for k, v in originales.items() if v not in (None, '', [], {})}
    for campo in ('desde', 'hasta', 'fecha_desde', 'fecha_hasta'):
        if campo in filtros:
            try:
                valor = filtros[campo]
                filtros[campo] = valor if isinstance(valor, date) else date.fromisoformat(valor)
            except (ValueError, TypeError):
                raise Validacion('Las fechas del reporte no son válidas.')
    desde = filtros.get('fecha_desde') or filtros.get('desde')
    hasta = filtros.get('fecha_hasta') or filtros.get('hasta')
    if desde and hasta and hasta < desde:
        raise Validacion('La fecha final debe ser igual o posterior a la inicial.')
    for campo in (
        'zona_id', 'oficina_id', 'tecnico_id', 'activo_id', 'responsable_id', 'usuario_id',
        'campana_id', 'equipo_id', 'conjunto_id', 'afectado_id', 'reportante_id',
        'cerrado_por_id', 'participante_id', 'solucion_por_id', 'historial_usuario_id',
    ):
        if campo in filtros:
            valor_id = filtros[campo]
            etiqueta_id = campo.removesuffix('_id')
            if isinstance(valor_id, list):
                filtros[campo] = [id_requerido(item, etiqueta_id) for item in valor_id]
            else:
                filtros[campo] = id_requerido(valor_id, etiqueta_id)
    if tipo in {'tickets', 'analitica', 'carga_equipo'}:
        for campo in ('estado', 'prioridad', 'categoria', 'origen', 'alcance', 'reporte_para'):
            valor = filtros.get(campo)
            if valor is not None and not (isinstance(valor, str) or (
                isinstance(valor, list) and all(isinstance(item, str) for item in valor)
            )):
                raise Validacion(f'El filtro de {campo} debe ser texto o una lista de textos.')
    if tipo == 'tickets':
        if filtros.get('fecha_por', 'creacion') not in ('creacion', 'cierre'):
            raise Validacion('Elige fecha de creación o de cierre para los tickets.')
        filtros['fecha_desde'], filtros['fecha_hasta'] = desde, hasta
        for campo in ('estado', 'prioridad', 'categoria', 'origen', 'alcance', 'reporte_para'):
            if isinstance(filtros.get(campo), str):
                filtros[campo] = [filtros[campo]]
    elif tipo in {'analitica', 'carga_equipo', 'auditoria'}:
        filtros['desde'], filtros['hasta'] = desde, hasta
        if tipo != 'auditoria' and bool(desde) != bool(hasta):
            raise Validacion('Indica las dos fechas del periodo.')
    db = get_db()
    zona = await db['zonas'].find_one({'_id': filtros['zona_id']}) if filtros.get('zona_id') else None
    oficina = await db['oficinas'].find_one({'_id': filtros['oficina_id']}) if filtros.get('oficina_id') else None
    if filtros.get('zona_id') and not zona:
        raise Validacion('La zona seleccionada ya no existe.')
    if filtros.get('oficina_id') and not oficina:
        raise Validacion('La oficina seleccionada ya no existe.')
    if zona and oficina and oficina.get('zona_id') != zona['_id']:
        raise Validacion('La oficina no pertenece a la zona seleccionada.')
    if zona:
        filtros['_zona_nombre'] = zona['nombre']
    if oficina:
        filtros['_oficina_nombre'] = oficina['nombre']
    persona_id = filtros.get('usuario_id') or filtros.get('responsable_id')
    if persona_id:
        persona = await db['usuarios'].find_one({'_id': persona_id}, {'nombre': 1})
        if persona and persona.get('nombre'):
            filtros['_usuario_nombre'] = persona['nombre']
    return filtros


def valor_excel(valor: Any) -> Any:
    if isinstance(valor, datetime):
        return valor.astimezone(business_tz()).replace(tzinfo=None)
    return valor


def texto_filtros(filtros: dict[str, Any], *, inventario: bool = False) -> str:
    partes = []
    desde = filtros.get('fecha_desde') or filtros.get('desde')
    hasta = filtros.get('fecha_hasta') or filtros.get('hasta')
    if inventario:
        partes.append(f'Situación actual al {local_date():%d/%m/%Y}')
    elif desde or hasta:
        partes.append(f"Periodo: {desde.strftime('%d/%m/%Y') if desde else 'sin inicio'} al {hasta.strftime('%d/%m/%Y') if hasta else 'sin fin'}")
    else:
        partes.append('Todo el historial' if not filtros.get('periodo') else f"Periodo: {filtros['periodo']}")
    partes.append(f"Zona: {filtros.get('_zona_nombre') or 'todas'}")
    partes.append(f"Oficina: {filtros.get('_oficina_nombre') or 'todas'}")
    if filtros.get('_usuario_nombre'):
        partes.append(f"Usuario: {filtros['_usuario_nombre']}")
    if filtros.get('fecha_por') == 'cierre':
        partes.append('Fecha de cierre')
    if filtros.get('solo_abiertos'):
        partes.append('Solo abiertos')
    if filtros.get('sla'):
        etiquetas_sla = {
            'vencido': 'SLA vencido',
            'riesgo': 'SLA por vencer',
            'en_tiempo': 'SLA en plazo',
            'incumplido': 'Incumplió SLA',
        }
        partes.append(etiquetas_sla.get(str(filtros['sla']), f"SLA: {filtros['sla']}"))
    if filtros.get('falla_fisica_confirmada'):
        partes.append('Solo falla física confirmada')
    if filtros.get('alcance'):
        etiquetas_alc = {
            'equipo': 'Equipo específico',
            'conjunto': 'Conjunto / PC',
            'programa': 'Programa / sistema',
            'servicio': 'Servicio general',
            'pendiente': 'Por definir',
        }
        val_alc = filtros['alcance']
        lista_alc = val_alc if isinstance(val_alc, list) else [val_alc]
        partes.append(f"Alcance: {', '.join(etiquetas_alc.get(a, a) for a in lista_alc)}")
    if filtros.get('tipo_activo'):
        partes.append(f"Tipo de equipo: {filtros['tipo_activo']}")
    if filtros.get('sistema_afectado'):
        partes.append(f"Sistema: {filtros['sistema_afectado']}")
    if filtros.get('origen'):
        etiquetas_orig = {
            'usuario': 'Usuario',
            'usuario_por_companero': 'Por compañero',
            'tecnico': 'Técnico TI',
            'administrador': 'Administrador TI',
            'automatico': 'Automático',
        }
        val_or = filtros['origen']
        lista_or = val_or if isinstance(val_or, list) else [val_or]
        partes.append(f"Origen: {', '.join(etiquetas_orig.get(o, o) for o in lista_or)}")
    if filtros.get('diagnostico') == 'con':
        partes.append('Con diagnóstico')
    elif filtros.get('diagnostico') == 'sin':
        partes.append('Sin diagnóstico')
    if filtros.get('con_valoracion'):
        partes.append('Solo con valoración')
    for campo, etiqueta in (('estado', 'Estado'), ('prioridad', 'Prioridad'), ('categoria', 'Categoría'), ('tipo', 'Tipo'), ('propiedad', 'Propiedad'), ('accion', 'Acción')):
        if filtros.get(campo):
            valor = filtros[campo]
            texto = ', '.join(valor) if isinstance(valor, list) else valor
            if campo == 'categoria':
                texto = texto.replace('__sin_categoria__', 'Sin clasificar')
            partes.append(f"{etiqueta}: {texto}")
    if filtros.get('calidad_datos') == 'completos':
        partes.append('Solo datos completos')
    elif filtros.get('calidad_datos') == 'incompletos' or filtros.get('solo_faltantes'):
        partes.append('Solo datos incompletos')
    if filtros.get('solo_con_tickets_abiertos'):
        partes.append('Solo con tickets abiertos')
    if filtros.get('tiene_tickets') == 'con':
        partes.append('Con historial de tickets')
    elif filtros.get('tiene_tickets') == 'sin':
        partes.append('Sin historial de tickets')
    if filtros.get('alcance_conjunto') == 'agrupados':
        partes.append('Solo en conjunto')
    elif filtros.get('alcance_conjunto') == 'independientes':
        partes.append('Solo equipos sueltos')
    if filtros.get('solo_uso_comun'):
        partes.append('Solo uso compartido')
    elif filtros.get('tiene_responsable') == 'con':
        partes.append('Con responsable')
    elif filtros.get('tiene_responsable') == 'sin':
        partes.append('Sin responsable')
    for clave_c, nombre_c in (
        ('tiene_patrimonial', 'código patrimonial'),
        ('tiene_mac', 'MAC'),
        ('tiene_ip', 'IP'),
        ('tiene_marca_modelo', 'marca/modelo'),
        ('tiene_nombre_equipo', 'nombre de equipo'),
    ):
        if filtros.get(clave_c) == 'con':
            partes.append(f'Con {nombre_c}')
        elif filtros.get(clave_c) == 'sin':
            partes.append(f'Sin {nombre_c}')
    if filtros.get('campo_faltante'):
        etiquetas_faltante = {
            'codigo_patrimonial': 'Sin código patrimonial',
            'direccion_mac': 'Sin MAC',
            'direccion_ip': 'Sin IP',
            'marca_modelo': 'Sin marca/modelo',
            'nombre_equipo': 'Sin nombre de equipo',
            'responsable_nombre': 'Sin responsable',
        }
        partes.append(etiquetas_faltante.get(filtros['campo_faltante'], f"Falta: {filtros['campo_faltante']}"))
    return ' · '.join(partes)


def archivo_tabular(filas: list[dict[str, Any]], columnas: list[str], formato: str, nombre: str) -> bytes:
    if formato == 'csv':
        fechas = [{k: v.strftime('%d/%m/%Y %H:%M') if isinstance(v, datetime) else v.strftime('%d/%m/%Y') if isinstance(v, date) else v for k, v in fila.items()} for fila in filas]
        return excel_service.a_csv(fechas, columnas)
    return excel_service.escribir_tablas({nombre: filas}, {nombre: columnas})


def _columnas_tickets_por_enfoque(filtros: dict[str, Any], *, incluir_notas: bool = False) -> list[str]:
    """Adapta las columnas de Excel/CSV según el enfoque del reporte de tickets sin perder información."""
    alcance = filtros.get('alcance')
    alcances = alcance if isinstance(alcance, list) else ([alcance] if alcance else [])
    es_programa = bool(filtros.get('sistema_afectado')) or (
        bool(alcances) and all(a in {'programa', 'servicio'} for a in alcances)
    )
    es_hardware = bool(
        filtros.get('falla_fisica_confirmada')
        or filtros.get('activo_id')
        or filtros.get('tipo_activo')
        or filtros.get('conjunto_id')
        or (bool(alcances) and all(a in {'equipo', 'conjunto'} for a in alcances))
    )
    inicio = ['Ticket', 'Asunto', 'Zona', 'Oficina']
    bloque_contexto = (
        ['Alcance', 'Sistema afectado']
        if es_programa
        else ['Tipo de equipo', 'Equipo', 'Código patrimonial', 'Conjunto', 'Falla física']
        if es_hardware
        else ['Alcance', 'Tipo de equipo', 'Equipo', 'Código patrimonial', 'Conjunto', 'Sistema afectado', 'Falla física']
    )
    cierre = [
        'Estado', 'Prioridad', 'Categoría', 'Origen', 'Problema',
        'Diagnóstico', 'Solución aplicada',
        'Persona afectada', 'Reportado por', 'Técnico', 'Creado', 'Cerrado',
        'Resolución', 'Resolución (min)', 'Reaperturas', 'Incumplió SLA', 'Satisfacción (1–5)',
    ]
    columnas = inicio + bloque_contexto + cierre
    if incluir_notas:
        columnas.append('Notas internas')
    return columnas


async def tickets(filtros: dict[str, Any], formato: str, usuario: dict[str, Any], *, incluir_notas: bool = False) -> bytes:
    db = get_db()
    items = await ticket_service.exportar_documentos(filtros, usuario=usuario)
    ids = list({i['activo_id'] for i in items if i.get('activo_id')})
    equipos = {e['_id']: e for e in await db['activos'].find({'_id': {'$in': ids}}, {'tipo': 1, 'nombre_equipo': 1, 'codigo_patrimonial': 1, 'marca': 1, 'modelo': 1}).to_list(None)} if ids else {}
    notas: dict[Any, list[str]] = defaultdict(list)
    if incluir_notas:
        for nota in await db['notas_internas'].find({'ticket_id': {'$in': [i['_id'] for i in items]}}).sort('creado_en', 1).to_list(None):
            notas[nota['ticket_id']].append(f"{pdf_service._formatear_fecha(nota.get('creado_en'))} · {nota.get('autor_nombre') or 'TI'}: {nota.get('cuerpo') or ''}")
    etiquetas_alcance = {
        'equipo': 'Equipo específico', 'conjunto': 'Conjunto / PC',
        'programa': 'Programa / sistema', 'servicio': 'Servicio general', 'pendiente': 'Por definir',
    }
    etiquetas_origen = {
        'usuario': 'Usuario', 'usuario_por_companero': 'Por compañero',
        'tecnico': 'Técnico TI', 'administrador': 'Administrador TI', 'automatico': 'Automático',
    }
    filas = []
    for i in items:
        equipo = equipos.get(i.get('activo_id'), {})
        alcance_cod = i.get('alcance_incidencia') or ('equipo' if i.get('activo_id') else 'conjunto' if i.get('conjunto_id') else 'pendiente')
        tipo_eq = i.get('activo_tipo') or equipo.get('tipo')
        nombre_eq = i.get('activo_nombre') or equipo.get('nombre_equipo')
        patrimonio = equipo.get('codigo_patrimonial') or i.get('activo_codigo_patrimonial')
        sistema = i.get('sistema_afectado')
        diag = i.get('diagnostico_causa') or 'Sin registrar'
        sol = i.get('nota_resolucion') or i.get('solucion') or 'Sin registrar'
        fila = {
            'Ticket': i.get('codigo'), 'Asunto': i.get('asunto'),
            'Zona': i.get('zona_nombre') or 'Sin zona', 'Oficina': i.get('oficina_nombre') or 'Sin oficina',
            'Alcance': etiquetas_alcance.get(alcance_cod, alcance_cod),
            'Sistema afectado': sistema or '—',
            'Falla física': 'Sí' if i.get('falla_fisica_confirmada') else 'No',
            'Tipo de equipo': tipo_eq or '—',
            'Equipo': nombre_eq or '—',
            'Código patrimonial': patrimonio or '—',
            'Conjunto': i.get('conjunto_nombre') or '—',
            'Estado': pdf_service.ETIQUETAS_ESTADO.get(i.get('estado'), i.get('estado')),
            'Prioridad': pdf_service.ETIQUETAS_PRIORIDAD.get(i.get('prioridad'), i.get('prioridad')),
            'Categoría': i.get('categoria') or 'Sin clasificar',
            'Origen': etiquetas_origen.get(i.get('origen') or '', i.get('origen') or '—'),
            'Problema': i.get('tipo_problema') or 'Sin especificar',
            'Diagnóstico': diag,
            'Solución aplicada': sol,
            'Persona afectada': i.get('afectado_nombre') or 'No indicada',
            'Reportado por': i.get('reportante_nombre') or 'No indicado',
            'Técnico': i.get('tecnico_nombre') or 'Sin asignar',
            'Creado': valor_excel(i.get('creado_en')),
            'Cerrado': valor_excel(i.get('cerrado_en') or i.get('resuelto_en')) if i.get('estado') in ESTADOS_CERRADOS else None,
            'Resolución': pdf_service._formatear_minutos(i.get('tiempo_resolucion_min')),
            'Resolución (min)': i.get('tiempo_resolucion_min'),
            'Reaperturas': i.get('veces_reabierto') or 0,
            'Incumplió SLA': 'Sí' if i.get('sla_incumplido') else 'No',
            'Satisfacción (1–5)': i.get('satisfaccion'),
            '_contexto_pdf': (
                f"{etiquetas_alcance.get(alcance_cod, alcance_cod)}\nSistema: {sistema}"
                if alcance_cod in {'programa', 'servicio'} or (sistema and not nombre_eq and not tipo_eq)
                else (
                    f"{tipo_eq or 'Equipo'}\n{nombre_eq or 'Sin nombre'}"
                    + (f"\nPatrimonio: {patrimonio}" if patrimonio else '')
                    + ('\n[Falla física]' if i.get('falla_fisica_confirmada') else '')
                )
            ),
            '_estado_pdf': (
                f"{pdf_service.ETIQUETAS_ESTADO.get(i.get('estado'), i.get('estado'))}\n{pdf_service.ETIQUETAS_PRIORIDAD.get(i.get('prioridad'), i.get('prioridad'))}"
                + ('\nSLA vencido' if i.get('sla_incumplido') else '')
                + (f"\nValoración: {i.get('satisfaccion')}/5" if isinstance(i.get('satisfaccion'), (int, float)) else '')
            ),
        }
        if incluir_notas:
            fila['Notas internas'] = '\n'.join(notas[i['_id']])
        filas.append(fila)
    columnas = _columnas_tickets_por_enfoque(filtros, incluir_notas=incluir_notas)
    total = len(items)
    cerrados = sum(i.get('estado') in ESTADOS_CERRADOS for i in items)
    abiertos = total - cerrados
    sla_vencidos = sum(bool(i.get('sla_incumplido')) for i in items)
    cumplimiento_sla = f'{round(((total - sla_vencidos) / total) * 100)}%' if total else '—'
    valoraciones = [i['satisfaccion'] for i in items if isinstance(i.get('satisfaccion'), (int, float))]
    satisfaccion_media = f'{sum(valoraciones) / len(valoraciones):.1f} / 5' if valoraciones else 'Sin valoraciones'
    if formato == 'csv':
        return await run_in_threadpool(archivo_tabular, filas, columnas, formato, 'Tickets')
    if formato == 'excel':
        resumen_filas = [
            {'Indicador': 'Total de tickets', 'Valor': total, 'Detalle': texto_filtros(filtros)},
            {'Indicador': 'Cerrados', 'Valor': cerrados, 'Detalle': f'{round((cerrados / total) * 100)}% del total' if total else '0%'},
            {'Indicador': 'Abiertos', 'Valor': abiertos, 'Detalle': f'{round((abiertos / total) * 100)}% del total' if total else '0%'},
            {'Indicador': 'Cumplimiento SLA', 'Valor': cumplimiento_sla, 'Detalle': f'{sla_vencidos} ticket(s) fuera de plazo'},
            {'Indicador': 'Satisfacción promedio', 'Valor': satisfaccion_media, 'Detalle': f'{len(valoraciones)} encuesta(s) respondida(s)'},
        ]
        hojas = {'Tickets': filas, 'Resumen': resumen_filas}
        titulos = {'Tickets': columnas, 'Resumen': ['Indicador', 'Valor', 'Detalle']}
        return await run_in_threadpool(excel_service.escribir_tablas, hojas, titulos)
    tablas = [{
        'titulo': 'Detalle completo de tickets',
        'cabeceras': ['Ticket / asunto', 'Equipo / contexto', 'Zona / oficina', 'Persona / técnico', 'Estado / prioridad', 'Fechas', 'Tiempo'],
        'anchos': [20, 19, 16, 15, 11, 11, 8],
        'filas': [[f"{f['Ticket']}\n{f['Asunto']}", f['_contexto_pdf'], f"{f['Zona']}\n{f['Oficina']}", f"{f['Persona afectada']}\nTI: {f['Técnico']}", f['_estado_pdf'], f"Alta: {pdf_service._formatear_fecha(f['Creado']).split(' ')[0]}\nCierre: {pdf_service._formatear_fecha(f['Cerrado']).split(' ')[0]}", f['Resolución']] for f in filas],
        'vacio': 'No hay tickets que cumplan los filtros.',
    }]
    if incluir_notas:
        tablas.append({'titulo': 'Notas internas · uso exclusivo del equipo TI', 'cabeceras': ['Ticket', 'Notas'], 'anchos': [20, 80],
                       'filas': [[f['Ticket'], f['Notas internas']] for f in filas if f['Notas internas']]})
    return await pdf_service.informe_consolidado(titulo='Informe de tickets', subtitulo=('Casos cerrados en el periodo indicado' if filtros.get('fecha_por') == 'cierre' else 'Casos creados en el periodo indicado'),
        kpis=[('Total de tickets', total), ('Cerrados', cerrados), ('Abiertos', abiertos), ('Cumplimiento SLA', cumplimiento_sla)],
        tablas=tablas, filtros_texto=texto_filtros(filtros), generado_por=usuario.get('nombre', ''))


def _campos_inventario_por_tipo(tipo: str | None) -> list[tuple[str, str]]:
    base = [
        ('Zona', 'zona_nombre'), ('Oficina', 'oficina_nombre'), ('Conjunto', 'conjunto_nombre'),
        ('Tipo de equipo', 'tipo'), ('Equipo', 'nombre_equipo'), ('Código patrimonial', 'codigo_patrimonial'),
        ('Marca', 'marca'), ('Modelo', 'modelo'), ('Estado', 'estado'), ('Responsable', 'responsable_nombre'),
    ]
    cierre = [('Propiedad', 'propiedad'), ('Datos completos (%)', 'completitud'), ('Datos faltantes', 'faltantes')]
    t = (tipo or '').strip().lower()
    if not t:
        return base + [
            ('Procesador', 'procesador'), ('RAM', 'memoria_ram'), ('Almacenamiento', 'almacenamiento'),
            ('IP', 'direccion_ip'), ('MAC', 'direccion_mac'),
        ] + cierre
    if any(k in t for k in ('cpu', 'laptop', 'notebook', 'all in one', 'all-in-one', 'aio', 'servidor', 'server', 'pc', 'computadora')):
        return base + [
            ('Procesador', 'procesador'), ('RAM', 'memoria_ram'), ('Almacenamiento', 'almacenamiento'),
            ('IP', 'direccion_ip'), ('MAC', 'direccion_mac'),
        ] + cierre
    if any(k in t for k in ('monitor', 'pantalla', 'televisor', 'tv', 'proyector')):
        return base + [('Tamaño pantalla', 'tamano_pantalla')] + cierre
    if any(k in t for k in ('impresora', 'escaner', 'escáner', 'scanner', 'multifuncional', 'router', 'switch', 'access point', 'ap', 'camara', 'cámara', 'telefono', 'teléfono', 'biometrico', 'biométrico', 'reloj', 'nas', 'plotter', 'fotocopiadora')):
        return base + [('IP', 'direccion_ip'), ('MAC', 'direccion_mac')] + cierre
    return base + cierre


async def inventario(filtros: dict[str, Any], formato: str, usuario: dict[str, Any]) -> bytes:
    items = await inventario_service.listar_todos_para_reporte(filtros)
    if formato == 'pdf':
        return await pdf_service.inventario(
            items,
            generado_por=usuario.get('nombre', ''),
            filtros_texto=texto_filtros(filtros, inventario=True),
            tipo_equipo=filtros.get('tipo'),
        )
    campos = _campos_inventario_por_tipo(filtros.get('tipo'))
    columnas = [etiqueta for etiqueta, _ in campos]
    filas = [{etiqueta: i.get(campo) for etiqueta, campo in campos} for i in items]
    for f in filas:
        f['Zona'] = f['Zona'] or 'Sin zona'
        f['Oficina'] = f['Oficina'] or 'Sin oficina'
        f['Responsable'] = f['Responsable'] or 'Uso común'
    if formato == 'csv':
        return await run_in_threadpool(archivo_tabular, filas, columnas, formato, 'Inventario')
    hojas: dict[str, list[dict[str, Any]]] = {}
    for fila in filas:
        hojas.setdefault(fila['Zona'], []).append(fila)
    if not hojas:
        hojas['Inventario'] = []
    return await run_in_threadpool(excel_service.escribir_tablas, hojas, {nombre: columnas for nombre in hojas})


async def carga_equipo(filtros: dict[str, Any], formato: str, usuario: dict[str, Any]) -> bytes:
    datos = await analitica_service.carga_tecnicos(filtros)
    desde, hasta, _, _ = analitica_service.resolver_periodo(filtros)
    filas = [{
        'Técnico': t['tecnico'], 'Casos del periodo': t['asignados'], 'Finalizados de esos casos': t['resueltos'],
        'Pendientes actuales': t['carga_actual'], 'Disponibilidad actual': t['disponibilidad'] or 'No aplica',
        'Resolución media': pdf_service._formatear_minutos(t['tiempo_medio_resolucion_min']),
        'Resolución media (min)': t['tiempo_medio_resolucion_min'], 'Horas laborables': t['horas_laborables'],
        'Cerrados por hora': t['tickets_por_hora'],
    } for t in datos['items'] if t['asignados'] or t['carga_actual']]
    columnas = ['Técnico', 'Casos del periodo', 'Finalizados de esos casos', 'Pendientes actuales', 'Disponibilidad actual', 'Resolución media', 'Resolución media (min)', 'Horas laborables', 'Cerrados por hora']
    if formato != 'pdf':
        return await run_in_threadpool(archivo_tabular, filas, columnas, formato, 'Equipo TI')
    columnas_pdf = ['Técnico', 'Casos del periodo', 'Finalizados de esos casos', 'Pendientes actuales', 'Disponibilidad actual', 'Resolución media']
    return await pdf_service.informe_consolidado(titulo='Informe del equipo TI', subtitulo='Casos creados en el periodo y carga actual al generar el informe',
        kpis=[('Técnicos con casos del periodo', sum(t['tecnico_id'] is not None and bool(t['asignados']) for t in datos['items'])), ('Casos del periodo', sum(t['asignados'] for t in datos['items']))],
        tablas=[{'titulo': 'Carga y atención', 'descripcion': 'Casos creados dentro del periodo, agrupados por el técnico asignado actualmente. Finalizados indica cuántos de esos casos están cerrados al generar el informe; no mide todos los cierres realizados en esas fechas. Los pendientes actuales abarcan todo el historial del técnico, sin limitarse a la zona u oficina elegidas.', 'cabeceras': columnas_pdf, 'filas': [[f[c] for c in columnas_pdf] for f in filas]}],
        filtros_texto=texto_filtros({**filtros, 'desde': desde, 'hasta': hasta}), generado_por=usuario.get('nombre', ''))


async def auditoria(filtros: dict[str, Any], formato: str, usuario: dict[str, Any]) -> bytes:
    consulta = consulta_movimientos(desde=filtros.get('desde'), hasta=filtros.get('hasta'), accion=filtros.get('accion'), entidad=filtros.get('entidad'), usuario_id=filtros.get('usuario_id'), resultado=filtros.get('resultado'))
    entradas = await get_db()['auditoria'].find(consulta).sort([('fecha', 1), ('_id', 1)]).to_list(None)
    filas = [{'Fecha': valor_excel(e.get('fecha')), 'Persona': e.get('usuario_nombre') or 'Sistema', 'Rol': e.get('rol'),
              'Acción': accion_legible(e.get('accion', ''), e.get('entidad', '')), 'Entidad': e.get('entidad'), 'Identificador': e.get('entidad_id'),
              'Resultado': e.get('resultado'), 'Detalle': e.get('resumen') or 'Sin detalle registrado'}
             for e in map(movimiento_visible, entradas)]
    columnas = ['Fecha', 'Persona', 'Rol', 'Acción', 'Entidad', 'Identificador', 'Resultado', 'Detalle']
    if formato != 'pdf':
        return await run_in_threadpool(archivo_tabular, filas, columnas, formato, 'Auditoría')
    return await pdf_service.informe_consolidado(titulo='Informe de movimientos importantes', subtitulo='Cambios en cuentas, permisos, inventario, tickets y seguridad',
        kpis=[('Movimientos', len(filas))], tablas=[{'titulo': 'Registro cronológico', 'cabeceras': ['Fecha', 'Persona', 'Acción', 'Entidad', 'Detalle'], 'anchos': [13, 17, 20, 12, 38],
        'filas': [[pdf_service._formatear_fecha(f['Fecha']), f['Persona'], f['Acción'], f['Entidad'], f['Detalle']] for f in filas]}],
        filtros_texto=texto_filtros(filtros), generado_por=usuario.get('nombre', ''))
