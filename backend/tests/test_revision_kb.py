import secrets

from bson import ObjectId

from tests.test_tickets_horarios import _mundo


async def test_publicar_articulo_interno_requiere_pin_y_conserva_auditoria(db, api):
    m = await _mundo(api, 'kb-reservado')
    post = await api.post('/api/kb/articulos', headers=m['admin'], json={
        'titulo': 'Procedimiento interno ficticio', 'categoria': 'Procedimientos', 'resumen': 'Solo para el equipo de soporte.',
        'cuerpo': 'Contenido interno de un artículo de prueba.', 'visibilidad': 'equipo_ti',
    })
    assert post.status_code == 201, post.text
    articulo_id = post.json()['id']
    ruta = '/api/kb/articulos/' + articulo_id
    assert (await api.get(ruta, headers=m['admin'])).json()['visibilidad'] == 'equipo_ti'
    assert (await api.get(ruta, headers=m['usuario'])).status_code in (403, 404)
    assert (await api.patch(ruta, headers=m['admin'], json={'titulo': 'Edición del artículo reservado'})).status_code == 200
    assert (await api.patch(ruta, headers=m['admin'], json={'visibilidad': 'todos'})).status_code == 403

    pin = f'{secrets.randbelow(10000):04}'
    ruta_pin = '/api/kb/pin-visibilidad'
    assert (await api.put(ruta_pin, headers=m['tecnico'], json={'pin': pin})).status_code == 403
    configurado = await api.put(ruta_pin, headers=m['admin'], json={'pin': pin})
    assert configurado.status_code == 200, configurado.text
    assert configurado.json() == {'configurado': True}

    cuerpo = {'visibilidad': 'todos', 'pin_visibilidad': pin}
    assert (await api.patch(ruta, headers=m['usuario'], json=cuerpo)).status_code == 403
    assert (await api.patch(ruta, headers=m['tecnico'], json=cuerpo)).status_code == 403
    no_valido = f'{(int(pin) + 1) % 10000:04}'
    for _ in range(5):
        r = await api.patch(ruta, headers=m['admin'], json={**cuerpo, 'pin_visibilidad': no_valido})
        assert r.status_code == 403
    assert (await api.patch(ruta, headers=m['admin'], json=cuerpo)).status_code == 429
    assert (await api.get(ruta, headers=m['usuario'])).status_code in (403, 404)

    assert (await api.put(ruta_pin, headers=m['admin'], json={'pin': pin})).status_code == 200
    r = await api.patch(ruta, headers=m['admin'], json=cuerpo)
    assert r.status_code == 200, r.text
    assert r.json()['visibilidad'] == 'todos'
    assert (await api.get(ruta, headers=m['usuario'])).status_code == 200
    doc = await db.articulos_kb.find_one({'_id': ObjectId(articulo_id)})
    assert 'pin_visibilidad' not in doc
    auditoria = await db.auditoria.find_one({'accion': 'kb.editar', 'despues.visibilidad': 'todos'})
    assert auditoria and auditoria['antes']['visibilidad'] == 'equipo_ti'
    assert 'pin_visibilidad' not in auditoria['despues']
