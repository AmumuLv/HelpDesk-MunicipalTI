from app.main import app
from app.worker.main import WorkerSettings


def test_auditoria_no_ofrece_borrado_ni_purga():
    assert "delete" not in app.openapi()["paths"]["/api/auditoria"]
    assert "limpiar_auditoria" not in {funcion.__name__ for funcion in WorkerSettings.functions}
    assert all("limpiar_auditoria" not in tarea.name for tarea in WorkerSettings.cron_jobs)


async def test_instalacion_nueva_no_caduca_auditoria(db):
    indices = await db.auditoria.index_information()
    assert not any("expireAfterSeconds" in indice for indice in indices.values())


async def test_actualizacion_con_ttl_legado_preserva_registros_y_versiones(db, api):
    from datetime import timedelta
    from bson import ObjectId
    from app.core.time import utcnow
    from app.migrations import m028_conservacion_auditoria as historica, runner
    from tests.test_tickets_horarios import _mundo

    mundo = await _mundo(api, "integracion-auditoria")
    ids = [ObjectId(), ObjectId()]
    await db.auditoria.insert_many([
        {"_id": oid, "fecha": utcnow() - timedelta(days=edad), "rol": "usuario"}
        for oid, edad in zip(ids, (30, 400))
    ])
    # El filtro mantiene las dos muestras a salvo del monitor TTL durante el ensayo.
    await db.auditoria.create_index(
        "fecha", name=historica.TTL, expireAfterSeconds=15 * 86400,
        partialFilterExpression={"candidato_expiracion": True},
    )
    await db["_migraciones"].update_one({"version": "022_retencion_auditoria"}, {"$unset": {"omitida": ""}})
    registro_anterior = await db["_migraciones"].find_one({"version": "022_retencion_auditoria"})
    await db["_migraciones"].delete_one({"version": "028_conservacion_auditoria"})

    assert await runner.ejecutar() == ["028_conservacion_auditoria"]
    assert await runner.ejecutar() == []
    assert await db["_migraciones"].find_one({"version": "022_retencion_auditoria"}) == registro_anterior
    assert historica.TTL not in await db.auditoria.index_information()
    respuesta = await api.delete("/api/auditoria", headers=mundo["admin"])
    assert respuesta.status_code == 405, respuesta.text
    assert await db.auditoria.count_documents({"_id": {"$in": ids}}) == 2


async def test_migraciones_del_mismo_numero_se_distinguen_por_version_completa(db):
    from app.migrations import runner

    versiones = await db["_migraciones"].distinct("version", {"numero": 28})
    assert sorted(versiones) == ["028_conservacion_auditoria", "028_indices_analisis_contextual"]
    assert "ix_tickets_plazo_registrado" in await db.tickets.index_information()
    assert not any(indice.get("expireAfterSeconds") is not None
                   for indice in (await db.auditoria.index_information()).values())
    assert await runner.ejecutar() == []
