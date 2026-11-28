from datetime import timedelta

from bson import ObjectId

from app.core.time import local_date, utcnow
from tests.test_tickets_horarios import _mundo


async def test_indicadores_de_gestion_y_filtros_usan_los_mismos_tickets(db, api):
    mundo = await _mundo(api, "gestion")
    ahora = utcnow()
    reportante = ObjectId(mundo["usuario_id"])
    afectado = ObjectId(mundo["companero_id"])
    base = {"asunto": "Incidencia ficticia", "origen": "usuario", "prioridad": "media",
            "estado": "nuevo", "creado_en": ahora, "actualizado_en": ahora,
            "zona_id": ObjectId(mundo["zona"]["id"]), "zona_nombre": "Sede ficticia",
            "oficina_id": ObjectId(mundo["oficina"]["id"]), "oficina_nombre": "Contabilidad",
            "reportante_id": reportante, "reportante_nombre": "Reportante",
            "afectado_id": afectado, "afectado_nombre": "Afectado",
            "activo_tipo": "Impresora", "categoria": "Impresora", "sistema_afectado": "Aplicación ficticia"}
    await db.tickets.insert_many([
        {**base, "codigo": "LAB-TI-1"},
        {**base, "codigo": "LAB-TI-2", "estado": "cerrado", "satisfaccion": 4},
        {**base, "codigo": "LAB-TI-3", "reporte_para": "oficina"},
        {**base, "codigo": "LAB-TI-4", "eliminado": True},
        {**base, "codigo": "LAB-TI-5", "creado_en": ahora - timedelta(days=40)},
    ])
    resumen = await api.get("/api/analitica/resumen", headers=mundo["admin"])
    assert resumen.status_code == 200, resumen.text
    gestion = resumen.json()["gestion"]
    assert gestion["estados"] == {"nuevo": 2, "cerrado": 1}
    assert gestion["valoraciones"] == 1
    assert len(gestion["serie"]) == 30
    assert gestion["serie"][0] == {"fecha": gestion["desde"], "valor": 0}
    assert gestion["serie"][-1] == {"fecha": gestion["hasta"], "valor": 3}
    assert sum(dia["valor"] for dia in gestion["serie"]) == sum(gestion["estados"].values())
    valorados = await api.get("/api/tickets", headers=mundo["admin"], params={
        "estado": "cerrado", "con_valoracion": True,
        "fecha_desde": gestion["desde"], "fecha_hasta": gestion["hasta"],
    })
    assert valorados.status_code == 200, valorados.text
    assert valorados.json()["total"] == gestion["valoraciones"]
    assert [ticket["codigo"] for ticket in valorados.json()["items"]] == ["LAB-TI-2"]
    criterios = {"reportantes": "reportante_id", "afectados": "afectado_id", "programas": "sistema_afectado",
                 "zonas": "zona_id", "oficinas": "oficina_id", "categorias": "categoria", "tipos": "tipo_activo"}
    for grupo, filtro in criterios.items():
        fila = gestion["dimensiones"][grupo][0]
        listado = await api.get("/api/tickets", headers=mundo["admin"], params={
            filtro: fila["valor"], "fecha_desde": gestion["desde"], "fecha_hasta": gestion["hasta"],
        })
        assert listado.status_code == 200, listado.text
        assert listado.json()["total"] == fila["total"] == (2 if grupo == "afectados" else 3)
        if grupo in {"oficinas", "zonas"}:
            assert (fila["abiertos"], fila["cerrados"]) == (2, 1)
    prohibido = await api.get("/api/tickets", headers=mundo["usuario"], params={"afectado_id": str(afectado)})
    assert prohibido.status_code == 200
    assert all(row["reportante_id"] == str(reportante) for row in prohibido.json()["items"])
    assert "gestion" not in (await api.get("/api/analitica/resumen", headers=mundo["usuario"])).json()


