"""Tickets: creacion, bandeja, detalle, transiciones, chat condicionado, notas y SLA.

Regla central (validada en el backend): el chat entre usuario y TI solo existe si el
ticket fue reportado por un usuario. Si lo registro un tecnico o un administrador,
el ticket tiene linea de tiempo y notas internas, sin caja de respuesta para el usuario.
"""

from __future__ import annotations

import math
from copy import deepcopy
import hashlib
import json
import re
from datetime import date, datetime, timedelta
from typing import Any

from bson import ObjectId
from pymongo import ReturnDocument
from pymongo.asynchronous.client_session import AsyncClientSession
from pymongo.write_concern import WriteConcern
from pymongo.errors import DuplicateKeyError

from app.core.audit import registrar
from app.services.presentacion_ticket import titulo_reporte
from app.services.categorias_ticket_service import categoria_reporte, categorias_activas
from app.core.db import agregar, get_db
from app.core.errors import Conflicto, NoEncontrado, Prohibido, Validacion
from app.core.ids import a_id, codigo_ticket, id_requerido, normalizar_texto, nuevo_id
from app.core.time import local_date, utcnow
from app.domain.constants import (
    ESTADO_ASIGNADO_LEGADO,
    ESTADO_CERRADO,
    ESTADO_EN_ESPERA,
    ESTADO_EN_PROGRESO,
    ESTADO_NUEVO,
    ESTADO_RESUELTO_LEGADO,
    ESTADOS_ABIERTOS,
    ESTADOS_CERRADOS,
    ORIGEN_ADMIN,
    ORIGEN_AUTOMATICO,
    ORIGENES_CON_CHAT,
    ORIGEN_TECNICO,
    ORIGEN_USUARIO,
    ORIGEN_USUARIO_TERCERO,
    TRANSICIONES,
    URGENCIA_A_PRIORIDAD,
)
from app.domain.permissions import tiene_permiso
from app.domain.schemas_db import CONTADOR_TICKETS
from app.services import inventario_service, notificaciones_service, sla_service

CAMPOS_VISIBLES_USUARIO = {
    "codigo", "asunto", "descripcion", "estado", "prioridad", "categoria", "origen",
    "zona_nombre", "oficina_nombre", "activo_nombre", "activo_tipo", "conjunto_nombre", "creado_en",
    "actualizado_en", "resuelto_en", "cerrado_en", "nota_resolucion", "veces_reabierto",
    "confianza_ia", "afectado_nombre", "sla", "tiempo_resolucion_min",
}

DIAS_PERIODO = {"7d": 6, "30d": 29, "90d": 89, "mes": None, "anio": None}

# Intentos al asignar un codigo libre si el contador choca con el indice unico
MAX_REINTENTOS_CODIGO = 5


def _identidad_solicitud(datos, usuario, tipo):
    clave = datos.get('_solicitud_id')
    if not clave:
        return None
    identidad = hashlib.sha256(f"{usuario['_id']}:{tipo}:{clave}".encode()).hexdigest()
    contenido = {k: v for k, v in datos.items() if k != '_solicitud_id'}
    huella = hashlib.sha256(json.dumps(contenido, sort_keys=True, default=str).encode()).hexdigest()
    return ObjectId(identidad[:24]), huella


async def _repetido(datos, usuario, tipo):
    identidad = _identidad_solicitud(datos, usuario, tipo)
    if identidad is None:
        return None
    existente = await get_db().tickets.find_one({'_id': identidad[0]})
    if existente and existente.get('solicitud_huella') != identidad[1]:
        raise Conflicto('Este envío ya fue utilizado para otros datos. Inicia un reporte nuevo.')
    return existente


async def _guardar_alta(documento, datos, usuario, tipo, registrar_alta):
    identidad = _identidad_solicitud(datos, usuario, tipo)
    if identidad:
        documento["_id"], documento["solicitud_huella"] = identidad
    else:
        documento["_id"] = ObjectId()
    db = get_db()

    async def escribir(session: AsyncClientSession):
        if documento.get("tecnico_id"):
            await _reservar_asignacion(documento["tecnico_id"], session=session)
        await db.tickets.insert_one(documento, session=session)
        await registrar_alta(session)

    try:
        async with db.client.start_session() as session:
            await session.with_transaction(escribir, write_concern=WriteConcern("majority"), max_commit_time_ms=10_000)
    except DuplicateKeyError:
        repetido = await _repetido(datos, usuario, tipo)
        if repetido is None:
            raise
        return repetido, False
    return documento, True


async def _vincular_adjuntos_de_alta(ticket_id, ids, usuario, *, session: AsyncClientSession):
    if not ids:
        return
    adjuntos = {id_requerido(valor, "adjunto") for valor in ids}
    resultado = await get_db().adjuntos.update_many(
        {"_id": {"$in": list(adjuntos)}, "ticket_id": None, "nota_id": None, "mensaje_id": None,
         "ambito": "ticket", "subido_por": usuario["_id"]},
        {"$set": {"ticket_id": ticket_id}}, session=session,
    )
    if resultado.matched_count != len(adjuntos):
        raise Validacion("Algun adjunto no esta disponible para este ticket.")


def rango_30d() -> tuple[Any, Any]:
    """Ultimos 30 dias en UTC, listo para comparar con ``creado_en``."""
    from app.services.horario_service import fin_utc, inicio_utc

    hoy = local_date()
    return inicio_utc(hoy - timedelta(days=29)), fin_utc(hoy)


def rango(periodo: str | None) -> tuple[Any, Any]:
    from app.core.ids import rango_fechas
    from app.services.horario_service import fin_utc, inicio_utc

    inicio, fin = rango_fechas(periodo, local_date())
    return inicio_utc(inicio), fin_utc(fin)


async def _siguiente_codigo() -> str:
    """Numero consecutivo atomico.

    El incremento se hace con ``find_one_and_update``, que es atomico en
    MongoDB, y si el indice unico detecta una colision (por ejemplo, porque se
    importo un historico con numeros ya usados) se reintenta con el siguiente.
    """
    db = get_db()
    anio = local_date().year
    for _ in range(MAX_REINTENTOS_CODIGO):
        resultado = await db["contadores"].find_one_and_update(
            {"clave": f"{CONTADOR_TICKETS}:{anio}"},
            {"$inc": {"valor": 1}, "$setOnInsert": {"creado": utcnow()}},
            upsert=True,
            return_document=ReturnDocument.AFTER,
        )
        codigo = codigo_ticket(anio, int(resultado["valor"]))
        if await db["tickets"].find_one({"codigo": codigo}, {"_id": 1}) is None:
            return codigo
    raise Conflicto(
        "No se pudo asignar un numero de ticket libre. Revisa el contador de la institucion.",
        codigo="codigo_ticket_agotado",
    )


def usuario_tiene_cuenta_activa(usuario: dict[str, Any] | None) -> bool:
    """Devuelve True si el usuario o trabajador tiene cuenta activa con acceso al sistema."""
    if not usuario:
        return False
    return bool(
        usuario.get("activo")
        and not usuario.get("archivado")
        and usuario.get("email")
        and usuario.get("password_hash")
    )


def tiene_chat(ticket: dict[str, Any]) -> bool:
    """Unico lugar donde se decide si el chat existe a partir del documento del ticket.

    Existe si lo reporto un usuario (para si o para un companero), si un usuario
    con cuenta lo confirmo despues, o si fue registrado por TI para un trabajador
    con cuenta activa (``chat_habilitado``).
    """
    if not ticket.get("conversacion_id"):
        return False
    if ticket.get("origen") in ORIGENES_CON_CHAT:
        return True
    return bool(ticket.get("origen_adopcion") or ticket.get("chat_habilitado"))


async def _resolver_estado_chat(ticket: dict[str, Any]) -> bool:
    """Evalua si el chat esta activo para un ticket, verificando en vivo la cuenta
    del afectado cuando el ticket fue creado por TI."""
    if ticket.get("origen") in ORIGENES_CON_CHAT:
        return tiene_chat(ticket)
    if ticket.get("origen_adopcion"):
        return tiene_chat(ticket)
    afectado_id = ticket.get("afectado_id")
    if not afectado_id:
        return False
    db = get_db()
    afectado = await db["usuarios"].find_one(
        {"_id": afectado_id},
        {"activo": 1, "archivado": 1, "email": 1, "password_hash": 1},
    )
    if not usuario_tiene_cuenta_activa(afectado):
        return False
    # Si la cuenta del afectado esta activa pero el ticket (ej. creado antes de esta
    # regla o antes de activar su cuenta) aun no tenia conversacion_id, la creamos.
    if not ticket.get("conversacion_id") or not ticket.get("chat_habilitado"):
        conversacion_id = ticket.get("conversacion_id") or nuevo_id()
        await db["tickets"].update_one(
            {"_id": ticket["_id"]},
            {"$set": {"conversacion_id": conversacion_id, "chat_habilitado": True}},
        )
        ticket["conversacion_id"] = conversacion_id
        ticket["chat_habilitado"] = True
    return True


async def _registrar_evento(
    ticket: dict[str, Any],
    tipo: str,
    resumen: str,
    *,
    actor: dict[str, Any] | None = None,
    detalle: dict[str, Any] | None = None,
    visible_usuario: bool = False,
    origen_ia: bool = False,
    session: AsyncClientSession | None = None,
) -> None:
    await get_db()["ticket_eventos"].insert_one(
        {
            "ticket_id": ticket["_id"],
            "tipo": tipo,
            "fecha": utcnow(),
            "actor": {
                "id": (actor or {}).get("_id"),
                "nombre": (actor or {}).get("nombre", "Sistema"),
                "rol": (actor or {}).get("rol", "sistema"),
            },
            "resumen": resumen,
            "detalle": detalle or {},
            "visible_usuario": visible_usuario,
            "origen_ia": origen_ia,
        },
        session=session,
    )


# Cómo se escribe cada estado cuando se enseña en el historial.
#
# La base guarda valores con guion bajo —«en_progreso»— porque así se filtran, pero
# eso no es lo que se escribe para que lo lea alguien: se escribe «en progreso».
#
# Solo al mostrar. El registro guardado sigue diciendo exactamente lo que pasó.
TITULOS_ESTADO: dict[str, str] = {
    ESTADO_NUEVO: "nuevo",
    ESTADO_EN_PROGRESO: "en progreso",
    ESTADO_EN_ESPERA: "en espera",
    ESTADO_CERRADO: "cerrado",
}

# Los estados que se retiraron del catálogo siguen necesitando un nombre, pero no
# pueden llevar el de hoy sin mentir.
#
# Traducirlos funciona casi siempre: «Estado: asignado -> en_espera» se lee bien
# como «en progreso → en espera». Pero no siempre. El ticket TKT-2026-000092 tiene
# un evento «en_progreso -> asignado», y el estado al que entraba se llama igual
# que el de salida: al traducir se veía «Estado: en progreso → en progreso», que no
# es un cambio, es un error de pantalla. Peor que el estado viejo, porque el estado
# viejo al menos era verdad.
#
# Así que la traducción se comprueba. Si el estado de salida y el de entrada quedan
# con el mismo nombre, la traducción se descarta para esa línea: se deja el nombre
# de entonces y se marca que ya no está en el catálogo. Traducir casi siempre es
# mejor; traducir cuando el cambio desaparece es peor que no traducir.
NOMBRE_ACTUAL_RETIRADO: dict[str, str] = {
    # «asignado» era el paso previo a «en progreso».
    ESTADO_ASIGNADO_LEGADO: "en progreso",
    # «resuelto» ya no se distingue de «cerrado».
    ESTADO_RESUELTO_LEGADO: "cerrado",
}

MARCA_ESTADO_RETIRADO = " (estado antiguo)"


def _titulo_estado(valor: str) -> str:
    """Cómo se escribe un estado, esté en el catálogo o no."""
    return TITULOS_ESTADO.get(valor) or NOMBRE_ACTUAL_RETIRADO.get(valor, valor)


def _estado_mencionado(fragmento: str) -> str | None:
    """Qué estado nombra este trozo de texto, si nombra alguno.

    Se mira primero el estado más largo: en «Estado: en_progreso» está tanto
    «nuevo» —dentro de «en_progreso» no, pero sí dentro de otras palabras— como
    «en_progreso», y gana el que corresponde.
    """
    for valor in sorted((*TITULOS_ESTADO, *NOMBRE_ACTUAL_RETIRADO), key=len, reverse=True):
        if valor in fragmento:
            return valor
    return None


def _resumen_legible(resumen: str) -> str:
    """Pone los nombres de estado en palabras y con los de hoy.

    También unifica la flecha: las transiciones anteriores se escribieron como
    «->» y las nuevas como «→», y en la misma lista una cosa y la otra se leen como
    que salieron de sitios distintos. Que es lo que eran, pero no ayuda a leer.

    Un estado retirado se muestra con el nombre de hoy **salvo que eso borre el
    cambio**: si el estado del que se sale y al que se llega se llaman igual, la
    línea afirmaría que el ticket no cambió de estado cuando sí cambió. En ese caso
    se deja el nombre de entonces, que es lo que ocurrió, y se marca como antiguo.
    """
    if not resumen:
        return resumen
    resumen = resumen.replace("->", "→")
    antes, flecha, despues = resumen.partition("→")
    if not flecha:
        return _escribir_estados(antes)

    estado_antes = _estado_mencionado(antes)
    estado_despues = _estado_mencionado(despues)
    # Traducir a la letra dejaría «Estado: en progreso → en progreso»: el cambio se
    # vería como que no ocurrió. Se deshace solo en el lado que traía el estado
    # retirado, que es el único que puede haber producido el choque.
    choca = (
        estado_antes is not None
        and estado_despues is not None
        and estado_antes != estado_despues
        and _titulo_estado(estado_antes) == _titulo_estado(estado_despues)
    )
    izquierda = _escribir_estados(antes, conservar_retirado=choca and estado_antes in NOMBRE_ACTUAL_RETIRADO)
    derecha = _escribir_estados(despues, conservar_retirado=choca and estado_despues in NOMBRE_ACTUAL_RETIRADO)
    return f"{izquierda.strip()} → {derecha.strip()}"


def _escribir_estados(fragmento: str, *, conservar_retirado: bool = False) -> str:
    """Pone los estados de un trozo de texto en palabras.

    Con ``conservar_retirado`` se deja el nombre de un estado ya retirado tal como
    estaba y se le añade la marca de que es antiguo, para no perder el cambio.
    """
    texto = fragmento
    for valor, titulo in TITULOS_ESTADO.items():
        if valor in texto:
            texto = texto.replace(valor, titulo)
    for retirado, nombre_actual in NOMBRE_ACTUAL_RETIRADO.items():
        if retirado not in texto:
            continue
        texto = texto.replace(
            retirado,
            retirado + MARCA_ESTADO_RETIRADO if conservar_retirado else nombre_actual,
        )
    return texto


# ── Creacion ─────────────────────────────────────────────────
def _adjuntos_disponibles(adjuntos: list[str] | None, usuario: dict[str, Any], *, nota: bool = False) -> dict:
    ids = list({id_requerido(a, "adjunto") for a in adjuntos or []})
    return {"_id": {"$in": ids}, "ticket_id": None, "mensaje_id": None, "nota_id": None,
            "subido_por": usuario.get("_id"), "ambito": {"$in": ["ticket", "nota", None] if nota else ["ticket", None]}}


async def _verificar_adjuntos_propios(consulta: dict) -> None:
    ids = consulta["_id"]["$in"]
    if ids and await get_db()["adjuntos"].count_documents(consulta) != len(ids):
        raise Prohibido("Algún adjunto no te pertenece o ya está vinculado a otro ticket.")


