"""Resumen del panel TI: cifras de cabecera con datos reales y acciones siguientes."""

from __future__ import annotations

from datetime import timedelta
from typing import Any

from app.core.db import agregar, get_db
from app.core.time import local_date, utcnow
from app.domain.constants import ESTADOS_CERRADOS
from app.services import analitica_service, calidad_service, horario_service, ticket_service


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
    resueltos = await db["tickets"].find(
        {"$and": [recientes, {"estado": {"$in": list(ESTADOS_CERRADOS)}}]},
        {"tiempo_resolucion_min": 1, "sla_incumplido": 1, "satisfaccion": 1},
    ).to_list(None)
    tiempos = [t["tiempo_resolucion_min"] for t in resueltos if t.get("tiempo_resolucion_min") is not None]
    incumplidos = sum(1 for t in resueltos if t.get("sla_incumplido"))
    valoraciones = [t["satisfaccion"] for t in resueltos if t.get("satisfaccion") is not None]
    cumplimiento = (
        round(100 * (1 - incumplidos / len(resueltos)), 1) if resueltos else None
    )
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
        "tickets_abiertos": abiertos,
        "tickets_sin_asignar": sin_asignar,
        "tickets_sla_riesgo": riesgo,
        "tickets_criticos": criticos,
        "tickets_mios": mios,
        "tickets_resueltos_periodo": len(resueltos),
        "tiempo_medio_resolucion_min": round(sum(tiempos) / len(tiempos), 1) if tiempos else None,
        "cumplimiento_sla": cumplimiento,
        "satisfaccion_promedio": round(sum(valoraciones) / len(valoraciones), 2) if valoraciones else None,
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


async def _ultima_actualizacion(db, consulta: dict[str, Any]):
    documento = await db["tickets"].find_one(consulta, {"actualizado_en": 1}, sort=[("actualizado_en", -1)])
    return (documento or {}).get("actualizado_en")
