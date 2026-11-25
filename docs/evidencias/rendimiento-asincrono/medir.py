from __future__ import annotations

import asyncio
import io
import json
import math
import os
import statistics
import time
from collections.abc import Awaitable, Callable
from pathlib import Path

import httpx
from openpyxl import Workbook

FILAS_PDF = 3000
FILAS_EXCEL = 12000

CGROUP = Path("/sys/fs/cgroup")


def api_medicion():
    from fastapi import Response
    from app.core.config import settings
    from app.main import app
    from app.services import pdf_service

    if settings.app_env != "test" or settings.mongo_db != "helpdesk_test_navegador":
        raise RuntimeError("Solo se permite ejecutar en el entorno de navegador ficticio.")

    @app.get("/_medicion/ram")
    async def ram():
        return {nombre: int((CGROUP / nombre).read_text()) for nombre in ("memory.current", "memory.peak")}

    @app.get("/_medicion/pdf")
    async def pdf(filas: int):
        datos = [[f"PC-{i:05d}", "Oficina ficticia", f"Persona {i}", "Cerrado", "123 min"] for i in range(filas)]
        contenido = await pdf_service.informe_consolidado(
            titulo="Informe ficticio", subtitulo="Medicion", kpis=[("Tickets", filas)],
            tablas=[{"titulo": "Casos", "cabeceras": ["Ticket", "Oficina", "Persona", "Estado", "Resolucion"], "filas": datos}],
            filtros_texto="", generado_por="Pruebas",
        )
        return Response(contenido, media_type="application/pdf")

    return app


def xlsx() -> bytes:
    libro = Workbook(write_only=True)
    hoja = libro.create_sheet("Zona ficticia")
    hoja.append(["Area", "Grupo", "Dispositivo", "Marca", "Modelo", "Serie", "Estado"])
    for i in range(FILAS_EXCEL):
        hoja.append(["Oficina ficticia", f"PC {i}", "CPU", "Marca ficticia", "Modelo", f"Serie-{i}", "Operativo"])
    salida = io.BytesIO()
    libro.save(salida)
    return salida.getvalue()


async def medir(cliente: httpx.AsyncClient, nombre: str, carga: Callable[[], Awaitable[None]]) -> dict:
    inicio = time.perf_counter()
    antes = (await cliente.get("/_medicion/ram")).json()
    detener = asyncio.Event()

    async def salud():
        valores = []
        while not detener.is_set():
            t0 = time.perf_counter()
            r = await cliente.get("/api/health")
            valores.append(time.perf_counter() - t0)
            assert r.status_code == 200 and r.json() == {"estado": "ok"}, r.status_code
            await asyncio.sleep(0.05)
        return valores

    observadores = [asyncio.create_task(salud()) for _ in range(4)]
    try:
        await carga()
    finally:
        detener.set()
        resultados = await asyncio.gather(*observadores)
    despues = (await cliente.get("/_medicion/ram")).json()
    muestras = sorted(valor for grupo in resultados for valor in grupo)
    resultado = {
        "carga": nombre, "duracion_s": round(time.perf_counter() - inicio, 3),
        "muestras": len(muestras), "p50_s": round(statistics.median(muestras), 4),
        "p95_s": round(muestras[math.ceil(len(muestras) * 0.95) - 1], 4),
        "max_s": round(max(muestras), 4), "ram_api_antes": antes, "ram_api_despues": despues,
    }
    print(json.dumps(resultado), flush=True)
    return resultado


async def ejecutar():
    lote = os.environ.get("MEDICION_URL", "http://api:8000")
    login_demo = {"correo": "admin@demo.local", "password": os.environ["MEDICION_PASSWORD"]}
    async with httpx.AsyncClient(base_url=lote, timeout=240) as cliente:
        async def logins():
            # Clientes independientes para no mezclar las cookies de sesiones.
            async def uno():
                async with httpx.AsyncClient(base_url=lote, timeout=90) as sesion:
                    respuesta = await sesion.post("/api/auth/login", json=login_demo)
                    return respuesta.status_code
            estados = await asyncio.gather(*(uno() for _ in range(20)))
            print(f"login HTTP exitosos: {estados.count(200)}/20", flush=True)
            assert estados == [200] * 20, estados

        login = await medir(cliente, "20 logins", logins)
        sesion = await cliente.post("/api/auth/login", json=login_demo)
        assert sesion.status_code == 200, sesion.status_code
        datos = sesion.json()
        cabeceras = {"Authorization": f"Bearer {datos['access_token']}", "X-CSRF-Token": datos["csrf_token"]}

        archivo = xlsx()

        async def excel():
            respuesta = await cliente.post(
                "/api/importacion/subir", files={"archivo": ("inventario.xlsx", archivo)}, headers=cabeceras,
            )
            assert respuesta.status_code == 200, respuesta.status_code
            assert respuesta.json()["filas_totales"] == FILAS_EXCEL

        await medir(cliente, f"Excel {FILAS_EXCEL} filas", excel)
        for resultado in await asyncio.gather(*(cliente.get("/_medicion/pdf", params={"filas": 1}) for _ in range(2))):
            assert resultado.status_code == 200 and resultado.content.startswith(b"%PDF"), resultado.status_code

        async def pdf():
            respuesta = await cliente.get("/_medicion/pdf", params={"filas": FILAS_PDF})
            assert respuesta.status_code == 200 and respuesta.content.startswith(b"%PDF"), respuesta.status_code

        informe = await medir(cliente, f"PDF {FILAS_PDF} filas", pdf)
        errores = []
        for contenido in (b"", b"no es un Excel"):
            respuesta = await cliente.post(
                "/api/importacion/subir", files={"archivo": ("invalido.xlsx", contenido)}, headers=cabeceras,
            )
            errores.append(respuesta.status_code)
        print(f"Planillas invalida/vacia (vacia primero), codigos HTTP: {errores}", flush=True)
        assert errores == [422, 422], errores
        if presupuesto := os.environ.get("MEDICION_LIMITE_RAM_BYTES"):
            assert login["ram_api_despues"]["memory.peak"] <= int(presupuesto), login
        assert informe["max_s"] < 1, informe


if __name__ == "__main__":
    asyncio.run(ejecutar())
