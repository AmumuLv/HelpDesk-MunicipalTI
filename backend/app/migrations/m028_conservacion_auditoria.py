"""Retira únicamente el TTL histórico de auditoría y añade índices de cursor."""
import logging

from pymongo.errors import OperationFailure

DESCRIPCION = "Conservar auditoría e indexar fecha e identificador para paginación"
TTL = "auditoria_retencion_15d"
FECHA = "ix_auditoria_fecha_cursor"
USUARIO = "ix_auditoria_usuario_cursor"
ORDEN = [("fecha", -1), ("_id", -1)]
logger = logging.getLogger(__name__)


async def aplicar(db):
    registros = db["auditoria"]
    indice = (await registros.index_information()).get(TTL, {})
    if "expireAfterSeconds" in indice:
        try:
            await registros.drop_index(TTL)
        except OperationFailure as error:
            if error.code != 27:  # Otro arranque pudo haber retirado el mismo índice.
                raise
            logger.info("El índice TTL histórico de auditoría ya fue retirado")
        else:
            logger.info("Índice TTL histórico de auditoría retirado; se conservan los documentos")
    else:
        logger.info("El índice TTL histórico no existe; se conservan los índices homónimos sin TTL")
    await registros.create_index(ORDEN, name=FECHA)
    await registros.create_index([("usuario_id", 1), *ORDEN], name=USUARIO)
