"""Resumen del panel TI: cifras de cabecera con datos reales y acciones siguientes."""

from __future__ import annotations

from datetime import timedelta
from typing import Any

from app.core.db import agregar, get_db
from app.core.time import business_tz, local_date, utcnow
from app.domain.constants import ESTADOS_CERRADOS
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


def _redondear(valor, decimales):
    return round(valor, decimales) if valor is not None else None


async def _indicadores_gestion(consulta: dict, periodo: dict) -> tuple[dict, dict]:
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
        agrupaciones[grupo] = [
            {"$match": filtro},
            {"$group": {"_id": f"${campo}", "nombre": {"$first": f"${nombre}"}, "total": {"$sum": 1},
                        "cerrados": {"$sum": {"$cond": [{"$in": ["$estado", list(ESTADOS_CERRADOS)]}, 1, 0]}}}},
            {"$sort": {"total": -1, "_id": 1}}, {"$limit": 5},
        ]
    agrupaciones["dias"] = [{"$group": {
        "_id": {"$dateToString": {"format": "%Y-%m-%d", "date": "$creado_en", "timezone": business_tz().key}},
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
        {"$match": {"activo": {"$ne": False}}},
        {"$group": {"_id": "$estado", "total": {"$sum": 1}}}, {"$sort": {"total": -1, "_id": 1}},
    ], maxTimeMS=8000)
    tablero = filas[0] if filas else {}
    cierres = next(iter(tablero.get("cierres", [])), {})
    desde, hasta = periodo["fecha_desde"], periodo["fecha_hasta"]
    por_dia = {fila["_id"]: fila["total"] for fila in tablero.get("dias", [])}
    dias = [(desde + timedelta(days=i)).isoformat() for i in range((hasta - desde).days + 1)]
    sin_nombre = [f["_id"] for f in tablero.get("conjuntos", []) if not f.get("nombre")]
    if sin_nombre:
        nombres = {c["_id"]: c.get("nombre") async for c in db.conjuntos.find({"_id": {"$in": sin_nombre}}, {"nombre": 1})}
        for fila in tablero["conjuntos"]:
            fila["nombre"] = fila.get("nombre") or nombres.get(fila["_id"])
    return {
        "desde": periodo["fecha_desde"], "hasta": periodo["fecha_hasta"],
        "valoraciones": cierres.get("valoraciones", 0),
        "serie": [{"fecha": dia, "valor": por_dia.get(dia, 0)} for dia in dias],
        "estados_inventario_configurados": await catalogo_service.listar("estados_activo"),
        "dimensiones": {grupo: [
            {"valor": str(f["_id"]), "nombre": f.get("nombre") or "Sin nombre registrado", "total": f["total"],
             "abiertos": f["total"] - f["cerrados"], "cerrados": f["cerrados"]}
            for f in tablero.get(grupo, [])
        ] for grupo in dimensiones},
        "estados": {f["_id"] or "sin_estado": f["total"] for f in tablero.get("estados", [])},
        "inventario": [{"estado": f["_id"], "total": f["total"]} for f in inventario],
    }, cierres


async def _ultima_actualizacion(db, consulta: dict[str, Any]):
    documento = await db["tickets"].find_one(consulta, {"actualizado_en": 1}, sort=[("actualizado_en", -1)])
    return (documento or {}).get("actualizado_en")
