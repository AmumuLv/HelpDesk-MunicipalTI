"""Ejercicio local sobre el proyecto Docker ficticio. Requiere Python 3.11+."""
import argparse
import csv
from datetime import datetime, timezone
import json
from pathlib import Path
import secrets
import ssl
import subprocess
import time
from urllib.error import HTTPError, URLError
from urllib.request import Request, urlopen

ROOT = Path(__file__).resolve().parents[1]
PROYECTO = "helpdesk-rendimiento-ficticio"
BASE = "https://localhost:18460"
BASE_DATOS = "helpdesk_rendimiento_ficticio"
CORREO = "administrador-rendimiento@prueba.local"
COMPOSE = ("docker", "compose", "-p", PROYECTO, "-f", "docker-compose.yml",
           "-f", "compose.produccion.yml", "-f", "compose.publico.yml", "-f", "compose.rendimiento.yml")
SERVICIOS = {"mongo", "redis", "api", "worker", "web", "proxy", "clamav"}


def ejecutar(*args, entrada=None):
    return subprocess.run(args, cwd=ROOT, input=entrada, capture_output=True, text=True, encoding="utf-8", check=True).stdout.strip()


def compose(*args):
    return ejecutar(*COMPOSE, *args)


def contenedores():
    rows = ejecutar("docker", "ps", "-a", "--filter", f"label=com.docker.compose.project={PROYECTO}",
                    "--format", '{{.ID}} {{.Label "com.docker.compose.service"}}')
    return {servicio: identificador for linea in rows.splitlines()
            for identificador, servicio in [linea.split()] if servicio in SERVICIOS}


def verificar_config():
    conf = json.loads(compose("config", "--format", "json"))
    assert conf["name"] == PROYECTO
    assert conf["services"]["api"]["environment"]["MONGO_DB"] == BASE_DATOS
    assert all(not v.get("external") and v["name"].startswith(PROYECTO + "_")
               for v in conf["volumes"].values())
    for nombre, servicio in conf["services"].items():
        assert all(p["host_ip"] == "127.0.0.1" and nombre == "proxy"
                   for p in servicio.get("ports", []))


def instante():
    return datetime.now(timezone.utc).isoformat()


def stats(destino, segundos, fase, detener=None):
    with destino.open("w", encoding="utf-8", newline="") as salida:
        campos = ("fecha_utc", "fase", "servicio", "cpu", "memoria", "memoria_pct", "red", "disco", "procesos")
        escritor = csv.DictWriter(salida, fieldnames=campos)
        escritor.writeheader()
        fin = time.monotonic() + segundos
        while time.monotonic() < fin and (detener is None or not detener.is_set()):
            servicios = contenedores()
            if servicios:
                bloques = ejecutar("docker", "stats", "--no-stream", "--format", "{{json .}}", *servicios.values())
                nombre = {identificador: servicio for servicio, identificador in servicios.items()}
                for linea in bloques.splitlines():
                    fila = json.loads(linea)
                    escritor.writerow(dict(zip(campos, (instante(), fase, nombre[fila["ID"][:12]], fila["CPUPerc"],
                        fila["MemUsage"], fila["MemPerc"], fila["NetIO"], fila["BlockIO"], fila["PIDs"]))))
                salida.flush()
            if detener is None:
                time.sleep(2)
            else:
                detener.wait(2)


class Cliente:
    def __init__(self, temporal):
        raiz = temporal / "raiz.crt"
        if not raiz.exists():
            proxy = contenedores()["proxy"]
            ejecutar("docker", "cp", f"{proxy}:/data/caddy/pki/authorities/local/root.crt", str(raiz))
        self.tls = ssl.create_default_context(cafile=raiz)
        self.cab = {}

    def http(self, metodo, ruta, datos=None, *, extra=None, timeout=15, permitir=None):
        inicio = time.monotonic()
        cab = {**self.cab, **(extra or {})}
        cuerpo = None
        if isinstance(datos, bytes):
            cuerpo = datos
        elif datos is not None:
            cab["Content-Type"] = "application/json"
            cuerpo = json.dumps(datos).encode()
        try:
            respuesta = urlopen(Request(BASE + ruta, cuerpo, cab, method=metodo), timeout=timeout, context=self.tls)
        except HTTPError as error:
            respuesta = error
        except (URLError, TimeoutError) as error:
            if permitir is not None:
                return 0, {"tipo": type(error).__name__}, time.monotonic() - inicio
            raise
        with respuesta:
            bruto = respuesta.read()
            valor = json.loads(bruto) if respuesta.headers.get_content_type() == "application/json" else bruto
            demora = time.monotonic() - inicio
            if permitir is not None:
                return respuesta.status, valor, demora
            if not 200 <= respuesta.status < 300:
                raise RuntimeError(f"{metodo} {ruta}: HTTP {respuesta.status}, {mensaje(valor)}")
            print(f"{metodo} {ruta} -> {respuesta.status} ({demora:.3f} s)", flush=True)
            return valor

    def autenticar(self, clave, correo=CORREO):
        respuesta = self.http("POST", "/api/auth/login", {"correo": correo, "password": clave})
        self.cab = {"Authorization": "Bearer " + respuesta["access_token"],
                    "X-CSRF-Token": respuesta["csrf_token"]}