async def test_resumen_ejecutivo_coincide_con_cada_consulta_paginada(db, api):
    mundo = await _mundo(api, "ejecutivo")
    ahora = utcnow()
    oficina = mundo["oficina"]["id"]
    zona = mundo["zona"]["id"]
    equipo = ObjectId()
    base = {
        "asunto": "Incidencia ficticia", "origen": "usuario", "estado": "nuevo", "prioridad": "media",
        "reportante_id": ObjectId(mundo["usuario_id"]), "oficina_id": ObjectId(oficina), "zona_id": ObjectId(zona),
        "actualizado_en": ahora, "creado_en": ahora,
    }
    falla = {"falla_fisica_confirmada": True, "activo_diagnostico_id": equipo}
    await db.tickets.insert_many([
        {**base, **falla, "codigo": "EJE-1"},
        {**base, **falla, "codigo": "EJE-2", "estado": "cerrado", "cerrado_en": ahora, "satisfaccion": 4},
        {**base, "codigo": "EJE-3", "estado": "cerrado", "cerrado_en": ahora, "creado_en": ahora - timedelta(days=20)},
        {**base, "codigo": "EJE-4", "oficina_id": ObjectId()},
        {**base, "codigo": "EJE-5", "eliminado": True},
    ])
    params = {"modo": "ejecutivo", "dias": "7", "zona_id": zona, "oficina_id": oficina}
    r = await api.get("/api/analitica/resumen", headers=mundo["admin"], params=params)
    assert r.status_code == 200, r.text
    datos = r.json()
    assert (datos["total"], datos["abiertos"], datos["cerrados"], datos["sin_asignar"], datos["fallas"]) == (2, 1, 1, 1, 1)
    gestion = datos["gestion"]
    assert len(gestion["serie"]) == 7
    assert sum(dia["valor"] for dia in gestion["serie"]) == 2
    assert sum(dia["cerrados"] for dia in gestion["serie"]) == 2
    assert datos["satisfaccion_promedio"] == 4 and gestion["valoraciones"] == 1
    base_filtro = {"zona_id": zona, "oficina_id": oficina, "fecha_desde": gestion["desde"], "fecha_hasta": gestion["hasta"]}
    for extra, total in [
        ({}, 2), ({"solo_abiertos": True}, 1), ({"estado": "cerrado"}, 1),
        ({"con_valoracion": True}, 1), ({"fecha_por": "cierre"}, 2), ({"agrupar_fallas": True}, 1),
    ]:
        respuesta = await api.get("/api/tickets", headers=mundo["admin"], params={**base_filtro, **extra, "por_pagina": 1})
        assert respuesta.status_code == 200, respuesta.text
        assert respuesta.json()["total"] == total
        assert len(respuesta.json()["items"]) == 1
        if extra.get("agrupar_fallas"):
            assert respuesta.json()["items"][0]["equipo_diagnosticado"]["id"] == str(equipo)
    sin_tickets = await api.get("/api/analitica/resumen", headers=mundo["admin"], params={**params, "oficina_id": str(ObjectId())})
    assert sin_tickets.status_code == 200, sin_tickets.text
    assert sin_tickets.json()["total"] == 0
    assert sin_tickets.json()["satisfaccion_promedio"] is None
    assert (await api.get("/api/analitica/resumen", headers=mundo["usuario"], params=params)).status_code == 403
    assert (await api.get("/api/tickets", headers=mundo["usuario"], params={"agrupar_fallas": True})).status_code == 403


