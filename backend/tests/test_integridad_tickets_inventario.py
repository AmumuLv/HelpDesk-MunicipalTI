"""Carreras del API contra una réplica MongoDB de laboratorio."""
import asyncio
from uuid import UUID

from bson import ObjectId
import pytest

from app.core.config import settings
from app.scripts.verificar_integridad import comprobar
from app.services import ticket_service
from tests.conftest import equipo_para_persona
from tests.test_tickets_horarios import _mundo


@pytest.fixture(autouse=True)
async def asegurar_integridad_al_final(db):
    yield
    resultado = await comprobar(db)
    assert resultado["total"] == 0, resultado


def _reporte():
    return {"tipo_problema": "No enciende", "descripcion": "Reporte ficticio de concurrencia", "urgencia": "puede_esperar"}


async def _ticket(api, mundo):
    r = await api.post("/api/tickets", headers=mundo["usuario"], json=_reporte())
    assert r.status_code == 201, r.status_code
    return r.json()["ticket"]["id"]


async def _duplicar(api, metodo, ruta, cabeceras, datos, en_paralelo):
    async def pedir():
        return await api.request(metodo, ruta, headers=cabeceras, json=datos)

    return await asyncio.gather(pedir(), pedir()) if en_paralelo else [await pedir(), await pedir()]


@pytest.mark.parametrize("paralelo", [False, True], ids=["secuencial", "paralelo"])
@pytest.mark.parametrize("origen", ["portal", "manual"])
async def test_creacion_repetida_con_la_misma_clave(db, api, paralelo, origen):
    mundo = await _mundo(api, f"alta-{origen}-{paralelo}")
    ruta = "/api/tickets" if origen == "portal" else "/api/tickets/manual"
    cabeceras = {**mundo["usuario" if origen == "portal" else "admin"], "Idempotency-Key": str(UUID(int=1))}
    datos = _reporte() if origen == "portal" else {
        "persona": {"afectado_id": mundo["usuario_id"]}, "asunto": "Ticket ficticio", "prioridad": "media",
        "tecnico_id": mundo["tecnico_id"],
    }
    if origen == "manual":
        datos["activo_id"] = await equipo_para_persona(api, mundo["admin"], mundo["usuario_id"])
    respuestas = await _duplicar(api, "POST", ruta, cabeceras, datos, paralelo)
    assert [r.status_code for r in respuestas] == [201, 201], [r.json().get("mensaje") for r in respuestas]
    tickets = {r.json()["ticket"]["id"] for r in respuestas}
    assert len(tickets) == 1
    ticket_id = ObjectId(tickets.pop())
    assert await db.tickets.count_documents({}) == 1
    assert await db.ticket_eventos.count_documents({"ticket_id": ticket_id, "tipo": "creado"}) == 1
    destinos = await db.notificaciones.distinct("usuario_id", {"ticket_id": ticket_id})
    assert await db.notificaciones.count_documents({"ticket_id": ticket_id}) == len(destinos)


async def test_codigos_unicos_en_altas_independientes(db, api):
    mundo = await _mundo(api, "codigos")
    respuestas = await asyncio.gather(*(
        api.post("/api/tickets", headers=mundo["usuario"], json=_reporte()) for _ in range(8)
    ))
    assert [r.status_code for r in respuestas] == [201] * 8
    assert await db.tickets.count_documents({}) == len(await db.tickets.distinct("codigo")) == 8
    assert await db.ticket_eventos.count_documents({"tipo": "creado"}) == 8


async def _conjunto(api, mundo):
    respuesta = await api.post("/api/conjuntos", headers=mundo["admin"], json={
        "nombre": "Computadora N°1", "oficina_id": mundo["oficina"]["id"], "responsable_id": mundo["usuario_id"],
    })
    assert respuesta.status_code == 201, respuesta.status_code
    grupo = respuesta.json()["id"]
    equipo = await api.post("/api/activos", headers=mundo["admin"], json={
        "tipo": "CPU", "nombre_equipo": "CPU ficticia",
        "oficina_id": mundo["oficina"]["id"], "conjunto_id": grupo, "responsable_id": mundo["usuario_id"],
    })
    assert equipo.status_code == 201, equipo.status_code
    return grupo


