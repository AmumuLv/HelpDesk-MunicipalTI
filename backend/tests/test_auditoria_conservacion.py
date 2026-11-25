from datetime import timedelta
from bson import ObjectId
import pytest

from app.core import audit
from app.core.time import utcnow
from app.main import app
from app.migrations import m028_conservacion_auditoria as m028
from tests.test_tickets_horarios import _mundo


def test_contrato_no_ofrece_borrado_de_auditoria():
    assert "delete" not in app.openapi()["paths"]["/api/auditoria"]


async def test_base_nueva_no_tiene_ttl_y_registra_sin_secreto(db):
    indices = await db.auditoria.index_information()
    assert all("expireAfterSeconds" not in info for info in indices.values())
    await audit.registrar(
        "usuario.password", usuario_id=ObjectId(), rol="usuario",
        antes={"password_hash": "FICTICIO_ANTES", "config": {"api_key": "FICTICIO_API",
                 "email": "sin-difundir@prueba.local"}},
        despues={"access_token": "FICTICIO_TOKEN", "activo": True},
        ip="192.0.2.99", user_agent="FICTICIO_BROWSER",
    )
    registro = await db.auditoria.find_one({"accion": "usuario.password"})
    assert registro is not None and registro["despues"]["activo"] is True
    assert all(f not in str(registro) for f in ["FICTICIO", "sin-difundir", "192.0.2.99"])


async def test_cursor_y_plazo_de_revision_conservan_todo(db, api, monkeypatch):
    mundo = await _mundo(api, "cursor-auditoria")
    from app.core.config import settings
    monkeypatch.setattr(settings, "auditoria_plazo_revision_dias", 60, raising=False)
    mismo_instante = utcnow() - timedelta(days=30)
    ids = [ObjectId() for _ in range(6)]
    actor = ObjectId()
    esperado = [{"_id": oid, "fecha": mismo_instante if i < 5 else utcnow() - timedelta(days=400),
                 "usuario_id": actor, "rol": "tecnico", "accion": "activo.editar",
                 "resultado": "ok", "entidad": "activo"} for i, oid in enumerate(ids)]
    await db.auditoria.insert_many(esperado)
    filtros = {"usuario_id": str(actor), "por_pagina": 2}
    vistos = []
    for pagina in range(1, 4):
        respuesta = await api.get("/api/auditoria", headers=mundo["admin"], params=filtros)
        assert respuesta.status_code == 200
        d = respuesta.json()
        assert d["plazo_revision_dias"] == 60
        if pagina == 1:
            assert d["total"] == 6
            await db.auditoria.insert_one({"fecha": utcnow(), "usuario_id": actor,
                                         "rol": "tecnico", "accion": "activo.editar"})
        vistos += d["items"]
        if pagina < 3:
            assert d["siguiente_cursor"]
            filtros["cursor"] = d["siguiente_cursor"]
            filtros["pagina"] = pagina + 1
        else:
            assert d["siguiente_cursor"] is None
    assert [x["id"] for x in vistos] == [str(x) for x in list(reversed(ids[:5])) + ids[5:]]
    assert [x["fuera_plazo_revision"] for x in vistos] == [False] * 5 + [True]
    assert (await api.get("/api/auditoria", headers=mundo["admin"], params={"cursor": "invalido"})).status_code == 422
    assert await db.auditoria.count_documents({"usuario_id": actor}) == 7


async def test_eventos_acceso_y_denegaciones_se_guardan_sin_contacto(db, api):
    mundo = await _mundo(api, "eventos-acceso")
    correo = "nao-existe-auditoria@prueba.local"
    firmado = await api.post("/api/auth/login", json={"correo": correo, "password": "FICTICIO_CLAVE_PRUEBA"})
    assert firmado.status_code == 401
    fallo = await db.auditoria.find_one({"accion": "auth.login_fallido", "usuario_id": None})
    assert fallo and correo not in str(fallo) and "FICTICIO_CLAVE_PRUEBA" not in str(fallo)
    for rol in ("tecnico", "usuario"):
        assert (await api.get("/api/auditoria", headers=mundo[rol])).status_code == 403
        assert (await api.post("/api/exportaciones", headers=mundo[rol],
                              json={"tipo": "auditoria", "formato": "csv"})).status_code == 403
    inicio = await api.get("/api/auditoria?accion=auth.login", headers=mundo["admin"])
    assert inicio.status_code == 200 and inicio.json()["total"] >= 3
    assert (await api.post("/api/auth/logout", headers=mundo["usuario"])).status_code == 200
    assert await db.auditoria.find_one({"accion": "auth.logout", "rol": "usuario"})