async def crear_desde_usuario(
    datos: dict[str, Any], *, usuario: dict[str, Any], ip: str | None = None
) -> dict[str, Any]:
    """Paso 1 + Paso 2 del reporte del usuario (2 pasos, lenguaje cotidiano)."""
    db = get_db()
    solicitud_original = deepcopy(datos)
    repetido = await _repetido(solicitud_original, usuario, 'portal')
    if repetido:
        return repetido
    persona = datos.get("persona") or {}
    reporte_para = datos.get('reporte_para') or ('propio' if persona.get('es_para_mi', True) else 'companero')
    if datos.get('reporte_para'):
        persona = {**persona, 'es_para_mi': reporte_para != 'companero'}
        datos = {**datos, 'persona': persona, 'activo_id': None, 'conjunto_id': None,
                 'activo_no_identificado': datos.get('activo_no_identificado') if reporte_para == 'oficina' else None}
    if reporte_para == 'oficina':
        if not usuario.get('oficina_id'):
            raise Validacion('Tu cuenta necesita una oficina asignada para reportar por la oficina.')
        from app.services.historial_inventario_service import tipos_oficina
        tipos = await tipos_oficina(usuario['oficina_id'])
        tipo_oficina = normalizar_texto(datos.get('activo_no_identificado'))
        if tipo_oficina and tipo_oficina not in tipos:
            raise Validacion('Selecciona un tipo de equipo de tu oficina o elige No lo sé.')
        persona = {**persona, 'es_para_mi': True, 'afectado_id': str(usuario['_id'])}
        datos = {**datos, 'persona': persona, 'activo_id': None, 'conjunto_id': None}
    es_para_mi = bool(persona.get("es_para_mi", True))
    afectado_id = a_id(persona.get("afectado_id"))
    solicitante_no_registrado: dict[str, Any] | None = None

    if es_para_mi:
        afectado = await db["usuarios"].find_one({"_id": usuario["_id"]})
        if afectado is None:
            raise NoEncontrado("No se encontro tu cuenta. Ingresa de nuevo.")
    elif afectado_id:
        afectado = await db["usuarios"].find_one({"_id": afectado_id, "activo": True})
        if afectado is None:
            raise NoEncontrado("La persona seleccionada ya no esta disponible.")
    else:
        datos_no_registrados = persona.get("persona_no_registrada") or {}
        nombre = normalizar_texto(datos_no_registrados.get("nombre"))
        if len(nombre) < 3:
            raise Validacion("Escribe el nombre de la persona afectada (minimo 3 caracteres).")
        afectado = None
        solicitante_no_registrado = {
            "nombre": nombre,
            "telefono": normalizar_texto(datos_no_registrados.get("telefono")) or None,
            "anexo": normalizar_texto(datos_no_registrados.get("anexo")) or None,
        }

    if usuario.get('rol') == 'usuario' and not es_para_mi:
        if not afectado or not usuario.get('oficina_id') or afectado.get('oficina_id') != usuario.get('oficina_id'):
            raise Prohibido('Solo puedes reportar para una persona de tu misma oficina.')

    zona_id = afectado.get("zona_id") if afectado else usuario.get("zona_id")
    zona_nombre = afectado.get("zona_nombre") if afectado else usuario.get("zona_nombre")
    oficina_id = afectado.get("oficina_id") if afectado else usuario.get("oficina_id")
    oficina_nombre = afectado.get("oficina_nombre") if afectado else usuario.get("oficina_nombre")

    activo = await _resolver_activo(datos, afectado=afectado, oficina_id=oficina_id, usuario=usuario)
    tipo_problema = normalizar_texto(datos.get("tipo_problema"))
    descripcion = normalizar_texto(datos.get("descripcion")) or None
    if not tipo_problema and not descripcion:
        raise Validacion("Elige un tipo de problema o describe brevemente que pasa.")

    origen = ORIGEN_USUARIO if es_para_mi else ORIGEN_USUARIO_TERCERO
    codigo = await _siguiente_codigo()
    ahora = utcnow()

    conversacion_id = nuevo_id()
    documento: dict[str, Any] = {
        "codigo": codigo,
        "asunto": titulo_reporte(tipo_problema, descripcion),
        "descripcion": descripcion,
        "tipo_problema": tipo_problema or None,
        "reporte_para": reporte_para,
        "estado": ESTADO_NUEVO,
        "prioridad": URGENCIA_A_PRIORIDAD.get(datos.get("urgencia", "puede_esperar"), "media"),
        "urgencia": datos.get("urgencia", "puede_esperar"),
        "origen": origen,
        "conversacion_id": conversacion_id,
        "reportante_id": usuario["_id"],
        "reportante_nombre": usuario.get("nombre"),
        "afectado_id": afectado["_id"] if afectado else None,
        "afectado_nombre": afectado.get("nombre") if afectado else solicitante_no_registrado["nombre"],
        "solicitante_no_registrado": solicitante_no_registrado,
        "zona_id": zona_id,
        "zona_nombre": zona_nombre,
        "oficina_id": oficina_id,
        "oficina_nombre": oficina_nombre,
        "activo_id": activo.get("_id") if activo else None,
        "activo_nombre": _nombre_activo(activo) if activo else normalizar_texto(datos.get("activo_no_identificado")) or None,
        "activo_no_identificado": normalizar_texto(datos.get("activo_no_identificado")) or None,
        "conjunto_id": activo.get("conjunto_id") if activo else a_id(datos.get("conjunto_id")),
        "conjunto_nombre": activo.get("conjunto_nombre") if activo else None,
        "activo_tipo": activo.get("tipo") if activo else None,
        "tecnico_id": None,
        "tecnico_nombre": None,
        "categoria": categoria_reporte(tipo_problema, descripcion or "", await categorias_activas()),
        "veces_reabierto": 0,
        "satisfaccion": None,
        "adjuntos_iniciales": list(datos.get("adjuntos") or []),
        "creado_en": ahora,
        "actualizado_en": ahora,
        "creado_por": usuario.get("nombre", ""),
        "detectado_por_tecnico": False,
    }
    from app.services.vinculo_ticket_service import resolver
    contexto = {**documento, 'activo_id': None, 'conjunto_id': None}
    documento.update(await resolver(contexto, {**datos, 'categoria': documento.get('categoria')}, usuario, creacion=True))
    documento.update(await sla_service.calcular_deadlines(documento["prioridad"], ahora))

    async def registrar_alta(session: AsyncClientSession) -> None:
        await _vincular_adjuntos_de_alta(documento["_id"], datos.get("adjuntos"), usuario, session=session)
        if documento.get("activo_id"):
            actualizado = await db["activos"].update_one(
                {"_id": documento["activo_id"], "activo": {"$ne": False}},
                {"$inc": {"reportes": 1}}, session=session,
            )
            if not actualizado.matched_count:
                raise Conflicto("El equipo cambio antes de registrar el ticket.")
        await _registrar_evento(
            documento,
            "creado",
            f"Ticket reportado por {usuario.get('nombre')}",
            actor=usuario,
            visible_usuario=True,
            detalle={
                "tipo_problema": tipo_problema,
                "urgencia": datos.get("urgencia"),
                "para_un_companero": not es_para_mi,
            },
            session=session,
        )
        await registrar(
            "ticket.crear",
            usuario_id=usuario["_id"],
            usuario_nombre=usuario.get("nombre", ""),
            rol=usuario.get("rol", ""),
            entidad="ticket",
            entidad_id=documento["_id"],
            resumen=f"{codigo} creado por {usuario.get('nombre')}",
            despues={"codigo": codigo, "origen": origen, "prioridad": documento["prioridad"], "zona": zona_nombre},
            ip=ip,
            session=session,
        )

    documento, nuevo = await _guardar_alta(documento, solicitud_original, usuario, "portal", registrar_alta)
    if not nuevo:
        return documento
    documento["tiene_chat"] = True

    from app.services import ia_service

    await ia_service.sugerir_clasificacion(documento, usuario)
    from app.services.resumen_ticket_service import encolar
    await encolar(str(documento['_id']))
    await _avisar_nuevo_ticket(documento)
    await notificaciones_service.publicar_ticket(documento["_id"], "ticket_creado", {"codigo": codigo})
    return documento


async def _avisar_nuevo_ticket(documento: dict[str, Any]) -> None:
    """Avisa a los técnicos de que hay trabajo nuevo.

    Antes, un ticket creado solo publicaba un evento en el canal del websocket y
    no dejaba rastro en ninguna bandeja: si nadie estaba mirando la lista en ese
    momento, el aviso se perdía. En un despliegue con un único administrador que
    crea y atiende todo, además nunca se le notificaba —porque es a la vez quien
    reporta y quien técnico— y la campana quedaba permanentemente vacía.

    Se avisa al técnico asignado si lo hay y, si no, a los técnicos y
    administradores activos, para que alguien lo recoja. A quien lo reportó se le
    excluye: ya sabe que lo ha creado.
    """
    reportante = documento.get("reportante_id")
    destinos: list[ObjectId] = []
    if documento.get("tecnico_id") and documento["tecnico_id"] != reportante:
        destinos.append(documento["tecnico_id"])
    else:
        equipo = await get_db()["usuarios"].find(
            {"_id": {"$ne": reportante}, "activo": {"$ne": False}, "rol": {"$in": ("tecnico", "administrador")}},
            {"_id": 1},
        ).to_list(None)
        destinos.extend(persona["_id"] for persona in equipo)

    asunto = documento.get("asunto") or documento.get("tipo_problema") or "Sin asunto"
    resumen = f"{documento.get('codigo')}: {asunto}"
    for usuario_id in dict.fromkeys(destinos):
        await notificaciones_service.crear(
            usuario_id,
            f"Ticket nuevo {documento.get('codigo')}",
            resumen[:200],
            tipo="asignacion",
            ticket_id=documento["_id"],
        )


async def _resolver_activo(
    datos: dict[str, Any], *, afectado: dict[str, Any] | None, oficina_id: Any, usuario: dict[str, Any]
) -> dict[str, Any] | None:
    db = get_db()
    activo_id = a_id(datos.get("activo_id"))
    if activo_id:
        activo = await db["activos"].find_one({"_id": activo_id, "activo": {"$ne": False}})
        if activo is None:
            raise NoEncontrado("El equipo seleccionado ya no esta disponible.")
        return activo
    conjunto_id = a_id(datos.get("conjunto_id"))
    if conjunto_id and afectado:
        activo = await db["activos"].find_one({"conjunto_id": conjunto_id, "responsable_id": afectado["_id"], "activo": {"$ne": False}})
        if activo:
            return activo
    texto = normalizar_texto(datos.get("activo_no_identificado"))
    if texto:
        # Texto libre: se queda como texto. No se busca en el inventario, porque
        # la coincidencia es sin anclar y un tipo como «CPU» se comería un equipo
        # cualquiera de entre los 6 que coinciden. Quien reporta elige de la lista
        # de sus equipos; si no está en el inventario, no hay equipo, hay un tipo.
        return None
    return None


def _nombre_activo(activo: dict[str, Any]) -> str:
    return (
        activo.get("nombre_equipo")
        or activo.get("conjunto_nombre")
        or " ".join(x for x in [activo.get("marca"), activo.get("modelo")] if x)
        or activo.get("tipo")
        or "Equipo"
    )


async def crear_manual(datos: dict[str, Any], *, usuario: dict[str, Any], ip: str | None = None) -> dict[str, Any]:
    """Registro manual por tecnico o administrador (2 pasos, sin chat)."""
    db = get_db()
    # El formulario actual selecciona personas registradas. Una petición heredada
    # no debe crear cuentas como efecto lateral de un ticket que puede rechazarse.
    if ((datos.get("persona") or {}).get("persona_no_registrada") or {}).get("crear_usuario"):
        if not tiene_permiso(usuario, "usuarios.editar"):
            raise Prohibido("No tienes permiso para crear cuentas de usuarios.")
        raise Validacion("Registra primero a la persona en Usuarios y selecciona su cuenta al crear el ticket.")
    solicitud_original = deepcopy(datos)
    repetido = await _repetido(solicitud_original, usuario, 'manual')
    if repetido:
        return repetido
    persona = datos.get("persona") or {}
    afectado_id = a_id(persona.get("afectado_id"))
    oficina_directa_id = a_id(datos.get("oficina_id"))
    detectado_por_tecnico = bool(persona.get("detectado_por_tec"))
    solicitante_no_registrado: dict[str, Any] | None = None
    oficina_directa = None

    if oficina_directa_id:
        if afectado_id or persona.get("persona_no_registrada"):
            raise Validacion("Selecciona una oficina o una persona como destino de la incidencia.")
        oficina_directa = await oficina_activa_para_ticket(oficina_directa_id)
        afectado = None
    elif afectado_id:
        afectado = await db["usuarios"].find_one({"_id": afectado_id, "activo": True})
        if afectado is None:
            raise NoEncontrado("El usuario seleccionado ya no esta disponible.")
    else:
        datos_no_registrados = persona.get("persona_no_registrada") or {}
        nombre = normalizar_texto(datos_no_registrados.get("nombre"))
        if len(nombre) < 3:
            raise Validacion("Escribe el nombre de la persona afectada (minimo 3 caracteres).")
        afectado = None
        solicitante_no_registrado = {
            "nombre": nombre,
            "telefono": normalizar_texto(datos_no_registrados.get("telefono")) or None,
            "anexo": normalizar_texto(datos_no_registrados.get("anexo")) or None,
        }
    zona_id = afectado.get("zona_id") if afectado else a_id((persona.get("persona_no_registrada") or {}).get("zona_id"))
    zona_nombre = afectado.get("zona_nombre") if afectado else None
    oficina_id = afectado.get("oficina_id") if afectado else a_id((persona.get("persona_no_registrada") or {}).get("oficina_id"))
    oficina_nombre = afectado.get("oficina_nombre") if afectado else None
    if oficina_directa:
        oficina_id, oficina_nombre = oficina_directa["_id"], oficina_directa.get("nombre")
        zona_id, zona_nombre = oficina_directa.get("zona_id"), oficina_directa.get("zona_nombre")
    if (oficina_id or zona_id) and not zona_nombre:
        if oficina_id:
            oficina = await db["oficinas"].find_one({"_id": oficina_id})
            zona_nombre = (oficina or {}).get("zona_nombre")
            zona_id = (oficina or {}).get("zona_id")
        elif zona_id:
            zona = await db["zonas"].find_one({"_id": zona_id})
            zona_nombre = (zona or {}).get("nombre")

    activo = await _resolver_activo_manual(datos, afectado)
    origen = ORIGEN_ADMIN if usuario.get("rol") == "administrador" else ORIGEN_TECNICO
    if datos.get("origen") == ORIGEN_AUTOMATICO:
        origen = ORIGEN_AUTOMATICO
    ahora = utcnow()

    tecnico_elegido = a_id(datos.get("tecnico_id"))
    if datos.get("asignacion") == "sin_asignar":
        if tecnico_elegido:
            raise Validacion("Elige un técnico o marca el ticket como sin asignar.")
        tecnico_id = None
    else:
        tecnico_id = tecnico_elegido or usuario["_id"]
    tecnico = await _tecnico_disponible(tecnico_id) if tecnico_id else {}

    chat_activo = usuario_tiene_cuenta_activa(afectado)

    documento: dict[str, Any] = {
        "asunto": normalizar_texto(datos.get("asunto"))[:200],
        "descripcion": normalizar_texto(datos.get("descripcion")) or None,
        "tipo_problema": None,
        "estado": ESTADO_EN_PROGRESO if tecnico_id and datos.get("iniciar_atencion", True) else ESTADO_NUEVO,
        "prioridad": datos.get("prioridad", "media"),
        "urgencia": None,
        "origen": origen,
        "conversacion_id": nuevo_id() if chat_activo else None,
        "chat_habilitado": chat_activo,
        "reportante_id": usuario["_id"],
        "reportante_nombre": usuario.get("nombre"),
        "afectado_id": afectado["_id"] if afectado else None,
        "afectado_nombre": afectado.get("nombre") if afectado else (solicitante_no_registrado or {}).get("nombre"),
        "solicitante_no_registrado": solicitante_no_registrado,
        **({"reporte_para": "oficina"} if oficina_directa else {}),
        "zona_id": zona_id,
        "zona_nombre": zona_nombre,
        "oficina_id": oficina_id,
        "oficina_nombre": oficina_nombre,
        "activo_id": activo.get("_id") if activo else None,
        "activo_nombre": _nombre_activo(activo) if activo else normalizar_texto(datos.get("activo_no_identificado")) or None,
        "activo_no_identificado": normalizar_texto(datos.get("activo_no_identificado")) or None,
        "conjunto_id": activo.get("conjunto_id") if activo else None,
        "conjunto_nombre": activo.get("conjunto_nombre") if activo else None,
        # El tipo se guarda aunque no haya equipo enlazado. «Es un CPU» es
        # información verdadera y sirve para el triage; inventar un equipo es
        # información falsa y además contaminaría el historial de ese equipo.
        "activo_tipo": (
            activo.get("tipo") if activo else normalizar_texto(datos.get("activo_tipo")) or None
        ),
        "tecnico_id": tecnico_id if tecnico_id else None,
        "tecnico_nombre": tecnico.get("nombre"),
        "categoria": normalizar_texto(datos.get("categoria")) or None,
        "veces_reabierto": 0,
        "satisfaccion": None,
        "adjuntos_iniciales": list(datos.get("adjuntos") or []),
        "creado_en": ahora,
        "actualizado_en": ahora,
        "creado_por": usuario.get("nombre", ""),
        "detectado_por_tecnico": detectado_por_tecnico,
    }
    from app.services.vinculo_ticket_service import resolver
    contexto = {**documento, 'activo_id': None, 'conjunto_id': None}
    documento.update(await resolver(contexto, {**datos, 'categoria': documento.get('categoria')}, usuario, creacion=True))
    categoria_validada = await categorias_activas() if documento.get("categoria") else []
    if documento.get("categoria") in categoria_validada:
        documento.update(categoria_confirmada_ti=documento["categoria"], categoria_confirmada_en=ahora)
    codigo = documento["codigo"] = await _siguiente_codigo()
    documento.update(await sla_service.calcular_deadlines(documento["prioridad"], ahora))
    async def registrar_alta(session: AsyncClientSession) -> None:
        from app.services.ia_service import registrar_decision_categoria

        await _vincular_adjuntos_de_alta(documento["_id"], datos.get("adjuntos"), usuario, session=session)
        await registrar_decision_categoria(datos.get("decision_categoria_ia"), ticket=documento, usuario=usuario, session=session)
        await _registrar_evento(
            documento,
            "creado",
            f"Ticket registrado por {usuario.get('nombre')}",
            actor=usuario,
            visible_usuario=True,
            detalle={
                "detectado_por_tecnico": detectado_por_tecnico,
                "sin_chat": not chat_activo,
                "chat_habilitado": chat_activo,
                "nota": (
                    "Registrado por el equipo TI con chat habilitado (cuenta del usuario activa)."
                    if chat_activo
                    else "Registrado por el equipo TI: sin chat porque la persona afectada no tiene una cuenta activa."
                ),
            },
            session=session,
        )
        await registrar(
            "ticket.crear",
            usuario_id=usuario["_id"],
            usuario_nombre=usuario.get("nombre", ""),
            rol=usuario.get("rol", ""),
            entidad="ticket",
            entidad_id=documento["_id"],
            resumen=f"{codigo} registrado manualmente por {usuario.get('nombre')}",
            despues={"codigo": codigo, "origen": origen, "detectado_por_tecnico": detectado_por_tecnico},
            ip=ip,
            session=session,
        )

    documento, nuevo = await _guardar_alta(documento, solicitud_original, usuario, "manual", registrar_alta)
    if not nuevo:
        return documento
    documento["tiene_chat"] = chat_activo

    # El alta manual la hace el propio equipo TI: si el caso se le asigna a otra
    # persona, esa persona tiene que enterarse. Antes no se le avisaba.
    if tecnico_id and tecnico_id != usuario.get("_id"):
        await notificaciones_service.crear(
            tecnico_id,
            f"Nuevo ticket {documento.get('codigo')}",
            f"{usuario.get('nombre')} te ha asignado el ticket {documento.get('codigo')}: {documento.get('asunto')}",
            tipo="asignacion",
            ticket_id=documento["_id"],
        )
    if afectado and afectado.get("rol") == "usuario" and afectado["_id"] != usuario["_id"]:
        await notificaciones_service.crear(
            afectado["_id"], f"Incidencia registrada: {codigo}",
            "El equipo TI registró una incidencia para ti.", tipo="ticket_creado", ticket_id=documento["_id"],
        )
    await notificaciones_service.publicar_ticket(documento["_id"], "ticket_creado", {"codigo": codigo})
    return documento


