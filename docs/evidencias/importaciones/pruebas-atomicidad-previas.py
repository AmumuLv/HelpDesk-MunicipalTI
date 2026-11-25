"""Atomicidad de filas de inventario contra MongoDB en réplica."""

import asyncio
from io import BytesIO

from openpyxl import load_workbook
from pymongo.errors import OperationFailure

from app.core.errors import Validacion
from app.services import import_service, inventario_service
from tests.test_importacion_relevo import _excel, _previsualizar
from tests.test_tickets_horarios import _mundo


async def test_fallo_de_asignacion_revierte_solo_su_fila(db, api, monkeypatch):
    mundo = await _mundo(api, "rollback-filas")
    filas = [
        ("COMPUTADORA N°7", "CPU", "FALLA-01", "CPU fallida", None, "Persona Ficticia Fallida", "Marca A"),
        ("COMPUTADORA N°8", "CPU", "VALIDA-02", "CPU válida", None, "Persona Ficticia Válida", "Marca B"),
    ]
    lote, previa = await _previsualizar(api, mundo, filas)
    assert previa["validas"] == 2
    colecciones = ("activos", "oficinas", "conjuntos", "usuarios", "historial_responsables", "auditoria")
    antes = {nombre: await db[nombre].count_documents({}) for nombre in colecciones}
    historial = inventario_service._registrar_historial_responsable

    async def fallar_al_asignar(*args, **kwargs):
        if args[0] == "activo" and args[3] == "Persona Ficticia Fallida":
            raise Validacion("Fallo controlado al registrar el responsable.")
        return await historial(*args, **kwargs)

    monkeypatch.setattr(inventario_service, "_registrar_historial_responsable", fallar_al_asignar)
    respuesta = await api.post(
        f"/api/importacion/{lote}/confirmar", headers=mundo["admin"], json={"crear_usuarios_faltantes": True},
    )
    assert respuesta.status_code == 200, respuesta.status_code
    resultado = respuesta.json()
    despues = {nombre: await db[nombre].count_documents({}) - antes[nombre] for nombre in colecciones}
    huellas = {
        "equipo": await db.activos.count_documents({"codigo_patrimonial": "FALLA-01"}),
        "conjunto": await db.conjuntos.count_documents({"numero": 7}),
        "usuario": await db.usuarios.count_documents({"nombre": "Persona Ficticia Fallida"}),
    }
    print("Incrementos por colección:", despues)
    print("Persistencia de la fila fallida:", huellas)
    print("Resumen HTTP:", {k: resultado[k] for k in ("creados", "errores", "omitidos")})
    assert huellas == {"equipo": 0, "conjunto": 0, "usuario": 0}
    assert despues["activos"] == despues["usuarios"] == 1
    assert despues["conjuntos"] == 0
    assert despues["historial_responsables"] == 1
    assert resultado["creados"] == resultado["errores"] == resultado["omitidos"] == 1


async def test_fallo_al_crear_equipo_revierte_oficina_conjunto_y_perfil(db, api, monkeypatch):
    mundo = await _mundo(api, "rollback-alta")
    filas = [
        ("COMPUTADORA N°9", "CPU", "FALLA-10", None, None, "Perfil temporal ficticio", "Marca A"),
        ("COMPUTADORA N°9", "Monitor", "FALLA-11", None, None, "Perfil temporal ficticio", "Marca B"),
    ]
    libro = load_workbook(BytesIO(_excel(mundo["zona"]["nombre"], filas)))
    for numero in (2, 3):
        libro.active.cell(numero, 1, "Oficina temporal ficticia")
    contenido = BytesIO()
    libro.save(contenido)
    subida = await api.post(
        "/api/importacion/subir", headers=mundo["admin"],
        files={"archivo": ("inventario.xlsx", contenido.getvalue())},
    )
    assert subida.status_code == 200, subida.status_code
    lote = subida.json()["lote_id"]
    previa = await api.post(f"/api/importacion/{lote}/previsualizar", headers=mundo["admin"], json={})
    assert previa.status_code == 200 and previa.json()["validas"] == 2
    assert all(fila["es_conjunto"] for fila in previa.json()["filas"])

    async def fallar(*args, **kwargs):
        raise Validacion("Fallo controlado antes de insertar el equipo.")

    monkeypatch.setattr(inventario_service, "crear_activo", fallar)
    respuesta = await api.post(
        f"/api/importacion/{lote}/confirmar", headers=mundo["admin"], json={"crear_usuarios_faltantes": True},
    )
    assert respuesta.status_code == 200, respuesta.status_code
    resultado = respuesta.json()
    assert resultado["creados"] == 0 and resultado["errores"] == resultado["omitidos"] == 2
    huellas = {
        "equipo": await db.activos.count_documents({"codigo_patrimonial": {"$in": ["FALLA-10", "FALLA-11"]}}),
        "oficina": await db.oficinas.count_documents({"nombre": "Oficina temporal ficticia"}),
        "conjunto": await db.conjuntos.count_documents({"numero": 9}),
        "usuario": await db.usuarios.count_documents({"nombre": "Perfil temporal ficticio"}),
        "auditoria": await db.auditoria.count_documents({"accion": {"$in": ["oficina.crear", "conjunto.crear", "usuario.crear"]},
                                                        "resumen": {"$regex": "temporal fictici|N°9"}}),
    }
    print("Persistencia tras fallar el alta:", huellas)
    assert huellas == dict.fromkeys(huellas, 0)