@pytest.mark.parametrize("variante", ["ttl", "sin_indice", "homonimo"])
async def test_migracion_conserva_auditoria_historica(db, variante):
    ids = [ObjectId(), ObjectId()]
    for oid, dias in zip(ids, [30, 400]):
        await db.auditoria.insert_one({"_id": oid, "fecha": utcnow() - timedelta(days=dias), "rol": "usuario"})
    if variante == "ttl":
        # TTL real con filtro de ensayo para que el monitor no borre los documentos durante la preparación.
        await db.auditoria.create_index("fecha", name=m028.TTL, expireAfterSeconds=15 * 86400,
                                       partialFilterExpression={"candidato_expiracion": True})
    if variante == "homonimo":
        await db.auditoria.create_index("fecha", name=m028.TTL)
    await m028.aplicar(db)
    await m028.aplicar(db)
    indices = await db.auditoria.index_information()
    assert (m028.TTL in indices) == (variante == "homonimo")
    assert not any("expireAfterSeconds" in info for info in indices.values())
    assert {m028.FECHA, m028.USUARIO} <= indices.keys()
    assert await db.auditoria.count_documents({"_id": {"$in": ids}}) == 2


async def test_arranque_no_ejecuta_m022_pendiente_si_hay_auditoria(db, monkeypatch):
    from types import SimpleNamespace
    from unittest.mock import AsyncMock
    from app.migrations import runner

    await db.auditoria.insert_one({"fecha": utcnow() - timedelta(days=400), "accion": "activo.crear"})
    aplicar = AsyncMock()
    monkeypatch.setattr(runner, "_descubrir", lambda: [(22, "m022_retencion_auditoria", SimpleNamespace(aplicar=aplicar))])
    monkeypatch.setattr(runner, "_aplicadas", AsyncMock(return_value=set()))
    assert await runner.ejecutar() == ["022_retencion_auditoria"]
    assert (await db["_migraciones"].find_one({"version": "022_retencion_auditoria", "omitida": True})) is not None
    aplicar.assert_not_called()
    assert await db.auditoria.count_documents({}) == 1


async def test_worker_real_ejecuta_tarea_vigente_y_conserva_ambas_edades(db, redis_limpio):
    from uuid import uuid4
    from arq import create_pool
    from arq.connections import RedisSettings
    from arq.worker import Worker
    from app.worker.main import WorkerSettings

    ids = [ObjectId(), ObjectId()]
    await db.auditoria.insert_many([{"_id": oid, "fecha": utcnow() - timedelta(days=dias), "accion": "activo.crear"}
                                  for oid, dias in zip(ids, [30, 400])])
    cola = "auditoria:test:" + uuid4().hex
    redis = await create_pool(RedisSettings.from_dsn(redis_limpio), default_queue_name=cola)
    worker = Worker(WorkerSettings.functions, cron_jobs=WorkerSettings.cron_jobs, redis_pool=redis,
                    queue_name=cola, burst=True, max_burst_jobs=1, handle_signals=False, poll_delay=0.01)
    try:
        trabajo = await redis.enqueue_job("refrescar_modelos")
        await worker.async_run()
        assert "familias" in await trabajo.result(timeout=5)
    finally:
        await worker.close()
    assert await db.auditoria.count_documents({"_id": {"$in": ids}}) == 2

