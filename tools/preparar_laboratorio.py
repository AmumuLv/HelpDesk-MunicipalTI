"""Genera secretos y configuración para un laboratorio vacío y local."""
import base64
from pathlib import Path
import re
import secrets
import string
import sys


def preparar(root, destino):
    if not destino.is_absolute() or destino.is_relative_to(root):
        raise ValueError("Usa un directorio de secretos absoluto y externo al repositorio.")
    env = root / ".env"
    if env.exists() or destino.exists():
        raise FileExistsError("La configuración o el directorio de secretos ya existe.")
    destino.mkdir(mode=0o700)
    valores = {
        "COMPOSE_PROJECT_NAME": "helpdesk-rendimiento-ficticio",
        "APP_ENV": "production",
        "MONGO_DB": "helpdesk_rendimiento_ficticio",
        "SECRET_KEY": secrets.token_hex(32),
        "INSTALACION_TOKEN": secrets.token_hex(32),
        "LICENSE_ENCRYPTION_KEY": base64.urlsafe_b64encode(secrets.token_bytes(32)).decode(),
        "PUBLIC_DOMAIN": "localhost",
        "CADDY_TLS_DIRECTIVE": '"tls internal"',
        "HTTP_PORT": "18160",
        "HTTPS_PORT": "18460",
        "PUBLIC_HTTPS_SUFFIX": ":18460",
        "PROXY_SUBNET": "10.243.246.0/24",
        "CADDY_PROXY_IP": "10.243.246.10",
    }
    archivos = {
        "MONGO_KEYFILE_PATH": "mongo-keyfile",
        "MONGO_ADMIN_PASSWORD_PATH": "mongo-admin",
        "MONGO_APP_PASSWORD_PATH": "mongo-app",
        "MONGO_MIGRACION_PASSWORD_PATH": "mongo-migrador",
        "REDIS_PASSWORD_PATH": "redis-password",
    }
    for variable, nombre in archivos.items():
        path = destino / nombre
        clave = (base64.b64encode(secrets.token_bytes(96)).decode()
                 if variable == "MONGO_KEYFILE_PATH"
                 else "".join(secrets.choice(string.ascii_letters + string.digits) for _ in range(48)))
        path.write_bytes((clave + "\n").encode("ascii"))
        valores[variable] = "'" + path.as_posix() + "'"
    plantilla = (root / ".env.example").read_text(encoding="utf-8")
    plantilla = "\n".join(linea for linea in plantilla.splitlines()
                          if not (re.match(r"^[A-Z_]+=", linea) and linea.split("=", 1)[0] in valores))
    with env.open("x", encoding="utf-8") as archivo:
        archivo.write(plantilla + "\n" + "\n".join(f"{n}={v}" for n, v in valores.items()) + "\n")
    print("Laboratorio local configurado con credenciales generadas. Proyecto: helpdesk-rendimiento-ficticio.")


if __name__ == "__main__":
    preparar(Path.cwd().resolve(), Path(sys.argv[1]))
