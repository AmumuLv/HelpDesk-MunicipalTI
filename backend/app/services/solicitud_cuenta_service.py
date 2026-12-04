"""Solicitudes de cuenta nueva y restablecimiento de clave para aprobacion de OTIC."""

from __future__ import annotations

import re
import secrets
from datetime import timedelta
from typing import Any

from bson import ObjectId

from app.core.audit import registrar
from app.core.db import get_db
from app.core.errors import Conflicto, NoEncontrado, Prohibido, Validacion
from app.core.ids import clave, id_requerido, normalizar_texto
from app.core.time import utcnow
from app.domain.constants import ROL_ADMIN, ROL_TECNICO, ROL_USUARIO
from app.domain.permissions import es_admin_principal, tiene_permiso
from app.services import config_service, correo_service, notificaciones_service, usuario_service

ESTADOS_SOLICITUD = {"pendiente", "aprobada", "rechazada"}
TIPOS_SOLICITUD = {"cuenta_nueva", "restablecer_password"}
MAX_SOLICITUDES_IP_POR_HORA = 6


def _generar_password_temporal() -> str:
    mayus = secrets.choice("ABCDEFGHJKLMNPQRSTUVWXYZ")
    minus = "".join(secrets.choice("abcdefghijkmnopqrstuvwxyz") for _ in range(5))
    digitos = "".join(secrets.choice("23456789") for _ in range(3))
    simbolo = secrets.choice("@#$%*!")
    caracteres = list(mayus + minus + digitos + simbolo)
    secrets.SystemRandom().shuffle(caracteres)
    return "".join(caracteres)


async def _verificar_en_inventario(nombre: str) -> dict[str, Any]:
    """Cruza el nombre del solicitante con responsables reales del inventario activo."""
    db = get_db()
    objetivo = clave(nombre)
    if len(objetivo) < 4:
        return {"encontrado": False, "equipos": 0, "oficinas": []}
    partes = [re.escape(p) for p in objetivo.split() if len(p) >= 2]
    if not partes:
        return {"encontrado": False, "equipos": 0, "oficinas": []}
    # Busca activos cuyo responsable_nombre contenga las palabras clave del nombre
    patron = "".join(f"(?=.*{p})" for p in partes[:3])
    activos = await db["activos"].find(
        {
            "activo": {"$ne": False},
            "responsable_nombre": {"$regex": patron, "$options": "i"},
        },
        {"oficina_nombre": 1, "responsable_nombre": 1},
    ).limit(50).to_list(None)
    coincidentes = [
        a for a in activos if clave(a.get("responsable_nombre") or "") == objetivo
        or all(p in clave(a.get("responsable_nombre") or "") for p in objetivo.split() if len(p) >= 2)
    ]
    if not coincidentes:
        return {"encontrado": False, "equipos": 0, "oficinas": []}
    oficinas = sorted({normalizar_texto(a.get("oficina_nombre") or "") for a in coincidentes if a.get("oficina_nombre")})
    return {
        "encontrado": True,
        "equipos": len(coincidentes),
        "oficinas": oficinas[:3],
    }


async def _estado_cuenta_existente(email: str) -> dict[str, Any]:
    """Indica a OTIC (solo internamente) si el correo corresponde a una cuenta activa, desactivada o archivada."""
    db = get_db()
    cuenta = await db["usuarios"].find_one(
        {"email": email},
        {"_id": 1, "nombre": 1, "rol": 1, "activo": 1, "archivado": 1, "oficina_nombre": 1, "administrador_principal": 1},
    )
    if not cuenta:
        return {"existe": False, "estado": "ninguna"}
    if cuenta.get("archivado"):
        estado = "archivada"
    elif cuenta.get("activo") is False:
        estado = "desactivada"
    else:
        estado = "activa"
    return {
        "existe": True,
        "estado": estado,
        "usuario_id": str(cuenta["_id"]),
        "nombre": cuenta.get("nombre", ""),
        "rol": cuenta.get("rol", "usuario"),
        "oficina_nombre": cuenta.get("oficina_nombre", ""),
        "es_principal": es_admin_principal(cuenta),
    }


