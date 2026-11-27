import asyncio

from bson import ObjectId

from tests.test_tickets_horarios import _mundo


async def test_antes_de_dar_de_baja_se_exige_reasignar_y_se_conserva_el_historial(db, api):
    m = await _mundo(api, 'baja-ti')
    creado = await api.post('/api/tickets/manual', headers=m['tecnico'], json={
        'oficina_id': m['oficina']['id'], 'asunto': 'Incidencia que debe conservarse', 'equipo_pendiente': True,
    })
    assert creado.status_code == 201, creado.text
    ticket = ObjectId(creado.json()['ticket']['id'])
    persona = ObjectId(m['tecnico_id'])
    ruta = f'/api/usuarios/{persona}'
    intento = await api.post(ruta + '/desactivar', headers=m['admin'])
    assert intento.status_code == 409, intento.text
    assert intento.json()['detalles']['tickets_abiertos'] == 1
    assert (await db.usuarios.find_one({'_id': persona}))['activo']
    r = await api.post(f'/api/tickets/{ticket}/asignar', headers=m['admin'], json={'tecnico_id': None})
    assert r.status_code == 200, r.text
    assert (await api.post(ruta + '/desactivar', headers=m['admin'])).status_code == 200
    doc = await db.tickets.find_one({'_id': ticket})
    assert doc['tecnico_id'] is None
    assert doc['reportante_id'] == persona
    assert (await api.patch(ruta, headers=m['admin'], json={'activo': True})).status_code == 200
    assert (await db.tickets.find_one({'_id': ticket}))['tecnico_id'] is None


async def test_baja_y_asignacion_concurrentes_no_dejan_un_ticket_activo_huerfano(db, api):
    m = await _mundo(api, 'baja-concurrente')
    creado = await api.post('/api/tickets', headers=m['usuario'], json={
        'tipo_problema': 'Otro', 'descripcion': 'Necesito ayuda para continuar trabajando',
    })
    assert creado.status_code == 201, creado.text
    ticket = creado.json()['ticket']['id']
    persona = m['tecnico_id']
    baja, asignacion = await asyncio.gather(
        api.post(f'/api/usuarios/{persona}/desactivar', headers=m['admin']),
        api.post(f'/api/tickets/{ticket}/asignar', headers=m['admin'], json={
            'tecnico_id': persona, 'confirmar_fuera_de_horario': True,
        }),
    )
    assert (baja.status_code, asignacion.status_code) in {(200, 404), (409, 200)}
    doc = await db.tickets.find_one({'_id': ObjectId(ticket)})
    activo = (await db.usuarios.find_one({'_id': ObjectId(persona)}))['activo']
    assert activo == (doc['tecnico_id'] == ObjectId(persona))
