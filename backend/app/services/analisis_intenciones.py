"""Clasificador de intenciones local. El artefacto contiene únicamente datos JSON."""
from __future__ import annotations

import hashlib
import json
import logging
import re
import unicodedata
from functools import lru_cache
from pathlib import Path

import numpy as np
from sklearn.feature_extraction.text import TfidfVectorizer

DIRECTORIO = Path(__file__).resolve().parents[1] / 'datos' / 'intenciones'
ESPECIALES = frozenset({'fuera_de_dominio', 'intento_de_manipulacion'})
log = logging.getLogger(__name__)


def normalizar(texto):
    limpio = ''.join(c for c in unicodedata.normalize('NFD', texto.casefold()) if not unicodedata.combining(c))
    return ' '.join(re.findall(r'[^\W_]+', limpio))


def sha256(datos):
    cuerpo = json.dumps(datos, ensure_ascii=False, sort_keys=True, separators=(',', ':'), allow_nan=False)
    return hashlib.sha256(cuerpo.encode('utf8')).hexdigest()


class Intenciones:
    def __init__(self, datos, clases):
        if datos['version'] != 1 or set(datos['clases']) != clases or len(datos['clases']) != len(clases):
            raise ValueError('Formato o catálogo incompatible')
        vocabulario = datos['vocabulario']
        if not isinstance(vocabulario, dict):
            raise ValueError('Vocabulario invalido')
        cantidad = len(vocabulario)
        if not 0 < cantidad <= 20_000 or sorted(vocabulario.values()) != list(range(cantidad)):
            raise ValueError('Índices de vocabulario inválidos')
        self.idf = np.asarray(datos['idf'], dtype=float)
        self.coeficientes = np.asarray(datos['coeficientes'], dtype=float)
        self.intercepto = np.asarray(datos['intercepto'], dtype=float)
        if self.idf.shape != (cantidad,) or self.coeficientes.shape != (len(clases), cantidad) or self.intercepto.shape != (len(clases),):
            raise ValueError('Dimensiones inválidas')
        if not all(np.isfinite(a).all() for a in (self.idf, self.coeficientes, self.intercepto)) or (self.idf <= 0).any():
            raise ValueError('Pesos inválidos')
        self.clases = datos['clases']
        self.umbral, self.margen = datos['umbral'], datos['margen']
        if not all(isinstance(v, (int, float)) and 0 <= v <= 1 for v in (self.umbral, self.margen)):
            raise ValueError('Umbral o margen inválido')
        minimo, maximo = datos['n_gramas']
        if (minimo, maximo) not in {(2, 4), (3, 5)}:
            raise ValueError('Rango de n-gramas inválido')
        self.vectorizador = TfidfVectorizer(
            analyzer='char_wb', ngram_range=(minimo, maximo), preprocessor=normalizar, vocabulary=vocabulario,
        )
        self.vectorizador.idf_ = self.idf

    def puntajes(self, preguntas):
        logits = self.vectorizador.transform(preguntas) @ self.coeficientes.T + self.intercepto
        probabilidades = np.exp(logits - logits.max(axis=1, keepdims=True))
        return probabilidades / probabilidades.sum(axis=1, keepdims=True)

    def clasificar(self, pregunta):
        valores = self.puntajes([pregunta])[0]
        segunda, primera = np.argsort(valores)[-2:]
        if valores[primera] < self.umbral or valores[primera] - valores[segunda] < self.margen:
            return None
        return self.clases[primera]


@lru_cache(maxsize=1)
def cargar(clases):
    try:
        ruta = DIRECTORIO / 'modelo.json'
        if ruta.stat().st_size > 20_000_000:
            raise ValueError('Tamaño de artefacto inválido')
        contenido = json.loads(ruta.read_text(encoding='utf8'))
        datos = contenido['modelo']
        if contenido['sha256'] != sha256(datos):
            raise ValueError('Huella de modelo inválida')
        return Intenciones(datos, clases)
    except (OSError, ValueError, KeyError, TypeError, OverflowError):
        log.warning('Clasificador de Análisis IA no disponible. Se conservan las reglas locales.')
        return None