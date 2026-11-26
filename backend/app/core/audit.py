"""Registro de auditoria append-only.

Ninguna pantalla modifica la coleccion ``auditoria``: solo existe esta funcion
y las escrituras de negocio que la llaman.
"""

from __future__ import annotations

import base64
import binascii
import json
import logging
import re
from datetime import date, datetime, timedelta
from typing import Any

from bson import ObjectId
from bson.errors import InvalidId
from pymongo.asynchronous.client_session import AsyncClientSession

from app.core.db import get_db
from app.core.time import business_start_of_day, to_utc, utcnow
from app.core.errors import Validacion

logger = logging.getLogger(__name__)

# Acciones relevantes registradas obligatoriamente
ACCIONES = {
    'inventario.anual': 'Registro de inventario anual',
    'inventario.anual.eliminar': 'Eliminación de versión anual',
    "auth.login": "Inicio de sesion",
    "auth.logout": "Cierre de sesion",
    "auth.login_fallido": "Intento de acceso fallido",
    "auth.bloqueo": "Cuenta bloqueada por intentos",
    "auth.refresh_concurrente": "Renovación simultánea entre pestañas",
    "auth.refresh_reutilizado": "Reutilización de un token de sesión ya rotado",
    "usuario.crear": "Creacion de usuario",
    "usuario.editar": "Edicion de usuario",
    "usuario.desactivar": "Desactivacion de usuario",
    "usuario.reactivar": "Reactivacion de usuario",
    "usuario.password": "Cambio de contrasena",
    "zona.crear": "Creacion de zona",
    "zona.editar": "Edicion de zona",
    "zona.eliminar": "Eliminacion de zona",
    "oficina.crear": "Creacion de oficina",
    "oficina.editar": "Edicion de oficina",
    "oficina.eliminar": "Eliminacion de oficina",
    "activo.crear": "Alta de equipo",
    "activo.editar": "Edicion de equipo",
    "activo.eliminar": "Baja de equipo",
    "activo.masivo": "Cambio masivo de equipos",
    "activo.campo_estado": "Cambio de estado de campo",
    "activo.opciones_avanzadas": "Opciones avanzadas",
    "activo.componente": "Cambio de componente interno",
    "activo.responsable": "Cambio de responsable",
    "conjunto.crear": "Alta de conjunto",
    "conjunto.editar": "Edicion de conjunto",
    "importacion.subir": "Carga de archivo de importacion",
    "importacion.confirmar": "Importacion confirmada",
    "importacion.deshacer": "Deshacer importacion",
    "campana.crear": "Creacion de campana de inventario",
    "campana.cerrar": "Cierre de campana de inventario",
    "campana.item": "Actualizacion de campana",
    "ticket.crear": "Creacion de ticket",
    "ticket.actualizar": "Actualizacion de ticket",
    "ticket.asignar": "Asignacion de ticket",
    "ticket.estado": "Cambio de estado de ticket",
    "ticket.cerrar": "Cierre de ticket",
    "ticket.reabrir": "Reapertura de ticket",
    "ticket.eliminar": "Eliminacion de ticket",
    "ticket.chat": "Mensaje en el chat del ticket",
    "ticket.nota": "Nota interna",
    "ticket.adjunto": "Adjunto en ticket",
    "ticket.encuesta": "Valoracion de atencion",
    "kb.crear": "Creacion de articulo",
    "kb.editar": "Edicion de articulo",
    "kb.pin.configurar": "Configuración del PIN de publicación de guías",
    "kb.visibilidad.denegada": "Publicación de artículo reservado rechazada",
    "kb.eliminar": "Eliminacion de articulo",
    "config.actualizar": "Cambio de configuracion",
    "permiso.cambiar": "Cambio de permiso delegable",
    "ia.preferencia": "Cambio de preferencia de recomendaciones IA",
    "ia.global": "Cambio del interruptor global de IA",
    "ia.aplicar": "Aplicacion de sugerencia de IA",
    "ia.descartar": "Descarte de sugerencia de IA",
    "ia.consulta": "Consulta al asistente de analisis",
    "exportacion.pdf": "Exportacion PDF",
    "exportacion.excel": "Exportacion Excel/CSV",
    "demo.cargar": "Carga de datos de demostracion",
}

# El chat y las notas conservan su historial en el ticket. La auditoría central
# destaca cambios de negocio y seguridad, sin duplicar la actividad cotidiana.
ACCIONES_COTIDIANAS = {
    "auth.login", "auth.logout", "ticket.chat", "ticket.nota", "ticket.adjunto",
    "ticket.encuesta", "ia.consulta", "ia.preferencia", "ia.descartar",
    "exportacion.pdf", "exportacion.excel",
}
RESULTADOS_ALERTA = ["error", "fallido", "denegado", "bloqueado"]


