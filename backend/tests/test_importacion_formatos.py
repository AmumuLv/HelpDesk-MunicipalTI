"""Límites de inventario y contenido literal en las exportaciones."""

import csv
import io

from openpyxl import Workbook, load_workbook
import pytest

from app.core.config import settings
from app.core.errors import Validacion
from app.services import excel_service
from tests.test_tickets_horarios import _mundo


async def test_subida_rechaza_archivo_demasiado_grande_sin_crear_lote(db, api, monkeypatch):
    mundo = await _mundo(api, "limite-archivo")
    monkeypatch.setattr(settings, "max_upload_mb", 1)
    contenido = b"AREA,Dispositivo,Marca\nOficina,Laptop,Marca\n" + b"\n" * settings.max_upload_bytes
    respuesta = await api.post(
        "/api/importacion/subir",
        headers=mundo["admin"],
        files={"archivo": ("inventario.csv", contenido)},
    )
    assert respuesta.status_code == 413, respuesta.status_code
    assert await db.importaciones.count_documents({}) == 0


@pytest.mark.parametrize("formato", ["csv", "xlsx"])
def test_inventario_rechaza_el_exceso_de_filas(formato, monkeypatch):
    monkeypatch.setattr(excel_service, "MAX_FILAS", 3)
    if formato == "csv":
        contenido = b"AREA,Dispositivo,Marca\nZona,Laptop,Una\nZona,Laptop,Dos\nZona,Laptop,Tres\n"
    else:
        libro = Workbook()
        for hoja in (libro.active, libro.create_sheet("Segunda zona")):
            hoja.append(["AREA", "Dispositivo", "Marca"])
            hoja.append(["Zona", "Laptop", "Marca ficticia"])
        salida = io.BytesIO()
        libro.save(salida)
        contenido = salida.getvalue()
    with pytest.raises(Validacion, match="filas"):
        excel_service.leer_archivo(contenido, f"inventario.{formato}")


def test_los_libros_de_inventario_conservan_texto_literal():
    valores = ["=2+2", "+Nombre", "-Modelo", "@Marca"]
    columnas = excel_service.COLUMNAS_OFICIALES[:len(valores)]
    fila = dict(zip(columnas, valores, strict=True))
    for contenido in (excel_service.exportar_inventario([fila]), excel_service.exportar_inventario_por_zonas({"Zona": [fila]})):
        libro = load_workbook(io.BytesIO(contenido), data_only=False)
        celdas = libro.active[2][:len(valores)]
        assert [(c.value, c.data_type) for c in celdas] == [(v, "s") for v in valores]


def test_tablas_csv_y_excel_neutralizan_texto_incluso_con_espacios():
    valores = [" =2+2", "+Nombre", "-Modelo", "@Marca", -10]
    columnas = ["=Cabecera", "b", "c", "d", "e"]
    filas = [dict(zip(columnas, valores, strict=True))]
    esperados = ["'" + valor for valor in valores[:-1]]
    csv_texto = excel_service.a_csv(filas, columnas).decode("utf-8-sig")
    assert list(csv.reader(io.StringIO(csv_texto), delimiter=";")) == [
        ["'=Cabecera", *columnas[1:]], [*esperados, "-10"],
    ]
    contenido = excel_service.escribir_tablas({"Datos": filas}, {"Datos": columnas})
    hoja = load_workbook(io.BytesIO(contenido), data_only=False).active
    assert hoja["A1"].data_type == "s"
    assert [c.value for c in hoja[2]] == [*esperados, -10]


async def test_csv_valido_conserva_previsualizacion_confirmacion_y_patrimonio(db, api):
    mundo = await _mundo(api, "csv-valido")
    contenido = b"AREA,Dispositivo,Codigo patrimonial,Marca\nCOMUNA,Laptop,CSV-FICTICIO-1,Marca\n"
    subida = await api.post(
        "/api/importacion/subir", headers=mundo["admin"],
        files={"archivo": ("inventario.csv", contenido)},
    )
    assert subida.status_code == 200, subida.status_code
    lote = subida.json()["lote_id"]
    previa = await api.post(f"/api/importacion/{lote}/previsualizar", headers=mundo["admin"], json={})
    assert previa.status_code == 200 and previa.json()["validas"] == 1
    aplicado = await api.post(f"/api/importacion/{lote}/confirmar", headers=mundo["admin"], json={})
    assert aplicado.status_code == 200 and aplicado.json()["creados"] == 1
    equipo = await db.activos.find_one({"importacion_lote": lote})
    assert equipo["codigo_patrimonial"] == "CSV-FICTICIO-1"
    assert await db.activos.count_documents({"importacion_lote": lote}) == 1