@pytest.mark.parametrize("paralelo", [False, True], ids=["secuencial", "paralelo"])
@pytest.mark.parametrize("accion", ["estado", "asignar", "reasignar", "cerrar", "reabrir", "reabrir_usuario", "equipo", "conjunto"])
async def test_mutacion_repetida_causa_un_solo_evento(db, api, accion, paralelo):
    mundo = await _mundo(api, f"{accion}-{paralelo}")
    ticket = await _ticket(api, mundo)
    oid = ObjectId(ticket)
    enlace = f"/api/tickets/{ticket}"
    ruta = enlace + "/estado"
    metodo = "POST"
    cabeceras = mundo["admin"]

    if accion in {"asignar", "reasignar"}:
        if accion == "reasignar":
            admin = await db.usuarios.find_one({"rol": "administrador"})
            inicial = await api.post(enlace + "/asignar", headers=mundo["admin"], json={
                "tecnico_id": str(admin["_id"]), "confirmar_fuera_de_horario": True,
            })
            assert inicial.status_code == 200
        datos = {"tecnico_id": mundo["tecnico_id"], "confirmar_fuera_de_horario": True}
        ruta = enlace + "/asignar"
    elif accion in {"equipo", "conjunto"}:
        datos = {"categoria": "Hardware"}
        if accion == "equipo":
            datos["activo_id"] = await equipo_para_persona(api, mundo["admin"], mundo["usuario_id"], tipo="Monitor")
        else:
            datos["conjunto_id"] = await _conjunto(api, mundo)
        ruta = enlace
        metodo = "PATCH"
    elif accion == "cerrar":
        datos = {"estado": "cerrado", "nota_resolucion": "Solución ficticia"}
    else:
        if accion in {"reabrir", "reabrir_usuario"}:
            cerrado = await api.post(ruta, headers=mundo["admin"], json={
                "estado": "cerrado", "nota_resolucion": "Solución ficticia",
            })
            assert cerrado.status_code == 200, cerrado.status_code
            if accion == "reabrir_usuario":
                cabeceras = mundo["usuario"]
        datos = {"estado": "en_progreso"}

    antes_eventos = await db.ticket_eventos.count_documents({"ticket_id": oid})
    antes_notificaciones = await db.notificaciones.find({"ticket_id": oid}, {"_id": 1}).to_list(None)
    respuestas = await _duplicar(api, metodo, ruta, cabeceras, datos, paralelo)
    codigos = sorted(r.status_code for r in respuestas)
    assert codigos in ([200, 200], [200, 409], [200, 403] if accion == "reabrir_usuario" else [200, 409]), codigos
    despues_eventos = await db.ticket_eventos.count_documents({"ticket_id": oid})
    nuevos = await db.notificaciones.find({
        "ticket_id": oid, "_id": {"$nin": [d["_id"] for d in antes_notificaciones]},
    }, {"usuario_id": 1}).to_list(None)
    print(accion, paralelo, codigos, "eventos nuevos", despues_eventos - antes_eventos, "avisos", len(nuevos))
    assert despues_eventos - antes_eventos == 1
    assert len(nuevos) == len({d["usuario_id"] for d in nuevos})
    final = await db.tickets.find_one({"_id": oid})
    for campo in ("tecnico_id", "activo_id", "conjunto_id"):
        if campo in datos:
            assert final[campo] == ObjectId(datos[campo])
    if "estado" in datos:
        assert final["estado"] == datos["estado"]
    if accion in {"reabrir", "reabrir_usuario"}:
        assert final["veces_reabierto"] == 1


