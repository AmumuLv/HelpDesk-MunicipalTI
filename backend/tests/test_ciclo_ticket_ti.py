import asyncio
from uuid import uuid4
from io import BytesIO

from PIL import Image

from bson import ObjectId

from tests.test_tickets_horarios import _mundo


async def test_ciclo_ti_actualiza_equipo_y_cierra_sin_duplicar(db, api, monkeypatch):
    from app.core.errors import Conflicto
    from app.services import ticket_service
    from tests.test_usuarios_foto import PNG_REAL
    mundo = await _mundo(api, "ciclo-ti")
    admin = mundo["admin"]
    equipo = await api.post("/api/activos", headers=admin, json={
        "nombre_equipo": "Impresora de pruebas", "tipo": "Impresora",
        "oficina_id": mundo["oficina"]["id"], "estado": "Operativo",
    })
    assert equipo.status_code == 201, equipo.text
    equipo_id = equipo.json()["id"]
    evidencia = await api.post("/api/adjuntos", headers=admin, files={"archivo": ("impresora.png", PNG_REAL, "image/png")})
    assert evidencia.status_code == 201, evidencia.text
    alta_cuerpo = {
        "oficina_id": mundo["oficina"]["id"], "persona": {"detectado_por_tec": True},
        "asunto": "Impresora de oficina atascada", "descripcion": "El papel no avanza.",
        "activo_id": equipo_id, "categoria": "Impresora", "iniciar_atencion": False,
        "adjuntos": [evidencia.json()["id"]],
    }
    cabecera = {**admin, "Idempotency-Key": str(uuid4())}
    alta = await api.post("/api/tickets/manual", headers=cabecera, json=alta_cuerpo)
    assert alta.status_code == 201, alta.text
    ticket = alta.json()["ticket"]
    assert ticket["estado"] == "nuevo"
    repetido = await api.post("/api/tickets/manual", headers=cabecera, json=alta_cuerpo)
    assert repetido.json()["ticket"]["id"] == ticket["id"]
    descarga = await api.get("/api/adjuntos/" + evidencia.json()["id"], headers=admin)
    assert descarga.status_code == 200
    assert descarga.headers["content-type"] == "image/webp"
    with Image.open(BytesIO(descarga.content)) as descargada, Image.open(BytesIO(PNG_REAL)) as original:
        assert descargada.size == original.size
    ruta = "/api/tickets/" + ticket["id"]
    detalle = await api.get(ruta, headers=admin)
    assert detalle.json()["activo_id"] == equipo_id
    assert detalle.json().get("afectado_id") is None
    inicio = await api.post(ruta + "/estado", json={"estado": "en_progreso"}, headers=admin)
    assert inicio.status_code == 200, inicio.text
    pausa = await api.post(ruta + "/estado", json={"estado": "en_espera", "pausa_motivo": "Repuesto pendiente"}, headers=admin)
    assert pausa.status_code == 200 and pausa.json()["pausa_motivo"] == "Repuesto pendiente"
    intervencion = {
        "version_esperada": pausa.json()["actualizado_en"], "trabajo": "Retiro para reparación",
        "diagnostico_tipo": "fisica", "diagnostico_causa": "Rodillo dañado", "estado_equipo": "En reparación",
    }
    async def fallar_evento(*_args, **_kwargs):
        raise Conflicto("Fallo de escritura controlado")

    with monkeypatch.context() as control:
        control.setattr(ticket_service, "_registrar_evento", fallar_evento)
        fallo = await api.post(ruta + "/intervencion", json=intervencion, headers=admin)
        assert fallo.status_code == 409
        assert (await db.activos.find_one({"_id": ObjectId(equipo_id)}))["estado"] == "Operativo"
        assert not (await db.tickets.find_one({"_id": ObjectId(ticket["id"])})).get("equipo_en_reparacion_id")
    respuesta = await asyncio.gather(*[
        api.post(ruta + "/intervencion", json=intervencion, headers=admin) for _ in range(2)
    ])
    assert sorted(r.status_code for r in respuesta) == [200, 409], [r.text for r in respuesta]
    avance = next(r.json() for r in respuesta if r.status_code == 200)
    assert avance["estado"] == "en_espera"
    assert await db.ticket_eventos.count_documents({"ticket_id": ObjectId(ticket["id"]), "tipo": "intervencion"}) == 1
    activo = await db.activos.find_one({"_id": ObjectId(equipo_id)})
    assert activo["estado"] == "En reparación"
    assert activo["reparacion_ticket_id"] == ObjectId(ticket["id"])
    datos_cierre = {**intervencion, "version_esperada": avance["actualizado_en"], "trabajo": "Se reemplazó el rodillo"}
    bloqueado = await api.post(ruta + "/estado", json={"estado": "cerrado", "nota_resolucion": datos_cierre["trabajo"], "intervencion": datos_cierre}, headers=admin)
    assert bloqueado.status_code == 422, bloqueado.text
    datos_cierre["estado_equipo"] = "Operativo"
    cierre = await api.post(ruta + "/estado", json={"estado": "cerrado", "nota_resolucion": datos_cierre["trabajo"], "intervencion": datos_cierre}, headers=admin)
    assert cierre.status_code == 200, cierre.text
    assert cierre.json()["estado"] == "cerrado"
    assert (await db.activos.find_one({"_id": activo["_id"]}))["estado"] == "Operativo"
    reabierto = await api.post(ruta + "/estado", json={"estado": "en_progreso"}, headers=admin)
    assert reabierto.status_code == 200
    recomendacion = await api.post(ruta + "/intervencion", headers=admin, json={
        "version_esperada": reabierto.json()["actualizado_en"], "trabajo": "Evaluar disponibilidad de repuestos",
        "recomendar_obsolescencia": True,
    })
    assert recomendacion.status_code == 200, recomendacion.text
    assert await db.ticket_eventos.find_one({"ticket_id": ObjectId(ticket["id"]), "detalle.evaluacion_obsolescencia": "recomendada"})
    assert (await db.activos.find_one({"_id": activo["_id"]}))["estado"] == "Operativo"


