"""Compara el plan de las consultas reales con un índice candidato en copias ficticias."""
from laboratorio_rendimiento import python_api, verificar_config


PRUEBA = """
from statistics import median
from time import perf_counter
from uuid import uuid4

from bson import ObjectId
from pymongo import MongoClient
from app.core.config import settings
from app.services.ticket_service import consulta_listado

assert settings.mongo_db == "helpdesk_rendimiento_ficticio"
db = MongoClient(settings.mongo_uri)[settings.mongo_db]
origen = db.tickets
assert db.activos.count_documents({"codigo_patrimonial": {"$ne": "LAB-CSV-001"}}) == 5000
assert origen.count_documents({}) == 1000
admin = {"_id": ObjectId(), "rol": "administrador"}
bandeja = consulta_listado({"solo_abiertos": True}, usuario=admin)
exportar = consulta_listado({}, usuario=admin)
orden = {"creado_en": -1, "_id": -1}
candidato = [("creado_en", -1), ("_id", -1)]
indices = list(origen.list_indexes())
print("Índices:", [(i["name"], list(i["key"].items())) for i in indices])
print("Filtro real bandeja:", bandeja)
print("Filtro real reporte:", exportar)

def ejecutar(coleccion, consulta, orden, limite):
    query = {"find": coleccion.name, "filter": consulta, "sort": orden}
    if limite:
        query["limit"] = limite
    resultado = db.command("explain", query, verbosity="executionStats")
    stats = resultado["executionStats"]
    plan = resultado["queryPlanner"]["winningPlan"]
    print({k: stats[k] for k in ("nReturned", "executionTimeMillis",
                                 "totalDocsExamined", "totalKeysExamined")}, plan)
    tiempos = []
    for _ in range(12):
        inicio = perf_counter()
        list(coleccion.find(consulta).sort(list(orden.items())).limit(limite))
        tiempos.append((perf_counter() - inicio) * 1000)
    print("Mediana 12 lecturas reales (ms):", round(median(tiempos), 3))

print("Original: bandeja, recuento y reporte")
ejecutar(origen, bandeja, orden, 25)
resultado = db.command("explain", {"aggregate": "tickets", "pipeline": [
    {"$match": bandeja}, {"$count": "total"}], "cursor": {}}, verbosity="executionStats")
print(resultado)
ejecutar(origen, exportar, {k: -v for k, v in orden.items()}, 0)

if any(list(i["key"].items()) == candidato for i in indices):
    print("El índice candidato ya existe. No corresponde crear uno nuevo.")
else:
    lote = list(origen.find({}))
    sufijo = uuid4().hex[:10]
    colecciones = [db["laboratorio_indice_" + modo + "_" + sufijo] for modo in ("base", "candidato")]
    for posicion, copia in enumerate(colecciones):
        for indice in indices:
            if indice["name"] == "_id_":
                continue
            opciones = {k: indice[k] for k in ("unique", "sparse", "partialFilterExpression") if k in indice}
            copia.create_index(list(indice["key"].items()), name=indice["name"], **opciones)
        if posicion:
            copia.create_index(candidato, name="laboratorio_fecha_compuesta")
    duraciones = ([], [])
    for ronda in range(5):
        documentos = [dict(doc, _id=ObjectId(), codigo=f"LAB-{ronda}-{i}") for i, doc in enumerate(lote)]
        for posicion in ((0, 1) if ronda % 2 == 0 else (1, 0)):
            inicio = perf_counter()
            colecciones[posicion].insert_many(documentos)
            if ronda > 0:
                duraciones[posicion].append((perf_counter() - inicio) * 1000)
    print("Primer lote excluido de escritura; control y candidato alternan el orden.")
    for posicion, copia in enumerate(colecciones):
        print(f"Copia {posicion}, inserciones 4 × 1000 (ms):",
              [round(t, 3) for t in duraciones[posicion]], "mediana:", round(median(duraciones[posicion]), 3))
        ejecutar(copia, bandeja, orden, 25)
        ejecutar(copia, exportar, {k: -v for k, v in orden.items()}, 0)
    print("Copias conservadas en el volumen de pruebas, separadas de tickets.")
"""


if __name__ == "__main__":
    verificar_config()
    print(python_api(PRUEBA))
