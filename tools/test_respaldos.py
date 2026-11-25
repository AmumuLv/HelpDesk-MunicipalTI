"""Pruebas de integridad, aislamiento y fallos del conjunto de respaldo."""
from errno import ENOSPC
from pathlib import Path
from tempfile import TemporaryDirectory
from unittest import TestCase
from unittest.mock import patch
from types import SimpleNamespace
import contextlib
import gzip
import io
import json
import os
import time
import zipfile

import respaldos


class TestRespaldos(TestCase):

    def test_destino_real_se_rechaza_sin_invocar_docker(self):
        with patch.object(respaldos, "docker") as docker:
            with self.assertRaisesRegex(respaldos.ErrorRespaldo, "proyecto ficticio"):
                respaldos.entorno("mesa-ayuda")
            docker.assert_not_called()

    def test_un_adjunto_referenciado_no_puede_faltar(self):
        inventario = {"adjuntos": [{"ruta": "/data/uploads/uno/documento.pdf"}], "fotos": []}
        with self.assertRaisesRegex(respaldos.ErrorRespaldo, "Falta un archivo"):
            respaldos.referencias(inventario, {})

    def test_el_sha256_detecta_datos_modificados_aun_con_el_mismo_tamano(self):
        with TemporaryDirectory() as d:
            base = Path(d)
            zip_path = base / "respaldo.zip"
            nombre = "mongo.archive.gz"
            manifiesto = {"formato": 1, "base": respaldos.DB, "archivos": {
                nombre: {"bytes": 3, "sha256": "0" * 64}
            }}
            with zipfile.ZipFile(zip_path, "w") as zip_out:
                zip_out.writestr(nombre, b"abc")
                zip_out.writestr("manifiesto.json", json.dumps(manifiesto))
            destino = base / "datos"
            destino.mkdir()
            with self.assertRaisesRegex(respaldos.ErrorRespaldo, "SHA-256"):
                respaldos.abrir_paquete(zip_path, destino)

    def test_disco_lleno_deja_aviso_y_no_publica_archivo(self):
        with TemporaryDirectory() as d:
            base = Path(d)
            origen = base / "origen"
            origen.write_bytes(b"respaldo")
            destino = base / "previsto.helpdesk.gpg"

            def intento(_args):
                respaldos.publicar(origen, destino)

            error = io.StringIO()
            with (contextlib.redirect_stderr(error),
                  patch.object(respaldos, "respaldar", side_effect=intento),
                  patch.object(respaldos.shutil, "copyfileobj", side_effect=OSError(ENOSPC, "sin espacio"))):
                estado = respaldos.main(["respaldar", "--proyecto", "helpdesk-respaldo-test",
                                          "--destino", d, "--clave-publica", "publica.asc"])
            self.assertEqual(estado, 1)
            self.assertIn("espacio", error.getvalue())
            self.assertEqual(set(base.iterdir()), {origen})

    def test_publicar_no_borra_un_parcial_preexistente(self):
        with TemporaryDirectory() as d:
            base = Path(d)
            origen = base / "origen"
            origen.write_bytes(b"respaldo")
            destino = base / "final.helpdesk.gpg"
            ajeno = destino.with_name(destino.name + ".parcial")
            ajeno.write_bytes(b"parcial de otra operacion")
            respaldos.publicar(origen, destino)
            self.assertEqual(ajeno.read_bytes(), b"parcial de otra operacion")
            self.assertEqual(destino.read_bytes(), b"respaldo")
    def test_se_excluyen_operaciones_simultaneas_del_mismo_proyecto(self):
        with TemporaryDirectory() as d, patch.object(respaldos.tempfile, "gettempdir", return_value=d):
            with respaldos.operacion_exclusiva("helpdesk-respaldo-lab"):
                with self.assertRaisesRegex(respaldos.ErrorRespaldo, "Ya hay una operación"):
                    with respaldos.operacion_exclusiva("helpdesk-respaldo-lab"):
                        self.fail("El segundo proceso tomó el bloqueo")
            self.assertEqual(list(Path(d).iterdir()), [])

    def test_retencion_borra_solo_archivos_del_formato_de_respaldo(self):
        with TemporaryDirectory() as d:
            base = Path(d)
            antiguo = base / "helpdesk-20000101T000000Z-1234567890ab.helpdesk.gpg"
            actual = base / "helpdesk-20000102T000000Z-2345678901ab.helpdesk.gpg"
            ajeno = base / "otro.helpdesk.gpg"
            for archivo in (antiguo, actual, ajeno):
                archivo.touch()
                fecha = time.time() - 86400 * 10
                os.utime(archivo, (fecha, fecha))
            respaldos.purgar(base, 1, actual)
            self.assertEqual(set(base.iterdir()), {actual, ajeno})

    def test_un_volcado_gzip_sin_contenido_tambien_se_rechaza(self):
        with TemporaryDirectory() as d:
            base = Path(d)
            args = SimpleNamespace(proyecto="helpdesk-respaldo-gzip", destino=base,
                                   copia_externa=None, retencion_dias=None,
                                   gpg="gpg", clave_publica=base / "publica.asc")
            datos = {"colecciones": {"usuarios": 1}, "version_mongo": "8.0",
                     "adjuntos": [], "fotos": []}

            def volcar(*_args, stdout, **_kwargs):
                stdout.write(gzip.compress(b"", mtime=0))

            with (patch.object(respaldos, "entorno", return_value=("mongo", "api")),
                  patch.object(respaldos, "api_pausada", return_value=contextlib.nullcontext()),
                  patch.object(respaldos, "inventario", return_value=datos),
                  patch.object(respaldos, "docker", side_effect=volcar),
                  patch.object(respaldos, "copiar_uploads", side_effect=lambda _, p: p.mkdir()),
                  patch.object(respaldos, "cifrar", side_effect=AssertionError("Intentó cifrar un volcado vacío"))):
                with self.assertRaisesRegex(respaldos.ErrorRespaldo, "volcado de MongoDB quedó vacío"):
                    respaldos.respaldar(args)
            self.assertEqual(list(base.iterdir()), [])
