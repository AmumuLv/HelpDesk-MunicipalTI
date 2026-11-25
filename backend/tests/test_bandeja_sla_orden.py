"""Regresiones de SLA y orden antes de paginar en la bandeja."""

from datetime import timedelta

from bson import ObjectId

from app.core.time import utcnow
from tests.test_tickets_horarios import _mundo


async def _caso(db, api, mundo, nombre, **campos):
    respuesta = await api.post("/api/tickets", headers=mundo["usuario"], json={"descripcion": nombre})
    assert respuesta.status_code == 201, respuesta.text
    ticket_id = respuesta.json()["ticket"]["id"]
    await db.tickets.update_one({"_id": ObjectId(ticket_id)}, {"$set": campos})
    return ticket_id


async def _listar(api, mundo, **filtros):
    respuesta = await api.get("/api/tickets", headers=mundo["admin"], params=filtros)
    assert respuesta.status_code == 200, respuesta.text
    return respuesta.json()


async def test_sla_vencido_combina_estado_y_plazo_activo(db, api):
    m = await _mundo(api, "sla-bandeja")
    ahora = utcnow()
    vencido = ahora - timedelta(days=2)
    lejano = ahora + timedelta(days=5)
    nuevo = await _caso(db, api, m, "Primera atención vencida",
                       estado="nuevo", sla_responder_en=vencido, sla_resolver_en=lejano)
    await _caso(db, api, m, "Primera atención a tiempo",
                estado="nuevo", sla_responder_en=lejano, sla_resolver_en=vencido)
    en_progreso = await _caso(db, api, m, "Resolución vencida",
                             estado="en_progreso", sla_responder_en=lejano, sla_resolver_en=vencido)
    await _caso(db, api, m, "Caso cerrado con plazo vencido", estado="cerrado",
                cerrado_en=ahora, sla_responder_en=vencido, sla_resolver_en=vencido)
    sin_plazo = await _caso(db, api, m, "Caso sin plazo efectivo", estado="nuevo",
                           sla_responder_en=None, sla_resolver_en=vencido)

    todos = await _listar(api, m, sla="vencido")
    assert {fila["id"] for fila in todos["items"]} == {nuevo, en_progreso}
    assert all(fila["sla"]["estado"] == "vencido" for fila in todos["items"])
    filtrados = await _listar(api, m, sla="vencido", estado="nuevo")
    assert [fila["id"] for fila in filtrados["items"]] == [nuevo]
    assert (await _listar(api, m, sla="vencido", estado="cerrado"))["total"] == 0
    assert {fila["id"] for fila in (await _listar(api, m, vista="criticos"))["items"]} == {nuevo, en_progreso}
    sin_sla = next(fila for fila in (await _listar(api, m))["items"] if fila["id"] == sin_plazo)
    assert sin_sla["sla"]["estado"] == "sin_configuracion"


async def test_orden_en_servidor_estable_y_paginacion_validada(db, api):
    m = await _mundo(api, "orden-bandeja")
    ahora = utcnow()
    ana = await _caso(db, api, m, "Caso registrado por orden distinto",
                      tecnico_nombre="Ana", actualizado_en=ahora, sla_responder_en=ahora)
    zaira = await _caso(db, api, m, "Caso que queda al final",
                        tecnico_nombre="Zaira", actualizado_en=ahora, sla_responder_en=ahora)
    ana2 = await _caso(db, api, m, "Segundo caso con el mismo nombre",
                       tecnico_nombre="Ana", actualizado_en=ahora, sla_responder_en=ahora)

    for orden, esperados in (("tecnico", [ana, ana2, zaira]),
                             ("actualizacion", sorted([ana, zaira, ana2])),
                             ("sla", sorted([ana, zaira, ana2]))):
        for direccion in ("asc", "desc"):
            ordenados = esperados if direccion == "asc" else esperados[::-1]
            filas = []
            for pagina in (1, 2):
                resultado = await _listar(api, m, orden=orden, direccion=direccion, por_pagina=2, pagina=pagina)
                assert resultado["total"] == 3
                filas.extend(fila["id"] for fila in resultado["items"])
            assert filas == ordenados

    assert (await _listar(api, m, pagina=10000))["items"] == []
    for filtros in ({"pagina": 0}, {"pagina": "dos"}, {"pagina": 2**63},
                    {"por_pagina": 0}, {"por_pagina": 101}, {"direccion": "otra"}):
        respuesta = await api.get("/api/tickets", headers=m["admin"], params=filtros)
        assert respuesta.status_code == 422, respuesta.text
