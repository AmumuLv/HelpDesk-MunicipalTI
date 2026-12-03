"""Recorridos de contexto, predicción y prevención en una base ficticia."""
import json
from datetime import date, timedelta
from uuid import uuid4

from bson import ObjectId
import pytest

from app.core.ids import rango_fechas
from app.core.time import local_date, utcnow
from app.services import analitica_service, sla_service, versiones_predictivas
from app.services.modelo_predictivo import entrenar_y_evaluar
from tests.test_analisis_flujos import _tickets
from tests.test_gobernanza_y_reportes import _mundo
from tests.test_modelo_validado import historia_ficticia


@pytest.mark.parametrize('referencia, esperado', [
    (date(2027, 1, 10), (date(2026, 12, 1), date(2026, 12, 31))),
    (date(2028, 3, 1), (date(2028, 2, 1), date(2028, 2, 29))),
])
def test_mes_anterior_en_cambios_de_anio_y_bisiesto(referencia, esperado):
    assert rango_fechas('mes_anterior', referencia) == esperado


async def _preguntar(api, cab, texto, **opciones):
    return await api.post('/api/ia/asistente', headers=cab, json={'pregunta': texto, **opciones})


def _resultado(respuesta):
    assert respuesta.status_code == 200, respuesta.text
    return respuesta.json()


