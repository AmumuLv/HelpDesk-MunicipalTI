"""Rutas de configuracion, permisos delegables, catalogos, equipo TI, feriados, KB, campanas,
analitica, asistente, auditoria, reportes y exportaciones."""

from __future__ import annotations

from datetime import date, timedelta
from typing import Annotated, Any, Literal

from fastapi import APIRouter, Depends, File, Form, Query, Request, UploadFile
from fastapi.responses import Response

from app.api.deps import DependeUsuario, DependeUsuarioCsrf, id_opcional, requiere
from app.core.db import get_db
from app.core.errors import Prohibido, Validacion
from app.core.ids import id_requerido, normalizar_texto
from app.core.time import local_date, utcnow
from app.domain.constants import ROL_TECNICO
from app.domain.permissions import (
    CLAVES_PERMISOS,
    GRUPOS_PERMISOS,
    PERMISOS_DELEGABLES,
    matriz_inicial,
)
from app.schemas.admin import (
    AplicarPermisosTecnico,
    ArticuloActualizar,
    PinVisibilidadKb,
    ArticuloCrear,
    ArticuloDetalle,
    ArticuloResumen,
    AusenciaCrear,
    CampanaActualizar,
    CampanaCrear,
    ConfigRespuesta,
    ConversacionIA,
    EditarPreguntaIA,
    ExploracionIA,
    RenombrarConversacionIA,
    RegenerarRespuestaIA,
    ExportarSolicitud,
    Feriado,
    HorarioSemanal,
    ImportarCampana,
    MatrizPermisos,
    PreguntaIA,
    RevisionSenalIA,
    PreguntasSugeridas,
    RespuestaRapida,
    TecnicoPerfilActualizar,
    ValorarArticulo,
)
from app.services import (
    analitica_chat,
    analisis_exploracion,
    analitica_service,
    campana_service,
    catalogo_service,
    config_service,
    export_service,
    horario_service,
    ia_provider,
    kb_service,
    ml_service,
    usuario_service,
)

config_router = APIRouter(tags=["configuracion"])
permisos_router = APIRouter(tags=["permisos"])
equipo_router = APIRouter(tags=["equipo-ti"])
kb_router = APIRouter(tags=["conocimiento"])
campanas_router = APIRouter(tags=["campanas-inventario"])
analitica_router = APIRouter(tags=["analitica"])
ia_router = APIRouter(tags=["ia"])
auditoria_router = APIRouter(tags=["auditoria"])
export_router = APIRouter(tags=["exportaciones"])

DependeReportes = Annotated[None, Depends(requiere("reportes.ver"))]
DependeExportar = Annotated[None, Depends(requiere("exportar"))]
DependeAnalitica = Annotated[None, Depends(requiere("analitica.ver"))]
DependeKB = Annotated[None, Depends(requiere("kb.editar"))]
DependeCampanas = Annotated[None, Depends(requiere("equipos.campanas"))]


# ══ Configuracion ═══════════════════════════════════════════
@config_router.get("/configuracion")
async def leer_configuracion(sesion: DependeUsuario):
    from app.services import correo_service

    sesion.exigir_admin()
    doc = dict(await config_service.obtener())
    doc["notificaciones"] = correo_service.sanear_notificaciones(doc.get("notificaciones"))
    return doc


@config_router.patch("/configuracion")
async def actualizar_configuracion(
    sesion: DependeUsuarioCsrf, datos: ConfigRespuesta
):
    from app.services import correo_service

    sesion.exigir_admin()
    cambios: dict[str, Any] = {}
    if datos.negocio:
        campos: dict[str, Any] = {}
        if datos.negocio.get("institucion_nombre"):
            campos["nombre"] = datos.negocio["institucion_nombre"]
        if datos.negocio.get("institucion_nombre_corto"):
            campos["nombre_corto"] = datos.negocio["institucion_nombre_corto"]
        if datos.negocio.get("institucion_correo"):
            campos["correo"] = datos.negocio["institucion_correo"]
        if campos:
            cambios["institucion"] = campos
        negocio = {}
        if datos.negocio.get("zona_horaria"):
            negocio["zona_horaria"] = datos.negocio["zona_horaria"]
        if datos.negocio.get("horario_inicio_global"):
            negocio["horario_inicio_global"] = datos.negocio["horario_inicio_global"]
        if datos.negocio.get("horario_fin_global"):
            negocio["horario_fin_global"] = datos.negocio["horario_fin_global"]
        if negocio:
            cambios["negocio"] = negocio
    if datos.sla:
        cambios["sla"] = datos.sla.model_dump(mode="json", exclude_unset=True)
    if datos.ia:
        cambios["ia"] = datos.ia.model_dump(mode="json", exclude_none=True, exclude_unset=True)
    if datos.notificaciones:
        cambios["notificaciones"] = correo_service.preparar_notificaciones_para_guardar(
            datos.notificaciones.model_dump(mode="json", exclude_none=True, exclude_unset=True)
        )
    if not cambios:
        raise Validacion("No hay cambios para guardar.")
    actualizado = dict(await config_service.actualizar(cambios, usuario=sesion.como_dict(), aviso=datos.aviso_global))
    actualizado["notificaciones"] = correo_service.sanear_notificaciones(actualizado.get("notificaciones"))
    return actualizado


@config_router.post("/configuracion/probar-correo")
async def probar_correo_configuracion(sesion: DependeUsuarioCsrf):
    from app.services import correo_service

    sesion.exigir_admin()
    return await correo_service.probar_envio()


@config_router.get("/configuracion/catalogos")
async def leer_catalogos(sesion: DependeUsuario):
    sesion.exigir_admin()
    return {"catalogos": await catalogo_service.todos(), "esquemas": await catalogo_service.todos_los_esquemas()}


