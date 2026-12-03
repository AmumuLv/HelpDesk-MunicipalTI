/**
 * Tipos de la interfaz.
 *
 * Tres fuentes, en este orden de confianza:
 *
 * 1. `esquema-api.ts`: generado con openapi-typescript desde el OpenAPI real.
 *    Veraz para lo que la API declara: cuerpos de petición y parámetros.
 * 2. `respuestas-api.ts`: generado desde las formas observadas en la API en
 *    marcha. Existe porque el backend no declara `response_model`, así que el
 *    OpenAPI publica todas las respuestas sin forma.
 * 3. Este archivo: solo alias con nombre de dominio y los tipos propios.
 *
 * Un campo que la API no entrega no se inventa aquí: se documenta en
 * docs/BACKEND_GAPS.md.
 */

import type { components, paths } from './esquema-api'
import type * as Respuestas from './respuestas-api'

type Esquemas = components['schemas']

/* ══ Patrón común: casi todo lista con envoltorio ══════════ */

type Envoltura<T> = {
  items: T[]
  total: number
  pagina: number
  por_pagina: number
  total_paginas: number
}

/* ══ Sesión e instalación ══════════════════════════════════ */

export type UsuarioSesion = Respuestas.RespuestaAuthSesion & { administrador_principal?: boolean }
export type ConfiguracionPublica = Respuestas.RespuestaPublicoConfiguracion
export type EstadoInstalacion = Omit<Respuestas.RespuestaInstalacion, 'pasos'> & {
  acceso_habilitado?: boolean
  equipo_ti_total?: number
  horarios_definidos?: number
  responsables_total?: number
  responsables_pendientes?: number
  pasos: (Respuestas.RespuestaInstalacion['pasos'][number] & { descripcion?: string; accion?: string; ruta?: string })[]
}
export type PreferenciaIa = Respuestas.RespuestaAuthPreferenciaIa
export type MiPerfil = Omit<Respuestas.RespuestaMiPerfil, 'equipos_responsable'> & {
  archivado?: boolean
  desactivado_en?: string | null
  archivado_en?: string | null
  administrador_principal?: boolean
  tiene_foto?: boolean
  equipos_responsable: { id: string; nombre: string; tipo: string; codigo_patrimonial: string | null }[]
}
export type Salud = Respuestas.RespuestaSalud

export type Rol = 'administrador' | 'tecnico' | 'usuario'

export type RespuestaLogin = UsuarioSesion & {
  access_token: string
  token_type: string
  csrf_token: string | null
}

/* ══ Tickets ══════════════════════════════════════════════ */

/**
 * Filtros de `GET /api/tickets`.
 *
 * Los filtros de lista (`estado`, `prioridad`, `categoria`, `origen`) viajan como
 * parámetros repetidos (`?estado=nuevo&estado=cerrado`), no como un texto con
 * comas. `ConsultaTickets` sale de la forma observada en la API viva y no los
 * recoge, así que se declaran aquí; el archivo generado no se edita a mano.
 */
type OrdenBandeja = NonNullable<paths['/api/tickets']['get']['parameters']['query']>['orden']

