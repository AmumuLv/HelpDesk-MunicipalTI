"""Directorio de usuarios, preferencias de IA y permisos delegables."""

from __future__ import annotations

import re
from datetime import timedelta
import math
from pathlib import Path
from typing import Any

from bson import ObjectId
from pymongo.errors import DuplicateKeyError

from pymongo.asynchronous.client_session import AsyncClientSession
from pymongo.write_concern import WriteConcern

from app.core.audit import registrar
from app.core.config import settings
from app.core.db import agregar, get_db
from app.core.errors import Conflicto, NoEncontrado, Prohibido, Validacion
from app.core.ids import clave, clave_oscura, id_requerido, normalizar_texto
from app.core.security import en_hilo_argon2, hash_password, necesita_rehash, verify_password
from app.core.time import utcnow
from app.domain.constants import ROL_ADMIN, ROL_TECNICO
from app.domain.permissions import CLAVES_PERMISOS, matriz_inicial, es_admin_principal, tiene_permiso
from app.services import config_service, org_service
from starlette.concurrency import run_in_threadpool

EMAIL_RE = re.compile(r"^[^@\s]+@[^@\s]+\.[^@\s]+$")
SIN_ESPACIOS = {"_id", "password_hash", "token_version"}


def exigir_gestion_cuenta(objetivo: dict[str, Any], actor: dict[str, Any], *, permitir_propio: bool = True) -> None:
    """Los permisos delegados nunca autorizan gestionar una cuenta superior."""
    if permitir_propio and objetivo.get("_id") == actor.get("_id"):
        return
    if es_admin_principal(objetivo):
        raise Prohibido("La cuenta principal solo puede modificarla su titular.")
    if actor.get("rol") == ROL_ADMIN:
        return
    if actor.get("rol") == ROL_TECNICO and objetivo.get("rol") == "usuario" and tiene_permiso(actor, "usuarios.editar"):
        return
    raise Prohibido("Un técnico autorizado solo puede gestionar cuentas de usuarios.")


def _version_jerarquia(cuenta: dict[str, Any]) -> dict[str, Any]:
    # Evita editar una cuenta que se elevó de rol después de autorizar la petición.
    return {
        "_id": cuenta["_id"], "rol": cuenta.get("rol", "usuario"),
        "administrador_principal": True if es_admin_principal(cuenta) else {"$ne": True},
    }


def iniciales(nombre: str) -> str:
    partes = [p for p in normalizar_texto(nombre).split(" ") if p]
    if not partes:
        return "?"
    if len(partes) == 1:
        return partes[0][:2].upper()
    return (partes[0][0] + partes[1][0]).upper()


def publico(usuario: dict[str, Any], *, con_preferencias: bool = False) -> dict[str, Any]:
    """Proyeccion segura para la API (nunca incluye hash)."""
    salida = {
        "id": usuario["_id"],
        "nombre": usuario.get("nombre", ""),
        "email": usuario.get("email"),
        "telefono": usuario.get("telefono"),
        "anexo": usuario.get("anexo"),
        "cargo": usuario.get("cargo"),
        "rol": usuario.get("rol", "usuario"),
        "administrador_principal": es_admin_principal(usuario),
        "activo": bool(usuario.get("activo", True)),
        "archivado": bool(usuario.get("archivado", False)),
        "desactivado_en": usuario.get("desactivado_en"),
        "archivado_en": usuario.get("archivado_en"),
        "zona_id": usuario.get("zona_id"),
        "zona_nombre": usuario.get("zona_nombre"),
        "oficina_id": usuario.get("oficina_id"),
        "oficina_nombre": usuario.get("oficina_nombre"),
        "iniciales": iniciales(usuario.get("nombre", "")),
        # Solo el booleano: la foto se pide aparte en `/usuarios/{id}/foto`, para que
        # listar 25 personas no signifique pedir 25 imágenes. Se lee el campo y no el
        # disco —25 comprobaciones de archivo por listado no vale la pena—; el archivo
        # se verifica al servirlo.
        "tiene_foto": bool((usuario.get("foto") or {}).get("nombre")),
        "ultimo_acceso": usuario.get("ultimo_acceso"),
        "creado_en": usuario.get("creado_en"),
    }
    if con_preferencias:
        salida["recomendaciones_ia"] = bool(
            (usuario.get("preferencias") or {}).get("recomendaciones_ia", True)
        )
    return salida


async def _resolucion_ubicacion(datos: dict[str, Any], *, session: AsyncClientSession | None = None) -> tuple[ObjectId | None, ObjectId | None, str | None, str | None]:
    """Devuelve (zona_id, oficina_id, zona_nombre, oficina_nombre) coherentes."""
    db = get_db()
    oficina_id = id_requerido(datos["oficina_id"], "oficina") if datos.get("oficina_id") else None
    zona_id = id_requerido(datos["zona_id"], "zona") if datos.get("zona_id") else None
    if oficina_id:
        oficina = await db["oficinas"].find_one({"_id": oficina_id}, session=session)
        if oficina is None:
            raise NoEncontrado("La oficina indicada no existe.")
        return oficina["zona_id"], oficina_id, oficina.get("zona_nombre"), oficina.get("nombre")
    if zona_id:
        zona = await db["zonas"].find_one({"_id": zona_id}, session=session)
        if zona is None:
            raise NoEncontrado("La zona indicada no existe.")
        return zona_id, None, zona.get("nombre"), None
    return None, None, None, None


