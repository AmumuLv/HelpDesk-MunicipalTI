"""Hashing de contrasenas (argon2id), JWT de vida corta y proteccion CSRF."""

from __future__ import annotations

import asyncio
import base64
import hashlib
import hmac
import os
import secrets
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime, timedelta
from typing import Any

import jwt
from argon2 import PasswordHasher
from argon2.exceptions import InvalidHashError, VerificationError, VerifyMismatchError

from app.core.config import settings
from app.core.errors import NoAutorizado, Validacion
from app.core.time import utcnow

ALGORITMO_PWD = "argon2id"
ALGORITMO_JWT = "HS256"

_hasher = PasswordHasher(
    time_cost=settings.argon2_time_cost,
    memory_cost=settings.argon2_memory_cost,
    parallelism=settings.argon2_parallelism,
)

# Argon2 abre `parallelism` hilos internos por operacion. Sin tope, un pico de
# logins simultaneos multiplica esos hilos hasta dejar al bucle de eventos sin
# CPU y la API entera deja de responder aunque el hashing este en hilos. El
# grupo acotado permite pocas operaciones a la vez (el resto espera en cola)
# para conservar nucleos libres para el resto del servicio.
_TOPE_CONCURRENCIA_ARGON2 = max(1, (os.cpu_count() or 2) // 4)
_grupo_argon2 = ThreadPoolExecutor(max_workers=_TOPE_CONCURRENCIA_ARGON2, thread_name_prefix="argon2")


def en_hilo_argon2(funcion, *args: Any):
    """Corre hashing Argon2 en un grupo acotado de hilos (awaitable)."""
    return asyncio.get_running_loop().run_in_executor(_grupo_argon2, funcion, *args)


# ── Contrasenas ──────────────────────────────────────────────
def validar_politica_password(password: str) -> str:
    if not password or len(password) < 8:
        raise Validacion("La contraseña debe tener al menos 8 caracteres, una mayúscula y un número.")
    if not any(c.isupper() for c in password):
        raise Validacion("La contraseña debe incluir al menos una letra mayúscula.")
    if not any(c.isdigit() for c in password):
        raise Validacion("La contraseña debe incluir al menos un número.")
    return password


def hash_password(password: str) -> str:
    validar_politica_password(password)
    return _hasher.hash(password)


def verify_password(password: str, hash_guardado: str | None) -> bool:
    if not hash_guardado:
        return False
    try:
        return _hasher.verify(hash_guardado, password)
    except (VerifyMismatchError, VerificationError, InvalidHashError):
        return False


def necesita_rehash(hash_guardado: str) -> bool:
    try:
        return _hasher.check_needs_rehash(hash_guardado)
    except InvalidHashError:
        return True


# Hash falso de una cadena aleatoria (parametros identicos a los del hasher).
# Se verifica contra el cuando el correo no existe, para que ese camino cueste
# lo mismo que comparar la contrasena de una cuenta real: sin esto, el tiempo
# de respuesta delata que el correo no esta registrado.
HASH_SOMBRA = (
    "$argon2id$v=19$m=65536,t=3,p=4$GJshqDXkguFitNyOYNYvsg"
    "$lQhC3GgfKgj4W11PePLt6p3lZL+okfjJ22lfgZyeJ/U"
)
if _hasher.check_needs_rehash(HASH_SOMBRA):
    HASH_SOMBRA = _hasher.hash(secrets.token_urlsafe(32))


# ── Tokens ───────────────────────────────────────────────────
TOKEN_ACCESO = "access"
TOKEN_REFRESH = "refresh"


def _clave() -> str:
    return settings.secret_key


def crear_access_token(
    *,
    usuario_id: str,
    rol: str,
    session_id: str,
    extra: dict[str, Any] | None = None,
) -> tuple[str, datetime]:
    ahora = utcnow()
    expira = ahora + timedelta(minutes=settings.jwt_access_ttl_minutes)
    payload: dict[str, Any] = {
        "sub": usuario_id,
        "rol": rol,
        "sid": session_id,
        "tipo": TOKEN_ACCESO,
        "iat": int(ahora.timestamp()),
        "exp": int(expira.timestamp()),
        "jti": secrets.token_urlsafe(12),
    }
    if extra:
        payload.update(extra)
    return jwt.encode(payload, _clave(), algorithm=ALGORITMO_JWT), expira


def crear_refresh_token(
    *, usuario_id: str, session_id: str, emitido: datetime | None = None,
    vence: datetime | None = None, nonce: str | None = None,
) -> tuple[str, datetime]:
    ahora = emitido or utcnow()
    expira = vence or ahora + timedelta(days=settings.jwt_refresh_ttl_days)
    payload = {
        "sub": usuario_id,
        "sid": session_id,
        "tipo": TOKEN_REFRESH,
        "iat": int(ahora.timestamp()),
        "exp": int(expira.timestamp()),
        "jti": nonce or secrets.token_urlsafe(16),
    }
    return jwt.encode(payload, _clave(), algorithm=ALGORITMO_JWT), expira


def decodificar_token(token: str, *, tipo: str | None = None) -> dict[str, Any]:
    try:
        payload = jwt.decode(token, _clave(), algorithms=[ALGORITMO_JWT])
    except jwt.ExpiredSignatureError as exc:
        raise NoAutorizado("La sesion expiro. Ingresa nuevamente.", codigo="token_expirado") from exc
    except jwt.InvalidTokenError as exc:
        raise NoAutorizado("Sesion no valida. Ingresa nuevamente.") from exc
    if tipo and payload.get("tipo") != tipo:
        raise NoAutorizado("Tipo de token incorrecto.")
    return payload


# ── Cookies y CSRF (doble envio) ─────────────────────────────
def cookie_nombre_refresh() -> str:
    return "ma_refresh"


def cookie_nombre_csrf() -> str:
    return "ma_csrf"


def cookie_refresh_params() -> dict[str, Any]:
    return {
        "httponly": True,
        "secure": settings.cookie_secure,
        "samesite": settings.cookie_samesite,
        "path": "/",
        "max_age": settings.jwt_refresh_ttl_days * 24 * 3600,
    }


def cookie_csrf_params() -> dict[str, Any]:
    # Legible por JavaScript a proposito: es la mitad del patron de doble envio.
    return {
        "httponly": False,
        "secure": settings.cookie_secure,
        "samesite": settings.cookie_samesite,
        "path": "/",
        "max_age": settings.jwt_refresh_ttl_days * 24 * 3600,
    }


def generar_csrf() -> str:
    return secrets.token_urlsafe(32)


def verificar_csrf(recibido: str | None, esperado: str | None) -> bool:
    if not recibido or not esperado:
        return False
    return hmac.compare_digest(recibido.encode("utf-8"), esperado.encode("utf-8"))


def hash_token(token: str) -> str:
    """Huella del refresh token para guardarlo sin el valor en claro."""
    return hashlib.sha256(token.encode("utf-8")).hexdigest()


def token_aleatorio(bytes_entrada: int = 32) -> str:
    return secrets.token_urlsafe(bytes_entrada)


def huella(valor: str) -> str:
    digest = hashlib.sha256(valor.encode("utf-8")).digest()
    return base64.urlsafe_b64encode(digest).decode("ascii").rstrip("=")


# ── Cifrado de secretos (licencias) ──────────────────────────
def cifrar(valor: str) -> str | None:
    """Cifra con Fernet. Si no hay clave configurada, no se guarda nada."""
    if not valor:
        return None
    clave = settings.license_encryption_key
    if not clave:
        raise Validacion(
            "No hay clave de cifrado configurada (LICENSE_ENCRYPTION_KEY). "
            "No se pueden guardar claves de licencia."
        )
    from cryptography.fernet import Fernet

    material = hashlib.sha256(clave.encode("utf-8")).digest()
    return Fernet(base64.urlsafe_b64encode(material)).encrypt(valor.encode("utf-8")).decode("ascii")


def descifrar(valor_cifrado: str | None) -> str | None:
    if not valor_cifrado:
        return None
    clave = settings.license_encryption_key
    if not clave:
        return None
    from cryptography.fernet import Fernet, InvalidToken

    material = hashlib.sha256(clave.encode("utf-8")).digest()
    try:
        return Fernet(base64.urlsafe_b64encode(material)).decrypt(
            valor_cifrado.encode("ascii")
        ).decode("utf-8")
    except InvalidToken:
        return None


__all__ = [
    "hash_password",
    "verify_password",
    "en_hilo_argon2",
    "necesita_rehash",
    "crear_access_token",
    "crear_refresh_token",
    "decodificar_token",
    "cookie_nombre_refresh",
    "cookie_nombre_csrf",
    "cookie_refresh_params",
    "cookie_csrf_params",
    "generar_csrf",
    "verificar_csrf",
    "hash_token",
    "token_aleatorio",
    "cifrar",
    "descifrar",
    "utcnow",
    "datetime",
]