async def test_transiciones_invalidas_e_inactivo_no_dejan_cambios(db, api):
    mundo = await _mundo(api, "invalido")
    ticket = await _ticket(api, mundo)
    oid = ObjectId(ticket)
    enlace = f"/api/tickets/{ticket}"
    await db.usuarios.update_one({"_id": ObjectId(mundo["tecnico_id"])}, {"$set": {"activo": False}})
    eventos = await db.ticket_eventos.count_documents({"ticket_id": oid})
    assert (await api.post(enlace + "/asignar", headers=mundo["admin"], json={
        "tecnico_id": mundo["tecnico_id"], "confirmar_fuera_de_horario": True,
    })).status_code == 404
    assert (await api.post(enlace + "/estado", headers=mundo["usuario"], json={
        "estado": "cerrado", "nota_resolucion": "Acción inválida",
    })).status_code == 403
    assert await db.ticket_eventos.count_documents({"ticket_id": oid}) == eventos
    actual = await db.tickets.find_one({"_id": oid})
    assert actual["estado"] == "nuevo" and actual.get("tecnico_id") is None


async def test_fallo_en_historial_de_alta_revierte_ticket_y_vinculo(db, api, monkeypatch, tmp_path):
    mundo = await _mundo(api, "fallo-alta")
    monkeypatch.setattr(settings, "upload_dir", str(tmp_path))
    adjunto = await api.post("/api/adjuntos", headers=mundo["usuario"], files={
        "archivo": ("nota.txt", b"Adjunto ficticio", "text/plain"),
    })
    assert adjunto.status_code == 201
    aid = ObjectId(adjunto.json()["id"])

    async def fallar(*args, **kwargs):
        raise RuntimeError("Fallo controlado al guardar el evento de creación")

    monkeypatch.setattr(ticket_service, "_registrar_evento", fallar)
    respuesta = await api.post("/api/tickets", headers=mundo["usuario"], json={**_reporte(), "adjuntos": [str(aid)]})
    assert respuesta.status_code == 500
    pendiente = await db.adjuntos.find_one({"_id": aid})
    print("tickets después del fallo", await db.tickets.count_documents({}), "adjunto vinculado", bool(pendiente["ticket_id"]))
    assert pendiente["ticket_id"] is None
    assert await db.tickets.count_documents({}) == 0
    assert await db.ticket_eventos.count_documents({}) == 0
    assert await db.notificaciones.count_documents({}) == 0


async def test_ediciones_con_la_misma_version_no_pisan_trabajo(db, api):
    mundo = await _mundo(api, "version-equipo")
    equipo = await equipo_para_persona(api, mundo["admin"], mundo["usuario_id"])
    original = await db.activos.find_one({"_id": ObjectId(equipo)})
    respuestas = await asyncio.gather(*(
        api.patch(f"/api/activos/{equipo}", headers=mundo["admin"], json={
            "nombre_equipo": nombre, "version_esperada": original["version"],
        })
        for nombre in ("Nombre A", "Nombre B")
    ))
    assert sorted(r.status_code for r in respuestas) == [200, 409]
    despues = await db.activos.find_one({"_id": original["_id"]})
    assert despues["version"] == original["version"] + 1


async def test_asignaciones_concurrentes_no_solapan_historial(db, api):
    mundo = await _mundo(api, "intervalos")
    equipo = await equipo_para_persona(api, mundo["admin"], mundo["usuario_id"])
    ruta = f"/api/activos/{equipo}/responsable"
    respuestas = await asyncio.gather(*(
        api.post(ruta, headers=mundo["admin"], json={"responsable_id": persona})
        for persona in (mundo["companero_id"], mundo["tecnico_id"])
    ))
    assert sorted(r.status_code for r in respuestas) in ([200, 200], [200, 409])
    actual = await db.activos.find_one({"_id": ObjectId(equipo)})
    historial = await db.historial_responsables.find({"activo_id": actual["_id"]}).sort("inicio", 1).to_list(None)
    abiertos = [h for h in historial if h["fin"] is None]
    assert len(abiertos) == 1 and abiertos[0]["responsable_id"] == actual["responsable_id"]
    assert all(a["fin"] is not None and a["fin"] <= b["inicio"] for a, b in zip(historial, historial[1:]))


