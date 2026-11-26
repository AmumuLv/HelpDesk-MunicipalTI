"""Ensayo explícito de recuperación con la API real y datos generados para la prueba."""
from __future__ import annotations

import argparse
import hashlib
import json
from ipaddress import IPv4Network
import os
from pathlib import Path
import secrets
import struct
import subprocess
import sys
from tempfile import TemporaryDirectory
from time import monotonic
from urllib.error import HTTPError
from urllib.request import Request, urlopen
import zlib

import respaldos as respaldo

BASE_URL = "http://127.0.0.1:18101/api"
SUFIJO = secrets.token_hex(6)
ORIGEN = "helpdesk-respaldo-origen-" + SUFIJO
DESTINO = "helpdesk-respaldo-destino-" + SUFIJO
EMAIL_ADMIN = "admin-respaldo@prueba.local"
EMAIL_USUARIO = "usuario-respaldo@prueba.local"
VARIABLE_TOKEN = "HELPDESK_TOKEN_ENSAYO_RESTAURACION"
red_laboratorio: tuple[str, ...] = ()


def orden(args, *, esperado=0):
    print("> " + subprocess.list2cmdline(args), flush=True)
    result = subprocess.run(args, cwd=respaldo.ROOT)
    print(f"Código de salida: {result.returncode}", flush=True)
    if result.returncode != esperado:
        raise RuntimeError("Un comando del ensayo terminó con un resultado distinto al esperado.")


def compose(proyecto, *args):
    orden(["docker", "compose", "-p", proyecto, "-f", "compose.pruebas.yml", *red_laboratorio,
           "--profile", "restauracion", *args])


def retirar(proyecto, *, conservar_volumenes):
    if proyecto not in {ORIGEN, DESTINO}:
        raise RuntimeError("Proyecto fuera de la lista de laboratorios.")
    cmd = ["docker", "compose", "-p", proyecto, "-f", "compose.pruebas.yml", "--profile",
           "restauracion", "config", "--format", "json"]
    configuracion = json.loads(respaldo.correr(cmd, etapa="Validar el alcance del borrado de pruebas"))
    if configuracion["name"] != proyecto or any(
        v.get("external") or not v["name"].startswith(proyecto + "_")
        for v in configuracion["volumes"].values()
    ):
        raise RuntimeError("El proyecto usa volúmenes ajenos.")
    opciones = () if conservar_volumenes else ("--volumes",)
    compose(proyecto, "down", *opciones, "--remove-orphans")


def http(metodo, ruta, *, datos=None, cab=None, imagen=None, estado=200):
    headers = dict(cab or {})
    cuerpo = None
    if datos is not None:
        headers["Content-Type"] = "application/json"
        cuerpo = json.dumps(datos).encode()
    elif imagen is not None:
        borde = "HelpdeskFixture" + secrets.token_hex(10)
        headers["Content-Type"] = f"multipart/form-data; boundary={borde}"
        cuerpo = (f'--{borde}\r\nContent-Disposition: form-data; name="archivo"; filename="prueba.png"\r\n'
                  'Content-Type: image/png\r\n\r\n').encode() + imagen + f"\r\n--{borde}--\r\n".encode()
    try:
        with urlopen(Request(BASE_URL + ruta, cuerpo, headers, method=metodo), timeout=45) as response:
            status, tipo, contenido = response.status, response.headers.get_content_type(), response.read()
    except HTTPError as error:
        status, tipo, contenido = error.code, error.headers.get_content_type(), error.read()
    print(f"{metodo} {ruta} → {status}", flush=True)
    if status != estado:
        raise RuntimeError(f"Estado esperado {estado}, recibido {status} en {ruta}.")
    return json.loads(contenido) if tipo == "application/json" else contenido


def login(email, password):
    datos = http("POST", "/auth/login", datos={"correo": email, "password": password})
    return {"Authorization": "Bearer " + datos["access_token"], "X-CSRF-Token": datos["csrf_token"]}


def png(color):
    def chunk(tipo, datos):
        pares = tipo + datos
        return struct.pack(">I", len(datos)) + pares + struct.pack(">I", zlib.crc32(pares))
    filas = (b"\x00" + color * 16) * 16
    return (b"\x89PNG\r\n\x1a\n" + chunk(b"IHDR", struct.pack(">IIBBBBB", 16, 16, 8, 2, 0, 0, 0))
            + chunk(b"IDAT", zlib.compress(filas)) + chunk(b"IEND", b""))


