"""El explorador combina referencias reales y cuenta antes de paginar."""
from datetime import timedelta

from bson import ObjectId

from app.core.time import local_date, utcnow
from tests.conftest import equipo_para_persona
from tests.test_tickets_horarios import _mundo


async def test_explorador_filtros_repetidos_fechas_y_facetas(db, api):
    mundo = await _mundo(api, "explorador")
    ahora = utcnow()
    hoy = local_date()
    oficina = ObjectId(mundo["oficina"]["id"])
    otra = ObjectId()
    zona = ObjectId(mundo["zona"]["id"])
    tecnico = ObjectId(mundo["tecnico_id"])
    usuario = ObjectId(mundo["usuario_id"])
    companero = ObjectId(mundo["companero_id"])
    activo = ObjectId(await equipo_para_persona(api, mundo["admin"], mundo["usuario_id"], tipo="Laptop"))
    await db.activos.update_one({"_id": activo}, {"$set": {"codigo_patrimonial": "LAB-PAT-010"}})
    conjunto = ObjectId()
    base = {
        "asunto": "Aplicación de prueba", "descripcion": "Falla ficticia", "origen": "tecnico",
        "prioridad": "media", "estado": "nuevo", "oficina_id": oficina, "zona_id": zona,
        "oficina_nombre": "COMUNA", "zona_nombre": "Zona ficticia",
        "creado_en": ahora - timedelta(days=15), "actualizado_en": ahora,
        "reportante_id": usuario, "afectado_id": companero, "tecnico_id": tecnico,
        "conjunto_id": conjunto, "conjunto_nombre": "Computadora N°01",
        "activo_id": activo, "activo_nombre": "Laptop ficticia", "activo_tipo": "Laptop",
        "sistema_afectado": "SIGA", "categoria": "Software", "reporte_para": "companero",
    }
    resultado = await db.tickets.insert_many([
        {**base, "codigo": "EXPL-01", "estado": "cerrado", "cerrado_en": ahora, "cerrado_por_id": tecnico,
         "diagnostico_causa": "Falla confirmada de prueba", "falla_fisica_confirmada": True,
         "activo_diagnostico_id": activo, "satisfaccion": 5},
        {**base, "codigo": "EXPL-02", "oficina_id": otra, "oficina_nombre": "Otra oficina",
         "estado": "cerrado", "cerrado_en": ahora, "reporte_para": "oficina"},
        {**base, "codigo": "EXPL-03", "estado": "en_progreso", "creado_en": ahora, "vinculo_origen": "oficina"},
        {**base, "codigo": "EXPL-04", "eliminado": True},
    ])
    ticket, otro_ticket = resultado.inserted_ids[:2]
    actor = {"id": tecnico, "nombre": "Técnico ficticio", "rol": "tecnico"}
    await db.ticket_eventos.insert_many([
        {"ticket_id": ticket, "tipo": "estado", "actor": actor, "fecha": ahora,
         "detalle": {"estado_nuevo": "cerrado", "nota": "Solución ficticia"}},
        {"ticket_id": ticket, "tipo": "nota", "actor": actor, "fecha": ahora},
        {"ticket_id": otro_ticket, "tipo": "estado", "actor": actor, "fecha": ahora, "detalle": {"estado_nuevo": "cerrado"}},
    ])

    async def consultar(params, total, cabeceras=None):
        r = await api.get("/api/tickets", headers=cabeceras or mundo["admin"], params=params)
        assert r.status_code == 200, r.text
        assert r.json()["total"] == total
        return r.json()

    fecha_creacion = (hoy - timedelta(days=15)).isoformat()
    fecha_cierre = hoy.isoformat()
    criterios = [("oficina_id", str(oficina)), ("oficina_id", str(otra)), ("zona_id", str(zona)),
                ("conjunto_id", str(conjunto)), ("creado_hasta", fecha_creacion),
                ("cierre_desde", fecha_cierre), ("por_pagina", "1"), ("incluir_resumen", "1")]
    primera = await consultar(criterios, 2)
    assert primera["resumen"] == {"tickets_total": 2, "tickets_abiertos": 0, "tickets_cerrados": 2}
    segunda = await consultar([*criterios, ("pagina", "2")], 2)
    assert {primera["items"][0]["codigo"], segunda["items"][0]["codigo"]} == {"EXPL-01", "EXPL-02"}
    datos = await consultar([*criterios, ("explorar", "1"), ("solo_conteo", "1")], 2)
    assert not datos["items"]
    assert {item["valor"]: item["total"] for item in datos["facetas"]["oficina_id"]} == {str(oficina): 1, str(otra): 1}
    assert datos["facetas"]["estado"][0]["total"] == 2
    await consultar({"activo_id": str(activo), "sistema_afectado": "SIGA"}, 3)
    await consultar({"codigo_patrimonial": "LAB-PAT-010"}, 3)
    await consultar({"afectado_id": str(companero)}, 2)
    await consultar({"reportante_id": str(usuario)}, 3)
    await consultar({"reporte_para": "oficina"}, 1)
    await consultar({"tecnico_id": str(tecnico)}, 3)
    await consultar({"participante_id": str(tecnico)}, 2)
    await consultar({"solucion_por_id": str(tecnico)}, 1)
    await consultar({"cerrado_por_id": str(tecnico)}, 1)
    await consultar({"valoracion": "5", "falla_fisica_confirmada": "1"}, 1)
    await consultar({"valoracion": "sin"}, 1)
    await consultar({"diagnostico": "con_causa"}, 1)
    await consultar({"vinculacion": "compartido"}, 1)
    for relacion, esperado in [("todos", 2), ("afectado", 2), ("creados", 0)]:
        anterior = await api.get(f"/api/usuarios/{companero}/tickets", headers=mundo["admin"], params={"relacion": relacion})
        assert anterior.status_code == 200, anterior.text
        nuevo = await consultar({"historial_usuario_id": str(companero), "relacion_historial": relacion}, esperado)
        assert anterior.json()["total"] == nuevo["total"]
        assert {item["codigo"] for item in anterior.json()["items"]} == {item["codigo"] for item in nuevo["items"]}
    assert (await api.get("/api/tickets", headers=mundo["usuario"], params={"historial_usuario_id": str(companero)})).status_code == 403
    assert (await api.get("/api/tickets", headers=mundo["usuario"], params={"explorar": "1"})).status_code == 403
    assert (await api.get("/api/tickets", headers=mundo["usuario"], params={"participante_id": str(tecnico)})).status_code == 403
    assert (await api.get("/api/tickets", headers=mundo["admin"], params={"oficina_id": "inválida"})).status_code == 422


