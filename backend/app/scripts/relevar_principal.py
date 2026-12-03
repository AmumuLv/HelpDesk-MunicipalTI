"""Relevo de emergencia del Administrador Principal desde el servidor.

Uso (cuando el titular anterior salio sin entregar su clave):
    docker compose exec api python -m app.scripts.relevar_principal --nuevo-correo nuevojefe@municasma.gob.pe

Opciones:
    --nuevo-correo         Correo de la cuenta activa que asumira como Administrador Principal.
    --conservar-anterior   No desactiva la cuenta anterior (por defecto SI se desactiva y se cierran sus sesiones).
"""

from __future__ import annotations

import argparse
import asyncio
import sys

from app.core.audit import registrar
from app.core.db import close_connections, get_client, get_db, init_connections
from app.core.ids import normalizar_texto
from app.core.time import utcnow
from app.domain.constants import ROL_ADMIN


async def _ejecutar(nuevo_correo: str, *, desactivar_anterior: bool) -> int:
    await init_connections()
    try:
        db = get_db()
        correo = normalizar_texto(nuevo_correo).lower()
        nuevo = await db["usuarios"].find_one({"email": correo})
        if not nuevo:
            print(f"ERROR: No existe ninguna cuenta con el correo '{correo}'.", file=sys.stderr)
            return 1
        if nuevo.get("archivado") or nuevo.get("activo") is False:
            print(f"ERROR: La cuenta '{correo}' está desactivada o archivada.", file=sys.stderr)
            return 1

        anterior = await db["usuarios"].find_one({"administrador_principal": True})
        if anterior and anterior["_id"] == nuevo["_id"]:
            print(f"La cuenta '{correo}' ya es el Administrador Principal actual.")
            return 0

        ahora = utcnow()

        async with get_client().start_session() as session:
            async with await session.start_transaction():
                if anterior:
                    cambios: dict = {"administrador_principal": False, "actualizado_en": ahora}
                    op: dict = {"$set": cambios}
                    if desactivar_anterior:
                        cambios["activo"] = False
                        cambios["desactivado_en"] = ahora
                        op["$inc"] = {"token_version": 1}
                    await db["usuarios"].update_one({"_id": anterior["_id"]}, op, session=session)
                await db["usuarios"].update_one(
                    {"_id": nuevo["_id"]},
                    {"$set": {"rol": ROL_ADMIN, "administrador_principal": True, "actualizado_en": ahora}},
                    session=session,
                )
        await registrar(
            "admin_principal.relevo_emergencia",
            usuario_id=None,
            usuario_nombre="Servidor (CLI)",
            rol="sistema",
            entidad="usuario",
            entidad_id=nuevo["_id"],
            resumen=(
                f"Relevo de emergencia de Administrador Principal hacia {nuevo.get('nombre', correo)}"
                + (f" (anterior: {anterior.get('email', '')})" if anterior else "")
            ),
            contexto={"desactivar_anterior": desactivar_anterior},
        )
        print(
            f"OK: '{nuevo.get('nombre', correo)}' ({correo}) es ahora el Administrador Principal."
            + (" La cuenta anterior fue desactivada y sus sesiones cerradas." if anterior and desactivar_anterior else "")
        )
        return 0
    finally:
        await close_connections()


def main() -> None:
    parser = argparse.ArgumentParser(description="Relevo de emergencia del Administrador Principal.")
    parser.add_argument("--nuevo-correo", required=True, help="Correo de la nueva cuenta titular.")
    parser.add_argument(
        "--conservar-anterior",
        action="store_true",
        help="Mantiene activa la cuenta anterior (como administrador secundario).",
    )
    args = parser.parse_args()
    codigo = asyncio.run(_ejecutar(args.nuevo_correo, desactivar_anterior=not args.conservar_anterior))
    raise SystemExit(codigo)


if __name__ == "__main__":
    main()
