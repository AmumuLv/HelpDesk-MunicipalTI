"""Autorización adicional para ampliar la visibilidad de un artículo reservado."""
from __future__ import annotations

import hmac
import re
from secrets import token_hex
from typing import Any

from bson import ObjectId
from redis.exceptions import RedisError

from app.core.audit import registrar
from app.core.config import settings
from app.core.db import get_db, get_redis
from app.core.errors import DemasiadasPeticiones, DependenciaNoDisponible, Prohibido, Validacion
from app.core.time import utcnow
from app.domain.permissions import es_admin_principal

_CLAVE = "pin_visibilidad_kb"
_INTENTOS = 5
_VENTANA_SEGUNDOS = 15 * 60


def _resumen(pin: str, version: str) -> str:
    mensaje = f"{_CLAVE}:{version}:{pin}".encode()
    return hmac.digest(settings.secret_key.encode(), mensaje, "sha256").hex()


def _formato_pin(pin: str) -> bool:
    return re.fullmatch(r"[0-9]{4}", pin) is not None


async def configurar(pin: str, *, usuario: dict[str, Any]) -> None:
    if not es_admin_principal(usuario):
        raise Prohibido("Solo el administrador principal puede configurar el PIN.")
    if not _formato_pin(pin):
        raise Validacion("El PIN debe tener cuatro dígitos.")
    version = token_hex(16)
    await get_db().config_seguridad.update_one(
        {"_id": _CLAVE},
        {"$set": {"version": version, "resumen": _resumen(pin, version), "actualizado_en": utcnow()}},
        upsert=True,
    )
    await registrar("kb.pin.configurar", usuario_id=usuario["_id"], usuario_nombre=usuario.get("nombre", ""),
                    rol=usuario["rol"], entidad="configuracion", resumen="PIN de publicación de artículos actualizado")


async def exigir(pin: str | None, articulo_id: ObjectId, *, usuario: dict[str, Any]) -> None:
    if pin is None or not _formato_pin(pin):
        raise Prohibido("Ingresa el PIN de cuatro dígitos para publicar el artículo reservado.")
    configuracion = await get_db().config_seguridad.find_one({"_id": _CLAVE})
    if not configuracion:
        raise Prohibido("El administrador principal debe configurar el PIN de publicación.")
    version = configuracion["version"]
    clave = f"kb:pin:intentos:{version}"
    try:
        async with get_redis().pipeline(transaction=True) as transaccion:
            intentos, _ = await transaccion.incr(clave).expire(clave, _VENTANA_SEGUNDOS, nx=True).execute()
    except RedisError as exc:
        raise DependenciaNoDisponible("No se puede verificar el PIN en este momento.") from exc
    if intentos > _INTENTOS:
        raise DemasiadasPeticiones("Se alcanzó el límite de intentos del PIN. Vuelve a intentarlo en unos minutos.")
    if not hmac.compare_digest(_resumen(pin, version), configuracion["resumen"]):
        await registrar("kb.visibilidad.denegada", usuario_id=usuario["_id"], usuario_nombre=usuario.get("nombre", ""),
                        rol=usuario["rol"], entidad="articulo", entidad_id=articulo_id, resultado="denegado",
                        resumen="Se rechazó un cambio de visibilidad de un artículo reservado")
        raise Prohibido("El PIN de publicación es incorrecto.")
