"""Respaldo y restauración de la fase A, solo en proyectos Docker de pruebas."""
from __future__ import annotations

import argparse
from contextlib import contextmanager
from datetime import datetime, timedelta, timezone
import gzip
import hashlib
import json
import os
from pathlib import Path, PurePosixPath
import re
import shutil
import subprocess
import sys
import tarfile
import tempfile
import uuid
import zipfile

ROOT = Path(__file__).resolve().parents[1]
DB = "helpdesk_test_restauracion"
URI = "mongodb://mongo:27017/?replicaSet=rs0"
UPLOADS = "/data/uploads"
API = "api-restauracion"
EXT = ".helpdesk.gpg"
FORMATO = 1
SYSTEM = {"admin", "config", "local"}
INVENTARIO_JS = """
const d = db.getSiblingDB('helpdesk_test_restauracion');
const colecciones = {};
const bases = db.adminCommand({listDatabases: 1, nameOnly: true}).databases.map(x => x.name).sort();
for (const c of d.getCollectionInfos({type: 'collection'})) {
  colecciones[c.name] = d.getCollection(c.name).countDocuments({});
}
const adjuntos = d.adjuntos.find({}, {_id: 0, ruta: 1, tamano: 1, sha256: 1}).toArray();
const fotos = d.usuarios.find({'foto.nombre': {$exists: true}}, {_id: 0, 'foto.nombre': 1, 'foto.tamano': 1}).toArray();
print(JSON.stringify({bases, replica: db.hello().setName, version_mongo: db.version(), colecciones, adjuntos, fotos}));
"""


class ErrorRespaldo(Exception):
    """Error operativo con un mensaje apto para el registro."""


def correr(args, *, stdin=None, stdout=subprocess.PIPE, etapa):
    resultado = subprocess.run(args, cwd=ROOT, stdin=stdin, stdout=stdout, stderr=subprocess.PIPE)
    if resultado.returncode:
        raise ErrorRespaldo(f"{etapa} falló (código {resultado.returncode}).")
    return resultado.stdout


def docker(*args, **kwargs):
    return correr(["docker", *args], **kwargs)


def compose(proyecto, *args, **kwargs):
    return docker("compose", "-p", proyecto, "-f", "compose.pruebas.yml", *args, **kwargs)


def inspeccionar(container, seccion):
    return json.loads(docker("inspect", "--format", "{{json ." + seccion + "}}", container,
                             etapa="Inspeccionar el servicio aislado"))


def contenedor(proyecto, servicio, volumen, montaje):
    id_ = compose(proyecto, "ps", "-a", "-q", servicio, etapa="Encontrar contenedor").decode().split()
    if len(id_) != 1:
        raise ErrorRespaldo(f"Falta el contenedor aislado de {servicio}.")
    etiqueta = inspeccionar(id_[0], "Config.Labels")
    montajes = inspeccionar(id_[0], "Mounts")
    if (etiqueta.get("com.docker.compose.project") != proyecto
            or etiqueta.get("com.docker.compose.service") != servicio
            or not any(m.get("Type") == "volume" and m.get("Name") == proyecto + "_" + volumen
                       and m.get("Destination") == montaje for m in montajes)):
        raise ErrorRespaldo("El contenedor o su volumen pertenecen a otro entorno.")
    return id_[0]


def nombre_proyecto(proyecto):
    if not re.fullmatch(r"helpdesk-respaldo-[a-z0-9][a-z0-9-]{0,40}", proyecto):
        raise ErrorRespaldo("Usa un proyecto ficticio con prefijo helpdesk-respaldo-.")


@contextmanager
def operacion_exclusiva(proyecto):
    nombre_proyecto(proyecto)
    marca = Path(tempfile.gettempdir()) / (proyecto + ".respaldo.lock")
    try:
        marca.mkdir(mode=0o700)
    except FileExistsError as error:
        raise ErrorRespaldo("Ya hay una operación en este proyecto o quedó un bloqueo de una ejecución interrumpida.") from error
    try:
        yield
    finally:
        marca.rmdir()


