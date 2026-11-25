"""Atomicidad de filas de inventario contra MongoDB en réplica."""

import asyncio
from io import BytesIO

from bson import ObjectId
from openpyxl import load_workbook
from pymongo.errors import OperationFailure

from app.core.errors import Validacion
from app.core.time import utcnow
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
    async with await db.activos.watch(
        [{"$match": {"operationType": "insert"}}], max_await_time_ms=200,
    ) as cambios:
        respuesta = await api.post(
            f"/api/importacion/{lote}/confirmar", headers=mundo["admin"], json={"crear_usuarios_faltantes": True},
        )
        primero = await asyncio.wait_for(cambios.next(), timeout=5)
        siguiente = await cambios.try_next()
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
    assert primero["fullDocument"]["codigo_patrimonial"] == "VALIDA-02"
    assert siguiente is None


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



async def test_zona_solo_aparece_con_primera_fila_confirmada(db, api, monkeypatch):
    mundo = await _mundo(api, "zona-al-confirmar")
    zona = "Zona ficticia sin registrar"
    filas = [
        ("LAPTOP N°1", "Laptop", "NUEVA-FALLA", "Laptop fallida", None, None, "Marca A"),
        ("LAPTOP N°2", "Laptop", "NUEVA-VALIDA", "Laptop válida", None, None, "Marca B"),
    ]
    subida = await api.post(
        "/api/importacion/subir", headers=mundo["admin"],
        files={"archivo": ("zona.xlsx", _excel(zona, filas))},
    )
    assert subida.status_code == 200, subida.status_code
    lote = subida.json()["lote_id"]
    url = f"/api/importacion/{lote}"
    previa = await api.post(f"{url}/previsualizar", headers=mundo["admin"], json={})
    assert previa.status_code == 200 and previa.json()["validas"] == 2
    filtro_zona = {"nombre_normalizado": zona.upper()}
    assert await db.zonas.count_documents(filtro_zona) == 0
    alta = inventario_service.crear_activo
    llamadas = 0

    async def verificar_zona_sin_confirmar(datos, *args, **kwargs):
        nonlocal llamadas
        llamadas += 1
        assert await db.zonas.count_documents(filtro_zona) == 0
        if datos["codigo_patrimonial"] == "NUEVA-FALLA":
            raise Validacion("Primera fila revertida.")
        return await alta(datos, *args, **kwargs)

    monkeypatch.setattr(inventario_service, "crear_activo", verificar_zona_sin_confirmar)
    respuesta = await api.post(f"{url}/confirmar", headers=mundo["admin"], json={})
    assert respuesta.status_code == 200 and llamadas == 2
    resultado = respuesta.json()
    assert resultado["creados"] == resultado["omitidos"] == resultado["errores"] == 1
    assert resultado["zonas_creadas"] == [zona.upper()]
    assert resultado["oficinas_creadas"] == ["COMUNA"]
    zone = await db.zonas.find_one(filtro_zona)
    assert zone is not None
    assert await db.oficinas.count_documents({"zona_id": zone["_id"]}) == 1
    assert await db.activos.count_documents({"zona_id": zone["_id"], "codigo_patrimonial": "NUEVA-VALIDA"}) == 1
    assert await db.activos.count_documents({"codigo_patrimonial": "NUEVA-FALLA"}) == 0
    historial = await db.importaciones.find_one({"lote_id": lote})
    assert historial["estado"] == "confirmado_con_errores"
    assert historial["reversible"] is True


async def test_fila_invalida_se_informa_y_conserva_el_equipo_valido(db, api):
    mundo = await _mundo(api, "filas-invalidas")
    lote, previa = await _previsualizar(api, mundo, [
        ("LAPTOP N°1", "Laptop", "VALIDO-001", "Laptop válida", None, None, "Marca A"),
        ("LAPTOP N°2", "Laptop", "REPETIDO", "Laptop repetida 1", None, None, "Marca A"),
        ("LAPTOP N°3", "Laptop", "REPETIDO", "Laptop repetida 2", None, None, "Marca A"),
    ])
    assert previa["con_error"] == 2 and previa["validas"] == 1
    respuesta = await api.post(f"/api/importacion/{lote}/confirmar", headers=mundo["admin"], json={})
    assert respuesta.status_code == 200, respuesta.status_code
    r = respuesta.json()
    assert r["creados"] == 1 and r["actualizados"] == 0 and r["errores"] == r["omitidos"] == 2
    assert len(r["detalle"]) == 2
    assert await db.activos.count_documents({"importacion_lote": lote}) == 1
    assert await db.activos.count_documents({"codigo_patrimonial": "REPETIDO"}) == 0
    guardado = await db.importaciones.find_one({"lote_id": lote})
    assert guardado["estado"] == "confirmado_con_errores"
    assert sorted(guardado["omitidos"]) == ["3", "4"]