type ReferenciasTicket = 'zona_id' | 'oficina_id' | 'tecnico_id' | 'activo_id'
export type FiltrosTicket = Omit<Respuestas.ConsultaTickets, 'orden' | ReferenciasTicket> & {
  zona_id?: string | string[]
  oficina_id?: string | string[]
  tecnico_id?: string | string[]
  activo_id?: string | string[]
  historial_usuario_id?: string
  relacion_historial?: string
  participante_id?: string | string[]
  solucion_por_id?: string | string[]
  reporte_para?: string | string[]
  alcance?: string | string[]
  valoracion?: string
  diagnostico?: string
  vinculacion?: string
  codigo_patrimonial?: string
  creado_desde?: string
  creado_hasta?: string
  cierre_desde?: string
  cierre_hasta?: string
  explorar?: boolean
  solo_conteo?: boolean
  orden?: OrdenBandeja
  incluir_resumen?: boolean
  cerrado_por_id?: string | string[]
  conjunto_id?: string | string[]
  direccion?: 'asc' | 'desc'
  fecha_por?: 'creacion' | 'cierre'
  sin_asignar?: boolean
  falla_fisica_confirmada?: boolean
  agrupar_fallas?: boolean
  con_valoracion?: boolean
  reportante_id?: string | string[]
  afectado_id?: string | string[]
  tipo_activo?: string
  sistema_afectado?: string
  estado?: string | string[]
  prioridad?: string | string[]
  categoria?: string | string[]
  origen?: string | string[]
}
export type FiltrosMisTickets = Respuestas.ConsultaTickets
export type AjustesTicket = Omit<Respuestas.RespuestaTicketsAjustesCrear, 'tipos_problema'> & { tipos_problema: (Respuestas.RespuestaTicketsAjustesCrear['tipos_problema'][number] & { categoria?: string | null })[]; categorias_especiales?: { formateo?: string | null; correo?: string | null } }
export type ResumenTickets = Respuestas.RespuestaTicketsResumen & {
  total?: number
  equipos_con_falla_confirmada?: number
  en_atencion: number
  resueltos: number
}
export type ListaTickets = Omit<Respuestas.RespuestaTickets, 'items'> & {
  items: TicketResumen[]
  resumen?: { tickets_total: number; tickets_abiertos: number; tickets_cerrados: number }
  facetas?: Record<string, { valor: string; nombre: string; total: number; detalle?: string }[]>
}
export type SugerenciaTicket = {
  id: string
  grupo: 'conjuntos' | 'equipos' | 'componentes' | 'personas' | 'oficinas' | 'zonas' | 'tickets'
  nombre: string
  detalle: string
  ti?: boolean
  tiene_foto?: boolean
}
export type TicketResumen = Respuestas.RespuestaTickets['items'][number] & {
  equipo_diagnosticado?: { id: string; nombre?: string | null; codigo?: string | null }
  reporte_para?: 'propio' | 'companero' | 'oficina' | null; cerrado_en?: string | null; afectado_tiene_foto?: boolean; tecnico_tiene_foto?: boolean }
export type TicketCreado = {
  ticket: Pick<TicketResumen, 'id' | 'codigo' | 'estado' | 'prioridad' | 'tiene_chat'>
  mensaje?: string
  enlace_seguimiento?: string
}
export type MensajeTicket = Respuestas.RespuestaTicketsPorticket_idMensajes
export type NotaTicket = Respuestas.RespuestaTicketsPorticket_idNotas
/**
 * Lo que ya se decidió sobre cada sugerencia de IA.
 *
 * `clave` es el punto («categoria», «prioridad», «tecnico_sugerido_id») y
 * `anterior` el valor que tenía el ticket, para poder decir qué cambió sin
 * adivinar. No viene en el tipo generado porque se añadió al servicio después.
 */
export type DecisionIA = {
  accion: 'aplicar' | 'editar' | 'descartar'
  elegido?: string | null
  anterior?: string | null
  por?: string | null
  en?: string | null
}

/**
 * Detalle del ticket con lo que esta persona puede hacer sobre él.
 *
 * `puede_cerrar` y `puede_reabrir` replican la misma regla que aplica el
 * servidor al cambiar el estado: el permiso `tickets.cerrar_reabrir` es
 * delegable y arranca apagado, así que un técnico que no es el asignado no puede
 * cerrar el ticket de otro. Sin estos campos la interfaz le ofrecía el botón y
 * el servidor le respondía con un 403.
 */
