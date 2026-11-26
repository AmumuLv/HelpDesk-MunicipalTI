"""Recuperación local de soluciones por cercanía de texto."""
from __future__ import annotations

from typing import Any

from bson import ObjectId
from sklearn.feature_extraction.text import TfidfVectorizer
from sklearn.neighbors import NearestNeighbors
from starlette.concurrency import run_in_threadpool

from app.core.db import get_db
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
        "asunto": 1, "descripcion": 1, "codigo": 1, "cerrado_en": 1, "nota_resolucion": 1,
    }).sort([("cerrado_en", -1), ("_id", -1)]).limit(_MAX_CANDIDATOS).to_list(_MAX_CANDIDATOS))
    textos = [f"{i.get('asunto') or ''} {i.get('descripcion') or ''}" for i in candidatos]
    cercanos = await run_in_threadpool(cercania, texto, textos, 4)
    return [{"id": str(candidatos[i]["_id"]), "codigo": candidatos[i]["codigo"], "asunto": candidatos[i]["asunto"],
             "similitud": puntuacion} for i, puntuacion in cercanos]