async def test_reanuda_lote_tras_interrupcion_sin_reaplicar_filas(db, api, monkeypatch):
    mundo = await _mundo(api, "reanudar")
    lote, _ = await _previsualizar(api, mundo, [
        ("COMPUTADORA N°5", "CPU", "RECUPERAR-1", "CPU", None, None, "Marca A"),
        ("COMPUTADORA N°5", "Monitor", "RECUPERAR-2", "Monitor", None, None, "Marca B"),
    ])
    sincronizar = import_service._sincronizar_responsables_conjuntos

    async def interrumpir(*args, **kwargs):
        raise Validacion("Interrupción controlada antes de cerrar el lote.")

    url = f"/api/importacion/{lote}/confirmar"
    monkeypatch.setattr(import_service, "_sincronizar_responsables_conjuntos", interrumpir)
    primera = await api.post(url, headers=mundo["admin"], json={})
    assert primera.status_code == 422
    progreso = await db.importaciones.find_one({"lote_id": lote})
    assert progreso["estado"] == "confirmando" and len(progreso["confirmacion_filas"]) == 2
    identificadores = {equipo["_id"] for equipo in await db.activos.find({"importacion_lote": lote}).to_list(None)}
    assert len(identificadores) == 2

    monkeypatch.setattr(import_service, "_sincronizar_responsables_conjuntos", sincronizar)
    segunda = await api.post(url, headers=mundo["admin"], json={})
    assert segunda.status_code == 200 and segunda.json()["creados"] == 2
    assert {equipo["_id"] for equipo in await db.activos.find({"importacion_lote": lote}).to_list(None)} == identificadores
    assert await db.auditoria.count_documents({"accion": "importacion.confirmar", "entidad_id": lote}) == 1


async def test_deshacer_conserva_historial_y_respeta_bloqueos(db, api):
    mundo = await _mundo(api, "deshacer-aislado")
    persona = await db.usuarios.find_one({"_id": ObjectId(mundo["usuario_id"])})
    lote, _ = await _previsualizar(api, mundo, [
        ("LAPTOP N°1", "Laptop", "DESHACER-01", "Laptop primera", None, persona["nombre"], "Marca A"),
        ("LAPTOP N°2", "Laptop", "DESHACER-02", "Laptop segunda", None, persona["nombre"], "Marca A"),
    ])
    url = f"/api/importacion/{lote}"
    aplicado = await api.post(f"{url}/confirmar", headers=mundo["admin"], json={})
    assert aplicado.status_code == 200 and aplicado.json()["creados"] == 2
    equipo = await db.activos.find_one({"codigo_patrimonial": "DESHACER-01"})
    historia = {"activo_id": equipo["_id"]}
    assert await db.historial_responsables.count_documents(historia) == 1

    ticket = await api.post("/api/tickets/manual", headers=mundo["admin"], json={
        "persona": {"afectado_id": mundo["usuario_id"]}, "asunto": "Ticket ficticio vinculado",
        "prioridad": "media", "activo_id": str(equipo["_id"]),
    })
    assert ticket.status_code == 201, ticket.status_code
    assert (await api.post(f"{url}/deshacer", headers=mundo["admin"])).status_code == 403
    assert await db.activos.count_documents({"importacion_lote": lote}) == 2
    await db.tickets.delete_one({"_id": ObjectId(ticket.json()["ticket"]["id"])})

    await db.activos.update_one({"_id": equipo["_id"]}, {"$set": {"actualizado_en": utcnow(), "marca": "Editado"}})
    assert (await api.post(f"{url}/deshacer", headers=mundo["admin"])).status_code == 403
    assert await db.activos.count_documents({"importacion_lote": lote}) == 2

    # Solo el laboratorio revierte su propia edición ficticia para verificar la ruta exitosa.
    await db.activos.update_one({"_id": equipo["_id"]}, {"$set": {"actualizado_en": equipo["actualizado_en"], "marca": equipo["marca"]}})
    await db.activos.update_one({"_id": equipo["_id"]}, {"$inc": {"version": 1}})
    assert (await api.post(f"{url}/deshacer", headers=mundo["admin"])).status_code == 403
    assert await db.activos.count_documents({"importacion_lote": lote}) == 2
    await db.activos.update_one({"_id": equipo["_id"]}, {"$set": {"version": equipo["version"]}})

    revertido = await api.post(f"{url}/deshacer", headers=mundo["admin"])
    assert revertido.status_code == 200 and revertido.json()["eliminados"] == 2
    assert await db.activos.count_documents({"importacion_lote": lote}) == 0
    assert await db.historial_responsables.count_documents(historia) == 1
    assert await db.auditoria.count_documents({"accion": "importacion.deshacer", "entidad_id": lote}) == 1