def _publica(doc: dict[str, Any]) -> dict[str, Any]:
    return {
        "id": str(doc["_id"]),
        "tipo": doc.get("tipo", "cuenta_nueva"),
        "dni": doc.get("dni", ""),
        "celular": doc.get("celular", ""),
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
        "es_spam": bool(doc.get("es_spam", False)),
        "correo_enviado": bool(doc.get("correo_enviado", False)),
        "verificacion_inventario": doc.get("verificacion_inventario") or {"encontrado": False, "equipos": 0, "oficinas": []},
        "cuenta_existente": doc.get("cuenta_existente") or {"existe": False, "estado": "ninguna"},
        "creado_en": doc.get("creado_en"),
        "atendido_en": doc.get("atendido_en"),
        "atendido_por_nombre": doc.get("atendido_por_nombre"),
        "usuario_creado_id": str(doc["usuario_creado_id"]) if doc.get("usuario_creado_id") else None,
        "motivo_rechazo": doc.get("motivo_rechazo"),
    }


def _respuesta_publica_neutra() -> dict[str, Any]:
    """Respuesta neutra para el formulario publico: nunca revela si una cuenta existe o no."""
    return {
        "recibida": True,
        "mensaje": "Recibimos tu solicitud. OTIC verificará tus datos antes de atenderla.",
    }


