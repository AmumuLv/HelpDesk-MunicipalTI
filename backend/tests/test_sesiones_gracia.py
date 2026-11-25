"""Contratos de renovación de una sesión compartida en MongoDB."""
import asyncio
import hmac

import os
import statistics
import subprocess
import sys
import time

from httpx import ASGITransport, AsyncClient

from app.core.config import settings
from app.core.ratelimit import limpiar_intentos
from app.core.security import cookie_nombre_csrf, cookie_nombre_refresh, decodificar_token
from app.main import app
from tests.conftest import PASSWORD, crear_admin
from tests.test_sesiones_seguridad import CORREO_ADMIN, CORREO_FANTASMA, cabeceras, entrar


async def test_gracia_compartida_una_vez_y_revocacion(db, api):
    await crear_admin(db)
    acceso = await entrar(api)
    cookies = dict(api.cookies)
    headers = {"X-CSRF-Token": cookies[cookie_nombre_csrf()]}
    transport = ASGITransport(app=app)
    async with (
        AsyncClient(transport=transport, base_url="http://test", cookies=cookies) as a,
        AsyncClient(transport=transport, base_url="http://test", cookies=cookies) as b,
        AsyncClient(transport=transport, base_url="http://test", cookies=cookies) as repeticion,
    ):
        primera, segunda = await asyncio.gather(
            a.post("/api/auth/refresh", headers=headers),
            b.post("/api/auth/refresh", headers=headers),
        )
        assert [primera.status_code, segunda.status_code] == [200, 200]
        mismo_refresh = hmac.compare_digest(primera.cookies[cookie_nombre_refresh()], segunda.cookies[cookie_nombre_refresh()])
        assert mismo_refresh
        assert "refresh_token" not in primera.json() and "refresh_token" not in segunda.json()
        sid = decodificar_token(acceso["access_token"], tipo="access")["sid"]
        for respuesta in (primera, segunda):
            assert decodificar_token(respuesta.json()["access_token"], tipo="access")["sid"] == sid
        assert await db.sesiones.count_documents({"session_id": sid}) == 1
        reuso = await repeticion.post("/api/auth/refresh", headers=headers)
        assert reuso.status_code == 401
        assert reuso.json()["codigo"] == "refresh_reutilizado"
        assert (await api.get("/api/auth/sesion", headers=cabeceras(primera.json()))).status_code == 401
        assert await db.auditoria.count_documents({"accion": "auth.refresh_reutilizado"}) == 1


async def test_logout_requiere_csrf(db, api):
    await crear_admin(db)
    acceso = await entrar(api)
    headers = {"Authorization": cabeceras(acceso)["Authorization"]}
    respuesta = await api.post("/api/auth/logout", headers=headers)
    assert respuesta.status_code == 403
    assert (await api.get("/api/auth/sesion", headers=headers)).status_code == 200
    assert (await api.post("/api/auth/logout", headers=cabeceras(acceso))).status_code == 200

async def test_mediana_de_intentos_invalidos_con_distintas_cuentas(db, api):
    await crear_admin(db)
    muestras = {CORREO_ADMIN: [], CORREO_FANTASMA: []}
    error = None
    for i in range(25):
        correos = list(muestras) if i % 2 else list(reversed(muestras))
        for correo in correos:
            await limpiar_intentos(f"{correo}|127.0.0.1")
            inicio = time.perf_counter()
            respuesta = await api.post("/api/auth/login", json={"correo": correo, "password": PASSWORD + "-invalida"})
            muestras[correo].append((time.perf_counter() - inicio) * 1000)
            assert respuesta.status_code == 401
            cuerpo = respuesta.json()
            if error is None:
                error = cuerpo
            assert cuerpo == error
    print("25 solicitudes por grupo. Mediana HTTP en ms:", {
        "cuenta_existente": round(statistics.median(muestras[CORREO_ADMIN]), 2),
        "cuenta_inexistente": round(statistics.median(muestras[CORREO_FANTASMA]), 2),
    })


def test_proceso_produccion_rechaza_clave_debil_sin_exponerla():
    debil = os.urandom(10).hex()
    proceso = subprocess.run(
        [sys.executable, "-c", "from app.main import app"],
        env={**os.environ, "APP_ENV": "production", "SECRET_KEY": debil},
        capture_output=True, text=True, timeout=60,
    )
    assert proceso.returncode != 0
    assert "SECRET_KEY no es segura para produccion" in proceso.stderr
    ausente = debil not in proceso.stderr and debil not in proceso.stdout
    assert ausente

async def test_bloqueo_de_cuenta_persiste_con_redis(db, api):
    # Una cuenta exclusiva evita heredar intentos de la medicion anterior en Redis.
    correo_bloqueo = "bloqueo-sesiones@prueba.local"
    await crear_admin(db, email=correo_bloqueo)
    for _ in range(settings.login_max_attempts):
        intento = await api.post("/api/auth/login", json={"correo": correo_bloqueo, "password": PASSWORD + "-invalida"})
        assert intento.status_code == 401
    bloqueada = await api.post("/api/auth/login", json={"correo": correo_bloqueo, "password": PASSWORD})
    assert bloqueada.status_code == 403
    assert bloqueada.json()["codigo"] == "cuenta_bloqueada"
    assert bloqueada.json()["detalles"]["segundos"] > 0
    assert await db.sesiones.count_documents({}) == 0
