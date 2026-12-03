"""Pruebas integrales del flujo de solicitudes de cuenta a OTIC y configuracion SMTP."""

from __future__ import annotations

import pytest

from tests.conftest import cabeceras, crear_admin, token_de


pytestmark = pytest.mark.asyncio


async def test_flujo_completo_solicitud_aprobacion_rechazo_y_smtp(db, api):
    admin = await crear_admin(db)
    admin_headers = cabeceras(await token_de(api, admin["email"]))
    # 1. Crear una oficina activa para probar seleccion desde el login
    of = await api.post("/api/zonas", headers=admin_headers, json={"nombre": "Palacio Municipal"})
    assert of.status_code == 201, of.text
    zona_id = of.json()["id"]
    oficina = await api.post(
        "/api/oficinas",
        headers=admin_headers,
        json={"nombre": "Subgerencia de Rentas", "zona_id": zona_id},
    )
    assert oficina.status_code == 201, oficina.text
    oficina_id = oficina.json()["id"]

    # 2. Endpoint publico de oficinas para el formulario del login
    pub_of = await api.get("/api/solicitudes-cuenta/oficinas")
    assert pub_of.status_code == 200
    assert any(item["id"] == oficina_id for item in pub_of.json()["items"])

    # 3. Usuario nuevo envia solicitud sin DNI (nombre, correo, cargo, empresa, oficina)
    nueva = await api.post(
        "/api/solicitudes-cuenta",
        json={
            "nombre": "Carlos Mendoza Ruiz",
            "email": "cmendoza@municasma.gob.pe",
            "cargo": "Especialista en Rentas",
            "empresa": "Municipalidad Provincial de Casma",
            "oficina_id": oficina_id,
            "observacion": "Ingreso esta semana, anexo 104",
        },
    )
    assert nueva.status_code == 201, nueva.text
    sol_id = nueva.json()["id"]
    assert nueva.json()["estado"] == "pendiente"

    # Duplicada pendiente debe dar 409
    dup = await api.post(
        "/api/solicitudes-cuenta",
        json={
            "nombre": "Carlos Mendoza Ruiz",
            "email": "cmendoza@municasma.gob.pe",
            "cargo": "Especialista en Rentas",
            "empresa": "Municipalidad Provincial de Casma",
        },
    )
    assert dup.status_code == 409

    # 4. OTIC lista pendientes y aprueba con 1 clic
    lista = await api.get("/api/solicitudes-cuenta", params={"estado": "pendiente"}, headers=admin_headers)
    assert lista.status_code == 200
    assert lista.json()["pendientes"] >= 1
    assert any(item["id"] == sol_id for item in lista.json()["items"])

    aprobada = await api.post(
        f"/api/solicitudes-cuenta/{sol_id}/aprobar",
        headers=admin_headers,
        json={"notificar_por_correo": False},
    )
    assert aprobada.status_code == 200, aprobada.text
    clave_temporal = aprobada.json()["password_temporal"]
    assert len(clave_temporal) >= 8
    assert aprobada.json()["solicitud"]["estado"] == "aprobada"

    # 5. El nuevo usuario puede iniciar sesion inmediatamente con su contraseña temporal
    login = await api.post(
        "/api/auth/login",
        json={"correo": "cmendoza@municasma.gob.pe", "password": clave_temporal, "acceso": "usuario"},
    )
    assert login.status_code == 200, login.text

    # 6. Rechazar una segunda solicitud
    segunda = await api.post(
        "/api/solicitudes-cuenta",
        json={
            "nombre": "Visitante Externo",
            "email": "externo@ejemplo.com",
            "cargo": "Consultor",
            "empresa": "Tercero SAC",
        },
    )
    assert segunda.status_code == 201
    rech = await api.post(
        f"/api/solicitudes-cuenta/{segunda.json()['id']}/rechazar",
        headers=admin_headers,
        json={"motivo": "No autorizado"},
    )
    assert rech.status_code == 200
    assert rech.json()["estado"] == "rechazada"
    assert rech.json()["motivo_rechazo"] == "No autorizado"

    # 7. Configuracion SMTP cifra la clave y nunca la expone en GET /configuracion
    upd = await api.patch(
        "/api/configuracion",
        headers=admin_headers,
        json={
            "notificaciones": {
                "email_activo": True,
                "correo_destino": "otic.pruebas@ejemplo.com",
                "smtp_host": "smtp.gmail.com",
                "smtp_puerto": 587,
                "smtp_usuario": "emisor.pruebas@gmail.com",
                "smtp_password": "clave-app-super-secreta",
                "smtp_tls": True,
                "smtp_remitente_nombre": "Mesa de Ayuda TI — OTIC",
            }
        },
    )
    assert upd.status_code == 200, upd.text
    notif = upd.json()["notificaciones"]
    assert notif["smtp_password_configurada"] is True
    assert "smtp_password" not in notif
    assert "smtp_password_cifrada" not in notif

    lectura = await api.get("/api/configuracion", headers=admin_headers)
    assert lectura.status_code == 200
    notif_get = lectura.json()["notificaciones"]
    assert notif_get["smtp_password_configurada"] is True
    assert "smtp_password" not in notif_get
    assert "smtp_password_cifrada" not in notif_get
