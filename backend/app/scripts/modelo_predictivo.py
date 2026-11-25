"""Entrenamiento local y publicación explícita desde una fuente histórica fechada."""
from __future__ import annotations

import argparse
import asyncio
from datetime import datetime
import json
from pathlib import Path

from app.core.db import close_connections
from app.services import datos_predictivos as datos, modelo_predictivo, versiones_predictivas as versiones


def leer_conjunto(ruta: Path) -> datos.Conjunto:
    archivo = json.loads(ruta.read_text(encoding="utf-8"))
    fecha = datetime.fromisoformat
    return datos.construir_conjunto(
        (datos.EquipoHistorico(str(e["id"]), fecha(e["alta"]), e.get("tipo_al_alta")) for e in archivo["equipos"]),
        (datos.TicketHistorico(str(t["id"]), fecha(t["creado_en"]), tuple(
            datos.CambioVinculo(fecha(c["registrado_en"]), str(c["equipo_id"]) if c["equipo_id"] is not None else None)
            for c in t["cambios"]
        )) for t in archivo["tickets"]),
        (fecha(c) for c in archivo["cortes"]),
        cobertura_desde=fecha(archivo["cobertura_desde"]), cobertura_hasta=fecha(archivo["cobertura_hasta"]),
        inicio_evaluacion=fecha(archivo["inicio_evaluacion"]),
    )


async def ejecutar(args):
    try:
        if args.operacion == "entrenar":
            versiones.permitir_fuente(args.fuente)
            resultado = modelo_predictivo.entrenar_y_evaluar(leer_conjunto(args.historial))
            version = await versiones.registrar_candidato(resultado, fuente=args.fuente)
            return {"version": version, "estado": resultado["estado"], "motivo": resultado["motivo"],
                    "calidad_modelo": resultado["calidad_modelo"]}
        if args.operacion == "publicar":
            return await versiones.publicar(args.version, leer_conjunto(args.historial))
        return {"revertido": await versiones.revertir(args.version)}
    finally:
        await close_connections()


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    ordenes = parser.add_subparsers(dest="operacion", required=True)
    entrenamiento = ordenes.add_parser("entrenar")
    entrenamiento.add_argument("--historial", type=Path, required=True)
    entrenamiento.add_argument("--fuente", choices=["historial_autorizado", "ficticia"], required=True)
    publicacion = ordenes.add_parser("publicar")
    publicacion.add_argument("version")
    publicacion.add_argument("--historial", type=Path, required=True)
    ordenes.add_parser("revertir").add_argument("version")
    try:
        salida = asyncio.run(ejecutar(parser.parse_args()))
    except (ValueError, OSError, KeyError, TypeError):
        parser.exit(2, "El historial o la versión no cumplen los requisitos de esta operación.\n")
    print(json.dumps(salida, ensure_ascii=False))


if __name__ == "__main__":
    main()