export type TicketDetalle = Omit<Respuestas.RespuestaTicketsPorticket_id, 'adjuntos'> & {
  adjuntos?: { id: string; nombre_original: string; nota_id?: string | null; mensaje_id?: string | null }[]
  puede_editar?: boolean
  reportante_tiene_foto?: boolean
  tecnico_tiene_foto?: boolean
  afectado_tiene_foto?: boolean
  reporte_para?: 'propio' | 'companero' | 'oficina' | null
  alcance_incidencia?: 'equipo' | 'conjunto' | 'programa' | 'servicio' | 'pendiente'
  sistema_afectado?: string | null
  diagnostico_causa?: string | null
  diagnostico_tipo?: string | null
  pausa_motivo?: string | null
  resultado_cierre?: 'solucionado' | 'reemplazo' | 'sin_solucion' | null
  ultimo_avance?: string | null
  reporte_original?: { asunto?: string | null; descripcion?: string | null; categoria?: string | null } | null
  equipo_en_reparacion_id?: string | null
  activo_diagnostico_id?: string | null
  categoria_confirmada_ti?: string | null
  falla_fisica_confirmada?: boolean
  tipo_problema?: string | null
  puede_operar?: boolean
  puede_cerrar?: boolean
  puede_reabrir?: boolean
  puede_eliminar?: boolean
}

export type SugerenciasTicket = Respuestas.RespuestaTicketsPorticket_idIa & {
  metodo_categoria?: 'reglas' | 'linear_svc'
  version_clasificador?: string | null
  soluciones_similares?: { id: string; codigo: string; asunto: string; categoria?: string | null; solucion?: string; similitud: number; mi_revision?: boolean | null }[]
  decisiones?: Record<string, DecisionIA | undefined>
  tecnico_sugerido_aplicable?: boolean
}
export type SugerenciaReporte = Respuestas.RespuestaIaSugerenciasReporte
export type FiltrosSugerenciaReporte = Respuestas.ConsultaIaSugerenciasReporte
export type VistasGuardadas = Respuestas.RespuestaVistasGuardadas
export type VistaGuardada = NonNullable<VistasGuardadas['items']>[number]

/* ══ Inventario ════════════════════════════════════════════ */

export type FiltrosActivos = Omit<Respuestas.ConsultaActivos, 'orden'> & {
  responsables_pendientes?: boolean
  conjunto_id?: string
  activo_id?: string
  alcance_conjunto?: 'agrupados' | 'independientes'
  calidad_datos?: 'completos' | 'incompletos'
  tiene_responsable?: 'con' | 'sin'
  tiene_patrimonial?: 'con' | 'sin'
  tiene_mac?: 'con' | 'sin'
  tiene_ip?: 'con' | 'sin'
  tiene_marca_modelo?: 'con' | 'sin'
  tiene_nombre_equipo?: 'con' | 'sin'
  tiene_tickets?: 'con' | 'sin'
  solo_con_tickets_abiertos?: boolean | string
  orden?: 'ubicacion' | 'nombre_equipo' | 'tipo' | 'marca' | 'estado' | 'actualizado_en' | 'creado_en'
}
export type EstadoPrediccion = 'datos_insuficientes' | 'no_validado' | 'validado'

export type CalidadModeloPredictivo = {
  fecha: string
  muestras_entrenamiento: number
  muestras_evaluacion: number
  metricas?: { brier: number; precision: number; recall: number; f1: number; pr_auc: number; roc_auc: number }
}

type EstadoModeloPredictivo = {
  estado: EstadoPrediccion
  motivo: string
  version: string | null
  calidad_modelo: CalidadModeloPredictivo | null
  confianza: null
}

type PrediccionActivo = EstadoModeloPredictivo & Omit<Respuestas.RespuestaActivosPoractivo_id['prediccion'],
  'probabilidad' | 'confianza' | 'nivel' | 'dias_activo' | 'garantia_vigente' | 'metodo' | 'factores'> & {
  probabilidad: number | null
  probabilidad_estimada: number | null
  hasta: string | null
  nivel: string | null
  dias_activo: number | null
  garantia_vigente: boolean | null
  metodo: string | null
  factores: string[]
}