@config_router.put("/configuracion/catalogo")
async def guardar_catalogo(sesion: DependeUsuarioCsrf, cuerpo: dict[str, Any]):
    sesion.exigir_admin()
    clave = cuerpo.get("clave")
    valores = cuerpo.get("valores") or []
    return {"items": await catalogo_service.actualizar_catalogo(clave, valores, usuario=sesion.como_dict())}


@config_router.put("/configuracion/esquema/{tipo}")
async def guardar_esquema(tipo: str, sesion: DependeUsuarioCsrf, cuerpo: dict[str, Any]):
    sesion.exigir_admin()
    return await catalogo_service.actualizar_esquema(tipo, cuerpo, usuario=sesion.como_dict())


@config_router.get("/configuracion/feriados")
async def listar_feriados(sesion: DependeUsuario):
    sesion.exigir_admin()
    return {"items": await horario_service.feriados()}


@config_router.post("/configuracion/feriados")
async def guardar_feriado(datos: Feriado, sesion: DependeUsuarioCsrf):
    sesion.exigir_admin()
    return await horario_service.guardar_feriado(datos.model_dump(), usuario=sesion.como_dict())


@config_router.delete("/configuracion/feriados/{feriado_id}")
async def eliminar_feriado(feriado_id: str, sesion: DependeUsuarioCsrf):
    sesion.exigir_admin()
    await horario_service.eliminar_feriado(id_requerido(feriado_id, "feriado"), usuario=sesion.como_dict())
    return {"mensaje": "Feriado eliminado."}


@config_router.get("/configuracion/estado-ia")
async def estado_ia(sesion: DependeUsuario):
    sesion.exigir_admin()
    return await ia_provider.estado()


# ══ Permisos delegables ═════════════════════════════════════
@permisos_router.get("/permisos/matriz", response_model=list[MatrizPermisos])
async def matriz(sesion: DependeUsuario):
    sesion.exigir_admin()
    salida = []
    for grupo in GRUPOS_PERMISOS:
        permisos = [
            {
                "clave": clave_permiso,
                "etiqueta": datos["etiqueta"],
                "descripcion": datos["descripcion"],
            }
            for clave_permiso, datos in PERMISOS_DELEGABLES.items()
            if datos["grupo"] == grupo
        ]
        salida.append({"grupo": grupo, "etiqueta": grupo, "descripcion": f"Permisos de {grupo.lower()}", "permisos": permisos})
    return salida


@permisos_router.get("/permisos/tecnicos")
async def permisos_tecnicos(sesion: DependeUsuario):
    sesion.exigir_admin()
    db = get_db()
    usuarios = await (db["usuarios"].find({"rol": {"$in": [ROL_TECNICO, "administrador"]}, "activo": True}).sort("nombre", 1).to_list(None))
    salida = []
    for usuario in usuarios:
        permisos = {clave_permiso: bool((usuario.get("permisos") or {}).get(clave_permiso, False)) for clave_permiso in CLAVES_PERMISOS}
        if usuario.get("rol") == "administrador":
            permisos = {clave_permiso: True for clave_permiso in CLAVES_PERMISOS}
        salida.append(
            {
                "usuario_id": str(usuario["_id"]),
                "nombre": usuario.get("nombre"),
                "rol": usuario.get("rol"),
                "activo": bool(usuario.get("activo", True)),
                "permisos": permisos,
            }
        )
    return {"items": salida, "matriz_inicial": matriz_inicial()}


@permisos_router.put("/permisos/tecnicos/{usuario_id}")
async def aplicar_permisos(usuario_id: str, datos: AplicarPermisosTecnico, sesion: DependeUsuarioCsrf):
    sesion.exigir_admin()
    permisos = await usuario_service.aplicar_permisos(
        id_requerido(usuario_id, "usuario"), datos.cambios, usuario=sesion.como_actor_cuentas()
    )
    return {"permisos": permisos}


# ══ Equipo TI y horarios ═════════════════════════════════════
@equipo_router.get("/equipo-ti/panel")
async def panel_equipo(sesion: DependeUsuario):
    sesion.exigir_tecnico()
    return {"items": await horario_service.panel_equipo(), "actualizado_en": utcnow()}


@equipo_router.get("/equipo-ti/tecnicos")
async def tecnicos(sesion: DependeUsuario):
    sesion.exigir_tecnico()
    db = get_db()
    usuarios = await horario_service.tecnicos_activos()
    return {"items": [usuario_service.publico(u, con_preferencias=True) for u in usuarios]}


@equipo_router.get("/equipo-ti/calendario")
async def calendario(sesion: DependeUsuario, desde: date | None = None, hasta: date | None = None):
    sesion.exigir_tecnico()
    inicio = desde or local_date()
    fin = hasta or (inicio + timedelta(days=27))
    filas = await horario_service.calendario_equipo(inicio, fin)
    return {
        "desde": inicio.isoformat(),
        "hasta": fin.isoformat(),
        "items": [{**f, "fecha": f["fecha"].isoformat()} for f in filas],
        "dias_semana": horario_service.DIAS_SEMANA,
    }


