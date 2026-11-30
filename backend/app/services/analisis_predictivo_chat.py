"""Lecturas predictivas y preventivas de Análisis IA."""
from datetime import date, datetime, timedelta
import re

from bson import ObjectId

from app.core.db import agregar, get_db
from app.core.errors import Validacion
from app.core.ids import clave
from app.core.time import local_date, utcnow
from app.services import analisis_consultas, analitica_service, inventario_service, ml_service, versiones_predictivas

LIMITE = 10
MAX_PAGINA = 50
ACTIVOS = {'nombre_equipo': 1, 'tipo': 1, 'creado_en': 1, 'estado': 1, 'opciones_avanzadas': 1,
           'detalle_avanzado.compra_garantia.vencimiento_garantia': 1}
TIPO_MODELO = 'Regresión logística validada'
OBJETIVO = 'Registrar al menos un ticket vinculado en los próximos 90 días.'
LIMITACION = 'Un ticket no confirma una avería física. La frecuencia también depende de cuánto se reporta.'


def _fecha(valor):
    if isinstance(valor, str):
        try:
            valor = date.fromisoformat(valor[:10])
        except ValueError:
            return 'sin fecha'
    return valor.strftime('%d/%m/%Y') if isinstance(valor, date) else 'sin fecha'


def _intervalo(desde, hasta):
    return f'{_fecha(desde)} a {_fecha(hasta)}'


def _lectura(texto, periodo, *, naturaleza, limite, tabla=None, enlaces=None, suficiente=True, siguiente=None):
    respuesta = {
        'texto': texto, 'periodo_label': periodo, 'tabla': tabla, 'enlaces': enlaces or [],
        'suficiente_datos': suficiente, 'seguimientos': [siguiente] if siguiente else [],
        'lectura': {'significado': naturaleza, 'revision': 'Consulta el registro relacionado cuando se muestre un enlace.', 'limite': limite},
    }
    return respuesta


def _enlace(activo):
    return {'texto': activo.get('nombre_equipo') or activo.get('tipo') or 'Equipo', 'href': f"/panel/equipos/{activo['_id']}"}


def _pagina(argumentos):
    pagina = argumentos.get('pagina', 1)
    if type(pagina) is not int or not 1 <= pagina <= MAX_PAGINA:
        raise Validacion(f'Elige una página entre 1 y {MAX_PAGINA}.')
    return pagina


def _opciones(filtros, permitidos, *, sin_fecha=False):
    sin_ampliar = set(filtros) - {'periodo', 'desde', 'hasta'} - permitidos
    if sin_ampliar or (sin_fecha and ('desde' in filtros or 'hasta' in filtros)):
        raise Validacion('Esta lectura no admite alguno de los filtros. Reformula la consulta.')


def _resumen_modelo(estado):
    calidad = estado.get('calidad_modelo') or {}
    fecha = _fecha(calidad.get('fecha'))
    metricas = calidad.get('metricas') or {}
    brier = metricas.get('brier')
    estado_texto = {'validado': 'Validado y publicado', 'no_validado': 'Sin validar o publicar',
                    'datos_insuficientes': 'Datos insuficientes'}[estado['estado']]
    texto = f"Estado del modelo: {estado_texto}. {estado['motivo']}"
    if estado['estado'] == 'validado':
        texto += f" Método: {TIPO_MODELO.lower()}. Fecha de evaluación: {fecha}. Versión: {estado['version']}."
        if isinstance(brier, (float, int)):
            texto += f' Error Brier: {brier:.3f} (menor es mejor).'
    elif fecha != 'sin fecha':
        texto += f' Última evaluación: {fecha}.'
    return texto


async def modelo_tickets(filtros, argumentos, *, usuario):
    _opciones(filtros, set(), sin_fecha=True)
    estado = await versiones_predictivas.estado_publicacion()
    return _lectura(f'{_resumen_modelo(estado)} Objetivo: {OBJETIVO} {LIMITACION}',
                    f'Referencia {_fecha(local_date())} · horizonte 90 días',
                    naturaleza='Estado de publicación del modelo de tickets por equipo.',
                    limite=LIMITACION, suficiente=estado['estado'] == 'validado')