def entorno(proyecto):
    nombre_proyecto(proyecto)
    mongo = contenedor(proyecto, "mongo", "mongo-pruebas", "/data/db")
    api = contenedor(proyecto, API, "datos-restauracion", "/data")
    env = dict(v.split("=", 1) for v in inspeccionar(api, "Config.Env") if "=" in v)
    if (env.get("APP_ENV"), env.get("MONGO_DB"), env.get("MONGO_URI"), env.get("UPLOAD_DIR", UPLOADS)) != (
            "test", DB, URI, UPLOADS):
        raise ErrorRespaldo("La configuración de la API no corresponde al laboratorio de restauración.")
    if any(inspeccionar(mongo, "HostConfig.PortBindings") or {}):
        raise ErrorRespaldo("MongoDB de pruebas debe permanecer sin puertos publicados.")
    servicios = compose(proyecto, "ps", "--status", "running", "--services",
                        etapa="Comprobar escritores activos").decode().splitlines()
    if set(servicios) - {"mongo", "redis", API}:
        raise ErrorRespaldo("Hay otros servicios activos. Detén los escritores del laboratorio.")
    return mongo, api


def inventario(mongo):
    datos = json.loads(docker("exec", mongo, "mongosh", "--quiet", "--norc", "--host", "127.0.0.1",
                              "--eval", INVENTARIO_JS, etapa="Inventariar MongoDB"))
    if datos["replica"] != "rs0" or set(datos["bases"]) - SYSTEM - {DB}:
        raise ErrorRespaldo("Se exige una réplica rs0 dedicada con una sola base de aplicación.")
    return datos


def huella(ruta):
    with ruta.open("rb") as f:
        return hashlib.file_digest(f, "sha256").hexdigest()


def nombre_seguro(nombre):
    p = PurePosixPath(nombre)
    if (not nombre or p.is_absolute() or p.as_posix() != nombre or "\\" in nombre
            or any(part in {"", ".", ".."} or re.search(r'[:*?"<>|\x00-\x1f]', part)
                   or part.endswith((" ", ".")) or re.fullmatch(r"(?:CON|PRN|AUX|NUL|COM[1-9\u00b9\u00b2\u00b3]|LPT[1-9\u00b9\u00b2\u00b3])(?:\..*)?", part, re.I)
                   for part in p.parts)):
        raise ErrorRespaldo("El archivo contiene una ruta no permitida.")
    return p


def archivos(base):
    resultado = {}
    for ruta in sorted(base.rglob("*")):
        if ruta.is_symlink() or not (ruta.is_file() or ruta.is_dir()):
            raise ErrorRespaldo("Se encontró un enlace o un archivo especial.")
        if ruta.is_file():
            nombre = ruta.relative_to(base).as_posix()
            nombre_seguro(nombre)
            resultado[nombre] = {"bytes": ruta.stat().st_size, "sha256": huella(ruta)}
    return resultado


def referencias(datos, registro):
    rutas = set()
    for adjunto in datos["adjuntos"]:
        ruta = adjunto.get("ruta", "")
        if not isinstance(ruta, str) or not ruta.startswith(UPLOADS + "/"):
            raise ErrorRespaldo("Hay un adjunto con una ruta fuera del volumen admitido.")
        nombre = "uploads/" + ruta.removeprefix(UPLOADS + "/")
        nombre_seguro(nombre)
        archivos_ref(nombre, adjunto, registro)
        rutas.add(nombre)
    for usuario in datos["fotos"]:
        foto = usuario.get("foto") or {}
        nombre = foto.get("nombre")
        if not isinstance(nombre, str) or len(nombre_seguro(nombre).parts) != 1:
            raise ErrorRespaldo("Hay una referencia de foto inválida.")
        nombre = "uploads/fotos/" + nombre
        archivos_ref(nombre, foto, registro)
        rutas.add(nombre)
    return {"adjuntos": len(datos["adjuntos"]), "fotos": len(datos["fotos"]), "archivos": sorted(rutas)}


