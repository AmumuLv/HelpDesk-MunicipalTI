"""Versiones JSON inmutables y publicación explícita con comparación común."""
from __future__ import annotations

from datetime import datetime, timezone
import json
import math
from uuid import uuid4

from pymongo.errors import DuplicateKeyError

from app.core.config import settings
from app.core.db import get_db
from app.services.datos_predictivos import Conjunto, VENTANA
from app.services.modelo_predictivo import VARIABLES, huella_evaluacion

COLECCION = "versiones_modelo_tickets"
PUNTERO = "publicacion"


def permitir_fuente(fuente: str) -> None:
    if fuente == "historial_autorizado":
        return
    if fuente != "ficticia" or settings.app_env != "test":
        raise ValueError("Los datos ficticios solo se publican en el entorno de pruebas.")


def probabilidad(parametros: dict, valores: tuple[int, int]) -> float:
    if parametros["variables"] != list(VARIABLES):
        raise ValueError("Variables del artefacto incompatibles.")
    vectores = [parametros[n] for n in ("media", "escala", "coeficientes")]
    if any(len(v) != len(VARIABLES) or not all(math.isfinite(x) for x in v) for v in vectores):
        raise ValueError("Parámetros del artefacto inválidos.")
    if any(e <= 0 for e in parametros["escala"]) or not math.isfinite(parametros["intercepto"]):
        raise ValueError("Escala o intercepto inválidos.")
    if any(v < 0 or not math.isfinite(v) for v in valores):
        raise ValueError("Características incompletas o inválidas.")
    logit = parametros["intercepto"] + sum(
        (v - m) * c / e for v, m, e, c in zip(valores, *vectores, strict=True)
    )
    if logit >= 0:
        return 1 / (1 + math.exp(-logit))
    exp = math.exp(logit)
    return exp / (1 + exp)


async def registrar_candidato(resultado: dict, *, fuente: str, db=None) -> str:
    permitir_fuente(fuente)
    coleccion = (get_db() if db is None else db)[COLECCION]
    version = uuid4().hex
    await coleccion.insert_one({
        "_id": version, "fuente": fuente,
        "artefacto_json": json.dumps(resultado, allow_nan=False, sort_keys=True),
        "registrado_en": datetime.now(timezone.utc),
    })
    return version


def _leer(documento):
    return {**json.loads(documento["artefacto_json"]), "version": documento["_id"], "fuente": documento["fuente"]}


async def _candidato(coleccion, version):
    dato = await coleccion.find_one({"_id": version, "artefacto_json": {"$exists": True}})
    if dato is None:
        raise ValueError("No existe la versión solicitada.")
    resultado = _leer(dato)
    permitir_fuente(resultado["fuente"])
    if resultado["estado"] != "validado":
        raise ValueError("Solo se puede publicar una versión validada.")
    probabilidad(resultado["parametros"], (0, 0))
    return resultado


async def obtener_activo(*, db=None):
    coleccion = (get_db() if db is None else db)[COLECCION]
    puntero = await coleccion.find_one({"_id": PUNTERO})
    if not puntero:
        return None
    return await _candidato(coleccion, puntero["actual"])


async def consultar_publicacion(*, db=None) -> tuple[dict, dict | None]:
    base = get_db() if db is None else db
    try:
        activo = await obtener_activo(db=base)
    except (ValueError, TypeError, KeyError, OverflowError):
        return {
            "estado": "no_validado", "version": None, "calidad_modelo": None,
            "motivo": "La versión publicada no se pudo verificar.",
        }, None
    if activo:
        return {
            "estado": "validado", "version": activo["version"], "calidad_modelo": activo["calidad_modelo"],
            "motivo": "Existe una versión publicada.", "fuente": activo["fuente"],
        }, activo
    fuentes = ["historial_autorizado", "ficticia"] if settings.app_env == "test" else ["historial_autorizado"]
    ultimo = await base[COLECCION].find_one({"fuente": {"$in": fuentes}}, sort=[("registrado_en", -1)])
    if not ultimo:
        return {
            "estado": "datos_insuficientes", "version": None, "calidad_modelo": None,
            "motivo": "Falta un historial autorizado con cobertura suficiente.",
        }, None
    candidato = _leer(ultimo)
    validado_sin_publicar = candidato["estado"] == "validado"
    return {
        "estado": "no_validado" if validado_sin_publicar else candidato["estado"],
        "version": None, "calidad_modelo": candidato["calidad_modelo"],
        "motivo": "El candidato aún no está publicado." if validado_sin_publicar else candidato["motivo"],
    }, None


async def estado_publicacion(*, db=None) -> dict:
    estado, _ = await consultar_publicacion(db=db)
    return estado


def _brier(modelo, filas):
    return sum(
        (probabilidad(modelo["parametros"], (fila.antiguedad_registro_dias, fila.tickets_previos_90d)) - fila.etiqueta) ** 2
        for fila in filas
    ) / len(filas)


async def publicar(version: str, conjunto: Conjunto, *, db=None) -> dict:
    coleccion = (get_db() if db is None else db)[COLECCION]
    nuevo = await _candidato(coleccion, version)
    filas = conjunto.evaluacion
    if not filas or huella_evaluacion(filas) != nuevo["calidad_modelo"]["huella_evaluacion"]:
        raise ValueError("Se requiere el mismo tramo evaluado para publicar.")
    error = _brier(nuevo, filas)
    if not math.isclose(error, nuevo["calidad_modelo"]["metricas"]["brier"], abs_tol=1e-12):
        raise ValueError("El tramo no reproduce el error del candidato.")

    puntero = await coleccion.find_one({"_id": PUNTERO})
    if not puntero:
        try:
            await coleccion.insert_one({"_id": PUNTERO, "actual": version, "historial": [version], "revision": 1})
        except DuplicateKeyError:
            return {"publicado": False, "motivo": "Otra publicación se confirmó simultáneamente."}
        return {"publicado": True, "version": version}
    anterior = await _candidato(coleccion, puntero["actual"])
    if anterior["fuente"] != nuevo["fuente"]:
        return {"publicado": False, "motivo": "Las versiones pertenecen a fuentes distintas."}
    fin_previo = datetime.fromisoformat(anterior["calidad_modelo"]["periodo_entrenamiento"][1])
    if min(f.corte for f in filas) < fin_previo + VENTANA:
        return {"publicado": False, "motivo": "No hay evaluación posterior comparable para la versión activa."}
    if error >= _brier(anterior, filas):
        return {"publicado": False, "motivo": "El candidato no mejora a la versión activa sobre los mismos datos."}

    cambio = await coleccion.update_one(
        {"_id": PUNTERO, "revision": puntero["revision"]},
        {"$set": {"actual": version}, "$addToSet": {"historial": version}, "$inc": {"revision": 1}},
    )
    return {"publicado": bool(cambio.modified_count), "version": version}


async def revertir(version: str, *, db=None) -> bool:
    coleccion = (get_db() if db is None else db)[COLECCION]
    await _candidato(coleccion, version)
    cambio = await coleccion.update_one(
        {"_id": PUNTERO, "historial": version, "actual": {"$ne": version}},
        {"$set": {"actual": version}, "$inc": {"revision": 1}},
    )
    return bool(cambio.modified_count)