async def oficina_activa_para_ticket(oficina_id: ObjectId) -> dict[str, Any]:
    oficina = await get_db().oficinas.find_one({"_id": oficina_id, "activa": {"$ne": False}})
    if not oficina:
        raise NoEncontrado("La oficina seleccionada ya no está disponible.")
    return oficina


async def _resolver_activo_manual(datos: dict[str, Any], afectado: dict[str, Any] | None) -> dict[str, Any] | None:
    """El equipo del alta manual, **solo si se eligió uno de una lista**.

    Antes, si no venía `activo_id`, se cogía el texto escrito y se buscaba en el
    inventario con una coincidencia **sin anclar**, quedándose con el primero que
    salía. Escribir «CPU» —que es un tipo, no un identificador— enganchaba un
    equipo cualquiera: en el inventario había 6 que coinciden, repartidos entre
    MERCADO, PALACIO, PISCINA, SEGURIDAD y COMPLEJO, y se quedaba con uno de
    PALACIO. El ticket pasaba a tener zona, conjunto e historial de fallos de un
    equipo que no era de nadie.

    Peor: los nombres se repiten. «COMPUTADORA N°01 - TECLADO» aparece **52 veces**
    en cinco zonas, así que ni escribiendo el nombre exacto se sabe cuál es. Solo
    el código patrimonial identifica uno —461 de 876 lo tienen, y **ninguno está
    repetido**—, y por eso el equipo se elige de una lista y no se escribe.

    Un equipo que no está en el inventario no es un equipo: es un tipo. Se anota el
    tipo y el caso queda sin equipo enlazado, que es la verdad.
    """
    db = get_db()
    activo_id = a_id(datos.get("activo_id"))
    if activo_id:
        return await db["activos"].find_one({"_id": activo_id, "activo": {"$ne": False}})
    # Sin equipo elegido no se adivina ninguno: ni por texto, ni «el primero de la
    # persona». Quien registra el caso no sabe cuál de los equipos de la persona
    # afectada es, y elegir uno al azar es peor que no elegir ninguno.
    return None


# ── Bandeja ──────────────────────────────────────────────────
def _igual_o_lista(valor):
    return {"$in": valor} if isinstance(valor, list) and len(valor) > 1 else valor[0] if isinstance(valor, list) else valor


def _rango_ticket(consulta, desde, hasta, *, cierre=False):
    if not (desde or hasta):
        return
    rango = {}
    if desde:
        rango["$gte"] = horario_service_inicio(desde)
    if hasta:
        rango["$lte"] = horario_service_fin(hasta)
    condicion = {"creado_en": rango}
    if cierre:
        condicion = {"$and": [
            {"estado": {"$in": list(ESTADOS_CERRADOS)}},
            {"$or": [{"cerrado_en": rango}, {"cerrado_en": None, "resuelto_en": rango}]},
        ]}
    consulta.setdefault("$and", []).append(condicion)


def consulta_listado(
    filtros: dict[str, Any], *, usuario: dict[str, Any] | None, momento: datetime | None = None,
) -> dict[str, Any]:
    ahora = momento or utcnow()
    consulta = _consulta_por_rol(filtros, usuario) if usuario is not None else {}
    # `eliminar` es lógico (deja rastro en auditoría), así que el borrado se
    # excluye aquí. Sin esta línea el ticket salía en la cola después de
    # eliminarlo y el mensaje «Ticket eliminado» no se correspondía con nada.
    consulta["eliminado"] = {"$ne": True}
    if filtros.get("con_valoracion"):
        consulta["satisfaccion"] = {"$type": "number"}
        consulta.setdefault("$and", []).append({"estado": {"$in": list(ESTADOS_CERRADOS)}})
    if filtros.get("falla_fisica_confirmada") or filtros.get("agrupar_fallas"):
        consulta.update(falla_fisica_confirmada=True, activo_diagnostico_id={"$type": "objectId"})
    if filtros.get("estado"):
        estados = filtros["estado"]
        estados = {estados} if isinstance(estados, str) else set(estados)
        if ESTADO_CERRADO in estados:
            estados.update(ESTADOS_CERRADOS)
        consulta["estado"] = {"$in": list(estados)}
    if filtros.get("solo_abiertos") or filtros.get("vista") == "sin_asignar":
        consulta.setdefault("$and", []).append({"estado": {"$nin": list(ESTADOS_CERRADOS)}})
    if filtros.get("prioridad"):
        consulta["prioridad"] = _igual_o_lista(filtros["prioridad"])
    if filtros.get("categoria"):
        categorias = filtros["categoria"]
        categorias = [categorias] if isinstance(categorias, str) else list(categorias)
        if "__sin_categoria__" in categorias:
            categorias.remove("__sin_categoria__")
            categorias.extend([None, ""])
        consulta["categoria"] = {"$in": categorias}
    if filtros.get("origen"):
        consulta["origen"] = _igual_o_lista(filtros["origen"])
    for campo in ("zona_id", "oficina_id", "tecnico_id", "reporte_para", "tipo_activo", "sistema_afectado"):
        if filtros.get(campo):
            consulta[{"tipo_activo": "activo_tipo"}.get(campo, campo)] = _igual_o_lista(filtros[campo])
    if filtros.get("cerrado_por_id"):
        consulta["cerrado_por_id"] = _igual_o_lista(filtros["cerrado_por_id"])
        consulta.setdefault("$and", []).append({"estado": {"$in": list(ESTADOS_CERRADOS)}})
    if filtros.get("sin_asignar") or filtros.get("vista") == "sin_asignar":
        consulta.setdefault("$and", []).append({"tecnico_id": None})
    if usuario is not None and filtros.get("vista") == "reportados_por_mi":
        consulta["reportante_id"] = usuario.get("_id")
    if filtros.get("reportante_id"):
        consulta.setdefault("$and", []).append({"reportante_id": _igual_o_lista(filtros["reportante_id"])})
    if filtros.get("afectado_id"):
        consulta.setdefault("$and", []).append({
            "afectado_id": _igual_o_lista(filtros["afectado_id"]), "reporte_para": {"$ne": "oficina"},
        })
    if filtros.get("usuario_id"):
        uid = _igual_o_lista(filtros["usuario_id"])
        consulta.setdefault("$and", []).append({"$or": [{"afectado_id": uid}, {"reportante_id": uid}]})
    if filtros.get("activo_id") or filtros.get("equipo_id"):
        consulta["activo_id"] = _igual_o_lista(filtros.get("activo_id") or filtros["equipo_id"])
    if filtros.get("conjunto_id"):
        valor = filtros["conjunto_id"]
        consulta["conjunto_id"] = (_igual_o_lista([id_requerido(item, "conjunto") for item in valor])
                                  if isinstance(valor, list) else id_requerido(valor, "conjunto"))
    if filtros.get("alcance"):
        alcances = filtros["alcance"]
        condicion_alcance = {"alcance_incidencia": {"$in": alcances}}
        legados = {
            "equipo": {"activo_id": {"$type": "objectId"}},
            "conjunto": {"activo_id": None, "conjunto_id": {"$type": "objectId"}},
            "pendiente": {"activo_id": None, "conjunto_id": None},
        }
        alternativas = [condicion_alcance, *[
            {"alcance_incidencia": None, **legados[alcance]} for alcance in alcances if alcance in legados
        ]]
        consulta.setdefault("$and", []).append({"$or": alternativas})
    diagnostico = filtros.get("diagnostico")
    if diagnostico == "pendiente":
        consulta["diagnostico_causa"] = {"$in": [None, ""]}
    elif diagnostico == "con_causa":
        consulta["diagnostico_causa"] = {"$exists": True, "$nin": [None, ""]}
    elif diagnostico == "sin_falla":
        consulta.setdefault("$and", []).append({"falla_fisica_confirmada": {"$ne": True}})
    if filtros.get("vinculacion") == "compartido":
        consulta.setdefault("$and", []).append({"vinculo_origen": "oficina", "activo_id": {"$type": "objectId"}})
    elif filtros.get("vinculacion") == "sin_identificar":
        consulta.setdefault("$and", []).append({"activo_id": None, "conjunto_id": None})
    valoracion = filtros.get("valoracion")
    if valoracion:
        consulta.setdefault("$and", []).extend([
            {"estado": {"$in": list(ESTADOS_CERRADOS)}},
            {"satisfaccion": {"$not": {"$type": "number"}} if valoracion == "sin" else int(valoracion)},
        ])
    _rango_ticket(consulta, filtros.get("creado_desde"), filtros.get("creado_hasta"))
    _rango_ticket(consulta, filtros.get("cierre_desde"), filtros.get("cierre_hasta"), cierre=True)
    if filtros.get("fecha_desde") or filtros.get("fecha_hasta"):
        rango: dict[str, Any] = {}
        if filtros.get("fecha_desde"):
            rango["$gte"] = horario_service_inicio(filtros["fecha_desde"])
        if filtros.get("fecha_hasta"):
            rango["$lte"] = horario_service_fin(filtros["fecha_hasta"])
        if filtros.get("fecha_por") == "cierre":
            consulta.setdefault("$and", []).extend([
                {"estado": {"$in": list(ESTADOS_CERRADOS)}},
                {"$or": [{"cerrado_en": rango}, {"cerrado_en": None, "resuelto_en": rango}]},
            ])
        else:
            consulta["creado_en"] = rango
    if filtros.get("texto"):
        # Se escapa lo escrito. Antes lo que se tecleaba iba **tal cual** dentro
        # de `$regex`, así que un asterisco o una interrogación cambiaban lo que
        # se buscaba: `a*b` no busca la palabra «a*b», busca «cero o más a
        # seguido de b», y devolvió 17 tickets. Un corchete sin cerrar sí que
        # reventaba con «regular expression is invalid» y la búsqueda era un 500.
        # Y `PC (recepción)` con paréntesis balanceados no reventaba: los
        # paréntesis son un grupo de captura, así que buscaba «PC receptor» y
        # devolvía cero resultados en silencio. Con `re.escape` se busca lo que
        # se escribió.
        termino = re.escape(normalizar_texto(filtros["texto"]))
        busqueda = [
            {'sistema_afectado': {'$regex': termino, '$options': 'i'}},
            {"codigo": {"$regex": termino, "$options": "i"}},
            {"oficina_nombre": {"$regex": termino, "$options": "i"}},
            {"zona_nombre": {"$regex": termino, "$options": "i"}},
            {"activo_codigo_patrimonial": {"$regex": termino, "$options": "i"}},
            {"asunto": {"$regex": termino, "$options": "i"}},
            {"descripcion": {"$regex": termino, "$options": "i"}},
            {"reportante_nombre": {"$regex": termino, "$options": "i"}},
            {"afectado_nombre": {"$regex": termino, "$options": "i"}},
            {"tecnico_nombre": {"$regex": termino, "$options": "i"}},
            {"activo_nombre": {"$regex": termino, "$options": "i"}},
            {"conjunto_nombre": {"$regex": termino, "$options": "i"}},
            # El tipo también se busca. Sin esto, un caso anotado como «Es un CPU»
            # —sin equipo enlazado, que es como se registra cuando el equipo no
            # está dado de alta— era invisible al buscador: `activo_nombre` está
            # vacío en esos casos y el tipo vive en `activo_tipo`.
            {"activo_tipo": {"$regex": termino, "$options": "i"}},
        ]
        consulta.setdefault("$and", []).append({"$or": busqueda})
    if filtros.get("sla") == "vencido":
        consulta.setdefault("$and", []).append(sla_service.filtro_plazo_activo({"$lte": ahora}))
    elif filtros.get("sla") == "riesgo":
        consulta.setdefault("$and", []).append(
            sla_service.filtro_plazo_activo({"$gt": ahora, "$lte": ahora + timedelta(hours=8)})
        )
    elif filtros.get("sla") == "en_tiempo":
        consulta.setdefault("$and", []).append(sla_service.filtro_plazo_activo({"$gt": ahora + timedelta(hours=8)}))
    elif filtros.get("sla") == "incumplido":
        consulta["sla_incumplido"] = True

    if filtros.get('vista') == 'criticos':
        consulta.setdefault('$and', []).append({'estado': {'$nin': list(ESTADOS_CERRADOS)}})
        consulta['$and'].append({
            '$or': [{'prioridad': 'critica'}, sla_service.filtro_plazo_activo({'$lte': ahora})],
        })
    elif filtros.get('vista') == 'cerrados':
        consulta.setdefault('$and', []).append({'estado': {'$in': list(ESTADOS_CERRADOS)}})

    return consulta


async def consulta_lectura(
    filtros: dict[str, Any], *, usuario: dict[str, Any] | None, momento: datetime | None = None,
) -> dict[str, Any]:
    consulta = consulta_listado(filtros, usuario=usuario, momento=momento)
    if filtros.get("historial_usuario_id"):
        from app.services.usuario_service import consulta_historial_usuario
        relacion = await consulta_historial_usuario(
            filtros["historial_usuario_id"], relacion=filtros.get("relacion_historial") or "todos",
        )
        consulta.setdefault("$and", []).append(relacion)
    conjunto = consulta.pop('conjunto_id', None)
    if conjunto:
        from app.services.historial_inventario_service import consulta_conjunto
        ids = conjunto.get("$in") if isinstance(conjunto, dict) else [conjunto]
        condiciones = [await consulta_conjunto(id_conjunto) for id_conjunto in ids]
        consulta.setdefault('$and', []).append({"$or": condiciones} if len(condiciones) > 1 else condiciones[0])
    return consulta


ORDEN_TICKETS_DIRECTO = {
    "antiguedad": "creado_en", "actualizacion": "actualizado_en", "codigo": "codigo",
    "afectado": "afectado_nombre", "tecnico": "tecnico_nombre",
}

_PESO_PRIORIDAD = {
    "$switch": {
        "branches": [
            {"case": {"$in": ["$prioridad", ["critica", "urgente"]]}, "then": 4},
            {"case": {"$eq": ["$prioridad", "alta"]}, "then": 3},
            {"case": {"$eq": ["$prioridad", "media"]}, "then": 2},
            {"case": {"$eq": ["$prioridad", "baja"]}, "then": 1},
        ],
        "default": 0,
    }
}

