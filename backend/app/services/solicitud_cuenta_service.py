"""Solicitudes de cuenta nueva desde el acceso publico para aprobacion de OTIC."""

from __future__ import annotations

import secrets
from typing import Any

from bson import ObjectId

from app.core.audit import registrar
from app.core.db import get_db
from app.core.errors import Conflicto, NoEncontrado, Validacion
from app.core.ids import id_requerido, normalizar_texto
from app.core.time import utcnow
from app.domain.constants import ROL_ADMIN, ROL_TECNICO, ROL_USUARIO
from app.domain.permissions import tiene_permiso
from app.services import config_service, correo_service, notificaciones_service, usuario_service

ESTADOS_SOLICITUD = {"pendiente", "aprobada", "rechazada"}


def _generar_password_temporal() -> str:
    mayus = secrets.choice("ABCDEFGHJKLMNPQRSTUVWXYZ")
    minus = "".join(secrets.choice("abcdefghijkmnopqrstuvwxyz") for _ in range(5))
    digitos = "".join(secrets.choice("23456789") for _ in range(3))
    simbolo = secrets.choice("@#$%*!")
    caracteres = list(mayus + minus + digitos + simbolo)
    secrets.SystemRandom().shuffle(caracteres)
    return "".join(caracteres)


def _publica(doc: dict[str, Any]) -> dict[str, Any]:
    return {
        "id": str(doc["_id"]),
        "nombre": doc.get("nombre", ""),
        "email": doc.get("email", ""),
        "cargo": doc.get("cargo", ""),
        "empresa": doc.get("empresa", ""),
        "oficina_id": str(doc["oficina_id"]) if doc.get("oficina_id") else None,
        "oficina_nombre": doc.get("oficina_nombre", ""),
        "zona_id": str(doc["zona_id"]) if doc.get("zona_id") else None,
        "zona_nombre": doc.get("zona_nombre", ""),
        "observacion": doc.get("observacion", ""),
        "estado": doc.get("estado", "pendiente"),
        "correo_enviado": bool(doc.get("correo_enviado", False)),
        "creado_en": doc.get("creado_en"),
        "atendido_en": doc.get("atendido_en"),
        "atendido_por_nombre": doc.get("atendido_por_nombre"),
        "usuario_creado_id": str(doc["usuario_creado_id"]) if doc.get("usuario_creado_id") else None,
        "motivo_rechazo": doc.get("motivo_rechazo"),
    }