async def test_ciclo_ti_edita_destino_y_conserva_el_reporte(db, api):
    mundo = await _mundo(api, "ciclo-edicion")
    admin = mundo["admin"]
    alta = await api.post("/api/tickets/manual", headers=admin, json={
        "persona": {"afectado_id": mundo["usuario_id"], "detectado_por_tec": True},
        "asunto": "Acceso de prueba", "descripcion": "Texto inicial de prueba",
        "equipo_pendiente": True, "iniciar_atencion": False,
    })
    assert alta.status_code == 201, alta.text
    id_ticket = alta.json()["ticket"]["id"]
    inicial = await db.tickets.find_one({"_id": ObjectId(id_ticket)})
    assert await db.notificaciones.find_one({"ticket_id": inicial["_id"], "usuario_id": ObjectId(mundo["usuario_id"])})
    ruta = "/api/tickets/" + id_ticket
    prohibido = await api.patch(ruta, headers=mundo["usuario"], json={"afectado_id": mundo["companero_id"]})
    assert prohibido.status_code == 403, prohibido.text
    cambio = await api.patch(ruta, headers=admin, json={
        "oficina_id": mundo["oficina"]["id"], "descripcion": "Texto corregido por TI",
        "version_esperada": inicial["actualizado_en"].isoformat(),
    })
    assert cambio.status_code == 200, cambio.text
    actual = await db.tickets.find_one({"_id": inicial["_id"]})
    assert actual["reportante_id"] == inicial["reportante_id"]
    assert actual["afectado_id"] is None and actual["reporte_para"] == "oficina"
    assert actual["reporte_original"]["descripcion"] == "Texto inicial de prueba"
    assert (await api.post("/api/ia/categoria-ticket", json={"asunto": "Impresora atascada"}, headers=mundo["usuario"])).status_code == 403


async def test_ciclo_ti_identifica_causante_sin_perder_conjunto(db, api):
    from app.core.time import utcnow
    from tests.test_integridad_tickets_inventario import _conjunto

    mundo = await _mundo(api, "ciclo-causante")
    cabeceras = mundo["admin"]
    conjunto = await _conjunto(api, mundo)
    equipo = await db.activos.find_one({"conjunto_id": ObjectId(conjunto)})
    alta = await api.post("/api/tickets/manual", headers=cabeceras, json={
        "persona": {"afectado_id": mundo["usuario_id"], "detectado_por_tec": True}, "conjunto_id": conjunto,
        "asunto": "Computadora de escritorio no enciende", "categoria": "Hardware",
    })
    assert alta.status_code == 201, alta.text
    ticket = alta.json()["ticket"]
    ruta = "/api/tickets/" + ticket["id"]
    version = (await api.get(ruta, headers=cabeceras)).json()["actualizado_en"]
    datos = {"version_esperada": version, "trabajo": "Comprobación del suministro eléctrico",
             "diagnostico_tipo": "fisica", "diagnostico_causa": "Falla de la fuente de alimentación"}
    invalido = await api.post(ruta + "/intervencion", headers=cabeceras, json={**datos, "activo_causante_id": str(ObjectId())})
    assert invalido.status_code == 422
    valido = await api.post(ruta + "/intervencion", headers=cabeceras, json={**datos, "activo_causante_id": str(equipo["_id"])})
    assert valido.status_code == 200, valido.text
    guardado = await db.tickets.find_one({"_id": ObjectId(ticket["id"])})
    assert guardado["conjunto_id"] == ObjectId(conjunto) and guardado["activo_id"] is None
    assert guardado["activo_diagnostico_id"] == equipo["_id"]
    portal = await api.get(ruta, headers=mundo["usuario"])
    assert portal.status_code == 200 and "diagnostico_causa" not in portal.json()
    assert (await api.get(ruta + "/ia/soluciones-similares", headers=mundo["usuario"])).status_code == 403
    assert guardado["actualizado_en"] <= utcnow()