async def test_sugerencias_agrupan_nombres_y_aplican_permisos(db, api):
    mundo = await _mundo(api, "sugerencias")
    ahora = utcnow()
    oficina = ObjectId(mundo["oficina"]["id"])
    segundo_id = ObjectId()
    activo = ObjectId(await equipo_para_persona(api, mundo["admin"], mundo["usuario_id"], tipo="CPU"))
    await db.activos.update_one({"_id": activo}, {"$set": {
        "nombre_equipo": "Computadora N°01 - CPU", "conjunto_id": segundo_id, "codigo_patrimonial": "FICTICIO-11",
    }})
    await db.conjuntos.insert_many([
        {"nombre": "Computadora N°01", "oficina_nombre": "Tesorería", "oficina_id": ObjectId(), "activo": True},
        {"_id": segundo_id, "nombre": "Computadora N°01", "oficina_nombre": "COMUNA", "oficina_id": oficina, "activo": True},
    ], bypass_document_validation=True)
    await db.tickets.insert_one({"codigo": "EXPL-100", "asunto": "Computadora N.º 1: error ficticio",
                                 "estado": "nuevo", "creado_en": ahora, "origen": "usuario"})
    ruta = "/api/tickets/explorador/sugerencias"
    r = await api.get(ruta, headers=mundo["admin"], params={"texto": "Computadora N.º 1", "oficina_id": str(oficina)})
    assert r.status_code == 200, r.text
    filas = r.json()["items"]
    conjuntos = [fila for fila in filas if fila["grupo"] == "conjuntos"]
    assert len(conjuntos) == 2 and conjuntos[0]["id"] == str(segundo_id)
    assert "COMUNA" in conjuntos[0]["detalle"]
    assert any(fila["grupo"] == "componentes" and "FICTICIO-11" in fila["detalle"] for fila in filas)
    assert any(fila["grupo"] == "tickets" and "EXPL-100" in fila["nombre"] for fila in filas)
    assert (await api.get(ruta, headers=mundo["usuario"], params={"texto": "Computadora N.º 1"})).status_code == 403
    elegido = await api.get(ruta, headers=mundo["admin"], params={"ids": str(segundo_id)})
    assert elegido.json()["items"][0]["id"] == str(segundo_id)
