from datetime import date, datetime, timedelta, timezone

from bson import ObjectId

from app.core.time import utcnow
from app.services import clasificacion_local, prevencion_local
from app.services.categorias_ticket_service import categorias_activas
from tests.test_tickets_horarios import _mundo


def test_clasificador_evaluacion_temporal_y_artefacto_verificable():
    inicio = datetime(2024, 1, 1, tzinfo=timezone.utc)
    clases = ["Registro Alfa", "Registro Beta"]
    filas = [
        {
            "creado_en": inicio + timedelta(days=i),
            "categoria_confirmada_en": inicio + timedelta(days=i + (75 if i == 2 else 0)),
            "categoria_confirmada_ti": clases[i % 2], "categoria": clases[i % 2],
            "descripcion": f"{'Turbina oscilación' if i % 2 else 'Compuerta hidráulica'} observación {i:04d}",
        }
        for i in range(80)
    ]
    assert clasificacion_local.entrenar(filas[:4], clases)["estado"] == "datos_insuficientes"
    resultado = clasificacion_local.entrenar(filas, clases)
    assert resultado["estado"] == "validado", resultado
    assert resultado["metricas"]["entrenamiento"] == 59
    assert resultado["metricas"]["evaluacion"] == 20
    assert resultado["metricas"]["f1_macro"] > max(resultado["metricas"]["f1_referencia"].values())
    assert clasificacion_local.inferir(resultado["artefacto"], "Turbina con oscilación perceptible") == clases[1]
    assert clasificacion_local.inferir({**resultado["artefacto"], "idf": []}, "reporte ficticio") is None
    assert clasificacion_local.entrenar(filas[::-1], clases)["metricas"] == resultado["metricas"]


async def test_evaluacion_publica_artefacto_local_y_conserva_la_version_ante_un_lote_insuficiente(db):
    inicio = utcnow() - timedelta(days=100)
    clases = (await categorias_activas())[:2]
    await db.tickets.insert_many([
        {"codigo": f"LAB-CLASIFICADOR-{i}", "asunto": "Caso ficticio de evaluación", "origen": "usuario", "estado": "nuevo",
         "creado_en": inicio + timedelta(days=i), "categoria_confirmada_en": inicio + timedelta(days=i),
         "categoria_confirmada_ti": clases[i % 2], "categoria": clases[i % 2],
         "descripcion": f"{'Turbina oscilación' if i % 2 else 'Compuerta hidráulica'} observación {i:04d}"}
        for i in range(80)
    ])
    evaluacion = await clasificacion_local.evaluar(fuente="ficticia")
    assert evaluacion["estado"] == "validado" and evaluacion["publicado"] is False
    assert (await clasificacion_local.estado())["estado"] == "no_validado"
    publicada = await clasificacion_local.evaluar(fuente="ficticia", publicar=True)
    estado = await clasificacion_local.estado()
    assert publicada["publicado"] is True and estado["publicada"] == publicada["version"]
    assert len(estado["evaluaciones"]) == 2
    categoria = await clasificacion_local.sugerir({"descripcion": "Turbina con oscilación"}, clases)
    assert categoria == (clases[1], publicada["version"])

    await db.tickets.update_many({"codigo": {"$regex": "^LAB-CLASIFICADOR-"}}, {"$unset": {"categoria_confirmada_en": ""}})
    insuficiente = await clasificacion_local.evaluar(fuente="ficticia", publicar=True)
    assert insuficiente["estado"] == "datos_insuficientes" and insuficiente["publicado"] is False
    assert (await clasificacion_local.estado())["publicada"] == publicada["version"]