async def riesgo_equipo(filtros, argumentos, *, usuario):
    _opciones(filtros, {'equipo_id', 'oficina_id', 'zona_id', 'tipo_activo'}, sin_fecha=True)
    seleccion = {'activo': {'$ne': False}}
    for campo, destino in (('equipo_id', '_id'), ('oficina_id', 'oficina_id'), ('zona_id', 'zona_id'), ('tipo_activo', 'tipo')):
        if filtros.get(campo):
            seleccion[destino] = filtros[campo]
    nombre = argumentos.get('equipo')
    if nombre:
        if not isinstance(nombre, str) or len(nombre) > 150:
            raise Validacion('Indica el nombre exacto, código patrimonial o identificador del equipo.')
        opciones = [{'nombre_equipo': nombre}, {'codigo_patrimonial': nombre}]
        if ObjectId.is_valid(nombre):
            opciones.append({'_id': ObjectId(nombre)})
        seleccion['$or'] = opciones
    if not nombre and '_id' not in seleccion:
        raise Validacion('¿De qué equipo quieres consultar el riesgo? Indica el nombre exacto o código patrimonial.')
    # Sin IP, MAC ni patrimonio en la proyección para las alertas. Solo se
    # reutilizan reglas de estado y garantía, sin lecturas de equipos vecinos.
    activos = await get_db()['activos'].find(seleccion, ACTIVOS).limit(2).to_list(2)
    if len(activos) != 1:
        raise Validacion('¿Cuál es el código patrimonial o identificador exacto? El nombre no identifica un único equipo activo.')
    activo = activos[0]
    resultado = await ml_service.predecir_falla(activo)
    etiqueta = _enlace(activo)
    ref = resultado['actualizado_en']
    texto = f"{etiqueta['texto']}. Objetivo: {OBJETIVO} Referencia: {_fecha(ref)}. {_resumen_modelo(resultado)}"
    probabilidad = resultado['probabilidad_estimada']
    if resultado['estado'] == 'validado' and probabilidad is not None:
        texto += f" Predicción validada: {probabilidad:.1%} de registrar al menos un ticket hasta el {_fecha(resultado['hasta'])}."
    else:
        texto += ' Método disponible: recuento histórico y reglas de inventario.'
    texto += f" Historial observado: {resultado['tickets_historia']} tickets vinculados en los 365 días anteriores."
    avisos = await inventario_service.alertas(activo)
    if avisos:
        texto += ' Alertas por reglas: ' + ' '.join(a['mensaje'] for a in avisos)
    return _lectura(f'{texto} {LIMITACION}', f'Referencia {_fecha(ref)} · horizonte 90 días',
                    naturaleza='Historial observado, alertas por reglas y predicción validada cuando está disponible.',
                    limite=LIMITACION, suficiente=probabilidad is not None, enlaces=[etiqueta])


async def proyeccion_tickets(filtros, argumentos, *, usuario):
    datos = await analitica_service.tendencia(filtros)
    proy = datos['proyeccion']
    desde, hasta, _, _ = analitica_service.resolver_periodo(filtros)
    ref = min(hasta, local_date() - timedelta(days=1))
    texto = f"En el periodo del {_intervalo(desde, hasta)} se registraron {datos['total_periodo']} tickets."
    filas = None
    if proy['estado'] == 'validado':
        metodo = proy['metodo']
        siguientes = proy['proyectado']
        estimados = sum(d['valor'] for d in siguientes)
        texto += (
            f" Según el pronóstico validado (Regresión lineal y comparativa histórica), se estiman alrededor de "
            f"{estimados:.0f} tickets entre el {_intervalo(proy['desde_proyeccion'], proy['hasta_proyeccion'])}, "
            f"con un margen promedio de {proy['mae'][metodo]:.1f} tickets por día."
        )
        filas = analisis_consultas.tabla([('fecha', 'Fecha'), ('valor', 'Tickets estimados')], siguientes)
    else:
        muestras = int(proy.get('muestras') or 0)
        requerido = int(proy.get('minimo_requerido') or 180)
        faltan = max(0, requerido - muestras)
        meses = max(1, round(faltan / 30))
        texto += (
            f" Todavía no se puede proyectar el futuro con confianza: el modelo de Regresión lineal lleva "
            f"{muestras} de {requerido} días continuos registrados. Faltan aproximadamente {faltan} días "
            f"(unos {meses} {'mes' if meses == 1 else 'meses'}) de uso continuo para activar el pronóstico automático."
        )
    return _lectura(
        texto,
        f'Corte {_fecha(ref)} · horizonte {proy["horizonte_dias"]} días',
        naturaleza='Pronóstico de demanda futura de tickets basado en Regresión lineal.',
        limite='Los pronósticos ayudan a planificar turnos, pero no anticipan fallas imprevistas como cortes de luz o red.',
        suficiente=proy['estado'] == 'validado',
        tabla=filas,
        siguiente='¿Cómo están trabajando mis 6 modelos de IA?',
    )