async def crear(datos: dict[str, Any], *, usuario: dict[str, Any], es_primer_admin: bool = False, session: AsyncClientSession | None = None) -> dict[str, Any]:
    db = get_db()
    nombre = normalizar_texto(datos.get("nombre"))
    if len(nombre) < 3:
        raise Validacion("El nombre debe tener al menos 3 caracteres.")
    email = normalizar_texto(datos.get("email")).lower() or None
    if email and not EMAIL_RE.match(email):
        raise Validacion("El correo no tiene un formato valido.")
    if email and await db["usuarios"].find_one({"email_normalizado": email}, session=session):
        raise Conflicto("Ya existe una cuenta con ese correo.", detalles={"email": email})

    zona_id, oficina_id, zona_nombre, oficina_nombre = await _resolucion_ubicacion(datos, session=session)
    rol = datos.get("rol", "usuario")
    if rol not in {"usuario", ROL_TECNICO, ROL_ADMIN}:
        raise Validacion("Rol no valido.")
    if rol == ROL_ADMIN and not es_primer_admin:
        if not es_admin_principal(usuario):
            raise Prohibido("Solo el administrador principal puede crear administradores.")
    if usuario.get("rol") == ROL_TECNICO and rol != "usuario":
        raise Prohibido("Un técnico solo puede crear cuentas de usuarios.")

    permisos = matriz_inicial()
    if datos.get("permisos") and usuario.get("rol") != ROL_ADMIN:
        raise Prohibido("Solo un administrador asigna permisos delegables.")
    for clave_permiso, valor in (datos.get("permisos") or {}).items():
        if clave_permiso in CLAVES_PERMISOS:
            permisos[clave_permiso] = bool(valor)

    valor_ia = datos.get("recomendaciones_ia")
    if valor_ia is None:
        valor_ia = await config_service.valor_por_defecto_ia(session=session)

    password = datos.get("password")
    # Argon2 (64 MiB y 3 pasadas) es CPU-pesado: se calcula fuera del bucle de eventos.
    password_hash = await en_hilo_argon2(hash_password, password) if password else None
    doc: dict[str, Any] = {
        "nombre": nombre,
        "nombre_busqueda": clave_oscura(nombre),
        "email": email,
        "email_normalizado": email,
        "telefono": normalizar_texto(datos.get("telefono")) or None,
        "anexo": normalizar_texto(datos.get("anexo")) or None,
        "cargo": normalizar_texto(datos.get("cargo")) or None,
        "rol": rol,
        "administrador_principal": bool(es_primer_admin and rol == ROL_ADMIN),
        "activo": bool(datos.get("activo", True)),
        "archivado": False,
        "desactivado_en": utcnow() if datos.get("activo") is False else None,
        "zona_id": zona_id,
        "zona_nombre": zona_nombre,
        "oficina_id": oficina_id,
        "oficina_nombre": oficina_nombre,
        "preferencias": {"recomendaciones_ia": bool(valor_ia), "idioma": "es-PE"},
        "permisos": permisos,
        "password_hash": password_hash,
        "debe_cambiar_password": bool(password) is False,
        "token_version": 1,
        "creado_en": utcnow(),
        "creado_por": usuario.get("nombre", ""),
        "actualizado_en": utcnow(),
    }
    if password is None:
        doc["debe_cambiar_password"] = True
    try:
        resultado = await db["usuarios"].insert_one(doc, session=session)
    except DuplicateKeyError as exc:
        raise Conflicto("La cuenta o el administrador principal ya existe.") from exc
    doc["_id"] = resultado.inserted_id
    if rol in (ROL_TECNICO, ROL_ADMIN):
        await _asegurar_perfil_tecnico(doc["_id"], session=session)
    await registrar(
        "usuario.crear",
        usuario_id=usuario.get("_id"),
        usuario_nombre=usuario.get("nombre", ""),
        rol=usuario.get("rol", ""),
        entidad="usuario",
        entidad_id=resultado.inserted_id,
        resumen=f"Usuario creado: {nombre} ({rol})",
        despues={"nombre": nombre, "rol": rol, "oficina": oficina_nombre, "email": email},
        session=session,
    )
    return doc


async def _asegurar_perfil_tecnico(usuario_id: ObjectId, *, session: AsyncClientSession | None = None) -> None:
    from app.domain.horario import horario_base
    db = get_db()
    await db["tecnicos_perfil"].update_one(
        {"usuario_id": usuario_id},
        {
            "$setOnInsert": {
                "usuario_id": usuario_id,
                "especialidades": [],
                "categorias": [],
                "zonas_pref": [],
                "capacidad_diaria": 8,
                "horario": horario_base(),
                "activo": True,
                "creado_en": utcnow(),
            }
        },
        upsert=True,
        session=session,
    )


