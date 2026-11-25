"""Índice de ordenación estable para la primera página de tickets."""

DESCRIPCION = "Indice de tickets por fecha de creacion e identificador"


async def aplicar(db):
    await db.tickets.create_index(
        [("creado_en", -1), ("_id", -1)],
        name="ix_tickets_antiguedad",
    )