async def test_resumen_todo_el_tiempo_usa_historial_real_y_agrupa_por_mes(db, api):
    from datetime import datetime, timezone

    mundo = await _mundo(api, "historial-ejecutivo")
    oficina = ObjectId(mundo["oficina"]["id"])
    registro = datetime(2018, 5, 10, 15, tzinfo=timezone.utc)
    cierre = datetime(2018, 6, 8, 15, tzinfo=timezone.utc)
    base = {"asunto": "Incidencia histórica ficticia", "origen": "usuario", "prioridad": "media",
            "estado": "cerrado", "oficina_id": oficina, "creado_en": registro, "cerrado_en": cierre}
    await db.tickets.insert_many([
        {**base, "codigo": "HIST-1"},
        {**base, "codigo": "HIST-2", "oficina_id": ObjectId(), "creado_en": registro - timedelta(days=365)},
        {**base, "codigo": "HIST-3", "eliminado": True, "creado_en": registro - timedelta(days=30)},
    ])
    params = {"modo": "ejecutivo", "dias": "0", "oficina_id": str(oficina)}
    respuesta = await api.get("/api/analitica/resumen", headers=mundo["admin"], params=params)
    assert respuesta.status_code == 200, respuesta.text
    datos = respuesta.json()
    assert datos["total"] == datos["cerrados"] == 1
    assert datos["gestion"]["desde"] == "2018-05-10"
    serie = datos["gestion"]["serie"]
    assert serie[0] == {"fecha": "2018-05-01", "hasta": "2018-05-31", "valor": 1, "cerrados": 0}
    assert serie[1] == {"fecha": "2018-06-01", "hasta": "2018-06-30", "valor": 0, "cerrados": 1}
    assert sum(punto["cerrados"] for punto in serie) == 1
    assert (await api.get("/api/analitica/resumen", headers=mundo["usuario"], params=params)).status_code == 403


async def test_totales_filtrados_y_responsables_del_cierre(db, api):
    mundo = await _mundo(api, "filtro-cierres")
    ahora = utcnow()
    cerrado_por = ObjectId()
    base = {"asunto": "Incidencia de prueba", "origen": "tecnico", "prioridad": "media",
            "creado_en": ahora, "actualizado_en": ahora, "reportante_id": ObjectId(mundo["usuario_id"]),
            "tecnico_id": ObjectId(mundo["tecnico_id"]), "cerrado_por_id": cerrado_por, "cerrado_por": "Cuenta histórica"}
    await db.tickets.insert_many([
        {**base, "codigo": "CIERRE-1", "estado": "cerrado"},
        {**base, "codigo": "CIERRE-2", "estado": "resuelto"},
        {**base, "codigo": "CIERRE-3", "estado": "en_progreso"},
        {**base, "codigo": "CIERRE-4", "estado": "cerrado", "eliminado": True},
        {**base, "codigo": "CIERRE-5", "estado": "nuevo", "origen": "usuario"},
    ], bypass_document_validation=True)  # El estado resuelto representa un documento legado.
    params = {"incluir_resumen": "true", "por_pagina": 1, "pagina": 2, "origen": "tecnico"}
    r = await api.get("/api/tickets", headers=mundo["admin"], params=params)
    assert r.status_code == 200, r.text
    assert r.json()["resumen"] == {"tickets_total": 3, "tickets_abiertos": 1, "tickets_cerrados": 2}
    assert len(r.json()["items"]) == 1
    r = await api.get("/api/tickets", headers=mundo["admin"], params={**params, "cerrado_por_id": str(cerrado_por)})
    assert r.status_code == 200, r.text
    assert r.json()["resumen"] == {"tickets_total": 2, "tickets_abiertos": 0, "tickets_cerrados": 2}
    r = await api.get("/api/tickets/responsables-cierre", headers=mundo["admin"])
    assert r.status_code == 200, r.text
    assert r.json()["items"] == [{"id": str(cerrado_por), "nombre": "Cuenta histórica"}]
    assert (await api.get("/api/tickets/responsables-cierre", headers=mundo["usuario"])).status_code == 403