async def actualizar(usuario_id: ObjectId, datos: dict[str, Any], *, usuario: dict[str, Any]) -> dict[str, Any]:
    db = get_db()
    antes = await db["usuarios"].find_one({"_id": usuario_id})
    if antes is None:
        raise NoEncontrado("Usuario no encontrado.")
    campos_gestion = {"rol", "activo", "permisos"}
    if usuario.get("rol") != ROL_ADMIN:
        # Editar el perfil propio no autoriza cambiar el alcance de su oficina.
        campos_gestion.update({"oficina_id", "zona_id"})
    exigir_gestion_cuenta(antes, usuario, permitir_propio=not campos_gestion.intersection(datos))
    if es_admin_principal(antes) and (datos.get("activo") is False or datos.get("rol") not in (None, ROL_ADMIN)):
        raise Prohibido("No se puede desactivar ni cambiar el rol de la cuenta principal.")
    cambios: dict[str, Any] = {}

    if datos.get("nombre"):
        nombre = normalizar_texto(datos["nombre"])
        if len(nombre) < 3:
            raise Validacion("El nombre debe tener al menos 3 caracteres.")
        cambios["nombre"] = nombre
        cambios["nombre_busqueda"] = clave_oscura(nombre)
    if "email" in datos:
        email = normalizar_texto(datos["email"]).lower() or None
        if email and not EMAIL_RE.match(email):
            raise Validacion("El correo no tiene un formato valido.")
        if email and await db["usuarios"].find_one({"email_normalizado": email, "_id": {"$ne": usuario_id}}):
            raise Conflicto("Ya existe una cuenta con ese correo.")
        cambios["email"] = email
        cambios["email_normalizado"] = email
    for campo in ("telefono", "anexo", "cargo"):
        if campo in datos:
            cambios[campo] = normalizar_texto(datos.get(campo)) or None
    if datos.get("rol"):
        nuevo_rol = datos["rol"]
        if nuevo_rol != antes.get("rol"):
            if usuario.get("rol") != ROL_ADMIN:
                raise Prohibido("Solo un administrador puede cambiar roles.")
            if nuevo_rol == ROL_ADMIN and not es_admin_principal(usuario):
                raise Prohibido("Solo el administrador principal puede crear administradores.")
        if antes.get("rol") == ROL_ADMIN and antes.get("activo", True) and nuevo_rol != ROL_ADMIN:
            otros = await db["usuarios"].count_documents(
                {"rol": ROL_ADMIN, "activo": True, "_id": {"$ne": usuario_id}}
            )
            if otros == 0:
                raise Prohibido("Debe quedar al menos un administrador activo.")
        cambios["rol"] = nuevo_rol
    if "activo" in datos:
        activo = bool(datos["activo"])
        if not activo and antes.get("rol") == ROL_ADMIN:
            otros = await db["usuarios"].count_documents(
                {"rol": ROL_ADMIN, "activo": True, "_id": {"$ne": usuario_id}}
            )
            if otros == 0:
                raise Prohibido("Debe quedar al menos un administrador activo.")
        cambios["activo"] = activo
        if activo:
            cambios.update(archivado=False, archivado_en=None, desactivado_en=None)
        elif antes.get("activo", True):
            cambios["desactivado_en"] = utcnow()
            cambios["sesiones_activas"] = []
            cambios["token_version"] = int(antes.get("token_version", 1)) + 1
    if "oficina_id" in datos or "zona_id" in datos:
        zona_id, oficina_id, zona_nombre, oficina_nombre = await _resolucion_ubicacion({
            "oficina_id": datos.get("oficina_id"),
            "zona_id": datos.get("zona_id"),
        })
        cambios.update(
            {
                "zona_id": zona_id,
                "zona_nombre": zona_nombre,
                "oficina_id": oficina_id,
                "oficina_nombre": oficina_nombre,
            }
        )
    if "recomendaciones_ia" in datos and datos["recomendaciones_ia"] is not None:
        cambios["preferencias.recomendaciones_ia"] = bool(datos["recomendaciones_ia"])
    if "permisos" in datos and datos["permisos"] is not None:
        if usuario.get("rol") != ROL_ADMIN:
            raise Prohibido("Solo un administrador cambia permisos delegables.")
        if cambios.get("rol", antes.get("rol")) != ROL_TECNICO:
            raise Validacion("Los permisos adicionales se asignan únicamente a técnicos.")
        permisos = dict(antes.get("permisos") or matriz_inicial())
        for clave_permiso, valor in (datos["permisos"] or {}).items():
            if clave_permiso in CLAVES_PERMISOS:
                permisos[clave_permiso] = bool(valor)
        cambios["permisos"] = permisos
    if not cambios:
        return antes
    cambios["actualizado_en"] = utcnow()
    filtro = _version_jerarquia(antes)
    baja_ti = cambios.get("activo") is False and antes.get("activo", True) and antes.get("rol") in (ROL_ADMIN, ROL_TECNICO)
    if baja_ti:
        from app.services.ticket_service import consulta_listado

        async def comprobar_y_desactivar(session: AsyncClientSession):
            pendientes = await db.tickets.count_documents(
                consulta_listado({"tecnico_id": usuario_id, "solo_abiertos": True}, usuario=None), session=session,
            )
            if pendientes:
                raise Conflicto("Reasigna los tickets abiertos de esta cuenta antes de desactivarla.",
                                detalles={"tickets_abiertos": pendientes})
            return await db.usuarios.update_one(filtro, {"$set": cambios}, session=session)

        async with db.client.start_session() as session:
            resultado = await session.with_transaction(comprobar_y_desactivar,
                write_concern=WriteConcern("majority"), max_commit_time_ms=10_000)
    else:
        resultado = await db["usuarios"].update_one(filtro, {"$set": cambios})
    if not resultado.matched_count:
        raise Conflicto("El rol de la cuenta cambió. Actualiza antes de continuar.")
    if cambios.get("activo") is False:
        from app.services.auth_service import invalidar_todas
        await invalidar_todas(usuario_id)
    if cambios.get("rol") in (ROL_TECNICO, ROL_ADMIN):
        await _asegurar_perfil_tecnico(usuario_id)
    despues = await db["usuarios"].find_one({"_id": usuario_id})

    accion = "usuario.editar"
    if "activo" in cambios and not cambios["activo"]:
        accion = "usuario.desactivar"
    elif "activo" in cambios:
        accion = "usuario.reactivar"
    elif "password_hash" in cambios:
        accion = "usuario.password"
    resumen = f"Usuario actualizado: {despues['nombre']}"
    if "permisos" in cambios:
        accion = "permiso.cambiar"
        resumen = f"Permisos de {despues['nombre']} actualizados"
    if "preferencias.recomendaciones_ia" in cambios:
        accion = "ia.preferencia"
        resumen = (
            f"Recomendaciones IA {'activadas' if cambios['preferencias.recomendaciones_ia'] else 'desactivadas'}"
            f" por {despues['nombre']}"
        )
    await registrar(
        accion,
        usuario_id=usuario.get("_id"),
        usuario_nombre=usuario.get("nombre", ""),
        rol=usuario.get("rol", ""),
        entidad="usuario",
        entidad_id=usuario_id,
        resumen=resumen,
        antes={k: antes.get(k) for k in cambios},
        despues={k: despues.get(k) for k in cambios},
    )
    if 'preferencias.recomendaciones_ia' in cambios:
        from app.services.notificaciones_service import avisar_preferencia_ia
        await avisar_preferencia_ia(usuario_id, cambios['preferencias.recomendaciones_ia'])
    return despues


async def desactivar(usuario_id: ObjectId, *, usuario: dict[str, Any]) -> dict[str, Any]:
    return await actualizar(usuario_id, {"activo": False}, usuario=usuario)


async def listar(
    *,
    zona_id: ObjectId | None = None,
    oficina_id: ObjectId | None = None,
    rol: str | None = None,
    solo_activos: bool = True,
    estado: str | None = None,
    texto: str | None = None,
    pagina: int = 1,
    por_pagina: int = 25,
) -> dict[str, Any]:
    db = get_db()
    consulta: dict[str, Any] = {}
    if estado == "archivados":
        consulta.update(activo=False, archivado=True)
    elif estado == "desactivados":
        consulta.update(activo=False, archivado={"$ne": True})
    elif estado == "activos" or (estado is None and solo_activos):
        consulta["activo"] = True
    if zona_id:
        consulta["zona_id"] = zona_id
    if oficina_id:
        consulta["oficina_id"] = oficina_id
    if rol:
        consulta["rol"] = rol
    if texto:
        termino = re.escape(normalizar_texto(texto))
        consulta["$or"] = [
            {"nombre": {"$regex": termino, "$options": "i"}},
            {"email": {"$regex": termino, "$options": "i"}},
            {"telefono": {"$regex": termino, "$options": "i"}},
            {"anexo": {"$regex": termino, "$options": "i"}},
        ]
        termino_nombre = clave_oscura(texto)
        if termino_nombre:
            consulta["$or"].append({"nombre_busqueda": {"$regex": re.escape(termino_nombre)}})
    total = await db["usuarios"].count_documents(consulta)
    documentos = await (
        db["usuarios"]
        .find(consulta)
        .sort([("creado_en", -1), ("_id", -1)])
        .skip(max(pagina - 1, 0) * por_pagina)
        .limit(por_pagina)
        .to_list(None)
    )
    items = [publico(u, con_preferencias=True) for u in documentos]
    import math

    return {
        "items": items,
        "total": total,
        "pagina": pagina,
        "por_pagina": por_pagina,
        "total_paginas": math.ceil(total / por_pagina) if por_pagina else 0,
    }