def archivos_ref(nombre, ref, registro):
    info = registro.get(nombre)
    if not info:
        raise ErrorRespaldo("Falta un archivo referenciado por MongoDB. El conjunto no es recuperable.")
    if (ref.get("tamano") is not None and ref["tamano"] != info["bytes"]
            or ref.get("sha256") and ref["sha256"] != info["sha256"]):
        raise ErrorRespaldo("El contenido de un archivo referenciado difiere de MongoDB.")


def copiar_uploads(api, destino):
    destino.mkdir()
    # El tar viene de Docker. Se extraen únicamente archivos y carpetas normales.
    with tempfile.TemporaryFile() as f:
        docker("cp", f"{api}:{UPLOADS}/.", "-", stdout=f, etapa="Copiar el volumen de archivos")
        f.seek(0)
        with tarfile.open(fileobj=f, mode="r:") as tar:
            for entrada in tar:
                nombre = entrada.name.removeprefix("./").rstrip("/")
                if nombre == "." or not nombre:
                    if entrada.isdir():
                        continue
                    raise ErrorRespaldo("Entrada inválida en el volumen de archivos.")
                salida = destino / nombre_seguro(nombre)
                if entrada.isdir():
                    salida.mkdir(parents=True, exist_ok=True)
                elif entrada.isfile():
                    salida.parent.mkdir(parents=True, exist_ok=True)
                    with tar.extractfile(entrada) as origen, salida.open("xb") as archivo:
                        shutil.copyfileobj(origen, archivo)
                else:
                    raise ErrorRespaldo("El volumen contiene una entrada distinta de un archivo o carpeta.")


@contextmanager
def api_pausada(proyecto, api):
    activa = inspeccionar(api, "State")["Running"]
    if activa:
        compose(proyecto, "stop", API, etapa="Pausar las escrituras de la API")
    try:
        yield
    finally:
        if activa:
            compose(proyecto, "start", API, etapa="Reanudar la API de pruebas")


def ruta_gpg(gpg, ruta):
    # El GPG de Git para Windows usa rutas POSIX. Gpg4win y Linux usan su ruta nativa.
    ejecutable = shutil.which(gpg)
    cygpath = Path(ejecutable).with_name("cygpath.exe") if ejecutable else None
    if os.name == "nt" and cygpath and cygpath.is_file():
        return correr([str(cygpath), "-u", str(ruta)], etapa="Convertir la ruta de GPG").decode("utf-8").strip()
    return str(ruta)


def cifrar(gpg, clave_publica, origen, destino):
    with tempfile.TemporaryDirectory(prefix="helpdesk-gpg-publica-") as hogar:
        base = [gpg, "--batch", "--no-tty", "--homedir", ruta_gpg(gpg, hogar)]
        paquetes = correr(base + ["--list-packets", ruta_gpg(gpg, clave_publica)], etapa="Validar la clave pública")
        if b":secret " in paquetes:
            raise ErrorRespaldo("La clave para respaldar debe contener solo la parte pública.")
        correr(base + ["--import", ruta_gpg(gpg, clave_publica)], etapa="Importar la clave pública")
        listado = correr(base + ["--with-colons", "--list-keys"], etapa="Leer el destinatario GPG").decode()
        if sum(linea.startswith("pub:") for linea in listado.splitlines()) != 1:
            raise ErrorRespaldo("Indica un archivo con exactamente una clave pública.")
        receptor = next(linea.split(":")[9] for linea in listado.splitlines() if linea.startswith("fpr:"))
        correr(base + ["--trust-model", "always", "--recipient", receptor, "--output", ruta_gpg(gpg, destino),
                       "--encrypt", ruta_gpg(gpg, origen)], etapa="Cifrar el respaldo")