def mensaje(valor):
    if isinstance(valor, dict):
        return {c: valor[c] for c in ("codigo", "mensaje", "estado", "tipo") if c in valor}
    return ""


def python_api(programa):
    try:
        return ejecutar(*COMPOSE, "exec", "-T", "api", "python", "-", entrada=programa)
    except subprocess.CalledProcessError as error:
        raise RuntimeError(error.stderr[:4000]) from error


def sembrar(temporal):
    cliente = Cliente(temporal)
    assert b"<html" in cliente.http("GET", "/").lower()
    assert cliente.http("GET", "/api/health") == {"estado": "ok"}
    instalado = cliente.http("GET", "/api/instalacion")["hay_admin"]
    cuenta = temporal / "cuenta.json"
    if instalado:
        clave = json.loads(cuenta.read_text("utf-8"))["password"]
        cliente.autenticar(clave)
        origen = json.loads(python_api("""
import json
from pymongo import MongoClient
from app.core.config import settings
db = MongoClient(settings.mongo_uri)[settings.mongo_db]
assert db.tickets.count_documents({}) == 0 and db.activos.count_documents({}) == 1
a = db.activos.find_one({"nombre_equipo": "Laptop semilla"})
print(json.dumps({"activo": str(a["_id"]), "oficina": str(a["oficina_id"])}))
"""))
        oficina = {"id": origen["oficina"]}
        activo = {"id": origen["activo"]}
    else:
        token = next(l.split("=", 1)[1] for l in (ROOT / ".env").read_text("utf-8").splitlines()
                     if l.startswith("INSTALACION_TOKEN="))
        clave = secrets.token_urlsafe(32)
        cliente.http("POST", "/api/instalacion/administrador",
                     {"nombre": "Administración ficticia", "email": CORREO, "password": clave},
                     extra={"X-Instalacion-Token": token})
        cuenta.write_text(json.dumps({"correo": CORREO, "password": clave}), encoding="utf-8")
        cliente.autenticar(clave)
        zona = cliente.http("POST", "/api/zonas", {"nombre": "Zona de carga ficticia"})
        oficina = cliente.http("POST", "/api/oficinas", {"nombre": "Oficina de carga ficticia", "zona_id": zona["id"]})
        activo = cliente.http("POST", "/api/activos", {"nombre_equipo": "Laptop semilla", "tipo": "Laptop",
                                                    "oficina_id": oficina["id"]})
    correo = "personal-rendimiento@prueba.local"
    clave_portal = secrets.token_urlsafe(32)
    persona = cliente.http("POST", "/api/usuarios", {"nombre": "Personal ficticio", "email": correo,
                           "rol": "usuario", "oficina_id": oficina["id"], "password": clave_portal})
    cliente.http("POST", f"/api/activos/{activo['id']}/responsable", {"responsable_id": persona["id"]})
    portal = Cliente(temporal)
    portal.autenticar(clave_portal, correo)
    datos = {"tipo_problema": "No enciende", "descripcion": "Incidencia de carga ficticia",
             "persona": {"es_para_mi": True}, "activo_id": activo["id"]}
    ticket = portal.http("POST", "/api/tickets", datos)["ticket"]
    return expandir(temporal)

