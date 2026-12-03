"""Sugerencias acotadas del explorador TI y etiquetas de referencias en la URL."""
from __future__ import annotations

import asyncio
import re

from app.core.db import get_db
from app.core.ids import normalizar_texto
from app.services import ticket_service

CAMPOS = {
    "conjuntos": ("nombre", ("oficina_nombre", "zona_nombre", "responsable_nombre")),
    "activos": ("nombre_equipo", ("tipo", "oficina_nombre", "zona_nombre", "codigo_patrimonial")),
    "usuarios": ("nombre", ("cargo", "oficina_nombre", "zona_nombre")),
    "oficinas": ("nombre", ("zona_nombre",)),
    "zonas": ("nombre", ()),
}

ROLES_TI = {"tecnico", "administrador"}


async def buscar(usuario, texto, ids, contexto):
    termino = normalizar_texto(texto or "")
    if not ids and len(termino) < 2:
        return []
    db = get_db()
    palabras = re.findall(r"[^\W_]+", termino.replace("°", "").replace("º", ""))
    aproximado = r"[\s.°º#\-]*".join(
        (r"0*" + re.escape(palabra.lstrip("0") or "0")) if palabra.isdecimal() else re.escape(palabra)
        for palabra in palabras
    )
    patron = {"$regex": aproximado or re.escape(termino), "$options": "i"}
    fuentes = list(CAMPOS)
    if not ticket_service.tiene_permiso(usuario, "equipos.ver"):
        fuentes = [clave for clave in fuentes if clave not in {"conjuntos", "activos"}]

    async def catalogo(coleccion):
        nombre, descripcion = CAMPOS[coleccion]
        campos = [nombre, *descripcion]
        buscables = [nombre, "codigo_patrimonial", "conjunto_nombre", "tipo"] if coleccion == "activos" else [nombre]
        filtro = {"_id": {"$in": ids}} if ids else {"$or": [{campo: patron} for campo in buscables]}
        proyeccion = {campo: 1 for campo in (*campos, "rol", "conjunto_id", "activo", "foto")}
        pesos = [
            {"$cond": [{"$eq": [f"${campo}", valor]}, 1, 0]}
            for campo, valor in contexto.items() if valor and coleccion not in {"zonas", "oficinas"}
        ]
        if coleccion == "oficinas" and contexto.get("zona_id"):
            pesos.append({"$cond": [{"$eq": ["$zona_id", contexto["zona_id"]]}, 1, 0]})
        limite = len(ids) if ids else 8
        cursor = await db[coleccion].aggregate([
            {"$match": filtro},
            {"$set": {"_peso": {"$sum": pesos} if pesos else 0}},
            {"$sort": {"_peso": -1, "activo": -1, nombre: 1, "_id": 1}},
            {"$limit": limite}, {"$project": proyeccion},
        ], maxTimeMS=4000)
        filas = await cursor.to_list(limite)
        salida = []
        identidades = [(fila.get(nombre), *(fila.get(campo) for campo in descripcion)) for fila in filas] if coleccion == 'conjuntos' else []
        for fila in filas:
            etiqueta = fila.get(nombre) or fila.get("tipo") or "Sin nombre registrado"
            grupo = {"activos": "componentes" if fila.get("conjunto_id") else "equipos",
                     "usuarios": "personas"}.get(coleccion, coleccion)
            detalle = " · ".join(str(fila[campo]) for campo in descripcion if fila.get(campo))
            if coleccion == 'conjuntos' and identidades.count((fila.get(nombre), *(fila.get(campo) for campo in descripcion))) > 1:
                detalle = ' · '.join(valor for valor in (detalle, f"ID {fila['_id']}") if valor)
            salida.append({
                "id": str(fila["_id"]), "grupo": grupo, "nombre": etiqueta,
                "detalle": detalle, "ti": fila.get("rol") in ROLES_TI,
                **({"tiene_foto": bool((fila.get("foto") or {}).get("nombre"))} if coleccion == "usuarios" else {}),
            })
        return salida

    async def tickets():
        if ids:
            return []
        filtro = ticket_service.consulta_listado({"texto": termino}, usuario=usuario)
        filas = await db.tickets.find(filtro, {"codigo": 1, "asunto": 1, "oficina_nombre": 1,
                                               "conjunto_nombre": 1, "activo_nombre": 1}).sort(
            [("creado_en", -1), ("_id", -1)],
        ).limit(7).max_time_ms(4000).to_list(7)
        return [{
            "id": str(fila["_id"]), "grupo": "tickets",
            "nombre": f"{fila.get('codigo', '')} · {fila.get('asunto', '')}",
            "detalle": " · ".join(fila[campo] for campo in ("oficina_nombre", "conjunto_nombre", "activo_nombre") if fila.get(campo)),
        } for fila in filas]

    grupos = await asyncio.gather(*(catalogo(nombre) for nombre in fuentes), tickets())
    filas = [fila for grupo in grupos for fila in grupo]
    duplicados = {}
    for fila in filas:
        clave = (fila["grupo"], fila["nombre"], fila["detalle"])
        duplicados[clave] = duplicados.get(clave, 0) + 1
    for fila in filas:
        if duplicados[(fila["grupo"], fila["nombre"], fila["detalle"])] > 1:
            fila["detalle"] = " · ".join(filter(None, [fila["detalle"], f"Ref. {fila['id'][-6:].upper()}"]))
    return filas