def abrir_paquete(archivo, base):
    with zipfile.ZipFile(archivo) as z:
        nombres = z.namelist()
        if len(nombres) != len({n.casefold() for n in nombres}) or "manifiesto.json" not in nombres:
            raise ErrorRespaldo("Hay entradas duplicadas o falta el manifiesto.")
        manifiesto = json.loads(z.read("manifiesto.json"))
        registro = manifiesto.get("archivos")
        if (manifiesto.get("formato") != FORMATO or manifiesto.get("base") != DB
                or not isinstance(registro, dict) or "mongo.archive.gz" not in registro
                or set(nombres) != {"manifiesto.json", *registro}):
            raise ErrorRespaldo("El paquete y el manifiesto no coinciden.")
        for nombre, esperado in registro.items():
            ruta = nombre_seguro(nombre)
            if nombre != "mongo.archive.gz" and not nombre.startswith("uploads/"):
                raise ErrorRespaldo("El paquete contiene un archivo no permitido.")
            info = z.getinfo(nombre)
            if info.file_size != esperado["bytes"]:
                raise ErrorRespaldo("El tamaño de un archivo difiere del manifiesto.")
            destino = base / ruta
            destino.parent.mkdir(parents=True, exist_ok=True)
            with z.open(info) as src, destino.open("xb") as dst:
                shutil.copyfileobj(src, dst)
            if huella(destino) != esperado["sha256"]:
                raise ErrorRespaldo("El SHA-256 de un archivo difiere del manifiesto.")
    return manifiesto


def publicar(origen, destino):
    fd, nombre = tempfile.mkstemp(dir=destino.parent, prefix=destino.name + ".", suffix=".parcial")
    temporal = Path(nombre)
    try:
        with os.fdopen(fd, "wb") as dst, origen.open("rb") as src:
            shutil.copyfileobj(src, dst)
            dst.flush()
            os.fsync(dst.fileno())
        if huella(origen) != huella(temporal):
            raise ErrorRespaldo("La copia de destino tiene un SHA-256 distinto.")
        os.replace(temporal, destino)
    finally:
        temporal.unlink(missing_ok=True)


def purgar(destino, dias, actual):
    limite = datetime.now(timezone.utc) - timedelta(days=dias)
    for archivo in destino.iterdir():
        if archivo == actual or archivo.is_symlink() or not archivo.is_file():
            continue
        if re.fullmatch(r"helpdesk-\d{8}T\d{6}Z-[0-9a-f]{12}\.helpdesk\.gpg", archivo.name):
            if datetime.fromtimestamp(archivo.stat().st_mtime, timezone.utc) < limite:
                archivo.unlink()