export type ActivoDetalle = Omit<Respuestas.RespuestaActivosPoractivo_id, 'prediccion' | 'alertas'> & {
  prediccion: PrediccionActivo
  alertas: { tipo: string; nivel: string; mensaje: string }[]
  version?: number
  numero_equipo?: number | null
  detalle_avanzado?: Record<string, unknown> | null
  responsable_tiene_foto?: boolean
}
export type ItemActivo = ActivoDetalle
export type ListaActivos = Envoltura<ItemActivo>
export type EquiposDePersona = Respuestas.RespuestaUsuarioEquiposMis
export type CatalogoEquipos = Respuestas.RespuestaEquiposCatalogos
export type SugerenciaCampo = Respuestas.RespuestaEquiposSugerencias
export type FiltrosSugerenciasCampo = Respuestas.ConsultaEquiposSugerencias
export type FiltrosBusquedaEquipo = Respuestas.ConsultaEquiposBuscar
export type FiltrosPorCodigo = Respuestas.ConsultaEquiposPorCodigo
export type ListaEquiposBuscados = Respuestas.RespuestaEquiposBuscar
export type ItemEquipoBuscado = NonNullable<ListaEquiposBuscados['items']>[number]
export type FiltrosCalidad = Respuestas.ConsultaCalidadInventario
type FilaCalidadOficina = Respuestas.RespuestaCalidadInventario['por_oficina'][number] & {
  campos_faltantes: { campo: string; faltantes: number }[]
}
export type CalidadInventario = Omit<Respuestas.RespuestaCalidadInventario, 'por_oficina'> & {
  por_oficina: FilaCalidadOficina[]
}
export type EstadoCampoCatalogo = Respuestas.RespuestaCalidadInventarioEstadosCampo
export type EsquemaEquipo = Respuestas.RespuestaCalidadInventarioEsquemaMonitor
export type ConjuntosRespuesta = Respuestas.RespuestaConjuntos
export type Conjunto = NonNullable<ConjuntosRespuesta['items']>[number]
export type FiltrosConjuntos = Respuestas.ConsultaConjuntos & { resumen?: boolean; incluir_inactivos?: boolean; responsable_id?: string }
export type SugerenciaNombreConjunto = Respuestas.RespuestaConjuntosSiguienteNombre
export type FiltrosNombreConjunto = Respuestas.ConsultaConjuntosSiguienteNombre
export type EstadoLote = Respuestas.RespuestaImportacion
export type LoteImportacion = Respuestas.RespuestaImportacion['items'][number]
export type FiltrosImportacion = Respuestas.ConsultaImportacion

/* ══ Campañas ══════════════════════════════════════════════ */

export type CampanasRespuesta = Respuestas.RespuestaCampanas
export type Campana = NonNullable<CampanasRespuesta['items']>[number]
export type CampanaActiva = NonNullable<CampanasRespuesta['campana_activa']>
export type FiltrosItemsCampana = Respuestas.ConsultaCampanasPorcampana_idItems
export type HistoricoCampanas = Respuestas.RespuestaCampanasVersionesHistorico
export type VersionInventario = NonNullable<HistoricoCampanas['items']>[number]

/* ══ Organización ══════════════════════════════════════════ */