async def buscar_para_afectado(
    *, zona_id: ObjectId, texto: str | None = None, limite: int = 20, incluir_inactivos: bool = False
) -> list[dict[str, Any]]:
    """Compañeros de una misma oficina (paso 2 del reporte)."""
    db = get_db()
    consulta: dict[str, Any] = {"zona_id": zona_id, "archivado": {"$ne": True}}
    if not incluir_inactivos:
        consulta["activo"] = True
    if texto:
        # Lo tecleado se escapa: es texto, no una expresion regular. Sin esto,
        # `PC (recepción)` con un parentesis sin cerrar revienta con 500 y con
        # ambos parentesis buscaba «PC recepcion» en silencio.
        termino = re.escape(normalizar_texto(texto))
        consulta["$or"] = [
            {"nombre": {"$regex": termino, "$options": "i"}},
        ]
        if busqueda := clave_oscura(texto):
            consulta["$or"].append({"nombre_busqueda": {"$regex": re.escape(busqueda)}})
    documentos = await (
        db["usuarios"].find(consulta, {"nombre": 1, "oficina_id": 1, "oficina_nombre": 1, "rol": 1, "activo": 1})
        .sort("nombre", 1)
        .limit(limite)
        .to_list(None)
    )
    return [
        {
            "id": d["_id"],
            "nombre": d.get("nombre", ""),
            "iniciales": iniciales(d.get("nombre", "")),
            "oficina_id": d.get("oficina_id"),
            "oficina_nombre": d.get("oficina_nombre"),
            "es_registrado": True,
            "activo": bool(d.get("activo", True)),
        }
        for d in documentos
    ]


async def buscar_global(texto: str, *, limite: int = 20, solo_activos: bool = True) -> list[dict[str, Any]]:
    db = get_db()
    consulta: dict[str, Any] = {}
    if solo_activos:
        consulta["activo"] = True
    if texto:
        # Mismo criterio que en `buscar_para_afectado`: el texto se escapa antes
        # de entrar en `$regex` para que un parentesis o un corchete tecleado no
        # rompa la busqueda global.
        termino = re.escape(normalizar_texto(texto))
        consulta["$or"] = [
            {"nombre": {"$regex": termino, "$options": "i"}},
            {"email": {"$regex": termino, "$options": "i"}},
        ]
        if busqueda := clave_oscura(texto):
            consulta["$or"].append({"nombre_busqueda": {"$regex": re.escape(busqueda)}})
    documentos = await (
        db["usuarios"].find(consulta, {"nombre": 1, "email": 1, "oficina_id": 1, "oficina_nombre": 1, "zona_id": 1, "zona_nombre": 1, "activo": 1, "foto": 1})
        .sort("nombre", 1)
        .limit(limite)
        .to_list(None)
    )
    return [
        {
            "id": d["_id"],
            "nombre": d.get("nombre", ""),
            "iniciales": iniciales(d.get("nombre", "")),
            "email": d.get("email"),
            "oficina_nombre": d.get("oficina_nombre"),
            "zona_nombre": d.get("zona_nombre"),
            "tiene_foto": bool(d.get("foto")),
            "es_registrado": True,
            "activo": bool(d.get("activo", True)),
        }
        for d in documentos
    ]


async def obtener(usuario_id: ObjectId, *, session: AsyncClientSession | None = None) -> dict[str, Any]:
    usuario = await get_db()["usuarios"].find_one({"_id": usuario_id}, session=session)
    if usuario is None:
        raise NoEncontrado("Usuario no encontrado.")
    return usuario


def relaciones_tickets(usuario_id: ObjectId) -> dict[str, dict[str, Any]]:
    return {
        "creados": {"reportante_id": usuario_id},
        "afectado": {"afectado_id": usuario_id, "reporte_para": {"$ne": "oficina"}},
        "terceros": {"reportante_id": usuario_id, "$or": [
            {"reporte_para": "oficina"}, {"afectado_id": {"$ne": usuario_id}},
        ]},
        "asignados": {"tecnico_id": usuario_id},
    }