async def crear_solicitud(datos: dict[str, Any], *, ip: str | None = None) -> dict[str, Any]:
    db = get_db()

    # 1. Honeypot anti-bot: si un bot llena el campo oculto, se descarta silenciosamente
    if normalizar_texto(datos.get("sitio_web") or ""):
        return _respuesta_publica_neutra()

    tipo = datos.get("tipo") if datos.get("tipo") in TIPOS_SOLICITUD else "cuenta_nueva"
    celular = re.sub(r"\D+", "", str(datos.get("celular") or ""))
    nombre = normalizar_texto(datos.get("nombre") or "")
    email = normalizar_texto(datos.get("email") or "").lower()
    cargo = normalizar_texto(datos.get("cargo") or "")
    empresa = normalizar_texto(datos.get("empresa") or "")
    oficina_texto = normalizar_texto(datos.get("oficina_nombre") or "")

    if len(celular) != 9:
        raise Validacion("Ingresa un número de celular válido de 9 dígitos.")
    if not nombre or len(nombre) < 3:
        raise Validacion("Ingresa tu nombre completo.")
    if not email or not usuario_service.EMAIL_RE.match(email):
        raise Validacion("Ingresa un correo electrónico válido.")
    if tipo == "cuenta_nueva":
        if not cargo or len(cargo) < 2:
            raise Validacion("Indica tu cargo.")
        if not empresa or len(empresa) < 2:
            raise Validacion("Indica tu empresa o entidad.")
    if not datos.get("oficina_id") and len(oficina_texto) < 2:
        raise Validacion("Selecciona tu zona y oficina.")

    # 2. Proteccion anti-spam por IP (maximo 6 solicitudes por hora desde la misma IP)
    if ip:
        hace_una_hora = utcnow() - timedelta(hours=1)
        recientes_ip = await db["solicitudes_cuenta"].count_documents(
            {"ip": ip, "creado_en": {"$gte": hace_una_hora}}
        )
        if recientes_ip >= MAX_SOLICITUDES_IP_POR_HORA:
            raise Validacion("Se alcanzó el límite temporal de solicitudes desde tu conexión. Intenta más tarde.")

    # 3. Evita duplicados pendientes silenciosamente (sin revelar si ya existe cuenta/solicitud)
    existente_pendiente = await db["solicitudes_cuenta"].find_one(
        {"email": email, "tipo": tipo, "estado": "pendiente"}
    )
    if existente_pendiente:
        return _respuesta_publica_neutra()

    oficina_id: ObjectId | None = None
    zona_id: ObjectId | None = None
    zona_nombre = ""
    oficina_nombre = oficina_texto
    if datos.get("zona_id"):
        zid = id_requerido(datos["zona_id"], "zona")
        zdoc = await db["zonas"].find_one({"_id": zid}, {"nombre": 1})
        if zdoc:
            zona_id = zdoc["_id"]
            zona_nombre = zdoc.get("nombre", "")
    if datos.get("oficina_id"):
        oid = id_requerido(datos["oficina_id"], "oficina")
        oficina = await db["oficinas"].find_one({"_id": oid, "activa": True})
        if oficina:
            oficina_id = oficina["_id"]
            oficina_nombre = oficina.get("nombre", oficina_nombre)
            zona_id = oficina.get("zona_id") or zona_id
            if zona_id and not zona_nombre:
                zona = await db["zonas"].find_one({"_id": zona_id}, {"nombre": 1})
                zona_nombre = (zona or {}).get("nombre", "")

    # 4. Cruce automatico interno (solo visible para OTIC, nunca expuesto en la respuesta publica)
    verif_inventario = await _verificar_en_inventario(nombre)
    cuenta_existente = await _estado_cuenta_existente(email)

    documento = {
        "tipo": tipo,
        "celular": celular,
        "nombre": nombre,
        "email": email,
        "cargo": cargo,
        "empresa": empresa,
        "oficina_id": oficina_id,
        "oficina_nombre": oficina_nombre,
        "zona_id": zona_id,
        "zona_nombre": zona_nombre,
        "observacion": "",
        "estado": "pendiente",
        "es_spam": False,
        "correo_enviado": False,
        "verificacion_inventario": verif_inventario,
        "cuenta_existente": cuenta_existente,
        "creado_en": utcnow(),
        "ip": ip,
    }
    res = await db["solicitudes_cuenta"].insert_one(documento)
    documento["_id"] = res.inserted_id

    etiqueta_tipo = "cambio de contraseña" if tipo == "restablecer_password" else "cuenta nueva"
    extra_inv = " · Coincide con inventario" if verif_inventario["encontrado"] else ""

    # Notifica por campana en tiempo real a administradores y tecnicos con permiso de editar usuarios
    candidatos = await db["usuarios"].find(
        {"activo": True, "rol": {"$in": [ROL_ADMIN, ROL_TECNICO]}},
        {"_id": 1, "rol": 1, "permisos": 1},
    ).to_list(None)
    for persona in candidatos:
        if persona.get("rol") == ROL_ADMIN or tiene_permiso(persona, "usuarios.editar"):
            await notificaciones_service.crear(
                persona["_id"],
                f"Solicitud de {etiqueta_tipo}",
                f"{nombre} ({email}) solicitó {etiqueta_tipo}{extra_inv}.",
                tipo="info",
                enlace="/panel/usuarios?pestana=solicitudes",
            )

    # Envio de correo interno SMTP a OTIC (si esta activo en Configuracion -> Notificaciones)
    notif = await config_service.seccion("notificaciones")
    destino = str(notif.get("correo_destino") or "").strip()
    if notif.get("email_activo") and destino:
        institucion = (await config_service.seccion("institucion")).get("nombre") or "Municipalidad"
        inv_texto = (
            f"SÍ ({verif_inventario['equipos']} equipo(s) en {', '.join(verif_inventario['oficinas']) or 'inventario'})"
            if verif_inventario["encontrado"]
            else "No encontrado en inventario"
        )
        cuerpo = (
            f"Se recibió una solicitud de {etiqueta_tipo} en la Mesa de Ayuda TI ({institucion}):\n\n"
            f"- Tipo: {etiqueta_tipo}\n"
            f"- Celular: {celular}\n"
            f"- Nombre: {nombre}\n"
            f"- Correo: {email}\n"
            f"- Cargo: {cargo or 'No especificado'}\n"
            f"- Empresa / Entidad: {empresa or 'No especificada'}\n"
            f"- Zona / Oficina: {f'{zona_nombre} · ' if zona_nombre else ''}{oficina_nombre or 'No especificada'}\n"
            f"- Verificación en inventario: {inv_texto}\n"
            f"- Estado previo de cuenta: {cuenta_existente['estado']}\n\n"
            "Verifica la identidad del solicitante en Panel TI -> Usuarios -> Solicitudes de cuenta antes de aprobar."
        )
        enviado = await correo_service.enviar_correo(
            para=destino,
            asunto=f"Solicitud de {etiqueta_tipo}: {nombre}",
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
        resumen=f"Solicitud de {etiqueta_tipo} de {nombre} ({email})",
        ip=ip,
    )
    # Respuesta publica neutra: no filtra detalles internos de inventario ni existencia de cuentas
    return _respuesta_publica_neutra()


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
    # Refresca el estado de cuenta existente para pendientes por si cambio recientemente
    salida = []
    for d in docs:
        if d.get("estado") == "pendiente":
            d["cuenta_existente"] = await _estado_cuenta_existente(d.get("email", ""))
        salida.append(_publica(d))
    return {
        "items": salida,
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
        raise NoEncontrado("La solicitud no existe.")
    if solicitud.get("estado") != "pendiente":
        raise Conflicto("Esta solicitud ya fue atendida anteriormente.")

    tipo = solicitud.get("tipo", "cuenta_nueva")
    password = str(datos.get("password") or "").strip() or _generar_password_temporal()
    nombre = normalizar_texto(datos.get("nombre") or solicitud.get("nombre") or "")
    email = normalizar_texto(datos.get("email") or solicitud.get("email") or "").lower()

    if tipo == "restablecer_password":
        cuenta = await db["usuarios"].find_one({"email": email})
        if not cuenta:
            raise NoEncontrado("No existe una cuenta registrada con ese correo para restablecer la clave.")
        if cuenta.get("archivado") or cuenta.get("activo") is False:
            raise Conflicto(
                "Esa cuenta está desactivada o archivada (usuario temporal/dado de baja). Si volvió a ingresar, crea una cuenta nueva."
            )
        if es_admin_principal(cuenta):
            raise Prohibido("La cuenta principal no puede restablecerse desde solicitudes públicas.")
        await usuario_service.restablecer_password(cuenta["_id"], password, usuario=actor)
        nuevo_id = cuenta["_id"]
        usuario_resultado = usuario_service.publico(cuenta)
        asunto_correo = "Tu contraseña de Mesa de Ayuda TI fue restablecida"
        accion_resumen = f"Contraseña restablecida para {cuenta.get('nombre', nombre)} ({email})"
    else:
        existente = await db["usuarios"].find_one({"email": email})
        if existente:
            if existente.get("archivado") or existente.get("activo") is False:
                raise Conflicto(
                    "Ese correo pertenece a una cuenta archivada o desactivada. Usa un correo nuevo o reactiva la cuenta desde el directorio si corresponde a la misma persona."
                )
            raise Conflicto("Ya existe una cuenta activa con ese correo.")
        cargo = normalizar_texto(datos.get("cargo") or solicitud.get("cargo") or "")
        oficina_id = datos.get("oficina_id") or (str(solicitud["oficina_id"]) if solicitud.get("oficina_id") else None)
        zona_id = datos.get("zona_id") or (str(solicitud["zona_id"]) if solicitud.get("zona_id") else None)
        usuario_resultado = await usuario_service.crear(
            {
                "nombre": nombre,
                "email": email,
                "cargo": cargo,
                "telefono": solicitud.get("celular") or None,
                "rol": ROL_USUARIO,
                "password": password,
                "oficina_id": oficina_id,
                "zona_id": zona_id,
                "activo": True,
            },
            usuario=actor,
        )
        nuevo_id = usuario_resultado.get("id")
        asunto_correo = "Tu cuenta de Mesa de Ayuda TI está lista"
        accion_resumen = f"Cuenta creada para {nombre} ({email})"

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
            asunto=f"{asunto_correo} — {institucion}",
            cuerpo_texto=(
                f"Hola {nombre},\n\n"
                f"OTIC atendió tu solicitud en la Mesa de Ayuda TI ({institucion}).\n\n"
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
        resumen=accion_resumen,
    )
    return {
        "solicitud": _publica(actualizada or solicitud),
        "usuario": usuario_resultado,
        "password_temporal": password,
        "correo_enviado": correo_enviado,
    }


async def rechazar(
    solicitud_id: ObjectId, motivo: str, *, actor: dict[str, Any], es_spam: bool = False
) -> dict[str, Any]:
    db = get_db()
    solicitud = await db["solicitudes_cuenta"].find_one({"_id": solicitud_id})
    if not solicitud:
        raise NoEncontrado("La solicitud no existe.")
    if solicitud.get("estado") != "pendiente":
        raise Conflicto("Esta solicitud ya fue atendida anteriormente.")

    motivo_limpio = normalizar_texto(motivo or "") or ("Marcada como spam / datos falsos" if es_spam else "")
    await db["solicitudes_cuenta"].update_one(
        {"_id": solicitud_id},
        {
            "$set": {
                "estado": "rechazada",
                "es_spam": bool(es_spam),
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
        resumen=f"Solicitud {'marcada como spam' if es_spam else 'rechazada'}: {solicitud.get('nombre', '')}",
    )
    return _publica(actualizada or solicitud)