export type FiltrosZonas = Respuestas.ConsultaZonas
export type Zona = NonNullable<Respuestas.RespuestaZonas['items']>[number] & { color_indice: number }
export type ZonasRespuesta = Omit<Respuestas.RespuestaZonas, 'items'> & { items: Zona[] }
export type ZonaDetalle = Respuestas.RespuestaZonasPorzona_id & { color_indice: number }
export type FiltrosOficinas = Respuestas.ConsultaOficinas
export type OficinasRespuesta = Respuestas.RespuestaOficinas
export type ItemOficina = OficinasRespuesta['items'][number]
export type Oficina = NonNullable<OficinasRespuesta['items']>[number]
export type OficinaDetalle = Respuestas.RespuestaOficinasPoroficina_id
export type FiltrosUsuarios = Respuestas.ConsultaUsuarios & { estado?: "activos" | "desactivados" | "archivados" | "todos" }
export type UsuariosRespuesta = Omit<Respuestas.RespuestaUsuarios, 'items'> & { items: UsuarioResumen[] }
export type UsuarioResumen = NonNullable<Respuestas.RespuestaUsuarios['items']>[number] & { tiene_foto?: boolean; archivado?: boolean; desactivado_en?: string | null; archivado_en?: string | null; administrador_principal?: boolean }
/*
  `tiene_foto` no está en el archivo generado porque se añadió al backend después de
  la última generación. Se declara aquí, como ya se hizo con `MiPerfil`, en vez de
  editar a mano el generado: en cuanto se regenere, el `&` sobra y no rompe nada.
*/
export type UsuarioDetalle = Omit<Respuestas.RespuestaUsuariosPorusuario_id, 'equipos_responsable'> & {
  administrador_principal?: boolean
  archivado?: boolean
  desactivado_en?: string | null
  archivado_en?: string | null
  /**
   * El archivo generado lo deja como `unknown[]`; aquí se declara lo que el backend
   * devuelve de verdad, como ya se hacía con `MiPerfil`.
   */
  equipos_responsable: {
    id: string
    nombre: string
    tipo: string
    codigo_patrimonial: string | null
    estado?: string
    oficina_nombre?: string | null
    conjunto_nombre?: string | null
    completitud?: number
  }[]
  tiene_foto?: boolean
}
export type FiltrosCompaneros = Respuestas.ConsultaUsuariosCompaneros
/**
 * Compañeros de la oficina.
 *
 * Con sesión de administrador la lista viene vacía (no hay oficina asignada),
 * así que el tipo se toma de la respuesta con sesión de usuario, que sí trae la
 * forma observada.
 */
export type CompanerosRespuesta = Respuestas.RespuestaUsuarioUsuariosCompaneros
export type Companero = NonNullable<CompanerosRespuesta['items']>[number]
export type FiltrosBuscarUsuario = Respuestas.ConsultaUsuariosBuscar
export type BuscarUsuarioRespuesta = Respuestas.RespuestaUsuariosBuscar
export type PersonaBuscada = NonNullable<BuscarUsuarioRespuesta['items']>[number]

/* ══ Equipo TI ═════════════════════════════════════════════ */

type IdentidadTI = Pick<UsuarioResumen, 'email' | 'telefono' | 'anexo' | 'cargo' | 'oficina_nombre' | 'oficina_id' | 'zona_id' | 'zona_nombre' | 'rol' | 'tiene_foto'>
type ValoracionesAtencion = {
  satisfaccion_atencion?: number | null
  valoraciones_atencion?: number
  en_progreso_count?: number
  ticket_actual_asunto?: string | null
}
export type PanelEquipo = Omit<Respuestas.RespuestaEquipoTiPanel, 'items'> & {
  items: (Respuestas.RespuestaEquipoTiPanel['items'][number] & IdentidadTI & ValoracionesAtencion)[]
}
export type ItemPanelEquipo = NonNullable<PanelEquipo['items']>[number]
export type TecnicosRespuesta = { items: (Respuestas.RespuestaEquipoTiTecnicos['items'][number] & IdentidadTI)[] }
export type TecnicoResumen = NonNullable<TecnicosRespuesta['items']>[number]
export type TecnicoDetalle = Respuestas.RespuestaEquipoTiPortecnico_id & ValoracionesAtencion & { tiene_foto?: boolean }
export type FiltrosCalendario = Respuestas.ConsultaEquipoTiCalendario
export type CalendarioEquipo = Omit<Respuestas.RespuestaEquipoTiCalendario, 'items'> & {
  items: (Omit<Respuestas.RespuestaEquipoTiCalendario['items'][number], 'ausencia'> & {
    ausencia: string | null; horas_disponibles: number; carga_pendiente: number; vencimientos: number
  })[]
}
export type AusenciasRespuesta = Respuestas.RespuestaAusencias
export type Ausencia = NonNullable<AusenciasRespuesta['items']>[number] & { tecnico_nombre?: string }
export type FiltrosAusencias = Respuestas.ConsultaAusencias
export type MiHorarioPermiso = Respuestas.RespuestaEquipoTiMiHorarioPermiso

