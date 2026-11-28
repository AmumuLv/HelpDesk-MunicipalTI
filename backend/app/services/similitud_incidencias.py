"""Recuperación local de soluciones por cercanía de texto."""
from __future__ import annotations

from typing import Any

from bson import ObjectId
from sklearn.feature_extraction.text import TfidfVectorizer
from sklearn.neighbors import NearestNeighbors
from starlette.concurrency import run_in_threadpool

from app.core.db import get_db
from app.core.errors import Prohibido, Validacion
from app.core.time import utcnow
from app.domain.constants import ESTADOS_CERRADOS
from app.domain.permissions import tiene_permiso
from app.services import ticket_service

_MAX_CANDIDATOS = 150
_MAX_TEXTO = 1200


def cercania(consulta: str, textos: list[str], limite: int) -> list[tuple[int, float]]:
    """Devuelve posiciones y similitud del coseno de vecinos con léxico en común."""
    if not textos or not consulta.strip() or limite < 1:
        return []
    vectorizador = TfidfVectorizer(analyzer="char_wb", ngram_range=(3, 5), max_features=8000)
    try:
        candidatos = vectorizador.fit_transform([texto[:_MAX_TEXTO] for texto in textos])
    except ValueError:
        return []
    entrada = vectorizador.transform([consulta[:_MAX_TEXTO]])
    if entrada.nnz == 0:
        return []
    modelo = NearestNeighbors(metric="cosine", algorithm="brute").fit(candidatos)
    distancias, posiciones = modelo.kneighbors(entrada, n_neighbors=min(limite, len(textos)))
    return [(int(posicion), round(1 - float(distancia), 4))
            for posicion, distancia in zip(posiciones[0], distancias[0]) if distancia < 1]


async def soluciones(ticket_id: ObjectId, texto: str, *, usuario: dict[str, Any]) -> list[dict[str, Any]]:
    if usuario.get("rol") not in {"tecnico", "administrador"} or not tiene_permiso(usuario, "tickets.operar"):
        return []
    filtro = ticket_service.consulta_listado({"estado": list(ESTADOS_CERRADOS)}, usuario=usuario)
    filtro.update({"_id": {"$ne": ticket_id}, "nota_resolucion": {"$type": "string", "$ne": ""}})
    candidatos = await (get_db().tickets.find(filtro, {
        "asunto": 1, "descripcion": 1, "codigo": 1, "cerrado_en": 1, "categoria": 1, "nota_resolucion": 1,
    }).sort([("cerrado_en", -1), ("_id", -1)]).limit(_MAX_CANDIDATOS).to_list(_MAX_CANDIDATOS))
    textos = [f"{i.get('asunto') or ''} {i.get('descripcion') or ''}" for i in candidatos]
    cercanos = await run_in_threadpool(cercania, texto, textos, 4)
    resultados = [{"id": str(candidatos[i]["_id"]), "codigo": candidatos[i]["codigo"], "asunto": candidatos[i]["asunto"],
                   "categoria": candidatos[i].get("categoria"), "solucion": candidatos[i]["nota_resolucion"][:600],
                   "similitud": puntuacion} for i, puntuacion in cercanos]
    if resultados:
        decisiones = await get_db().ia_revision_similitud.find(
            {"_id": {"$in": [f"{usuario['_id']}:{ticket_id}:{r['id']}" for r in resultados]}},
            {"sugerido": 1, "util": 1},
        ).to_list(len(resultados))
        votos = {str(d["sugerido"]): d["util"] for d in decisiones}
        for resultado in resultados:
            resultado["mi_revision"] = votos.get(resultado["id"])
    return resultados


async def registrar_revision(ticket_id: ObjectId, sugerido: ObjectId, util: bool, *, usuario: dict[str, Any]) -> dict:
    if not tiene_permiso(usuario, "tickets.operar"):
        raise Prohibido("Esta revisión corresponde al equipo TI.")
    from app.services.ia_service import _recomendaciones_activas, _texto

    if not await _recomendaciones_activas(usuario):
        raise Prohibido("Las recomendaciones están desactivadas.")
    ticket = await ticket_service.obtener(ticket_id, usuario=usuario)
    coincidencias = await soluciones(ticket_id, _texto(ticket), usuario=usuario)
    if not any(item["id"] == str(sugerido) for item in coincidencias):
        raise Validacion("La coincidencia ya no está disponible. Actualiza el ticket.")
    await get_db().ia_revision_similitud.update_one(
        {"_id": f"{usuario['_id']}:{ticket_id}:{sugerido}"},
        {"$set": {"ticket_id": ticket_id, "usuario_id": usuario["_id"], "sugerido": sugerido, "util": util, "fecha": utcnow()}},
        upsert=True,
    )
    return {"ok": True}
