"""Clasificación de categorías confirmadas por TI con evaluación temporal y artefactos JSON."""
from __future__ import annotations

import json
from collections import Counter
from datetime import datetime
from uuid import uuid4

import numpy as np
from sklearn.feature_extraction.text import HashingVectorizer, TfidfTransformer
from sklearn.metrics import accuracy_score, classification_report, f1_score
from sklearn.svm import LinearSVC
from starlette.concurrency import run_in_threadpool

from app.core.config import settings
from app.core.db import get_db
from app.core.time import utcnow
from app.services.categorias_ticket_service import categoria_del_catalogo, categorias_activas

COLECCION = "versiones_clasificador_tickets"
DIMENSION = 8192
MINIMO_ENTRENAMIENTO = 12
MINIMO_EVALUACION = 5
MAXIMO_MUESTRAS = 5000


def texto_reporte(ticket: dict) -> str:
    """Solo las palabras del reporte. La categoría, diagnóstico y solución no son entradas."""
    return str(ticket.get("descripcion") or ("" if ticket.get("asunto_editado_ti") else ticket.get("asunto")) or "").strip()[:1600]


def _vectorizador() -> HashingVectorizer:
    # Almacena parámetros numéricos. El artefacto no contiene un vocabulario extraído de los tickets.
    return HashingVectorizer(analyzer="char_wb", ngram_range=(3, 5), n_features=DIMENSION,
                             alternate_sign=False, norm=None, strip_accents="unicode")