def test_dbscan_y_anomalias_distinguen_dias_y_ubicaciones():
    momento = utcnow()
    zona, contabilidad, padron = (ObjectId() for _ in range(3))
    filas = [
        {"_id": ObjectId(), "creado_en": momento + timedelta(minutes=10 * i),
         "zona_id": zona, "zona_nombre": "Zona ficticia", "oficina_id": contabilidad if i < 2 else padron,
         "oficina_nombre": "Contabilidad" if i < 2 else "Padrón", "categoria": "Internet",
         "codigo": f"LAB-{i}", "asunto": "Sin conexión de red", "descripcion": "Conexión interrumpida en toda la oficina"}
        for i in range(3)
    ]
    assert prevencion_local.agrupar_colectivas(filas[:2]) == []
    assert prevencion_local.agrupar_colectivas([{**fila, "oficina_id": contabilidad} for fila in filas]) == []
    assert prevencion_local.agrupar_colectivas(filas)[0]["total"] == 3
    assert prevencion_local.agrupar_colectivas([*filas[:2], {**filas[-1], "creado_en": momento + timedelta(days=1)}]) == []
    fin = date(2026, 11, 25)
    serie = {"id": contabilidad, "nombre": "Contabilidad",
             "cantidades": {fin - timedelta(days=i): 1 + (i % 3) for i in range(1, 57) if i % 7 != 0}}
    assert prevencion_local.detectar_aumentos([serie], fin, 1)["items"] == []
    serie["cantidades"][fin] = 17
    atipicos = prevencion_local.detectar_aumentos([serie], fin, 1)
    assert atipicos["suficientes"] == 1
    assert [a["total"] for a in atipicos["items"]] == [17]
    assert atipicos["items"][0]["referencia_hasta"] == fin - timedelta(days=1)


async def test_panel_prevencion_solo_para_ti_con_permiso_y_votos_por_persona(db, api):
    mundo = await _mundo(api, "senales")
    base = {"estado": "nuevo", "prioridad": "media", "origen": "usuario", "creado_en": utcnow(),
            "categoria": "Internet", "zona_id": ObjectId(mundo["zona"]["id"]), "zona_nombre": "Sede ficticia",
            "descripcion": "La conexión de red interrumpe el acceso de la oficina", "asunto": "Sin conexión de red"}
    await db.tickets.insert_many([
        {**base, "codigo": f"LAB-SENAL-{i}", "oficina_id": ObjectId(mundo["oficina"]["id"]) if i < 2 else ObjectId(),
         "oficina_nombre": "Oficina principal" if i < 2 else "Oficina secundaria"} for i in range(3)
    ])
    ruta = "/api/analitica/prevencion"
    assert (await api.get(ruta)).status_code == 401
    assert (await api.get(ruta, headers=mundo["usuario"])).status_code == 403
    assert (await api.get(ruta, headers=mundo["tecnico"])).status_code == 403
    respuesta = await api.get(ruta, headers=mundo["admin"])
    assert respuesta.status_code == 200, respuesta.text
    assert respuesta.json()["clasificador"]["estado"] == "datos_insuficientes"
    senal = respuesta.json()["colectivas"]["items"][0]
    assert senal["total"] == 3
    voto = {"id": senal["id"], "tipo": senal["tipo"], "firma": senal["firma_revision"], "util": True}
    assert (await api.post(ruta + "/revision", json=voto, headers=mundo["usuario"])).status_code == 403
    for util in [True, False]:
        r = await api.post(ruta + "/revision", json={**voto, "util": util}, headers=mundo["admin"])
        assert r.status_code == 200, r.text
    assert await db.ia_revision_senales.count_documents({}) == 1
    assert await db.tickets.count_documents({"codigo": {"$in": [f"LAB-SENAL-{i}" for i in range(3)]}}) == 3
    actual = (await api.get(ruta, headers=mundo["admin"])).json()["colectivas"]["items"][0]
    assert (actual["revisiones"], actual["utiles"], actual["mi_revision"]) == (1, 0, False)


async def test_confirmacion_de_catalogo_queda_en_mongo_y_se_invalida_si_cambia_reporte(db, api):
    mundo = await _mundo(api, "categorias")
    datos = await api.post("/api/tickets", headers=mundo["usuario"], json={
        "tipo_problema": "Otro", "descripcion": "Incidencia reportada para su revisión técnica.",
    })
    assert datos.status_code == 201, datos.text
    ticket = ObjectId(datos.json()["ticket"]["id"])
    categoria = (await categorias_activas())[0]
    url = f"/api/tickets/{ticket}"
    confirmar = await api.patch(url, headers=mundo["admin"], json={"categoria": categoria, "confirmar_categoria": True})
    assert confirmar.status_code == 200, confirmar.text
    guardado = await db.tickets.find_one({"_id": ticket})
    assert guardado["categoria_confirmada_ti"] == categoria
    assert guardado["categoria_confirmada_en"] is not None
    cambiar = await api.patch(url, headers=mundo["admin"], json={"descripcion": "Descripción rectificada por soporte técnico."})
    assert cambiar.status_code == 200, cambiar.text
    assert not (await db.tickets.find_one({"_id": ticket})).get("categoria_confirmada_ti")
