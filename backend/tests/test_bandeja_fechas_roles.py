"""Regresiones de la integración de la bandeja sobre MongoDB aislado."""

from datetime import timedelta

from bson import ObjectId

from app.core.time import local_date, utcnow
from app.services.categorias_ticket_service import categorias_activas
from tests.test_flujos_combinados_roles import _entorno, _post


async def test_bandejas_por_rol_conservan_categoria_historica_y_fecha_de_cierre(
    db, api, instalar_con_token,
):
    m = await _entorno(api, equipo=True)
    casos_ti = {}
    for rol in ("admin", "tecnico"):
        datos = await _post(api, "/tickets/manual", {
            "persona": {"afectado_id": m["ids"]["persona"]},
            "asunto": f"Laboratorio bandeja {rol}",
            "activo_id": m["equipo"]["id"],
            "categoria": "Hardware",
        }, m[rol])
        casos_ti[rol] = datos["ticket"]["id"]

    cerrado, abierto = casos_ti["admin"], casos_ti["tecnico"]
    ahora = utcnow()
    fecha = local_date().isoformat()
    categoria_retirada = "Categoría histórica de laboratorio"
    await db.tickets.update_one({"_id": ObjectId(cerrado)}, {"$set": {
        "estado": "cerrado", "cerrado_en": None, "resuelto_en": ahora,
        "creado_en": ahora - timedelta(days=5), "categoria": categoria_retirada,
    }})
    await db.tickets.update_one({"_id": ObjectId(abierto)}, {
        "$unset": {"categoria": ""},
        "$set": {"tecnico_id": None, "tecnico_nombre": None},
    })
    await db.tickets.update_one({"_id": ObjectId(m["ticket_id"])}, {"$set": {"categoria": "Hardware"}})
    ids = {m["ticket_id"], cerrado, abierto}
    catalogo = set(await categorias_activas())

    for rol in ("persona", "tecnico", "admin"):
        categorias = await api.get("/api/tickets/categorias-filtro", headers=m[rol])
        assert categorias.status_code == 200, categorias.text
        assert catalogo | {categoria_retirada} <= set(categorias.json()["items"])
        listado = await api.get("/api/tickets", headers=m[rol])
        assert listado.status_code == 200, listado.text
        assert {t["id"] for t in listado.json()["items"]} == ids

    cierre = await api.get("/api/tickets", headers=m["admin"], params={
        "fecha_por": "cierre", "fecha_desde": fecha, "fecha_hasta": fecha,
        "categoria": categoria_retirada,
    })
    assert cierre.status_code == 200, cierre.text
    assert cierre.json()["total"] == 1
    fila = cierre.json()["items"][0]
    assert fila["id"] == cerrado
    assert fila["estado"] == "cerrado"
    assert fila["cerrado_en"].startswith(fecha)
    assert not fila["creado_en"].startswith(fecha)

    sin_categoria = await api.get("/api/tickets", headers=m["tecnico"], params={
        "categoria": "__sin_categoria__", "sin_asignar": "true",
    })
    assert sin_categoria.status_code == 200, sin_categoria.text
    assert {t["id"] for t in sin_categoria.json()["items"]} == {abierto}