async def test_reintenta_error_transitorio_sin_duplicar_equipo(db, api, monkeypatch):
    mundo = await _mundo(api, "reintento-fila")
    lote, _ = await _previsualizar(api, mundo, [
        ("LAPTOP N°1", "Laptop", "REINTENTA-1", "Laptop ficticia", None, None, "Marca A"),
    ])
    alta = inventario_service.crear_activo
    intentos = 0

    async def alta_con_fallo_inicial(*args, **kwargs):
        nonlocal intentos
        intentos += 1
        resultado = await alta(*args, **kwargs)
        if intentos == 1:
            raise OperationFailure("Fallo transitorio controlado", code=112,
                                   details={"errorLabels": ["TransientTransactionError"]})
        return resultado

    monkeypatch.setattr(inventario_service, "crear_activo", alta_con_fallo_inicial)
    respuesta = await api.post(f"/api/importacion/{lote}/confirmar", headers=mundo["admin"], json={})
    assert respuesta.status_code == 200, respuesta.status_code
    assert intentos == 2
    assert respuesta.json()["creados"] == 1 and respuesta.json()["errores"] == 0
    equipos = await db.activos.find({"codigo_patrimonial": "REINTENTA-1"}).to_list(None)
    assert len(equipos) == 1 and equipos[0]["importacion_lote"] == lote
    assert await db.auditoria.count_documents({"accion": "activo.crear",
                                               "entidad_id": str(equipos[0]["_id"])}) == 1


async def test_confirmacion_concurrente_reserva_estado_y_aplica_solo_una_vez(db, api, monkeypatch):
    mundo = await _mundo(api, "confirmacion-simultanea")
    lote, _ = await _previsualizar(api, mundo, [
        ("LAPTOP N°1", "Laptop", "CONFIRMA-1", "Laptop ficticia", None, None, "Marca A"),
    ])
    importar = import_service._importar_fila
    en_fila = asyncio.Event()
    continuar = asyncio.Event()

    async def esperar_fila(*args, **kwargs):
        en_fila.set()
        await continuar.wait()
        return await importar(*args, **kwargs)

    monkeypatch.setattr(import_service, "_importar_fila", esperar_fila)
    url = f"/api/importacion/{lote}/confirmar"
    primera = asyncio.create_task(api.post(url, headers=mundo["admin"], json={}))
    try:
        await asyncio.wait_for(en_fila.wait(), timeout=10)
        reservado = await db.importaciones.find_one({"lote_id": lote})
        segunda = await api.post(url, headers=mundo["admin"], json={})
        assert segunda.status_code == 409, segunda.status_code
        assert reservado["estado"] == "confirmando"
    finally:
        continuar.set()
        respuesta = await primera
    assert respuesta.status_code == 200, respuesta.status_code
    assert await db.activos.count_documents({"importacion_lote": lote}) == 1
    aplicado = await db.importaciones.find_one({"lote_id": lote})
    assert aplicado["estado"] == "confirmado" and aplicado["resumen"]["creados"] == 1