def crear(password):
    http("POST", "/instalacion/administrador", cab={"X-Instalacion-Token": os.environ[VARIABLE_TOKEN]}, datos={
        "nombre": "Administradora de recuperacion ficticia", "email": EMAIL_ADMIN, "password": password,
    })
    admin = login(EMAIL_ADMIN, password)
    zona = http("POST", "/zonas", cab=admin, datos={"nombre": "Zona de ensayo"}, estado=201)
    oficina = http("POST", "/oficinas", cab=admin, datos={"nombre": "Oficina de ensayo", "zona_id": zona["id"]}, estado=201)
    usuario = http("POST", "/usuarios", cab=admin, datos={
        "nombre": "Trabajador de recuperacion ficticio", "email": EMAIL_USUARIO, "password": password,
        "rol": "usuario", "oficina_id": oficina["id"],
    }, estado=201)
    activo = http("POST", "/activos", cab=admin, datos={
        "nombre_equipo": "Laptop de recuperacion ficticia", "tipo": "Laptop", "oficina_id": oficina["id"],
        "responsable_id": usuario["id"],
    }, estado=201)
    portal = login(EMAIL_USUARIO, password)
    ticket = http("POST", "/tickets", cab=portal, datos={
        "tipo_problema": "No enciende", "descripcion": "Caso ficticio para recuperar",
        "persona": {"es_para_mi": True},
    }, estado=201)["ticket"]
    adjunto = http("POST", "/adjuntos", cab=portal, imagen=png(b"\x20\x60\xa0"), estado=201)
    http("POST", f"/tickets/{ticket['id']}/mensajes", cab=portal,
         datos={"cuerpo": "Conversacion de ensayo", "adjuntos": [adjunto["id"]]}, estado=201)
    http("POST", f"/usuarios/{usuario['id']}/foto", cab=portal, imagen=png(b"\xa0\x60\x20"))
    conversacion = http("POST", "/ia/asistente", cab=admin,
                        datos={"pregunta": "¿Cuántos equipos tenemos registrados?"})
    return {"activo": activo["id"], "usuario": usuario["id"], "ticket": ticket["id"],
            "adjunto": adjunto["id"], "conversacion": conversacion["conversacion_id"]}


def comprobar(password, ids):
    admin = login(EMAIL_ADMIN, password)
    portal = login(EMAIL_USUARIO, password)
    ticket = http("GET", f"/tickets/{ids['ticket']}", cab=admin)
    activo = http("GET", f"/activos/{ids['activo']}", cab=admin)
    chat = http("GET", f"/tickets/{ids['ticket']}/mensajes", cab=portal)["items"]
    asistente = http("GET", f"/ia/asistente/conversaciones/{ids['conversacion']}", cab=admin)
    adjunto = http("GET", f"/adjuntos/{ids['adjunto']}", cab=portal)
    foto = http("GET", f"/usuarios/{ids['usuario']}/foto", cab=portal)
    assert ticket["id"] == ids["ticket"] and ticket["eventos"]
    assert activo["id"] == ids["activo"] and activo["nombre_equipo"] == "Laptop de recuperacion ficticia"
    assert any(ids["adjunto"] in m.get("adjuntos", []) and m["cuerpo"] == "Conversacion de ensayo" for m in chat)
    assert asistente["id"] == ids["conversacion"] and len(asistente["mensajes"]) >= 2
    assert adjunto and adjunto != foto and foto[:4] == b"RIFF" and foto[8:12] == b"WEBP"
    return {"ticket": (ticket["id"], ticket["eventos"]), "inventario": activo["id"],
            "chat_ticket": chat, "chat_analisis": asistente["mensajes"],
            "adjunto_sha256": hashlib.sha256(adjunto).hexdigest(), "foto_sha256": hashlib.sha256(foto).hexdigest()}


