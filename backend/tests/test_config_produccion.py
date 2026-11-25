import pytest
from pymongo.uri_parser import parse_uri
from redis.connection import parse_url

from app.core.config import Settings


def test_credenciales_por_archivo_configuran_cuentas_distintas(tmp_path):
    mongo, redis, migracion = (tmp_path / nombre for nombre in ("mongo", "redis", "migracion"))
    for archivo, texto in ((mongo, "m"), (redis, "r"), (migracion, "d")):
        archivo.write_text(texto * 40 + "\n", encoding="utf-8")
    opciones = {"mongo_db": "helpdesk_test", "redis_password_file": redis}
    aplicacion = Settings(mongo_app_password_file=mongo, **opciones)
    migrador = Settings(mongo_migracion_password_file=migracion, **opciones)
    assert parse_uri(aplicacion.mongo_uri)["username"] == "helpdesk_app"
    assert parse_uri(migrador.mongo_uri)["username"] == "helpdesk_migracion"
    assert parse_uri(aplicacion.mongo_uri)["options"]["authSource"] == "helpdesk_test"
    assert parse_url(aplicacion.redis_url)["password"] == "r" * 40


@pytest.mark.parametrize("opcion", ["mongo_app_password_file", "mongo_migracion_password_file", "redis_password_file"])
@pytest.mark.parametrize("contenido", ["CAMBIAR" + "x" * 40, "a" * 40 + "@:/#", "corta", None])
def test_credenciales_invalidas_no_arrancan_y_no_se_muestran(tmp_path, opcion, contenido):
    archivo = tmp_path / "secreto"
    if contenido is not None:
        archivo.write_text(contenido, encoding="utf-8")
    with pytest.raises(RuntimeError, match="archivo de credenciales|debe ser alfanumérico") as exc:
        Settings(**{opcion: archivo})
    if contenido:
        assert contenido not in str(exc.value)