/* ══ Análisis e IA ═════════════════════════════════════════ */

export type ResumenAnalitica = Respuestas.RespuestaAnaliticaResumen & {
  gestion?: {
    desde: string
    hasta: string
    estados: Record<string, number>
    dimensiones: Record<string, { valor: string; nombre: string; total: number; abiertos?: number; cerrados?: number; oficina?: string; zona?: string; codigo?: string }[]>
    inventario: { estado: string | null; total: number }[]
    valoraciones: number
    serie?: { fecha: string; hasta?: string; valor: number; cerrados?: number }[]
    inventario_faltantes?: number
    estados_inventario_configurados?: string[]
  }
}
export type ResumenEjecutivo = {
  gestion: NonNullable<ResumenAnalitica['gestion']>
  total: number
  abiertos: number
  cerrados: number
  criticos: number
  vencidos: number
  sin_asignar: number
  sla_riesgo: number
  mios: number
  fallas: number
  satisfaccion_promedio: number | null
  actualizado_en: string
  tecnico_id: string
}
export type FiltrosAnalitica = Respuestas.ConsultaAnaliticaPanel
type ProyeccionVolumen = Omit<Respuestas.RespuestaAnaliticaPanel['tendencia']['proyeccion'],
  'proyectado' | 'tendencia' | 'pendiente'> & {
  estado: EstadoPrediccion
  horizonte_dias: number
  desde_observado: string | null
  hasta_observado: string | null
  desde_proyeccion: string | null
  hasta_proyeccion: string | null
  proyectado: { fecha: string; valor: number; minimo: null; maximo: null }[]
  banda: never[]
  metodo: string | null
  mae: Record<string, number>
  mae_por_horizonte: { dia: number; mae: Record<string, number> }[]
  tramos: { desde: string; hasta: string; mae: Record<string, number> }[]
  mensaje: string
  limitacion: string
  tendencia: string | null
  pendiente: number | null
}

export type PanelAnalitica = Omit<Respuestas.RespuestaAnaliticaPanel, 'riesgo_sla_oficina' | 'tendencia' | 'familias_equipos'> & {
  tendencia: Omit<Respuestas.RespuestaAnaliticaPanel['tendencia'], 'proyeccion'> & { proyeccion: ProyeccionVolumen }
  familias_equipos: PrediccionEquipos['familias']
  kpis: Respuestas.RespuestaAnaliticaPanel['kpis'] & { muestras_tiempo?: number; muestras_satisfaccion?: number; cerrados_a_tiempo?: number; retroalimentaciones_clasificacion?: number }
  riesgo_sla_oficina: Omit<Respuestas.RespuestaAnaliticaPanel['riesgo_sla_oficina'], 'items'> & { items: (Respuestas.RespuestaAnaliticaPanel['riesgo_sla_oficina']['items'][number] & { sin_plazo?: number })[] }
  ranking_conjuntos?: { items: { id: string; nombre: string; oficina: string; oficina_id: string | null; responsable: string; responsable_id: string | null; total: number; programas: number; abiertos: number }[] }
}
type FamiliaObservada = Omit<Respuestas.RespuestaAnaliticaEquiposPrediccion['familias'][number],
  'probabilidad' | 'confianza' | 'nivel' | 'minimo_requerido'> & {
  estado: 'no_validado'
  probabilidad: null
  probabilidad_estimada: null
  confianza: null
  nivel: null
  minimo_requerido: null
  calidad_modelo: null
}