_PESO_ESTADO = {
    "$switch": {
        "branches": [
            {"case": {"$eq": ["$estado", "nuevo"]}, "then": 1},
            {"case": {"$eq": ["$estado", "asignado"]}, "then": 2},
            {"case": {"$in": ["$estado", ["en_progreso", "en_curso"]]}, "then": 3},
            {"case": {"$in": ["$estado", ["en_espera", "esperando_usuario"]]}, "then": 4},
            {"case": {"$eq": ["$estado", "resuelto"]}, "then": 5},
            {"case": {"$eq": ["$estado", "cerrado"]}, "then": 6},
        ],
        "default": 9,
    }
}


def _etapas_orden(orden, direccion):
    if orden in ORDEN_TICKETS_DIRECTO:
        return [{"$sort": {ORDEN_TICKETS_DIRECTO[orden]: direccion, "_id": direccion}}]
    if orden == "cierre":
        calculados = {"_orden_cierre": {"$cond": [
            {"$in": ["$estado", list(ESTADOS_CERRADOS)]},
            {"$ifNull": ["$cerrado_en", "$resuelto_en", None]}, None,
        ]}}
        orden_mongo = {"_sin_cierre": 1, "_orden_cierre": direccion, "_id": direccion}
    elif orden == "equipo":
        calculados = {"_orden_equipo": {"$ifNull": ["$activo_nombre", "$conjunto_nombre", ""]}}
        orden_mongo = {"_orden_equipo": direccion, "_id": direccion}
    elif orden == "estado":
        calculados = {"_peso_estado": _PESO_ESTADO}
        orden_mongo = {"_peso_estado": direccion, "creado_en": -1, "_id": -1}
    else:
        calculados = {"_orden_plazo": sla_service.expresion_plazo_activo()}
        if orden == "sla":
            orden_mongo = {"_sin_plazo": 1, "_orden_plazo": direccion, "_id": direccion}
        else:  # Mayor prioridad real (Crítica -> Alta -> Media -> Baja) y plazo más próximo.
            calculados["_peso_prioridad"] = _PESO_PRIORIDAD
            orden_mongo = {"_peso_prioridad": -1, "_sin_plazo": 1, "_orden_plazo": 1, "creado_en": -1, "_id": -1}
    pipeline = [{"$set": calculados}]
    if "_orden_plazo" in calculados:
        pipeline.append({"$set": {"_sin_plazo": {"$eq": ["$_orden_plazo", None]}}})
    if "_orden_cierre" in calculados:
        pipeline.append({"$set": {"_sin_cierre": {"$eq": ["$_orden_cierre", None]}}})
    return [*pipeline, {"$sort": orden_mongo}]


def _etapas_filtros_avanzados(filtros: dict[str, Any], consulta: dict[str, Any]) -> list[dict[str, Any]]:
    """Etapas comunes de agregación para filtros que requieren cruce con eventos o activos."""
    etapas: list[dict[str, Any]] = [{"$match": consulta}]
    for filtro, solucion in (("participante_id", False), ("solucion_por_id", True)):
        if filtros.get(filtro):
            criterio = {"actor.id": _igual_o_lista(filtros[filtro]), "actor.rol": {"$in": ["tecnico", "administrador"]}}
            if solucion:
                criterio.update({"tipo": "estado", "detalle.estado_nuevo": {"$in": list(ESTADOS_CERRADOS)},
                                 "detalle.nota": {"$type": "string", "$ne": ""}})
            else:
                criterio["tipo"] = {"$in": ["mensaje", "nota", "estado", "actualizado", "reapertura"]}
            etapas += [
                {"$lookup": {"from": "ticket_eventos", "localField": "_id", "foreignField": "ticket_id",
                             "pipeline": [{"$match": criterio}, {"$limit": 1}, {"$project": {"_id": 1}}], "as": "_evento"}},
                {"$match": {"_evento.0": {"$exists": True}}}, {"$unset": "_evento"},
            ]
    if filtros.get("codigo_patrimonial"):
        busqueda = {"$regex": f"^{re.escape(filtros['codigo_patrimonial'].strip())}$", "$options": "i"}
        etapas += [
            {"$lookup": {"from": "activos", "localField": "activo_id", "foreignField": "_id",
                         "pipeline": [{"$match": {"codigo_patrimonial": busqueda}}, {"$project": {"_id": 1}}], "as": "_activo"}},
            {"$match": {"$or": [{"activo_codigo_patrimonial": busqueda},
                                {"activo_codigo_patrimonial": {"$in": [None, ""]}, "_activo.0": {"$exists": True}}]}},
            {"$unset": "_activo"},
        ]
    return etapas


async def exportar_documentos(filtros: dict[str, Any], *, usuario: dict[str, Any]) -> list[dict[str, Any]]:
    """Devuelve exactamente los mismos tickets que la bandeja web para exportar en PDF/Excel/CSV."""
    consulta = await consulta_lectura(filtros, usuario=usuario)
    if any(filtros.get(clave) for clave in ("participante_id", "solucion_por_id", "codigo_patrimonial")):
        etapas = [*_etapas_filtros_avanzados(filtros, consulta), {"$sort": {"creado_en": 1, "_id": 1}}]
        return await agregar("tickets", etapas, maxTimeMS=15000)
    return await get_db()["tickets"].find(consulta).sort([("creado_en", 1), ("_id", 1)]).to_list(None)


async def _consulta_explorador(filtros, consulta, ahora, pagina, por_pagina, orden, direccion):
    etapas = _etapas_filtros_avanzados(filtros, consulta)
    cerrados = {"$in": ["$estado", list(ESTADOS_CERRADOS)]}
    agregados = {"conteo": [{"$group": {"_id": None, "total": {"$sum": 1},
                                       "cerrados": {"$sum": {"$cond": [cerrados, 1, 0]}}}}]}
    if not filtros.get("solo_conteo"):
        agregados["items"] = [*_etapas_orden(orden, direccion), {"$skip": (pagina - 1) * por_pagina}, {"$limit": por_pagina}]
    if filtros.get("explorar"):
        from app.services.historial_inventario_service import expresion_conjunto_historico
        if await get_db().tickets.find_one({"$and": [consulta, {"conjunto_id": {"$exists": False}, "activo_id": {"$type": "objectId"}}]}, {"_id": 1}):
            etapas.append({"$set": {"conjunto_id": await expresion_conjunto_historico()}})
        dimensiones = {
            "estado": ("estado", "estado"), "oficina_id": ("oficina_id", "oficina_nombre"),
            "zona_id": ("zona_id", "zona_nombre"), "categoria": ("categoria", "categoria"),
            "activo_id": ("activo_id", "activo_nombre"), "conjunto_id": ("conjunto_id", "conjunto_nombre"),
            "tecnico_id": ("tecnico_id", "tecnico_nombre"), "sistema_afectado": ("sistema_afectado", "sistema_afectado"),
        }
        for clave, (campo, nombre) in dimensiones.items():
            valor = {"$cond": [cerrados, ESTADO_CERRADO, "$estado"]} if clave == "estado" else f"${campo}"
            if clave == "categoria":
                valor = {"$cond": [{"$in": [{"$ifNull": ["$categoria", ""]}, [""]]}, "__sin_categoria__", "$categoria"]}
            agregados[clave] = [
                {"$group": {"_id": valor, "nombre": {"$max": f"${nombre}"}, "total": {"$sum": 1}}},
                {"$match": {"_id": {"$nin": [None, ""]}}}, {"$sort": {"total": -1, "_id": 1}}, {"$limit": 12},
            ]
    (resultado,) = await agregar("tickets", [*etapas, {"$facet": agregados}], maxTimeMS=10000)
    conteo = next(iter(resultado["conteo"]), {"total": 0, "cerrados": 0})
    total, total_cerrados = conteo["total"], conteo["cerrados"]
    with sla_service.lote_calculo():
        items = await resumenes(resultado.get("items", []), momento=ahora)
    salida = {"items": items, "total": total, "pagina": pagina, "por_pagina": por_pagina,
              "total_paginas": math.ceil(total / por_pagina)}
    if filtros.get("incluir_resumen"):
        salida["resumen"] = {"tickets_total": total, "tickets_cerrados": total_cerrados, "tickets_abiertos": total - total_cerrados}
    if filtros.get("explorar"):
        detalles_entidad: dict[tuple[str, str], str] = {}
        for clave_ent, coleccion in (("conjunto_id", "conjuntos"), ("activo_id", "activos")):
            ids_ent = [fila["_id"] for fila in resultado.get(clave_ent, []) if isinstance(fila["_id"], ObjectId)]
            if ids_ent:
                docs_ent = await get_db()[coleccion].find(
                    {"_id": {"$in": ids_ent}},
                    {"responsable_nombre": 1, "uso_comun": 1, "oficina_nombre": 1},
                ).to_list(length=len(ids_ent))
                for doc in docs_ent:
                    responsable = doc.get("responsable_nombre") or ("Uso común" if doc.get("uso_comun") else None)
                    oficina = doc.get("oficina_nombre")
                    partes = [p for p in (responsable, oficina) if p]
                    if partes:
                        detalles_entidad[(clave_ent, str(doc["_id"]))] = " · ".join(partes)
        salida["facetas"] = {
            clave: [
                {
                    "valor": str(fila["_id"]),
                    "nombre": fila["nombre"] or str(fila["_id"]),
                    "total": fila["total"],
                    **({"detalle": detalles_entidad[(clave, str(fila["_id"]))]} if (clave, str(fila["_id"])) in detalles_entidad else {}),
                }
                for fila in resultado[clave]
            ]
            for clave in dimensiones
        }
    return salida


async def listar(filtros: dict[str, Any], *, usuario: dict[str, Any]) -> dict[str, Any]:
    db = get_db()
    ahora = utcnow()
    consulta = await consulta_lectura(filtros, usuario=usuario, momento=ahora)

    pagina = int(filtros.get("pagina") or 1)
    por_pagina = int(filtros.get("por_pagina") or 25)
    orden = filtros.get("orden") or "antiguedad"
    direccion = -1 if (filtros.get("direccion") or "desc") == "desc" else 1

    coleccion = db["tickets"]
    if any(filtros.get(clave) for clave in ("explorar", "solo_conteo", "participante_id", "solucion_por_id", "codigo_patrimonial")) and not filtros.get("agrupar_fallas"):
        return await _consulta_explorador(filtros, consulta, ahora, pagina, por_pagina, orden, direccion)
    if filtros.get("agrupar_fallas"):
        filas = await agregar("tickets", [
            {"$match": consulta},
            {"$sort": {"creado_en": -1, "_id": -1}},
            {"$group": {"_id": "$activo_diagnostico_id", "ticket": {"$first": "$$ROOT"}}},
            {"$replaceWith": "$ticket"},
            {"$facet": {
                "total": [{"$count": "valor"}],
                "items": [
                    {"$sort": {("codigo" if orden == "codigo" else "creado_en"): direccion, "_id": direccion}},
                    {"$skip": (pagina - 1) * por_pagina}, {"$limit": por_pagina},
                ],
            }},
        ], maxTimeMS=8000)
        lista = filas[0]
        total = lista["total"][0]["valor"] if lista["total"] else 0
        with sla_service.lote_calculo():
            items = await resumenes(lista["items"], momento=ahora)
        ids = [documento["activo_diagnostico_id"] for documento in lista["items"]]
        equipos = {}
        if ids and tiene_permiso(usuario, "equipos.ver"):
            equipos = {a["_id"]: a async for a in db.activos.find(
                {"_id": {"$in": ids}}, {"nombre_equipo": 1, "codigo_patrimonial": 1},
            )}
        for item, equipo_id in zip(items, ids, strict=True):
            equipo = equipos.get(equipo_id, {})
            item["equipo_diagnosticado"] = {
                "id": str(equipo_id), "nombre": equipo.get("nombre_equipo"),
                "codigo": equipo.get("codigo_patrimonial"),
            }
        return {"items": items, "total": total, "pagina": pagina, "por_pagina": por_pagina,
                "total_paginas": math.ceil(total / por_pagina)}
    resumen = await _contar_consulta_por_estado(consulta) if filtros.get("incluir_resumen") else None
    total = resumen["tickets_total"] if resumen is not None else await coleccion.count_documents(consulta)
    desplazamiento = (pagina - 1) * por_pagina
    campos = ORDEN_TICKETS_DIRECTO
    if desplazamiento >= total:
        documentos = []
    elif orden in campos:
        documentos = await (
            coleccion.find(consulta).sort([(campos[orden], direccion), ("_id", direccion)])
            .skip(desplazamiento).limit(por_pagina).to_list(por_pagina)
        )
    else:
        pipeline = [{"$match": consulta}, *_etapas_orden(orden, direccion), {"$skip": desplazamiento}, {"$limit": por_pagina}]
        documentos = await agregar("tickets", pipeline)

    with sla_service.lote_calculo():
        items = await resumenes(documentos, momento=ahora)
    return {
        "items": items,
        "total": total,
        "pagina": pagina,
        "por_pagina": por_pagina,
        "total_paginas": math.ceil(total / por_pagina) if por_pagina else 0,
        **({"resumen": resumen} if resumen is not None else {}),
    }


async def contar_equipos_con_falla_confirmada(*, usuario: dict[str, Any]) -> int:
    filas = await agregar("tickets", [
        {"$match": consulta_listado({"falla_fisica_confirmada": True}, usuario=usuario)},
        {"$group": {"_id": "$activo_diagnostico_id"}},
        {"$count": "total"},
    ])
    return filas[0]["total"] if filas else 0


async def responsables_de_cierre(*, usuario: dict[str, Any]) -> list[dict[str, str]]:
    consulta = consulta_listado({"estado": list(ESTADOS_CERRADOS)}, usuario=usuario)
    consulta["cerrado_por_id"] = {"$type": "objectId"}
    filas = await agregar("tickets", [
        {"$match": consulta},
        {"$sort": {"cerrado_en": -1, "_id": -1}},
        {"$group": {"_id": "$cerrado_por_id", "nombre": {"$first": "$cerrado_por"}}},
        {"$sort": {"nombre": 1, "_id": 1}},
    ])
    return [{"id": str(f["_id"]), "nombre": f.get("nombre") or "Cuenta sin nombre registrado"} for f in filas]


async def contar_estados(filtros: dict[str, Any], *, usuario: dict[str, Any]) -> dict[str, int]:
    return await _contar_consulta_por_estado(await consulta_lectura(filtros, usuario=usuario))


async def _contar_consulta_por_estado(consulta: dict[str, Any]) -> dict[str, int]:
    filas = await agregar("tickets", [
        {"$match": consulta},
        {"$group": {"_id": None, "total": {"$sum": 1}, "cerrados": {"$sum": {"$cond": [
            {"$in": ["$estado", list(ESTADOS_CERRADOS)]}, 1, 0,
        ]}}}},
    ])
    totales = filas[0] if filas else {"total": 0, "cerrados": 0}
    return {"tickets_total": totales["total"], "tickets_cerrados": totales["cerrados"],
            "tickets_abiertos": totales["total"] - totales["cerrados"]}


def horario_service_inicio(dia) -> Any:
    from app.services.horario_service import inicio_utc

    return inicio_utc(_fecha_filtro(dia))


def horario_service_fin(dia) -> Any:
    from app.services.horario_service import fin_utc

    return fin_utc(_fecha_filtro(dia))


def _fecha_filtro(valor: Any) -> date:
    if isinstance(valor, datetime):
        return valor.date()
    if isinstance(valor, date):
        return valor
    if isinstance(valor, str):
        try:
            return date.fromisoformat(valor)
        except ValueError as exc:
            raise Validacion("La fecha del filtro debe tener formato AAAA-MM-DD.") from exc
    raise Validacion("La fecha del filtro no es válida.")


def _riesgo_horas() -> Any:
    return utcnow() + timedelta(hours=8)


riesgo_horas = _riesgo_horas


def _consulta_por_rol(filtros: dict[str, Any], usuario: dict[str, Any]) -> dict[str, Any]:
    """Un usuario normal solo ve lo suyo. La IA no ve nada sin permiso."""
    consulta: dict[str, Any] = {}
    if usuario.get("rol") == "usuario":
        consulta["$or"] = [{"reportante_id": usuario["_id"]}, {"afectado_id": usuario["_id"]}]
    elif filtros.get("vista") == "mis_tickets":
        consulta["$or"] = [{"tecnico_id": usuario["_id"]}, {"reportante_id": usuario["_id"]}]
    elif filtros.get("solo_mios"):
        consulta["$or"] = [{"tecnico_id": usuario["_id"]}, {"reportante_id": usuario["_id"]}]
    return consulta