async def estado_modelos_ia(filtros, argumentos, *, usuario):
    from app.services import prevencion_local

    prevencion = await prevencion_local.panel(filtros, usuario=usuario)
    tendencia = await analitica_service.tendencia(filtros)
    proy = tendencia['proyeccion']
    estado_log = await versiones_predictivas.estado_publicacion()

    clasif = prevencion.get('clasificador') or {}
    similitud = prevencion.get('similitud') or {}
    colectivas = prevencion.get('colectivas') or {}
    atipicos = prevencion.get('atipicos') or {}

    dias_proy = int(proy.get('muestras') or 0)
    req_proy = int(proy.get('minimo_requerido') or 180)
    pct_proy = min(100, round(100 * dias_proy / max(1, req_proy)))

    filas = [
        {
            'modelo': '1. SVM (LinearSVC) · Categorías',
            'estado': 'Trabajando (ML)' if clasif.get('estado') == 'validado' else 'Activo con reglas',
            'avance': 'Publicado' if clasif.get('estado') == 'validado' else 'Reuniendo categorías confirmadas',
            'accion': 'Confirmar categorías al cerrar tickets',
        },
        {
            'modelo': '2. KNN + TF-IDF · Soluciones similares',
            'estado': 'Trabajando en vivo',
            'avance': f"{similitud.get('utiles', 0)}/{similitud.get('revisiones', 0)} útiles" if similitud.get('revisiones') else 'Operativo desde el día 1',
            'accion': 'Documentar soluciones claras al cerrar',
        },
        {
            'modelo': '3. Regresión lineal · Pronóstico',
            'estado': 'Proyectando' if proy.get('estado') == 'validado' else 'En aprendizaje',
            'avance': f'{dias_proy} de {req_proy} días ({pct_proy}%)',
            'accion': 'Seguir registrando tickets día a día',
        },
        {
            'modelo': '4. Regresión logística · Riesgo 90d',
            'estado': 'Prediciendo' if estado_log.get('estado') == 'validado' else 'En aprendizaje',
            'avance': 'Validado por equipo' if estado_log.get('estado') == 'validado' else 'Tasas históricas por familia',
            'accion': 'Vincular el equipo afectado en cada ticket',
        },
        {
            'modelo': '5. DBSCAN · Incidencias colectivas',
            'estado': 'Trabajando en vivo',
            'avance': f"{colectivas.get('tickets_analizados', 0)} tickets revisados · {len(colectivas.get('items') or [])} alertas",
            'accion': 'Registrar zona, oficina y problema claros',
        },
        {
            'modelo': '6. Isolation Forest · Anomalías',
            'estado': 'Trabajando en vivo' if atipicos.get('suficientes') else 'Aprendiendo ritmo base',
            'avance': f"{atipicos.get('suficientes', 0)} oficinas monitoreadas · {len(atipicos.get('items') or [])} picos",
            'accion': 'Mantener 56 días de historial por oficina',
        },
    ]

    en_vivo = sum(1 for f in filas if f['estado'] in ('Trabajando en vivo', 'Trabajando (ML)', 'Proyectando', 'Prediciendo'))
    texto = (
        f"Tienes **6 modelos de IA locales** integrados en el servidor: **{en_vivo} están trabajando en vivo hoy** "
        f"y **{6 - en_vivo} siguen reuniendo historial** para validarse por completo.\n\n"
        f"- **Listos desde el día 1:** KNN + TF-IDF (sugiere soluciones similares) y DBSCAN (detecta fallas colectivas).\n"
        f"- **En aprendizaje automático:** Regresión lineal lleva **{dias_proy} de {req_proy} días ({pct_proy}%)**, "
        f"SVM (LinearSVC) apoya hoy con reglas mientras acumula categorías confirmadas y Regresión logística mide "
        f"tasas por familia de equipos hasta reunir suficientes fallas individuales."
    )
    return _lectura(
        texto,
        f'Estado al {_fecha(local_date())} · IA 100% local',
        naturaleza='Resumen comprensible del entrenamiento y operación de tus 6 algoritmos locales.',
        limite='Los modelos predictivos no adivinan sin base: solo activan predicciones cuando superan sus pruebas de validación.',
        tabla=analisis_consultas.tabla(
            [('modelo', 'Modelo IA'), ('estado', 'Estado hoy'), ('avance', 'Avance / Resultado'), ('accion', 'Cómo ayudarlo')],
            filas,
        ),
        siguiente='¿Hay incidencias colectivas o aumentos atípicos detectados?',
    )