def entrenar(registros: list[dict], catalogo: list[str]) -> dict:
    from app.services.ia_service import _clasificar_por_palabras

    filas = []
    vistos = set()
    # Deduplicar también entre tramos para que el mismo texto no se evalúe dos veces.
    for registro in sorted(registros, key=lambda r: (r["creado_en"], str(r.get("_id", "")))):
        categoria = categoria_del_catalogo(registro.get("categoria_confirmada_ti"), catalogo)
        texto = texto_reporte(registro)
        identidad = " ".join(texto.casefold().split())
        if not categoria or categoria != registro.get("categoria") or len(identidad) < 8 or identidad in vistos:
            continue
        vistos.add(identidad)
        filas.append((registro["creado_en"], registro["categoria_confirmada_en"], texto, categoria))
    if not filas:
        return {"estado": "datos_insuficientes", "motivo": "Todavía faltan categorías confirmadas manualmente por TI.",
                "metricas": {"entrenamiento": 0, "evaluacion": 0}}
    corte = filas[(len(filas) * 3) // 4][0].date()
    anteriores = [f for f in filas if f[0].date() < corte and f[1].date() < corte]
    posteriores = [f for f in filas if f[0].date() >= corte]
    etiquetas = sorted({f[3] for f in filas})
    y_ent = [f[3] for f in anteriores]
    y_eval = [f[3] for f in posteriores]
    cuenta_ent, cuenta_eval = Counter(y_ent), Counter(y_eval)
    metricas = {"entrenamiento": len(anteriores), "evaluacion": len(posteriores), "corte": corte.isoformat(),
                "por_categoria_entrenamiento": dict(cuenta_ent), "por_categoria_evaluacion": dict(cuenta_eval)}
    if len(etiquetas) < 2 or any(cuenta_ent[c] < MINIMO_ENTRENAMIENTO or cuenta_eval[c] < MINIMO_EVALUACION for c in etiquetas):
        return {"estado": "datos_insuficientes", "motivo": "Cada categoría debe tener ejemplos suficientes antes y después del corte.",
                "metricas": metricas}

    vectorizador = _vectorizador()
    tfidf = TfidfTransformer()
    x_ent = tfidf.fit_transform(vectorizador.transform([f[2] for f in anteriores]))
    x_eval = tfidf.transform(vectorizador.transform([f[2] for f in posteriores]))
    svm = LinearSVC(class_weight="balanced", random_state=42, max_iter=4000).fit(x_ent, y_ent)
    predicciones = svm.predict(x_eval)
    por_reglas = [categoria_del_catalogo(_clasificar_por_palabras(f[2], None)[0], catalogo) or "" for f in posteriores]
    mayoritaria = [cuenta_ent.most_common(1)[0][0]] * len(posteriores)
    f1 = f1_score(y_eval, predicciones, labels=etiquetas, average="macro", zero_division=0)
    bases = {"reglas": f1_score(y_eval, por_reglas, labels=etiquetas, average="macro", zero_division=0),
             "mayoritaria": f1_score(y_eval, mayoritaria, labels=etiquetas, average="macro", zero_division=0)}
    metricas.update({"f1_macro": f1, "exactitud": accuracy_score(y_eval, predicciones), "f1_referencia": bases,
                     "por_categoria": classification_report(y_eval, predicciones, labels=etiquetas, output_dict=True, zero_division=0)})
    if f1 <= max(bases.values()):
        return {"estado": "no_validado", "motivo": "La evaluación temporal no supera las reglas y la clase mayoritaria.",
                "metricas": metricas}
    return {"estado": "validado", "motivo": "Superó las referencias en las fechas posteriores al entrenamiento.",
            "metricas": metricas, "artefacto": {"formato": 1, "clases": svm.classes_.tolist(),
            "pesos": svm.coef_.tolist(), "interceptos": svm.intercept_.tolist(), "idf": tfidf.idf_.tolist()}}


def inferir(artefacto: dict, texto: str) -> str | None:
    if not texto.strip() or artefacto["formato"] != 1:
        return None
    clases = artefacto["clases"]
    pesos, interceptos, idf = (np.asarray(artefacto[k], dtype=float) for k in ("pesos", "interceptos", "idf"))
    filas = 1 if len(clases) == 2 else len(clases)
    if len(clases) < 2 or pesos.shape != (filas, DIMENSION) or interceptos.shape != (filas,) or idf.shape != (DIMENSION,):
        return None
    if not all(np.isfinite(v).all() for v in (pesos, interceptos, idf)) or (idf <= 0).any():
        return None
    entrada = _vectorizador().transform([texto[:1600]])
    if entrada.nnz == 0:
        return None
    tfidf = TfidfTransformer()
    tfidf.idf_ = idf
    puntuaciones = np.asarray(tfidf.transform(entrada) @ pesos.T + interceptos).ravel()
    if filas == 1:
        return clases[int(puntuaciones[0] > 0)] if puntuaciones[0] else None
    indices = np.argsort(puntuaciones)
    return clases[indices[-1]] if puntuaciones[indices[-1]] > puntuaciones[indices[-2]] else None


async def evaluar(*, fuente: str, publicar: bool = False) -> dict:
    if fuente not in {"ficticia", "historial_autorizado"} or (settings.app_env == "test") != (fuente == "ficticia"):
        raise ValueError("Usa datos ficticios en pruebas o una copia de historial institucional autorizado.")
    db = get_db()
    registros = await db.tickets.find(
        {"eliminado": {"$ne": True}, "categoria_confirmada_en": {"$type": "date"}, "creado_en": {"$type": "date"}},
        {"creado_en": 1, "categoria_confirmada_en": 1, "categoria_confirmada_ti": 1,
         "categoria": 1, "descripcion": 1, "asunto": 1, "asunto_editado_ti": 1},
    ).sort([("creado_en", -1), ("_id", -1)]).limit(MAXIMO_MUESTRAS).to_list(MAXIMO_MUESTRAS)
    resultado = await run_in_threadpool(entrenar, registros, await categorias_activas())
    version = uuid4().hex
    ahora = utcnow()
    artefacto = resultado.pop("artefacto", None)
    metadata = {**resultado, "version": version, "fuente": fuente, "evaluado_en": ahora}
    coleccion = db[COLECCION]
    await coleccion.insert_one({"_id": version, **metadata,
                               "artefacto_json": json.dumps(artefacto, allow_nan=False) if artefacto else None})
    puede_publicar = publicar and bool(artefacto)
    if puede_publicar:
        # El puntero y sus metadatos se escriben juntos; una evaluación fallida conserva la anterior.
        await coleccion.update_one({"_id": "publicacion"}, {"$set": {"actual": version}}, upsert=True)
    return {**metadata, "publicado": puede_publicar}


async def _publicado(*, incluir_modelo: bool = True):
    coleccion = get_db()[COLECCION]
    puntero = await coleccion.find_one({"_id": "publicacion"})
    if not puntero:
        return None
    origen = "ficticia" if settings.app_env == "test" else "historial_autorizado"
    return await coleccion.find_one({"_id": puntero["actual"], "estado": "validado", "fuente": origen},
                                    None if incluir_modelo else {"version": 1})


async def estado() -> dict:
    publicacion = await _publicado(incluir_modelo=False)
    origen = "ficticia" if settings.app_env == "test" else "historial_autorizado"
    historial = await get_db()[COLECCION].find({"fuente": origen}, {"artefacto_json": 0, "_id": 0}).sort(
        [("evaluado_en", -1), ("_id", -1)]
    ).limit(6).to_list(6)
    evaluada = historial[0] if historial else None
    ultimo_estado = (evaluada or {}).get("estado", "datos_insuficientes")
    estado_actual = "validado" if publicacion else ("no_validado" if ultimo_estado == "validado" else ultimo_estado)
    return {"estado": estado_actual,
            "publicada": publicacion.get("version") if publicacion else None,
            "ultima_evaluacion": evaluada, "evaluaciones": historial}


async def sugerir(ticket: dict, catalogo: list[str]) -> tuple[str, str] | None:
    publicacion = await _publicado()
    if not publicacion:
        return None
    try:
        candidata = await run_in_threadpool(inferir, json.loads(publicacion["artefacto_json"]), texto_reporte(ticket))
    except (ValueError, TypeError, KeyError, OverflowError):
        return None
    vigente = categoria_del_catalogo(candidata, catalogo)
    return (vigente, publicacion["version"]) if vigente else None
