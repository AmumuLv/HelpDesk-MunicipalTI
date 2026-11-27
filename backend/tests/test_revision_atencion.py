from bson import ObjectId

from tests.test_destinos_reales_ticket import patrimonio
from tests.test_tickets_horarios import _mundo


async def test_diagnostico_identificado_respeta_el_reporte_original(db, api):
    m = await _mundo(api, 'causa-incidencia')
    _, equipos = await patrimonio(db, m)
    r = await api.post('/api/tickets', headers=m['usuario'], json={
        'tipo_problema': 'Impresora', 'descripcion': 'La impresora no responde en mi oficina',
        'reporte_para': 'oficina',
    })
    ruta = '/api/tickets/' + r.json()['ticket']['id']
    campos = {'diagnostico_causa': 'Se comprobó el desgaste del rodillo de arrastre.',
              'falla_fisica_confirmada': True}
    assert (await api.patch(ruta, headers=m['usuario'], json=campos)).status_code == 403
    assert (await api.patch(ruta, headers=m['tecnico'], json=campos)).status_code == 422
    detalle = await api.patch(ruta, headers=m['tecnico'], json={**campos, 'activo_id': str(equipos['Impresora'])})
    assert detalle.status_code == 200, detalle.text
    assert detalle.json()['diagnostico_causa'] == campos['diagnostico_causa']
    assert detalle.json()['falla_fisica_confirmada'] is True
    assert detalle.json()['descripcion'] == 'La impresora no responde en mi oficina'
    assert (await api.get(ruta, headers=m['usuario'])).json()['diagnostico_causa'] == campos['diagnostico_causa']
    doc = await db.tickets.find_one({'_id': ObjectId(r.json()['ticket']['id'])})
    assert doc['activo_diagnostico_id'] == equipos['Impresora']
    for codigo, falla, eliminado in [('LAB-FALLA-REPETIDA', True, False),
                                    ('LAB-SINTOMA', False, False), ('LAB-FALLA-ELIMINADA', True, True)]:
        otro = {**doc, 'codigo': codigo, 'falla_fisica_confirmada': falla, 'eliminado': eliminado}
        otro.pop('_id')
        await db.tickets.insert_one(otro)
    lista = await api.get('/api/tickets', headers=m['admin'], params={'falla_fisica_confirmada': True})
    assert lista.status_code == 200 and lista.json()['total'] == 2, lista.text
    resumen = await api.get('/api/tickets/resumen', headers=m['admin'])
    assert resumen.json()['equipos_con_falla_confirmada'] == 1
    assert resumen.json()['total'] == 3


async def test_calificacion_conserva_al_tecnico_del_cierre_despues_de_reasignar(db, api):
    m = await _mundo(api, 'calificacion-tecnico')
    creado = await api.post('/api/tickets', headers=m['usuario'], json={
        'tipo_problema': 'Otro', 'descripcion': 'Necesito apoyo con el equipo de oficina',
    })
    ticket_id = ObjectId(creado.json()['ticket']['id'])
    ruta = f'/api/tickets/{ticket_id}'
    r = await api.post(ruta + '/asignar', headers=m['admin'], json={
        'tecnico_id': m['tecnico_id'], 'confirmar_fuera_de_horario': True,
    })
    assert r.status_code == 200, r.text
    cierre = await api.post(ruta + '/estado', headers=m['tecnico'], json={
        'estado': 'cerrado', 'nota_resolucion': 'Se completó la configuración del equipo.',
    })
    assert cierre.status_code == 200, cierre.text
    admin = await api.get('/api/auth/sesion', headers=m['admin'])
    r = await api.post(ruta + '/asignar', headers=m['admin'], json={
        'tecnico_id': admin.json()['id'], 'confirmar_fuera_de_horario': True,
    })
    assert r.status_code == 200, r.text
    r = await api.post(ruta + '/valorar', headers=m['usuario'], json={'puntuacion': 5})
    assert r.status_code == 200, r.text
    doc = await db.tickets.find_one({'_id': ticket_id})
    assert doc['tecnico_valorado_id'] == ObjectId(m['tecnico_id'])
    assert doc['tecnico_id'] != doc['tecnico_valorado_id']
    panel = await api.get('/api/equipo-ti/panel', headers=m['admin'])
    datos = {t['tecnico_id']: t for t in panel.json()['items']}
    assert datos[m['tecnico_id']]['valoraciones_atencion'] == 1
    assert datos[m['tecnico_id']]['satisfaccion_atencion'] == 5
    assert datos[admin.json()['id']]['satisfaccion_atencion'] is None
