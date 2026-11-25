"""Comprobación de referencias e intervalos sobre una copia explícita de MongoDB."""
from __future__ import annotations

import argparse
import asyncio
from collections import Counter
from datetime import datetime
import json
import os

from bson import ObjectId
from pymongo import AsyncMongoClient
from pymongo.errors import PyMongoError

from app.domain.equipos import componente_escritorio

COLECCIONES_REQUERIDAS = {
    "tickets", "ticket_eventos", "ticket_mensajes", "notas_internas", "adjuntos",
    "activos", "conjuntos", "oficinas", "zonas", "usuarios", "historial_responsables",
}


async def comprobar(db) -> dict:
    """Devuelve hallazgos sin escribir en ninguna colección."""
    hallazgos: list[dict[str, str]] = []

    def anotar(codigo, coleccion, documento, campo=None):
        dato = {"codigo": codigo, "coleccion": coleccion, "id": str(documento["_id"])}
        if campo:
            dato["campo"] = campo
            if documento.get(campo) is not None:
                dato["referencia"] = str(documento[campo])
        hallazgos.append(dato)

    async def mapa(coleccion, *campos):
        return {d["_id"]: d async for d in db[coleccion].find({}, dict.fromkeys(campos, 1))}

    tickets = await mapa("tickets", "activo_id", "conjunto_id", "oficina_id", "zona_id")
    zonas = await mapa("zonas", "_id")
    oficinas = await mapa("oficinas", "zona_id")
    personas = await mapa("usuarios", "_id")
    conjuntos = await mapa("conjuntos", "oficina_id", "zona_id", "responsable_id")
    activos = await mapa("activos", "oficina_id", "zona_id", "responsable_id", "conjunto_id", "tipo")
    mensajes = await mapa("ticket_mensajes", "ticket_id")
    notas = await mapa("notas_internas", "ticket_id")

    def referencia(documento, coleccion, campo, destinos, *, opcional=False):
        valor = documento.get(campo)
        if valor is None and opcional:
            return
        if not isinstance(valor, ObjectId) or valor not in destinos:
            anotar("referencia_inexistente", coleccion, documento, campo)

    for ticket in tickets.values():
        for campo, destinos in (("activo_id", activos), ("conjunto_id", conjuntos),
                                 ("oficina_id", oficinas), ("zona_id", zonas)):
            referencia(ticket, "tickets", campo, destinos, opcional=True)

    for coleccion, datos in (("ticket_mensajes", mensajes), ("notas_internas", notas)):
        for d in datos.values():
            referencia(d, coleccion, "ticket_id", tickets)
    async for evento in db.ticket_eventos.find({}, {"ticket_id": 1}):
        referencia(evento, "ticket_eventos", "ticket_id", tickets)

    async for adjunto in db.adjuntos.find({}, {"ticket_id": 1, "mensaje_id": 1, "nota_id": 1}):
        referencia(adjunto, "adjuntos", "ticket_id", tickets, opcional=True)
        for campo, destinos in (("mensaje_id", mensajes), ("nota_id", notas)):
            referencia(adjunto, "adjuntos", campo, destinos, opcional=True)
            valor = adjunto.get(campo)
            padre = destinos.get(valor) if isinstance(valor, ObjectId) else None
            if padre and padre.get("ticket_id") != adjunto.get("ticket_id"):
                anotar("ticket_adjunto_no_coincide", "adjuntos", adjunto, campo)

    for oficina in oficinas.values():
        referencia(oficina, "oficinas", "zona_id", zonas)

    for coleccion, datos in (("conjuntos", conjuntos), ("activos", activos)):
        for d in datos.values():
            referencia(d, coleccion, "oficina_id", oficinas)
            referencia(d, coleccion, "zona_id", zonas)
            referencia(d, coleccion, "responsable_id", personas, opcional=True)
            oid = d.get("oficina_id")
            oficina = oficinas.get(oid) if isinstance(oid, ObjectId) else None
            if oficina and oficina.get("zona_id") != d.get("zona_id"):
                anotar("zona_distinta_de_oficina", coleccion, d, "zona_id")

    for activo in activos.values():
        referencia(activo, "activos", "conjunto_id", conjuntos, opcional=True)
        cid = activo.get("conjunto_id")
        conjunto = conjuntos.get(cid) if isinstance(cid, ObjectId) else None
        if conjunto and (conjunto.get("oficina_id") != activo.get("oficina_id")
                         or not componente_escritorio(activo.get("tipo"))):
            anotar("componente_incompatible", "activos", activo, "conjunto_id")

    # El historial de un equipo retirado se conserva. Se revisan sus fechas e
    # intervalos con el ID histórico, aunque el equipo ya no figure en el padrón.
    async for tramo in db.historial_responsables.find({}, {"activo_id": 1, "conjunto_id": 1}):
        ids = [tramo.get(campo) for campo in ("activo_id", "conjunto_id") if tramo.get(campo) is not None]
        if len(ids) != 1 or not isinstance(ids[0], ObjectId):
            anotar("entidad_historica_invalida", "historial_responsables", tramo)

    for campo in ("activo_id", "conjunto_id"):
        cursor = await db.historial_responsables.aggregate([
            {"$match": {campo: {"$type": "objectId"}}},
            {"$project": {campo: 1, "inicio": {"$ifNull": ["$inicio", "$fecha"]}, "fin": 1, "responsable_id": 1}},
            {"$sort": {campo: 1, "inicio": 1, "_id": 1}},
        ])
        entidad_anterior = None
        fin_maximo = None
        abierto = False
        async for tramo in cursor:
            if tramo[campo] != entidad_anterior:
                entidad_anterior, fin_maximo, abierto = tramo[campo], None, False
            inicio = tramo.get("inicio")
            fin = tramo.get("fin")
            if not isinstance(inicio, datetime) or (fin is not None and (
                not isinstance(fin, datetime) or fin < inicio
            )):
                anotar("intervalo_invalido", "historial_responsables", tramo, campo)
                continue
            referencia(tramo, "historial_responsables", "responsable_id", personas, opcional=True)
            if inicio == fin:  # un tramo de longitud cero no ocupa tiempo
                continue
            if abierto or (fin_maximo is not None and inicio < fin_maximo):
                anotar("intervalos_solapados", "historial_responsables", tramo, campo)
            if fin is None:
                abierto = True
            elif fin_maximo is None or fin > fin_maximo:
                fin_maximo = fin

    totales = Counter(h["codigo"] for h in hallazgos)
    return {
        "estado": "inconsistencias" if hallazgos else "ok", "total": len(hallazgos),
        "por_codigo": dict(sorted(totales.items())),
        "hallazgos": sorted(hallazgos, key=lambda h: (h["coleccion"], h["id"], h["codigo"], h.get("campo", ""))),
    }


