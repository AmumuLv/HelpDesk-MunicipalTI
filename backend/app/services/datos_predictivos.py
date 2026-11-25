"""Construcción de observaciones temporales a partir de registros históricos verificados.

Objetivo: predecir si se registrará al menos un ticket vinculado al equipo
en los próximos 90 días. La categoría Hardware no confirma una avería física.
La frecuencia observada también depende de cuánto reportan los usuarios.
"""
from __future__ import annotations

from bisect import bisect_left
from collections import Counter, defaultdict
from collections.abc import Iterable
from dataclasses import dataclass
from datetime import datetime, timedelta

VENTANA = timedelta(days=90)


@dataclass(frozen=True)
class EquipoHistorico:
    id: str
    alta: datetime
    tipo_al_alta: str | None = None


@dataclass(frozen=True)
class CambioVinculo:
    registrado_en: datetime
    equipo_id: str | None


@dataclass(frozen=True)
class TicketHistorico:
    id: str
    creado_en: datetime
    cambios: tuple[CambioVinculo, ...]


@dataclass(frozen=True)
class Observacion:
    equipo_id: str
    corte: datetime
    antiguedad_registro_dias: int
    tipo_al_alta: str | None
    tickets_previos_90d: int
    etiqueta: int


@dataclass(frozen=True)
class Conjunto:
    entrenamiento: tuple[Observacion, ...]
    evaluacion: tuple[Observacion, ...]
    cortes_incompletos: tuple[datetime, ...]
    cortes_purgados: tuple[datetime, ...]


def _validar_fechas(fechas: Iterable[datetime]) -> None:
    if any(fecha.utcoffset() != timedelta(0) for fecha in fechas):
        raise ValueError("Las fechas deben tener zona horaria UTC.")


def _conteo(
    tickets: list[TicketHistorico], fechas: list[datetime], desde: datetime, hasta: datetime
) -> Counter[str]:
    inicio, fin = bisect_left(fechas, desde), bisect_left(fechas, hasta)
    conteo: Counter[str] = Counter()
    for ticket in tickets[inicio:fin]:
        vinculo = next((c for c in reversed(ticket.cambios) if c.registrado_en < hasta), None)
        if vinculo is not None and vinculo.equipo_id is not None:
            conteo[vinculo.equipo_id] += 1
    return conteo