async def test_movimientos_de_negocio_reales_y_exportacion_segura(db, api, archivo_muestra, tmp_path, monkeypatch):
    from pathlib import Path
    from tests.conftest import PASSWORD
    from app.core.config import settings

    monkeypatch.setattr(settings, "export_dir", str(tmp_path))
    mundo = await _mundo(api, "auditoria-negocio")
    admin = mundo["admin"]
    assert (await api.put(f"/api/permisos/tecnicos/{mundo['tecnico_id']}", headers=admin,
                          json={"cambios": {"equipos.crear": True}})).status_code == 200
    equipo = await api.post("/api/activos", headers=admin, json={
        "nombre_equipo": "Laptop ficticia", "tipo": "Laptop", "oficina_id": mundo["oficina"]["id"],
    })
    assert equipo.status_code == 201
    ticket = await api.post("/api/tickets", headers=mundo["usuario"], json={
        "tipo_problema": "No enciende", "persona": {"es_para_mi": True},
    })
    assert ticket.status_code == 201
    assert (await api.post(f"/api/tickets/{ticket.json()['ticket']['id']}/asignar", headers=admin,
                           json={"tecnico_id": mundo["tecnico_id"], "confirmar_fuera_de_horario": True})).status_code == 200
    assert (await api.patch("/api/configuracion", headers=admin,
                           json={"negocio": {"institucion_nombre": "Institución ficticia"}})).status_code == 200
    subida = await api.post("/api/importacion/subir", headers=admin, files={
        "archivo": ("inventario.xlsx", Path(archivo_muestra).read_bytes(),
                    "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"),
    })
    assert subida.status_code == 200
    lote = subida.json()["lote_id"]
    assert (await api.post(f"/api/importacion/{lote}/previsualizar", headers=admin, json={})).status_code == 200
    assert (await api.post(f"/api/importacion/{lote}/confirmar", headers=admin, json={})).status_code == 200
    nueva_clave_ficticia = "CambioLocalDePrueba2026*"
    # Este portal pide a TI el restablecimiento; nunca habilitamos el cambio directo del trabajador.
    assert (await api.post("/api/auth/password", headers=mundo["usuario"],
                           json={"password_actual": PASSWORD, "password_nuevo": nueva_clave_ficticia})).status_code == 403
    assert (await api.post(f"/api/usuarios/{mundo['usuario_id']}/restablecer-password", headers=admin,
                           json={"password": nueva_clave_ficticia})).status_code == 200

    acciones = {"usuario.crear", "usuario.password", "permiso.cambiar", "activo.crear",
                "ticket.crear", "ticket.asignar", "importacion.subir", "importacion.confirmar", "config.actualizar"}
    assert acciones <= set(await db.auditoria.distinct("accion"))
    nuevos = await db.auditoria.find({}).to_list(None)
    assert all(s not in str(nuevos) for s in (PASSWORD, nueva_clave_ficticia, "password_hash",
                                             "email_normalizado", admin["Authorization"]))

    viejo = await db.auditoria.insert_one({
        "fecha": utcnow() - timedelta(days=400), "rol": "administrador", "accion": "activo.editar",
        "entidad": "activo", "resumen": "Cambio antiguo contacto=privado@ejemplo.local",
        "antes": {"password_hash": "HASH_FICTICIO_LEGADO"}, "ip": "192.0.2.99",
    })
    vista = await api.get("/api/auditoria?accion=activo.editar", headers=admin)
    visible = next(x for x in vista.json()["items"] if x["id"] == str(viejo.inserted_id))
    assert not any(s in str(visible) for s in ("privado@ejemplo.local", "HASH_FICTICIO_LEGADO", "192.0.2.99"))
    assert (await db.auditoria.find_one({"_id": viejo.inserted_id}))["ip"] == "192.0.2.99"
    exportado = await api.post("/api/exportaciones", headers=admin,
                               json={"tipo": "auditoria", "formato": "csv", "filtros": {"accion": "activo.editar"}})
    assert exportado.status_code == 200
    archivo = await api.get(f"/api/exportaciones/{exportado.json()['id']}/descargar", headers=admin)
    assert "Cambio antiguo" in archivo.text and "privado@ejemplo.local" not in archivo.text