async def alertas_ia_prevencion(filtros, argumentos, *, usuario):
    from app.services import prevencion_local

    datos = await prevencion_local.panel(filtros, usuario=usuario)
    colectivas = datos.get('colectivas', {}).get('items') or []
    atipicos = datos.get('atipicos', {}).get('items') or []
    revisados = datos.get('colectivas', {}).get('tickets_analizados', 0)
    oficinas_eval = datos.get('atipicos', {}).get('suficientes', 0)

    if not colectivas and not atipicos:
        texto = (
            f"Todo en calma: **DBSCAN** revisó {revisados} tickets recientes y no encontró fallas colectivas simultáneas; "
            f"**Isolation Forest** monitoreó {oficinas_eval} oficinas con historial suficiente y no detectó picos inusuales."
        )
        return _lectura(
            texto,
            f'Revisión al {_fecha(local_date())}',
            naturaleza='Vigilancia automática de fallas colectivas (DBSCAN) y picos anómalos (Isolation Forest).',
            limite='Que no haya alertas significa comportamiento dentro del rango habitual, no ausencia de tickets pendientes.',
            siguiente='¿Qué tickets tienen el plazo vencido?',
        )

    filas = []
    for c in colectivas:
        filas.append({
            'tipo': 'Falla colectiva (DBSCAN)',
            'ubicacion': f"{c.get('zona', 'Zona')} · {', '.join(c.get('oficinas') or [])}",
            'detalle': c.get('categoria', 'Incidencia'),
            'total': c.get('total', 0),
        })
    for a in atipicos:
        filas.append({
            'tipo': 'Aumento atípico (Isolation Forest)',
            'ubicacion': a.get('oficina', 'Oficina'),
            'detalle': f"El {_fecha(a.get('dia'))} (habitual: {a.get('referencia_mediana', 0)})",
            'total': a.get('total', 0),
        })
    texto = (
        f"Se detectaron **{len(colectivas)} posibles incidencias colectivas** (DBSCAN) y "
        f"**{len(atipicos)} aumentos atípicos por oficina** (Isolation Forest). "
        f"Conviene revisar primero los casos con mayor cantidad de tickets agrupados."
    )
    return _lectura(
        texto,
        f'Revisión al {_fecha(local_date())}',
        naturaleza='Alertas preventivas generadas por DBSCAN e Isolation Forest.',
        limite='Las alertas señalan coincidencias estadísticas; un técnico debe confirmar si comparten la misma causa raíz.',
        tabla=analisis_consultas.tabla(
            [('tipo', 'Detector IA'), ('ubicacion', 'Ubicación'), ('detalle', 'Detalle'), ('total', 'Tickets')],
            filas,
        ),
        siguiente='¿Qué oficina tiene más incidencias en el periodo seleccionado?',
    )


