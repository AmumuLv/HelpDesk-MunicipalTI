"""Salida JSON, estado y ausencia de escrituras del comprobador de integridad."""
import asyncio
import json
import os
import sys

from bson import ObjectId

from app.core.time import utcnow
from app.scripts.verificar_integridad import comprobar


async def _cli(db, *, configurada=True, base=None):
    entorno = dict(os.environ)
    entorno.pop("MONGO_COPIA_URI", None)
    if configurada:
        entorno["MONGO_COPIA_URI"] = os.environ["MONGO_URI"]
    proceso = await asyncio.create_subprocess_exec(
        sys.executable, "-m", "app.scripts.verificar_integridad", "--base-copia", base or db.name,
        env=entorno, stdout=asyncio.subprocess.PIPE, stderr=asyncio.subprocess.PIPE,
    )
    salida, errores = await asyncio.wait_for(proceso.communicate(), timeout=35)
    assert not errores, errores
    return proceso.returncode, json.loads(salida)


async def test_comprobador_solo_lee_y_devuelve_0_1_2(db):
    assert await _cli(db) == (0, {"estado": "ok", "total": 0, "por_codigo": {}, "hallazgos": []})
    padre = ObjectId()
    momento = utcnow()
    evento = {"_id": ObjectId(), "ticket_id": padre, "tipo": "creado", "fecha": momento}
    adjunto = {"_id": ObjectId(), "ambito": "ticket", "ticket_id": padre}
    equipo = ObjectId()
    await db.ticket_eventos.insert_one(evento)
    await db.adjuntos.insert_one(adjunto)
    await db.historial_responsables.insert_many([
        {"activo_id": equipo, "inicio": momento, "fin": None},
        {"activo_id": equipo, "inicio": momento, "fin": None},
    ])
    original = {nombre: await db[nombre].find({}).to_list(None) for nombre in (
        "ticket_eventos", "adjuntos", "historial_responsables",
    )}
    codigo, resultado = await _cli(db)
    assert codigo == 1 and resultado["total"] == 3
    assert resultado["por_codigo"] == {"intervalos_solapados": 1, "referencia_inexistente": 2}
    assert resultado == await comprobar(db)
    print(json.dumps(resultado, ensure_ascii=False))
    for nombre, documentos in original.items():
        assert await db[nombre].find({}).to_list(None) == documentos
    codigo, resultado = await _cli(db, configurada=False)
    assert codigo == 2 and resultado["estado"] == "error"


async def test_comprobador_rechaza_el_nombre_de_una_copia_inexistente(db):
    nombre = f"{db.name}_inexistente"
    codigo, resultado = await _cli(db, base=nombre)
    assert codigo == 2, resultado
    assert resultado["codigo"] == "copia_incompleta"
    assert "tickets" in resultado["colecciones_faltantes"]
