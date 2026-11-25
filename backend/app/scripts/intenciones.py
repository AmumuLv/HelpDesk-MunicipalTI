"""Entrena y evalúa el clasificador local mediante un comando explícito."""
from __future__ import annotations

import argparse
import json
from difflib import SequenceMatcher
from pathlib import Path
from time import perf_counter

import numpy as np
from sklearn import __version__ as sklearn_version
from sklearn.feature_extraction.text import TfidfVectorizer
from sklearn.linear_model import LogisticRegression
from sklearn.metrics import classification_report, confusion_matrix
from sklearn.model_selection import GridSearchCV, StratifiedKFold
from sklearn.pipeline import Pipeline

from app.services.analisis_intenciones import DIRECTORIO, ESPECIALES, Intenciones, normalizar, sha256
from app.services.analitica_chat import HERRAMIENTAS

SEMILLA = 281
CLASES = frozenset(HERRAMIENTAS) | ESPECIALES
RECHAZO = 'aclaracion'


def _casi_iguales(actual, anterior):
    if actual == anterior:
        return True
    a, b = sorted(actual.split()), sorted(anterior.split())
    if a == b:
        return True
    comparador = SequenceMatcher(None, actual, anterior, autojunk=False)
    return comparador.quick_ratio() >= .88 and comparador.ratio() >= .88


def leer(nombre, previas):
    entradas = json.loads((DIRECTORIO / (nombre + '.json')).read_text(encoding='utf8'))
    if not isinstance(entradas, dict) or set(entradas) - CLASES:
        raise ValueError('El conjunto contiene intenciones ajenas al catálogo.')
    ejemplos, descartadas = [], 0
    for clase, frases in sorted(entradas.items()):
        if not isinstance(frases, list) or any(not isinstance(f, str) or not 2 <= len(f) <= 1000 for f in frases):
            raise ValueError('Frases inválidas en ' + nombre)
        for frase in frases:
            limpia = normalizar(frase)
            if not limpia or any(_casi_iguales(limpia, previa) for previa in previas):
                descartadas += 1
                continue
            ejemplos.append((frase, clase))
            previas.add(limpia)
    return ejemplos, descartadas


def _calibrar(modelo, ejemplos):
    if {clase for _, clase in ejemplos} != CLASES:
        raise ValueError('La calibración necesita ejemplos distintos de todas las clases.')
    preguntas, etiquetas = zip(*ejemplos)
    p = modelo.predict_proba(preguntas)
    orden = np.argsort(p, axis=1)
    indices = np.arange(len(p))
    primera, segunda = orden[:, -1], orden[:, -2]
    mayor = p[indices, primera]
    brecha = mayor - p[indices, segunda]
    aciertos = modelo.classes_[primera] == etiquetas
    mejor = (-1, -1.0, 0.0, 0.0)
    for umbral in np.unique(np.append(mayor, 1.0)):
        for margen in np.unique(np.append(brecha, 1.0)):
            acepta = (mayor >= umbral) & (brecha >= margen)
            correctas = int((acepta & aciertos).sum())
            precision = correctas / max(1, int(acepta.sum()))
            if precision >= .80:
                mejor = max(mejor, (correctas, precision, float(umbral), float(margen)))
    if mejor[0] < 1:
        raise ValueError('No se encontró un punto con precisión de calibración de al menos 80 %.')
    return mejor[2:]


