from bson import ObjectId

from tests.test_destinos_reales_ticket import patrimonio
from tests.test_tickets_horarios import _mundo


async def test_alta_manual_de_oficina_sin_persona_ni_equipo(db, api):
    m = await _mundo(api, 'incidencia-oficina')
    zona = (await api.post('/api/zonas', headers=m['admin'], json={'nombre': 'Otra zona'})).json()
    oficina = (await api.post('/api/oficinas', headers=m['admin'], json={
        'nombre': 'Contabilidad', 'zona_id': zona['id'],
    })).json()
    datos = {'asunto': 'No hay conexi?n en Contabilidad', 'oficina_id': oficina['id'],
             'equipo_pendiente': True, 'asignacion': 'sin_asignar'}
    assert (await api.post('/api/tickets/manual', headers=m['usuario'], json=datos)).status_code == 403
    r = await api.post('/api/tickets/manual', headers=m['tecnico'], json=datos)
    assert r.status_code == 201, r.text
    ticket_id = ObjectId(r.json()['ticket']['id'])
    registro = await db.tickets.find_one({'_id': ticket_id})
    assert registro['reportante_id'] == ObjectId(m['tecnico_id'])
    assert registro['afectado_id'] is None
    assert registro['oficina_id'] == ObjectId(oficina['id'])
    assert registro['oficina_nombre'] == oficina['nombre']
    assert registro['zona_id'] == ObjectId(zona['id'])
    assert registro['reporte_para'] == 'oficina'
    assert registro['activo_id'] is None and registro['conjunto_id'] is None
    assert registro['tecnico_id'] is None and registro['estado'] == 'nuevo'
    reporte = await api.get('/api/tickets', headers=m['admin'], params={'oficina_id': oficina['id']})
    assert reporte.json()['total'] == 1
    assert (await api.get('/api/tickets', headers=m['admin'], params={'oficina_id': m['oficina']['id']})).json()['total'] == 0

    impresora = (await db.activos.insert_one({
        'nombre_equipo': 'Impresora compartida', 'tipo': 'Impresora',
        'oficina_id': ObjectId(oficina['id']), 'activo': True, 'campos_estado': {},
    })).inserted_id
    _, ajenos = await patrimonio(db, m)
    opciones = await api.get(f"/api/oficinas/{oficina['id']}/destinos-ticket", headers=m['tecnico'])
    assert opciones.status_code == 200, opciones.text
    assert [e['id'] for e in opciones.json()['equipos']] == [str(impresora)]
    assert (await api.get(f"/api/oficinas/{oficina['id']}/destinos-ticket", headers=m['usuario'])).status_code == 403

    detalle = await api.patch(f'/api/tickets/{ticket_id}', headers=m['tecnico'], json={'activo_id': str(impresora)})
    assert detalle.status_code == 200, detalle.text
    assert detalle.json()['activo_id'] == str(impresora)
    assert detalle.json()['reporte_para'] == 'oficina'
    assert detalle.json()['afectado_id'] is None
    r = await api.post('/api/tickets/manual', headers=m['admin'], json={
        'asunto': 'Falla otra impresora', 'oficina_id': oficina['id'], 'activo_id': str(ajenos['Impresora']),
    })
    assert r.status_code == 422, r.text
    assert await db.tickets.count_documents({}) == 1


async def test_alta_manual_destinos_validos_y_asignacion_explicita(db, api):
    m = await _mundo(api, 'creacion-sin-equipo')
    _, equipos = await patrimonio(db, m)
    base = {'persona': {'afectado_id': m['usuario_id']}, 'asunto': 'No abre el programa'}
    for datos in (
        {'oficina_id': str(ObjectId()), 'equipo_pendiente': True},
        {'oficina_id': m['oficina']['id'], 'persona': base['persona'], 'equipo_pendiente': True},
        {**base, 'activo_id': str(equipos['CPU']), 'equipo_pendiente': True},
        {**base, 'asignacion': 'sin_asignar', 'tecnico_id': m['tecnico_id']},
    ):
        r = await api.post('/api/tickets/manual', headers=m['tecnico'], json={'asunto': base['asunto'], **datos})
        assert r.status_code in (404, 422), r.text
    assert await db.tickets.count_documents({}) == 0
    r = await api.post('/api/tickets/manual', headers=m['tecnico'], json={
        **base, 'equipo_pendiente': True, 'categoria': 'Sistema / Programa', 'sistema_afectado': 'Programa de pruebas',
    })
    assert r.status_code == 201, r.text
    registro = await db.tickets.find_one({'_id': ObjectId(r.json()['ticket']['id'])})
    assert registro['activo_id'] is None and registro['conjunto_id'] is None
    assert registro['sistema_afectado'] == 'Programa de pruebas'
    assert registro['afectado_id'] == ObjectId(m['usuario_id'])
    assert registro['tecnico_id'] == ObjectId(m['tecnico_id'])
    assert registro['estado'] == 'en_progreso'