async def test_resumen_y_bandeja_reconstruyen_el_mismo_conjunto_historico(db, api):
    mundo = await _mundo(api, "gestion-legado")
    ahora = utcnow()
    conjunto, otro, activo = (ObjectId() for _ in range(3))
    movimiento = {"entidad": "activo", "accion": "activo.editar", "resultado": "ok", "entidad_id": activo}
    await db.auditoria.insert_many([
        {**movimiento, "fecha": ahora - timedelta(days=4), "antes": {"conjunto_id": None}, "despues": {"conjunto_id": conjunto}},
        {**movimiento, "fecha": ahora - timedelta(days=1), "antes": {"conjunto_id": conjunto}, "despues": {"conjunto_id": otro}},
    ])
    registro = {"asunto": "Conjunto para una prueba", "origen": "usuario", "estado": "nuevo",
                "activo_id": activo, "creado_en": ahora - timedelta(days=2), "actualizado_en": ahora}
    await db.tickets.insert_many([
        {**registro, "codigo": "LAB-CONJ-1"},
        {**registro, "codigo": "LAB-CONJ-2", "conjunto_id": conjunto, "conjunto_nombre": "Computadora ficticia"},
        {**registro, "codigo": "LAB-CONJ-3", "conjunto_id": None},
    ])
    resumen = await api.get("/api/analitica/resumen", headers=mundo["admin"])
    assert resumen.status_code == 200, resumen.text
    gestion = resumen.json()["gestion"]
    fila = gestion["dimensiones"]["conjuntos"][0]
    r = await api.get("/api/tickets", headers=mundo["admin"], params={
        "conjunto_id": str(conjunto), "fecha_desde": gestion["desde"], "fecha_hasta": gestion["hasta"],
    })
    assert r.status_code == 200, r.text
    assert r.json()["total"] == fila["total"] == 2
    assert fila["valor"] == str(conjunto)


async def test_auditoria_anual_es_de_lectura_y_solo_para_el_principal(db, api):
    mundo = await _mundo(api, "anual")
    actual = utcnow()
    anio = local_date().year
    await db.auditoria.insert_one({"fecha": actual, "accion": "ticket.asignar", "entidad": "ticket", "resumen": "Asignación ficticia"})
    ruta = "/api/auditoria/revision-anual"
    for rol in ["usuario", "tecnico"]:
        assert (await api.get(ruta, params={"anio": anio}, headers=mundo[rol])).status_code == 403
    total_antes = await db.auditoria.count_documents({})
    r = await api.get(ruta, params={"anio": anio}, headers=mundo["admin"])
    assert r.status_code == 200, r.text
    datos = r.json()
    assert datos["total"] == total_antes
    assert datos["movimientos_visibles"] <= datos["total"]
    r = await api.get("/api/auditoria", params={
        "desde": datos["desde"], "hasta": datos["hasta"], "incluir_cotidianos": True,
    }, headers=mundo["admin"])
    assert r.status_code == 200, r.text
    assert r.json()["total"] == total_antes
    assert await db.auditoria.count_documents({}) == total_antes


async def test_reabrir_ticket_historico_quita_asignacion_inactiva_sin_perder_responsable_del_cierre(db, api):
    mundo = await _mundo(api, "reapertura-historica")
    personal = ObjectId(mundo["tecnico_id"])
    ruta = f"/api/usuarios/{personal}/desactivar"
    for indice, sesion in enumerate([mundo["admin"], mundo["usuario"]]):
        momento = utcnow()
        fila = await db.tickets.insert_one({
            "codigo": f"LAB-CIERRE-{indice}", "asunto": "Incidencia histórica", "estado": "cerrado",
            "origen": "usuario", "prioridad": "media", "creado_en": momento - timedelta(days=2),
            "cerrado_en": momento - timedelta(days=1), "actualizado_en": momento, "tecnico_id": personal,
            "tecnico_al_cierre_id": personal, "tecnico_nombre": "Técnico anterior",
            "reportante_id": ObjectId(mundo["usuario_id"]), "afectado_id": ObjectId(mundo["usuario_id"]),
        })
        if indice == 0:
            baja = await api.post(ruta, headers=mundo["admin"])
            assert baja.status_code == 200, baja.text
        actual = await api.post(f"/api/tickets/{fila.inserted_id}/estado", headers=sesion, json={"estado": "en_progreso"})
        assert actual.status_code == 200, actual.text
        ticket = await db.tickets.find_one({"_id": fila.inserted_id})
        assert (ticket["estado"], ticket["tecnico_id"], ticket["tecnico_al_cierre_id"]) == ("en_progreso", None, personal)