async def test_seguimientos_coinciden_con_mongo_y_no_escriben_en_inventario(db, api):
    mundo = await _mundo(api, 'contexto')
    cab = mundo['admin']
    oficina = ObjectId(mundo['oficina']['id'])
    hoy = local_date()
    mes_anterior = hoy.replace(day=1) - timedelta(days=1)
    hoy_utc = utcnow()
    equipo = ObjectId()
    await db.activos.insert_many([
        {'_id': equipo, 'nombre_equipo': 'CPU Ficticio', 'clave_natural': 'contexto-cpu', 'tipo': 'CPU', 'oficina_id': oficina, 'campos_estado': {}, 'activo': True},
        {'nombre_equipo': 'Monitor Ficticio', 'clave_natural': 'contexto-monitor', 'tipo': 'Monitor', 'oficina_id': oficina, 'campos_estado': {}, 'activo': True},
        {'nombre_equipo': 'Mouse ajeno', 'clave_natural': 'contexto-mouse', 'tipo': 'Mouse', 'oficina_id': ObjectId(), 'campos_estado': {}, 'activo': True},
    ])
    base = {'oficina_id': oficina, 'oficina_nombre': 'COMUNA', 'activo_id': equipo}
    await _tickets(db, [
        {**base, 'codigo': 'CONT-HOY', 'creado_en': hoy_utc - timedelta(seconds=1), 'sla_responder_en': hoy_utc + timedelta(hours=2), 'sla_resolver_en': hoy_utc - timedelta(hours=1)},
        {**base, 'codigo': 'CONT-ANT-', 'creado_en': analitica_service._a_utc(mes_anterior), 'sla_responder_en': hoy_utc - timedelta(hours=2), 'sla_resolver_en': hoy_utc + timedelta(hours=30)},
        {**base, 'codigo': 'CONT-ANT+', 'creado_en': analitica_service._a_utc(mes_anterior), 'estado': 'cerrado'},
        {**base, 'codigo': 'CONT-BORR', 'creado_en': hoy_utc - timedelta(seconds=1), 'eliminado': True},
        {**base, 'codigo': 'CONT-LEJ', 'creado_en': hoy_utc - timedelta(seconds=1), 'sla_responder_en': hoy_utc + timedelta(hours=30), 'sla_resolver_en': hoy_utc + timedelta(hours=2)},
    ])
    antes = {c: await db[c].find().sort('_id').to_list(None) for c in ('tickets', 'activos')}
    primero = _resultado(await _preguntar(api, cab, 'Resumen del servicio hoy en la oficina COMUNA'))
    id_chat = primero['conversacion_id']
    anterior = _resultado(await _preguntar(api, cab, '¿Y el mes pasado?', conversacion_id=id_chat))
    vencidos = _resultado(await _preguntar(api, cab, '¿Y los vencidos?', conversacion_id=id_chat))
    inventario = _resultado(await _preguntar(api, cab, '¿Qué equipos tiene esa oficina?', conversacion_id=id_chat))
    proximos = _resultado(await _preguntar(api, cab, '¿Qué tickets están próximos a vencer en la oficina COMUNA?'))
    repetidos = _resultado(await _preguntar(api, cab, '¿Qué equipos tienen incidencias repetidas en la oficina COMUNA este año?'))
    aumento = _resultado(await _preguntar(api, cab, '¿Qué oficinas tuvieron un aumento de tickets?', filtros={
        'desde': hoy.isoformat(), 'hasta': hoy.isoformat(),
    }))
    assert anterior['alcance_consulta'] == 'Oficina: COMUNA'
    assert vencidos['fuentes'] == ['tickets_pendientes_detalle']
    assert inventario['fuentes'] == ['equipos_oficina']
    assert all(e['href'].startswith('/panel/equipos/') for e in inventario['enlaces'])
    mes = {'$gte': analitica_service._a_utc(mes_anterior.replace(day=1)),
           '$lt': analitica_service._a_utc(hoy.replace(day=1))}
    filtro = {'oficina_id': oficina, 'creado_en': mes, 'eliminado': {'$ne': True}}
    total_mes = await db.tickets.count_documents(filtro)
    total_vencidos = await db.tickets.count_documents({**filtro, 'estado': 'nuevo', 'sla_responder_en': {'$lt': hoy_utc}})
    total_equipos = await db.activos.count_documents({'oficina_id': oficina, 'activo': True})
    assert f'{total_mes} tickets' in anterior['texto']
    assert mes_anterior.strftime('%d/%m/%Y') in vencidos['texto']
    assert len(vencidos['tabla']['filas']) == total_vencidos
    assert len(inventario['tabla']['filas']) == total_equipos
    proximos_mongo = await db.tickets.find({
        'oficina_id': oficina, 'estado': 'nuevo', 'eliminado': {'$ne': True},
        'sla_responder_en': {'$gt': hoy_utc, '$lt': hoy_utc + timedelta(hours=24)},
    }, {'codigo': 1}).to_list(20)
    assert [f['codigo'] for f in proximos['tabla']['filas']] == [f['codigo'] for f in proximos_mongo] == ['CONT-HOY']
    assert 'Alerta por reglas' in proximos['texto']
    assert repetidos['tabla']['filas'][0]['equipo'] == 'CPU Ficticio'
    assert aumento['fuentes'] == ['oficinas_en_aumento']
    for c, documentos in antes.items():
        assert await db[c].find().sort('_id').to_list(None) == documentos
    print('CONVERSACIÓN FICTICIA:', json.dumps({
        'preguntas': ['Resumen del servicio hoy en la oficina COMUNA', '¿Y el mes pasado?', '¿Y los vencidos?', '¿Qué equipos tiene esa oficina?'],
        'respuestas': [primero['texto'], anterior['texto'], vencidos['texto'], inventario['texto']],
        'consulta_directa_mongo': {'tickets_mes_anterior': total_mes, 'vencidos': total_vencidos, 'equipos': total_equipos, 'proximos': len(proximos_mongo)},
    }, ensure_ascii=True))