def expandir(temporal):
    ids = json.loads(python_api(f"""
import json
from datetime import timedelta
from bson import ObjectId
from pymongo import MongoClient
from app.core.config import settings
assert settings.mongo_db == {BASE_DATOS!r}
db = MongoClient(settings.mongo_uri)[settings.mongo_db]
assert db.command("connectionStatus")["authInfo"]["authenticatedUsers"]
activo = db.activos.find_one({{"nombre_equipo": "Laptop semilla"}})
ticket = db.tickets.find_one({{"descripcion": "Incidencia de carga ficticia"}})
assert activo and ticket and db.activos.count_documents({{}}) == db.tickets.count_documents({{}}) == 1
equipos = [dict(activo, _id=ObjectId(), nombre_equipo=f"Equipo ficticio {{i:05}}",
                clave_natural=f"laboratorio-rendimiento-{{i:05}}", reportes=int(i <= 1000))
           for i in range(2, 5001)]
db.activos.insert_many(equipos)
db.tickets.insert_many([dict(ticket, _id=ObjectId(), codigo=f"TKT-CARGA-{{i:06}}",
                            activo_id=equipos[i-2]["_id"], activo_nombre=equipos[i-2]["nombre_equipo"],
                            creado_en=ticket["creado_en"] - timedelta(minutes=i),
                            actualizado_en=ticket["actualizado_en"] - timedelta(minutes=i))
                        for i in range(2, 1001)])
assert db.activos.count_documents({{}}) == 5000
assert db.tickets.count_documents({{}}) == 1000
print(json.dumps({{"ticket": str(ticket["_id"])}}))
"""))
    print("MongoDB autenticado: 5000 equipos y 1000 tickets ficticios")
    ticket = {"id": ids["ticket"]}
    cliente = Cliente(temporal)
    cliente.autenticar(json.loads((temporal / "cuenta.json").read_text("utf-8"))["password"])
    (temporal / "ticket.txt").write_text(ticket["id"], encoding="ascii")
    assert "NOAUTH" in compose("exec", "-T", "redis", "redis-cli", "PING")
    cliente.http("GET", "/api/tickets?pagina=1&por_pagina=25&solo_abiertos=true")
    for tipo, formato, ids, inicio in (("tickets", "excel", [], b"PK"), ("ticket_individual", "pdf", [ticket["id"]], b"%PDF")):
        informe = cliente.http("POST", "/api/exportaciones", {"tipo": tipo, "formato": formato, "ids": ids}, timeout=90)
        assert cliente.http("GET", "/api" + informe["descarga_url"]).startswith(inicio)
    return temporal


def probar_importacion(temporal):
    cliente = Cliente(temporal)
    cliente.autenticar(json.loads((temporal / "cuenta.json").read_text("utf-8"))["password"])
    assert cliente.http("GET", "/api/importacion/plantilla").startswith(b"PK")
    borde = "Helpdesk" + secrets.token_hex(12)
    cuerpo = (
        f'--{borde}\r\nContent-Disposition: form-data; name="archivo"; filename="inventario.csv"\r\n'
        "Content-Type: text/csv\r\n\r\n"
        "AREA,Dispositivo,Codigo patrimonial,Marca\nOficina de carga ficticia,Laptop,LAB-CSV-001,Marca\n"
        f"\r\n--{borde}--\r\n"
    ).encode()
    lote = cliente.http("POST", "/api/importacion/subir", cuerpo,
                       extra={"Content-Type": "multipart/form-data; boundary=" + borde})["lote_id"]
    previa = cliente.http("POST", f"/api/importacion/{lote}/previsualizar", {})
    assert previa["validas"] == 1, "La fila ficticia no se pudo previsualizar."
    resultado = cliente.http("POST", f"/api/importacion/{lote}/confirmar", {})
    assert resultado["creados"] == 1, "La fila ficticia no se confirmó."
    print("Importación CSV autenticada: una fila válida y un equipo creado.")


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    sub = parser.add_subparsers(dest="accion", required=True)
    muestreo = sub.add_parser("stats")
    muestreo.add_argument("destino", type=Path)
    muestreo.add_argument("segundos", type=int)
    muestreo.add_argument("fase")
    semilla = sub.add_parser("sembrar")
    semilla.add_argument("secretos", type=Path)
    expansion = sub.add_parser("expandir")
    expansion.add_argument("secretos", type=Path)
    importacion = sub.add_parser("importar")
    importacion.add_argument("secretos", type=Path)
    salud = sub.add_parser("salud")
    salud.add_argument("secretos", type=Path)
    sub.add_parser("config")
    args = parser.parse_args()
    verificar_config()
    if args.accion == "stats":
        stats(args.destino, args.segundos, args.fase)
    elif args.accion == "sembrar":
        sembrar(args.secretos)
    elif args.accion == "expandir":
        expandir(args.secretos)
    elif args.accion == "importar":
        probar_importacion(args.secretos)
    elif args.accion == "salud":
        print(Cliente(args.secretos).http("GET", "/api/health"))
    else:
        print("Validado: nombre, volúmenes exclusivos y puertos de loopback.")


if __name__ == "__main__":
    main()