# Las rutas fijas van ANTES de "/equipo-ti/{tecnico_id}": en FastAPI gana la
# primera que coincide y el parametro se tragaria nombres como "calendario".
@equipo_router.get("/equipo-ti/{tecnico_id}")
async def obtener_tecnico(tecnico_id: str, sesion: DependeUsuario):
    sesion.exigir_tecnico()
    objetivo = id_requerido(tecnico_id, "tecnico")
    detalle = await horario_service.obtener_tecnico(objetivo)
    calificaciones = await horario_service.valoraciones_tecnicos([objetivo])
    detalle.update(calificaciones.get(objetivo, {"satisfaccion_atencion": None, "valoraciones_atencion": 0}))
    detalle["id"] = str(detalle["id"])
    detalle["disponibilidad"]["tecnico_id"] = str(detalle["disponibilidad"]["tecnico_id"])
    for ausencia in detalle.get("ausencias", []):
        ausencia["id"] = str(ausencia["id"])
        ausencia["tecnico_id"] = str(ausencia["tecnico_id"])
    return detalle


@equipo_router.put("/equipo-ti/{tecnico_id}/horario")
async def guardar_horario(tecnico_id: str, horario: HorarioSemanal, sesion: DependeUsuarioCsrf):
    objetivo = id_requerido(tecnico_id, "tecnico")
    sesion.exigir_tecnico()
    if objetivo != sesion.id:
        sesion.exigir("horarios.editar_todos")
    return await horario_service.actualizar_horario(
        objetivo, horario.model_dump(), usuario=sesion.como_dict(), puede_editar_todos=sesion.tiene("horarios.editar_todos")
    )


@equipo_router.patch("/equipo-ti/{tecnico_id}/perfil")
async def guardar_perfil(tecnico_id: str, datos: TecnicoPerfilActualizar, sesion: DependeUsuarioCsrf):
    sesion.exigir_tecnico()
    objetivo = id_requerido(tecnico_id, "tecnico")
    if objetivo == sesion.id:
        sesion.exigir("horarios.editar_propio")
    if objetivo != sesion.id and not sesion.es_admin:
        sesion.exigir("horarios.editar_todos")
    return await horario_service.actualizar_perfil(objetivo, datos.model_dump(exclude_unset=True), usuario=sesion.como_dict())


@equipo_router.get("/equipo-ti/mi-horario/permiso")
async def puedo_editar_mi_horario(sesion: DependeUsuario):
    return {
        "puedo": sesion.tiene("horarios.editar_propio"),
        "explicacion": "Tu horario solo lo editas si el administrador te habilito ese permiso.",
    }


@equipo_router.get("/ausencias")
async def listar_ausencias(sesion: DependeUsuario, tecnico_id: str | None = None):
    sesion.exigir_tecnico()
    objetivo = id_opcional(tecnico_id, "tecnico")
    if objetivo is None and sesion.tiene("horarios.ver_todos"):
        return {"items": await horario_service.ausencias_de()}
    objetivo = objetivo or sesion.id
    if objetivo != sesion.id:
        sesion.exigir("horarios.ver_todos")
    return {"items": await horario_service.ausencias_de(objetivo)}


@equipo_router.post("/ausencias", status_code=201)
async def crear_ausencia(datos: AusenciaCrear, sesion: DependeUsuarioCsrf):
    objetivo = id_requerido(str(datos.tecnico_id), "tecnico")
    sesion.exigir("horarios.editar_propio" if objetivo == sesion.id else "horarios.editar_todos")
    return await horario_service.crear_ausencia({**datos.model_dump(), "tecnico_id": objetivo}, usuario=sesion.como_dict())


@equipo_router.delete("/ausencias/{ausencia_id}")
async def eliminar_ausencia(ausencia_id: str, sesion: DependeUsuarioCsrf):
    sesion.exigir_tecnico()
    objetivo = id_requerido(ausencia_id, "ausencia")
    tecnico_id = await horario_service.tecnico_de_ausencia(objetivo)
    if tecnico_id == sesion.id:
        sesion.exigir("horarios.editar_propio")
    elif tecnico_id is not None:
        sesion.exigir("horarios.editar_todos")
    await horario_service.eliminar_ausencia(objetivo, usuario=sesion.como_dict())
    return {"mensaje": "Ausencia eliminada."}


# ══ Base de conocimiento ═════════════════════════════════════
@kb_router.get("/kb/articulos")
async def listar_articulos(
    sesion: DependeUsuario,
    categoria: str | None = None,
    texto: str | None = None,
    pagina: int = Query(1, ge=1),
    por_pagina: int = Query(20, ge=1, le=100),
    orden: str = Query("relevancia"),
    visibilidad: str | None = Query(None, pattern='^(todos|equipo_ti)$'),
):
    return await kb_service.listar(categoria=categoria, texto=texto, pagina=pagina, por_pagina=por_pagina, orden=orden, usuario=sesion.usuario, visibilidad=visibilidad)


@kb_router.get("/kb/articulos/{articulo_id}", response_model=ArticuloDetalle)
async def obtener_articulo(articulo_id: str, sesion: DependeUsuario):
    return await kb_service.obtener(id_requerido(articulo_id, "articulo"), usuario=sesion.usuario)


@kb_router.post("/kb/articulos", status_code=201, response_model=ArticuloResumen)
async def crear_articulo(datos: ArticuloCrear, sesion: DependeUsuarioCsrf):
    sesion.exigir_tecnico()
    return await kb_service.crear(datos.model_dump(), usuario=sesion.como_dict())


@kb_router.put("/kb/pin-visibilidad")
async def configurar_pin_visibilidad(datos: PinVisibilidadKb, sesion: DependeUsuarioCsrf):
    from app.services import kb_visibilidad_service

    await kb_visibilidad_service.configurar(datos.pin.get_secret_value(), usuario=sesion.como_actor_cuentas())
    return {"configurado": True}