async def test_aislamiento_revocacion_y_caducidad_del_contexto(db, api):
    mundo = await _mundo(api, 'caducidad')
    tecnico, admin = mundo['tecnico'], mundo['admin']
    permisos_url = '/api/permisos/tecnicos/' + mundo['tecnico_id']
    for cambio in (True, False):
        cambio_permiso = await api.put(permisos_url, headers=admin, json={
            'cambios': {'analitica.ver': cambio}, 'motivo': 'Prueba ficticia de acceso durante una conversación',
        })
        assert cambio_permiso.status_code == 200, cambio_permiso.text
        if cambio:
            consulta = _resultado(await _preguntar(api, tecnico, 'Resumen del servicio', solicitud_id=str(uuid4())))
            chat = consulta['conversacion_id']
            ruta = '/api/ia/asistente/conversaciones/' + chat
            assert (await api.get(ruta, headers=admin)).status_code == 403
            assert (await _preguntar(api, tecnico, '¿Y el mes pasado?', conversacion_id=chat)).status_code == 200
            # Simula una respuesta histórica reservada que perteneció a la
            # cuenta antes del cambio de rol o de permisos.
            restringida = (await db.conversaciones_ia.insert_one({
                'usuario_id': ObjectId(mundo['tecnico_id']), 'titulo': 'Consulta antigua',
                'mensajes': [{'rol': 'assistant', 'texto': 'Resultado de auditoría reservado',
                              'fuentes': ['auditoria_cambios'],
                              'contexto_consulta': {'herramienta': 'auditoria_cambios'}}],
            })).inserted_id
            consulta_antigua = _resultado(await api.get('/api/ia/asistente/conversaciones/' + str(restringida), headers=tecnico))
            assert 'permiso' in consulta_antigua['mensajes'][0]['texto']
            assert not consulta_antigua['mensajes'][0]['fuentes']
            assert (await _preguntar(api, tecnico, '¿Y el mes pasado?', conversacion_id=str(restringida))).status_code == 403
    assert (await _preguntar(api, tecnico, '¿Y el mes pasado?', conversacion_id=chat)).status_code == 403
    assert (await api.get(ruta, headers=tecnico)).status_code == 403

    creado = _resultado(await _preguntar(api, admin, 'Resumen del servicio'))
    chat = ObjectId(creado['conversacion_id'])
    await db.conversaciones_ia.update_one({'_id': chat}, {'$set': {
        'mensajes.1.contexto_consulta.caduca_en': (utcnow() - timedelta(seconds=1)).isoformat(),
    }})
    respuesta = _resultado(await _preguntar(api, admin, '¿Y el mes pasado?', conversacion_id=str(chat)))
    assert respuesta['puede_responder'] is False
    assert 'resultado reciente' in respuesta['texto']
    assert not respuesta['fuentes']


async def test_usa_modelo_real_del_prompt_once_y_suprime_probabilidad_sin_publicar(db, api):
    mundo = await _mundo(api, 'riesgo-contexto')
    cab = mundo['admin']
    equipo = (await db.activos.insert_one({
        'nombre_equipo': 'Laptop Ficticia', 'tipo': 'Laptop', 'activo': True,
        'oficina_id': ObjectId(mundo['oficina']['id']), 'campos_estado': {},
        'creado_en': utcnow() - timedelta(days=500), 'estado': 'En reparación',
    })).inserted_id
    pregunta = f'¿Cuál es el riesgo del equipo «{equipo}»?'
    sin_modelo = _resultado(await _preguntar(api, cab, pregunta))
    assert 'Datos insuficientes' in sin_modelo['texto']
    assert 'Historial observado' in sin_modelo['texto']
    assert 'Alertas por reglas' in sin_modelo['texto']
    assert '%' not in sin_modelo['texto']
    assert sin_modelo['enlaces'][0]['href'] == f'/panel/equipos/{equipo}'
    conjunto = historia_ficticia()
    resultado = entrenar_y_evaluar(conjunto)
    assert resultado['estado'] == 'validado'
    version = await versiones_predictivas.registrar_candidato(resultado, fuente='ficticia', db=db)
    calidad = _resultado(await _preguntar(api, cab, '¿Cuál es la calidad y la fecha del modelo predictivo?'))
    assert 'aún no está publicado' in calidad['texto']
    assert '%' not in _resultado(await _preguntar(api, cab, pregunta))['texto']
    await versiones_predictivas.publicar(version, conjunto, db=db)
    publicado = _resultado(await _preguntar(api, cab, pregunta))
    assert 'Predicción validada' in publicado['texto']
    assert version in publicado['texto']
    assert 'Fecha de evaluación' in publicado['texto']
    assert 'Error Brier' in publicado['texto']
    proyeccion = _resultado(await _preguntar(api, cab, '¿Cuál es la proyección de tickets?'))
    assert 'Todavía no se puede proyectar' in proyeccion['texto']
    assert proyeccion['suficiente_datos'] is False
    assert not proyeccion['tabla']
    hoy = local_date()
    await _tickets(db, [
        {'creado_en': analitica_service._a_utc(hoy - timedelta(days=d))}
        for d in range(1, 205, 7)
    ])
    validada = _resultado(await _preguntar(api, cab, '¿Cuál es la proyección de tickets?'))
    assert 'pronóstico validado' in validada['texto']
    assert validada['suficiente_datos'] is True
    assert len(validada['tabla']['filas']) == 30
    assert validada['tabla']['filas'][0]['fecha'] == hoy.isoformat()


