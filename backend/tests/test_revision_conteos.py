from datetime import timedelta

from bson import ObjectId

from app.core.time import utcnow
from tests.test_tickets_horarios import _mundo


async def test_totales_historicos_y_orden_de_cierre_coinciden_con_bandeja(db, api):
    m = await _mundo(api, 'conteo-historico')
    ahora = utcnow()
    base = {'asunto': 'Incidencia ficticia', 'origen': 'usuario', 'prioridad': 'media',
            'creado_en': ahora - timedelta(days=3), 'actualizado_en': ahora,
            'zona_id': ObjectId(m['zona']['id']), 'oficina_id': ObjectId(m['oficina']['id']),
            'oficina_nombre': m['oficina']['nombre']}
    await db.tickets.insert_many([
        {**base, 'codigo': 'LAB-ANTERIOR', 'estado': 'cerrado', 'resuelto_en': ahora - timedelta(days=2)},
        {**base, 'codigo': 'LAB-RECIENTE', 'estado': 'cerrado', 'cerrado_en': ahora},
        {**base, 'codigo': 'LAB-REABIERTO', 'estado': 'en_progreso', 'cerrado_en': ahora - timedelta(days=1), 'veces_reabierto': 1},
        {**base, 'codigo': 'LAB-ELIMINADO', 'estado': 'nuevo', 'categoria': 'Descartado', 'eliminado': True},
    ])
    for plural, campo, dato in [('zonas', 'zona_id', m['zona']), ('oficinas', 'oficina_id', m['oficina'])]:
        r = await api.get(f"/api/{plural}/{dato['id']}", headers=m['admin'])
        assert r.status_code == 200, r.text
        datos = r.json()
        for clave, filtros, esperado in [('tickets_total', {}, 3),
                ('tickets_abiertos', {'solo_abiertos': 'true'}, 1),
                ('tickets_cerrados', {'estado': 'cerrado'}, 2)]:
            r = await api.get('/api/tickets', headers=m['admin'], params={campo: dato['id'], **filtros})
            assert r.status_code == 200, r.text
            assert datos[clave] == r.json()['total'] == esperado

    for direccion, esperado in [
        ('asc', ['LAB-ANTERIOR', 'LAB-RECIENTE', 'LAB-REABIERTO']),
        ('desc', ['LAB-RECIENTE', 'LAB-ANTERIOR', 'LAB-REABIERTO']),
    ]:
        consulta = {'oficina_id': m['oficina']['id'], 'orden': 'cierre', 'direccion': direccion}
        r = await api.get('/api/tickets', headers=m['admin'], params={**consulta, 'pagina': 1, 'por_pagina': 1})
        assert r.status_code == 200, r.text
        assert [t['codigo'] for t in r.json()['items']] == esperado[:1]
        r = await api.get('/api/tickets', headers=m['admin'], params=consulta)
        assert [t['codigo'] for t in r.json()['items']] == esperado


async def test_perfil_distingue_personales_reportados_y_asignados(db, api):
    m = await _mundo(api, 'actividad-perfil')
    persona, otra = ObjectId(m['tecnico_id']), ObjectId(m['usuario_id'])
    ahora = utcnow()
    base = {'asunto': 'Incidencia ficticia', 'origen': 'usuario', 'prioridad': 'media',
            'estado': 'nuevo', 'creado_en': ahora, 'actualizado_en': ahora}
    await db.tickets.insert_many([
        {**base, 'codigo': 'LAB-PROPIO', 'reportante_id': persona, 'afectado_id': persona},
        {**base, 'codigo': 'LAB-OFICINA', 'reportante_id': persona, 'afectado_id': persona, 'reporte_para': 'oficina'},
        {**base, 'codigo': 'LAB-COMPANERO', 'reportante_id': persona, 'afectado_id': otra},
        {**base, 'codigo': 'LAB-ASIGNADO', 'reportante_id': otra, 'afectado_id': otra, 'tecnico_id': persona},
        {**base, 'codigo': 'LAB-ELIMINADO', 'reportante_id': persona, 'afectado_id': persona, 'eliminado': True},
    ])
    ruta = f'/api/usuarios/{persona}'
    r = await api.get(ruta, headers=m['admin'])
    assert r.status_code == 200, r.text
    perfil = r.json()
    assert (perfil['tickets_creados'], perfil['tickets_activos'], perfil['carga_actual'], perfil['tickets_terceros']) == (3, 1, 1, 2)
    for relacion, cantidad in [('afectado', 1), ('terceros', 2), ('asignados', 1)]:
        r = await api.get(ruta + '/tickets', headers=m['admin'], params={'relacion': relacion})
        assert r.status_code == 200, r.text
        assert r.json()['total'] == cantidad
