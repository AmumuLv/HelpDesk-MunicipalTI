"""Extrae y valida filtros de lecturas locales sin delegar decisiones al clasificador."""
import re

from app.core.db import get_db
from app.core.errors import Validacion
from app.core.ids import clave, clave_oscura, id_requerido
from app.domain.constants import ESTADOS_TICKET
from app.services import analisis_consultas, catalogo_service, categorias_ticket_service, kb_service
from app.domain.permissions import tiene_permiso

ESTADOS = {e.replace('_', ' '): e for e in ESTADOS_TICKET}
ESTADOS.update(abierto='abierto', abiertos='abierto', cerrados='cerrado', nuevos='nuevo')
LECTURAS_CON_ESTADO = {
    'ranking_oficinas', 'ranking_zonas', 'ranking_conjuntos', 'causas_recurrentes',
    'estados_tickets', 'evolucion_tickets', 'tickets_pendientes_detalle',
    'proyeccion_tickets', 'equipos_revision', 'oficinas_en_aumento',
}
LECTURAS_SIN_FILTROS_POR_TICKET = {
    'disponibilidad_equipo', 'equipos_con_fallas', 'equipos_de_usuario', 'tickets_de_usuario',
}
ETIQUETAS = {
    'oficina': 'oficina_id',
    'zona': 'zona_id',
    'categoria': 'categoria',
    'tipo de equipo': 'tipo_activo',
    'estado': 'estado',
    'tecnico': 'tecnico_id',
}
NOMBRES = r'oficina|zona|categor[ií]a|tipo de equipo|estado|t[eé]cnico'
CLAUSULA = re.compile(
    rf'\b(?:en|para|de|con|por)\s+(?:(?:la|el)\s+)?({NOMBRES})\s+'
    rf'(?:[«"]([^»"]+)[»"]|(.+?))'
    rf'(?=\s+(?:(?:y\s+)?(?:en|para|de|con|por)\s+(?:(?:la|el)\s+)?(?:{NOMBRES})\s+'
    r'|durante\b|hoy\b|ayer\b|entre\b|desde\b|en el periodo\b|en los\b|este mes\b|este a[nñ]o\b|el mes pasado\b|esta semana\b)|[,;?]|$)',
    re.I,
)


def separar(pregunta):
    """Los nombres de filtro no forman parte de la entrada del clasificador."""
    partes = {}
    descartables = []
    for coincidencia in CLAUSULA.finditer(pregunta):
        etiqueta, citado, libre = coincidencia.groups()
        campo = ETIQUETAS[clave(etiqueta).lower()]
        valor = (citado or libre).strip(' ¿?¡!.,')
        partes.setdefault(campo, []).append(valor)
        descartables.append(coincidencia.span())
    if not descartables:
        return pregunta, partes
    segmentos, inicio = [], 0
    for izquierda, derecha in descartables:
        segmentos.append(pregunta[inicio:izquierda])
        inicio = derecha
    return ' '.join([*segmentos, pregunta[inicio:]]), partes


def _valores_unicos(partes):
    valores = {}
    for campo, nombres in partes.items():
        if any(not 1 <= len(n) <= 150 for n in nombres) or len({clave(n) for n in nombres}) > 1:
            raise Validacion('Indica un solo valor para cada filtro de la consulta.')
        valores[campo] = nombres[0]
    return valores


def _catalogado(valor, opciones, etiqueta):
    if isinstance(valor, str):
        candidatas = {v for v in opciones if isinstance(v, str) and clave(v) == clave(valor)}
        if len(candidatas) == 1:
            return candidatas.pop()
    raise Validacion(f'Indica un valor válido y único para «{etiqueta}».')


