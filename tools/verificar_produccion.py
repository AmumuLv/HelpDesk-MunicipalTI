"""Pruebas del perfil Docker autenticado en el proyecto local ficticio reservado."""
from __future__ import annotations

import argparse
import functools
import json
from pathlib import Path
import secrets
import ssl
import subprocess
from tempfile import TemporaryDirectory
from time import monotonic, sleep
from urllib.error import HTTPError
from urllib.request import Request, urlopen

import verificar_restauracion as fixture

PROYECTO = "helpdesk-produccion-ficticio"
SERVICIOS = ("mongo", "redis", "clamav", "api", "worker", "web", "proxy")
BASE = "https://localhost:18443"


def docker(*args):
    return subprocess.check_output(["docker", *args], cwd=fixture.respaldo.ROOT, text=True)


def contenedor(servicio):
    return f"{PROYECTO}-{servicio}-1"


def comprobar_configuracion():
    for servicio in SERVICIOS:
        plantilla = "{{json .Config.Labels}}\n{{json .HostConfig}}"
        etiquetas, host = map(json.loads, docker("inspect", "--format", plantilla, contenedor(servicio)).splitlines())
        assert etiquetas["com.docker.compose.project"] == PROYECTO
        assert host["ReadonlyRootfs"] and host["CapDrop"] == ["ALL"]
        assert "no-new-privileges" in " ".join(host["SecurityOpt"])
        assert host["RestartPolicy"]["Name"] == "unless-stopped"
        puertos = host.get("PortBindings") or {}
        assert not puertos or servicio == "proxy"
        assert all(x["HostIp"] == "127.0.0.1" for binds in puertos.values() for x in binds)
        print(f"{servicio}: solo lectura, sin capabilities, no-new-privileges, puertos {sorted(puertos)}")


def esperar_salud(servicio):
    limite = monotonic() + 180
    while monotonic() < limite:
        estado = docker("inspect", "--format", "{{.State.Health.Status}}", contenedor(servicio)).strip()
        if estado == "healthy":
            return
        sleep(2)
    raise RuntimeError(f"El servicio {servicio} no recuperó la salud.")


def verificar_http(contexto):
    def consultar(ruta, headers=None):
        try:
            return urlopen(Request(BASE + ruta, headers=headers or {}), context=contexto, timeout=10)
        except HTTPError as error:
            return error

    with consultar("/") as respuesta:
        csp = respuesta.headers.get_all("Content-Security-Policy")
        assert respuesta.status == 200 and csp and len(csp) == 1
        assert "connect-src 'self' wss://localhost:18443;" in csp[0]
        assert respuesta.headers["Strict-Transport-Security"].startswith("max-age=")
    for origen, esperado in ((BASE, BASE), ("https://otra-oficina.invalid", None)):
        with consultar("/api/health", {"Origin": origen}) as respuesta:
            assert respuesta.status == 200 and respuesta.headers.get("Access-Control-Allow-Origin") == esperado
    with consultar("/healthz") as respuesta:
        assert respuesta.status == 200
    print("Certificado local validado, CSP de origen exacto, HSTS y CORS comprobados.")


def verificar_limite_proxy(contexto):
    login = BASE + "/api/auth/login"
    correo = "limite-" + secrets.token_hex(4) + "@prueba.local"
    datos = json.dumps({"correo": correo, "password": secrets.token_urlsafe(32)}).encode()
    for intento in range(1, 7):
        cabeceras = {"Content-Type": "application/json", "X-Forwarded-For": f"192.0.2.{intento}"}
        try:
            respuesta = urlopen(Request(login, datos, cabeceras, method="POST"), context=contexto, timeout=15)
        except HTTPError as error:
            respuesta = error
        with respuesta:
            esperado = 401 if intento <= 5 else 403
            assert respuesta.status == esperado, (intento, respuesta.status)
            if esperado == 403:
                assert json.load(respuesta)["codigo"] == "cuenta_bloqueada"
    print("Caddy y Uvicorn conservan la misma identidad de red para el bloqueo de intentos.")


def verificar_datos():
    assert "NOAUTH" in docker("exec", contenedor("redis"), "redis-cli", "PING")
    assert "denegado correctamente" in docker(
        "exec", contenedor("api"), "python", "-c", """
from app.core.config import settings
from pymongo import MongoClient
from pymongo.errors import OperationFailure
with MongoClient(settings.mongo_uri) as mongo:
    cuenta = mongo[settings.mongo_db].command("connectionStatus")["authInfo"]
    assert cuenta["authenticatedUserRoles"] == [{"role": "readWrite", "db": settings.mongo_db}]
    assert mongo[settings.mongo_db]["_migraciones"].count_documents({}) > 0
    for base, comando in ((mongo.admin, "listCollections"), (mongo[settings.mongo_db], "collMod")):
        try:
            base.command({comando: "_migraciones" if comando == "collMod" else 1})
        except OperationFailure as error:
            assert error.code == 13
        else:
            raise AssertionError("La cuenta de aplicación tiene privilegios inesperados.")
    print("denegado correctamente")
""")
    assert "Authentication" in docker(
        "exec", contenedor("mongo"), "mongosh", "--quiet", "--norc", "--eval",
        "try { db.getSiblingDB('admin').getCollectionNames(); quit(1); } catch (e) { if (e.code !== 13) throw e; print('Authentication requerida'); }",
    )
    print("MongoDB y Redis deniegan acceso anónimo. La cuenta de la API solo tiene readWrite en su base.")


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--reiniciar", action="store_true")
    parser.add_argument("--solo-proxy", action="store_true")
    args = parser.parse_args()
    comprobar_configuracion()
    verificar_datos()
    with TemporaryDirectory(prefix="helpdesk-produccion-ca-") as temporal:
        raiz = Path(temporal) / "raiz.crt"
        docker("cp", f"{contenedor('proxy')}:/data/caddy/pki/authorities/local/root.crt", str(raiz))
        contexto = ssl.create_default_context(cafile=raiz)
        verificar_http(contexto)
        verificar_limite_proxy(contexto)
        if args.solo_proxy:
            return
        fixture.BASE_URL = BASE + "/api"
        fixture.urlopen = functools.partial(urlopen, context=contexto)
        assert not fixture.http("GET", "/instalacion")["hay_admin"]
        password = secrets.token_urlsafe(32)
        ids = fixture.crear(password)
        previo = fixture.comprobar(password, ids)

        login = BASE + "/api/auth/login"
        with urlopen(Request(
            login,
            json.dumps({"correo": fixture.EMAIL_ADMIN, "password": password}).encode(),
            {"Content-Type": "application/json"}, method="POST",
        ), context=contexto, timeout=15) as respuesta:
            cookies = respuesta.headers.get_all("Set-Cookie") or []
            assert len(cookies) >= 2 and all("secure" in cookie.lower() for cookie in cookies)
            assert any("httponly" in cookie.lower() for cookie in cookies)
        print("Cookies seguras y HttpOnly verificadas sobre TLS.")
        if args.reiniciar:
            for servicio in SERVICIOS:
                docker("restart", contenedor(servicio))
                esperar_salud(servicio)
                print(f"{servicio}: saludable después de reiniciar")
            assert fixture.comprobar(password, ids) == previo
            verificar_http(contexto)
            print("Persisten inventario, historial, conversación, foto, adjunto y certificados.")


if __name__ == "__main__":
    main()
