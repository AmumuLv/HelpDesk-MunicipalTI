"""Compara la proyección original e integrada sobre las mismas series ficticias."""
import asyncio
from datetime import date, timedelta
from statistics import mean
import sys

from app.services.ml_service import proyectar_volumen


async def main():
    inicio = date(2025, 1, 1)
    historias = {
        "tendencia": [2 + i // 28 for i in range(300)],
        "intermitente_con_picos": [
            70 if i in (182, 267) else (1 if i % 3 else 0) + (5 if i >= 248 else 0)
            for i in range(300)
        ],
    }
    for nombre, valores in historias.items():
        serie = [(inicio + timedelta(days=i), v) for i, v in enumerate(valores)]
        for horizonte in (7, 14, 30):
            if sys.argv[1] == "integrada":
                salida = await proyectar_volumen(serie, horizonte_dias=horizonte)
                print(nombre, "horizonte", horizonte, "metodo", salida["metodo"], "MAE", salida["mae"])
                assert all(p["minimo"] is None and p["maximo"] is None for p in salida["proyectado"])
                continue
            errores, cubiertos = [], []
            for corte in range(len(serie) - 4 * horizonte, len(serie), horizonte):
                salida = await proyectar_volumen(serie[:corte], horizonte_dias=horizonte)
                for real, punto in zip(valores[corte:corte + horizonte], salida["proyectado"], strict=True):
                    errores.append(abs(real - punto["valor"]))
                    cubiertos.append(punto["minimo"] <= real <= punto["maximo"])
            print(nombre, "horizonte", horizonte, "MAE", round(mean(errores), 4),
                  "cobertura banda anterior", f"{sum(cubiertos)}/{len(cubiertos)} ({mean(cubiertos):.1%})")


if __name__ == "__main__":
    asyncio.run(main())