async def detalle(usuario_id: ObjectId) -> dict[str, Any]:
    db = get_db()
    usuario = await db["usuarios"].find_one({"_id": usuario_id})
    if usuario is None:
        raise NoEncontrado("Usuario no encontrado.")
    salida = publico(usuario, con_preferencias=True)
    salida["id"] = usuario["_id"]

    activos_propios = await (db["activos"].find({"responsable_id": usuario_id, "activo": {"$ne": False}}).to_list(None))
    conjuntos_propios = {a["conjunto_id"] for a in activos_propios if a.get("conjunto_id")}
    async for c in db["conjuntos"].find({"responsable_id": usuario_id, "activo": {"$ne": False}}, {"_id": 1}):
        conjuntos_propios.add(c["_id"])
    ids_propios = {a["_id"] for a in activos_propios}
    hermanos_conjunto = (
        await db["activos"]
        .find(
            {
                "conjunto_id": {"$in": list(conjuntos_propios)},
                "responsable_id": None,
                "activo": {"$ne": False},
                "_id": {"$nin": list(ids_propios)},
            }
        )
        .to_list(None)
        if conjuntos_propios
        else []
    )
    activos = activos_propios + hermanos_conjunto
    from app.services.inventario_service import calcular_completitud

    equipos: list[dict[str, Any]] = []
    for activo in activos:
        completeness = await calcular_completitud(activo)
        equipos.append(
            {
                "id": activo["_id"],
                "nombre": activo.get("nombre_equipo") or activo.get("modelo") or activo.get("marca") or activo.get("tipo"),
                "tipo": activo.get("tipo"),
                "codigo_patrimonial": activo.get("codigo_patrimonial"),
                "estado": activo.get("estado"),
                "oficina_nombre": activo.get("oficina_nombre"),
                "conjunto_nombre": activo.get("conjunto_nombre"),
                "completitud": completeness["porcentaje"],
                "opciones_avanzadas": bool(activo.get("opciones_avanzadas")),
            }
        )
    salida["equipos_responsable"] = equipos
    salida["historial_responsabilidad"] = await db["historial_responsables"].find(
        {"responsable_id": usuario_id}, {"_id": 0}
    ).sort("fecha", -1).limit(50).to_list(None)

    from app.domain.constants import ESTADOS_CERRADOS

    vigentes = {"eliminado": {"$ne": True}}
    relaciones = relaciones_tickets(usuario_id)
    consulta_tickets = {**vigentes, "$or": [relaciones["creados"], relaciones["afectado"]]}
    from app.core.serializacion import normalizar
    salida["tickets_recientes"] = normalizar(await db["tickets"].find(
        consulta_tickets,
        {"codigo": 1, "asunto": 1, "estado": 1, "prioridad": 1, "creado_en": 1, "reportante_id": 1, "afectado_id": 1},
    ).sort("creado_en", -1).limit(20).to_list(None))
    for campo in ("creados", "afectado", "terceros"):
        salida[f"tickets_{campo}"] = await db["tickets"].count_documents({**vigentes, **relaciones[campo]})
    salida["tickets_activos"] = await db["tickets"].count_documents(
        {**vigentes, **relaciones["afectado"], "estado": {"$nin": list(ESTADOS_CERRADOS)}}
    )
    estadisticas = await agregar(
        "tickets",
        [
            {"$match": {**vigentes, **relaciones["afectado"], "satisfaccion": {"$gte": 1, "$lte": 5}}},
            {"$group": {"_id": "$satisfaccion", "total": {"$sum": 1}}},
        ],
    )
    if estadisticas:
        salida["satisfaccion_promedio"] = round(
            sum(f["_id"] * f["total"] for f in estadisticas) / sum(f["total"] for f in estadisticas), 2
        )
    from app.services import horario_service

    salida["horario"] = await horario_service.obtener_horario(usuario_id)
    salida["carga_actual"] = await db["tickets"].count_documents(
        {**vigentes, **relaciones["asignados"], "estado": {"$nin": list(ESTADOS_CERRADOS)}}
    )
    salida["tickets_resueltos"] = await db["tickets"].count_documents(
        {**vigentes, **relaciones["asignados"], "estado": {"$in": list(ESTADOS_CERRADOS)}}
    )
    perfil = await db["tecnicos_perfil"].find_one({"usuario_id": usuario_id}) or {}
    salida["especiales"] = perfil.get("especialidades", []) or []
    salida["permisos"] = {k: bool(v) for k, v in (usuario.get("permisos") or {}).items()}
    return salida


async def consulta_historial_usuario(
    usuario_id: ObjectId, *, relacion: str = "todos",
    activo_id: ObjectId | None = None, conjunto_id: ObjectId | None = None,
) -> dict[str, Any]:
    await obtener(usuario_id)
    relaciones = relaciones_tickets(usuario_id)
    from app.services.historial_inventario_service import inventario_persona, consulta_conjunto
    equipos, conjuntos = await inventario_persona(usuario_id)
    patrimonio = [{'activo_id': {'$in': [e['_id'] for e in equipos]}}]
    for conjunto in conjuntos:
        patrimonio.append(await consulta_conjunto(conjunto['_id']))
    consulta = relaciones.get(relacion) or {'$or': [*relaciones.values(), *patrimonio]}
    if activo_id:
        if activo_id not in {e['_id'] for e in equipos}:
            raise Validacion('El equipo no pertenece a esta persona.')
        consulta = {'activo_id': activo_id}
    if conjunto_id:
        if conjunto_id not in {c['_id'] for c in conjuntos}:
            raise Validacion('El conjunto no pertenece a esta persona.')
        conjunto_consulta = await consulta_conjunto(conjunto_id)
        consulta = {'$and': [consulta, conjunto_consulta]} if activo_id else conjunto_consulta
    return consulta


async def tickets_de_usuario(
    usuario_id: ObjectId, *, relacion: str = "todos", estado: str | None = None, pagina: int = 1, por_pagina: int = 10,
    activo_id: ObjectId | None = None, conjunto_id: ObjectId | None = None
) -> dict[str, Any]:
    """Historial completo y paginado, incluyendo el trabajo asignado al personal TI."""
    db = get_db()
    consulta = await consulta_historial_usuario(usuario_id, relacion=relacion, activo_id=activo_id, conjunto_id=conjunto_id)
    consulta['eliminado'] = {'$ne': True}
    if estado:
        if estado not in {'nuevo', 'en_progreso', 'en_espera', 'resuelto', 'cerrado'}:
            raise Validacion('El estado del ticket no es válido.')
        consulta['estado'] = {'$in': ['cerrado', 'resuelto']} if estado in {'cerrado', 'resuelto'} else estado
    total = await db["tickets"].count_documents(consulta)
    paginas = math.ceil(total / por_pagina)
    pagina = min(pagina, max(1, paginas))
    documentos = await db["tickets"].find(consulta).sort([("creado_en", -1), ("_id", -1)]).skip((pagina - 1) * por_pagina).limit(por_pagina).to_list(None)
    equipos_ids = [ticket["activo_id"] for ticket in documentos if ticket.get("activo_id")]
    equipos = {equipo["_id"]: equipo for equipo in await db["activos"].find(
        {"_id": {"$in": equipos_ids}},
        {"nombre_equipo": 1, "tipo": 1, "marca": 1, "modelo": 1, "codigo_patrimonial": 1},
    ).to_list(None)} if equipos_ids else {}
    for ticket in documentos:
        equipo = equipos.get(ticket.get("activo_id"), {})
        ticket["activo_nombre"] = ticket.get("activo_nombre") or equipo.get("nombre_equipo") or equipo.get("modelo") or equipo.get("marca") or ticket.get("activo_no_identificado")
        ticket["activo_tipo"] = ticket.get("activo_tipo") or equipo.get("tipo")
        ticket["activo_codigo_patrimonial"] = equipo.get("codigo_patrimonial")
    from app.services.ticket_service import resumenes
    return {"items": await resumenes(documentos), "total": total, "pagina": pagina,
            "por_pagina": por_pagina, "total_paginas": paginas}