async def _fotos_tickets(tickets):
    ids = {ticket[campo] for ticket in tickets for campo in ("reportante_id", "afectado_id", "tecnico_id")
           if ticket.get(campo)}
    return await _ids_con_foto(ids)


async def _ids_con_foto(ids):
    if not ids:
        return set()
    return set(await get_db()["usuarios"].distinct("_id", {"_id": {"$in": list(ids)}, "foto.nombre": {"$gt": ""}}))


async def resumenes(tickets, *, momento: datetime | None = None):
    fotos = await _fotos_tickets(tickets)
    return [await _resumen(ticket, fotos=fotos, momento=momento) for ticket in tickets]


async def _resumen(
    ticket: dict[str, Any], *, fotos: set | None = None, momento: datetime | None = None,
) -> dict[str, Any]:
    if fotos is None:
        fotos = await _fotos_tickets([ticket])
    db = get_db()
    no_leidos = 0
    if tiene_chat(ticket):
        no_leidos = await db["ticket_mensajes"].count_documents(
            {"ticket_id": ticket["_id"], "autor_id": {"$ne": ticket.get("tecnico_id")}, "leido_por_tecnico": False}
        )
    sla = await sla_service.estado_sla(ticket, momento=momento)
    salida = {
        "id": ticket["_id"],
        "codigo": ticket.get("codigo"),
        "asunto": (
            titulo_reporte(ticket.get('tipo_problema'), ticket.get('descripcion') or ticket.get('asunto'))
            if len(ticket.get('asunto') or '') > 70
            and ticket.get('origen') in ORIGENES_CON_CHAT
            and not ticket.get('asunto_editado_ti')
            else ticket.get('asunto')
        ),
        "descripcion": (ticket.get("descripcion") or "")[:400] or None,
        "estado": ESTADO_CERRADO if ticket.get('estado') == ESTADO_RESUELTO_LEGADO else ticket.get('estado'),
        "prioridad": ticket.get("prioridad"),
        "origen": ticket.get("origen"),
        "categoria": ticket.get("categoria"),
        "reportante_id": ticket.get("reportante_id"),
        "reporte_para": ticket.get("reporte_para"),
        "reportante_nombre": ticket.get("reportante_nombre"),
        "afectado_id": ticket.get("afectado_id"),
        "afectado_nombre": ticket.get("afectado_nombre"),
        "zona_id": ticket.get("zona_id"),
        "zona_nombre": ticket.get("zona_nombre"),
        "oficina_id": ticket.get("oficina_id"),
        "oficina_nombre": ticket.get("oficina_nombre"),
        "activo_id": ticket.get("activo_id"),
        "activo_nombre": ticket.get("activo_nombre"),
        "activo_codigo_patrimonial": ticket.get("activo_codigo_patrimonial"),
        # Qué clase de equipo es. El nombre del equipo a veces lo lleva al final
        # («Computadora N°01 - CPU») y a veces no, y cuando la columna se estrecha
        # ese final es lo primero que se corta: sin el tipo aparte no se sabe si
        # es una CPU o una impresora.
        "activo_tipo": ticket.get("activo_tipo"),
        "conjunto_id": ticket.get("conjunto_id"),
        "conjunto_nombre": ticket.get("conjunto_nombre"),
        "tecnico_id": ticket.get("tecnico_id"),
        "tecnico_nombre": ticket.get("tecnico_nombre"),
        "creado_en": ticket.get("creado_en"),
        "reportante_tiene_foto": ticket.get("reportante_id") in fotos,
        "afectado_tiene_foto": ticket.get("afectado_id") in fotos,
        "tecnico_tiene_foto": ticket.get("tecnico_id") in fotos,
        "cerrado_en": (ticket.get("cerrado_en") or ticket.get("resuelto_en")) if ticket.get("estado") in ESTADOS_CERRADOS else None,
        "actualizado_en": ticket.get("actualizado_en"),
        "sla": sla,
        "tiempo_resolucion_min": ticket.get("tiempo_resolucion_min"),
        "aceptacion": await _aceptacion_del_caso(ticket),
        "confianza_ia": ticket.get("confianza_ia"),
        "mensajes_no_leidos": no_leidos,
        "satisfaccion": ticket.get("satisfaccion"),
        "sla_incumplido": bool(ticket.get("sla_incumplido")) and ticket.get("estado") not in ESTADOS_CERRADOS,
    }
    if usuario_tecnico_ve_internos(ticket):
        salida["tiene_chat"] = tiene_chat(ticket)
        salida["detectado_por_tecnico"] = bool(ticket.get("detectado_por_tecnico"))
    return salida


def usuario_tecnico_ve_internos(ticket: dict[str, Any]) -> bool:
    """El chat siempre se indica como disponible o no; el endpoint lo valida igual."""
    return True


async def _aceptacion_del_caso(ticket: dict[str, Any]) -> dict[str, Any]:
    """Cuándo se Cogió el caso y cuánto se tardó, en minutos de trabajo.

    Responde a la pregunta que hace falta para medir la respuesta: **cuánto
    tardó el equipo TI en hacerse cargo**. Sin eso, un SLA que promete «responder
    en 4 h» no tiene con qué compararse.

    De dónde sale el momento, en este orden:

    1. ``primera_lectura_en``, que se escribe al aceptar el caso. Es lo fiel.
    2. Si no está —los casos anteriores a que eso se guardara—, el primer evento
       del historial que significa «alguien lo cogió»: la asignación o el cambio
       a «en progreso». Es una reconstrucción a partir del registro, no una
       suposición, y se marca como tal para que la interfaz pueda decirlo.
    3. Si tampoco hay evento, no se inventa nada: se dice que no consta.

    Los minutos son **laborables**, como todo el SLA: un caso aceptado un lunes a
    las 16:00 tardó 2 h de trabajo, no las que hubiera hasta la medianoche.
    """
    creado = ticket.get("creado_en")
    if not creado:
        return {"consta": False}
    momento = ticket.get("primera_lectura_en")
    reconstruido = False
    if not momento:
        evento = await get_db()["ticket_eventos"].find_one(
            {"ticket_id": ticket["_id"], "tipo": {"$in": ["asignado", "estado"]}},
            {"fecha": 1, "tipo": 1},
            sort=[("fecha", 1)],
        )
        if evento:
            momento = evento.get("fecha")
            reconstruido = True
    if not momento:
        return {"consta": False}

    minutos = int(await sla_service.minutos_laborables_entre(creado, momento))
    fecha_limite = ticket.get("sla_responder_en")
    cumplio = bool(fecha_limite and momento <= fecha_limite) if fecha_limite else None
    return {
        "consta": True,
        "en": momento,
        "minutos": minutos,
        "plazo_minutos": int(float(ticket.get("sla_horas_responder") or 0) * 60) or None,
        "cumplio": cumplio,
        "reconstruido": reconstruido,
    }


async def obtener_autorizado(ticket_id: ObjectId, *, usuario: dict[str, Any]) -> dict[str, Any]:
    ticket = await get_db()["tickets"].find_one({"_id": ticket_id, "eliminado": {"$ne": True}})
    if ticket is None:
        raise NoEncontrado("Ticket no encontrado.")
    _verificar_acceso(ticket, usuario)
    return ticket


async def obtener(ticket_id: ObjectId, *, usuario: dict[str, Any]) -> dict[str, Any]:
    db = get_db()
    ticket = await obtener_autorizado(ticket_id, usuario=usuario)
    chat = await _resolver_estado_chat(ticket)
    salida = await _resumen(ticket)
    salida['descripcion'] = ticket.get('descripcion')
    salida["tiene_chat"] = chat
    salida["conversacion_id"] = ticket.get("conversacion_id") if chat else None
    salida["resuelto_en"] = ticket.get("resuelto_en")
    salida["nota_resolucion"] = ticket.get("nota_resolucion")
    salida["resultado_cierre"] = ticket.get("resultado_cierre")
    if usuario.get("rol") in {"administrador", "tecnico"}:
        for campo in ("diagnostico_causa", "diagnostico_tipo", "reporte_original", "pausa_motivo", "equipo_en_reparacion_id",
                      "ultimo_avance", "categoria_confirmada_ti", "falla_fisica_confirmada", "activo_diagnostico_id"):
            salida[campo] = ticket.get(campo)
    salida["veces_reabierto"] = ticket.get("veces_reabierto", 0)
    salida["detectado_por_tecnico"] = bool(ticket.get("detectado_por_tecnico"))
    salida["urgencia"] = ticket.get("urgencia")
    salida["tipo_problema"] = ticket.get("tipo_problema")
    salida['alcance_incidencia'] = ticket.get('alcance_incidencia') or ('equipo' if ticket.get('activo_id') else 'conjunto' if ticket.get('conjunto_id') else 'pendiente')
    salida['sistema_afectado'] = ticket.get('sistema_afectado')

    es_tecnico = usuario.get("rol") in ("tecnico", "administrador")
    if es_tecnico:
        salida["puede_editar"] = ticket["estado"] not in ESTADOS_CERRADOS or _puede_cerrar(ticket, usuario)
        salida["notas_internas"] = await notas_del_ticket(ticket_id, usuario=usuario)
        eventos = await (db["ticket_eventos"].find({"ticket_id": ticket_id}).sort("fecha", 1).to_list(None))
        actores = {e["actor"]["id"] for e in eventos if (e.get("actor") or {}).get("id")}
        fotos = await _ids_con_foto(actores)
        for evento in eventos:
            evento["id"] = evento.pop("_id")
            actor = evento.get("actor") or {}
            if actor.get("id"):
                if not actor.get("nombre"):
                    actor["nombre"] = "Sistema"
                actor["tiene_foto"] = actor["id"] in fotos
            evento["resumen"] = _resumen_legible(evento.get("resumen") or "")
        salida["eventos"] = eventos
        salida["puede_operar"] = _puede_operar(ticket, usuario)
        # Cerrar y reabrir tienen su propio permiso, delegable y apagado de
        # fábrica. La interfaz lo necesita para no ofrecer un botón que el
        # servidor va a rechazar con un 403.
        salida["puede_cerrar"] = _puede_cerrar(ticket, usuario)
        salida["puede_reabrir"] = _puede_cerrar(ticket, usuario)
        if tiene_permiso(usuario, "tickets.eliminar"):
            salida["puede_eliminar"] = True
    else:
        eventos = await db["ticket_eventos"].find(
            {"ticket_id": ticket_id, "visible_usuario": True}, {"detalle.pausa_motivo": 0}
        ).sort("fecha", 1).to_list(None)
        for evento in eventos:
            evento["id"] = evento.pop("_id")
            evento["resumen"] = _resumen_legible(evento.get("resumen") or "")
        salida["eventos"] = eventos
        if usuario.get("_id") == ticket.get("afectado_id") and usuario.get("_id") != ticket.get("reportante_id"):
            salida["solo_lectura"] = True

    from app.services import adjuntos_service

    adjuntos = await adjuntos_service.listar_por_ticket(ticket_id)
    salida["adjuntos"] = adjuntos if es_tecnico else [a for a in adjuntos if a.get("ambito") != "nota" and not a.get("nota_id")]
    if ticket.get("reportante_id") and usuario.get("_id") != ticket.get("reportante_id") and es_tecnico:
        await db["ticket_mensajes"].update_many(
            {"ticket_id": ticket_id, "autor_id": {"$ne": usuario["_id"]}}, {"$set": {"leido_por_tecnico": True}}
        )
    if ticket.get("afectado_id") and es_tecnico:
        salida["afectado_equipos"] = await inventario_service.equipos_de_usuario(ticket["afectado_id"])
    return salida


async def verificar_acceso_adjunto(ticket_id: ObjectId, *, usuario: dict[str, Any]) -> None:
    ticket = await get_db()["tickets"].find_one({"_id": ticket_id, "eliminado": {"$ne": True}})
    if ticket is None:
        raise NoEncontrado("Ticket no encontrado.")
    _verificar_acceso(ticket, usuario)


def _verificar_acceso(ticket: dict[str, Any], usuario: dict[str, Any]) -> None:
    if usuario.get("rol") in ("tecnico", "administrador"):
        return
    if ticket.get("reportante_id") == usuario.get("_id") or ticket.get("afectado_id") == usuario.get("_id"):
        return
    raise Prohibido("No tienes acceso a este ticket.")


def _puede_operar(ticket: dict[str, Any], usuario: dict[str, Any]) -> bool:
    if usuario.get("rol") == "administrador":
        return True
    if ticket.get("tecnico_id") == usuario.get("_id"):
        return True
    if ticket.get("tecnico_id") is None:
        return tiene_permiso(usuario, "tickets.asignar_si_mismo")
    return False


def _puede_cerrar(ticket: dict[str, Any], usuario: dict[str, Any]) -> bool:
    """Misma regla que aplica `cambiar_estado` al cerrar o reabrir.

    El permiso `tickets.cerrar_reabrir` es delegable y arranca apagado, así que
    sin esto la interfaz ofrecía «Cerrar ticket» a quien el servidor iba a
    rechazar. Se expone el resultado para que el botón y el desplegable lo tengan
    en cuenta antes de ofrecerse.
    """
    if usuario.get("rol") == "administrador":
        return True
    if ticket.get("tecnico_id") == usuario.get("_id"):
        return True
    return tiene_permiso(usuario, "tickets.cerrar_reabrir")


