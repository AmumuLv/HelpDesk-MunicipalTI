"""Resume los resultados y CSV de este directorio sin descartar las salidas brutas."""
import csv
import json
from pathlib import Path
from statistics import median

BASE = Path(__file__).resolve().parent
FACTORES = {"B": 1 / 2**20, "KiB": 1 / 1024, "MiB": 1, "GiB": 1024}


def mib(texto):
    cantidad = texto.split(" / ", 1)[0]
    for unidad in ("GiB", "MiB", "KiB", "B"):
        if cantidad.endswith(unidad):
            return float(cantidad.removesuffix(unidad)) * FACTORES[unidad]
    raise ValueError(cantidad)


def lecturas(patrones):
    servicios = {}
    for patron in patrones:
        for archivo in sorted(BASE.glob(patron)):
            with archivo.open(encoding="utf-8-sig", newline="") as f:
                for fila in csv.DictReader(f):
                    cantidad = mib(fila["memoria"])
                    if cantidad:
                        servicios.setdefault(fila["servicio"], []).append(cantidad)
    return servicios


def resumen():
    lineas = [
        "# Resultados de carga y recursos",
        "",
        "El calentamiento queda fuera de la tabla. El p99 describe solo esta muestra corta.",
        "",
        "| Operación | Concurrencia | Solicitudes | p50 ms | p95 ms | p99 ms | Errores |",
        "| --- | ---: | ---: | ---: | ---: | ---: | ---: |",
    ]
    for operacion in ("tickets", "excel", "pdf"):
        for concurrencia in (5, 15, 30):
            archivo = BASE / f"k6-{operacion}-{concurrencia}.txt"
            if not archivo.exists():
                continue
            entrada = next((json.loads(l) for l in archivo.read_text("utf-8-sig").splitlines()
                            if l.startswith('{"operacion":')), None)
            if not entrada or not entrada["latencia"]:
                lineas.append(f"| {operacion} | {concurrencia} | Sin medición | — | — | — | — |")
                continue
            tiempos = entrada["latencia"]
            error = entrada["errores"]
            lineas.append(
                f"| {operacion} | {concurrencia} | {tiempos['count']} | "
                f"{tiempos['med']:.0f} | {tiempos['p(95)']:.0f} | {tiempos['p(99)']:.0f} | "
                f"{error['passes']} ({error['rate']:.1%}) |")
    lineas.extend([
        "",
        "| Servicio | Mediana en reposo, MiB | Pico muestreado bajo carga, MiB | Pico en el reinicio de ClamAV, MiB |",
        "| --- | ---: | ---: | ---: |",
    ])
    reposo = lecturas(["stats-reposo.csv"])
    carga = lecturas(["stats-tickets-*.csv", "stats-excel-*.csv", "stats-pdf-*.csv"])
    reinicio = lecturas(["stats-reinicio-clamav.csv"])
    for servicio in ("mongo", "redis", "api", "worker", "web", "proxy", "clamav"):
        cifras = []
        for datos, calcular in ((reposo, median), (carga, max), (reinicio, max)):
            valores = datos.get(servicio)
            cifras.append(f"{calcular(valores):.1f}" if valores else "—")
        lineas.append(f"| {servicio} | {' | '.join(cifras)} |")
    lineas.extend(["", "Se excluyen muestras de contenedores detenidos que devuelven 0 B.", ""])
    (BASE / "15-resultados.md").write_text("\n".join(lineas), encoding="utf-8")


if __name__ == "__main__":
    resumen()
