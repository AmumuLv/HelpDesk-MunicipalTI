"""Inferencia con versiones publicadas y estadísticas históricas."""

from __future__ import annotations

import asyncio
import math
import re
from datetime import date, datetime, time, timedelta, timezone
from typing import Any

from app.core.db import agregar, get_db
from app.core.time import utcnow
from app.services import pronostico_volumen, versiones_predictivas
from app.services.datos_predictivos import VENTANA
from app.services.modelo_predictivo import POSITIVOS_POR_VARIABLE, VARIABLES

MINIMO_MUESTRAS_MODELO = 2 * POSITIVOS_POR_VARIABLE * len(VARIABLES)
MINIMO_MUESTRAS_PRONOSTICO = pronostico_volumen.dias_requeridos(30)


def antiguedad_dias(activo: dict[str, Any]) -> int | None:
    garantia = ((activo.get("detalle_avanzado") or {}).get("compra_garantia") or {}) if activo.get("opciones_avanzadas") else {}
    referencia = garantia.get("fecha_compra") or activo.get("creado_en")
    if not referencia:
        return None
    if isinstance(referencia, date) and not hasattr(referencia, "hour"):
        dias = (utcnow().date() - referencia).days
    elif hasattr(referencia, "date"):
        dias = (utcnow().date() - referencia.date()).days
    else:
        dias = None
    return dias if dias is not None and dias >= 0 else None


def garantia_vigente(activo: dict[str, Any]) -> bool | None:
    garantia = ((activo.get("detalle_avanzado") or {}).get("compra_garantia") or {}) if activo.get("opciones_avanzadas") else {}
    vencimiento = garantia.get("vencimiento_garantia")
    if not vencimiento:
        return None
    try:
        fecha = (
            vencimiento
            if isinstance(vencimiento, date) and not hasattr(vencimiento, "hour")
            else (vencimiento.date() if hasattr(vencimiento, "date") else date.fromisoformat(str(vencimiento)[:10]))
        )
    except (TypeError, ValueError):
        return None
    return fecha >= utcnow().date()


def ram_instalada(activo: dict[str, Any]) -> float | None:
    detalle = activo.get("detalle_avanzado") or {}
    modulos = detalle.get("memoria_modulos") or []
    if modulos:
        return round(sum(float(m.get("capacidad_gb") or 0) for m in modulos), 1)
    texto = (activo.get("memoria_ram") or "").lower()
    coincidencia = re.search(r"(\d+(?:[.,]\d+)?)\s*gb", texto)
    if coincidencia:
        try:
            return float(coincidencia.group(1).replace(",", "."))
        except ValueError:
            return None
    return None


def ram_libre_gb(activo: dict[str, Any]) -> float | None:
    detalle = activo.get("detalle_avanzado") or {}
    madre = detalle.get("placa_madre") or {}
    if not madre:
        return None
    try:
        maxima = float(madre.get("ram_maxima_soportada") or 0)
        instalada = ram_instalada(activo) or 0.0
    except (TypeError, ValueError):
        return None
    if maxima <= 0:
        return None
    return round(max(maxima - instalada, 0), 1)


def _a_utc(dia: date) -> datetime:
    return datetime.combine(dia, time(0, 0), tzinfo=timezone.utc)


async def predecir_falla(activo: dict[str, Any]) -> dict[str, Any]:
    """Estima tickets futuros con parámetros publicados. Esta consulta no ajusta modelos."""
    db = get_db()
    ahora = utcnow()
    filtro = {"activo_id": activo["_id"], "eliminado": {"$ne": True}}
    conteo = await db["tickets"].count_documents({
        **filtro, "creado_en": {"$gte": ahora - timedelta(days=365), "$lt": ahora},
    })
    estado, modelo = await versiones_predictivas.consultar_publicacion(db=db)
    alta = activo.get("creado_en")
    estimada = None
    factores = []
    if modelo is not None:
        if not isinstance(alta, datetime) or alta.utcoffset() is None or alta > ahora:
            estado.update(estado="datos_insuficientes", motivo="Falta una fecha de alta válida para este equipo.")
        else:
            previos = await db["tickets"].count_documents({
                **filtro, "creado_en": {"$gte": ahora - VENTANA, "$lt": ahora},
            })
            try:
                estimada = round(versiones_predictivas.probabilidad(
                    modelo["parametros"], ((ahora - alta).days, previos),
                ), 3)
                factores = [f"{(ahora - alta).days} días desde el alta", f"{previos} tickets en los últimos 90 días"]
            except (ValueError, TypeError, KeyError, OverflowError):
                estado.update(estado="no_validado", motivo="El artefacto no permitió obtener una estimación válida.")

    calidad = estado["calidad_modelo"] or {}
    return {
        **estado,
        "probabilidad": estimada,
        "probabilidad_estimada": estimada,
        "nivel": None if estimada is None else "alta" if estimada >= 0.6 else "media" if estimada >= 0.3 else "baja",
        "horizonte_dias": VENTANA.days,
        "confianza": None,
        "factores": factores,
        "suficiente_datos": estimada is not None,
        "muestras": calidad.get("muestras_entrenamiento", 0),
        "minimo_requerido": MINIMO_MUESTRAS_MODELO,
        "actualizado_en": ahora,
        "hasta": ahora + VENTANA if estimada is not None else None,
        "tickets_historia": conteo,
        "dias_activo": antiguedad_dias(activo),
        "garantia_vigente": garantia_vigente(activo),
        "metodo": "modelo_entrenado" if estimada is not None else None,
        "aviso": "El objetivo es registrar al menos un ticket, no confirmar una avería física.",
    }


