DESCRIPCION = "Incorpora Inoperativo al catálogo de estados de equipo"


async def aplicar(db):
    await db.catalogos.update_one(
        {"clave": "estados_activo", "valores": {"$nin": ["Inoperativo"]}, "valores.valor": {"$ne": "Inoperativo"}},
        {"$push": {"valores": "Inoperativo"}},
    )
