"""Alertas locales para revisión técnica. Las señales no cambian tickets ni inventario."""
from __future__ import annotations

import hashlib
import hmac
from collections import Counter, defaultdict
from datetime import date, timedelta

import numpy as np
from sklearn.cluster import DBSCAN
from sklearn.ensemble import IsolationForest
from sklearn.feature_extraction.text import TfidfVectorizer
from sklearn.metrics.pairwise import cosine_distances
from starlette.concurrency import run_in_threadpool

from app.core.config import settings
from app.core.db import agregar, get_db
from app.core.errors import Validacion
from app.core.time import business_tz, local_date, utcnow
from app.services import analitica_service, clasificacion_local, ticket_service

TIPOS = {"posible_colectiva", "aumento_atipico"}
TOPE_COLECTIVAS = 900
DIAS_REFERENCIA = 56
HORAS_VECINDAD = 2
TOPE_OFICINAS = 40


def _senal(tipo: str, identidad: str, **datos) -> dict:
    clave = hashlib.sha256(f"{tipo}:{identidad}".encode()).hexdigest()
    firma = _firma(tipo, clave)
    return {"id": clave, "tipo": tipo, "firma_revision": firma, **datos}


def _firma(tipo: str, clave: str) -> str:
    return hmac.digest(settings.secret_key.encode(), f"prevencion:{tipo}:{clave}".encode(), "sha256").hex()


def _texto(fila):
    return f"{fila.get('asunto') or ''} {fila.get('descripcion') or ''}".strip()[:700]


def agrupar_colectivas(registros: list[dict]) -> list[dict]:
    """Vecindad por texto y tiempo dentro de la misma categoría y zona."""
    grupos = defaultdict(list)
    for fila in registros:
        if _texto(fila):
            grupos[(fila["zona_id"], fila["categoria"])].append(fila)

    resultados = []
    for lote in grupos.values():
        if len(lote) < 3 or len({r["oficina_id"] for r in lote}) < 2:
            continue
        lote.sort(key=lambda r: (r["creado_en"], str(r["_id"])))
        try:
            vectores = TfidfVectorizer(analyzer="char_wb", ngram_range=(3, 4), max_features=6000).fit_transform(
                [_texto(r) for r in lote]
            )
        except ValueError:
            continue
        tiempo = np.asarray([r["creado_en"].timestamp() / 3600 for r in lote])
        distancias = np.maximum(cosine_distances(vectores) / 0.72,
                                abs(tiempo[:, None] - tiempo[None, :]) / HORAS_VECINDAD)
        np.fill_diagonal(distancias, 0)
        etiquetas = DBSCAN(eps=1.0, min_samples=3, metric="precomputed").fit_predict(distancias)
        grupos_detectados = defaultdict(list)
        for fila, etiqueta in zip(lote, etiquetas, strict=True):
            if etiqueta >= 0:
                grupos_detectados[int(etiqueta)].append(fila)
        for miembros in grupos_detectados.values():
            oficinas = {r["oficina_id"]: r.get("oficina_nombre") or "Oficina registrada" for r in miembros}
            inicio, fin = miembros[0]["creado_en"], miembros[-1]["creado_en"]
            if len(oficinas) < 2 or fin - inicio > timedelta(hours=6):
                continue
            resultados.append(_senal(
                "posible_colectiva", str(miembros[0]["_id"]), categoria=miembros[0]["categoria"],
                zona=miembros[0].get("zona_nombre") or "Zona registrada",
                oficinas=sorted(oficinas.values()), desde=inicio, hasta=fin, total=len(miembros),
                tickets=[{"id": str(r["_id"]), "codigo": r.get("codigo") or "Ver ticket"} for r in miembros[:12]],
            ))
    return sorted(resultados, key=lambda r: (-r["total"], r["id"]))[:10]


def detectar_aumentos(series: list[dict], ultimo_dia: date, dias_observados: int) -> dict:
    alertas = []
    con_historial = 0
    corte = ultimo_dia - timedelta(days=dias_observados - 1)
    inicio = corte - timedelta(days=DIAS_REFERENCIA)
    for serie in series:
        cantidades = serie["cantidades"]
        if not cantidades or min(cantidades) > inicio + timedelta(days=6):
            continue
        referencia = np.asarray([cantidades.get(inicio + timedelta(days=i), 0) for i in range(DIAS_REFERENCIA)])
        if np.count_nonzero(referencia) < 12:
            continue
        con_historial += 1
        # La señal busca aumentos claros en reportes; incluye días sin tickets.
        modelo = IsolationForest(n_estimators=64, contamination="auto", random_state=42, n_jobs=1)
        modelo.fit(referencia.reshape(-1, 1))
        dias = [corte + timedelta(days=i) for i in range(dias_observados)]
        valores = np.asarray([cantidades.get(dia, 0) for dia in dias])
        etiquetas = modelo.predict(valores.reshape(-1, 1))
        habitual = float(np.median(referencia))
        for dia, total, etiqueta in zip(dias, valores, etiquetas, strict=True):
            if etiqueta == -1 and total >= max(3, habitual + 2) and total >= np.quantile(referencia, 0.9):
                alertas.append(_senal("aumento_atipico", f"{serie['id']}:{dia}",
                                      oficina_id=str(serie["id"]), oficina=serie["nombre"], dia=dia,
                                      total=int(total), referencia_mediana=habitual,
                                      referencia_desde=inicio, referencia_hasta=corte - timedelta(days=1)))
    return {"suficientes": con_historial,
            "items": sorted(alertas, key=lambda r: (-r["total"], r["id"]))[:10]}


