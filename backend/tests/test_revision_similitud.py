from bson import ObjectId

from app.core.time import utcnow
from app.services.similitud_incidencias import cercania
from tests.test_tickets_horarios import _mundo


def test_vecinos_priorizan_la_coincidencia_y_devuelven_posiciones():
    textos = ['fallo de impresión en la bandeja', 'ventilador ruidoso', 'impresora con fallo de impresión en la bandeja']
    vecinos = cercania(textos[2], textos, 2)
    assert vecinos[0] == (2, 1.0)
    assert vecinos[1][0] == 0
    assert cercania('zzz xxx', textos, 2) == []


async def test_sugerencias_recuperan_solo_casos_cerrados_autorizados(db, api):
    m = await _mundo(api, 'vecinos')
    ahora = utcnow()
    base = {'estado': 'cerrado', 'prioridad': 'media', 'origen': 'usuario', 'creado_en': ahora, 'actualizado_en': ahora,
            'cerrado_en': ahora, 'asunto': 'Impresora atasca papel en la bandeja', 'nota_resolucion': 'Ajuste de la bandeja'}
    await db.tickets.insert_many([
        {**base, 'codigo': 'LAB-CERRADO'},
        {**base, 'codigo': 'LAB-BORRADO', 'eliminado': True},
        {**base, 'codigo': 'LAB-ABIERTO', 'estado': 'en_progreso'},
        {**base, 'codigo': 'LAB-SIN-SOLUCION', 'nota_resolucion': None},
    ])
    objetivo = (await db.tickets.insert_one({
        **base, 'codigo': 'LAB-NUEVO', 'estado': 'nuevo', 'reportante_id': ObjectId(m['usuario_id']),
    })).inserted_id
    await db.usuarios.update_many({}, {'$set': {'preferencias.recomendaciones_ia': True}})
    ruta = f'/api/tickets/{objetivo}/ia'
    r = await api.get(ruta, headers=m['tecnico'])
    assert r.status_code == 200, r.text
    assert [t['codigo'] for t in r.json()['soluciones_similares']] == ['LAB-CERRADO']
    coincidencia = r.json()['soluciones_similares'][0]
    assert coincidencia['mi_revision'] is None
    voto = {'sugerido_id': coincidencia['id'], 'util': True}
    assert (await api.post(ruta + '/similitud/revision', json=voto, headers=m['usuario'])).status_code == 403
    for util in [False, True]:
        guardado = await api.post(ruta + '/similitud/revision', json={**voto, 'util': util}, headers=m['tecnico'])
        assert guardado.status_code == 200, guardado.text
    assert await db.ia_revision_similitud.count_documents({}) == 1
    assert (await api.get(ruta, headers=m['tecnico'])).json()['soluciones_similares'][0]['mi_revision'] is True
    trabajador = await api.get(ruta, headers=m['usuario'])
    assert trabajador.status_code in (200, 403)
    assert not trabajador.json().get('soluciones_similares')