async def crear_solicitud(datos: dict[str, Any], *, ip: str | None = None) -> dict[str, Any]:
    db = get_db()
    nombre = normalizar_texto(datos.get("nombre") or "")
    email = normalizar_texto(datos.get("email") or "").lower()
    cargo = normalizar_texto(datos.get("cargo") or "")
    empresa = normalizar_texto(datos.get("empresa") or "")
    observacion = normalizar_texto(datos.get("observacion") or "")
    oficina_texto = normalizar_texto(datos.get("oficina_nombre") or "")

    if not nombre or len(nombre) < 3:
        raise Validacion("Ingresa tu nombre completo.")
    if not email or not usuario_service.EMAIL_RE.match(email):
        raise Validacion("Ingresa un correo electrónico válido.")
    if not cargo or len(cargo) < 2:
        raise Validacion("Indica tu cargo.")
    if not empresa or len(empresa) < 2:
        raise Validacion("Indica tu empresa o entidad.")

    existente_usuario = await db["usuarios"].find_one({"email": email})
    if existente_usuario:
        raise Conflicto(
            "Ya existe una cuenta registrada con ese correo. Si olvidaste tu contraseña, comunícate con OTIC."
        )

    existente_pendiente = await db["solicitudes_cuenta"].find_one({"email": email, "estado": "pendiente"})
    if existente_pendiente:
        raise Conflicto("Ya tenemos una solicitud pendiente con ese correo. OTIC la atenderá a la brevedad.")

    oficina_id: ObjectId | None = None
    zona_id: ObjectId | None = None
    zona_nombre = ""
    oficina_nombre = oficina_texto
    if datos.get("oficina_id"):
        oid = id_requerido(datos["oficina_id"], "oficina")
        oficina = await db["oficinas"].find_one({"_id": oid, "activa": True})
        if oficina:
            oficina_id = oficina["_id"]
            oficina_nombre = oficina.get("nombre", oficina_nombre)
            zona_id = oficina.get("zona_id")
            if zona_id:
                zona = await db["zonas"].find_one({"_id": zona_id}, {"nombre": 1})
                zona_nombre = (zona or {}).get("nombre", "")

    documento = {
        "nombre": nombre,
        "email": email,
        "cargo": cargo,
        "empresa": empresa,
        "oficina_id": oficina_id,
        "oficina_nombre": oficina_nombre,
        "zona_id": zona_id,
        "zona_nombre": zona_nombre,
        "observacion": observacion,
        "estado": "pendiente",
        "correo_enviado": False,
        "creado_en": utcnow(),
        "ip": ip,
    }
    res = await db["solicitudes_cuenta"].insert_one(documento)
    documento["_id"] = res.inserted_id

    # Notifica por campana en tiempo real a administradores y tecnicos con permiso de crear usuarios
    candidatos = await db["usuarios"].find(
        {"activo": True, "rol": {"$in": [ROL_ADMIN, ROL_TECNICO]}},
        {"_id": 1, "rol": 1, "permisos": 1},
    ).to_list(None)
    for persona in candidatos:
        if persona.get("rol") == ROL_ADMIN or tiene_permiso(persona, "usuarios.editar"):
            await notificaciones_service.crear(
                persona["_id"],
                "Nueva solicitud de cuenta",
                f"{nombre} ({cargo} · {empresa}) solicitó una cuenta de acceso.",
                tipo="info",
                enlace="/panel/usuarios?pestana=solicitudes",
            )

    # Envio de correo interno SMTP a OTIC (si esta activo en Configuracion -> Notificaciones)
    notif = await config_service.seccion("notificaciones")
    destino = str(notif.get("correo_destino") or "").strip()
    if notif.get("email_activo") and destino:
        institucion = (await config_service.seccion("institucion")).get("nombre") or "Municipalidad"
        cuerpo = (
            f"Se recibió una nueva solicitud de cuenta en la Mesa de Ayuda TI ({institucion}):\n\n"
            f"- Nombre: {nombre}\n"
            f"- Correo: {email}\n"
            f"- Cargo: {cargo}\n"
            f"- Empresa / Entidad: {empresa}\n"
            f"- Oficina / Área: {oficina_nombre or 'No especificada'}\n"
            f"- Observación: {observacion or 'Ninguna'}\n\n"
            "Ingresa al Panel TI -> Usuarios -> Solicitudes de cuenta para crearle su cuenta con 1 clic."
        )
        enviado = await correo_service.enviar_correo(
            para=destino,
            asunto=f"Solicitud de cuenta nueva: {nombre} ({cargo})",
            cuerpo_texto=cuerpo,
            responder_a=email,
            estricto=False,
        )
        if enviado:
            documento["correo_enviado"] = True
            await db["solicitudes_cuenta"].update_one(
                {"_id": documento["_id"]}, {"$set": {"correo_enviado": True}}
            )

    await registrar(
        "solicitud_cuenta.crear",
        usuario_id=None,
        usuario_nombre=nombre,
        rol="publico",
        entidad="solicitudes_cuenta",
        entidad_id=str(documento["_id"]),
        resumen=f"Solicitud de cuenta de {nombre} ({email})",
        ip=ip,
    )
    return _publica(documento)


async def listar(
    *, estado: str | None = None, pagina: int = 1, por_pagina: int = 25
) -> dict[str, Any]:
    db = get_db()
    filtro: dict[str, Any] = {}
    if estado and estado in ESTADOS_SOLICITUD:
        filtro["estado"] = estado
    total = await db["solicitudes_cuenta"].count_documents(filtro)
    pendientes = await db["solicitudes_cuenta"].count_documents({"estado": "pendiente"})
    saltar = max(0, (pagina - 1) * por_pagina)
    docs = (
        await db["solicitudes_cuenta"]
        .find(filtro)
        .sort([("creado_en", -1), ("_id", -1)])
        .skip(saltar)
        .limit(por_pagina)
        .to_list(None)
    )
    return {
        "items": [_publica(d) for d in docs],
        "total": total,
        "pendientes": pendientes,
        "pagina": pagina,
        "por_pagina": por_pagina,
    }