def ensayo(gpg, *, conservar_volumenes):
    with TemporaryDirectory(prefix="hdb-lab-") as carpeta:
        raiz = Path(carpeta)
        llaves = raiz / "custodia"
        llaves.mkdir(mode=0o700)
        publico = raiz / "destinatario.asc"
        local, externo = raiz / "local", raiz / "externo-simulado"
        local.mkdir()
        externo.mkdir()
        base_gpg = [gpg, "--batch", "--no-tty", "--homedir", respaldo.ruta_gpg(gpg, llaves)]
        identidad = "Recuperacion ficticia HelpDesk <custodia@prueba.local>"
        orden(base_gpg + ["--pinentry-mode", "loopback", "--passphrase", "", "--quick-generate-key",
                          identidad, "default", "default", "never"])
        with publico.open("xb") as f:
            respaldo.correr(base_gpg + ["--armor", "--export", identidad], stdout=f, etapa="Exportar clave pública ficticia")
        programa = [sys.executable, "tools/respaldos.py", "--gpg", gpg]
        generar = programa + ["respaldar", "--proyecto", ORIGEN, "--destino", str(local),
                              "--clave-publica", str(publico), "--copia-externa", str(externo), "--retencion-dias", "1"]
        assert not http("GET", "/instalacion")["hay_admin"]
        orden(generar, esperado=1)
        assert not list(local.iterdir()) and not list(externo.iterdir())
        compose(ORIGEN, "up", "-d", "--no-build", "--wait", "--wait-timeout", "180", "api-restauracion")
        password = secrets.token_urlsafe(28)
        ids = crear(password)
        previo = comprobar(password, ids)

        mongo, api = respaldo.entorno(ORIGEN)
        referencias = respaldo.inventario(mongo)
        archivo = referencias["adjuntos"][0]["ruta"]
        # Oculta un archivo ficticio sin cambiar su referencia en Mongo.
        orden(["docker", "exec", api, "mv", archivo, archivo + ".fuera"])
        try:
            orden(generar, esperado=1)
            assert not list(local.iterdir()) and not list(externo.iterdir())
            assert respaldo.inspeccionar(api, "State")["Running"]
        finally:
            orden(["docker", "exec", api, "mv", archivo + ".fuera", archivo])
        # El programa controla que los dos destinos tengan la misma huella.
        inicio_copia = monotonic()
        orden(generar)
        demora_copia = monotonic() - inicio_copia
        (paquete,) = list(local.glob("*" + respaldo.EXT))
        copia = externo / paquete.name
        assert respaldo.huella(paquete) == respaldo.huella(copia)
        print(f"Respaldo tardó {demora_copia:.2f} s, ocupó {paquete.stat().st_size} bytes por copia.", flush=True)

        retirar(ORIGEN, conservar_volumenes=conservar_volumenes)
        assert not respaldo.compose(ORIGEN, "ps", "-a", "-q", etapa="Verificar eliminación de origen").strip()
        print("Servicios de origen retirados. La recuperación usa la copia externa simulada.", flush=True)
        inicio = monotonic()
        compose(DESTINO, "up", "-d", "--no-build", "--wait", "--wait-timeout", "180", "mongo", "redis", "mongo-init")
        compose(DESTINO, "create", "--no-build", "api-restauracion")
        orden(programa + ["restaurar", "--proyecto", DESTINO, "--origen", str(copia), "--llavero", str(llaves)])
        compose(DESTINO, "up", "-d", "--no-build", "--wait", "--wait-timeout", "180", "api-restauracion")
        despues = comprobar(password, ids)
        assert previo == despues
        print(f"RTO medido: {monotonic() - inicio:.2f} s desde la creación del destino hasta todas las comprobaciones HTTP.", flush=True)
        print(f"Adjunto abierto, SHA-256 {despues['adjunto_sha256']}", flush=True)
        print(f"Foto abierta, SHA-256 {despues['foto_sha256']}", flush=True)
        print("Aprobado: login TI y portal, ticket e historial, inventario, conversación del ticket y de Análisis IA.", flush=True)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--gpg", default="gpg")
    parser.add_argument("--conservar-volumenes", action="store_true")
    parser.add_argument("--subred", type=IPv4Network, help="Subred IPv4 libre para el ensayo aislado")
    args = parser.parse_args()
    os.environ[VARIABLE_TOKEN] = secrets.token_urlsafe(32)
    with TemporaryDirectory(prefix="hdb-red-") as carpeta:
        if args.subred:
            global red_laboratorio
            override = Path(carpeta) / "red.yml"
            override.write_text(
                f"networks:\n  default:\n    ipam:\n      config:\n        - subnet: {args.subred}\n",
                encoding="utf-8",
            )
            red_laboratorio = ("-f", str(override))
        try:
            compose(ORIGEN, "up", "-d", "--no-build", "--wait", "--wait-timeout", "180", "api-restauracion")
            ensayo(args.gpg, conservar_volumenes=args.conservar_volumenes)
        finally:
            for proyecto in (ORIGEN, DESTINO):
                retirar(proyecto, conservar_volumenes=args.conservar_volumenes)


if __name__ == "__main__":
    main()