@pytest.mark.parametrize("paralelo", [False, True], ids=["secuencial", "paralelo"])
async def test_adjunto_repetido_solo_si_comparte_envio(db, api, monkeypatch, tmp_path, paralelo):
    from app.services import adjuntos_service

    mundo = await _mundo(api, f"adjunto-envio-{paralelo}")
    monkeypatch.setattr(adjuntos_service.settings, "upload_dir", str(tmp_path))

    async def subir(clave):
        return await api.post("/api/adjuntos", headers={**mundo["usuario"], "Idempotency-Key": str(UUID(int=clave))}, files={
            "archivo": ("nota.txt", b"Adjunto ficticio", "text/plain"),
        })

    dos = await asyncio.gather(subir(1), subir(1)) if paralelo else [await subir(1), await subir(1)]
    otro = await subir(2)
    assert [r.status_code for r in (*dos, otro)] == [201, 201, 201]
    assert dos[0].json()["id"] == dos[1].json()["id"] != otro.json()["id"]
    assert await db.adjuntos.count_documents({}) == 2
    assert len(list(tmp_path.rglob("*.txt"))) == 2



async def test_alta_manual_no_asigna_a_personal_inactivo(db, api):
    mundo = await _mundo(api, "alta-inactivo")
    activo = await equipo_para_persona(api, mundo["admin"], mundo["usuario_id"])
    await db.usuarios.update_one({"_id": ObjectId(mundo["tecnico_id"])}, {"$set": {"activo": False}})
    respuesta = await api.post("/api/tickets/manual", headers=mundo["admin"], json={
        "persona": {"afectado_id": mundo["usuario_id"]},
        "asunto": "Alta ficticia con destino inactivo", "tecnico_id": mundo["tecnico_id"],
        "prioridad": "media", "activo_id": activo,
    })
    assert respuesta.status_code == 404, respuesta.status_code
    assert await db.tickets.count_documents({}) == 0
    assert await db.ticket_eventos.count_documents({}) == 0
    assert await db.notificaciones.count_documents({}) == 0


async def test_tecnico_sin_permiso_no_reabre_ticket_ajeno(db, api):
    mundo = await _mundo(api, "reabrir-ajeno")
    ticket = await _ticket(api, mundo)
    ruta = f"/api/tickets/{ticket}/estado"
    cierre = await api.post(ruta, headers=mundo["admin"], json={
        "estado": "cerrado", "nota_resolucion": "Solución ficticia",
    })
    assert cierre.status_code == 200
    oid = ObjectId(ticket)
    eventos = await db.ticket_eventos.count_documents({"ticket_id": oid})
    reapertura = await api.post(ruta, headers=mundo["tecnico"], json={"estado": "en_progreso"})
    assert reapertura.status_code == 403, reapertura.status_code
    assert (await db.tickets.find_one({"_id": oid}))["estado"] == "cerrado"
    assert await db.ticket_eventos.count_documents({"ticket_id": oid}) == eventos



@pytest.mark.parametrize("paralelo", [False, True], ids=["secuencial", "paralelo"])
async def test_adjunto_se_vincula_a_un_solo_ticket(db, api, monkeypatch, tmp_path, paralelo):
    mundo = await _mundo(api, f"vinculo-archivo-{paralelo}")
    monkeypatch.setattr(settings, "upload_dir", str(tmp_path))
    guardado = await api.post("/api/adjuntos", headers=mundo["usuario"], files={
        "archivo": ("ficticio.txt", b"Adjunto de laboratorio", "text/plain"),
    })
    assert guardado.status_code == 201
    aid = guardado.json()["id"]

    async def enviar(clave):
        return await api.post("/api/tickets", headers={
            **mundo["usuario"], "Idempotency-Key": str(UUID(int=clave)),
        }, json={**_reporte(), "adjuntos": [aid]})

    respuestas = await asyncio.gather(enviar(1), enviar(2)) if paralelo else [await enviar(1), await enviar(2)]
    assert sorted(r.status_code for r in respuestas) == [201, 422]
    exitoso = next(r for r in respuestas if r.status_code == 201)
    oid = ObjectId(exitoso.json()["ticket"]["id"])
    assert (await db.adjuntos.find_one({"_id": ObjectId(aid)}))["ticket_id"] == oid
    assert await db.tickets.count_documents({}) == 1
    assert await db.ticket_eventos.count_documents({"ticket_id": oid}) == 1
    destinos = await db.notificaciones.distinct("usuario_id", {"ticket_id": oid})
    assert await db.notificaciones.count_documents({"ticket_id": oid}) == len(destinos)