async def test_pagina_del_inventario_conserva_la_oficina_y_no_repite_filas(db, api):
    mundo = await _mundo(api, 'paginacion-contexto')
    oficina = ObjectId(mundo['oficina']['id'])
    await db.activos.insert_many([
        {'nombre_equipo': f'Activo paginado {i}', 'clave_natural': f'pagina-{i}', 'tipo': 'CPU',
         'oficina_id': oficina, 'campos_estado': {}, 'activo': True}
        for i in range(13)
    ])
    primero = _resultado(await _preguntar(api, mundo['admin'], 'Resumen del servicio en la oficina COMUNA'))
    id_chat = primero['conversacion_id']
    listado = _resultado(await _preguntar(api, mundo['admin'], '¿Qué equipos tiene esa oficina?', conversacion_id=id_chat))
    assert 'Página 2' in listado['seguimientos']
    segunda = _resultado(await _preguntar(api, mundo['admin'], 'Página 2', conversacion_id=id_chat))
    assert len(listado['enlaces']) == 10
    assert len(segunda['enlaces']) == 3
    assert not {e['href'] for e in listado['enlaces']} & {e['href'] for e in segunda['enlaces']}
    assert segunda['alcance_consulta'] == listado['alcance_consulta'] == 'Oficina: COMUNA'


async def test_explain_lectura_acotada_por_oficina(db):
    oficina = ObjectId()
    hoy = local_date()
    consulta = await analitica_service._match({'oficina_id': oficina}, hoy, hoy)
    ahora = utcnow()
    await _tickets(db, [
        {'oficina_id': oficina if i < 12 else ObjectId(), 'creado_en': ahora - timedelta(seconds=i),
         'estado': 'nuevo' if i % 2 else 'en_progreso',
         'sla_responder_en': ahora + timedelta(hours=i + 1),
         'sla_resolver_en': ahora + timedelta(hours=i + 1)}
        for i in range(150)
    ])
    plan = await db.command('explain', {'find': 'tickets', 'filter': consulta, 'limit': 10}, verbosity='executionStats')
    estadisticas = plan['executionStats']
    resumen = {'plan': plan['queryPlanner']['winningPlan'], 'devueltos': estadisticas['nReturned'],
               'documentos': estadisticas['totalDocsExamined'], 'claves': estadisticas['totalKeysExamined']}
    assert resumen['devueltos'] <= 10
    print('EXPLAIN FICTICIO POR OFICINA:', json.dumps(resumen, default=str, ensure_ascii=True))
    proximos_filtro = await analitica_service._match({'solo_abiertos': True}, hoy, hoy)
    proximos_filtro['$and'].append(sla_service.filtro_plazo_activo({
        '$gt': ahora, '$lt': ahora + timedelta(hours=24),
    }))
    proximos = {'aggregate': 'tickets', 'pipeline': [
        {'$match': proximos_filtro},
        {'$set': {'_plazo_activo': sla_service.expresion_plazo_activo()}},
        {'$sort': {'_plazo_activo': 1, 'creado_en': 1, '_id': 1}},
        {'$limit': 20},
    ], 'cursor': {}}
    plan_plazo = await db.command('explain', proximos, verbosity='executionStats')
    cursor = next(etapa['$cursor'] for etapa in plan_plazo['stages'] if '$cursor' in etapa)
    estadisticas = cursor['executionStats']
    limite = next(etapa for etapa in plan_plazo['stages'] if '$sort' in etapa)
    salida = {'plan': cursor['queryPlanner']['winningPlan'], 'devueltos': limite['nReturned'],
              'documentos': estadisticas['totalDocsExamined'], 'claves': estadisticas['totalKeysExamined']}
    assert limite['$sort']['limit'] == 20
    assert salida['devueltos'] <= 20
    assert 'ix_tickets_plazo_registrado' in await db.tickets.index_information()
    print('EXPLAIN FICTICIO PLAZOS:', json.dumps(salida, default=str, ensure_ascii=True))
