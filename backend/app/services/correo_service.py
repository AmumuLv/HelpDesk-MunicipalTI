"""Envio opcional de correos SMTP para avisos internos de OTIC y solicitudes de cuenta."""

from __future__ import annotations

import base64
import hashlib
import logging
import smtplib
import ssl
from email.message import EmailMessage
from email.utils import formataddr
from typing import Any

from cryptography.fernet import Fernet, InvalidToken
from starlette.concurrency import run_in_threadpool

from app.core.config import settings
from app.core.errors import Validacion
from app.services import config_service

logger = logging.getLogger(__name__)


def _fernet_smtp() -> Fernet:
    base = (settings.license_encryption_key or settings.secret_key or "").strip()
    material = hashlib.sha256(f"smtp:{base}".encode("utf-8")).digest()
    return Fernet(base64.urlsafe_b64encode(material))


def _cifrar_smtp(valor: str) -> str:
    return _fernet_smtp().encrypt(valor.encode("utf-8")).decode("ascii")


def _descifrar_smtp(valor_cifrado: str | None) -> str:
    if not valor_cifrado:
        return ""
    try:
        return _fernet_smtp().decrypt(valor_cifrado.encode("ascii")).decode("utf-8")
    except (InvalidToken, ValueError):
        return ""


def sanear_notificaciones(notif: dict[str, Any] | None) -> dict[str, Any]:
    """Oculta la contrasena SMTP cifrada antes de devolver la configuracion a la API."""
    datos = dict(notif or {})
    cifrada = datos.pop("smtp_password_cifrada", None)
    datos.pop("smtp_password", None)
    datos["smtp_password_configurada"] = bool(cifrada)
    return datos


def preparar_notificaciones_para_guardar(cambios: dict[str, Any]) -> dict[str, Any]:
    """Cifra la contrasena SMTP cuando el administrador ingresa una nueva."""
    salida = dict(cambios)
    clave_plana = salida.pop("smtp_password", None)
    if clave_plana is not None:
        limpia = str(clave_plana).strip()
        if limpia:
            salida["smtp_password_cifrada"] = _cifrar_smtp(limpia)
    return salida


def _enviar_sync(
    *,
    host: str,
    puerto: int,
    usuario: str,
    password: str,
    usar_tls: bool,
    remitente_nombre: str,
    para: str,
    asunto: str,
    cuerpo_texto: str,
    responder_a: str | None = None,
) -> None:
    mensaje = EmailMessage()
    mensaje["Subject"] = asunto
    mensaje["From"] = formataddr((remitente_nombre or "Mesa de Ayuda TI — OTIC", usuario))
    mensaje["To"] = para
    if responder_a:
        mensaje["Reply-To"] = responder_a
    mensaje.set_content(cuerpo_texto, charset="utf-8")

    contexto = ssl.create_default_context()
    if puerto == 465:
        with smtplib.SMTP_SSL(host, puerto, timeout=15, context=contexto) as servidor:
            servidor.login(usuario, password)
            servidor.send_message(mensaje)
    else:
        with smtplib.SMTP(host, puerto, timeout=15) as servidor:
            servidor.ehlo()
            if usar_tls:
                servidor.starttls(context=contexto)
                servidor.ehlo()
            if usuario and password:
                servidor.login(usuario, password)
            servidor.send_message(mensaje)


async def _datos_smtp() -> dict[str, Any] | None:
    notif = await config_service.seccion("notificaciones")
    if not notif.get("email_activo"):
        return None
    host = str(notif.get("smtp_host") or "").strip()
    usuario = str(notif.get("smtp_usuario") or "").strip()
    password = _descifrar_smtp(notif.get("smtp_password_cifrada"))
    puerto = int(notif.get("smtp_puerto") or 587)
    usar_tls = bool(notif.get("smtp_tls", True))
    remitente_nombre = str(notif.get("smtp_remitente_nombre") or "Mesa de Ayuda TI — OTIC").strip()
    destino = str(notif.get("correo_destino") or "").strip()
    if not host or not usuario or not password:
        return None
    return {
        "host": host,
        "puerto": puerto,
        "usuario": usuario,
        "password": password,
        "usar_tls": usar_tls,
        "remitente_nombre": remitente_nombre,
        "destino": destino,
    }


async def enviar_correo(
    *,
    para: str,
    asunto: str,
    cuerpo_texto: str,
    responder_a: str | None = None,
    estricto: bool = False,
) -> bool:
    """Envia un correo usando el SMTP interno configurado. Devuelve True si se envio."""
    cfg = await _datos_smtp()
    if not cfg:
        if estricto:
            raise Validacion(
                "Activa el envío de correos y completa servidor SMTP, usuario y contraseña de aplicación antes de probar."
            )
        return False
    destino = (para or "").strip()
    if not destino:
        if estricto:
            raise Validacion("Configura un correo destino de OTIC antes de probar el envío.")
        return False
    try:
        await run_in_threadpool(
            _enviar_sync,
            host=cfg["host"],
            puerto=cfg["puerto"],
            usuario=cfg["usuario"],
            password=cfg["password"],
            usar_tls=cfg["usar_tls"],
            remitente_nombre=cfg["remitente_nombre"],
            para=destino,
            asunto=asunto,
            cuerpo_texto=cuerpo_texto,
            responder_a=responder_a,
        )
        return True
    except Exception as exc:
        logger.warning("No se pudo enviar correo SMTP a %s: %s", destino, exc)
        if estricto:
            raise Validacion(f"No se pudo enviar el correo de prueba: {exc}") from exc
        return False


async def probar_envio() -> dict[str, Any]:
    notif = await config_service.seccion("notificaciones")
    destino = str(notif.get("correo_destino") or "").strip()
    if not destino:
        raise Validacion("Ingresa primero el correo destino de OTIC y guarda la configuración.")
    institucion = (await config_service.seccion("institucion")).get("nombre") or "Municipalidad"
    await enviar_correo(
        para=destino,
        asunto=f"Prueba de correo interno — Mesa de Ayuda TI ({institucion})",
        cuerpo_texto=(
            f"Este es un correo de prueba de la Mesa de Ayuda TI ({institucion}).\n\n"
            "El envío interno para solicitudes de cuenta de OTIC está funcionando correctamente.\n"
            "Este correo de envío nunca se muestra en la pantalla pública de inicio de sesión."
        ),
        estricto=True,
    )
    return {"ok": True, "destino": destino}
