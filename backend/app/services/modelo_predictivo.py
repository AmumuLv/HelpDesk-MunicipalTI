"""Validación cronológica del objetivo «al menos un ticket vinculado en 90 días»."""
from __future__ import annotations

from datetime import datetime, timezone
import hashlib
import json
import math
import warnings

import numpy as np
from sklearn import __version__ as version_sklearn
from sklearn.calibration import calibration_curve
from sklearn.exceptions import ConvergenceWarning
from sklearn.linear_model import LogisticRegression
from sklearn.metrics import (
    auc, brier_score_loss, confusion_matrix, f1_score,
    precision_recall_curve, precision_score, recall_score, roc_auc_score,
)
from sklearn.pipeline import make_pipeline
from sklearn.preprocessing import StandardScaler

from app.services.datos_predictivos import Conjunto, Observacion, VENTANA, probabilidades_lineas_base

VARIABLES = ("antiguedad_registro_dias", "tickets_previos_90d")
POSITIVOS_POR_VARIABLE = 10
CASOS_POR_CLASE_EVALUACION = 20
EQUIPOS_MINIMOS_BOOTSTRAP = 20
MAX_VARIACION_BRIER = 0.10
REPLICAS_BOOTSTRAP = 2000
SEMILLA = 2026


def huella_evaluacion(filas) -> str:
    filas = sorted(filas, key=lambda f: (f.corte, f.equipo_id))
    roles = [[f.equipo_id, f.corte.isoformat(), f.tipo_al_alta, *_x((f,))[0], f.etiqueta] for f in filas]
    return hashlib.sha256(json.dumps(roles, allow_nan=False, ensure_ascii=False).encode()).hexdigest()


def _x(filas):
    return [[getattr(fila, nombre) for nombre in VARIABLES] for fila in filas]


def _y(filas):
    return [fila.etiqueta for fila in filas]


def _por_corte(filas):
    agrupadas: dict[datetime, list[Observacion]] = {}
    for fila in filas:
        agrupadas.setdefault(fila.corte, []).append(fila)
    return {corte: agrupadas[corte] for corte in sorted(agrupadas)}


def _hay_muestras_entrenamiento(filas):
    y = _y(filas)
    requerido = POSITIVOS_POR_VARIABLE * len(VARIABLES)
    return sum(y) >= requerido and y.count(0) >= requerido


def _ajustar(filas, peso, semilla):
    modelo = make_pipeline(
        StandardScaler(), LogisticRegression(class_weight=peso, random_state=semilla, max_iter=500)
    )
    with warnings.catch_warnings():
        warnings.simplefilter("error", ConvergenceWarning)
        return modelo.fit(_x(filas), _y(filas))


def _peso_por_validacion_interna(filas, semilla):
    """Usa solo el entrenamiento cronológico para elegir el peso."""
    corte = max(f.corte for f in filas)
    ajuste = [f for f in filas if f.corte + 2 * VENTANA <= corte]
    comprobacion = [f for f in filas if f.corte == corte]
    if not _hay_muestras_entrenamiento(ajuste) or len(set(_y(comprobacion))) < 2:
        return None, {}
    errores = {}
    for peso in (None, "balanced"):
        modelo = _ajustar(ajuste, peso, semilla)
        errores[peso or "sin_peso"] = float(brier_score_loss(
            _y(comprobacion), modelo.predict_proba(_x(comprobacion))[:, 1],
        ))
    elegido = "balanced" if errores["balanced"] < errores["sin_peso"] else None
    return elegido, errores