async def equipos_revision(filtros, argumentos, *, usuario):
    pagina = _pagina(argumentos)
    desde, hasta, _, _ = analitica_service.resolver_periodo(filtros)
    criterio = await analitica_service._match(filtros, desde, hasta, usuario=usuario)
    criterio.setdefault('activo_id', {'$type': 'objectId'})
    pipeline = [
        {'$match': criterio},
        {'$group': {'_id': '$activo_id', 'tickets': {'$sum': 1}}},
        {'$match': {'tickets': {'$gte': 2}}},
        {'$lookup': {'from': 'activos', 'localField': '_id', 'foreignField': '_id', 'as': 'activo',
                     'pipeline': [{'$match': {'activo': {'$ne': False}}}, {'$project': {'nombre_equipo': 1, 'tipo': 1, 'creado_en': 1}}]}},
        {'$unwind': '$activo'},
        {'$sort': {'tickets': -1, '_id': 1}},
        {'$skip': (pagina - 1) * LIMITE}, {'$limit': LIMITE + 1},
    ]
    datos = await agregar('tickets', pipeline, maxTimeMS=8000)
    estado, modelo = await versiones_predictivas.consultar_publicacion()
    ref = utcnow()
    filas, enlaces = [], []
    for fila in datos[:LIMITE]:
        equipo = fila['activo']
        enlace = _enlace(equipo)
        probabilidad = None
        alta = equipo.get('creado_en')
        if modelo and isinstance(alta, datetime) and alta.tzinfo and alta <= ref:
            previos = await get_db()['tickets'].count_documents({'activo_id': fila['_id'], 'eliminado': {'$ne': True},
                'creado_en': {'$gte': ref - ml_service.VENTANA, '$lt': ref}})
            probabilidad = f"{versiones_predictivas.probabilidad(modelo['parametros'], ((ref - alta).days, previos)):.1%}"
        filas.append({'equipo': enlace['texto'], 'tickets': fila['tickets'], 'probabilidad': probabilidad})
        enlaces.append(enlace)
    columnas = [('equipo', 'Equipo'), ('tickets', 'Tickets observados')]
    if modelo:
        columnas.append(('probabilidad', 'Predicción validada a 90 días'))
    texto = (f"Alerta por reglas: equipos activos con dos o más tickets vinculados del {_intervalo(desde, hasta)}. "
             f"El orden usa el recuento observado. Página {pagina}, {len(filas)} equipos mostrados. "
             f"Referencia: {_fecha(ref)}. {_resumen_modelo(estado)}")
    texto += f' Objetivo de la estimación individual: {OBJETIVO} {LIMITACION}'
    return _lectura(texto, _intervalo(desde, hasta), naturaleza='Prioridad preventiva según incidencias repetidas.',
                    limite=LIMITACION, tabla=analisis_consultas.tabla(columnas, filas), enlaces=enlaces,
                    siguiente=f'Página {pagina + 1}' if len(datos) > LIMITE and pagina < MAX_PAGINA else None)


async def equipos_oficina(filtros, argumentos, *, usuario):
    _opciones(filtros, {'oficina_id', 'tipo_activo'}, sin_fecha=True)
    oficina = filtros.get('oficina_id')
    if not oficina:
        raise Validacion('¿De qué oficina quieres ver los equipos?')
    pagina = _pagina(argumentos)
    consulta = {'oficina_id': oficina, 'activo': {'$ne': False}}
    if filtros.get('tipo_activo'):
        consulta['tipo'] = filtros['tipo_activo']
    activos = get_db()['activos']
    total = await activos.count_documents(consulta)
    documentos = await activos.find(consulta, {'nombre_equipo': 1, 'tipo': 1}).sort(
        [('tipo', 1), ('_id', 1)]
    ).skip((pagina - 1) * LIMITE).limit(LIMITE).to_list(LIMITE)
    enlaces = [_enlace(activo) for activo in documentos]
    filas = [{'nombre': enlace['texto'], 'tipo': activo.get('tipo') or 'Sin tipo'}
             for activo, enlace in zip(documentos, enlaces, strict=True)]
    return _lectura(f'Inventario observado: {total} equipos activos en la oficina. Página {pagina}, {len(filas)} mostrados.',
                    'Inventario actual', naturaleza='Dispositivos activos vinculados a la oficina.',
                    limite='La lista se basa en el inventario vigente. Un conjunto puede agrupar más de un dispositivo.',
                    tabla=analisis_consultas.tabla([('nombre', 'Equipo'), ('tipo', 'Tipo')], filas), enlaces=enlaces,
                    siguiente=f'Página {pagina + 1}' if total > pagina * LIMITE and pagina < MAX_PAGINA else None)


