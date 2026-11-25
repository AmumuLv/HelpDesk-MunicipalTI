from datetime import date, timedelta

import pytest


@pytest.mark.asyncio
async def test_historia_breve_no_publica_proyeccion_sin_validacion_temporal():
    from app.services.ml_service import proyectar_volumen

    inicio = date(2026, 1, 1)
    serie = [(inicio + timedelta(days=i), 1) for i in range(20)]
    resultado = await proyectar_volumen(serie, horizonte_dias=7)
    assert not resultado["proyectado"]
    assert resultado["estado"] == "datos_insuficientes"


@pytest.mark.asyncio
async def test_riesgo_sin_modelo_publicado_no_muestra_probabilidad(db):
    from app.services.ml_service import predecir_falla

    activo = {"_id": "equipo-ficticio", "nombre_equipo": "Equipo de laboratorio"}
    resultado = await predecir_falla(activo)
    assert resultado["probabilidad"] is None
    assert resultado["confianza"] is None
    assert resultado["estado"] == "datos_insuficientes"


@pytest.mark.asyncio
async def test_mae_por_horizonte_con_ceros_y_un_pico_fuera_del_ajuste():
    from app.services.ml_service import proyectar_volumen

    inicio = date(2026, 1, 1)
    valores = [2] * 88
    for dia in (63, 70, 77, 84):
        valores[dia] = 0
    valores[64] = 42
    serie = [(inicio + timedelta(days=i), valor) for i, valor in enumerate(valores)]

    salida = await proyectar_volumen(serie, horizonte_dias=7)

    assert [fila["dia"] for fila in salida["mae_por_horizonte"]] == list(range(1, 8))
    por_dia = [fila["mae"]["mediana_movil_28d"] for fila in salida["mae_por_horizonte"]]
    assert por_dia == [0, 0, 0, 2, 10, 0, 0]
    assert salida["mae"]["mediana_movil_28d"] == pytest.approx(sum(por_dia) / 7)
    assert salida["observado"][64]["valor"] == 42
    assert salida["banda"] == []
    assert all(p["minimo"] is None and p["maximo"] is None for p in salida["proyectado"])


@pytest.mark.asyncio
@pytest.mark.parametrize("estado,probabilidad,visible", [
    ("datos_insuficientes", None, False),
    ("no_validado", 0.42, False),
    ("validado", 0.42, True),
])
async def test_ficha_pdf_solo_muestra_probabilidad_validada(monkeypatch, estado, probabilidad, visible):
    from app.services import pdf_service

    async def institucion():
        return "Laboratorio de pruebas"

    async def render(_titulo, cuerpo, **_opciones):
        return cuerpo

    monkeypatch.setattr(pdf_service.config_service, "nombre_institucion", institucion)
    monkeypatch.setattr(pdf_service, "_pagina_en_proceso", render)
    cuerpo = await pdf_service.ficha_equipo(
        {"nombre_equipo": "Equipo ficticio", "prediccion": {
            "estado": estado, "probabilidad": probabilidad, "probabilidad_estimada": probabilidad,
            "horizonte_dias": 90, "motivo": "Cobertura insuficiente.",
        }},
        generado_por="Pruebas",
    )

    assert ("Predicción validada" in cuerpo) is visible
    assert ("42.0%" in cuerpo) is visible
    assert ("Sin estimación" in cuerpo) is (not visible)
    if not visible:
        assert "0%" not in cuerpo.split("Probabilidad de ticket", 1)[1]