async def opciones_historial(usuario_id):
    await obtener(usuario_id)
    from app.services.historial_inventario_service import inventario_persona, consulta_conjunto
    equipos, conjuntos = await inventario_persona(usuario_id)
    salida = []
    for conjunto in conjuntos:
        consulta = await consulta_conjunto(conjunto['_id'])
        consulta['eliminado'] = {'$ne': True}
        salida.append({'id': str(conjunto['_id']), 'nombre': conjunto.get('nombre', 'Computadora'),
                       'tickets': await get_db().tickets.count_documents(consulta)})
    return {'equipos': [{'id': str(e['_id']), 'nombre': e.get('nombre_equipo') or e.get('tipo', 'Equipo'),
                         'conjunto_id': str(e['conjunto_id']) if e.get('conjunto_id') else None} for e in equipos], 'conjuntos': salida}


async def cambiar_password(usuario_id: ObjectId, password_actual: str, password_nuevo: str) -> None:
    db = get_db()
    usuario = await db["usuarios"].find_one({"_id": usuario_id})
    if usuario is None:
        raise NoEncontrado("Usuario no encontrado.")
    if usuario.get('rol') == 'usuario':
        raise Prohibido('Solicita el cambio de contraseña al equipo TI. El administrador debe restablecerla.')
    if not await en_hilo_argon2(verify_password, password_actual, usuario.get("password_hash")):
        raise Prohibido("La contrasena actual no es correcta.")
    hash_nuevo = await en_hilo_argon2(hash_password, password_nuevo)
    await db["usuarios"].update_one(
        {"_id": usuario_id},
        {
            "$set": {
                "password_hash": hash_nuevo,
                "debe_cambiar_password": False,
                "actualizado_en": utcnow(),
                "token_version": int(usuario.get("token_version", 1)) + 1,
            }
        },
    )
    await db["sesiones"].update_many({"usuario_id": usuario_id, "revocado": False}, {"$set": {"revocado": True}})
    await registrar(
        "usuario.password",
        usuario_id=usuario_id,
        usuario_nombre=usuario.get("nombre", ""),
        rol=usuario.get("rol", ""),
        entidad="usuario",
        entidad_id=usuario_id,
        resumen="Contrasena actualizada por el propio usuario",
    )


async def restablecer_password(
    usuario_id: ObjectId,
    password: str,
    *,
    usuario: dict[str, Any],
) -> None:
    db = get_db()
    objetivo = await db["usuarios"].find_one({"_id": usuario_id})
    if objetivo is None:
        raise NoEncontrado("Usuario no encontrado.")
    exigir_gestion_cuenta(objetivo, usuario, permitir_propio=False)
    hash_nuevo = await en_hilo_argon2(hash_password, password)
    resultado = await db["usuarios"].update_one(
        _version_jerarquia(objetivo),
        {
            "$set": {
                "password_hash": hash_nuevo,
                "debe_cambiar_password": False,
                "actualizado_en": utcnow(),
                "token_version": int(objetivo.get("token_version", 1)) + 1,
            }
        },
    )
    if not resultado.matched_count:
        raise Conflicto("El rol de la cuenta cambió. Actualiza antes de continuar.")
    await db["sesiones"].update_many({"usuario_id": usuario_id, "revocado": False}, {"$set": {"revocado": True}})
    await registrar(
        "usuario.password",
        usuario_id=usuario.get("_id"),
        usuario_nombre=usuario.get("nombre", ""),
        rol=usuario.get("rol", ""),
        entidad="usuario",
        entidad_id=usuario_id,
        resumen=f"Contraseña restablecida por el equipo TI para {objetivo.get('nombre', 'la persona')}",
    )


async def asegurar_password(usuario_id: ObjectId, usuario: dict[str, Any], password: str) -> bool:
    """Rehashea si el algoritmo cambio. Devuelve True si se actualizo."""
    hash_guardado = usuario.get("password_hash")
    if not hash_guardado or not necesita_rehash(hash_guardado):
        return False
    hash_nuevo = await en_hilo_argon2(hash_password, password)
    await get_db()["usuarios"].update_one(
        {"_id": usuario_id}, {"$set": {"password_hash": hash_nuevo, "actualizado_en": utcnow()}}
    )
    return True


async def asegurar_admin_activo() -> None:
    """Valida que exista un administrador activo (arranque guiado)."""
    total = await get_db()["usuarios"].count_documents({"rol": ROL_ADMIN, "activo": True})
    if total == 0:
        raise Prohibido("Todavia no existe un administrador activo.")


async def aplicar_permisos(usuario_id: ObjectId, cambios: dict[str, bool], *, usuario: dict[str, Any]) -> dict[str, Any]:
    if usuario.get("rol") != ROL_ADMIN:
        raise Prohibido("Solo un administrador cambia permisos delegables.")
    db = get_db()
    antes = await db["usuarios"].find_one({"_id": usuario_id})
    if antes is None:
        raise NoEncontrado("Usuario no encontrado.")
    exigir_gestion_cuenta(antes, usuario, permitir_propio=False)
    if antes.get("rol") != ROL_TECNICO:
        raise Validacion("Los permisos adicionales se asignan únicamente a técnicos.")
    permisos = dict(antes.get("permisos") or matriz_inicial())
    aplicados: dict[str, bool] = {}
    for clave_permiso, valor in cambios.items():
        if clave_permiso not in CLAVES_PERMISOS:
            raise Validacion(f"Permiso desconocido: {clave_permiso}")
        permisos[clave_permiso] = bool(valor)
        aplicados[clave_permiso] = bool(valor)
    await db["usuarios"].update_one(
        {"_id": usuario_id}, {"$set": {"permisos": permisos, "actualizado_en": utcnow()}}
    )
    await registrar(
        "permiso.cambiar",
        usuario_id=usuario.get("_id"),
        usuario_nombre=usuario.get("nombre", ""),
        rol=usuario.get("rol", ""),
        entidad="usuario",
        entidad_id=usuario_id,
        resumen=f"Permisos delegables de {antes.get('nombre')}",
        antes={k: (antes.get("permisos") or {}).get(k) for k in aplicados},
        despues=aplicados,
        contexto={"cambios": aplicados},
    )
    return permisos


