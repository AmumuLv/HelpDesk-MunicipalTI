"""Historial por identidad del equipo, sin reescribir quién reportó cada caso."""
from app.core.db import get_db
from app.core.ids import a_id
from app.domain.equipos import componente_escritorio


async def tipos_oficina(oficina_id):
    if not oficina_id:
        return []
    from app.core.ids import clave, normalizar_texto
    tipos = await get_db().activos.distinct('tipo', {'oficina_id': oficina_id, 'responsable_id': None, 'activo': {'$ne': False}})
    unicos = {clave(t): normalizar_texto(t) for t in tipos if t and normalizar_texto(t)}
    return sorted(unicos.values(), key=clave)


async def intervalos_conjunto(conjunto_id=None):
    """Resuelve vínculos legados solo entre dos registros fechados compatibles."""
    consulta = {
        'entidad': 'activo', 'accion': 'activo.editar', 'resultado': 'ok',
        'antes.conjunto_id': {'$exists': True}, 'despues.conjunto_id': {'$exists': True},
        'fecha': {'$type': 'date'},
    }
    if conjunto_id:
        formas = [conjunto_id, str(conjunto_id)]
        relacionados = await get_db().auditoria.distinct('entidad_id', {
            **consulta, '$or': [{'antes.conjunto_id': {'$in': formas}}, {'despues.conjunto_id': {'$in': formas}}],
        })
        consulta['entidad_id'] = {'$in': relacionados}
    cursor = get_db().auditoria.find(consulta, {
        'fecha': 1, 'entidad_id': 1, 'antes.conjunto_id': 1, 'despues.conjunto_id': 1,
    }).sort([('entidad_id', 1), ('fecha', 1), ('_id', 1)])
    intervalos = []
    anterior = None
    async for movimiento in cursor:
        activo = a_id(movimiento.get('entidad_id'))
        previo = a_id(movimiento['antes']['conjunto_id'])
        if anterior and activo and anterior[0] == activo and previo and anterior[1] == previo:
            inicio, fin = anterior[2], movimiento['fecha']
            if inicio < fin and (conjunto_id is None or previo == conjunto_id):
                intervalos.append((activo, previo, inicio, fin))
        anterior = (activo, a_id(movimiento['despues']['conjunto_id']), movimiento['fecha'])
    return intervalos


async def consulta_conjunto(conjunto_id):
    coincidencias = [{'conjunto_id': conjunto_id}]
    for activo, _, desde, hasta in await intervalos_conjunto(conjunto_id):
        coincidencias.append({
            'activo_id': activo, 'conjunto_id': {'$exists': False},
            'creado_en': {'$gt': desde, '$lt': hasta},
        })
    return {'$or': coincidencias}


async def expresion_conjunto_historico():
    ramas = [
        {'case': {'$and': [
            {'$eq': ['$activo_id', activo]},
            {'$gt': ['$creado_en', desde]},
            {'$lt': ['$creado_en', hasta]},
        ]}, 'then': conjunto}
        for activo, conjunto, desde, hasta in await intervalos_conjunto()
    ]
    legado = {'$switch': {'branches': ramas, 'default': None}} if ramas else None
    return {'$cond': [{'$eq': [{'$type': '$conjunto_id'}, 'missing']}, legado, '$conjunto_id']}


async def inventario_persona(usuario_id):
    db = get_db()
    equipos = await db.activos.find({'responsable_id': usuario_id, 'activo': {'$ne': False}}).to_list(None)
    conjuntos_ids = {e['conjunto_id'] for e in equipos if e.get('conjunto_id')}
    conjuntos = await db.conjuntos.find({'activo': {'$ne': False}, '$or': [
        {'responsable_id': usuario_id}, {'_id': {'$in': list(conjuntos_ids)}}]}).to_list(None)
    return equipos, conjuntos


async def opciones_ticket(ticket, *, corregir_origen=False):
    db = get_db()
    oficina = ticket.get('oficina_id')
    solo_oficina = ticket.get('reporte_para') == 'oficina' and not ticket.get('afectado_id')
    persona = None if solo_oficina else ticket.get('afectado_id') or ticket.get('reportante_id')
    if not persona and not (solo_oficina and oficina):
        return {'equipos': [], 'conjuntos': []}
    origenes = [{'responsable_id': persona}] if persona else []
    if oficina:
        origenes.append({'oficina_id': oficina, 'responsable_id': None})
    consulta = {'activo': {'$ne': False}, '$or': origenes}
    equipos = await db.activos.find(consulta).sort([('nombre_equipo', 1), ('_id', 1)]).to_list(None)
    if oficina:
        equipos = [e for e in equipos if e.get('oficina_id') == oficina]
    ids = {e['conjunto_id'] for e in equipos if e.get('conjunto_id') and componente_escritorio(e.get('tipo'))}
    conjuntos = await db.conjuntos.find({'activo': {'$ne': False}, '$or': [
        {'_id': {'$in': list(ids)}}] + ([{'responsable_id': persona}] if persona else [])}).to_list(None)
    ajenos = set(await db.activos.distinct('conjunto_id', {
        'conjunto_id': {'$in': [c['_id'] for c in conjuntos]}, 'activo': {'$ne': False},
        'responsable_id': {'$nin': [None, persona]},
    }))
    permitidos = []
    for conjunto in conjuntos:
        if conjunto['_id'] not in ids:
            continue
        if oficina and conjunto.get('oficina_id') != oficina:
            continue
        if conjunto.get('responsable_id') not in (None, persona):
            continue
        if conjunto['_id'] not in ajenos:
            permitidos.append(conjunto)
    grupo_bloqueado = 'oficina' if solo_oficina else None if corregir_origen else ticket.get('vinculo_origen')
    if not corregir_origen and not grupo_bloqueado and (ticket.get('activo_id') or ticket.get('conjunto_id')):
        origen = await db.activos.find_one({'_id': ticket['activo_id']}) if ticket.get('activo_id') else await db.conjuntos.find_one({'_id': ticket.get('conjunto_id')})
        if origen:
            grupo_bloqueado = 'propios' if origen.get('responsable_id') == persona or any(e.get('conjunto_id') == origen['_id'] and e.get('responsable_id') == persona for e in equipos) else 'oficina'
    salida = {'equipos': [{'id': str(e['_id']), 'nombre': e.get('nombre_equipo') or e.get('tipo', 'Equipo'),
                         'tipo': e.get('tipo'), 'conjunto_id': str(e['conjunto_id']) if e.get('conjunto_id') and componente_escritorio(e.get('tipo')) else None,
                         'codigo': e.get('codigo_patrimonial'), 'ubicacion': e.get('oficina_nombre'), 'grupo': 'propios' if persona and e.get('responsable_id') == persona else 'oficina'} for e in equipos],
            'conjuntos': [{'id': str(c['_id']), 'nombre': c.get('nombre', 'Computadora'),
                           'grupo': 'propios' if persona and (c.get('responsable_id') == persona or any(e.get('conjunto_id') == c['_id'] and e.get('responsable_id') == persona for e in equipos)) else 'oficina'} for c in permitidos], 'grupo_bloqueado': grupo_bloqueado}
    if grupo_bloqueado:
        for campo in ('equipos', 'conjuntos'):
            salida[campo] = [item for item in salida[campo] if item['grupo'] == grupo_bloqueado]
    return salida