def accion_legible(accion: str, entidad: str = "") -> str:
    if entidad == "respuesta_rapida":
        return {"kb.crear": "Creación de respuesta rápida", "kb.editar": "Edición de respuesta rápida", "kb.eliminar": "Eliminación de respuesta rápida"}.get(accion, ACCIONES.get(accion, accion))
    return ACCIONES.get(accion, accion)


def consulta_movimientos(*, desde: date | None = None, hasta: date | None = None,
                         accion: str | None = None, entidad: str | None = None,
                         usuario_id: Any = None, resultado: str | None = None) -> dict[str, Any]:
    if desde and hasta and hasta < desde:
        raise Validacion("La fecha final debe ser igual o posterior a la inicial.")
    consulta: dict[str, Any] = {}
    if not accion:
        consulta["$or"] = [
            {"accion": {"$nin": sorted(ACCIONES_COTIDIANAS)}},
            {"resultado": {"$in": RESULTADOS_ALERTA}},
        ]
    for campo, valor in (("accion", accion), ("entidad", entidad), ("usuario_id", usuario_id), ("resultado", resultado)):
        if valor:
            consulta[campo] = valor
    rango = {}
    if desde:
        rango["$gte"] = business_start_of_day(desde)
    if hasta:
        rango["$lt"] = business_start_of_day(hasta + timedelta(days=1))
    if rango:
        consulta["fecha"] = rango
    return consulta


SESIONES = {"auth.login", "auth.logout", "auth.login_fallido", "auth.bloqueo", "auth.refresh_reutilizado"}
ORDEN_AUDITORIA = [("fecha", -1), ("_id", -1)]
_PRIVADAS = re.compile(
    r"password|contrase(?:ñ|n)a|passwd|secret|secreto|token|csrf|cookie|authorization|"
    r"api[_. -]?key|clave|encryption|credencial|email|correo|tel[eé]fono|celular|"
    r"(?:^|[_. -])(?:ip|dni|ruc|ua|user_agent)(?:$|[_. -])|"
    r"apellido|direcci[oó]n|domicilio",
    re.IGNORECASE,
)
_VALORES_PRIVADOS = re.compile(
    r"\$argon2[^\s]*|\$2[aby]\$[^\s]*|"
    r"\beyJ[\w-]+\.eyJ[\w-]+\.[\w-]+|\b(?:gsk_|ghp_|github_pat_|sk-)[\w-]+|"
    r"\bAIza[\w-]{30,}|[\w.+-]+@[\w.-]+\.[a-z]{2,}|"
    r"\b(?:\d{1,3}\.){3}\d{1,3}\b|"
    r"(?:contrase(?:ñ|n)a|password|token|clave|api[_. -]?key|secret)\s*[:=]\s*[^\s,;]+",
    re.IGNORECASE,
)
CAMPOS_VISIBLES = {
    "fecha", "accion", "accion_texto", "usuario_id", "usuario_nombre", "rol", "entidad",
    "entidad_id", "resultado", "resumen", "antes", "despues", "contexto",
}


def minimizar(valor: Any) -> Any:
    if isinstance(valor, dict):
        return {k: minimizar(v) for k, v in valor.items() if not _PRIVADAS.search(k)}
    if isinstance(valor, (list, tuple)):
        return [minimizar(v) for v in valor]
    if isinstance(valor, str):
        return _VALORES_PRIVADOS.sub("[dato reservado]", valor)
    return valor


def movimiento_visible(documento: dict[str, Any]) -> dict[str, Any]:
    """Oculta también datos sensibles en registros anteriores sin modificarlos."""
    salida = minimizar({k: documento[k] for k in CAMPOS_VISIBLES if k in documento})
    if salida.get("accion") in SESIONES or salida.get("rol") == "usuario":
        salida["usuario_nombre"] = ""
    salida["usuario_nombre"] = salida.get("usuario_nombre") or (
        f"Cuenta {salida['usuario_id']}" if salida.get("usuario_id") else "Cuenta no identificada"
    )
    return salida


def codificar_cursor(documento: dict[str, Any]) -> str:
    datos = [to_utc(documento["fecha"]).isoformat(), str(documento["_id"])]
    return base64.urlsafe_b64encode(json.dumps(datos, separators=(",", ":")).encode()).decode().rstrip("=")


