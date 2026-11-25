"""Interrumpe y recupera solo el proyecto ficticio de rendimiento."""
from pathlib import Path
import json
import sys
import time

from laboratorio_rendimiento import Cliente, compose, mensaje, python_api, verificar_config

BANDEJA = "/api/tickets?pagina=1&por_pagina=1&solo_abiertos=true"


def sonda(cliente, ruta, timeout=24):
    estado, cuerpo, segundos = cliente.http("GET", ruta, timeout=timeout, permitir=True)
    print(f"{ruta}: HTTP {estado} en {segundos:.3f} s {mensaje(cuerpo)}", flush=True)
    return estado, cuerpo


def recuperar(cliente, *servicios):
    inicio = time.monotonic()
    print(compose("start", *servicios), flush=True)
    while time.monotonic() - inicio < 90:
        salud, _ = sonda(cliente, "/api/health", 5)
        if salud == 200:
            status, _ = sonda(cliente, BANDEJA, 5)
            if status == 200:
                print(f"Recuperación HTTP: {time.monotonic() - inicio:.3f} s desde el arranque", flush=True)
                return
        time.sleep(1)
    raise RuntimeError("El proyecto no recuperó la bandeja dentro de 90 s.")


def interrupcion(cliente, servicio):
    print(f"Detener {servicio}", flush=True)
    print(compose("stop", servicio), flush=True)
    try:
        sonda(cliente, "/api/health")
        return sonda(cliente, BANDEJA)
    finally:
        recuperar(cliente, servicio)


def diagnostico_cola(accion):
    return python_api("""
import asyncio
from arq.connections import RedisSettings, create_pool
from bson import ObjectId
from app.core.config import settings

async def main():
    pool = await create_pool(RedisSettings.from_dsn(settings.redis_url))
    try:
        clave = "laboratorio-recuperacion"
        if ACCION == "encolar":
            trabajo = await pool.enqueue_job("resumir_ticket", str(ObjectId()), _job_id=clave, _defer_by=2)
            assert trabajo is not None
        en_cola = await pool.zscore("arq:queue", clave) is not None
        resultado = await pool.exists("arq:result:" + clave)
        print(f"tarea en cola={en_cola}; resultado registrado={bool(resultado)}")
    finally:
        await pool.aclose()

asyncio.run(main())
""".replace("ACCION", repr(accion)))


def ejercitar_cola(cliente):
    print(compose("stop", "worker"), flush=True)
    try:
        assert sonda(cliente, BANDEJA)[0] == 200
        antes = diagnostico_cola("encolar")
        print(antes, flush=True)
        assert "en cola=True" in antes
        print(compose("restart", "redis"), flush=True)
        limite = time.monotonic() + 75
        while time.monotonic() < limite:
            try:
                persistencia = diagnostico_cola("leer")
            except Exception:
                time.sleep(1)
            else:
                print(persistencia, flush=True)
                assert "en cola=True" in persistencia
                break
        else:
            raise AssertionError("No se comprobó persistencia de la cola.")
    finally:
        print(compose("start", "worker"), flush=True)
    limite = time.monotonic() + 75
    while time.monotonic() < limite:
        despues = diagnostico_cola("leer")
        if "resultado registrado=True" in despues:
            print(despues, flush=True)
            return
        time.sleep(1)
    raise AssertionError("La tarea no registró resultado al reactivar ARQ.")


def cuentas():
    return python_api("""
from pymongo import MongoClient
from app.core.config import settings
db = MongoClient(settings.mongo_uri)[settings.mongo_db]
print(db.activos.count_documents({}), db.tickets.count_documents({}))
""")


def main(temporal):
    verificar_config()
    cliente = Cliente(temporal)
    cliente.autenticar(json.loads((temporal / "cuenta.json").read_text(encoding="utf-8"))["password"])
    antes = cuentas()
    assert antes.split() == ["5000", "1000"]
    print("Antes: " + antes, flush=True)
    for servicio in ("mongo", "redis"):
        interrupcion(cliente, servicio)
    ejercitar_cola(cliente)
    print("Reinicio completo de los contenedores permanentes del proyecto.", flush=True)
    servicios = ("proxy", "web", "api", "worker", "clamav", "mongo", "redis")
    print(compose("stop", *servicios), flush=True)
    recuperar(cliente, *servicios)
    despues = cuentas()
    assert antes == despues
    ticket = (temporal / "ticket.txt").read_text(encoding="utf-8")
    assert cliente.http("GET", "/api/tickets/" + ticket)["id"] == ticket
    print("Después: " + despues, flush=True)


if __name__ == "__main__":
    main(Path(sys.argv[1]))