async def test_cierre_con_baja_exige_confirmacion_permiso_y_no_deja_escrituras_parciales(db, api):
    mundo = await _mundo(api, "cierre-baja")
    admin = mundo["admin"]
    alta_equipo = await api.post("/api/activos", headers=admin, json={
        "tipo": "Impresora", "nombre_equipo": "Impresora de prueba para baja",
        "oficina_id": mundo["oficina"]["id"], "estado": "Operativo",
    })
    assert alta_equipo.status_code == 201, alta_equipo.text
    equipo = alta_equipo.json()["id"]
    cuerpo = {
        "oficina_id": mundo["oficina"]["id"], "asunto": "Impresora sin repuestos",
        "tecnico_id": mundo["tecnico_id"], "activo_id": equipo, "categoria": "Impresora",
    }
    alta = await api.post("/api/tickets/manual", headers=admin, json=cuerpo)
    assert alta.status_code == 201, alta.text
    ticket = alta.json()["ticket"]["id"]
    ruta = f"/api/tickets/{ticket}"
    version = (await api.get(ruta, headers=admin)).json()["actualizado_en"]
    intervencion = {"version_esperada": version, "trabajo": "Se agotaron los repuestos. Se deja constancia de la baja.",
                    "estado_equipo": "Dado de baja", "resultado_cierre": "sin_solucion"}
    peticion = {"estado": "cerrado", "intervencion": intervencion}
    falta = await api.post(ruta + "/estado", headers=admin, json=peticion)
    assert falta.status_code == 422, falta.text
    intervencion["confirmar_baja"] = True
    permiso = await api.post(ruta + "/estado", headers=mundo["tecnico"], json=peticion)
    assert permiso.status_code == 403, permiso.text
    alta_otro = await api.post("/api/tickets/manual", headers=admin, json={**cuerpo, "asunto": "Otro ticket aún abierto"})
    assert alta_otro.status_code == 201, alta_otro.text
    otro = alta_otro.json()["ticket"]["id"]
    bloqueo = await api.post(ruta + "/estado", headers=admin, json=peticion)
    assert bloqueo.status_code == 403, bloqueo.text
    assert (await db.activos.find_one({"_id": ObjectId(equipo)}))["estado"] == "Operativo"
    assert (await db.tickets.find_one({"_id": ObjectId(ticket)}))["estado"] == "en_progreso"
    cierre_otro = await api.post(f"/api/tickets/{otro}/estado", headers=admin, json={"estado": "cerrado", "nota_resolucion": "Se concluyó el otro seguimiento."})
    assert cierre_otro.status_code == 200, cierre_otro.text

    seguimiento = {"trabajo": "Equipo fuera de servicio mientras se revisa la disponibilidad de repuestos.",
                   "version_esperada": version, "estado_equipo": "Inoperativo"}
    vigente = await api.post(ruta + "/intervencion", headers=admin, json=seguimiento)
    assert vigente.status_code == 200, vigente.text
    assert vigente.json()["estado"] == "en_progreso"
    assert (await db.activos.find_one({"_id": ObjectId(equipo)}))["estado"] == "Inoperativo"

    intervencion["version_esperada"] = vigente.json()["actualizado_en"]
    cierre = await api.post(ruta + "/estado", headers=admin, json=peticion)
    assert cierre.status_code == 200, cierre.text
    assert cierre.json()["resultado_cierre"] == "sin_solucion"
    activo = await db.activos.find_one({"_id": ObjectId(equipo)})
    assert activo["estado"] == "Dado de baja" and activo["activo"] is False
    guardado = await db.tickets.find_one({"_id": ObjectId(ticket)})
    assert guardado["estado"] == "cerrado" and guardado["resuelto_en"] is None
    assert await db.auditoria.find_one({"accion": "activo.eliminar", "entidad_id": str(activo["_id"])})
