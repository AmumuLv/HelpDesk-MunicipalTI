"""Evidencia de los planes ejecutados por el listado real de inventario."""
from copy import deepcopy
import json

from bson import ObjectId
from pymongo.asynchronous.collection import AsyncCollection

from app.core.time import utcnow
from app.services import inventario_service


async def test_explain_listados_reales_con_5000_equipos(db, monkeypatch):
    zonas = [ObjectId() for _ in range(5)]
    oficinas = [ObjectId() for _ in range(50)]
    conjuntos = [ObjectId() for _ in range(250)]
    responsables = [ObjectId() for _ in range(100)]
    ahora = utcnow()
    await db.activos.insert_many([
        {
            "tipo": "CPU" if i % 2 else "Monitor", "tipo_normalizado": "CPU" if i % 2 else "MONITOR",
            "nombre_equipo": f"Equipo ficticio {i:05d}", "codigo_patrimonial": f"FICTICIO-{i:05d}",
            "oficina_id": oficinas[i % 50], "oficina_nombre": f"Oficina {i % 50}",
            "zona_id": zonas[i % 5], "zona_nombre": f"Zona {i % 5}",
            "conjunto_id": conjuntos[i % 250], "conjunto_nombre": f"Computadora {i % 250}",
            "responsable_id": responsables[i % 100],
            "campos_estado": {}, "faltantes_count": i % 7, "activo": i % 11 != 0, "estado": "Operativo",
            "creado_en": ahora, "actualizado_en": ahora, "clave_natural": f"explica-{i}",
        }
        for i in range(5000)
    ])
    assert await db.activos.count_documents({}) == 5000
    original = AsyncCollection.aggregate
    capturadas = []

    async def capturar(coleccion, pipeline, *args, **kwargs):
        if coleccion.name == "activos":
            capturadas.append({
                "aggregate": coleccion.name, "pipeline": deepcopy(pipeline), "cursor": {},
                "collation": kwargs["collation"].document,
            })
        return await original(coleccion, pipeline, *args, **kwargs)

    monkeypatch.setattr(AsyncCollection, "aggregate", capturar)
    filtros = {
        "recientes": {},
        "por_oficina": {"oficina_id": oficinas[0]},
        "por_responsable": {"responsable_id": responsables[0]},
        "por_conjunto": {"conjunto_id": conjuntos[0]},
        "faltantes": {"solo_faltantes": True, "orden": "ubicacion"},
        "texto": {"texto": "Equipo ficticio 001"},
    }
    for nombre, argumentos in filtros.items():
        respuesta = await inventario_service.listar(argumentos)
        assert respuesta["total"] > 0 and respuesta["items"]
        plan = await db.command({"explain": capturadas[-1], "verbosity": "executionStats"})
        print(json.dumps({
            "consulta": nombre, "total": respuesta["total"], "plan": plan,
        }, default=str, ensure_ascii=False))