@kb_router.patch("/kb/articulos/{articulo_id}", response_model=ArticuloResumen)
async def actualizar_articulo(articulo_id: str, datos: ArticuloActualizar, sesion: DependeUsuarioCsrf, _: DependeKB):
    pin = datos.pin_visibilidad.get_secret_value() if datos.pin_visibilidad else None
    return await kb_service.actualizar(id_requerido(articulo_id, "articulo"),
        datos.model_dump(exclude_unset=True, exclude={"pin_visibilidad"}), usuario=sesion.como_dict(), pin_visibilidad=pin)


@kb_router.delete("/kb/articulos/{articulo_id}")
async def eliminar_articulo(articulo_id: str, sesion: DependeUsuarioCsrf, _: DependeKB):
    await kb_service.eliminar(id_requerido(articulo_id, "articulo"), usuario=sesion.como_dict())
    return {"mensaje": "Articulo desactivado."}


@kb_router.post("/kb/articulos/{articulo_id}/valorar")
async def valorar_articulo(articulo_id: str, datos: ValorarArticulo, sesion: DependeUsuarioCsrf):
    return await kb_service.valorar(id_requerido(articulo_id, "articulo"), datos.util, datos.comentario, usuario=sesion.usuario)


@kb_router.get('/kb/articulos/{articulo_id}/me-gusta')
async def personas_me_gusta(articulo_id: str, sesion: DependeUsuario, pagina: int = Query(1, ge=1), por_pagina: int = Query(10, ge=1, le=25)):
    return await kb_service.personas_me_gusta(id_requerido(articulo_id, 'artículo'), usuario=sesion.usuario, pagina=pagina, por_pagina=por_pagina)


@kb_router.delete('/kb/articulos/{articulo_id}/valorar')
async def quitar_valoracion_articulo(articulo_id: str, sesion: DependeUsuarioCsrf):
    return await kb_service.quitar_valoracion(id_requerido(articulo_id, 'artículo'), usuario=sesion.usuario)


@kb_router.get("/kb/categorias")
async def categorias_kb(sesion: DependeUsuario):
    return {"items": await kb_service.categorias(usuario=sesion.usuario)}


@kb_router.get("/kb/respuestas-rapidas")
async def respuestas_rapidas(sesion: DependeUsuario):
    sesion.exigir_tecnico()
    return {"items": await kb_service.respuestas_rapidas()}


@kb_router.post("/kb/respuestas-rapidas")
async def guardar_respuesta_rapida(datos: RespuestaRapida, sesion: DependeUsuarioCsrf, _: DependeKB):
    resultado = await kb_service.guardar_respuesta_rapida(datos.model_dump(), None, usuario=sesion.usuario)
    resultado["id"] = str(resultado["id"])
    return resultado


@kb_router.delete("/kb/respuestas-rapidas/{respuesta_id}")
async def eliminar_respuesta_rapida(respuesta_id: str, sesion: DependeUsuarioCsrf, _: DependeKB):
    await kb_service.eliminar_respuesta_rapida(id_requerido(respuesta_id, "respuesta"), usuario=sesion.usuario)
    return {"mensaje": "Respuesta rapida eliminada."}


@kb_router.patch("/kb/respuestas-rapidas/{respuesta_id}")
async def editar_respuesta_rapida(respuesta_id: str, datos: RespuestaRapida, sesion: DependeUsuarioCsrf, _: DependeKB):
    return await kb_service.guardar_respuesta_rapida(datos.model_dump(), id_requerido(respuesta_id, "respuesta"), usuario=sesion.usuario)


from pydantic import BaseModel, Field


class AnuncioCrear(BaseModel):
    titulo: str = Field(min_length=3, max_length=160)
    mensaje: str = Field(min_length=5, max_length=2000)
    tipo: str = "info"
    audiencia: str = "todos"
    activo: bool = True
    visible_desde: str | None = Field(default=None, max_length=10)
    visible_hasta: str | None = Field(default=None, max_length=10)


class AnuncioActualizar(BaseModel):
    titulo: str | None = Field(default=None, min_length=3, max_length=160)
    mensaje: str | None = Field(default=None, min_length=5, max_length=2000)
    tipo: str | None = None
    audiencia: str | None = None
    activo: bool | None = None
    visible_desde: str | None = Field(default=None, max_length=10)
    visible_hasta: str | None = Field(default=None, max_length=10)
    reiniciar_vistos: bool = False


@kb_router.get("/kb/anuncios")
async def listar_anuncios(sesion: DependeUsuario):
    sesion.exigir_tecnico()
    return {"items": await kb_service.listar_anuncios()}


@kb_router.get("/kb/anuncios/pendientes")
async def anuncios_pendientes(sesion: DependeUsuario):
    return {"items": await kb_service.anuncios_pendientes(usuario=sesion.usuario)}


@kb_router.post("/kb/anuncios", status_code=201)
async def crear_anuncio(datos: AnuncioCrear, sesion: DependeUsuarioCsrf, _: DependeKB):
    return await kb_service.guardar_anuncio(datos.model_dump(), None, usuario=sesion.usuario)


@kb_router.patch("/kb/anuncios/{anuncio_id}")
async def actualizar_anuncio(anuncio_id: str, datos: AnuncioActualizar, sesion: DependeUsuarioCsrf, _: DependeKB):
    return await kb_service.guardar_anuncio(
        datos.model_dump(exclude_unset=True), id_requerido(anuncio_id, "anuncio"), usuario=sesion.usuario
    )


@kb_router.delete("/kb/anuncios/{anuncio_id}")
async def eliminar_anuncio(anuncio_id: str, sesion: DependeUsuarioCsrf, _: DependeKB):
    await kb_service.eliminar_anuncio(id_requerido(anuncio_id, "anuncio"), usuario=sesion.usuario)
    return {"mensaje": "Anuncio eliminado."}