export type PrediccionEquipos = EstadoModeloPredictivo & Omit<Respuestas.RespuestaAnaliticaEquiposPrediccion, 'familias'> & {
  familias: FamiliaObservada[]
  probabilidad_estimada: null
}
export type PreguntasAsistente = Respuestas.RespuestaIaAsistentePreguntas & { grupos?: Record<string, string> }
export type Conversaciones = { items: { id: string; titulo: string; actualizado_en?: string; version?: number }[]; hay_mas?: boolean }
export type Conversacion = NonNullable<Conversaciones['items']>[number]

/* ══ Base de conocimiento ══════════════════════════════════ */

export type FiltrosArticulos = Respuestas.ConsultaKbArticulos & { visibilidad?: 'todos' | 'equipo_ti' | '' }
export type ArticulosRespuesta = Omit<Respuestas.RespuestaKbArticulos, 'items'> & { items: (NonNullable<Respuestas.RespuestaKbArticulos['items']>[number] & { visibilidad?: 'todos' | 'equipo_ti'; me_gusta?: number })[] }
export type ArticuloKb = Envoltura<ArticuloResumen>
export type ArticuloResumen = NonNullable<ArticulosRespuesta['items']>[number]
export type ArticuloKbDetalle = Respuestas.RespuestaKbArticulosPorarticulo_id & { visibilidad?: 'todos' | 'equipo_ti'; me_gusta?: number; mi_valoracion?: boolean | null }
export type CategoriasRespuesta = Respuestas.RespuestaKbCategorias
export type RespuestasRapidasRespuesta = Respuestas.RespuestaKbRespuestasRapidas
export type RespuestaRapida = NonNullable<RespuestasRapidasRespuesta['items']>[number]

/* ══ Administración ════════════════════════════════════════ */

export type FiltrosAuditoria = Respuestas.ConsultaAuditoria & { cursor?: string; incluir_cotidianos?: boolean }
export type RegistroAuditoria = Omit<Respuestas.RespuestaAuditoria['items'][number], 'ip' | 'user_agent'> & {
  fuera_plazo_revision: boolean
}
export type AuditoriaRespuesta = Omit<Respuestas.RespuestaAuditoria, 'items' | 'total'> & {
  items: RegistroAuditoria[]
  total: number | null
  siguiente_cursor: string | null
  plazo_revision_dias: number | null
}
export type MatrizPermisos = Respuestas.RespuestaPermisosMatriz
export type PermisosTecnicos = Respuestas.RespuestaPermisosTecnicos
export type PanelConfiguracion = Omit<Respuestas.RespuestaConfiguracion, 'notificaciones'> & {
  notificaciones?: Respuestas.RespuestaConfiguracion['notificaciones'] & {
    email_activo?: boolean
    correo_destino?: string | null
    smtp_host?: string | null
    smtp_puerto?: number | null
    smtp_usuario?: string | null
    smtp_tls?: boolean | null
    smtp_remitente_nombre?: string | null
    smtp_password_configurada?: boolean
  }
}
export type CatalogosRespuesta = Respuestas.RespuestaConfiguracionCatalogos
export type CatalogosConfiguracion = CatalogosRespuesta['catalogos']
export type ItemCatalogo = { valor: string; etiqueta: string; activo: boolean; orden: number }
export type EstadoIa = Respuestas.RespuestaConfiguracionEstadoIa
export type FeriadosRespuesta = Respuestas.RespuestaConfiguracionFeriados
export type Feriado = NonNullable<FeriadosRespuesta['items']>[number]
export type ExportacionesRespuesta = { items: (Respuestas.RespuestaExportaciones['items'][number] & { alcance?: string })[] }
export type Exportacion = NonNullable<ExportacionesRespuesta['items']>[number]
export type FiltrosNotificaciones = Respuestas.ConsultaNotificaciones
export type NotificacionesRespuesta = Respuestas.RespuestaNotificaciones
export type Notificacion = NonNullable<NotificacionesRespuesta['items']>[number]
export type Notificaciones = NotificacionesRespuesta

