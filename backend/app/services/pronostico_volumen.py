"""Compara métodos simples de proyección sobre ventanas futuras reservadas."""
from __future__ import annotations

from datetime import date, timedelta
from statistics import mean

import numpy as np
from sklearn.linear_model import LinearRegression

TRAMOS = 4
VENTANA_MOVIL = 28
DIAS_ESTACIONALES = 365


def dias_requeridos(horizonte):
    return max(60, 2 * horizonte) + TRAMOS * horizonte


def _lineal(historia, horizonte):
    n = len(historia)
    modelo = LinearRegression().fit(np.arange(n).reshape(-1, 1), historia)
    return modelo.predict(np.arange(n, n + horizonte).reshape(-1, 1)).clip(min=0).tolist()


def _predicciones(historia, horizonte, estacional):
    salidas = {
        "ultimo_valor": [historia[-1]] * horizonte,
        "promedio_historico": [mean(historia)] * horizonte,
        "promedio_movil_28d": [mean(historia[-VENTANA_MOVIL:])] * horizonte,
        "tendencia_lineal": _lineal(historia, horizonte),
    }
    if estacional:
        salidas["estacional_365d"] = [historia[len(historia) - DIAS_ESTACIONALES + (i % DIAS_ESTACIONALES)] for i in range(horizonte)]
    return salidas


def evaluar_proyeccion(serie: list[tuple[date, int]], *, horizonte_dias: int = 30) -> dict:
    if horizonte_dias < 1:
        raise ValueError("El horizonte debe ser de al menos un día.")
    requerido = dias_requeridos(horizonte_dias)
    fechas = [fecha for fecha, _ in serie]
    valores = [valor for _, valor in serie]
    observado = [{"fecha": d.isoformat(), "valor": v} for d, v in serie]
    datos = {
        "estado": "datos_insuficientes", "suficiente_datos": False, "muestras": len(serie),
        "minimo_requerido": requerido, "horizonte_dias": horizonte_dias,
        "desde_observado": fechas[0].isoformat() if fechas else None,
        "hasta_observado": fechas[-1].isoformat() if fechas else None,
        "desde_proyeccion": None, "hasta_proyeccion": None,
        "observado": observado, "proyectado": [], "banda": [], "metodo": None,
        "mae": {}, "tramos": [],
        "mensaje": f"Se necesitan {requerido} días completos para evaluar cuatro ventanas de {horizonte_dias} días.",
        "limitacion": "El MAE resume los errores históricos. La proyección carece de intervalo de predicción validado.",
    }
    if any(b - a != timedelta(days=1) for a, b in zip(fechas, fechas[1:])) or any(
        not isinstance(v, int) or v < 0 for v in valores
    ):
        return {**datos, "mensaje": "La historia requiere un recuento válido para cada día, en orden."}
    if len(fechas) < requerido:
        return datos

    primer_corte = len(valores) - TRAMOS * horizonte_dias
    if sum(valores[:primer_corte]) < 5 or sum(v > 0 for v in valores[:primer_corte]) < 3:
        return {**datos, "mensaje": "El tramo de entrenamiento tiene menos de cinco tickets o menos de tres días con reportes."}
    estacional = primer_corte >= DIAS_ESTACIONALES and len(valores) > DIAS_ESTACIONALES
    errores = {}
    for corte in range(primer_corte, len(valores), horizonte_dias):
        real = valores[corte:corte + horizonte_dias]
        estimados = _predicciones(valores[:corte], horizonte_dias, estacional)
        mae_tramo = {
            nombre: mean(abs(a - b) for a, b in zip(real, prediccion, strict=True))
            for nombre, prediccion in estimados.items()
        }
        for nombre, mae in mae_tramo.items():
            errores.setdefault(nombre, []).append(mae)
        datos["tramos"].append({
            "desde": fechas[corte].isoformat(), "hasta": fechas[corte + horizonte_dias - 1].isoformat(),
            "mae": mae_tramo,
        })

    datos["mae"] = {nombre: mean(mae) for nombre, mae in errores.items()}
    metodo = min(datos["mae"], key=datos["mae"].get)
    proyeccion = _predicciones(valores, horizonte_dias, estacional)[metodo]
    fechas_futuras = [fechas[-1] + timedelta(days=i) for i in range(1, horizonte_dias + 1)]
    return {
        **datos, "estado": "validado", "suficiente_datos": True, "metodo": metodo,
        "desde_proyeccion": fechas_futuras[0].isoformat(), "hasta_proyeccion": fechas_futuras[-1].isoformat(),
        "proyectado": [{"fecha": d.isoformat(), "valor": round(v, 2)} for d, v in zip(fechas_futuras, proyeccion, strict=True)],
        "mensaje": "Método elegido por el menor error absoluto medio en cuatro periodos históricos.",
    }