def _intervalo_mejora(filas, y, predicciones, bases, semilla):
    """Remuestrea equipos completos y conserva juntas sus observaciones repetidas."""
    grupos: dict[str, list[int]] = {}
    for indice, fila in enumerate(filas):
        grupos.setdefault(fila.equipo_id, []).append(indice)
    perdidas = np.column_stack([np.square(p - y) for p in [predicciones, *bases.values()]])
    sumas = np.array([perdidas[indices].sum(axis=0) for indices in grupos.values()])
    tamanos = np.array([len(indices) for indices in grupos.values()])
    rng = np.random.default_rng(semilla)
    # Agrupa por equipo preservando el peso por observación. La mejor regla
    # se vuelve a escoger en cada réplica para la comparación.
    chances = np.full(len(grupos), 1 / len(grupos))
    mejoras = []
    for inicio in range(0, REPLICAS_BOOTSTRAP, 64):
        pesos = rng.multinomial(len(grupos), chances, size=min(64, REPLICAS_BOOTSTRAP - inicio))
        errores = (pesos @ sumas) / (pesos @ tamanos)[:, None]
        mejoras.extend(errores[:, 1:].min(axis=1) - errores[:, 0])
    return [float(v) for v in np.quantile(mejoras, [0.025, 0.975])]


def _metricas(y, p, *, calibrar=False):
    decisiones = p > 0.5
    precision_curva, recall_curva, _ = precision_recall_curve(y, p)
    salida = {
        "matriz_confusion": confusion_matrix(y, decisiones, labels=[0, 1]).tolist(),
        "precision": float(precision_score(y, decisiones, zero_division=0)),
        "recall": float(recall_score(y, decisiones, zero_division=0)),
        "f1": float(f1_score(y, decisiones, zero_division=0)),
        "pr_auc": float(auc(recall_curva, precision_curva)),
        "roc_auc": float(roc_auc_score(y, p)),
        "brier": float(brier_score_loss(y, p)),
        "clases": {"positivos": int(sum(y)), "negativos": int(len(y) - sum(y))},
    }
    if calibrar and min(salida["clases"].values()) >= 100:
        observada, pronosticada = calibration_curve(y, p, n_bins=5, strategy="quantile")
        salida["curva_calibracion"] = [
            {"estimada": float(e), "observada": float(o)}
            for e, o in zip(pronosticada, observada, strict=True)
        ]
    else:
        salida["curva_calibracion"] = None
    return salida