@kb_router.post("/kb/anuncios/{anuncio_id}/visto")
async def marcar_anuncio_visto(anuncio_id: str, sesion: DependeUsuarioCsrf):
    return await kb_service.marcar_anuncio_visto(id_requerido(anuncio_id, "anuncio"), usuario=sesion.usuario)


# ══ Campanas de inventario ══════════════════════════════════
@campanas_router.get("/campanas")
async def listar_campanas(sesion: DependeUsuario, _: DependeCampanas):
    campanas = await campana_service.listar()
    for campana in campanas:
        campana["id"] = str(campana["id"])
    return {"items": campanas, "campana_activa": await campana_service.campana_activa()}


@campanas_router.post("/campanas", status_code=201)
async def crear_campana(datos: CampanaCrear, sesion: DependeUsuarioCsrf, _: DependeCampanas):
    await campana_service.validar_alcance(datos.model_dump())
    campana = await campana_service.crear(datos.model_dump(), usuario=sesion.usuario)
    campana_id = campana.pop("_id")
    campana["id"] = str(campana_id)
    campana["resumen"] = await campana_service.progreso(campana_id)
    campana["zona_ids"] = [str(z) for z in campana.get("zona_ids") or []]
    campana["oficina_ids"] = [str(o) for o in campana.get("oficina_ids") or []]
    campana["responsables"] = [str(r) for r in campana.get("responsables") or []]
    return campana


@campanas_router.post('/campanas/anual/importar', status_code=201)
async def importar_inventario_anual(sesion: DependeUsuarioCsrf, _: DependeCampanas, archivo: Annotated[UploadFile, File()], anio: Annotated[int, Form()], zona_csv: Annotated[str | None, Form()] = None):
    from app.services import inventario_anual_service
    return await inventario_anual_service.importar(anio, await archivo.read(), archivo.filename or 'inventario.xlsx', zona_csv, sesion.usuario)


@campanas_router.get('/campanas/versiones/{version_id}/equipos')
async def equipos_version_anual(version_id: str, sesion: DependeUsuario, _: DependeCampanas, pagina: int = Query(1, ge=1), por_pagina: int = Query(25, ge=1, le=100), texto: str = ''):
    from app.services import inventario_anual_service
    return await inventario_anual_service.equipos(id_requerido(version_id, 'versión'), pagina, por_pagina, texto)


@campanas_router.delete('/campanas/versiones/{version_id}')
async def eliminar_archivo_anual(version_id: str, sesion: DependeUsuarioCsrf, _: DependeCampanas):
    if sesion.usuario.get('rol') != 'administrador':
        raise Prohibido('Solo el administrador puede eliminar versiones anuales.')
    from app.services import inventario_anual_service
    return await inventario_anual_service.eliminar(id_requerido(version_id, 'versión'), sesion.usuario)


@campanas_router.post("/campanas/previa")
async def previa_campana(cuerpo: dict[str, Any], sesion: DependeUsuarioCsrf, _: DependeCampanas):
    """
    Cuántos equipos entran en la campaña con ese alcance, **sin crearla**.

    Responde a «¿qué significa "solo algunas zonas"?». Una descripción ayuda poco:
    lo que responde de verdad es cuántas máquinas hay que ir a mirar en la sala,
    y eso solo se sabe contando.
    """
    return {"total": await campana_service.contar_por_alcance(cuerpo)}


@campanas_router.get("/campanas/{campana_id}")
async def obtener_campana(campana_id: str, sesion: DependeUsuario, _: DependeCampanas):
    campana = await campana_service.obtener(id_requerido(campana_id, "campana"), usuario=sesion.usuario)
    campana["id"] = str(campana["id"])
    for clave in ("zona_ids", "oficina_ids", "responsables"):
        campana[clave] = [str(x) for x in campana.get(clave) or []]
    return campana


@campanas_router.patch("/campanas/{campana_id}")
async def actualizar_campana(campana_id: str, datos: CampanaActualizar, sesion: DependeUsuarioCsrf, _: DependeCampanas):
    campana = await campana_service.actualizar(id_requerido(campana_id, "campana"), datos.model_dump(exclude_unset=True), usuario=sesion.usuario)
    campana["id"] = str(campana["id"])
    return campana


@campanas_router.get("/campanas/{campana_id}/items")
async def items_campana(
    campana_id: str,
    sesion: DependeUsuario,
    _: DependeCampanas,
    zona_id: str | None = None,
    oficina_id: str | None = None,
    estado: str | None = None,
    solo_pendientes: bool = False,
    texto: str | None = None,
    pagina: int = Query(1, ge=1),
    por_pagina: int = Query(50, ge=1, le=200),
):
    resultado = await campana_service.items(
        id_requerido(campana_id, "campana"),
        zona_id=id_opcional(zona_id, "zona"),
        oficina_id=id_opcional(oficina_id, "oficina"),
        estado=estado,
        solo_pendientes=solo_pendientes,
        texto=texto,
        pagina=pagina,
        por_pagina=por_pagina,
    )
    for item in resultado["items"]:
        item["activo_id"] = str(item["activo_id"]) if item.get("activo_id") else None
    return resultado


@campanas_router.post("/campanas/{campana_id}/items/{item_id}")
async def verificar_item(campana_id: str, item_id: str, cuerpo: dict[str, Any], sesion: DependeUsuarioCsrf, _: DependeCampanas):
    item = await campana_service.verificar_item(
        id_requerido(campana_id, "campana"), id_requerido(item_id, "item"), cuerpo, usuario=sesion.usuario
    )
    item["id"] = str(item["_id"])
    return item


