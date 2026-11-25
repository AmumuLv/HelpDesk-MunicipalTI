from dataclasses import asdict, replace
from datetime import date, datetime, timedelta, timezone
import json

from bson import ObjectId
import pytest
from sklearn.linear_model import LogisticRegression

from app.core.time import local_date, utcnow
from app.services import datos_predictivos as datos, modelo_predictivo as modelo
from app.services import pronostico_volumen, versiones_predictivas as versiones
from app.scripts import modelo_predictivo as comando
from tests.test_tickets_horarios import _mundo

INICIO = datetime(2022, 1, 1, tzinfo=timezone.utc)


def dia(n):
    return INICIO + timedelta(days=n)


def fuente_ficticia(equipos=60):
    registros = [datos.EquipoHistorico(str(i), dia(0), "Laptop") for i in range(equipos)]
    tickets = []
    for indice, corte in enumerate((90, 270, 450, 630)):
        for i in range(indice % 2, equipos, 2):
            for instante in (*range(corte - 5, corte), corte):
                fecha = dia(instante)
                tickets.append(datos.TicketHistorico(
                    str(len(tickets)), fecha, (datos.CambioVinculo(fecha, str(i)),),
                ))
    return registros, tickets


def historia_ficticia(equipos=60):
    registros, tickets = fuente_ficticia(equipos)
    return datos.construir_conjunto(
        registros, tickets, [dia(n) for n in (90, 270, 450, 630)],
        cobertura_desde=dia(0), cobertura_hasta=dia(720), inicio_evaluacion=dia(450),
    )


def test_validacion_temporal_y_semilla_con_datos_ficticios():
    conjunto = historia_ficticia()
    uno = modelo.entrenar_y_evaluar(conjunto, semilla=73)
    otro = modelo.entrenar_y_evaluar(conjunto, semilla=73)
    assert uno["estado"] == otro["estado"] == "validado"
    assert uno["parametros"] == otro["parametros"]
    calidad = uno["calidad_modelo"]
    assert calidad["ic95_mejora_brier"] == otro["calidad_modelo"]["ic95_mejora_brier"]
    assert calidad["ic95_mejora_brier"][0] > 0
    assert calidad["metricas"]["matriz_confusion"] == [[60, 0], [0, 60]]
    assert calidad["metricas"]["curva_calibracion"] is None
    assert set(calidad["seleccion_peso_brier"]) == {"balanced", "sin_peso"}
    assert calidad["horizonte_dias"] == 90
    assert calidad["periodo_entrenamiento"][1] == dia(360).isoformat()
    assert calidad["periodo_evaluacion"][0] == dia(450).isoformat()
    print(json.dumps({"origen": "ficticio", "estado": uno["estado"], "calidad": calidad}, ensure_ascii=False))


def test_clase_unica_muestras_insuficientes_y_datos_faltantes():
    conjunto = historia_ficticia()
    solo_negativos = replace(conjunto, entrenamiento=tuple(replace(f, etiqueta=0) for f in conjunto.entrenamiento))
    pocos = replace(conjunto, evaluacion=conjunto.evaluacion[:30])
    faltantes = replace(conjunto, entrenamiento=(replace(conjunto.entrenamiento[0], tickets_previos_90d=None), *conjunto.entrenamiento[1:]))
    for datos_incompletos in (solo_negativos, pocos, faltantes):
        resultado = modelo.entrenar_y_evaluar(datos_incompletos)
        assert resultado["estado"] == "datos_insuficientes" and resultado["parametros"] is None


def test_no_publica_con_intervalo_incierto_o_fallo_de_ajuste(monkeypatch):
    conjunto = historia_ficticia()
    monkeypatch.setattr(modelo, "_intervalo_mejora", lambda *a: [-.01, .01])
    assert modelo.entrenar_y_evaluar(conjunto)["estado"] == "datos_insuficientes"

    def fallar(*args):
        raise ValueError("Prueba de ajuste fallido")

    monkeypatch.setattr(modelo, "_ajustar", fallar)
    resultado = modelo.entrenar_y_evaluar(conjunto)
    assert resultado["estado"] == "no_validado" and resultado["parametros"] is None


def test_rechaza_fechas_solapadas():
    conjunto = historia_ficticia()
    mal = replace(conjunto, evaluacion=tuple(replace(f, corte=f.corte - timedelta(days=1)) for f in conjunto.evaluacion))
    with pytest.raises(ValueError, match="90 días"):
        modelo.entrenar_y_evaluar(mal)