def entrenar_y_evaluar(conjunto: Conjunto, *, semilla: int = SEMILLA) -> dict:
    """Ajuste explícito. El resultado es un candidato, todavía sin publicar."""
    train = tuple(sorted(conjunto.entrenamiento, key=lambda f: (f.corte, f.equipo_id)))
    prueba = tuple(sorted(conjunto.evaluacion, key=lambda f: (f.corte, f.equipo_id)))
    tramos = _por_corte(prueba)
    if train and prueba and max(f.corte for f in train) + 2 * VENTANA > min(tramos):
        raise ValueError("El entrenamiento y la evaluación requieren 90 días de separación entre etiquetas.")
    for periodos in (_por_corte(train), tramos):
        fechas = list(periodos)
        if any(b - a < VENTANA for a, b in zip(fechas, fechas[1:])):
            raise ValueError("Las ventanas de etiqueta no pueden solaparse.")

    calidad = {
        "semilla": semilla,
        "version_sklearn": version_sklearn,
        "fecha": datetime.now(timezone.utc).isoformat(),
        "horizonte_dias": VENTANA.days,
        "muestras_entrenamiento": len(train),
        "muestras_evaluacion": len(prueba),
        "periodo_entrenamiento": [min(f.corte for f in train).isoformat(), (max(f.corte for f in train) + VENTANA).isoformat()] if train else [],
        "periodo_evaluacion": [min(tramos).isoformat(), (max(tramos) + VENTANA).isoformat()] if tramos else [],
        "equipos_evaluados": len({f.equipo_id for f in prueba}),
        "positivos_entrenamiento": sum(_y(train)),
        "negativos_entrenamiento": len(train) - sum(_y(train)),
        "clases_por_tramo": {
            fecha.isoformat(): {"positivos": sum(_y(filas)), "negativos": len(filas) - sum(_y(filas))}
            for fecha, filas in tramos.items()
        },
    }

    def resultado(estado, motivo, parametros=None):
        return {"estado": estado, "motivo": motivo, "calidad_modelo": calidad, "parametros": parametros}

    if any(v is None or not math.isfinite(v) or v < 0 for fila in _x((*train, *prueba)) for v in fila):
        return resultado("datos_insuficientes", "Hay características incompletas o inválidas.")
    if not _hay_muestras_entrenamiento(train):
        return resultado("datos_insuficientes", "El entrenamiento no tiene diez casos de cada clase por variable.")
    if len(tramos) < 2 or calidad["equipos_evaluados"] < EQUIPOS_MINIMOS_BOOTSTRAP:
        return resultado("datos_insuficientes", "Se requieren dos tramos y suficientes equipos para remuestrear.")
    if any(min(c.values()) < CASOS_POR_CLASE_EVALUACION for c in calidad["clases_por_tramo"].values()):
        return resultado("datos_insuficientes", "Cada tramo necesita al menos 20 positivos y 20 negativos.")

    try:
        peso, comparacion_pesos = _peso_por_validacion_interna(train, semilla)
        modelo = _ajustar(train, peso, semilla)
        p = modelo.predict_proba(_x(prueba))[:, 1]
    except (ValueError, RuntimeError, FloatingPointError, ConvergenceWarning):
        return resultado("no_validado", "El ajuste no pudo completarse.")
    if not np.isfinite(p).all():
        return resultado("no_validado", "El ajuste produjo probabilidades no finitas.")

    y = np.array(_y(prueba), dtype=int)
    bases = {n: np.array(v) for n, v in probabilidades_lineas_base(train, prueba).items()}
    calidad["class_weight"] = peso
    calidad["seleccion_peso_brier"] = comparacion_pesos
    calidad["metricas"] = _metricas(y, p, calibrar=True)
    calidad["huella_evaluacion"] = huella_evaluacion(prueba)
    calidad["lineas_base"] = {n: _metricas(y, v) for n, v in bases.items()}
    calidad["ic95_mejora_brier"] = _intervalo_mejora(prueba, y, p, bases, semilla)
    tramos_resultado = []
    indice = 0
    for inicio, filas in tramos.items():
        tramo = slice(indice, indice + len(filas))
        indice += len(filas)
        error = float(brier_score_loss(y[tramo], p[tramo]))
        mejora = min(float(brier_score_loss(y[tramo], b[tramo])) for b in bases.values()) - error
        tramos_resultado.append({
            "desde": inicio.isoformat(), "hasta_exclusivo": (inicio + VENTANA).isoformat(),
            "mejora_brier": mejora, "brier": error,
        })
    calidad["tramos"] = tramos_resultado
    mejoras = [t["mejora_brier"] for t in tramos_resultado]
    calidad["variacion_mejora_brier"] = max(mejoras) - min(mejoras)
    if calidad["variacion_mejora_brier"] > MAX_VARIACION_BRIER:
        return resultado("datos_insuficientes", "La mejora varía más de 0,10 puntos de Brier entre tramos.")
    inferior, superior = calidad["ic95_mejora_brier"]
    if inferior <= 0 <= superior:
        return resultado("datos_insuficientes", "El intervalo de mejora incluye cero.")
    if superior < 0 or min(mejoras) <= 0:
        return resultado("no_validado", "La validación no supera las líneas base en todos los tramos.")

    escala, regresion = modelo.steps[0][1], modelo.steps[1][1]
    return resultado("validado", "Superó la mejor tasa de referencia en los tramos reservados.", {
        "variables": list(VARIABLES), "media": escala.mean_.tolist(), "escala": escala.scale_.tolist(),
        "coeficientes": regresion.coef_[0].tolist(), "intercepto": float(regresion.intercept_[0]),
    })