@campanas_router.post("/campanas/{campana_id}/excel")
async def comparar_excel(
    campana_id: str,
    sesion: DependeUsuarioCsrf,
    _: DependeCampanas,
    archivo: Annotated[UploadFile, File()],
):
    contenido = await archivo.read()
    return await campana_service.importar_excel(
        id_requerido(campana_id, "campana"), contenido, archivo.filename or "campana.xlsx", usuario=sesion.usuario
    )


@campanas_router.post("/campanas/{campana_id}/excel/aceptar")
async def aceptar_excel(campana_id: str, cuerpo: ImportarCampana, sesion: DependeUsuarioCsrf, _: DependeCampanas):
    return await campana_service.aceptar_cambios(
        id_requerido(campana_id, "campana"),
        cuerpo.lote_id,
        acepta=cuerpo.estados_aceptados,
        rechazar=cuerpo.estados_rechazados,
        usuario=sesion.usuario,
    )


@campanas_router.post("/campanas/{campana_id}/cerrar")
async def cerrar_campana(campana_id: str, cuerpo: dict[str, Any], sesion: DependeUsuarioCsrf, _: DependeCampanas):
    return await campana_service.cerrar(
        id_requerido(campana_id, "campana"),
        marcar_no_localizados=bool(cuerpo.get("marcar_no_localizados", True)),
        nota=cuerpo.get("nota"),
        confirmacion=bool(cuerpo.get("confirmacion")),
        usuario=sesion.usuario,
    )


@campanas_router.get("/campanas/versiones/historico")
async def historial_campanas(sesion: DependeUsuario, _: DependeCampanas):
    versiones = await campana_service.versiones()
    for version in versiones:
        version["campana_id"] = str(version["campana_id"])
    return {"items": versiones}


@campanas_router.get("/campanas/versiones/{version_id}/excel")
async def descargar_version_excel(version_id: str, sesion: DependeUsuario, _: DependeCampanas):
    """El inventario de un año cerrado, en el Excel del municipio (una hoja por zona)."""
    contenido, _total, nombre = await campana_service.exportar_version_excel(
        id_requerido(version_id, "version")
    )
    return Response(
        content=contenido,
        media_type="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        headers={"Content-Disposition": f'attachment; filename="{nombre}.xlsx"'},
    )


@campanas_router.delete("/campanas/{campana_id}")
async def eliminar_campana(campana_id: str, sesion: DependeUsuarioCsrf, _: DependeCampanas):
    """
    Borra la campaña. El inventario no se toca.

    Se escribe como `delete` y no como `post` porque es lo que es, y porque un botón
    de «eliminar» tiene que poder detectarse con una petición que no se puede repetir
    por accidente al recargar.
    """
    return await campana_service.eliminar(id_requerido(campana_id, "campana"), usuario=sesion.usuario)


@campanas_router.get("/campanas/versiones/comparar")
async def comparar_versiones(anio_a: int, anio_b: int, sesion: DependeUsuario, _: DependeCampanas):
    from app.services import inventario_anual_service
    return await inventario_anual_service.comparar(anio_a, anio_b)


# ══ Analitica ════════════════════════════════════════════════
def _filtros_analitica(
    periodo: str | None = "30d",
    desde: date | None = None,
    hasta: date | None = None,
    zona_id: str | None = None,
    oficina_id: str | None = None,
    categoria: str | None = None,
    tipo_activo: str | None = None,
    tecnico_id: str | None = None,
    equipo_id: str | None = None,
    conjunto_id: str | None = None,
) -> dict[str, Any]:
    return {
        "periodo": periodo,
        "desde": desde,
        "hasta": hasta,
        "zona_id": id_opcional(zona_id, "zona"),
        "oficina_id": id_opcional(oficina_id, "oficina"),
        "categoria": categoria,
        "tipo_activo": tipo_activo,
        "tecnico_id": id_opcional(tecnico_id, "tecnico"),
        "equipo_id": id_opcional(equipo_id, "activo"),
        "conjunto_id": id_opcional(conjunto_id, "conjunto"),
    }


@analitica_router.get("/analitica/panel")
async def panel_analitica(
    sesion: DependeUsuario, _: DependeAnalitica, periodo: str = "30d",
    desde: date | None = None, hasta: date | None = None, zona_id: str | None = None,
    oficina_id: str | None = None, categoria: str | None = None, tecnico_id: str | None = None,
    tipo_activo: str | None = None, conjunto_id: str | None = None,
):
    filtros = _filtros_analitica(periodo, desde, hasta, zona_id, oficina_id, categoria,
                                tipo_activo, tecnico_id, conjunto_id=conjunto_id)
    panel = await analitica_service.panel_completo(filtros)
    panel["minimos"] = await analitica_service.minimo_para_pronostico()
    return panel


@analitica_router.get("/analitica/prevencion")
async def prevencion_analitica(sesion: DependeUsuario, _: DependeAnalitica, periodo: str = "30d"):
    from app.services import prevencion_local

    sesion.exigir_tecnico()
    return await prevencion_local.panel({"periodo": periodo}, usuario=sesion.usuario)


@analitica_router.post("/analitica/prevencion/revision")
async def revisar_senal_analitica(datos: RevisionSenalIA, sesion: DependeUsuarioCsrf, _: DependeAnalitica):
    from app.services import prevencion_local

    sesion.exigir_tecnico()
    return await prevencion_local.revisar(datos.id, datos.tipo, datos.firma, datos.util, usuario=sesion.usuario)