async def resolver(filtros, partes, *, herramienta, usuario, contexto=None):
    filtros = dict(filtros)
    explicitos = _valores_unicos(partes)
    if contexto:
        filtros = {**analisis_consultas.filtros_del_contexto({'filtros': contexto}), **filtros}
        for campo, otro in (('oficina_id', 'zona_id'), ('zona_id', 'oficina_id')):
            if campo in explicitos and otro not in explicitos and str(filtros.get(otro)) == contexto.get(otro):
                filtros.pop(otro, None)
    if herramienta in LECTURAS_SIN_FILTROS_POR_TICKET and any(
        explicitos.get(campo) or filtros.get(campo)
        for campo in ('categoria', 'tipo_activo', 'estado', 'equipo_id', 'tecnico_id', 'conjunto_id')
    ):
        raise Validacion('Esta lectura no admite esos filtros. Prueba con el desglose de estados, la evolución de tickets o el ranking de oficinas.')
    ambitos = []
    # Cada ubicación se valida por separado para conservar una intersección
    # cuando el usuario pide simultáneamente oficina y zona.
    for campo, etiqueta in (('zona_id', 'zona'), ('oficina_id', 'oficina')):
        valor = explicitos.get(campo)
        if valor or filtros.get(campo):
            seleccion = {campo: id_requerido(filtros[campo], campo)} if not valor else {}
            if valor and campo == 'oficina_id' and filtros.get('zona_id'):
                seleccion['zona_id'] = filtros['zona_id']
            ubicacion, ambito = await analisis_consultas.resolver_ubicacion(
                f'en la {etiqueta} «{valor}»' if valor else '', seleccion,
            )
            filtros[campo] = ubicacion[campo]
            ambitos.append(ambito)
    if filtros.get('conjunto_id'):
        conjunto = id_requerido(filtros['conjunto_id'], 'conjunto_id')
        if not await get_db()['conjuntos'].find_one({'_id': conjunto}, {'_id': 1}):
            raise Validacion('Indica un conjunto registrado para este filtro.')
        filtros['conjunto_id'] = conjunto
    if filtros.get('equipo_id'):
        equipo = id_requerido(filtros['equipo_id'], 'equipo_id')
        if not await get_db()['activos'].find_one({'_id': equipo}, {'_id': 1}):
            raise Validacion('Indica un equipo registrado para este filtro.')
        filtros['equipo_id'] = equipo
    categoria = explicitos.get('categoria', filtros.get('categoria'))
    if categoria:
        categorias = (await kb_service.categorias(usuario=usuario) if herramienta in {'guias_consultadas', 'guias_valoradas'}
                      else await categorias_ticket_service.categorias_para_filtro(usuario=usuario))
        filtros['categoria'] = _catalogado(categoria, categorias, 'categoría')
    tipo = explicitos.get('tipo_activo', filtros.get('tipo_activo'))
    if tipo:
        filtros['tipo_activo'] = _catalogado(tipo, await catalogo_service.tipos_existentes(), 'tipo de equipo')
    estado = explicitos.get('estado', filtros.get('estado'))
    if estado:
        if herramienta not in LECTURAS_CON_ESTADO:
            raise Validacion('Esta lectura no admite un estado. Puedes usar el desglose de estados de tickets.')
        if not isinstance(estado, str) or clave(estado).replace('_', ' ').lower() not in ESTADOS:
            raise Validacion('Indica un estado válido: nuevo, en progreso, en espera, abierto o cerrado.')
        filtros['estado'] = ESTADOS[clave(estado).replace('_', ' ').lower()]
    tecnico = explicitos.get('tecnico_id') or filtros.get('tecnico_id')
    if tecnico:
        vinculo = {'activo': True, 'rol': {'$in': ['administrador', 'tecnico']}}
        if usuario.get('rol') != 'administrador' and not tiene_permiso(usuario, 'equipo_ti.ver'):
            vinculo['_id'] = usuario.get('_id')
        if 'tecnico_id' in explicitos:
            filas = await analisis_consultas.coincidencias_nombre(
                get_db()['usuarios'], vinculo, tecnico, 'nombre_busqueda', clave_oscura,
            )
        else:
            identificador = id_requerido(tecnico, 'tecnico_id')
            if '_id' in vinculo and vinculo['_id'] != identificador:
                raise Validacion('Indica un técnico autorizado para esta consulta.')
            vinculo['_id'] = identificador
            filas = await get_db()['usuarios'].find(vinculo, {'nombre': 1}).to_list(2)
        if len(filas) != 1:
            raise Validacion('No pude identificar un técnico autorizado único. Indica su nombre completo.')
        filtros['tecnico_id'] = filas[0]['_id']
    return filtros, ' · '.join(ambitos) or 'Todas las oficinas'