from bson import ObjectId

from tests.test_tickets_horarios import _mundo


async def test_filtros_distinguen_conjuntos_y_combinan_criterios_en_mongo(db, api):
    mundo = await _mundo(api, 'filtros-equipos')
    admin = mundo['admin']
    zona_a, zona_b = ObjectId(mundo['zona']['id']), ObjectId()
    oficina_a, oficina_b = ObjectId(mundo['oficina']['id']), ObjectId()
    persona = ObjectId(mundo['usuario_id'])
    pc_a, pc_b = ObjectId(), ObjectId()
    ubicacion_a = {'zona_id': zona_a, 'zona_nombre': 'Palacio', 'oficina_id': oficina_a, 'oficina_nombre': 'OTIC'}
    ubicacion_b = {'zona_id': zona_b, 'zona_nombre': 'Complejo', 'oficina_id': oficina_b, 'oficina_nombre': 'COMUNA'}
    await db.conjuntos.insert_many([
        {'_id': ident, 'nombre': 'Computadora N°01', 'numero': 1, 'activo': True, **ubicacion}
        for ident, ubicacion in [(pc_a, ubicacion_a), (pc_b, ubicacion_b)]
    ])

    async def equipo(nombre, ubicacion, **campos):
        datos = {'nombre_equipo': nombre, 'tipo': 'Impresora', 'tipo_normalizado': 'IMPRESORA', 'estado': 'Operativo',
                 'clave_natural': nombre, 'activo': True, 'campos_estado': {}, **ubicacion, **campos}
        return str((await db.activos.insert_one(datos)).inserted_id)

    cpu_a = await equipo('CPU A', ubicacion_a, tipo='CPU', tipo_normalizado='CPU', conjunto_id=pc_a,
                         conjunto_nombre='Computadora N°01', responsable_id=persona, responsable_nombre='Ana Prueba')
    cpu_b = await equipo('CPU B', ubicacion_b, tipo='CPU', tipo_normalizado='CPU', conjunto_id=pc_b,
                         conjunto_nombre='Computadora N°01')
    comun = await equipo('Impresora compartida', ubicacion_a, faltantes_count=2)
    pendiente = await equipo('Equipo del Excel', ubicacion_a, responsable_nombre='Persona sin cuenta')
    laptop = await equipo('Laptop de Ana', ubicacion_a, tipo='Laptop', tipo_normalizado='LAPTOP',
                          responsable_id=persona, responsable_nombre='Ana Prueba', propiedad='Propio')

    comprobaciones = [
        ({}, {cpu_a, cpu_b, comun, pendiente, laptop}),
        ({'alcance_conjunto': 'agrupados'}, {cpu_a, cpu_b}),
        ({'alcance_conjunto': 'independientes'}, {comun, pendiente, laptop}),
        ({'responsable_id': str(persona)}, {cpu_a, laptop}),
        ({'oficina_id': str(oficina_a)}, {cpu_a, comun, pendiente, laptop}),
        ({'zona_id': str(zona_b)}, {cpu_b}),
        ({'texto': 'Computadora N.º 1'}, {cpu_a, cpu_b}),
        ({'activo_id': laptop}, {laptop}),
        ({'conjunto_id': str(pc_a), 'responsable_id': str(persona), 'tipo': 'CPU', 'estado': 'Operativo'}, {cpu_a}),
        ({'solo_uso_comun': True, 'oficina_id': str(oficina_a)}, {comun}),
        ({'responsables_pendientes': True}, {pendiente}),
        ({'solo_uso_comun': True, 'responsables_pendientes': True}, set()),
        ({'solo_faltantes': True}, {comun}),
        ({'propiedad': 'Propio'}, {laptop}),
    ]
    for filtros, esperado in comprobaciones:
        respuesta = await api.get('/api/activos', params=filtros, headers=admin)
        assert respuesta.status_code == 200, respuesta.text
        assert {item['id'] for item in respuesta.json()['items']} == esperado, filtros
        assert respuesta.json()['total'] == len(esperado), filtros

    for filtros, esperado in [({}, {str(pc_a), str(pc_b)}), ({'oficina_id': str(oficina_a)}, {str(pc_a)}),
                               ({'responsable_id': str(persona)}, {str(pc_a)})]:
        respuesta = await api.get('/api/conjuntos', params={'resumen': True, **filtros}, headers=admin)
        assert respuesta.status_code == 200, respuesta.text
        assert {item['id'] for item in respuesta.json()['items']} == esperado
    opciones = await api.get('/api/activos/opciones-filtros', params={'oficina_id': str(oficina_a)}, headers=admin)
    assert opciones.status_code == 200, opciones.text
    assert opciones.json()['responsables'] == [{'id': str(persona), 'nombre': 'Ana Prueba', 'tiene_foto': False}]
    assert 'Propio' in opciones.json()['propiedades']
    assert (await api.get('/api/activos/opciones-filtros', headers=mundo['usuario'])).status_code == 403
