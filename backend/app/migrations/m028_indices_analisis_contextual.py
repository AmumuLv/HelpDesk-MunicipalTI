"""Índices no únicos para rangos de creación y de vencimiento en Análisis IA."""

DESCRIPCION = 'Índices para recuentos por fecha y pendientes por plazo registrado'


async def aplicar(db):
    await db.tickets.create_index([('creado_en', 1)], name='ix_tickets_creacion_analisis')
    await db.tickets.create_index(
        [('sla_resolver_en', 1), ('creado_en', 1), ('_id', 1)], name='ix_tickets_plazo_registrado',
    )