def despues_de_cursor(consulta: dict[str, Any], cursor: str | None) -> dict[str, Any]:
    if cursor is None:
        return consulta
    try:
        if not re.fullmatch(r"[A-Za-z0-9_-]{1,180}", cursor):
            raise ValueError
        fecha, id_texto = json.loads(base64.urlsafe_b64decode(cursor + "=" * (-len(cursor) % 4)))
        fecha = datetime.fromisoformat(fecha)
        if fecha.tzinfo is None or not isinstance(id_texto, str) or not ObjectId.is_valid(id_texto):
            raise ValueError
        oid = ObjectId(id_texto)
    except (ValueError, TypeError, InvalidId, binascii.Error, UnicodeDecodeError) as error:
        raise Validacion("El cursor de auditoría no es válido.") from error
    despues = {"$or": [{"fecha": {"$lt": fecha}}, {"fecha": fecha, "_id": {"$lt": oid}}]}
    return {"$and": [consulta, despues]} if consulta else despues


async def registrar(
    accion: str,
    *,
    usuario_id: Any = None,
    usuario_nombre: str = "",
    rol: str = "",
    entidad: str = "",
    entidad_id: Any = None,
    resultado: str = "ok",
    resumen: str = "",
    antes: Any = None,
    despues: Any = None,
    contexto: dict[str, Any] | None = None,
    ip: str | None = None,
    user_agent: str | None = None,
    session: AsyncClientSession | None = None,
) -> None:
    """Escribe la auditoria dentro de la sesion cuando una operacion es transaccional."""
    if not rol and usuario_id:
        try:
            persona = await get_db()['usuarios'].find_one({'_id': usuario_id}, {'rol': 1}, session=session)
            rol = (persona or {}).get('rol', '')
        except Exception:
            if session is not None:
                raise
            return
    if not rol and accion in {"auth.login_fallido", "auth.bloqueo"}:
        rol = "anonimo"
    if rol not in {"administrador", "tecnico", "usuario", "sistema", "anonimo"}:
        return
    if accion in ACCIONES_COTIDIANAS - SESIONES and resultado not in RESULTADOS_ALERTA:
        return
    if antes is not None and despues is not None and antes == despues and resultado == 'ok':
        return
    if entidad == "usuario":
        # Identificar la cuenta por entidad_id. Los datos de contacto y perfil pertenecen a su ficha.
        campos_personales = {"nombre", "nombre_busqueda", "cargo", "foto", "anexo"}
        antes = {k: v for k, v in antes.items() if k not in campos_personales} if isinstance(antes, dict) else antes
        despues = {k: v for k, v in despues.items() if k not in campos_personales} if isinstance(despues, dict) else despues
        if accion not in SESIONES:
            resumen = accion_legible(accion, entidad)
    if entidad == "ticket":
        campos_libres = {"cuerpo", "mensaje", "descripcion", "observaciones", "motivo", "comentario"}
        antes = {k: v for k, v in antes.items() if k not in campos_libres} if isinstance(antes, dict) else antes
        despues = {k: v for k, v in despues.items() if k not in campos_libres} if isinstance(despues, dict) else despues
        if contexto:
            contexto = {k: v for k, v in contexto.items() if k not in campos_libres}
    documento = {
        "fecha": utcnow(),
        "accion": accion,
        "accion_texto": accion_legible(accion, entidad),
        "usuario_id": usuario_id,
        "usuario_nombre": "" if accion in SESIONES or rol == "usuario" else minimizar(usuario_nombre),
        "rol": rol,
        "entidad": entidad,
        "entidad_id": str(entidad_id) if entidad_id is not None else None,
        "resultado": resultado,
        "resumen": minimizar(resumen),
        "antes": minimizar(antes),
        "despues": minimizar(despues),
        "contexto": minimizar(contexto or {}),
    }
    if session is not None:
        await get_db()["auditoria"].insert_one(documento, session=session)
        return
    try:
        await get_db()["auditoria"].insert_one(documento)
    except Exception as exc:  # pragma: no cover
        logger.error("No se pudo escribir la auditoria (%s): %s", accion, type(exc).__name__)


async def diff_antes_despues(
    antes: dict[str, Any] | None, despues: dict[str, Any] | None, *, omitir: set[str] | None = None
) -> tuple[dict[str, Any], dict[str, Any]]:
    """Devuelve solo los campos que cambiaron, para auditoria legible."""
    omitir = omitir or set()
    anterior = {k: v for k, v in (antes or {}).items() if k not in omitir}
    nuevo = {k: v for k, v in (despues or {}).items() if k not in omitir}
    cambios_antes: dict[str, Any] = {}
    cambios_despues: dict[str, Any] = {}
    for campo in set(anterior) | set(nuevo):
        valor_antes = anterior.get(campo)
        valor_despues = nuevo.get(campo)
        if valor_antes != valor_despues:
            cambios_antes[campo] = valor_antes
            cambios_despues[campo] = valor_despues
    return cambios_antes, cambios_despues