async def test_publicacion_en_mongo_artefacto_json_candidato_peor_y_reversion(db):
    conjunto = historia_ficticia()
    reducido = replace(conjunto, entrenamiento=tuple(f for f in conjunto.entrenamiento if int(f.equipo_id) % 7))
    candidatos = sorted(
        (modelo.entrenar_y_evaluar(c) for c in (conjunto, reducido)),
        key=lambda r: r["calidad_modelo"]["metricas"]["brier"], reverse=True,
    )
    assert candidatos[0]["calidad_modelo"]["metricas"]["brier"] > candidatos[1]["calidad_modelo"]["metricas"]["brier"]
    assert (await versiones.estado_publicacion(db=db))["estado"] == "datos_insuficientes"
    primera, segunda = [await versiones.registrar_candidato(c, fuente="ficticia", db=db) for c in candidatos]
    assert await versiones.obtener_activo(db=db) is None
    assert (await versiones.estado_publicacion(db=db))["estado"] == "no_validado"
    assert (await versiones.publicar(primera, conjunto, db=db))["publicado"]
    alterada = replace(conjunto, evaluacion=conjunto.evaluacion[1:])
    with pytest.raises(ValueError, match="mismo tramo"):
        await versiones.publicar(segunda, alterada, db=db)
    assert (await versiones.publicar(segunda, conjunto, db=db))["publicado"]
    assert not (await versiones.publicar(primera, conjunto, db=db))["publicado"]
    assert (await versiones.estado_publicacion(db=db))["version"] == segunda
    assert await versiones.revertir(primera, db=db)
    assert (await versiones.obtener_activo(db=db))["version"] == primera
    artefacto = await db[versiones.COLECCION].find_one({"_id": segunda})
    assert json.loads(artefacto["artefacto_json"])["parametros"]["variables"] == list(modelo.VARIABLES)


def test_ficticia_fuera_de_pruebas_es_rechazada(monkeypatch):
    monkeypatch.setattr(versiones.settings, "app_env", "production")
    with pytest.raises(ValueError):
        versiones.permitir_fuente("ficticia")


def test_pronostico_retrospectivo_por_mae_y_fechas_exactas():
    inicio = date(2024, 1, 1)
    serie = [(inicio + timedelta(days=i), 3 + 2 * i) for i in range(120)]
    salida = pronostico_volumen.evaluar_proyeccion(serie, horizonte_dias=14)
    assert salida["estado"] == "validado" and salida["metodo"] == "tendencia_lineal"
    assert salida["mae"]["tendencia_lineal"] == 0 and len(salida["tramos"]) == 4
    assert salida["desde_proyeccion"] == (inicio + timedelta(days=120)).isoformat()
    assert salida["hasta_proyeccion"] == (inicio + timedelta(days=133)).isoformat()
    assert len(salida["proyectado"]) == 14 and salida["banda"] == []
    assert "estacional_365d" not in salida["mae"]
    anual = [(inicio + timedelta(days=i), i % 365) for i in range(430)]
    assert pronostico_volumen.evaluar_proyeccion(anual, horizonte_dias=14)["mae"]["estacional_365d"] == 0
    assert pronostico_volumen.evaluar_proyeccion(serie[:115], horizonte_dias=14)["estado"] == "datos_insuficientes"
    assert pronostico_volumen.evaluar_proyeccion(serie[:70] + serie[71:], horizonte_dias=14)["estado"] == "datos_insuficientes"


def test_lee_historial_json_fechado(tmp_path):
    equipos, tickets = fuente_ficticia(4)
    archivo = tmp_path / "ficticio.json"
    archivo.write_text(json.dumps({
        "equipos": [asdict(e) for e in equipos], "tickets": [asdict(t) for t in tickets],
        "cortes": [dia(n) for n in (90, 270, 450, 630)],
        "cobertura_desde": dia(0), "cobertura_hasta": dia(720), "inicio_evaluacion": dia(450),
    }, default=datetime.isoformat), encoding="utf-8")
    assert comando.leer_conjunto(archivo) == historia_ficticia(4)


def test_calibracion_se_calcula_con_muestras_suficientes():
    salida = modelo.entrenar_y_evaluar(historia_ficticia(120))
    assert salida["estado"] == "validado"
    curva = salida["calidad_modelo"]["metricas"]["curva_calibracion"]
    assert curva and all(0 <= punto["observada"] <= 1 for punto in curva)


async def test_permisos_vigentes_de_consulta_y_refresco(db, api):
    consulta = "/api/analitica/equipos-prediccion"
    refresco = "/api/analitica/modelo/refrescar"
    assert (await api.get(consulta)).status_code == 401
    mundo = await _mundo(api, "modelo-validado")
    assert (await api.get(consulta, headers=mundo["usuario"])).status_code == 403
    assert (await api.get(consulta, headers=mundo["admin"])).status_code == 200
    assert (await api.post(refresco, headers=mundo["tecnico"])).status_code == 403
    assert (await api.post(refresco, headers=mundo["admin"])).status_code == 200