@analitica_router.get("/analitica/resumen")
async def resumen_panel(
    sesion: DependeUsuario,
    modo: Literal["general", "ejecutivo"] = "general",
    dias: Literal["7", "30", "90", "0"] = "30",
    zona_id: str | None = None,
    oficina_id: str | None = None,
):
    """Resumen del panel TI (cabecera)."""
    from app.services import dashboard_service

    if modo == "ejecutivo":
        sesion.exigir_tecnico()
        ubicacion = {
            campo: id_requerido(valor, campo)
            for campo, valor in (("zona_id", zona_id), ("oficina_id", oficina_id)) if valor
        }
        return await dashboard_service.resumen_ejecutivo(sesion, int(dias), ubicacion)
    return await dashboard_service.resumen(sesion)


@analitica_router.get("/analitica/equipos-prediccion")
async def prediccion_equipos(sesion: DependeUsuario, _: DependeAnalitica):
    familias = await ml_service.predecir_familias()
    from app.services.versiones_predictivas import estado_publicacion

    return {
        **await estado_publicacion(),
        "familias": familias,
        "metodo": "historial_observado",
        "explicacion": "Incidencias registradas por familia. La estimación validada se consulta en cada ficha de equipo.",
        "probabilidad_estimada": None,
        "confianza": None,
        "suficiente_datos": any(f["suficiente_datos"] for f in familias),
        "minimo_requerido": ml_service.MINIMO_MUESTRAS_MODELO,
        "actualizado_en": utcnow(),
    }


@analitica_router.post("/analitica/modelo/refrescar")
async def refrescar_modelo(sesion: DependeUsuarioCsrf):
    sesion.exigir_admin()
    await ml_service.predecir_familias()
    return {"mensaje": "Estadísticas históricas recalculadas."}


# ══ Asistente conversacional ════════════════════════════════
@ia_router.get("/ia/asistente/preguntas")
async def preguntas_sugeridas(sesion: DependeUsuario, _: DependeAnalitica):
    sesion.exigir_tecnico()
    return PreguntasSugeridas(**analitica_chat.preguntas_disponibles(sesion.usuario))


@ia_router.post("/ia/asistente")
async def preguntar(datos: PreguntaIA, sesion: DependeUsuarioCsrf, _: DependeAnalitica):
    sesion.exigir_tecnico()
    filtros = datos.filtros.model_dump(exclude_none=True)
    analitica_service.resolver_periodo(filtros)
    return await analitica_chat.procesar_turno(datos.pregunta, usuario=sesion.usuario,
        filtros=filtros, conversacion_id=datos.conversacion_id, version=datos.version, solicitud_id=datos.solicitud_id)


@ia_router.post("/ia/asistente/explorar")
async def explorar_asistente(datos: ExploracionIA, sesion: DependeUsuarioCsrf, _: DependeAnalitica):
    sesion.exigir_tecnico()
    if datos.herramienta not in analisis_exploracion.HERRAMIENTAS:
        raise Validacion("Esta consulta no tiene un desglose disponible.")
    opciones = datos.model_dump(exclude_none=True)
    if datos.fecha is not None:
        opciones["fecha"] = datos.fecha.isoformat()
    if datos.filtros is not None:
        analitica_service.resolver_periodo(opciones["filtros"])
    return await analisis_exploracion.explorar(opciones, sesion.usuario)


@ia_router.get("/ia/asistente/conversaciones")
async def conversaciones(sesion: DependeUsuario, _: DependeAnalitica):
    sesion.exigir_tecnico()
    items = await analitica_chat.listar_conversaciones(sesion.usuario, limite=101)
    hay_mas = len(items) > 100
    items = items[:100]
    for item in items:
        item["id"] = str(item["id"])
        item["usuario_id"] = str(item["usuario_id"])
    return {"items": items, 'hay_mas': hay_mas}


@ia_router.get("/ia/asistente/conversaciones/{conversacion_id}")
async def conversacion(conversacion_id: str, sesion: DependeUsuario, _: DependeAnalitica) -> ConversacionIA:
    sesion.exigir_tecnico()
    datos = await analitica_chat.obtener_conversacion(id_requerido(conversacion_id, "conversacion"), sesion.usuario)
    datos["id"] = str(datos["id"])
    datos["usuario_id"] = str(datos["usuario_id"])
    return datos


@ia_router.patch("/ia/asistente/conversaciones/{conversacion_id}")
async def renombrar_conversacion(conversacion_id: str, datos: RenombrarConversacionIA, sesion: DependeUsuarioCsrf, _: DependeAnalitica):
    sesion.exigir_tecnico()
    return await analitica_chat.renombrar_conversacion(id_requerido(conversacion_id, 'conversacion'), sesion.usuario, datos.titulo, version=datos.version)


@ia_router.post("/ia/asistente/conversaciones/{conversacion_id}/regenerar")
async def regenerar_respuesta(conversacion_id: str, datos: RegenerarRespuestaIA, sesion: DependeUsuarioCsrf, _: DependeAnalitica):
    sesion.exigir_tecnico()
    return await analitica_chat.procesar_turno(None, usuario=sesion.usuario,
        filtros=datos.filtros.model_dump(exclude_none=True), conversacion_id=id_requerido(conversacion_id, 'conversacion'),
        version=datos.version, regenerar=True)


@ia_router.post("/ia/asistente/conversaciones/{conversacion_id}/editar")
async def editar_pregunta(conversacion_id: str, datos: EditarPreguntaIA, sesion: DependeUsuarioCsrf, _: DependeAnalitica):
    sesion.exigir_tecnico()
    return await analitica_chat.procesar_turno(datos.pregunta, usuario=sesion.usuario,
        filtros=datos.filtros.model_dump(exclude_none=True), conversacion_id=id_requerido(conversacion_id, 'conversacion'),
        version=datos.version, indice=datos.indice)