def respaldar(args):
    mongo, api = entorno(args.proyecto)
    local = args.destino.resolve()
    externo = args.copia_externa.resolve() if args.copia_externa else None
    if local.is_relative_to(ROOT) or (externo and (externo.is_relative_to(ROOT) or externo == local)):
        raise ErrorRespaldo("Usa directorios distintos fuera del repositorio.")
    local.mkdir(parents=True, exist_ok=True)
    if externo and not externo.is_dir():
        raise ErrorRespaldo("El destino externo configurado debe existir y estar montado.")
    ahora = datetime.now(timezone.utc)
    nombre = f"helpdesk-{ahora:%Y%m%dT%H%M%SZ}-{uuid.uuid4().hex[:12]}{EXT}"
    with tempfile.TemporaryDirectory(prefix="helpdesk-respaldo-") as temporal:
        raiz = Path(temporal)
        paquete = raiz / "contenido"
        paquete.mkdir()
        with api_pausada(args.proyecto, api):
            datos = inventario(mongo)
            if datos["colecciones"].get("usuarios", 0) < 1:
                raise ErrorRespaldo("Volcado vacío o instalación sin usuarios registrados.")
            dump = paquete / "mongo.archive.gz"
            with dump.open("xb") as f:
                docker("exec", mongo, "mongodump", "--host", "127.0.0.1", "--archive", "--gzip", "--oplog",
                       stdout=f, etapa="Crear el volcado MongoDB con oplog")
            with gzip.open(dump, "rb") as volcado:
                if not volcado.read(1):
                    raise ErrorRespaldo("El volcado de MongoDB quedó vacío.")
            copiar_uploads(api, paquete / "uploads")
            if inventario(mongo) != datos:
                raise ErrorRespaldo("MongoDB cambió durante la captura. Repite con todos los escritores detenidos.")
            instante = datetime.now(timezone.utc).isoformat()
        registro = archivos(paquete)
        commit = correr(["git", "rev-parse", "HEAD"], etapa="Leer el commit").decode().strip()
        manifiesto = {"formato": FORMATO, "creado_utc": instante, "commit": commit,
                      "version_app": json.loads((ROOT / "frontend/package.json").read_text(encoding="utf-8"))["version"],
                      "version_mongo": datos["version_mongo"], "proyecto": args.proyecto, "base": DB,
                      "mongo": "replica-oplog", "colecciones": datos["colecciones"], "archivos": registro,
                      "referencias": referencias(datos, registro)}
        zip_path = raiz / "conjunto.zip"
        with zipfile.ZipFile(zip_path, "x", compression=zipfile.ZIP_DEFLATED, compresslevel=3) as z:
            for archivo in registro:
                z.write(paquete / archivo, archivo)
            z.writestr("manifiesto.json", json.dumps(manifiesto, ensure_ascii=False, sort_keys=True, indent=2))
        privado = raiz / nombre
        cifrar(args.gpg, args.clave_publica.resolve(), zip_path, privado)
        if privado.stat().st_size < 20:
            raise ErrorRespaldo("El cifrado produjo un archivo vacío.")
        destino = local / nombre
        publicar(privado, destino)
        if externo:
            try:
                publicar(privado, externo / nombre)
            except (OSError, ErrorRespaldo) as error:
                raise ErrorRespaldo("Falló la copia externa. El respaldo local permanece disponible.") from error
        if args.retencion_dias is not None:
            purgar(local, args.retencion_dias, destino)
        print(f"Respaldo completo {nombre}")
        print(f"Documentos: {sum(datos['colecciones'].values())}, archivos: {len(registro)}, "
              f"adjuntos: {len(datos['adjuntos'])}, fotos: {len(datos['fotos'])}, bytes cifrados: {destino.stat().st_size}")
        print(f"SHA-256 del cifrado: {huella(destino)}")
        if externo:
            print("Copia externa verificada por SHA-256.")