def construir_conjunto(
    equipos: Iterable[EquipoHistorico],
    tickets: Iterable[TicketHistorico],
    cortes: Iterable[datetime],
    *,
    cobertura_desde: datetime,
    cobertura_hasta: datetime,
    inicio_evaluacion: datetime,
) -> Conjunto:
    """Usa cobertura comprobada [desde, hasta); nunca se infiere de la última fila.

    Un vínculo cuenta solo si se registró antes de finalizar la ventana respectiva.
    La desvinculación o baja documentada de un ticket se representa con equipo_id
    nulo en su fecha real. Cada ticket debe aportar su estado inicial fechado,
    incluido un vínculo nulo explícito si se creó sin equipo. No usar el
    activo_id actual como vínculo histórico.
    """
    equipos, tickets, cortes = list(equipos), list(tickets), list(cortes)
    _validar_fechas((cobertura_desde, cobertura_hasta, inicio_evaluacion))
    _validar_fechas(cortes)
    _validar_fechas(ticket.creado_en for ticket in tickets)
    equipos.sort(key=lambda equipo: equipo.id)
    tickets.sort(key=lambda ticket: (ticket.creado_en, ticket.id))
    cortes = sorted(set(cortes))
    fechas = [ticket.creado_en for ticket in tickets]
    _validar_fechas(equipo.alta for equipo in equipos)
    if cobertura_desde >= cobertura_hasta:
        raise ValueError("La cobertura debe tener inicio anterior al fin.")
    if len({equipo.id for equipo in equipos}) != len(equipos) or len({ticket.id for ticket in tickets}) != len(tickets):
        raise ValueError("Los identificadores históricos de equipos y tickets deben ser únicos.")
    for ticket in tickets:
        instantes = [c.registrado_en for c in ticket.cambios]
        _validar_fechas(instantes)
        if len(set(instantes)) != len(instantes) or instantes != sorted(instantes):
            raise ValueError("Los cambios de vínculo deben estar en orden temporal estricto.")
        if not instantes or instantes[0] != ticket.creado_en:
            raise ValueError("El vínculo inicial del ticket debe estar documentado al crearse.")

    entrenamiento, evaluacion, incompletos, purgados = [], [], [], []
    corte_anterior = None
    for corte in cortes:
        fin = corte + VENTANA
        inicio = corte - VENTANA
        if inicio < cobertura_desde or fin > cobertura_hasta:
            incompletos.append(corte)
            continue
        if corte < inicio_evaluacion and fin + VENTANA > inicio_evaluacion:
            purgados.append(corte)
            continue
        if corte_anterior is not None and corte < corte_anterior + VENTANA:
            raise ValueError("Las ventanas de etiqueta de los cortes no pueden solaparse.")
        corte_anterior = corte
        previos = _conteo(tickets, fechas, inicio, corte)
        posteriores = _conteo(tickets, fechas, corte, fin)
        tramo = entrenamiento if corte < inicio_evaluacion else evaluacion
        tramo.extend(
            Observacion(e.id, corte, (corte - e.alta).days, e.tipo_al_alta, previos[e.id], int(posteriores[e.id] > 0))
            for e in equipos
            if e.alta <= corte
        )
    return Conjunto(tuple(entrenamiento), tuple(evaluacion), tuple(incompletos), tuple(purgados))


def resumen_observaciones(filas: tuple[Observacion, ...]) -> dict[str, int]:
    positivos = sum(fila.etiqueta for fila in filas)
    return {
        "observaciones": len(filas),
        "positivos": positivos,
        "negativos": len(filas) - positivos,
        "equipos": len({fila.equipo_id for fila in filas}),
    }


def probabilidades_lineas_base(
    train: tuple[Observacion, ...], prueba: tuple[Observacion, ...],
) -> dict[str, list[float]]:
    """Tasas de entrenamiento con tasa global si falta el equipo o tipo."""

    if not train or not prueba:
        return {}
    por_equipo: dict[str, list[int]] = defaultdict(list)
    por_tipo: dict[str, list[int]] = defaultdict(list)
    for fila in train:
        por_equipo[fila.equipo_id].append(fila.etiqueta)
        if fila.tipo_al_alta is not None:
            por_tipo[fila.tipo_al_alta].append(fila.etiqueta)
    tasa_global = sum(fila.etiqueta for fila in train) / len(train)
    tasas_equipo = {clave: sum(valores) / len(valores) for clave, valores in por_equipo.items()}
    tasas_tipo = {clave: sum(valores) / len(valores) for clave, valores in por_tipo.items()}
    return {
        "tasa_por_equipo": [tasas_equipo.get(f.equipo_id, tasa_global) for f in prueba],
        "tasa_por_tipo": [tasas_tipo.get(f.tipo_al_alta or "", tasa_global) for f in prueba],
        "clase_mayoritaria": [float(tasa_global > 0.5)] * len(prueba),
    }


def evaluar_lineas_base(conjunto: Conjunto) -> dict[str, dict[str, float]]:
    """Compara las reglas sobre el tramo reservado. En empate se predice cero."""
    prueba = conjunto.evaluacion
    predicciones = probabilidades_lineas_base(conjunto.entrenamiento, prueba)
    return {
        nombre: {
            "error_brier": sum((p - f.etiqueta) ** 2 for p, f in zip(valores, prueba, strict=True)) / len(prueba),
            "exactitud": sum(int(p > 0.5) == f.etiqueta for p, f in zip(valores, prueba, strict=True)) / len(prueba),
        }
        for nombre, valores in predicciones.items()
    }