async def companeros_de_oficina(
    oficina_id: ObjectId, *, excluir_id: ObjectId | None = None, texto: str | None = None
) -> list[dict[str, Any]]:
    db = get_db()
    consulta: dict[str, Any] = {"oficina_id": oficina_id, "activo": True}
    if excluir_id:
        consulta["_id"] = {"$ne": excluir_id}
    if texto:
        termino = re.escape(normalizar_texto(texto))
        consulta["$or"] = [
            {"nombre": {"$regex": termino, "$options": "i"}},
        ]
        if busqueda := clave_oscura(texto):
            consulta["$or"].append({"nombre_busqueda": {"$regex": re.escape(busqueda)}})
    documentos = await (
        db["usuarios"]
        .find(consulta, {"nombre": 1, "cargo": 1, "rol": 1, "foto": 1})
        .sort("nombre", 1)
        .limit(60)
        .to_list(None)
    )
    return [
        {
            "id": d["_id"],
            "nombre": d.get("nombre", ""),
            "iniciales": iniciales(d.get("nombre", "")),
            "cargo": d.get("cargo"),
            "rol": d.get("rol"),
            "tiene_foto": bool((d.get("foto") or {}).get("nombre")),
        }
        for d in documentos
    ]


async def por_oficina(oficina_id: ObjectId, *, solo_activos: bool = True) -> list[dict[str, Any]]:
    db = get_db()
    consulta: dict[str, Any] = {"oficina_id": oficina_id}
    if solo_activos:
        consulta["activo"] = True
    documentos = await (db["usuarios"].find(consulta).sort("nombre", 1).to_list(None))
    return [publico(u, con_preferencias=True) for u in documentos]


async def resolver_solicitante_no_registrado(
    datos: dict[str, Any], *, usuario: dict[str, Any]
) -> tuple[ObjectId | None, dict[str, Any]]:
    """Crea (o reutiliza) un usuario a partir del formulario minimo, o devuelve None.

    Si el formulario pide crear usuario y hay datos suficientes, crea la cuenta.
    Si no, devuelve un descriptor sin persistir: el ticket guarda el nombre.
    """
    if datos.get("crear_usuario") and not tiene_permiso(usuario, "usuarios.editar"):
        raise Prohibido("No tienes permiso para crear cuentas de usuarios.")
    nombre = normalizar_texto(datos.get("nombre"))
    if len(nombre) < 3:
        raise Validacion("Escribe el nombre de la persona afectada (minimo 3 caracteres).")
    db = get_db()
    existente = await db["usuarios"].find_one({"nombre_busqueda": clave_oscura(nombre), "activo": True})
    if existente:
        return existente["_id"], existente
    if not datos.get("crear_usuario"):
        return None, {
            "nombre": nombre,
            "telefono": normalizar_texto(datos.get("telefono")) or None,
            "anexo": normalizar_texto(datos.get("anexo")) or None,
            "zona_id": datos.get("zona_id"),
            "oficina_id": datos.get("oficina_id"),
            "registrado": False,
        }
    nuevo = await crear(datos, usuario=usuario)
    return nuevo["_id"], nuevo


async def recalcular_ubicacion(usuario: dict[str, Any]) -> dict[str, Any]:
    """Completa zona a partir de la oficina (invariante de la jerarquia)."""
    if usuario.get("oficina_id") and not usuario.get("zona_id"):
        oficina = await org_service.obtener_oficina(usuario["oficina_id"])
        return {"zona_id": oficina["zona_id"], "zona_nombre": oficina.get("zona_nombre")}
    return {}


# ══ Foto de perfil ══
#
# Se guarda como archivo junto a los adjuntos, no dentro del documento: una foto
# pesa entre 50 y 500 KB y el documento de usuario se lee en cada lista del sistema.
# El documento solo guarda la referencia.
#
# El contenido se comprueba con la misma funcion que valida los adjuntos, que no se
# fia de la extension ni del `content-type` que declara el navegador, sino de los
# primeros bytes del archivo. Aparte se exige que sea una imagen: para la foto tiene
# que servir `validar()` completo, no solo las imagenes que permite.

MIMES_FOTO = {"image/png", "image/jpeg", "image/webp", "image/gif", "image/bmp"}
MAX_FOTO_BYTES = settings.max_upload_bytes


def ruta_foto(usuario_id: ObjectId, mime: str) -> Path:
    extension = {"image/png": ".png", "image/jpeg": ".jpg", "image/webp": ".webp", "image/gif": ".gif"}.get(mime, ".img")
    return Path(settings.upload_dir) / "fotos" / f"{usuario_id}{extension}"


async def guardar_foto(
    usuario_id: ObjectId,
    contenido: bytes,
    *,
    nombre_original: str,
    mime_declarado: str,
    usuario: dict[str, Any],
) -> dict[str, Any]:
    """Guarda la foto de una cuenta y devuelve la referencia."""
    from app.services import adjuntos_service

    db = get_db()
    objetivo = await db["usuarios"].find_one({"_id": usuario_id})
    if objetivo is None:
        raise NoEncontrado("Usuario no encontrado.")
    exigir_gestion_cuenta(objetivo, usuario)
    if len(contenido) > MAX_FOTO_BYTES:
        raise Validacion(
            f"La foto supera los {settings.max_upload_mb} MB.",
            detalles={"limite_mb": settings.max_upload_mb, "tamano_mb": round(len(contenido) / 1048576, 2)},
        )
    try:
        _, mime = adjuntos_service.validar(nombre_original, mime_declarado, len(contenido), contenido)
    except Validacion:
        raise
    if mime not in MIMES_FOTO:
        raise Validacion(
            "La foto debe ser una imagen.",
            detalles={"formatos": ["JPG", "PNG", "WEBP", "GIF"]},
        )
    if settings.clamav_enabled:
        await adjuntos_service._escanear_con_clamav(contenido)

    from app.services.imagenes_service import optimizar
    contenido, mime = await run_in_threadpool(optimizar, contenido, mime)

    destino = ruta_foto(usuario_id, mime)
    destino.parent.mkdir(parents=True, exist_ok=True)
    from tempfile import NamedTemporaryFile
    temporal = None
    try:
        with NamedTemporaryFile(dir=destino.parent, delete=False) as archivo:
            temporal = Path(archivo.name)
            archivo.write(contenido)
        temporal.replace(destino)
    finally:
        if temporal:
            temporal.unlink(missing_ok=True)
    # Si cambia el formato, el archivo anterior queda suelto en disco.
    for viejo in destino.parent.glob(f"{usuario_id}.*"):
        if viejo != destino:
            viejo.unlink(missing_ok=True)

    await db["usuarios"].update_one(
        {"_id": usuario_id},
        {
            "$set": {
                "foto": {
                    "nombre": destino.name,
                    "mime": mime,
                    "tamano": len(contenido),
                    "actualizado_en": utcnow(),
                },
                "actualizado_en": utcnow(),
            }
        },
    )
    await registrar(
        "usuario.foto",
        usuario_id=usuario.get("_id"),
        usuario_nombre=usuario.get("nombre", ""),
        rol=usuario.get("rol", ""),
        entidad="usuario",
        entidad_id=str(usuario_id),
        resumen=f"Foto de perfil actualizada ({mime}, {len(contenido) // 1024} KB)",
    )
    return {"foto": True, "mime": mime, "tamano": len(contenido)}