async def predecir_familias(limite: int = 10) -> list[dict[str, Any]]:
    """Estadísticas observadas por familia de equipos."""
    db = get_db()
    desde_utc = _a_utc(utcnow().date() - timedelta(days=365))
    pipeline = [
        {"$match": {"activo": {"$ne": False}}},
        {
            "$lookup": {
                "from": "tickets",
                "let": {"id_activo": "$_id"},
                "pipeline": [
                    {"$match": {"$expr": {"$eq": ["$activo_id", "$$id_activo"]}, "creado_en": {"$gte": desde_utc}, "eliminado": {"$ne": True}}},
                    {"$group": {"_id": None, "total": {"$sum": 1}}},
                ],
                "as": "historial",
            }
        },
        {"$addFields": {"tickets_12m": {"$ifNull": [{"$arrayElemAt": ["$historial.total", 0]}, 0]}}},
        {"$group": {"_id": "$tipo", "activos": {"$sum": 1}, "tickets": {"$sum": "$tickets_12m"}, "con_fallas": {"$sum": {"$cond": [{"$gt": ["$tickets_12m", 0]}, 1, 0]}}}},
        {"$sort": {"tickets": -1}},
        {"$limit": limite},
    ]
    filas = await agregar('activos', pipeline)
    salida: list[dict[str, Any]] = []
    for fila in filas:
        activos = fila.get("activos", 0) or 1
        tickets = fila.get("tickets", 0) or 0
        con_fallas = fila.get("con_fallas", 0) or 0
        tasa = round(tickets / activos, 3)
        salida.append(
            {
                "tipo": fila.get("_id"),
                "activos": activos,
                "tickets_12m": tickets,
                "tasa_falla": round(con_fallas / activos, 3),
                "tickets_por_equipo": tasa,
                "estado": "no_validado",
                "probabilidad": None,
                "probabilidad_estimada": None,
                "nivel": None,
                "metodo": "historial_observado",
                "metodo_explicacion": "Proporción observada de equipos con al menos un ticket en los últimos 12 meses.",
                "horizonte_dias": 365,
                "confianza": None,
                "calidad_modelo": None,
                "suficiente_datos": bool(tickets),
                "minimo_requerido": None,
                "actualizado_en": utcnow(),
            }
        )
    return salida


async def proyectar_volumen(
    serie: list[tuple[date, int]], *, horizonte_dias: int = 30
) -> dict[str, Any]:
    """Calcula la evaluación retrospectiva sin entrenar el modelo de equipos."""
    salida = await asyncio.to_thread(pronostico_volumen.evaluar_proyeccion, serie, horizonte_dias=horizonte_dias)
    for punto in salida["proyectado"]:
        punto.update(minimo=None, maximo=None)
    previsto = salida["proyectado"]
    pendiente = (previsto[-1]["valor"] - previsto[0]["valor"]) / (len(previsto) - 1) if len(previsto) > 1 else None
    return {
        **salida, "actualizado_en": utcnow(), "pendiente": pendiente,
        "tendencia": None if pendiente is None else "sube" if pendiente > 0 else "baja" if pendiente < 0 else "estable",
    }


def distribucion_confianza(valores: list[float]) -> list[dict[str, Any]]:
    total = len(valores)
    if not total:
        return []
    baja = sum(1 for v in valores if v < 0.55)
    media = sum(1 for v in valores if 0.55 <= v < 0.8)
    alta = sum(1 for v in valores if v >= 0.8)
    return [
        {"nivel": "baja", "cantidad": baja, "porcentaje": round(100 * baja / total, 1)},
        {"nivel": "media", "cantidad": media, "porcentaje": round(100 * media / total, 1)},
        {"nivel": "alta", "cantidad": alta, "porcentaje": round(100 * alta / total, 1)},
    ]


def media(valores: list[float]) -> float | None:
    if not valores:
        return None
    return round(sum(valores) / len(valores), 3)


def desviacion(valores: list[float]) -> float:
    if len(valores) < 2:
        return 0.0
    promedio = sum(valores) / len(valores)
    return math.sqrt(sum((v - promedio) ** 2 for v in valores) / (len(valores) - 1))
