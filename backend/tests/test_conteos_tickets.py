"""Conteos de tickets y conjuntos conservados en una réplica ficticia."""

import csv
from datetime import timedelta
from io import StringIO

from bson import ObjectId

from app.core.time import local_date, utcnow
from app.services import analisis_operacion, analitica_service, notificaciones_service
from tests.test_destinos_reales_ticket import patrimonio
from tests.test_tickets_horarios import _mundo


async def test_mismo_conjunto_en_bandeja_exportacion_y_analisis(db, api):
    m = await _mundo(api, 'conteos-unificados')
    original, equipos = await patrimonio(db, m)
    oficina = ObjectId(m['oficina']['id'])
    destino = (await db.conjuntos.insert_one({
        'nombre': 'Conjunto de destino', 'numero': 2, 'oficina_id': oficina, 'activo': True,
    })).inserted_id
    cpu = equipos['CPU']
    await db.activos.update_one({'_id': cpu}, {'$set': {'conjunto_id': destino}})
    ahora = utcnow()
    hoy = local_date()
    categoria = 'Categoría retirada de laboratorio'
    await db.auditoria.insert_many([
        {'entidad': 'activo', 'entidad_id': str(cpu), 'accion': 'activo.editar', 'resultado': 'ok',
         'fecha': ahora - timedelta(hours=2), 'antes': {'conjunto_id': None}, 'despues': {'conjunto_id': original}},
        {'entidad': 'activo', 'entidad_id': str(cpu), 'accion': 'activo.editar', 'resultado': 'ok',
         'fecha': ahora - timedelta(minutes=10), 'antes': {'conjunto_id': original}, 'despues': {'conjunto_id': destino}},
    ])
    muestras = []
    for n in range(14):
        ticket = {
            'codigo': f'TKT-LAB-{n}', 'asunto': 'Caso ficticio de conteo', 'origen': 'usuario',
            'estado': 'cerrado' if n == 0 else 'nuevo', 'prioridad': 'media',
            'creado_en': ahora - timedelta(hours=1) if n == 11 else ahora,
            'actualizado_en': ahora, 'oficina_id': oficina, 'oficina_nombre': m['oficina']['nombre'],
            'activo_id': cpu, 'reportante_id': ObjectId(m['usuario_id']), 'categoria': categoria,
            'eliminado': n == 13,
        }
        if n < 11 or n == 13:
            ticket['conjunto_id'] = original
        muestras.append(ticket)
    await db.tickets.insert_many(muestras)
    await db.tickets.update_one({'codigo': 'TKT-LAB-0'}, {'$set': {'oficina_nombre': 'Nombre anterior'}})
    base = {'fecha_desde': (hoy-timedelta(days=1)).isoformat(), 'fecha_hasta': hoy.isoformat(),
            'oficina_id': str(oficina), 'categoria': categoria}

    async def bandeja(**extra):
        r = await api.get('/api/tickets', params={**base, **extra}, headers=m['admin'])
        assert r.status_code == 200, r.text
        return r.json()

    assert (await bandeja())['total'] == 13
    assert (await bandeja(solo_abiertos='true'))['total'] == 12
    assert (await bandeja(estado='cerrado'))['total'] == 1
    resumen = await api.get('/api/analitica/resumen', headers=m['admin'])
    assert resumen.status_code == 200, resumen.text
    assert resumen.json()['tickets_abiertos'] == 12
    assert resumen.json()['top_oficinas'] == [{'oficina': m['oficina']['nombre'], 'total': 13}]
    assert (await bandeja(conjunto_id=str(destino)))['total'] == 0
    esperado = {f'TKT-LAB-{i}' for i in range(12)}
    listado = await bandeja(conjunto_id=str(original))
    assert {fila['codigo'] for fila in listado['items']} == esperado

    pedido = await api.post('/api/exportaciones', headers=m['admin'], json={
        'tipo': 'tickets', 'formato': 'csv', 'filtros': {**base, 'conjunto_id': str(original)},
    })
    assert pedido.status_code in (200, 201), pedido.text
    archivo = await api.get('/api' + pedido.json()['descarga_url'], headers=m['admin'])
    assert archivo.status_code == 200, archivo.text
    filas = list(csv.DictReader(StringIO(archivo.content.decode('utf-8-sig')), delimiter=';'))
    assert {fila['Ticket'] for fila in filas} == esperado
    assert len(filas) == len(esperado)

    filtros = {'desde': base['fecha_desde'], 'hasta': base['fecha_hasta'], 'oficina_id': oficina,
               'categoria': categoria, 'conjunto_id': original}
    kpis = await analitica_service.kpis(filtros)
    assert (kpis['tickets_analizados'], kpis['cerrados']) == (12, 1)
    charla = await api.post('/api/ia/asistente', headers=m['admin'], json={
        'pregunta': f'Resumen del servicio en la categoría «{categoria}»',
        'filtros': {'desde': base['fecha_desde'], 'hasta': base['fecha_hasta'],
                    'oficina_id': str(oficina), 'conjunto_id': str(original)},
    })
    assert charla.status_code == 200, charla.text
    assert '12 tickets' in charla.json()['texto']
    assert charla.json()['filtros_consulta']['conjunto_id'] == str(original)
    assert charla.json()['filtros_consulta']['categoria'] == categoria
    ranking = await analitica_service.ranking_conjuntos({k: v for k, v in filtros.items() if k != 'conjunto_id'})
    assert {fila['id']: fila['total'] for fila in ranking['items']} == {str(original): 12}
    pendiente = await analisis_operacion.tickets_pendientes(filtros, {'modo': 'antiguos', 'limite': 20},
                                                            usuario={'rol': 'administrador'})
    assert {fila['codigo'] for fila in pendiente['tabla']['filas']} == esperado - {'TKT-LAB-0'}


async def test_asignados_reportados_y_notificaciones_son_conteos_distintos(db, api):
    m = await _mundo(api, 'avisos-tickets')
    tecnico = ObjectId(m['tecnico_id'])
    otro = ObjectId(m['usuario_id'])
    base = {'asunto': 'Incidencia ficticia', 'origen': 'usuario', 'estado': 'nuevo',
            'prioridad': 'media', 'creado_en': utcnow()}
    casos = await db.tickets.insert_many([
        {**base, 'codigo': 'LAB-ASIGNADO', 'tecnico_id': tecnico, 'reportante_id': otro},
        {**base, 'codigo': 'LAB-REPORTADO', 'reportante_id': tecnico},
    ])
    for numero in (1, 2):
        await notificaciones_service.crear(tecnico, f'Aviso {numero}', 'Movimiento del mismo caso',
                                             ticket_id=casos.inserted_ids[0])
    resumen = await api.get('/api/tickets/resumen', headers=m['tecnico'])
    assert resumen.status_code == 200, resumen.text
    assert (resumen.json()['mios'], resumen.json()['reportados_por_mi']) == (1, 1)
    lista = await api.get('/api/tickets', params={'vista': 'reportados_por_mi'}, headers=m['tecnico'])
    assert [t['codigo'] for t in lista.json()['items']] == ['LAB-REPORTADO']
    avisos = await api.get('/api/notificaciones', headers=m['tecnico'])
    assert avisos.status_code == 200, avisos.text
    assert avisos.json()['no_leidas'] == 2
    assert {n['ticket_id'] for n in avisos.json()['items']} == {str(casos.inserted_ids[0])}