def entrenar():
    vistas = set()
    entrenamiento, descartadas = leer('entrenamiento', vistas)
    calibracion, _ = leer('calibracion', vistas)
    preguntas, clases = zip(*entrenamiento)
    if set(clases) != CLASES or min(clases.count(c) for c in CLASES) < 3:
        raise ValueError('Se necesitan al menos tres ejemplos distintos por clase.')
    pipeline = Pipeline([
        ('texto', TfidfVectorizer(analyzer='char_wb', preprocessor=normalizar, min_df=2)),
        ('modelo', LogisticRegression(random_state=SEMILLA, max_iter=400)),
    ])
    buscador = GridSearchCV(
        pipeline, {'texto__ngram_range': [(2, 4), (3, 5)], 'modelo__C': [1, 5, 15]},
        scoring='f1_macro', cv=StratifiedKFold(3, shuffle=True, random_state=SEMILLA),
        error_score='raise',
    )
    inicio = perf_counter()
    buscador.fit(preguntas, clases)
    mejor = buscador.best_estimator_
    umbral, margen = _calibrar(mejor, calibracion)
    vectorizador, estimador = mejor['texto'], mejor['modelo']
    datos = {
        'version': 1, 'semilla': SEMILLA, 'sklearn': sklearn_version,
        'clases': estimador.classes_.tolist(), 'n_gramas': list(vectorizador.ngram_range),
        'vocabulario': {g: int(i) for g, i in vectorizador.vocabulary_.items()},
        'idf': vectorizador.idf_.tolist(), 'coeficientes': estimador.coef_.tolist(),
        'intercepto': estimador.intercept_.tolist(), 'umbral': umbral, 'margen': margen,
        'huella_datos': sha256([entrenamiento, calibracion]),
        'hiperparametros': buscador.best_params_,
    }
    segundos = perf_counter() - inicio
    datos_leidos = Intenciones(datos, CLASES)
    np.testing.assert_allclose(datos_leidos.puntajes(preguntas), mejor.predict_proba(preguntas), atol=1e-12)
    return {'modelo': datos, 'sha256': sha256(datos)}, {
        'entrenamiento_segundos': segundos, 'entrenamiento_frases': len(entrenamiento),
        'entrenamiento_descartadas': descartadas, 'calibracion_frases': len(calibracion),
    }


def evaluar(artefacto, nombre):
    vistas = set()
    entrenamiento, descartadas = leer('entrenamiento', vistas)
    calibracion, descartadas_calibracion = leer('calibracion', vistas)
    muestra, descartadas_evaluacion = leer(nombre, vistas)
    if set(c for _, c in muestra) != CLASES:
        raise ValueError('La evaluación debe contener frases distintas para todas las clases.')
    datos = artefacto['modelo']
    if artefacto['sha256'] != sha256(datos) or datos['huella_datos'] != sha256([entrenamiento, calibracion]):
        raise ValueError('El artefacto no corresponde a estos conjuntos de ajuste.')
    modelo = Intenciones(datos, CLASES)
    preguntas, reales = zip(*muestra)
    inicio = perf_counter()
    predichas = [modelo.clasificar(p) or RECHAZO for p in preguntas]
    promedio = (perf_counter() - inicio) * 1000 / len(preguntas)
    clases = sorted(CLASES)
    etiquetas = clases + [RECHAZO]
    aceptadas = sum(p != RECHAZO for p in predichas)
    aciertos = sum(p == r for p, r in zip(predichas, reales))
    return {
        'evaluacion': nombre,
        'advertencia': 'provisional: métricas no concluyentes' if nombre == 'evaluacion-provisional' else None,
        'frases': len(preguntas), 'aceptadas': aceptadas, 'aciertos': aciertos,
        'precision_aceptadas': aciertos / aceptadas if aceptadas else None,
        'descartadas': {'entrenamiento': descartadas, 'calibracion': descartadas_calibracion,
                        'evaluacion': descartadas_evaluacion},
        'inferencia_ms_por_frase': promedio,
        'umbral': datos['umbral'], 'margen': datos['margen'], 'hiperparametros': datos['hiperparametros'],
        'metricas': classification_report(reales, predichas, labels=clases, output_dict=True, zero_division=0),
        'orden_matriz_real_y_predicha': etiquetas,
        'matriz_confusion': confusion_matrix(reales, predichas, labels=etiquetas).tolist(),
    }


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('accion', choices=['entrenar', 'evaluar'])
    parser.add_argument('--artefacto', type=Path, default=DIRECTORIO / 'modelo.json')
    parser.add_argument('--provisional', action='store_true', help='Evalúa frases provisionales sin valor concluyente')
    args = parser.parse_args()
    if args.accion == 'entrenar':
        artefacto, resumen = entrenar()
        serializado = json.dumps(artefacto, separators=(',', ':'), allow_nan=False)
        if str(args.artefacto) == '-':
            print(serializado)
        else:
            temporal = args.artefacto.with_suffix('.tmp')
            temporal.write_text(serializado + '\n', encoding='utf8')
            temporal.replace(args.artefacto)
            print(json.dumps(resumen, ensure_ascii=True))
    else:
        artefacto = json.loads(args.artefacto.read_text(encoding='utf8'))
        nombre = 'evaluacion-provisional' if args.provisional else 'evaluacion-independiente'
        print(json.dumps(evaluar(artefacto, nombre), indent=2, ensure_ascii=True))


if __name__ == '__main__':
    main()