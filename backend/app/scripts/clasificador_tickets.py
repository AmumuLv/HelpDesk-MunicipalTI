"""Entrena y evalúa fuera de las consultas interactivas."""
import argparse
import asyncio
import json

from app.core.db import close_connections
from app.services.clasificacion_local import evaluar


async def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--fuente", choices=["ficticia", "historial_autorizado"], required=True)
    parser.add_argument("--publicar", action="store_true")
    args = parser.parse_args()
    try:
        print(json.dumps(await evaluar(fuente=args.fuente, publicar=args.publicar), default=str, ensure_ascii=False))
    finally:
        await close_connections()


if __name__ == "__main__":
    asyncio.run(main())
