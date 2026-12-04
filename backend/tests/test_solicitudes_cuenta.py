"""Pruebas integrales de solicitudes (celular, zona+oficina, inventario, cambio clave, anti-spam) y relevo principal."""

from __future__ import annotations

import pytest
from bson import ObjectId

from tests.conftest import PASSWORD, cabeceras, crear_admin, token_de


pytestmark = pytest.mark.asyncio


async def test_flujo_completo_solicitud_inventario_reset_antispam_y_relevo(db, api):
    admin = await crear_admin(db)
    await db["usuarios"].update_one({"_id": admin["_id"]}, {"$set": {"administrador_principal": True}})
    admin_headers = cabeceras(await token_de(api, admin["email"]))

    # 1. Crear zona, oficina y un equipo con responsable para verificar cruce con inventario
    zona = await api.post("/api/zonas", headers=admin_headers, json={"nombre": "Palacio Municipal"})
    assert zona.status_code == 201, zona.text
    zona_id = zona.json()["id"]
    oficina = await api.post(
        "/api/oficinas",
        headers=admin_headers,
        json={"nombre": "Subgerencia de Rentas", "zona_id": zona_id},
    )
    assert oficina.status_code == 201, oficina.text
    oficina_id = oficina.json()["id"]

    await db["activos"].insert_one({
        "tipo": "CPU",
        "oficina_id": ObjectId(oficina_id),
        "oficina_nombre": "Subgerencia de Rentas",
        "responsable_nombre": "Carlos Mendoza Ruiz",
        "campos_estado": {},
        "activo": True,
    })

    # Endpoint publico devuelve zonas y oficinas con su zona
    pub = await api.get("/api/solicitudes-cuenta/oficinas")
    assert pub.status_code == 200
    assert any(z["id"] == zona_id for z in pub.json()["zonas"])
    assert any(o["id"] == oficina_id and o["zona_id"] == zona_id for o in pub.json()["items"])

    # 2. Honeypot anti-bot: devuelve respuesta neutra 201 pero NO inserta nada en BD
    bot = await api.post(
        "/api/solicitudes-cuenta",
        json={
            "tipo": "cuenta_nueva",
            "celular": "999888777",
            "nombre": "Bot Spam",
            "email": "bot@spam.test",
            "cargo": "Bot",
            "empresa": "Spam",
            "zona_id": zona_id,
            "oficina_id": oficina_id,
            "sitio_web": "https://spam.example",
        },
    )
    assert bot.status_code == 201
    assert bot.json()["recibida"] is True
    assert await db["solicitudes_cuenta"].count_documents({"email": "bot@spam.test"}) == 0

    # 3. Solicitud valida sin DNI (celular + zona + oficina obligatorios) -> respuesta publica neutra
    nueva = await api.post(
        "/api/solicitudes-cuenta",
        json={
            "tipo": "cuenta_nueva",
            "celular": "987654321",
            "nombre": "Carlos Mendoza Ruiz",
            "email": "cmendoza@municasma.gob.pe",
            "cargo": "Especialista en Rentas",
            "empresa": "Municipalidad Provincial de Casma",
            "zona_id": zona_id,
            "oficina_id": oficina_id,
        },
    )
    assert nueva.status_code == 201, nueva.text
    assert nueva.json()["recibida"] is True
    assert "verificacion_inventario" not in nueva.json()

    # Duplicada pendiente: tambien responde neutra (anti-enumeracion) sin duplicar en BD
    dup = await api.post(
        "/api/solicitudes-cuenta",
        json={
            "tipo": "cuenta_nueva",
            "celular": "987654321",
            "nombre": "Carlos Mendoza Ruiz",
            "email": "cmendoza@municasma.gob.pe",
            "cargo": "Especialista en Rentas",
            "empresa": "Municipalidad Provincial de Casma",
            "zona_id": zona_id,
            "oficina_id": oficina_id,
        },
    )
    assert dup.status_code == 201
    assert await db["solicitudes_cuenta"].count_documents({"email": "cmendoza@municasma.gob.pe"}) == 1

    # 4. OTIC lista pendientes: ve celular, zona+oficina e insignia verde de inventario
    lista = await api.get("/api/solicitudes-cuenta", params={"estado": "pendiente"}, headers=admin_headers)
    assert lista.status_code == 200
    sol = next(i for i in lista.json()["items"] if i["email"] == "cmendoza@municasma.gob.pe")
    assert sol["celular"] == "987654321"
    assert sol["zona_nombre"] == "Palacio Municipal"
    assert sol["oficina_nombre"] == "Subgerencia de Rentas"
    assert sol["verificacion_inventario"]["encontrado"] is True
    assert sol["verificacion_inventario"]["equipos"] == 1

    # 5. OTIC aprueba -> crea cuenta con telefono=celular
    aprobada = await api.post(
        f"/api/solicitudes-cuenta/{sol['id']}/aprobar",
        headers=admin_headers,
        json={"notificar_por_correo": False},
    )
    assert aprobada.status_code == 200, aprobada.text
    clave_1 = aprobada.json()["password_temporal"]
    usuario_creado = aprobada.json()["usuario"]
    assert usuario_creado["telefono"] == "987654321"

    login1 = await api.post(
        "/api/auth/login",
        json={"correo": "cmendoza@municasma.gob.pe", "password": clave_1, "acceso": "usuario"},
    )
    assert login1.status_code == 200, login1.text

    # 6. Solicitud de cambio de contraseña -> OTIC restablece con 1 clic
    req_reset = await api.post(
        "/api/solicitudes-cuenta",
        json={
            "tipo": "restablecer_password",
            "celular": "987654321",
            "nombre": "Carlos Mendoza Ruiz",
            "email": "cmendoza@municasma.gob.pe",
            "zona_id": zona_id,
            "oficina_id": oficina_id,
        },
    )
    assert req_reset.status_code == 201
    lista2 = await api.get("/api/solicitudes-cuenta", params={"estado": "pendiente"}, headers=admin_headers)
    sol_reset = next(i for i in lista2.json()["items"] if i["tipo"] == "restablecer_password")
    assert sol_reset["cuenta_existente"]["estado"] == "activa"

    ap_reset = await api.post(
        f"/api/solicitudes-cuenta/{sol_reset['id']}/aprobar",
        headers=admin_headers,
        json={"notificar_por_correo": False},
    )
    assert ap_reset.status_code == 200, ap_reset.text
    clave_2 = ap_reset.json()["password_temporal"]
    assert clave_2 != clave_1
    login2 = await api.post(
        "/api/auth/login",
        json={"correo": "cmendoza@municasma.gob.pe", "password": clave_2, "acceso": "usuario"},
    )
    assert login2.status_code == 200, login2.text

    # 7. Rechazar como spam
    falsa = await api.post(
        "/api/solicitudes-cuenta",
        json={
            "tipo": "cuenta_nueva",
            "celular": "911222333",
            "nombre": "Desconocido Externo",
            "email": "falso@externo.com",
            "cargo": "Ninguno",
            "empresa": "Externa",
            "zona_id": zona_id,
            "oficina_id": oficina_id,
        },
    )
    assert falsa.status_code == 201
    lista3 = await api.get("/api/solicitudes-cuenta", params={"estado": "pendiente"}, headers=admin_headers)
    sol_falsa = next(i for i in lista3.json()["items"] if i["email"] == "falso@externo.com")
    rech = await api.post(
        f"/api/solicitudes-cuenta/{sol_falsa['id']}/rechazar",
        headers=admin_headers,
        json={"motivo": "No trabaja aqui", "es_spam": True},
    )
    assert rech.status_code == 200
    assert rech.json()["es_spam"] is True

    # 8. Transferencia ordenada de Administrador Principal
    creado_admin2 = await api.post(
        "/api/usuarios",
        headers=admin_headers,
        json={
            "nombre": "Nuevo Jefe OTIC",
            "email": "nuevojefe@municasma.gob.pe",
            "rol": "administrador",
            "password": PASSWORD,
        },
    )
    assert creado_admin2.status_code == 201, creado_admin2.text
    nuevo_admin_id = creado_admin2.json()["id"]
    transf = await api.post(
        "/api/usuarios/transferir-principal",
        headers=admin_headers,
        json={
            "nuevo_admin_id": nuevo_admin_id,
            "password_actual": PASSWORD,
            "desactivar_anterior": False,
        },
    )
    assert transf.status_code == 200, transf.text
    assert transf.json()["nuevo_principal"]["administrador_principal"] is True
    anterior_doc = await db["usuarios"].find_one({"_id": admin["_id"]})
    assert anterior_doc["administrador_principal"] is False
