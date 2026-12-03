"""Resumen del panel TI: cifras de cabecera con datos reales y acciones siguientes."""

from __future__ import annotations

from calendar import monthrange
from datetime import timedelta
from typing import Any

from app.core.db import agregar, get_db
from app.core.time import business_tz, local_date, utcnow
from app.domain.constants import ESTADOS_ABIERTOS, ESTADOS_CERRADOS
from app.services import analitica_service, calidad_service, catalogo_service, historial_inventario_service, horario_service, ticket_service


async def resumen(sesion) -> dict[str, Any]:
    db = get_db()
    usuario = sesion.usuario
    hoy = local_date()
    periodo = {"fecha_desde": hoy - timedelta(days=29), "fecha_hasta": hoy}
    recientes = ticket_service.consulta_listado(periodo, usuario=usuario)
    ahora = utcnow()

    async def contar(**filtros):
        criterio = ticket_service.consulta_listado(filtros, usuario=usuario, momento=ahora)
        return await db["tickets"].count_documents(criterio)

    if not sesion.es_tecnico:
        abiertos = await contar(**periodo, solo_abiertos=True)
        return {
            "es_usuario": True,
            "tickets_abiertos": abiertos,
            "tickets_mios": abiertos,
            "mis_equipos": await db["activos"].count_documents({"responsable_id": sesion.id, "activo": {"$ne": False}}),
            "ultimas_actualizaciones": await _ultima_actualizacion(db, recientes),
        }

    abiertos = await contar(solo_abiertos=True)
    sin_asignar = await contar(vista="sin_asignar")
    criticos = await contar(vista="criticos")
    mios = await contar(tecnico_id=sesion.id, solo_abiertos=True)
    gestion, cierres = await _indicadores_gestion(recientes, periodo)
    resueltos = cierres.get("total", 0)
    cumplimiento = round(100 * (1 - cierres["incumplidos"] / resueltos), 1) if resueltos else None
    riesgo = await contar(sla="riesgo", solo_abiertos=True)
    total_activos = await db["activos"].count_documents({"activo": {"$ne": False}})
    calidad = await calidad_service.resumen(limite_pendientes=6)
    panel = await horario_service.panel_equipo()
    carga = sorted(panel, key=lambda t: t.get("porcentaje_carga", 0), reverse=True)
    oficinas = await analitica_service.ranking_oficinas({"periodo": "30d"})
    top_oficinas = [
        {"oficina": fila["oficina"], "total": fila["total"]} for fila in oficinas["items"][:5]
    ]
    top_categorias = await agregar(
        "tickets",
        [
            {"$match": recientes},
            {"$group": {"_id": {"$ifNull": ["$categoria", ""]}, "total": {"$sum": 1}}},
            {"$sort": {"total": -1}},
            {"$limit": 5},
        ],
    )
    from app.services import campana_service

    return {
        "es_usuario": False,
        "gestion": gestion,
        "tickets_abiertos": abiertos,
        "tickets_sin_asignar": sin_asignar,
        "tickets_sla_riesgo": riesgo,
        "tickets_criticos": criticos,
        "tickets_mios": mios,
        "tickets_resueltos_periodo": resueltos,
        "tiempo_medio_resolucion_min": _redondear(cierres.get("tiempo"), 1),
        "cumplimiento_sla": cumplimiento,
        "satisfaccion_promedio": _redondear(cierres.get("satisfaccion"), 2),
        "total_activos": total_activos,
        "activos_con_datos_faltantes": calidad["total_activos"] - calidad["con_datos_completos"],
        "completitud_inventario": calidad["porcentaje_global"],
        "usuarios_activos": await db["usuarios"].count_documents({"activo": True}),
        "zonas": await db["zonas"].count_documents({"activa": True}),
        "oficinas": await db["oficinas"].count_documents({"activa": True}),
        "equipo_disponible": sum(1 for t in panel if t["estado"] == "disponible"),
        "equipo_total": len(panel),
        "tecnico_mas_carga": carga[0]["tecnico_nombre"] if carga else None,
        "top_oficinas": top_oficinas,
        "top_categorias": [{"categoria": c["_id"] or "Sin clasificar", "total": c["total"]} for c in top_categorias],
        "pendientes_calidad": calidad["pendientes"],
        "campana_activa": await campana_service.campana_activa(),
        "ultimas_actualizaciones": await _ultima_actualizacion(db, ticket_service.consulta_listado({}, usuario=usuario)),
        "actualizado_en": utcnow(),
        "puede_ver_reportes": sesion.tiene("reportes.ver"),
        "puede_gestionar_inventario": sesion.tiene("equipos.editar") or sesion.es_admin,
    }


