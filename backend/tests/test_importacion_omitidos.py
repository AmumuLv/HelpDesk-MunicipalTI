"""Regresión: el lote de importación guarda las filas omitidas bajo "omitidos".

El servicio guardaba la lista con la clave mal escrita "omtidos" (tanto al
subir como al confirmar), distinta del contrato que usan `resumen.omitidos`,
la respuesta de confirmar y el frontend. Nadie leía "omtidos", así que la lista
quedaba inaccesible. La prueba exige la clave correcta en el documento.
"""

from __future__ import annotations

from pathlib import Path

from app.core.db import get_db
from tests.conftest import PASSWORD


async def test_el_lote_guarda_la_lista_bajo_omitidos(db, api, archivo_muestra):
    from app.services import usuario_service

    await usuario_service.crear(
        {"nombre": "Admin Omitidos", "email": "omitidos@imp.local", "password": PASSWORD, "rol": "administrador"},
        usuario={"nombre": "Test", "rol": "sistema"},
        es_primer_admin=True,
    )
    inicio = await api.post("/api/auth/login", json={"correo": "omitidos@imp.local", "password": PASSWORD})
    assert inicio.status_code == 200, inicio.text
    sesion = inicio.json()
    cabeceras = {"Authorization": f"Bearer {sesion['access_token']}", "X-CSRF-Token": sesion["csrf_token"]}

    contenido = Path(archivo_muestra).read_bytes()
    subida = await api.post(
        "/api/importacion/subir",
        files={"archivo": ("inventario.xlsx", contenido, "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet")},
        headers=cabeceras,
    )
    assert subida.status_code == 200, subida.text
    lote_id = subida.json()["lote_id"]

    # Al nacer el lote ya debe traer la lista con la clave del contrato.
    base = get_db()
    recien = await base["importaciones"].find_one({"lote_id": lote_id})
    assert recien is not None
    assert "omtidos" not in recien, 'el lote nace con la clave mal escrita "omtidos"'
    assert isinstance(recien.get("omitidos"), list), 'el lote nace sin la clave "omitidos"'

    previsualizacion = await api.post(f"/api/importacion/{lote_id}/previsualizar", json={}, headers=cabeceras)
    assert previsualizacion.status_code == 200, previsualizacion.text

    confirmado = await api.post(f"/api/importacion/{lote_id}/confirmar", json={}, headers=cabeceras)
    assert confirmado.status_code == 200, confirmado.text

    lote = await base["importaciones"].find_one({"lote_id": lote_id})
    assert lote is not None
    assert "omtidos" not in lote, 'confirmar guarda la lista con la clave mal escrita "omtidos"'
    assert isinstance(lote.get("omitidos"), list), 'confirmar no guarda la clave "omitidos"'
    resumen = lote.get("resumen") or {}
    assert resumen.get("omitidos") == len(lote["omitidos"]), (
        "el conteo del resumen no coincide con la lista guardada"
    )


async def test_lee_omitidos_de_lotes_antiguos_sin_reescribirlos(db):
    from app.services import import_service

    await db.importaciones.insert_many([
        {"lote_id": "IMP-ANTIGUO", "estado": "confirmado", "omtidos": ["3", "8"], "resumen": {"creados": 1}},
        {"lote_id": "IMP-NUEVO", "estado": "confirmado", "omitidos": ["5"], "omtidos": ["3", "8"],
         "resumen": {"creados": 1, "omitidos": 1}},
    ])

    primero = await import_service.obtener_lote("IMP-ANTIGUO")
    segundo = await import_service.obtener_lote("IMP-NUEVO")
    assert primero["omitidos"] == ["3", "8"]
    assert segundo["omitidos"] == ["5"]
    assert (await import_service.resultado("IMP-ANTIGUO"))["resumen"]["omitidos"] == 2
    listados = {lote["lote_id"]: lote for lote in await import_service.listar_importaciones()}
    assert listados["IMP-ANTIGUO"]["omitidos"] == ["3", "8"]
    assert listados["IMP-NUEVO"]["omtidos"] == ["3", "8"]
    original = await db.importaciones.find_one({"lote_id": "IMP-ANTIGUO"})
    assert "omitidos" not in original
    assert "omitidos" not in original["resumen"]
