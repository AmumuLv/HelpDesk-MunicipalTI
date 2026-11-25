"""Ejecuta k6 con TLS validado y guarda resultados por escenario."""
from pathlib import Path
import argparse
import subprocess
from threading import Event, Thread

from laboratorio_rendimiento import ROOT, contenedores, ejecutar, instante, stats, verificar_config


IMAGEN = "grafana/k6:1.5.0"


def medir(temporal, destino, solo, concurrencias=(5, 15, 30)):
    verificar_config()
    proxy = contenedores()["proxy"]
    archivos = [(temporal / nombre, "/ensayo/" + nombre)
                for nombre in ("cuenta.json", "ticket.txt", "raiz.crt")]
    archivos.append((ROOT / "tools/carga_rendimiento.k6.js", "/ensayo/carga.js"))
    montajes = [s for local, contenedor in archivos
                for s in ("--mount", f"type=bind,src={local},dst={contenedor},readonly")]
    razon = ejecutar("docker", "image", "inspect", IMAGEN, "--format", "{{.Id}}")
    print("Imagen k6:", razon, flush=True)
    estado = 0
    for operacion in (solo,) if solo else ("tickets", "excel", "pdf"):
        for cantidad in concurrencias:
            nombre = f"{operacion}-{cantidad}"
            alto = Event()
            muestreo = Thread(target=stats, args=(destino / f"stats-{nombre}.csv", 240, nombre, alto))
            muestreo.start()
            try:
                cmd = ["docker", "run", "--rm", "--network", "container:" + proxy,
                       *montajes, "-e", "SSL_CERT_FILE=/ensayo/raiz.crt",
                       "-e", f"OPERACION={operacion}", "-e", f"CONCURRENCIA={cantidad}",
                       IMAGEN, "run", "--quiet", "/ensayo/carga.js"]
                print(f"{instante()} k6 {nombre}", flush=True)
                resultado = subprocess.run(cmd, cwd=ROOT, capture_output=True, text=True, encoding="utf-8",
                                           timeout=370)
                (destino / f"k6-{nombre}.txt").write_text(
                    instante() + "\n" + subprocess.list2cmdline(cmd) + "\n" + resultado.stdout + "\n" +
                    resultado.stderr + f"\nCódigo de salida: {resultado.returncode}\n", encoding="utf-8")
                print(resultado.stdout, end="", flush=True)
                print(f"Salida: {resultado.returncode}", flush=True)
                estado = estado or resultado.returncode
            finally:
                alto.set()
                muestreo.join()
    return estado


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("secretos", type=Path)
    parser.add_argument("evidencias", type=Path)
    parser.add_argument("--solo", choices=("tickets", "excel", "pdf"))
    parser.add_argument("--concurrencia", type=int, choices=(5, 15, 30), action="append")
    args = parser.parse_args()
    raise SystemExit(medir(args.secretos.resolve(), args.evidencias.resolve(), args.solo, args.concurrencia or (5, 15, 30)))