async def resumen_ejecutivo(sesion, dias: int, ubicacion: dict) -> dict[str, Any]:
    hoy = local_date()
    ahora = utcnow()
    mensual = dias == 0
    alcance_actual = ticket_service.consulta_listado(ubicacion, usuario=sesion.usuario, momento=ahora)
    if mensual:
        fechas_historicas = ticket_service.consulta_listado({**ubicacion, "fecha_hasta": hoy}, usuario=sesion.usuario, momento=ahora)
        primero = await get_db().tickets.find_one(fechas_historicas, {"creado_en": 1}, sort=[("creado_en", 1)])
        fecha_desde = local_date(primero["creado_en"]) if primero else hoy
    else:
        fecha_desde = hoy - timedelta(days=dias - 1)
    filtros = {**ubicacion, "fecha_desde": fecha_desde, "fecha_hasta": hoy}
    criterio = ticket_service.consulta_listado(filtros, usuario=sesion.usuario, momento=ahora)
    gestion, cierres = await _indicadores_gestion(
        criterio, filtros, ubicacion=ubicacion, incluir_codigos=sesion.tiene("equipos.ver"), mensual=mensual,
    )
    criterios_operativos = {
        "criticos": {"vista": "criticos"},
        "vencidos": {"sla": "vencido"},
        "sin_asignar": {"vista": "sin_asignar"},
        "sla_riesgo": {"sla": "riesgo"},
        "mios": {"tecnico_id": sesion.id},
    }
    facet = {
        clave: [{"$match": ticket_service.consulta_listado(
            {**extra, "solo_abiertos": True}, usuario=sesion.usuario, momento=ahora,
        )}, {"$count": "total"}]
        for clave, extra in criterios_operativos.items()
    }
    facet["fallas"] = [
        {"$match": ticket_service.consulta_listado({**filtros, "falla_fisica_confirmada": True}, usuario=sesion.usuario)},
        {"$group": {"_id": "$activo_diagnostico_id"}}, {"$count": "total"},
    ]
    (operacion,) = await agregar("tickets", [{"$match": alcance_actual}, {"$facet": facet}], maxTimeMS=8000)
    por_cierre = ticket_service.consulta_listado({**filtros, "fecha_por": "cierre"}, usuario=sesion.usuario, momento=ahora)
    cerrados = await agregar("tickets", [
        {"$match": por_cierre},
        {"$group": {
            "_id": _fecha_local({"$ifNull": ["$cerrado_en", "$resuelto_en"]}, mensual=mensual),
            "total": {"$sum": 1},
        }},
    ], maxTimeMS=8000)
    cierres_por_dia = {fila["_id"]: fila["total"] for fila in cerrados}
    for punto in gestion["serie"]:
        punto["cerrados"] = cierres_por_dia.get(punto["fecha"], 0)
    estados = gestion["estados"]
    return {
        "gestion": gestion,
        "total": sum(estados.values()),
        "abiertos": sum(estados.get(estado, 0) for estado in ESTADOS_ABIERTOS),
        "cerrados": cierres.get("total", 0),
        "satisfaccion_promedio": _redondear(cierres.get("satisfaccion"), 2),
        "actualizado_en": ahora,
        "tecnico_id": str(sesion.id),
        **{clave: filas[0]["total"] if filas else 0 for clave, filas in operacion.items()},
    }


def _fecha_local(fecha, *, mensual=False):
    return {"$dateToString": {"format": "%Y-%m-01" if mensual else "%Y-%m-%d", "date": fecha, "timezone": business_tz().key}}


def _redondear(valor, decimales):
    return round(valor, decimales) if valor is not None else None