def restaurar(args):
    if not args.origen.name.endswith(EXT) or not args.llavero.resolve().is_dir():
        raise ErrorRespaldo("Indica un respaldo cifrado y el llavero externo de recuperación.")
    mongo, api = entorno(args.proyecto)
    if inspeccionar(api, "State")["Running"]:
        raise ErrorRespaldo("El destino debe permanecer detenido hasta terminar la restauración.")
    with tempfile.TemporaryDirectory(prefix="helpdesk-restauracion-") as temporal:
        raiz = Path(temporal)
        zip_path = raiz / "conjunto.zip"
        correr([args.gpg, "--batch", "--no-tty", "--homedir", ruta_gpg(args.gpg, args.llavero.resolve()),
                "--output", ruta_gpg(args.gpg, zip_path), "--decrypt", ruta_gpg(args.gpg, args.origen.resolve())], etapa="Descifrar el respaldo")
        payload = raiz / "datos"
        payload.mkdir()
        manifiesto = abrir_paquete(zip_path, payload)
        if manifiesto["proyecto"] == args.proyecto:
            raise ErrorRespaldo("Crea un proyecto de destino nuevo con otro nombre.")
        datos = inventario(mongo)
        if set(datos["bases"]) - SYSTEM or datos["colecciones"]:
            raise ErrorRespaldo("La base de destino debe estar vacía.")
        if datos["version_mongo"].split(".")[0] != manifiesto["version_mongo"].split(".")[0]:
            raise ErrorRespaldo("La versión mayor de MongoDB del destino no coincide.")
        uploads = payload / "uploads"
        uploads.mkdir(exist_ok=True)
        imagen = inspeccionar(api, "Image")
        helper = ("run", "--rm", "--network", "none", "--user", "root", "--volumes-from", api,
                  "--entrypoint", "sh", imagen, "-ec")
        docker(*helper, 'test ! -e /data/uploads || test -z "$(find /data/uploads -mindepth 1 -print -quit)"',
               etapa="Comprobar que el volumen de archivos esté vacío")
        try:
            with (payload / "mongo.archive.gz").open("rb") as f:
                docker("exec", "-i", mongo, "mongorestore", "--host", "127.0.0.1", "--archive", "--gzip",
                       "--oplogReplay", "--stopOnError", stdin=f, etapa="Restaurar MongoDB y reproducir el oplog")
            restaurado = inventario(mongo)
            if restaurado["colecciones"] != manifiesto["colecciones"]:
                raise ErrorRespaldo("Los documentos por colección difieren del manifiesto.")
            if referencias(restaurado, manifiesto["archivos"]) != manifiesto["referencias"]:
                raise ErrorRespaldo("Las referencias restauradas difieren del manifiesto.")
            docker("cp", str(uploads), f"{api}:/data/", etapa="Restaurar los adjuntos y fotos")
            docker(*helper, "chown -R 10001:10001 /data/uploads", etapa="Ajustar permisos del volumen")
            verificado = raiz / "verificado"
            verificado.mkdir()
            copiar_uploads(api, verificado / "uploads")
            if archivos(verificado) != {k: v for k, v in manifiesto["archivos"].items() if k.startswith("uploads/")}:
                raise ErrorRespaldo("Los archivos escritos en el volumen difieren del manifiesto.")
        except (ErrorRespaldo, OSError) as error:
            raise ErrorRespaldo(f"{error} Descarta solo este destino ficticio y restaura en otro nuevo.") from error
        print("Restauración verificada: SHA-256 de cada archivo y documentos por colección.")
        print(json.dumps(restaurado["colecciones"], ensure_ascii=False, sort_keys=True))


def main(argv=None):
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--gpg", default="gpg")
    comandos = parser.add_subparsers(dest="comando", required=True)
    backup = comandos.add_parser("respaldar")
    backup.add_argument("--proyecto", required=True)
    backup.add_argument("--destino", type=Path, required=True)
    backup.add_argument("--clave-publica", type=Path, required=True)
    backup.add_argument("--copia-externa", type=Path)
    backup.add_argument("--retencion-dias", type=int)
    recovery = comandos.add_parser("restaurar")
    recovery.add_argument("--proyecto", required=True)
    recovery.add_argument("--origen", type=Path, required=True)
    recovery.add_argument("--llavero", type=Path, required=True)
    args = parser.parse_args(argv)
    if args.comando == "respaldar" and args.retencion_dias is not None and args.retencion_dias < 1:
        parser.error("--retencion-dias debe ser mayor o igual que 1.")
    try:
        with operacion_exclusiva(args.proyecto):
            (respaldar if args.comando == "respaldar" else restaurar)(args)
    except OSError as error:
        print(f"ERROR: fallo del sistema de archivos o herramienta (errno {error.errno}). "
              "Comprueba espacio, permisos y disponibilidad; revisa el último respaldo válido.", file=sys.stderr)
        return 1
    except (ErrorRespaldo, KeyError, TypeError, ValueError, zipfile.BadZipFile, tarfile.TarError) as error:
        detalle = str(error) if isinstance(error, ErrorRespaldo) else "Formato o metadatos de respaldo inválidos."
        print(f"ERROR: {detalle}", file=sys.stderr)
        return 1
    return 0


if __name__ == "__main__":
    raise SystemExit(main())