# ── Operaciones ──────────────────────────────────────────────
async def actualizar(ticket_id: ObjectId, datos: dict[str, Any], *, usuario: dict[str, Any]) -> dict[str, Any]:
    db = get_db()
    ticket = await db["tickets"].find_one({"_id": ticket_id})
    if ticket is None:
        raise NoEncontrado("Ticket no encontrado.")
    _verificar_acceso(ticket, usuario)
    es_tecnico = usuario.get("rol") in ("tecnico", "administrador")
    if es_tecnico and ticket["estado"] in ESTADOS_CERRADOS and not _puede_cerrar(ticket, usuario):
        raise Prohibido("No tienes permiso para corregir este ticket cerrado.")
    cambios: dict[str, Any] = {}
    if es_tecnico and datos.get('asunto') is not None:
        cambios['asunto_editado_ti'] = True
    for campo in ("asunto", "descripcion", "categoria"):
        if datos.get(campo) is not None:
            if not es_tecnico and campo == "categoria":
                raise Prohibido("La categoria la define el equipo de soporte.")
            cambios[campo] = normalizar_texto(datos[campo]) or None
    if datos.get("confirmar_categoria"):
        if not es_tecnico:
            raise Prohibido("Solo el equipo TI confirma una categoría.")
        categoria = cambios.get("categoria", ticket.get("categoria"))
        if categoria not in await categorias_activas():
            raise Validacion("Selecciona una categoría vigente para confirmarla.")
        cambios.update(categoria_confirmada_ti=categoria, categoria_confirmada_en=utcnow())
    elif any(campo in cambios and cambios[campo] != ticket.get(campo)
             for campo in ("categoria", "descripcion", "asunto")) and ticket.get("categoria_confirmada_ti"):
        cambios.update(categoria_confirmada_ti=None, categoria_confirmada_en=None)
    if datos.get("prioridad"):
        nueva = datos["prioridad"]
        if not es_tecnico and nueva != ticket.get("prioridad"):
            # El usuario puede subir la urgencia, nunca bajarla por debajo de la actual
            from app.domain.constants import PESO_PRIORIDAD

            actual = PESO_PRIORIDAD.get(ticket.get("prioridad", "media"), 2)
            if PESO_PRIORIDAD.get(nueva, 2) <= actual:
                raise Prohibido("Indica al equipo de soporte si necesitas mas urgencia.")
        cambios["prioridad"] = nueva
        cambios.update(await sla_service.recalcular_prioridad(ticket, nueva))
    from app.services.vinculo_ticket_service import resolver
    cambio_destino = "afectado_id" in datos or "oficina_id" in datos
    if cambio_destino:
        if not es_tecnico or not _puede_operar(ticket, usuario):
            raise Prohibido("Solo TI responsable puede corregir a quién afecta la incidencia.")
        persona_id, oficina_id = datos.get("afectado_id"), datos.get("oficina_id")
        if bool(persona_id) == bool(oficina_id):
            raise Validacion("Elige una persona o una oficina como destino.")
        persona = await db.usuarios.find_one({"_id": persona_id, "activo": True, "archivado": {"$ne": True}}) if persona_id else None
        if persona_id and not persona:
            raise NoEncontrado("La persona ya no está disponible.")
        oficina = await oficina_activa_para_ticket(oficina_id) if oficina_id else None
        contexto = persona or oficina
        cambios.update(
            afectado_id=persona_id, afectado_nombre=(persona or {}).get("nombre"),
            oficina_id=oficina_id if oficina else contexto.get("oficina_id"),
            oficina_nombre=contexto.get("nombre") if oficina else contexto.get("oficina_nombre"),
            zona_id=contexto.get("zona_id"), zona_nombre=contexto.get("zona_nombre"),
            reporte_para="oficina" if oficina else "propio" if persona_id == ticket.get("reportante_id") else "companero",
            vinculo_origen=None,
        )
        if ticket.get("origen") not in ORIGENES_CON_CHAT and not ticket.get("origen_adopcion"):
            chat_activo = usuario_tiene_cuenta_activa(persona)
            cambios["chat_habilitado"] = chat_activo
            if chat_activo and not ticket.get("conversacion_id"):
                cambios["conversacion_id"] = nuevo_id()
        virtual = {**ticket, **cambios, "activo_id": None, "conjunto_id": None}
        if datos.get("activo_id") or datos.get("conjunto_id"):
            cambios.update(await resolver(virtual, {**datos, "corregir_origen": True}, usuario))
        else:
            cambios.update(activo_id=None, activo_nombre=None, activo_tipo=None, conjunto_id=None, conjunto_nombre=None,
                           activo_no_identificado=None, alcance_incidencia="pendiente",
                           sistema_afectado=normalizar_texto(datos.get("sistema_afectado")) or None)
    else:
        cambios.update(await resolver(ticket, datos, usuario))
    campos_diagnostico = {"diagnostico_causa", "falla_fisica_confirmada"}.intersection(datos)
    if campos_diagnostico:
        if not es_tecnico:
            raise Prohibido("Solo el equipo TI puede registrar un diagnóstico.")
        if "diagnostico_causa" in datos:
            cambios["diagnostico_causa"] = normalizar_texto(datos["diagnostico_causa"]) or None
    equipo_diagnostico = cambios.get("activo_id", ticket.get("activo_id"))
    if equipo_diagnostico != ticket.get("activo_id") and ticket.get("falla_fisica_confirmada"):
        if cambios.get("diagnostico_causa") == ticket.get("diagnostico_causa") or "diagnostico_causa" not in cambios:
            cambios.update(diagnostico_causa=None, diagnostico_tipo=None)
    if ticket.get("falla_fisica_confirmada") and equipo_diagnostico == ticket.get("activo_id"):
        equipo_diagnostico = ticket.get("activo_diagnostico_id") or equipo_diagnostico
    if "falla_fisica_confirmada" in datos or ticket.get("falla_fisica_confirmada") and equipo_diagnostico != ticket.get("activo_diagnostico_id"):
        confirmada = datos.get("falla_fisica_confirmada") is True
        if confirmada and not (equipo_diagnostico and cambios.get("diagnostico_causa", ticket.get("diagnostico_causa"))):
            raise Validacion("Para confirmar una falla física, selecciona el equipo y registra la causa.")
        cambios.update(falla_fisica_confirmada=confirmada, activo_diagnostico_id=equipo_diagnostico if confirmada else None)
    elif ticket.get("falla_fisica_confirmada") and cambios.get("diagnostico_causa", ticket.get("diagnostico_causa")) is None:
        raise Validacion("Para quitar la causa, desmarca primero la confirmación de falla física.")
    # La identificación de TI confirma el destino, sin alterar quién dio el aviso.
    # La categoría por sí sola nunca decide si un equipo es personal o compartido.
    if es_tecnico and cambios.get('vinculo_origen') and (datos.get('activo_id') or datos.get('conjunto_id')):
        if cambios['vinculo_origen'] == 'oficina':
            cambios['reporte_para'] = 'oficina'
        elif ticket.get('reporte_para') == 'oficina':
            cambios['reporte_para'] = 'propio' if ticket.get('reportante_id') == ticket.get('afectado_id') else 'companero'
    adjuntos_agregar = list(datos.get("adjuntos_agregar") or [])
    adjuntos_eliminar = list(datos.get("adjuntos_eliminar") or [])
    if (adjuntos_agregar or adjuntos_eliminar) and not es_tecnico:
        raise Prohibido("Solo el equipo TI puede modificar evidencias al editar el ticket.")
    rutas_a_borrar: list[str] = []

    cambios = {campo: nuevo for campo, nuevo in cambios.items() if nuevo != ticket.get(campo)}
    if not cambios and not adjuntos_agregar and not adjuntos_eliminar and (not es_tecnico or not datos.get("decision_categoria_ia")):
        return await obtener(ticket_id, usuario=usuario)
    if es_tecnico and any(campo in cambios for campo in ("asunto", "descripcion", "categoria")) and "reporte_original" not in ticket:
        cambios["reporte_original"] = {campo: ticket.get(campo) for campo in ("asunto", "descripcion", "categoria")}
    filtro = {"_id": ticket_id, "actualizado_en": ticket.get("actualizado_en"),
              **{campo: ticket.get(campo) for campo in cambios}}
    cambios["actualizado_en"] = utcnow()
    if datos.get('version_esperada') is not None:
        filtro['actualizado_en'] = datos['version_esperada']
    antes = {campo: ticket.get(campo) for campo in cambios if campo != "actualizado_en"}
    despues = {campo: valor for campo, valor in cambios.items() if campo != "actualizado_en"}

    async def guardar(session):
        from app.services.ia_service import registrar_decision_categoria

        resultado = await db.tickets.update_one(filtro, {"$set": cambios}, session=session)
        if not resultado.matched_count:
            raise Conflicto("Este ticket cambió mientras lo editabas. Revisa los datos actualizados antes de guardar.")
        if adjuntos_agregar:
            await _vincular_adjuntos_de_alta(ticket_id, adjuntos_agregar, usuario, session=session)
        if adjuntos_eliminar:
            ids_borrar = [id_requerido(valor, "adjunto") for valor in adjuntos_eliminar]
            docs = await db.adjuntos.find(
                {"_id": {"$in": ids_borrar}, "ticket_id": ticket_id, "nota_id": None, "mensaje_id": None},
                session=session,
            ).to_list(None)
            if docs:
                rutas_a_borrar.extend(doc.get("ruta") for doc in docs if doc.get("ruta"))
                ids_encontrados = [doc["_id"] for doc in docs]
                await db.adjuntos.delete_many({"_id": {"$in": ids_encontrados}}, session=session)
                await db.tickets.update_one(
                    {"_id": ticket_id},
                    {"$pull": {"adjuntos_iniciales": {"$in": [str(i) for i in ids_encontrados]}}},
                    session=session,
                )
        campos_evento = list(despues)
        if adjuntos_agregar or adjuntos_eliminar:
            campos_evento.append("adjuntos")
        await _registrar_evento(
            {**ticket, **cambios}, "actualizado", f"{usuario.get('nombre')} actualizó la incidencia",
            actor=usuario, detalle={"campos": campos_evento, "antes": antes, "despues": despues},
            visible_usuario=False, session=session,
        )
        await registrar(
            "ticket.actualizar", usuario_id=usuario.get("_id"), usuario_nombre=usuario.get("nombre", ""),
            rol=usuario.get("rol", ""), entidad="ticket", entidad_id=ticket_id,
            resumen=f"Datos de {ticket.get('codigo')} actualizados", antes=antes, despues=despues, session=session,
        )
        if es_tecnico:
            await registrar_decision_categoria(datos.get("decision_categoria_ia"), ticket={**ticket, **cambios}, usuario=usuario, session=session)

    async with db.client.start_session() as session:
        await session.with_transaction(guardar, write_concern=WriteConcern("majority"), max_commit_time_ms=10_000)
    if rutas_a_borrar:
        from starlette.concurrency import run_in_threadpool
        from app.services.adjuntos_service import borrar_archivo_en_disco
        for ruta in rutas_a_borrar:
            await run_in_threadpool(borrar_archivo_en_disco, ruta)
    if {"afectado_id", "oficina_id", "activo_id", "conjunto_id"}.intersection(cambios):
        await notificaciones_service.avisar_participantes(
            {**ticket, **cambios}, titulo=f"Incidencia actualizada: {ticket['codigo']}",
            mensaje="Se corrigió el destino de la incidencia.", excluir=usuario["_id"],
        )
    await notificaciones_service.publicar_ticket(ticket_id, "ticket_actualizado", {"campos": list(cambios.keys())})
    return await obtener(ticket_id, usuario=usuario)


async def _tecnico_disponible(tecnico_id: ObjectId) -> dict[str, Any]:
    tecnico = await get_db().usuarios.find_one(
        {"_id": tecnico_id, "activo": True, "archivado": {"$ne": True}}, {"nombre": 1, "rol": 1},
    )
    if tecnico is None:
        raise NoEncontrado("El tecnico seleccionado no esta disponible.")
    if tecnico.get("rol") not in ("tecnico", "administrador"):
        raise Validacion("El destino debe ser un tecnico de soporte.")
    return tecnico


async def _reservar_asignacion(tecnico_id: ObjectId, *, session: AsyncClientSession) -> None:
    # La asignación y la baja escriben en el mismo documento de cuenta. Así Mongo
    # obliga a repetir una transacción si ambas operaciones compiten.
    resultado = await get_db().usuarios.update_one(
        {"_id": tecnico_id, "activo": True, "archivado": {"$ne": True},
         "rol": {"$in": ["tecnico", "administrador"]}},
        {"$inc": {"version_asignaciones": 1}}, session=session,
    )
    if not resultado.matched_count:
        raise NoEncontrado("El técnico seleccionado ya no está disponible.")


async def asignar(ticket_id: ObjectId, datos: dict[str, Any], *, usuario: dict[str, Any]) -> dict[str, Any]:
    from app.services import horario_service

    db = get_db()
    ticket = await db["tickets"].find_one({"_id": ticket_id})
    if ticket is None:
        raise NoEncontrado("Ticket no encontrado.")
    _verificar_acceso(ticket, usuario)
    if usuario.get("rol") == "usuario":
        raise Prohibido("La asignacion la realiza el equipo de soporte.")
    tecnico_id = a_id(datos.get("tecnico_id"))
    actual = ticket.get("tecnico_id")
    if tecnico_id != usuario.get("_id") and tecnico_id != actual and not tiene_permiso(usuario, "tickets.reasignar"):
        raise Prohibido("No tienes permiso para reasignar tickets a otra persona.")
    if usuario.get("rol") == "tecnico" and actual and actual != usuario.get("_id") and not tiene_permiso(usuario, "tickets.reasignar"):
        raise Prohibido("No puedes tomar un ticket asignado a otra persona.")

    advertencia: dict[str, Any] | None = None
    tecnico_nombre = None
    if tecnico_id:
        tecnico = await _tecnico_disponible(tecnico_id)
        if actual == tecnico_id and (ticket.get("estado") != ESTADO_NUEVO or not datos.get("iniciar_atencion", True)):
            return await obtener(ticket_id, usuario=usuario)
        tecnico_nombre = tecnico.get("nombre")
        disponibilidad = await horario_service.calcular_disponibilidad(tecnico_id)
        if disponibilidad["estado"] in ("fuera_de_horario", "dia_libre", "ausente"):
            advertencia = {
                "requiere_confirmacion": True,
                "estado": disponibilidad["estado"],
                "etiqueta": disponibilidad["etiqueta"],
                "mensaje": (
                    f"{tecnico_nombre} esta {disponibilidad['etiqueta'].lower()}. "
                    "Asignarle de todos modos?"
                ),
            }
            if not datos.get("confirmar_fuera_de_horario"):
                return {"requiere_confirmacion": True, "advertencia": advertencia}

    if actual is None and tecnico_id is None:
        return await obtener(ticket_id, usuario=usuario)
    cambios: dict[str, Any] = {
        "tecnico_id": tecnico_id,
        "tecnico_nombre": tecnico_nombre,
        "actualizado_en": utcnow(),
    }
    # Asignar no es un estado: un ticket sin técnico pasa a «en progreso» en el
    # mismo paso, porque no hay una etapa intermedia que alguien mantenga a mano.
    #
    # Eso hace de la asignación **el momento en que alguien acepta el caso**, y
    # ese momento es el que responde a «¿cuánto tardarón en cogerlo?». Antes solo
    # se guardaba cuando alguien movía el estado a mano, así que de 26 tickets
    # había 6 con la fecha de aceptación y 20 sin ella: el dato que se pedía
    # para medir la respuesta no se estaba midiendo. Se guarda la primera vez
    # solamente, para que reasignar no la mueva.
    if tecnico_id and ticket.get("estado") == ESTADO_NUEVO and datos.get("iniciar_atencion", True):
        cambios["estado"] = ESTADO_EN_PROGRESO
        if not ticket.get("primera_lectura_en"):
            cambios["primera_lectura_en"] = cambios["actualizado_en"]
    filtro = {'_id': ticket_id, 'tecnico_id': actual, 'estado': ticket.get('estado'), 'actualizado_en': ticket.get('actualizado_en')}

    async def guardar_asignacion(session: AsyncClientSession):
        if tecnico_id:
            await _reservar_asignacion(tecnico_id, session=session)
        resultado = await db.tickets.update_one(filtro, {"$set": cambios}, session=session)
        if not resultado.matched_count:
            raise Conflicto('Otro integrante modificó o tomó este ticket. Actualiza la ficha antes de asignarlo.')

    async with db.client.start_session() as session:
        await session.with_transaction(guardar_asignacion, write_concern=WriteConcern("majority"), max_commit_time_ms=10_000)
    await _registrar_evento(
        {**ticket, **cambios},
        "asignado",
        f"Asignado a {tecnico_nombre or 'sin asignar'}",
        actor=usuario,
        detalle={"tecnico": tecnico_nombre, "comentario": datos.get("comentario"), "advertencia": advertencia},
        visible_usuario=True,
    )
    await registrar(
        "ticket.asignar",
        usuario_id=usuario.get("_id"),
        usuario_nombre=usuario.get("nombre", ""),
        rol=usuario.get("rol", ""),
        entidad="ticket",
        entidad_id=ticket_id,
        resumen=f"{ticket.get('codigo')} asignado a {tecnico_nombre or 'sin asignar'}",
        antes={"tecnico": ticket.get("tecnico_nombre")},
        despues={"tecnico": tecnico_nombre},
    )
    if tecnico_id and tecnico_id != usuario.get("_id"):
        await notificaciones_service.crear(
            tecnico_id,
            f"Nuevo ticket {ticket.get('codigo')}",
            f"{usuario.get('nombre')} te asigno el ticket {ticket.get('codigo')}: {ticket.get('asunto')}",
            tipo="asignacion",
            ticket_id=ticket_id,
        )
    await notificaciones_service.publicar_ticket(ticket_id, "ticket_asignado", {"tecnico": tecnico_nombre})
    return await obtener(ticket_id, usuario=usuario)