async def _indicadores_gestion(
    consulta: dict, periodo: dict, *, ubicacion: dict | None = None, incluir_codigos: bool = False, mensual: bool = False,
) -> tuple[dict, dict]:
    dimensiones = {
        "oficinas": ("oficina_id", "oficina_nombre"),
        "zonas": ("zona_id", "zona_nombre"),
        "equipos": ("activo_id", "activo_nombre"),
        "conjuntos": ("conjunto_id", "conjunto_nombre"),
        "tipos": ("activo_tipo", "activo_tipo"),
        "programas": ("sistema_afectado", "sistema_afectado"),
        "reportantes": ("reportante_id", "reportante_nombre"),
        "afectados": ("afectado_id", "afectado_nombre"),
        "categorias": ("categoria", "categoria"),
    }
    agrupaciones = {}
    for grupo, (campo, nombre) in dimensiones.items():
        filtro: dict[str, Any] = {campo: {"$exists": True, "$nin": [None, ""]}}
        if grupo == "afectados":
            filtro["reporte_para"] = {"$ne": "oficina"}
        datos_ubicacion = (
            {"oficina": {"$first": "$oficina_nombre"}, "zona": {"$first": "$zona_nombre"}}
            if grupo in {"equipos", "conjuntos"} else {}
        )
        agrupaciones[grupo] = [
            {"$match": filtro},
            {"$group": {"_id": f"${campo}", "nombre": {"$first": f"${nombre}"}, "total": {"$sum": 1}, **datos_ubicacion,
                        "cerrados": {"$sum": {"$cond": [{"$in": ["$estado", list(ESTADOS_CERRADOS)]}, 1, 0]}}}},
            {"$sort": {"total": -1, "_id": 1}}, {"$limit": 5},
        ]
    agrupaciones["dias"] = [{"$group": {
        "_id": _fecha_local("$creado_en", mensual=mensual),
        "total": {"$sum": 1},
    }}]
    agrupaciones["estados"] = [{"$group": {"_id": "$estado", "total": {"$sum": 1}}}]
    agrupaciones["cierres"] = [
        {"$match": {"estado": {"$in": list(ESTADOS_CERRADOS)}}},
        {"$group": {"_id": None, "total": {"$sum": 1}, "tiempo": {"$avg": "$tiempo_resolucion_min"},
                    "satisfaccion": {"$avg": "$satisfaccion"},
                    "valoraciones": {"$sum": {"$cond": [{"$isNumber": "$satisfaccion"}, 1, 0]}},
                    "incumplidos": {"$sum": {"$cond": ["$sla_incumplido", 1, 0]}}}},
    ]
    db = get_db()
    pipeline = [{"$match": consulta}, {"$sort": {"creado_en": -1, "_id": -1}}]
    legado = await db.tickets.find_one({**consulta, "conjunto_id": {"$exists": False},
                                        "activo_id": {"$type": "objectId"}}, {"_id": 1})
    if legado:
        expresion = await historial_inventario_service.expresion_conjunto_historico()
        pipeline.append({"$set": {"conjunto_id": expresion}})
    filas = await agregar("tickets", [*pipeline, {"$facet": agrupaciones}], maxTimeMS=8000)
    inventario = await agregar("activos", [
        {"$match": {"activo": {"$ne": False}, **(ubicacion or {})}},
        {"$group": {"_id": "$estado", "total": {"$sum": 1},
                    "faltantes": {"$sum": {"$cond": [{"$gt": [{"$ifNull": ["$faltantes_count", 0]}, 0]}, 1, 0]}}}},
        {"$sort": {"total": -1, "_id": 1}},
    ], maxTimeMS=8000)
    tablero = filas[0] if filas else {}
    cierres = next(iter(tablero.get("cierres", [])), {})
    desde, hasta = periodo["fecha_desde"], periodo["fecha_hasta"]
    por_dia = {fila["_id"]: fila["total"] for fila in tablero.get("dias", [])}
    if mensual:
        serie = []
        mes = desde.replace(day=1)
        while mes <= hasta:
            fin = mes.replace(day=monthrange(mes.year, mes.month)[1])
            serie.append({"fecha": mes.isoformat(), "hasta": min(fin, hasta).isoformat(), "valor": por_dia.get(mes.isoformat(), 0)})
            mes = fin + timedelta(days=1)
    else:
        dias = [(desde + timedelta(days=i)).isoformat() for i in range((hasta - desde).days + 1)]
        serie = [{"fecha": dia, "valor": por_dia.get(dia, 0)} for dia in dias]
    sin_nombre = [f["_id"] for f in tablero.get("conjuntos", []) if not f.get("nombre")]
    if sin_nombre:
        nombres = {c["_id"]: c.get("nombre") async for c in db.conjuntos.find({"_id": {"$in": sin_nombre}}, {"nombre": 1})}
        for fila in tablero["conjuntos"]:
            fila["nombre"] = fila.get("nombre") or nombres.get(fila["_id"])
    codigos: dict[Any, Any] = {}
    responsables: dict[Any, str | None] = {}
    responsable_ids_pendientes: dict[Any, Any] = {}
    if tablero.get("equipos"):
        ids_eq = [fila["_id"] for fila in tablero["equipos"]]
        proyeccion_eq = {"responsable_nombre": 1, "responsable_id": 1, **({"codigo_patrimonial": 1} if incluir_codigos else {})}
        async for a in db.activos.find({"_id": {"$in": ids_eq}}, proyeccion_eq):
            if incluir_codigos:
                codigos[a["_id"]] = a.get("codigo_patrimonial")
            if a.get("responsable_nombre"):
                responsables[a["_id"]] = a["responsable_nombre"]
            elif a.get("responsable_id"):
                responsable_ids_pendientes[a["_id"]] = a["responsable_id"]
    if tablero.get("conjuntos"):
        ids_cj = [fila["_id"] for fila in tablero["conjuntos"]]
        async for c in db.conjuntos.find({"_id": {"$in": ids_cj}}, {"responsable_nombre": 1, "responsable_id": 1}):
            if c.get("responsable_nombre"):
                responsables[c["_id"]] = c["responsable_nombre"]
            elif c.get("responsable_id"):
                responsable_ids_pendientes[c["_id"]] = c["responsable_id"]
    if responsable_ids_pendientes:
        usuarios = {u["_id"]: u.get("nombre") async for u in db.usuarios.find(
            {"_id": {"$in": list(set(responsable_ids_pendientes.values()))}}, {"nombre": 1},
        )}
        for entidad_id, uid in responsable_ids_pendientes.items():
            if usuarios.get(uid):
                responsables[entidad_id] = usuarios[uid]
    inventario_agrupado: dict[str | None, int] = {}
    for f in inventario:
        raw = f["_id"]
        estado_canon = catalogo_service.normalizar_estado_activo(raw) if isinstance(raw, str) and raw.strip() else ""
        clave_estado = estado_canon or None
        inventario_agrupado[clave_estado] = inventario_agrupado.get(clave_estado, 0) + f["total"]
    return {
        "desde": periodo["fecha_desde"], "hasta": periodo["fecha_hasta"],
        "valoraciones": cierres.get("valoraciones", 0),
        "serie": serie,
        "estados_inventario_configurados": await catalogo_service.listar("estados_activo"),
        "dimensiones": {grupo: [
            {"valor": str(f["_id"]), "nombre": f.get("nombre") or "Sin nombre registrado", "total": f["total"],
             "abiertos": f["total"] - f["cerrados"], "cerrados": f["cerrados"],
             **({"oficina": f.get("oficina"), "zona": f.get("zona"),
                 "codigo": codigos.get(f["_id"]), "responsable": responsables.get(f["_id"])} if grupo in {"equipos", "conjuntos"} else {})}
            for f in tablero.get(grupo, [])
        ] for grupo in dimensiones},
        "estados": {f["_id"] or "sin_estado": f["total"] for f in tablero.get("estados", [])},
        "inventario": [{"estado": estado, "total": total} for estado, total in inventario_agrupado.items()],
        "inventario_faltantes": sum(f["faltantes"] for f in inventario),
    }, cierres


async def _ultima_actualizacion(db, consulta: dict[str, Any]):
    documento = await db["tickets"].find_one(consulta, {"actualizado_en": 1}, sort=[("actualizado_en", -1)])
    return (documento or {}).get("actualizado_en")