async def aprobar(
    solicitud_id: ObjectId, datos: dict[str, Any], *, actor: dict[str, Any]
) -> dict[str, Any]:
    db = get_db()
    solicitud = await db["solicitudes_cuenta"].find_one({"_id": solicitud_id})
    if not solicitud:
        raise NoEncontrado("La solicitud de cuenta no existe.")
    if solicitud.get("estado") != "pendiente":
        raise Conflicto("Esta solicitud ya fue atendida anteriormente.")

    password = str(datos.get("password") or "").strip() or _generar_password_temporal()
    nombre = normalizar_texto(datos.get("nombre") or solicitud.get("nombre") or "")
    email = normalizar_texto(datos.get("email") or solicitud.get("email") or "").lower()
    cargo = normalizar_texto(datos.get("cargo") or solicitud.get("cargo") or "")
    oficina_id = datos.get("oficina_id") or (str(solicitud["oficina_id"]) if solicitud.get("oficina_id") else None)
    zona_id = datos.get("zona_id") or (str(solicitud["zona_id"]) if solicitud.get("zona_id") else None)

    usuario_creado = await usuario_service.crear(
        {
            "nombre": nombre,
            "email": email,
            "cargo": cargo,
            "rol": ROL_USUARIO,
            "password": password,
            "oficina_id": oficina_id,
            "zona_id": zona_id,
            "activo": True,
        },
        usuario=actor,
    )
    nuevo_id = usuario_creado.get("id")

    ahora = utcnow()
    await db["solicitudes_cuenta"].update_one(
        {"_id": solicitud_id},
        {
            "$set": {
                "estado": "aprobada",
                "atendido_en": ahora,
                "atendido_por_id": actor.get("_id"),
                "atendido_por_nombre": actor.get("nombre", ""),
                "usuario_creado_id": nuevo_id,
            }
        },
    )
    actualizada = await db["solicitudes_cuenta"].find_one({"_id": solicitud_id})

    correo_enviado = False
    if datos.get("notificar_por_correo", True):
        institucion = (await config_service.seccion("institucion")).get("nombre") or "Municipalidad"
        correo_enviado = await correo_service.enviar_correo(
            para=email,
            asunto=f"Tu cuenta de Mesa de Ayuda TI está lista — {institucion}",
            cuerpo_texto=(
                f"Hola {nombre},\n\n"
                f"OTIC ha creado tu cuenta en la Mesa de Ayuda TI ({institucion}).\n\n"
                f"- Correo de acceso: {email}\n"
                f"- Contraseña temporal: {password}\n\n"
                "Ingresa desde el portal de Personal y cambia tu contraseña cuando lo desees."
            ),
            estricto=False,
        )

    await registrar(
        "solicitud_cuenta.aprobar",
        usuario_id=actor.get("_id"),
        usuario_nombre=actor.get("nombre", ""),
        rol=actor.get("rol", ""),
        entidad="solicitudes_cuenta",
        entidad_id=str(solicitud_id),
        resumen=f"Cuenta creada para {nombre} ({email})",
    )
    return {
        "solicitud": _publica(actualizada or solicitud),
        "usuario": usuario_creado,
        "password_temporal": password,
        "correo_enviado": correo_enviado,
    }


async def rechazar(
    solicitud_id: ObjectId, motivo: str, *, actor: dict[str, Any]
) -> dict[str, Any]:
    db = get_db()
    solicitud = await db["solicitudes_cuenta"].find_one({"_id": solicitud_id})
    if not solicitud:
        raise NoEncontrado("La solicitud de cuenta no existe.")
    if solicitud.get("estado") != "pendiente":
        raise Conflicto("Esta solicitud ya fue atendida anteriormente.")

    motivo_limpio = normalizar_texto(motivo or "")
    await db["solicitudes_cuenta"].update_one(
        {"_id": solicitud_id},
        {
            "$set": {
                "estado": "rechazada",
                "motivo_rechazo": motivo_limpio,
                "atendido_en": utcnow(),
                "atendido_por_id": actor.get("_id"),
                "atendido_por_nombre": actor.get("nombre", ""),
            }
        },
    )
    actualizada = await db["solicitudes_cuenta"].find_one({"_id": solicitud_id})
    await registrar(
        "solicitud_cuenta.rechazar",
        usuario_id=actor.get("_id"),
        usuario_nombre=actor.get("nombre", ""),
        rol=actor.get("rol", ""),
        entidad="solicitudes_cuenta",
        entidad_id=str(solicitud_id),
        resumen=f"Solicitud rechazada de {solicitud.get('nombre', '')}",
    )
    return _publica(actualizada or solicitud)