async def _datos_intervencion(ticket, datos, usuario, *, session, cerrando=False):
    from app.services import catalogo_service

    db = get_db()
    trabajo = normalizar_texto(datos.get("trabajo"))
    causa = normalizar_texto(datos.get("diagnostico_causa")) or None
    tipo = datos["diagnostico_tipo"]
    relacionado = ticket.get("activo_id")
    activo_id = datos.get("activo_causante_id") or relacionado
    if activo_id != relacionado:
        if tipo != "fisica" or not ticket.get("conjunto_id"):
            raise Validacion("El equipo causante debe pertenecer al conjunto afectado.")
        componente = await db.activos.find_one(
            {"_id": activo_id, "conjunto_id": ticket["conjunto_id"], "activo": {"$ne": False}},
            {"_id": 1}, session=session,
        )
        if not componente:
            raise Validacion("El componente ya no pertenece al conjunto afectado.")
    if not trabajo:
        raise Validacion("Escribe el trabajo realizado.")
    if tipo == "fisica" and not (activo_id and causa):
        raise Validacion("Para confirmar una falla física, identifica el equipo y describe la causa.")
    campos = {
        "diagnostico_tipo": tipo, "diagnostico_causa": causa,
        "falla_fisica_confirmada": tipo == "fisica",
        "activo_diagnostico_id": activo_id if tipo == "fisica" else None,
    }
    detalle = {"trabajo": trabajo, "diagnostico": tipo, "causa": causa}
    if not datos.get("recomendar_obsolescencia"):
        campos["ultimo_avance"] = trabajo
    estado = datos.get("estado_equipo")
    if datos.get("recomendar_obsolescencia"):
        if not activo_id or not tiene_permiso(usuario, "equipos.editar"):
            raise Prohibido("Se necesita un equipo vinculado y permiso de inventario.")
        if estado:
            raise Validacion("La evaluación de obsolescencia no cambia el estado del equipo.")
        return {}, {"trabajo": trabajo, "evaluacion_obsolescencia": "recomendada"}
    if not estado:
        return campos, detalle
    if not activo_id:
        raise Validacion("Identifica el equipo individual antes de cambiar su estado.")
    if not tiene_permiso(usuario, "equipos.editar"):
        raise Prohibido("No tienes permiso para editar equipos.")
    if estado not in await catalogo_service.listar("estados_activo"):
        raise Validacion("El estado del equipo ya no está disponible en el catálogo.")
    activo = await db.activos.find_one({"_id": activo_id, "activo": {"$ne": False}}, session=session)
    if not activo:
        raise NoEncontrado("El equipo ya no está activo en Inventario.")
    if estado == "Dado de baja":
        if not cerrando or datos.get("resultado_cierre") != "sin_solucion":
            raise Validacion("La baja desde el ticket requiere un cierre sin solución.")
        if not tiene_permiso(usuario, "equipos.eliminar"):
            raise Prohibido("No tienes permiso para dar de baja equipos.")
        if not datos.get("confirmar_baja"):
            raise Validacion("Confirma la baja del equipo antes de cerrar.")
    anterior = (activo or {}).get("estado")
    if anterior == estado and estado != "Dado de baja":
        return campos, detalle
    permitidos = {
        "Operativo": {"En reparación", "Inoperativo", "Dado de baja"},
        "En reparación": {"Operativo", "Inoperativo", "Dado de baja"},
        "Inoperativo": {"En reparación", "Dado de baja"},
        "Dado de baja": {"Dado de baja"},
    }
    if estado not in permitidos.get(anterior, set()):
        raise Validacion("El estado de este equipo debe gestionarse desde Inventario.")
    reparacion = activo.get("reparacion_ticket_id")
    if anterior == "En reparación" and estado == "Inoperativo" and reparacion not in (None, ticket["_id"]):
        raise Conflicto("La reparación corresponde a otro ticket. Registra el cambio desde ese ticket.")
    if estado == "Operativo":
        otra = await db.tickets.find_one(
            {"_id": {"$ne": ticket["_id"]}, "equipo_en_reparacion_id": activo_id,
             "estado": {"$in": list(ESTADOS_ABIERTOS)}, "eliminado": {"$ne": True}}, {"_id": 1}, session=session,
        )
        if reparacion != ticket["_id"] or otra:
            raise Conflicto("La reparación está asociada a otro registro. Revisa el historial del equipo en Inventario.")
    await inventario_service.actualizar_activo(activo_id, {"estado": estado}, usuario=usuario, session=session)
    await db.activos.update_one(
        {"_id": activo_id}, {"$set": {"reparacion_ticket_id": ticket["_id"] if estado == "En reparación" else None}},
        session=session,
    )
    campos["equipo_en_reparacion_id"] = activo_id if estado == "En reparación" else None
    detalle["equipo"] = {"id": activo_id, "antes": anterior, "despues": estado, "motivo": trabajo}
    return campos, detalle


async def _registrar_cambio_estado(ticket, cambios, usuario, descripcion_evento="", *, session=None):
    actual, nuevo = ticket["estado"], cambios["estado"]
    ticket_id = ticket["_id"]
    await _registrar_evento(
        {**ticket, **cambios},
        "estado",
        descripcion_evento or f"Estado: {TITULOS_ESTADO.get(actual, actual)} → {TITULOS_ESTADO.get(nuevo, nuevo)}",
        actor=usuario,
        detalle={"estado_anterior": actual, "estado_nuevo": nuevo, "nota": cambios.get("nota_resolucion"), "pausa_motivo": cambios.get("pausa_motivo")},
        visible_usuario=True, session=session,
    )
    await registrar(
        "ticket.cerrar" if nuevo == ESTADO_CERRADO else "ticket.estado",
        usuario_id=usuario.get("_id"),
        usuario_nombre=usuario.get("nombre", ""),
        rol=usuario.get("rol", ""),
        entidad="ticket",
        entidad_id=ticket_id,
        resumen=f"{ticket.get('codigo')}: {actual} -> {nuevo}",
        antes={"estado": actual},
        despues={"estado": nuevo, "tecnico_id": cambios.get("tecnico_id", ticket.get("tecnico_id"))}, session=session,
    )


async def _guardar_intervencion(ticket, datos, usuario, cambios=None):
    db = get_db()
    version = datos["version_esperada"]
    actualizacion = {**(cambios or {}), "actualizado_en": utcnow()}
    filtro = {"_id": ticket["_id"], "estado": ticket["estado"], "actualizado_en": version}
    if version != ticket.get("actualizado_en"):
        raise Conflicto("El ticket cambió. Actualiza su ficha antes de guardar.")

    async def escribir(session):
        cerrando = bool(cambios and cambios.get("estado") == ESTADO_CERRADO)
        campos, detalle = await _datos_intervencion(ticket, datos, usuario, session=session, cerrando=cerrando)
        resultado = await db.tickets.update_one(filtro, {"$set": {**actualizacion, **campos}}, session=session)
        if not resultado.matched_count:
            raise Conflicto("El ticket cambió durante el guardado.")
        equipo_intervenido = detalle.get("equipo")
        if equipo_intervenido and equipo_intervenido["despues"] == "Dado de baja":
            await inventario_service.eliminar_activo(
                equipo_intervenido["id"], usuario=usuario, motivo=equipo_intervenido["motivo"], session=session,
            )
        await _registrar_evento(ticket, "intervencion", "Intervención registrada por TI", actor=usuario, detalle=detalle, session=session)
        if detalle.get("equipo"):
            await registrar(
                "ticket.estado_equipo", usuario_id=usuario["_id"], usuario_nombre=usuario.get("nombre", ""),
                rol=usuario["rol"], entidad="activo", entidad_id=detalle["equipo"]["id"],
                resumen=f"Estado de equipo actualizado en {ticket['codigo']}",
                antes={"estado": detalle["equipo"]["antes"]},
                despues={"estado": detalle["equipo"]["despues"], "ticket_id": ticket["_id"], "motivo": detalle["equipo"]["motivo"]},
                session=session,
            )
        if cambios and cambios.get("estado") == ESTADO_CERRADO:
            await _registrar_cambio_estado(ticket, cambios, usuario, f"Cerrado por {usuario.get('nombre')}", session=session)
        return detalle.get("equipo")

    async with db.client.start_session() as session:
        equipo = await session.with_transaction(escribir, write_concern=WriteConcern("majority"), max_commit_time_ms=10_000)
    if equipo:
        await notificaciones_service.avisar_participantes(
            ticket, titulo=f"Equipo actualizado: {ticket['codigo']}", mensaje=f"El equipo figura como {equipo['despues']}.",
            excluir=usuario["_id"], tipo="estado_equipo",
        )
    return equipo


async def registrar_intervencion(ticket_id: ObjectId, datos: dict[str, Any], *, usuario: dict[str, Any]) -> dict[str, Any]:
    ticket = await get_db().tickets.find_one({"_id": ticket_id, "eliminado": {"$ne": True}})
    if ticket is None:
        raise NoEncontrado("Ticket no encontrado.")
    _verificar_acceso(ticket, usuario)
    if not _puede_operar(ticket, usuario):
        raise Prohibido("La intervención corresponde al técnico responsable o a un administrador.")
    if ticket["estado"] not in ESTADOS_ABIERTOS:
        raise Conflicto("Reabre el ticket antes de registrar una intervención.")
    await _guardar_intervencion(ticket, datos, usuario)
    await notificaciones_service.publicar_ticket(ticket_id, "ticket_actualizado", {"intervencion": True})
    return await obtener(ticket_id, usuario=usuario)


async def cambiar_estado(ticket_id: ObjectId, datos: dict[str, Any], *, usuario: dict[str, Any]) -> dict[str, Any]:
    db = get_db()
    ticket = await db["tickets"].find_one({"_id": ticket_id})
    if ticket is None:
        raise NoEncontrado("Ticket no encontrado.")
    _verificar_acceso(ticket, usuario)
    es_tecnico = usuario.get("rol") in ("tecnico", "administrador")
    nuevo = datos["estado"]

    if not es_tecnico:
        # El usuario solo puede reabrir un ticket cerrado dentro de las reglas
        if nuevo == ESTADO_EN_PROGRESO and ticket.get("estado") == ESTADO_CERRADO:
            desde = ticket.get("cerrado_en") or ticket.get("resuelto_en") or ticket.get("creado_en")
            dias = (utcnow() - desde).days if desde else 99
            if dias > 15:
                raise Prohibido("Este ticket lleva mas de 15 dias cerrado. Contacta al soporte directamente.")
            return await _reabrir(ticket, usuario, motivo="Reapertura solicitada por el usuario")
        raise Prohibido("El estado del ticket lo gestiona el equipo de soporte.")

    actual = ticket.get("estado")
    if (nuevo == ESTADO_CERRADO or actual == ESTADO_CERRADO and nuevo == ESTADO_EN_PROGRESO) and not _puede_cerrar(ticket, usuario):
        levantar = "cerrar" if nuevo == ESTADO_CERRADO else "reabrir"
        raise Prohibido(f"No tienes permiso para {levantar} tickets de otra persona.")
    if nuevo == actual:
        return await obtener(ticket_id, usuario=usuario)
    if nuevo not in TRANSICIONES.get(actual, set()):
        etiquetas_estado = {
            ESTADO_NUEVO: "Nuevo",
            ESTADO_EN_PROGRESO: "En progreso",
            ESTADO_EN_ESPERA: "En espera",
            ESTADO_CERRADO: "Cerrado",
        }
        raise Conflicto(
            f"El ticket está {etiquetas_estado.get(actual, 'en un estado no disponible')} y no se puede cambiar a {etiquetas_estado.get(nuevo, 'ese estado')}.",
            detalles={"estado_actual": actual, "estado_nuevo": nuevo, "permitidos": sorted(TRANSICIONES.get(actual, set()))},
        )

    ahora = utcnow()
    cambios: dict[str, Any] = {"estado": nuevo, "actualizado_en": ahora}
    descripcion_evento = ""
    if nuevo == ESTADO_EN_PROGRESO and not ticket.get("primera_lectura_en"):
        cambios["primera_lectura_en"] = ahora
    if nuevo == ESTADO_EN_ESPERA:
        motivo = normalizar_texto(datos.get("pausa_motivo"))
        if not motivo:
            raise Validacion("Indica por qué se pone el ticket en espera.")
        cambios["pausa_motivo"] = motivo
        cambios["pausado_en"] = ahora
    if nuevo == ESTADO_CERRADO:
        cambios["cerrado_en"] = ahora
        cambios["cerrado_por"] = usuario.get("nombre")
        cambios["cerrado_por_id"] = usuario["_id"]
        cambios["tecnico_al_cierre_id"] = ticket.get("tecnico_id") or usuario["_id"]
        descripcion_evento = f"Cerrado por {usuario.get('nombre')}"
        if actual in ESTADOS_ABIERTOS:
            # Cerrar desde un estado abierto es un solo paso: se escribe la
            # solución y se archiva a la vez. Antes pasaba por «resuelto» y luego
            # por «cerrado»: dos estados que significaban lo mismo, y obligaban al
            # técnico a volver sobre el caso solo para terminarlo.
            nota = normalizar_texto(datos["intervencion"]["trabajo"] if datos.get("intervencion") else datos.get("nota_resolucion"))
            if not nota:
                raise Validacion("Escribe qué solución se aplicó antes de cerrar el ticket.")
            cambios["nota_resolucion"] = nota
            # `resuelto_en` se sigue escribiendo aunque el estado ya no sea
            # «resuelto»: es la marca de cuándo se resolvió el caso, y de ahí
            # salen los tiempos de resolución, el cumplimiento de SLA y las
            # valoraciones. El nombre del campo es histórico; lo que cuenta es la
            # fecha.
            resultado_cierre = (datos.get("intervencion") or {}).get("resultado_cierre") or "solucionado"
            cambios["resultado_cierre"] = resultado_cierre
            cambios["resuelto_en"] = None if resultado_cierre == "sin_solucion" else ahora
            cambios["resuelto_por"] = None if resultado_cierre == "sin_solucion" else usuario.get("nombre")
            if resultado_cierre == "sin_solucion":
                cambios["tiempo_resolucion_min"] = None
            elif ticket.get("creado_en"):
                transcurrido = await sla_service.minutos_laborables_entre(ticket["creado_en"], ahora)
                cambios["tiempo_resolucion_min"] = round(transcurrido, 1)
    if nuevo in (ESTADO_EN_PROGRESO,) and ticket.get("estado") in ESTADOS_CERRADOS:
        cambios["veces_reabierto"] = int(ticket.get("veces_reabierto", 0)) + 1
        cambios["reabierto_en"] = ahora
        descripcion_evento = "Reabierto"

    intervencion = datos.get("intervencion")
    if nuevo == ESTADO_CERRADO and not intervencion and ticket.get("equipo_en_reparacion_id"):
        raise Validacion("Registra la conclusión de la reparación o un reemplazo antes de cerrar.")
    if intervencion and nuevo != ESTADO_CERRADO:
        raise Validacion("La intervención integrada corresponde al cierre del ticket.")
    if intervencion:
        queda_en_reparacion = intervencion.get("estado_equipo") == "En reparación" or (
            ticket.get("equipo_en_reparacion_id") and not intervencion.get("estado_equipo")
        )
        if queda_en_reparacion and not intervencion.get("restablecido_sustitucion"):
            raise Validacion("Mantén el ticket abierto si el servicio sigue pendiente de reparación.")
        if intervencion.get("estado_equipo") == "Inoperativo" and not (
            intervencion.get("resultado_cierre") == "sin_solucion" or intervencion.get("restablecido_sustitucion")
        ):
            raise Validacion("Si el equipo queda inoperativo, registra un reemplazo o indica que el cierre es sin solución.")
        await _guardar_intervencion(ticket, intervencion, usuario, cambios)
    elif nuevo == ESTADO_EN_PROGRESO and actual in ESTADOS_CERRADOS:
        cambios = await _guardar_reapertura(ticket, cambios)
    else:
        resultado = await db["tickets"].update_one(
            {"_id": ticket_id, "estado": actual, "tecnico_id": ticket.get("tecnico_id"), "actualizado_en": ticket.get("actualizado_en")},
            {"$set": cambios},
        )
        if not resultado.matched_count:
            raise Conflicto("El estado o la asignación cambió en otra cuenta. Actualiza la ficha antes de continuar.")
    if not intervencion:
        await _registrar_cambio_estado(ticket, cambios, usuario, descripcion_evento)
    if nuevo == ESTADO_CERRADO and actual in ESTADOS_ABIERTOS:
        await notificaciones_service.avisar_participantes(
            ticket,
            titulo=f"{'Ticket cerrado sin solución' if cambios.get('resultado_cierre') == 'sin_solucion' else 'Problema resuelto'}: {ticket.get('codigo')}",
            mensaje=(cambios.get("nota_resolucion") or "")[:300],
            excluir=usuario.get("_id"),
        )
    if nuevo == ESTADO_EN_PROGRESO and actual in ESTADOS_CERRADOS:
        await notificaciones_service.avisar_participantes(
            ticket, titulo=f"Incidencia reabierta: {ticket['codigo']}",
            mensaje="El equipo TI retomó la atención.", excluir=usuario["_id"],
        )
    if nuevo == ESTADO_EN_ESPERA:
        await notificaciones_service.avisar_participantes(
            ticket, titulo=f"Incidencia en espera: {ticket['codigo']}",
            mensaje="El equipo TI actualizará el ticket cuando pueda continuar.", excluir=usuario["_id"],
        )
    await notificaciones_service.publicar_ticket(ticket_id, "ticket_estado", {"estado": nuevo})
    return await obtener(ticket_id, usuario=usuario)


async def _guardar_reapertura(ticket: dict[str, Any], cambios: dict[str, Any]) -> dict[str, Any]:
    db = get_db()
    tecnico_id = ticket.get("tecnico_id")
    criterio = {"_id": ticket["_id"], "estado": ticket.get("estado"), "eliminado": {"$ne": True},
                "tecnico_id": tecnico_id, "actualizado_en": ticket.get("actualizado_en")}

    async def guardar(session: AsyncClientSession) -> dict[str, Any]:
        actualizacion = {**cambios}
        if tecnico_id:
            try:
                await _reservar_asignacion(tecnico_id, session=session)
            except NoEncontrado:
                actualizacion.update(tecnico_id=None, tecnico_nombre=None)
        resultado = await db["tickets"].update_one(criterio, {"$set": actualizacion}, session=session)
        if not resultado.matched_count:
            raise Conflicto("El ticket cambió en otra cuenta. Actualiza la ficha antes de reabrirlo.")
        return actualizacion

    async with db.client.start_session() as session:
        return await session.with_transaction(guardar, write_concern=WriteConcern("majority"), max_commit_time_ms=10_000)