async def oficinas_en_aumento(filtros, argumentos, *, usuario):
    pagina = _pagina(argumentos)
    desde, hasta, anterior_desde, anterior_hasta = analitica_service.resolver_periodo(filtros)
    criterio = await analitica_service._match(filtros, anterior_desde, hasta, usuario=usuario)
    criterio['oficina_id'] = filtros.get('oficina_id') or {'$type': 'objectId'}
    es_actual = {'$gte': ['$creado_en', analitica_service._a_utc(desde)]}
    filas = await agregar('tickets', [
        {'$match': criterio},
        {'$group': {'_id': '$oficina_id', 'oficina': {'$first': '$oficina_nombre'},
                    'actual': {'$sum': {'$cond': [es_actual, 1, 0]}}, 'previo': {'$sum': {'$cond': [es_actual, 0, 1]}}}},
        {'$set': {'aumento': {'$subtract': ['$actual', '$previo']}}},
        {'$match': {'aumento': {'$gt': 0}}},
        {'$sort': {'aumento': -1, '_id': 1}}, {'$skip': (pagina - 1) * LIMITE}, {'$limit': LIMITE + 1},
        {'$project': {'_id': 0, 'oficina': 1, 'actual': 1, 'previo': 1, 'aumento': 1}},
    ], maxTimeMS=8000)
    visibles = filas[:LIMITE]
    texto = (f"Oficinas con aumento frente a un periodo de igual duración. Actual: {_intervalo(desde, hasta)}. "
             f"Anterior: {_intervalo(anterior_desde, anterior_hasta)}. Página {pagina}, {len(visibles)} oficinas mostradas.")
    if visibles:
        texto += f" El mayor aumento de esta página es de {visibles[0]['aumento']} tickets."
    return _lectura(texto, _intervalo(desde, hasta), naturaleza='Comparación histórica entre periodos de igual duración.',
                    limite='La diferencia cuenta reportes. El recuento por sí solo no identifica su causa.',
                    tabla=analisis_consultas.tabla([('oficina', 'Oficina'), ('actual', 'Actual'), ('previo', 'Anterior'), ('aumento', 'Aumento')], visibles),
                    siguiente=f'Página {pagina + 1}' if len(filas) > LIMITE and pagina < MAX_PAGINA else None)


HERRAMIENTAS = {
    'estado_modelos_ia': (estado_modelos_ia, 'analitica.ver'),
    'alertas_ia_prevencion': (alertas_ia_prevencion, 'analitica.ver'),
    'modelo_tickets': (modelo_tickets, 'analitica.ver'),
    'riesgo_equipo': (riesgo_equipo, 'equipos.ver'),
    'proyeccion_tickets': (proyeccion_tickets, 'analitica.ver'),
    'equipos_oficina': (equipos_oficina, 'equipos.ver'),
    'equipos_revision': (equipos_revision, 'equipos.ver'),
    'oficinas_en_aumento': (oficinas_en_aumento, 'analitica.ver'),
}
PREGUNTAS = {
    'estado_modelos_ia': '¿Cómo están trabajando mis 6 modelos de IA?',
    'alertas_ia_prevencion': '¿Hay incidencias colectivas o aumentos atípicos detectados?',
    'modelo_tickets': '¿Cuál es la calidad y la fecha del modelo predictivo?',
    'riesgo_equipo': '¿Cuál es el riesgo de un equipo?',
    'proyeccion_tickets': '¿Cuál es el pronóstico de tickets para los próximos días?',
    'equipos_revision': '¿Qué equipos conviene revisar primero?',
    'oficinas_en_aumento': '¿Qué oficinas tuvieron un aumento de tickets?',
}


def detectar(pregunta):
    texto = clave(pregunta).lower()
    if re.search(r'\b(?:modelos? de ia|6 modelos|mis ia|como.*trabajando.*ia|entrenamiento.*ia|estado.*ia)\b', texto):
        return 'estado_modelos_ia', {}
    if re.search(r'\b(?:colectivas?|atipic[oa]s?|anomali[ao]s?|dbscan|isolation forest)\b', texto):
        return 'alertas_ia_prevencion', {}
    if re.search(r'\b(?:modelo predictivo|modelo de prediccion|modelo de tickets)\b', texto):
        return 'modelo_tickets', {}
    if re.search(r'\b(?:proyeccion|pronostico|prevision|proyecta).*\btickets?\b', texto):
        return 'proyeccion_tickets', {}
    if re.search(r'\b(?:equipos?.*(?:incidencias repetidas|tickets repetidos|revisar primero)|revisar primero.*equipos?)\b', texto):
        return 'equipos_revision', {}
    if re.search(r'\boficinas?.*(?:aumento|aument|subier|crecier).*tickets?\b|\boficinas? en aumento\b', texto):
        return 'oficinas_en_aumento', {}
    if re.search(r'\b(?:riesgo|prediccion|probabilidad).*(?:equipo|dispositivo)\b', texto):
        nombre = re.search(r'[«"]([^»"]+)[»"]', pregunta)
        if not nombre:
            nombre = re.search(r'(?:del equipo|del dispositivo|equipo con código)\s+([^?]+)', pregunta, re.I)
        return 'riesgo_equipo', {'equipo': nombre[1].strip(' .,')} if nombre else {}
    return None