/* ══ Cuerpos de petición (sí declarados por la API) ═══════ */

export type CuerpoLogin = Esquemas['Body_login_api_auth_login_post']
export type CuerpoCambiarPassword = Esquemas['CambioPassword']
export type CuerpoAdministradorInicial = Esquemas['AdministradorInicial']
/**
 * Cuerpo del reporte del usuario.
 *
 * Se declara a mano y no desde el esquema porque la API exige dos campos de
 * confirmación (`aceptar_categoria_ia`, `aceptar_prioridad_ia`) que el portal
 * no envía: la persona no acepta sugerencias, simplemente no las hay.
 */
export type CuerpoTicket = Omit<Esquemas['TicketUsuarioCrear'], 'aceptar_categoria_ia' | 'aceptar_prioridad_ia'> & { reporte_para?: 'propio' | 'companero' | 'oficina' }
export type CuerpoTicketManual = Esquemas['TicketManualCrear'] & { sistema_afectado?: string; iniciar_atencion?: boolean; decision_categoria_ia?: import('../componentes/dominio/CategoriaTicket').DecisionCategoriaIA }
export type CuerpoTicketActualizar = Esquemas['TicketActualizar']
export type CuerpoVistaGuardada = Esquemas['VistasGuardadas']
export type CuerpoActivoCrear = Esquemas['ActivoCrear']
export type CuerpoActivoActualizar = Esquemas['ActivoActualizar']
export type CambioMasivo = Esquemas['CambioMasivo']
export type CambioCamposMasivo = Esquemas['CambioCamposMasivo']
export type CambioEstadoCampo = Esquemas['CambioEstadoCampo']
export type CambioResponsable = Esquemas['CambioResponsable']
export type CuerpoConjuntoCrear = Esquemas['ConjuntoCrear']
export type CuerpoConjuntoActualizar = Esquemas['ConjuntoActualizar']
export type CuerpoAsignarTicket = Esquemas['AsignarTicket'] & { iniciar_atencion?: boolean }
export type CuerpoCambiarEstado = Esquemas['CambiarEstado']
export type CuerpoMensaje = Esquemas['MensajeCrear']
export type CuerpoAusenciaCrear = Esquemas['AusenciaCrear']
export type CuerpoCampanaCrear = Esquemas['CampanaCrear']
export type CuerpoCampanaActualizar = Esquemas['CampanaActualizar']
export type CuerpoImportarCampana = Esquemas['ImportarCampana']
export type CuerpoArticuloCrear = Esquemas['ArticuloCrear']
export type CuerpoArticuloActualizar = Esquemas['ArticuloActualizar']
export type CuerpoFeriado = Esquemas['Feriado']
export type CuerpoExportacion = Esquemas['ExportarSolicitud']
export type CuerpoAplicarPermisos = Esquemas['AplicarPermisosTecnico']
export type HorarioSemanal = Esquemas['HorarioSemanal']
export type CuerpoConfiguracion = Partial<{
  negocio: Esquemas['ConfigRespuesta']
  sla: Esquemas['ConfigSLA']
  ia: Esquemas['ConfigIA']
  notificaciones: Esquemas['ConfigNotificaciones']
}>
export type CuerpoConfigIA = Esquemas['ConfigIA']
export type CuerpoPerfilTecnico = Esquemas['TecnicoPerfilActualizar']
export type CuerpoPreguntaIA = Esquemas['PreguntaIA']
export type CuerpoValorar = Esquemas['ValorarArticulo']

/* ══ Tipos propios del dominio ═════════════════════════════ */

/** Envoltura de guardado: se usa al inventar el mismo patrón en toda la app. */
export type ConItems<T> = { items: T[] }

/** Campo del inventario con el estado que la persona le dio. */
export type EstadoCampo = 'completo' | 'pendiente' | 'no_aplica' | 'no_disponible'