@ia_router.delete("/ia/asistente/conversaciones/{conversacion_id}")
async def borrar_conversacion(conversacion_id: str, sesion: DependeUsuarioCsrf, _: DependeAnalitica):
    sesion.exigir_tecnico()
    await analitica_chat.eliminar_conversacion(id_requerido(conversacion_id, "conversacion"), sesion.usuario)
    return {"mensaje": "Conversacion eliminada."}


# ══ Auditoria ════════════════════════════════════════════════
@auditoria_router.get("/auditoria/revision-anual")
async def revision_anual_auditoria(sesion: DependeUsuario, _: DependeReportes, anio: int = Query(ge=2000, le=9998)):
    from app.core import audit
    from app.core.config import settings
    from app.domain.permissions import es_admin_principal

    sesion.exigir_admin()
    if not es_admin_principal(sesion.usuario):
        from app.core.errors import Prohibido

        raise Prohibido("La revisión anual corresponde al administrador principal.")
    desde, hasta = date(anio, 1, 1), date(anio, 12, 31)
    consulta = audit.consulta_movimientos(desde=desde, hasta=hasta)
    # La revisión anual abarca la colección completa en ese rango, incluso la actividad cotidiana.
    coleccion = get_db()["auditoria"]
    total = await coleccion.count_documents({"fecha": consulta["fecha"]})
    visibles = await coleccion.count_documents(consulta)
    return {"anio": anio, "desde": desde, "hasta": hasta, "total": total,
            "movimientos_visibles": visibles, "plazo_revision_dias": settings.auditoria_plazo_revision_dias}


@auditoria_router.get("/auditoria")
async def auditoria(
    sesion: DependeUsuario,
    _: DependeReportes,
    accion: str | None = None,
    entidad: str | None = None,
    usuario_id: str | None = None,
    resultado: str | None = None,
    desde: date | None = None,
    hasta: date | None = None,
    pagina: int = Query(1, ge=1),
    por_pagina: int = Query(50, ge=1, le=200),
    cursor: str | None = Query(None, max_length=180),
    incluir_cotidianos: bool = False,
):
    sesion.exigir_admin()
    from app.core import audit
    from app.core.config import settings

    if pagina > 1 and not cursor:
        raise Validacion("Para continuar la auditoría indica el cursor de la página anterior.")
    consulta = audit.consulta_movimientos(
        desde=desde, hasta=hasta, accion=accion, entidad=entidad,
        usuario_id=id_opcional(usuario_id, "usuario"), resultado=resultado,
    )
    if incluir_cotidianos:
        from app.core.errors import Prohibido
        from app.domain.permissions import es_admin_principal

        if not es_admin_principal(sesion.usuario):
            raise Prohibido("La consulta completa corresponde al administrador principal.")
        consulta.pop("$or", None)
    db = get_db()["auditoria"]
    documentos = await (
        db.find(audit.despues_de_cursor(consulta, cursor), {campo: 1 for campo in audit.CAMPOS_VISIBLES})
        .sort(audit.ORDEN_AUDITORIA).limit(por_pagina + 1).to_list(por_pagina + 1)
    )
    visibles = documentos[:por_pagina]
    plazo = settings.auditoria_plazo_revision_dias
    corte = utcnow() - timedelta(days=plazo) if plazo else None
    items = []
    for documento in visibles:
        item = audit.movimiento_visible(documento)
        item["id"] = documento["_id"]
        item["accion_texto"] = audit.accion_legible(item.get("accion", ""), item.get("entidad", ""))
        item["fuera_plazo_revision"] = bool(corte and documento.get("fecha") and documento["fecha"] < corte)
        items.append(item)
    return {
        "items": items,
        "total": await db.count_documents(consulta) if cursor is None else None,
        "pagina": pagina,
        "por_pagina": por_pagina,
        "siguiente_cursor": audit.codificar_cursor(visibles[-1]) if len(documentos) > por_pagina else None,
        "plazo_revision_dias": plazo or None,
        "acciones": [{"clave": clave, "texto": texto} for clave, texto in audit.ACCIONES.items()
                     if clave not in audit.ACCIONES_COTIDIANAS - audit.SESIONES],
        "importable": True,
    }


# ══ Exportaciones ════════════════════════════════════════════
@export_router.get("/exportaciones")
async def listar_exportaciones(sesion: DependeUsuario, _: DependeExportar):
    items = await export_service.listar(sesion.usuario)
    for item in items:
        item["id"] = str(item["id"])
    return {"items": items}


@export_router.post("/exportaciones")
async def crear_exportacion(solicitud: ExportarSolicitud, request: Request, sesion: DependeUsuarioCsrf, _: DependeExportar):
    directo = request.headers.get("x-real-ip") or (request.client.host if request.client else None)
    return await export_service.exportar(solicitud.model_dump(), usuario=sesion.usuario, ip=directo)


@export_router.delete('/exportaciones')
async def limpiar_reportes(sesion: DependeUsuarioCsrf, _: DependeExportar):
    return await export_service.eliminar_archivos(sesion.usuario)


@export_router.delete('/exportaciones/{exportacion_id}')
async def eliminar_reporte(exportacion_id: str, sesion: DependeUsuarioCsrf, _: DependeExportar):
    return await export_service.eliminar_archivos(sesion.usuario, id_requerido(exportacion_id, 'reporte'))


@export_router.get("/exportaciones/{exportacion_id}/descargar")
async def descargar(exportacion_id: str, sesion: DependeUsuario, _: DependeExportar) -> Response:
    from fastapi.responses import FileResponse

    ruta, nombre = await export_service.descargar(id_requerido(exportacion_id, "exportacion"), sesion.usuario)
    formato = ruta.suffix.lstrip(".")
    return FileResponse(ruta, media_type=export_service.MIME.get(formato, "application/octet-stream"), filename=nombre)