async def test_contrato_predictivo_solo_expone_version_publicada(db, api, monkeypatch):
    mundo = await _mundo(api, "pronostico-contrato")
    cab = mundo["admin"]
    alta = await api.post("/api/activos", headers=cab, json={
        "nombre_equipo": "Equipo de pronóstico ficticio", "tipo": "Laptop", "oficina_id": mundo["oficina"]["id"],
    })
    assert alta.status_code == 201, alta.text
    id_equipo = alta.json()["id"]
    ruta = f"/api/activos/{id_equipo}"
    instante = utcnow()
    for i, dias in enumerate((15, 120, -1)):
        await db.tickets.insert_one({
            "codigo": f"PRED-{i}", "asunto": "Prueba ficticia", "origen": "tecnico", "estado": "nuevo",
            "creado_en": instante - timedelta(days=dias), "activo_id": ObjectId(id_equipo),
        })

    async def leer(estado):
        respuesta = await api.get(ruta, headers=cab)
        assert respuesta.status_code == 200, respuesta.text
        prediccion = respuesta.json()["prediccion"]
        assert prediccion["estado"] == estado and prediccion["confianza"] is None
        return prediccion

    sin_historia = await leer("datos_insuficientes")
    assert sin_historia["probabilidad"] is sin_historia["probabilidad_estimada"] is None
    assert sin_historia["tickets_historia"] == 2
    conjunto = historia_ficticia()
    resultado = modelo.entrenar_y_evaluar(conjunto)
    version = await versiones.registrar_candidato(resultado, fuente="ficticia", db=db)
    pendiente = await leer("no_validado")
    assert pendiente["probabilidad"] is None

    def no_ajustar(*args, **kwargs):
        raise AssertionError("Una petición HTTP no puede entrenar la regresión.")

    monkeypatch.setattr(LogisticRegression, "fit", no_ajustar)
    assert (await versiones.publicar(version, conjunto, db=db))["publicado"]
    prediccion = await leer("validado")
    p = prediccion["probabilidad_estimada"]
    assert 0 <= p <= 1 and prediccion["probabilidad"] == p
    assert prediccion["version"] == version and prediccion["calidad_modelo"]["metricas"]["brier"] < 0.25
    assert prediccion["horizonte_dias"] == 90
    esperado = round(versiones.probabilidad(resultado["parametros"], (0, 1)), 3)
    assert p == esperado
    respuesta = await api.get("/api/analitica/equipos-prediccion", headers=cab)
    assert respuesta.json()["estado"] == "validado"
    for familia in respuesta.json()["familias"]:
        assert familia["probabilidad"] is familia["probabilidad_estimada"] is familia["confianza"] is None
    refresco = await api.post("/api/analitica/modelo/refrescar", headers=cab)
    assert refresco.json()["mensaje"] == "Estadísticas históricas recalculadas."
    assert (await leer("validado"))["version"] == version

    await db.activos.update_one({"_id": ObjectId(id_equipo)}, {"$unset": {"creado_en": ""}})
    sin_alta = await leer("datos_insuficientes")
    assert sin_alta["probabilidad_estimada"] is None
    monkeypatch.setattr(versiones.settings, "app_env", "production")
    assert (await leer("no_validado"))["probabilidad_estimada"] is None


async def test_tendencia_http_proyecta_con_historia_completa_sin_contar_hoy(db, api):
    from app.services.analitica_service import _a_utc

    mundo = await _mundo(api, "volumen-contrato")
    hoy = local_date()
    await db.tickets.insert_many([
        {"codigo": f"VOL-{i}", "asunto": "Prueba ficticia", "origen": "tecnico", "estado": "nuevo",
         "creado_en": _a_utc(hoy - timedelta(days=i))}
        for i in range(486)
    ])
    panel = await api.get("/api/analitica/panel?periodo=30d", headers=mundo["admin"])
    assert panel.status_code == 200, panel.text
    tendencia = panel.json()["tendencia"]
    assert tendencia["serie"][-1]["fecha"] == hoy.isoformat()
    salida = tendencia["proyeccion"]
    assert salida["estado"] == "validado" and len(salida["tramos"]) == 4
    assert salida["hasta_observado"] == (hoy - timedelta(days=1)).isoformat()
    assert salida["desde_proyeccion"] == hoy.isoformat()
    assert salida["hasta_proyeccion"] == (hoy + timedelta(days=29)).isoformat()
    assert salida["horizonte_dias"] == 30
    assert salida["mae"]["estacional_365d"] == 0 and salida["banda"] == []
    assert all(punto["minimo"] is None and punto["maximo"] is None for punto in salida["proyectado"])
