"""Contratos de autorización sobre la topología efectiva de FastAPI."""
import asyncio
import secrets

import pytest
from fastapi.routing import iter_route_contexts

from app.api.deps import obtener_sesion
from app.main import app
from tests.conftest import PASSWORD, crear_admin
from tests.test_autorizacion_matriz import _sesion


PUBLICAS = {
    ("GET", "/api/salud"),
    ("GET", "/api/health"),
    ("GET", "/api/publico/configuracion"),
    ("GET", "/api/instalacion"),
    ("POST", "/api/instalacion/administrador"),
    ("POST", "/api/auth/login"),
    ("POST", "/api/auth/refresh"),
    ("GET", "/"),
}
SOLO_DESARROLLO = {"/api/openapi.json", "/api/docs", "/api/redoc", "/docs/oauth2-redirect"}
SOCKETS = {"/api/ws/notificaciones", "/api/ws/ticket/{ticket_id}"}


def _autenticada(dep):
    return dep is not None and (
        dep.call is obtener_sesion or any(_autenticada(hija) for hija in dep.dependencies)
    )


def test_toda_ruta_tiene_politica_explicita():
    rutas, sockets, publicas = set(), set(), set()
    omitidas = []
    for contexto in iter_route_contexts(app.routes):
        ruta = contexto.path
        original = contexto.original_route
        metodos = getattr(contexto, "methods", None) or getattr(original, "methods", None)
        if not metodos:
            sockets.add(ruta)
            continue
        if ruta in SOLO_DESARROLLO:
            continue
        for metodo in metodos - ({"HEAD"} if "GET" in metodos else set()):
            par = (metodo, ruta)
            rutas.add(par)
            if par in PUBLICAS:
                publicas.add(par)
            elif not _autenticada(getattr(contexto, "dependant", None) or getattr(original, "dependant", None)):
                omitidas.append(par)
    assert not omitidas, f"Rutas sin autenticación ni excepción explícita: {omitidas}"
    assert publicas == PUBLICAS
    assert sockets == SOCKETS
    assert len(rutas) >= 150
    print(f"Inventario: {len(rutas)} operaciones HTTP, {len(sockets)} WebSocket explícitos.")


async def test_salud_publica_minima_y_detalle_solo_admin(db, api, monkeypatch):
    from app import main
    async def arriba():
        return True
    async def abajo():
        return False
    monkeypatch.setattr(main, "ping_mongo", arriba)
    monkeypatch.setattr(main, "ping_redis", arriba)
    salud = await api.get("/api/health")
    assert salud.status_code == 200 and salud.json() == {"estado": "ok"}
    assert (await api.get("/api/health/configuracion")).status_code == 401
    await crear_admin(db)
    cab = await _sesion(api, "admin@prueba.local")
    detalle = await api.get("/api/health/configuracion", headers=cab)
    assert detalle.status_code == 200 and detalle.json()["app_env"] == "test"
    monkeypatch.setattr(main, "ping_mongo", abajo)
    degradado = await api.get("/api/health")
    assert degradado.status_code == 503 and degradado.json() == {"estado": "degradado"}


async def test_instalacion_token_limite_y_carrera(db, api, monkeypatch):
    from app.api.routes import auth
    from app.core.db import get_redis
    token = secrets.token_urlsafe(32)
    ruta = "/api/instalacion/administrador"
    datos = {"nombre": "Titular ficticio", "email": "titular@prueba.local", "password": PASSWORD}
    contador = "rate:instalacion:127.0.0.1"
    await get_redis().delete(contador)
    monkeypatch.setattr(auth.settings, "instalacion_token", "")
    assert (await api.post(ruta, json=datos)).status_code == 503
    monkeypatch.setattr(auth.settings, "instalacion_token", token)
    assert (await api.post(ruta, json=datos)).status_code == 403
    assert (await api.post(ruta, json=datos, headers={"X-Instalacion-Token": "incorrecto"})).status_code == 403
    cab = {"X-Instalacion-Token": token}
    respuestas = await asyncio.gather(
        api.post(ruta, json=datos, headers=cab),
        api.post(ruta, json={**datos, "email": "titular2@prueba.local"}, headers=cab),
    )
    assert sorted(r.status_code for r in respuestas) == [200, 403]
    assert await db.usuarios.count_documents({"rol": "administrador", "administrador_principal": True}) == 1
    assert (await api.post(ruta, json=datos, headers=cab)).status_code == 429
    await get_redis().delete(contador)


async def test_operadores_json_rechazados_y_texto_literal(db, api):
    await crear_admin(db)
    cab = await _sesion(api, "admin@prueba.local")
    for operador in ({"$ne": ""}, {"$gt": ""}):
        for ruta, json in (
            ("/api/auth/login", {"correo": operador, "password": PASSWORD}),
            ("/api/tickets/manual", {"persona": {"afectado_id": operador}, "asunto": "Prueba"}),
            ("/api/exportaciones", {"tipo": "tickets", "formato": "csv", "filtros": {"estado": operador}}),
        ):
            r = await api.post(ruta, json=json, headers=cab)
            assert r.status_code == 422, ruta
    query = await api.get("/api/tickets", params={"estado[$ne]": ""}, headers=cab)
    assert query.status_code == 422
    for texto in ("(", '{"$ne": ""}', '{"$gt": ""}'):
        respuesta = await api.get("/api/usuarios/buscar", params={"texto": texto}, headers=cab)
        assert respuesta.status_code == 200
        assert respuesta.json()["items"] == []


async def test_demo_rechazado_y_aviso_en_produccion(db, monkeypatch, caplog):
    from app.core.errors import Prohibido
    from app.scripts import demo
    from app.services import demo_service
    await crear_admin(db, email="admin@demo.local")
    monkeypatch.setattr(demo_service.settings, "app_env", "production")
    with pytest.raises(Prohibido):
        await demo_service.cargar()
    with pytest.raises(Prohibido):
        await demo_service.eliminar()
    await demo_service.advertir_cuenta_demo()
    assert "Existe una cuenta de demostración" in caplog.text
    async def no_cerrar_fixture():
        pass
    monkeypatch.setattr(demo, "close_connections", no_cerrar_fixture)
    assert await demo._principal("cargar") == 2