async def _ejecutar(uri, base):
    async with AsyncMongoClient(uri, serverSelectionTimeoutMS=5_000, tz_aware=True) as cliente:
        db = cliente[base]
        faltantes = COLECCIONES_REQUERIDAS - set(await db.list_collection_names())
        if faltantes:
            return {
                "estado": "error", "codigo": "copia_incompleta",
                "colecciones_faltantes": sorted(faltantes),
            }
        return await comprobar(db)


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--base-copia", required=True, help="Nombre de la base ya restaurada en la réplica aislada.")
    opciones = parser.parse_args()
    uri = os.environ.get("MONGO_COPIA_URI")
    if not uri or opciones.base_copia in {"admin", "local", "config", "mesa_ayuda"}:
        print(json.dumps({"estado": "error", "codigo": "configuracion_de_copia_invalida"}))
        return 2
    try:
        reporte = asyncio.run(_ejecutar(uri, opciones.base_copia))
    except (PyMongoError, ValueError) as exc:
        print(json.dumps({"estado": "error", "codigo": type(exc).__name__}))
        return 2
    print(json.dumps(reporte, ensure_ascii=False))
    return 2 if reporte["estado"] == "error" else int(reporte["total"] > 0)


if __name__ == "__main__":
    raise SystemExit(main())