async def _reabrir(ticket: dict[str, Any], usuario: dict[str, Any], *, motivo: str) -> dict[str, Any]:
    ahora = utcnow()
    cambios = {
        "estado": ESTADO_EN_PROGRESO,
        "veces_reabierto": int(ticket.get("veces_reabierto", 0)) + 1,
        "reabierto_en": ahora,
        "actualizado_en": ahora,
        "ultima_reapertura": {"usuario": usuario.get("nombre"), "motivo": motivo, "fecha": ahora},
    }
    cambios = await _guardar_reapertura(ticket, cambios)
    await _registrar_evento(
        {**ticket, **cambios},
        "reabierto",
        f"Reabierto por {usuario.get('nombre')}: {motivo}",
        actor=usuario,
        visible_usuario=True,
    )
    await registrar(
        "ticket.reabrir",
        usuario_id=usuario.get("_id"),
        usuario_nombre=usuario.get("nombre", ""),
        rol=usuario.get("rol", ""),
        entidad="ticket",
        entidad_id=ticket["_id"],
        resumen=f"{ticket.get('codigo')} reabierto",
        antes={"estado": ticket.get("estado")},
        despues={"estado": ESTADO_EN_PROGRESO, "motivo": motivo,
                 "tecnico_id": cambios.get("tecnico_id", ticket.get("tecnico_id"))},
    )
    await notificaciones_service.avisar_participantes(
        ticket,
        titulo=f"Ticket reabierto: {ticket.get('codigo')}",
        mensaje=motivo,
        excluir=usuario.get("_id"),
        tipo="alerta",
    )
    return await obtener(ticket["_id"], usuario=usuario)


async def eliminar(ticket_id: ObjectId, *, usuario: dict[str, Any], motivo: str | None = None) -> None:
    db = get_db()
    ticket = await db["tickets"].find_one({"_id": ticket_id})
    if ticket is None:
        raise NoEncontrado("Ticket no encontrado.")
    if not tiene_permiso(usuario, "tickets.eliminar"):
        raise Prohibido("No tienes permiso para eliminar tickets.")
    await db["tickets"].update_one(
        {"_id": ticket_id},
        {"$set": {"eliminado_en": utcnow(), "eliminado_por": usuario.get("nombre"), "eliminado": True}},
    )
    await registrar(
        "ticket.eliminar",
        usuario_id=usuario.get("_id"),
        usuario_nombre=usuario.get("nombre", ""),
        rol=usuario.get("rol", ""),
        entidad="ticket",
        entidad_id=ticket_id,
        resultado="eliminado",
        resumen=f"{ticket.get('codigo')} eliminado",
        antes={"codigo": ticket.get("codigo"), "estado": ticket.get("estado")},
        contexto={"motivo": motivo},
    )
    await notificaciones_service.publicar_ticket(ticket_id, "ticket_eliminado", {})


# ── Chat (solo tickets reportados por un usuario) ────────────
async def enviar_mensaje(ticket_id: ObjectId, cuerpo: str, adjuntos: list[str], *, usuario: dict[str, Any]) -> dict[str, Any]:
    """Endpoint de mensajes. Rechaza tickets sin chat en el backend."""
    db = get_db()
    ticket = await db["tickets"].find_one({"_id": ticket_id, "eliminado": {"$ne": True}})
    if ticket is None:
        raise NoEncontrado("Ticket no encontrado.")
    # Primero el acceso y despues el estado del chat: al reves, un trabajador
    # distinguia un ticket ajeno (que existe) de uno inventado por la respuesta.
    _verificar_acceso(ticket, usuario)
    if not await _resolver_estado_chat(ticket):
        raise Prohibido(
            "Este ticket no tiene chat habilitado porque la persona afectada no tiene una cuenta activa en el sistema.",
            codigo="sin_chat",
        )
    texto = normalizar_texto(cuerpo)
    if not texto and not adjuntos:
        raise Validacion("Escribe un mensaje o adjunta un archivo.")
    ids_adjuntos = [a_id(a) for a in adjuntos]
    if len(adjuntos) > 5 or any(a is None for a in ids_adjuntos) or len(set(ids_adjuntos)) != len(ids_adjuntos):
        raise Validacion("Selecciona hasta 5 archivos válidos y sin repetir.")
    mensaje_id = ObjectId()
    if ids_adjuntos:
        disponibles = {"_id": {"$in": ids_adjuntos}, "subido_por": usuario.get("_id"), "ambito": "ticket", "ticket_id": None, "mensaje_id": None}
        if await db["adjuntos"].count_documents(disponibles) != len(ids_adjuntos):
            raise Prohibido("Algún adjunto no te pertenece o ya está vinculado a otro mensaje.")
        vinculados = await db["adjuntos"].update_many(disponibles, {"$set": {"ticket_id": ticket_id, "mensaje_id": mensaje_id}})
        if vinculados.modified_count != len(ids_adjuntos):
            await db["adjuntos"].update_many({"mensaje_id": mensaje_id}, {"$set": {"ticket_id": None, "mensaje_id": None}})
            raise Validacion("Los adjuntos cambiaron. Vuelve a seleccionarlos.")
    documento = {
        "_id": mensaje_id,
        "ticket_id": ticket_id,
        "conversacion_id": ticket["conversacion_id"],
        "autor_id": usuario.get("_id"),
        "autor_nombre": usuario.get("nombre", ""),
        "autor_rol": usuario.get("rol", "usuario"),
        "cuerpo": texto,
        "adjuntos": list(adjuntos),
        "leido_por_tecnico": usuario.get("rol") in ("tecnico", "administrador"),
        "creado_en": utcnow(),
        "es_ia": False,
    }
    try:
        resultado = await db["ticket_mensajes"].insert_one(documento)
    except Exception:
        await db["adjuntos"].update_many({"mensaje_id": mensaje_id}, {"$set": {"ticket_id": None, "mensaje_id": None}})
        raise
    documento["id"] = resultado.inserted_id
    await db["tickets"].update_one({"_id": ticket_id}, {"$set": {"actualizado_en": utcnow()}})
    await _registrar_evento(
        ticket,
        "mensaje",
        f"{usuario.get('nombre')} escribio en el chat",
        actor=usuario,
        visible_usuario=True,
    )
    await registrar(
        "ticket.chat",
        usuario_id=usuario.get("_id"),
        usuario_nombre=usuario.get("nombre", ""),
        rol=usuario.get("rol", ""),
        entidad="ticket",
        entidad_id=ticket_id,
        resumen=f"Mensaje en {ticket.get('codigo')}",
        contexto={"caracteres": len(texto)},
    )
    if usuario.get("rol") == "usuario":
        cerrado = ticket.get('estado') in ESTADOS_CERRADOS
        consulta_destinos = {'_id': ticket['tecnico_id'], 'activo': True} if ticket.get('tecnico_id') else {'rol': {'$in': ['tecnico', 'administrador']}, 'activo': True}
        async for destinatario in db.usuarios.find(consulta_destinos, {'_id': 1}):
            if destinatario['_id'] != usuario.get('_id'):
                await notificaciones_service.crear(destinatario['_id'], f"{'Mensaje en ticket finalizado' if cerrado else 'Nuevo mensaje'}: {ticket.get('codigo')}", texto[:120] or 'Se adjuntó un archivo', tipo='mensaje_cerrado' if cerrado else 'mensaje', ticket_id=ticket_id)
    else:
        await notificaciones_service.avisar_participantes(
            ticket,
            titulo=f"Respuesta de soporte: {ticket.get('codigo')}",
            mensaje=texto[:120] or "Se adjunto un archivo",
            excluir=usuario.get("_id"),
            tipo="mensaje",
        )
    await notificaciones_service.publicar_ticket(
        ticket_id,
        "mensaje",
        {
            "id": str(resultado.inserted_id),
            "cuerpo": texto,
            "autor_nombre": usuario.get("nombre"),
            "autor_rol": usuario.get("rol"),
            "creado_en": ahora_iso(),
        },
    )
    return documento


def ahora_iso() -> str:
    return utcnow().isoformat()


async def mensajes(ticket_id: ObjectId, *, usuario: dict[str, Any], desde: Any = None) -> list[dict[str, Any]]:
    db = get_db()
    ticket = await db["tickets"].find_one({"_id": ticket_id})
    if ticket is None:
        raise NoEncontrado("Ticket no encontrado.")
    # El acceso se comprueba antes de decir si hay chat; si no, la respuesta
    # vacia confirmaba la existencia de tickets ajenos.
    _verificar_acceso(ticket, usuario)
    if not await _resolver_estado_chat(ticket):
        return []
    consulta: dict[str, Any] = {"ticket_id": ticket_id}
    if desde:
        consulta["creado_en"] = {"$gt": desde}
    documentos = await (db["ticket_mensajes"].find(consulta).sort("creado_en", 1).to_list(None))
    ids_autores = {doc["autor_id"] for doc in documentos if doc.get("autor_id") and not doc.get("es_ia")}
    if usuario.get("rol") == "usuario":
        ids_autores &= {usuario["_id"], ticket.get("tecnico_id")}
    return await _resumenes_autores(documentos, ids_autores)


async def notas_del_ticket(ticket_id: ObjectId, *, usuario: dict[str, Any]) -> list[dict[str, Any]]:
    if usuario.get("rol") not in ("tecnico", "administrador"):
        raise Prohibido("Las notas internas son del equipo de soporte.")
    notas = await get_db().notas_internas.find({"ticket_id": ticket_id}).sort("creado_en", -1).to_list(None)
    return await _resumenes_autores(notas, {n["autor_id"] for n in notas if n.get("autor_id")})


async def _resumenes_autores(documentos, ids_autores):
    fotos = await _ids_con_foto(ids_autores)
    for documento in documentos:
        documento["id"] = documento.pop("_id")
        documento["autor_tiene_foto"] = not documento.get("es_ia") and documento.get("autor_id") in fotos
    return documentos


# ── Notas internas ───────────────────────────────────────────
async def crear_nota(ticket_id: ObjectId, cuerpo: str, adjuntos: list[str], *, usuario: dict[str, Any]) -> dict[str, Any]:
    db = get_db()
    ticket = await db["tickets"].find_one({"_id": ticket_id})
    if ticket is None:
        raise NoEncontrado("Ticket no encontrado.")
    if usuario.get("rol") == "usuario":
        raise Prohibido("Las notas internas son del equipo de soporte.")
    texto = normalizar_texto(cuerpo)
    if not texto and not adjuntos:
        raise Validacion("Escribe la nota o adjunta un archivo.")
    adjuntos_nota = _adjuntos_disponibles(adjuntos, usuario, nota=True)
    await _verificar_adjuntos_propios(adjuntos_nota)
    documento = {
        "ticket_id": ticket_id,
        "autor_id": usuario.get("_id"),
        "autor_nombre": usuario.get("nombre", ""),
        "cuerpo": texto,
        "adjuntos": list(adjuntos),
        "creado_en": utcnow(),
    }
    resultado = await db["notas_internas"].insert_one(documento)
    documento["id"] = resultado.inserted_id
    if adjuntos:
        await db["adjuntos"].update_many(
            adjuntos_nota,
            {"$set": {"ticket_id": ticket_id, "nota_id": resultado.inserted_id}},
        )
    await db["tickets"].update_one({"_id": ticket_id}, {"$set": {"actualizado_en": utcnow()}})
    await _registrar_evento(
        ticket,
        "nota",
        f"{usuario.get('nombre')} agrego una nota interna",
        actor=usuario,
        visible_usuario=False,
    )
    await registrar(
        "ticket.nota",
        usuario_id=usuario.get("_id"),
        usuario_nombre=usuario.get("nombre", ""),
        rol=usuario.get("rol", ""),
        entidad="ticket",
        entidad_id=ticket_id,
        resumen=f"Nota interna en {ticket.get('codigo')}",
    )
    await notificaciones_service.publicar_ticket(ticket_id, "nota", {"id": str(resultado.inserted_id)})
    return documento


async def eliminar_nota(nota_id, *, usuario: dict[str, Any]) -> None:
    db = get_db()
    if not tiene_permiso(usuario, "tickets.eliminar"):
        raise Prohibido("No tienes permiso para eliminar notas.")
    await db["notas_internas"].delete_one({"_id": nota_id})
    await registrar(
        "ticket.nota",
        usuario_id=usuario.get("_id"),
        usuario_nombre=usuario.get("nombre", ""),
        rol=usuario.get("rol", ""),
        entidad="nota_interna",
        entidad_id=nota_id,
        resultado="eliminado",
        resumen="Nota interna eliminada",
    )


# ── Valoracion ───────────────────────────────────────────────
async def valorar(ticket_id: ObjectId, puntuacion: int, comentario: str | None, *, usuario: dict[str, Any]) -> dict[str, Any]:
    db = get_db()
    ticket = await db["tickets"].find_one({"_id": ticket_id})
    if ticket is None:
        raise NoEncontrado("Ticket no encontrado.")
    _verificar_acceso(ticket, usuario)
    if ticket.get("estado") not in ESTADOS_CERRADOS:
        raise Prohibido("Puedes valorar cuando el ticket esté cerrado.")
    if usuario.get('_id') not in {ticket.get('reportante_id'), ticket.get('afectado_id')}:
        raise Prohibido('Solo quien reportó o la persona afectada puede valorar la atención.')
    if ticket.get("valorado_por") or ticket.get('satisfaccion') is not None:
        raise Conflicto("Este ticket ya fue valorado.")
    tecnico_valorado = ticket.get("tecnico_al_cierre_id") or ticket.get("tecnico_id")
    resultado = await db["tickets"].update_one(
        {"_id": ticket_id, 'estado': {'$in': list(ESTADOS_CERRADOS)}, 'valorado_por': None, 'satisfaccion': None,
         "cerrado_en": ticket.get("cerrado_en"), "tecnico_id": ticket.get("tecnico_id")},
        {"$set": {"satisfaccion": puntuacion, "valoracion_comentario": comentario, "valorado_por": usuario.get("_id"),
                  "valorado_en": utcnow(), "tecnico_valorado_id": tecnico_valorado}},
    )
    if not resultado.modified_count:
        raise Conflicto('El ticket ya fue valorado o cambió de estado. Actualiza el reporte.')
    await registrar(
        "ticket.encuesta",
        usuario_id=usuario.get("_id"),
        usuario_nombre=usuario.get("nombre", ""),
        rol=usuario.get("rol", ""),
        entidad="ticket",
        entidad_id=ticket_id,
        resumen=f"{ticket.get('codigo')} valorado con {puntuacion}/5",
        despues={"puntuacion": puntuacion},
    )
    if tecnico_valorado and tecnico_valorado != usuario.get("_id"):
        await notificaciones_service.crear(
            tecnico_valorado,
            f"Valoracion de {ticket.get('codigo')}",
            f"{usuario.get('nombre')} valoró la atención con {puntuacion} de 5.",
            tipo="satisfaccion",
            ticket_id=ticket_id,
        )
    return {"satisfaccion": puntuacion}


# ── Habilitar chat cuando un usuario adopta un ticket ────────
async def adoptar_por_usuario(ticket_id, usuario: dict[str, Any]) -> dict[str, Any]:
    """Si un usuario con cuenta reporta/confirma un ticket creado por el equipo TI,
    el chat se habilita desde ese momento y se conserva la trazabilidad del cambio."""
    db = get_db()
    ticket = await db["tickets"].find_one({"_id": ticket_id})
    if ticket is None:
        raise NoEncontrado("Ticket no encontrado.")
    _verificar_acceso(ticket, usuario)
    if tiene_chat(ticket):
        return {"sin_cambios": True, "tiene_chat": True}
    ahora = utcnow()
    conversacion_id = nuevo_id()
    await db["tickets"].update_one(
        {"_id": ticket_id},
        {
            "$set": {
                "conversacion_id": conversacion_id,
                "origen_adopcion": {
                    "fecha": ahora,
                    "usuario": usuario.get("nombre"),
                    "origen_anterior": ticket.get("origen"),
                },
                "reportante_id": ticket.get("reportante_id"),
                "actualizado_en": ahora,
            }
        },
    )
    await _registrar_evento(
        ticket,
        "chat_habilitado",
        f"{usuario.get('nombre')} confirmo el problema desde su cuenta: el chat quedo habilitado",
        actor=usuario,
        visible_usuario=True,
        detalle={"origen_anterior": ticket.get("origen")},
    )
    await registrar(
        "ticket.actualizar",
        usuario_id=usuario.get("_id"),
        usuario_nombre=usuario.get("nombre", ""),
        rol=usuario.get("rol", ""),
        entidad="ticket",
        entidad_id=ticket_id,
        resumen=f"Chat habilitado en {ticket.get('codigo')} por confirmacion del usuario",
        antes={"origen": ticket.get("origen"), "tiene_chat": False},
        despues={"tiene_chat": True},
    )
    return {"tiene_chat": True}


async def registrar_intervencion_ia(ticket_id, resumen: str, tipo: str, detalle: dict[str, Any]) -> None:
    db = get_db()
    ticket = await db["tickets"].find_one({"_id": ticket_id}) or {"_id": ticket_id}
    await _registrar_evento(ticket, tipo, resumen, detalle=detalle, visible_usuario=False, origen_ia=True)