async def quitar_foto(usuario_id: ObjectId, *, usuario: dict[str, Any]) -> dict[str, Any]:
    db = get_db()
    documento = await db["usuarios"].find_one({"_id": usuario_id})
    if documento is None:
        raise NoEncontrado("Usuario no encontrado.")
    exigir_gestion_cuenta(documento, usuario)
    for viejo in (Path(settings.upload_dir) / "fotos").glob(f"{usuario_id}.*"):
        viejo.unlink(missing_ok=True)
    await db["usuarios"].update_one({"_id": usuario_id}, {"$unset": {"foto": ""}})
    await registrar(
        "usuario.foto",
        usuario_id=usuario.get("_id"),
        usuario_nombre=usuario.get("nombre", ""),
        rol=usuario.get("rol", ""),
        entidad="usuario",
        entidad_id=str(usuario_id),
        resumen="Foto de perfil quitada",
    )
    return {"foto": False}


def archivo_foto(usuario: dict[str, Any]) -> Path | None:
    """Ruta del archivo de la foto, o None si no hay o ya no está en disco."""
    nombre = (usuario.get("foto") or {}).get("nombre")
    if not nombre:
        return None
    ruta = Path(settings.upload_dir) / "fotos" / nombre
    return ruta if ruta.is_file() else None


async def archivar_desactivados() -> dict[str, int]:
    """Archiva cuentas tras 30 días completos de baja, conservando sus referencias."""
    db = get_db()
    ahora = utcnow()
    # Cuentas antiguas sin fecha: iniciar el plazo hoy, sin adivinar su baja.
    await db.usuarios.update_many(
        {"activo": False, "archivado": {"$ne": True}, "desactivado_en": None},
        {"$set": {"desactivado_en": ahora}},
    )
    candidatos = await db.usuarios.find({
        "activo": False, "archivado": {"$ne": True},
        "administrador_principal": {"$ne": True},
        "desactivado_en": {"$lte": ahora - timedelta(days=30)},
    }).to_list(None)
    total = 0
    for cuenta in candidatos:
        resultado = await db.usuarios.update_one({
            **_version_jerarquia(cuenta), "activo": False, "archivado": {"$ne": True},
            "desactivado_en": cuenta["desactivado_en"],
        }, {"$set": {"archivado": True, "archivado_en": ahora, "actualizado_en": ahora}})
        if resultado.modified_count:
            total += 1
            await registrar("usuario.archivar", usuario_nombre="Sistema", rol="sistema",
                            entidad="usuario", entidad_id=cuenta["_id"],
                            resumen=f"Cuenta archivada tras 30 días de baja: {cuenta.get('nombre', '')}")
    return {"archivados": total}


async def transferir_administrador_principal(
    actual_id: ObjectId,
    nuevo_admin_id: ObjectId,
    password_actual: str,
    *,
    desactivar_anterior: bool = False,
) -> dict[str, Any]:
    """Transfiere de forma ordenada la titularidad de Administrador Principal a otro administrador activo."""
    from app.core.db import get_client

    db = get_db()
    actual = await db["usuarios"].find_one({"_id": actual_id})
    if not actual or not es_admin_principal(actual):
        raise Prohibido("Solo el Administrador Principal actual puede transferir la titularidad.")
    if actual_id == nuevo_admin_id:
        raise Validacion("Elige a otro administrador activo para recibir la titularidad.")

    valido = await en_hilo_argon2(verify_password, password_actual, actual.get("password_hash") or "")
    if not valido:
        raise Prohibido("La contraseña actual es incorrecta.")

    nuevo = await db["usuarios"].find_one({"_id": nuevo_admin_id})
    if not nuevo or nuevo.get("activo") is False or nuevo.get("archivado"):
        raise Validacion("La cuenta seleccionada debe estar activa y no archivada.")
    if nuevo.get("rol") != ROL_ADMIN:
        raise Validacion("Solo una cuenta con rol Administrador puede recibir la titularidad principal.")

    ahora = utcnow()
    cambios_anterior: dict[str, Any] = {
        "administrador_principal": False,
        "actualizado_en": ahora,
    }
    op_anterior: dict[str, Any] = {"$set": cambios_anterior}
    if desactivar_anterior:
        cambios_anterior["activo"] = False
        cambios_anterior["desactivado_en"] = ahora
        op_anterior["$inc"] = {"token_version": 1}

    async with get_client().start_session() as session:
        async with await session.start_transaction():
            await db["usuarios"].update_one({"_id": actual_id}, op_anterior, session=session)
            await db["usuarios"].update_one(
                {"_id": nuevo_admin_id},
                {"$set": {"administrador_principal": True, "actualizado_en": ahora}},
                session=session,
            )
    await registrar(
        "admin_principal.transferir",
        usuario_id=actual_id,
        usuario_nombre=actual.get("nombre", ""),
        rol=actual.get("rol", ""),
        entidad="usuario",
        entidad_id=nuevo_admin_id,
        resumen=f"Titularidad principal transferida de {actual.get('nombre', '')} a {nuevo.get('nombre', '')}",
        contexto={"desactivar_anterior": bool(desactivar_anterior)},
    )
    actualizado = await db["usuarios"].find_one({"_id": nuevo_admin_id})
    return {
        "nuevo_principal": publico(actualizado) if actualizado else None,
        "anterior_desactivado": bool(desactivar_anterior),
    }