async def panel(filtros: dict, *, usuario: dict) -> dict:
    desde, hasta, _, _ = analitica_service.resolver_periodo(filtros)
    hasta = min(hasta, local_date())
    recientes = max(desde, hasta - timedelta(days=6))
    consulta = await ticket_service.consulta_lectura(
        {"fecha_desde": recientes, "fecha_hasta": hasta}, usuario=usuario)
    consulta.update(zona_id={"$type": "objectId"}, oficina_id={"$type": "objectId"},
                    categoria={"$type": "string", "$ne": ""})
    documentos = await get_db().tickets.find(consulta, {
        "creado_en": 1, "zona_id": 1, "zona_nombre": 1, "oficina_id": 1, "oficina_nombre": 1,
        "categoria": 1, "asunto": 1, "descripcion": 1, "codigo": 1,
    }).sort([("creado_en", -1), ("_id", -1)]).limit(TOPE_COLECTIVAS + 1).to_list(TOPE_COLECTIVAS + 1)
    colectivas = await run_in_threadpool(agrupar_colectivas, documentos[:TOPE_COLECTIVAS])
    ultimo_completo = min(hasta, local_date() - timedelta(days=1))
    dias = min(7, max(0, (ultimo_completo - desde).days + 1))
    if dias:
        historico_desde = ultimo_completo - timedelta(days=dias - 1 + DIAS_REFERENCIA)
        series = await _series_oficinas(historico_desde, ultimo_completo, usuario)
        atipicos = await run_in_threadpool(detectar_aumentos, series, ultimo_completo, dias)
    else:
        atipicos = {"suficientes": 0, "items": []}
    senales = colectivas + atipicos["items"]
    evaluaciones = await _evaluaciones(senales, usuario)
    for senal in senales:
        senal.update(evaluaciones.get(senal["id"], {"revisiones": 0, "utiles": 0, "mi_revision": None}))
    relevancia = await agregar("ia_revision_similitud", [
        {"$group": {"_id": None, "revisiones": {"$sum": 1}, "utiles": {"$sum": {"$cond": ["$util", 1, 0]}}}},
    ])
    return {"colectivas": {"items": colectivas, "desde": recientes, "hasta": hasta,
                          "tickets_analizados": min(len(documentos), TOPE_COLECTIVAS), "limitado": len(documentos) > TOPE_COLECTIVAS},
            "atipicos": {**atipicos, "dias_referencia": DIAS_REFERENCIA, "dias_observados": dias},
            "metodo": "senal_para_revision", "clasificador": await clasificacion_local.estado(),
            "similitud": {k: relevancia[0][k] if relevancia else 0 for k in ("revisiones", "utiles")}}


async def _series_oficinas(desde, hasta, usuario):
    alcance = ticket_service.consulta_listado({"fecha_desde": desde, "fecha_hasta": hasta}, usuario=usuario)
    alcance["oficina_id"] = {"$type": "objectId"}
    filas = await agregar("tickets", [
        {"$match": alcance},
        {"$group": {"_id": {"oficina": "$oficina_id", "dia": {"$dateTrunc": {
            "date": "$creado_en", "unit": "day", "timezone": str(business_tz()),
        }}}, "nombre": {"$last": "$oficina_nombre"}, "total": {"$sum": 1}}},
        {"$group": {"_id": "$_id.oficina", "nombre": {"$last": "$nombre"}, "volumen": {"$sum": "$total"},
                    "dias": {"$push": {"dia": "$_id.dia", "total": "$total"}}}},
        {"$sort": {"volumen": -1, "_id": 1}}, {"$limit": TOPE_OFICINAS},
    ], maxTimeMS=8000)
    return [{"id": r["_id"], "nombre": r.get("nombre") or "Oficina registrada",
             "cantidades": {d["dia"].astimezone(business_tz()).date(): d["total"] for d in r["dias"]}} for r in filas]


async def _evaluaciones(senales, usuario):
    if not senales:
        return {}
    filas = await agregar("ia_revision_senales", [
        {"$match": {"senal_id": {"$in": [s["id"] for s in senales]}}},
        {"$group": {"_id": "$senal_id", "revisiones": {"$sum": 1}, "utiles": {"$sum": {"$cond": ["$util", 1, 0]}},
                    "mias": {"$sum": {"$cond": [{"$eq": ["$usuario_id", usuario["_id"]]}, 1, 0]}},
                    "mias_utiles": {"$sum": {"$cond": [{"$and": [
                        {"$eq": ["$usuario_id", usuario["_id"]]}, "$util",
                    ]}, 1, 0]}}}},
    ])
    return {f["_id"]: {"revisiones": f["revisiones"], "utiles": f["utiles"],
                       "mi_revision": bool(f["mias_utiles"]) if f["mias"] else None} for f in filas}


async def revisar(senal_id: str, tipo: str, firma: str, util: bool, *, usuario: dict) -> dict:
    if tipo not in TIPOS or not hmac.compare_digest(firma, _firma(tipo, senal_id)):
        raise Validacion("La señal no se pudo verificar. Actualiza el panel.")
    await get_db().ia_revision_senales.update_one(
        {"_id": f"{usuario['_id']}:{senal_id}"},
        {"$set": {"senal_id": senal_id, "tipo": tipo, "util": util, "usuario_id": usuario["_id"], "fecha": utcnow()}},
        upsert=True,
    )
    return {"ok": True}
