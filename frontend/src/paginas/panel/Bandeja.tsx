/**
 * Bandeja de tickets: la pantalla de trabajo del equipo TI.
 *
 * Vistas guardadas encima (las trae la API), filtros debajo y tabla con
 * columnas configurables. En móvil cada ticket es una tarjeta con lo esencial:
 * código, asunto, persona, estado y SLA.
 *
 * Los parámetros de la URL mandan sobre los filtros: así un enlace a
 * «Sin asignar» desde el resumen funciona, y el navegador permite recargar y
 * compartir la vista.
 */

import { useQueryClient } from '@tanstack/react-query'
import { AlertTriangle, ArrowUpDown, Bookmark, BookmarkPlus, Check, ChevronDown, Clock, Download, FileBarChart2, ChartNoAxesColumn, Flame, Inbox, ListChecks, Plus, RotateCw, SlidersHorizontal, TicketCheck, Trash2, UserCheck, UserMinus, UserRound, Wrench, X } from 'lucide-react'
import { useEffect, useMemo, useRef, useState } from 'react'
import { useLocation, useNavigate, useSearchParams } from 'react-router-dom'

import { api } from '../../api/cliente'
import { useCategoriasTicket, useOficinas, usePanelEquipo, useSugerenciasTickets, useTickets, useVistasGuardadas, useZonas } from '../../api/hooks'
import type { FiltrosTicket, TicketResumen, VistaGuardada } from '../../api/tipos'
import { EstadoBadge, PrioridadBadge, SlaBadge } from '../../componentes/dominio/Badge'
import { BarraProgreso } from '../../componentes/dominio/BarraProgreso'
import { DataTable, Paginacion, type ColumnaTabla } from '../../componentes/dominio/DataTable'
import { Button } from '../../componentes/base/Button'
import { Input } from '../../componentes/base/Campo'
import {
  SelectorEstadoTicketRico,
  SelectorOficinaRico,
  SelectorPeriodoRico,
  SelectorPrioridadRico,
  SelectorTecnicoRico,
  SelectorZonaRico,
} from '../../componentes/dominio/FiltrosRicos'
import { ConfirmDialog, DialogModal, PopoverSimple } from '../../componentes/base/Sobreposiciones'
import { EmptyState, ErrorState, PageHeader } from '../../componentes/base/Estructura'
import { AvatarTecnico } from '../../componentes/dominio/AvatarTecnico'
import { BuscadorTickets, FacetasTickets, PanelFiltroInline, TicketEnVistaRapida } from '../../componentes/dominio/ExploradorTickets'
import { CRITERIOS_TICKETS, CRITERIO_POR_CLAVE, REFERENCIAS_EXPLORADOR, claveScrollTickets, fechaCalendario, type RegresoExplorador } from '../../dominio/exploradorTickets'
import './Bandeja.css'
import { DescargasTickets } from '../../componentes/dominio/DescargasTickets'
import { EquipoTicket } from '../../componentes/dominio/EquipoTicket'
import { FechasTicket } from '../../componentes/dominio/FechasTicket'
import { IconoTipoEquipo } from '../../componentes/dominio/IconoTipoEquipo'
import { desdeHace, fechaCorta, fechaHora } from '../../dominio/formato'
import { tonoUrgenciaTicket } from '../../dominio/estados'
import { useAvisos } from '../../estado/useAvisos'
import { useSesion } from '../../estado/useSesion'
import { cn } from '../../lib/cn'
import { Ubicacion } from '../../componentes/dominio/Ubicacion'

/**
 * Vistas rápidas. La `clave` es lo que viaja en `?vista=` y también lo que
 * enlazan los indicadores del resumen, así que los dos caminos entran por la
 * misma puerta.
 *
 * La primera vista es la cola de trabajo: solo lo que sigue abierto. Antes se
 * llamaba «Todos» y no filtraba nada, así que un ticket recién resuelto se
 * quedaba en la lista de activos hasta que alguien lo cerraba de verdad. Lo ya
 * terminado vive en «Cerrados».
 *
 * `sin_asignar` y `criticos` no son filtros del cliente: se delegan en la API con
 * su parámetro `vista`, que es quien sabe si un ticket cuenta como crítico. El
 * resto se traduce a los filtros que `GET /api/tickets` acepta.
 */
const VISTAS_RAPIDAS: { clave: string; texto: string; filtros: Partial<FiltrosTicket> }[] = [
  { clave: 'abiertos', texto: 'Abiertos', filtros: { solo_abiertos: true } },
  { clave: 'sin_asignar', texto: 'Sin asignar', filtros: { vista: 'sin_asignar' } },
  { clave: 'sla_riesgo', texto: 'SLA en riesgo', filtros: { sla: 'riesgo' } },
  { clave: 'sla_vencido', texto: 'SLA vencido', filtros: { sla: 'vencido' } },
  { clave: 'mios', texto: 'Mis asignaciones', filtros: { solo_abiertos: true } },
  { clave: 'criticos', texto: 'Críticos', filtros: { vista: 'criticos' } },
  { clave: 'cerrados', texto: 'Cerrados', filtros: { vista: 'cerrados', estado: ['cerrado'] } },
  { clave: 'todos_estados', texto: 'Todos los tickets', filtros: {} },
  { clave: 'reportados_por_mi', texto: 'Reportados por mí', filtros: { vista: 'reportados_por_mi' } },
]

/** `todos` era la clave antigua de la vista por defecto; sigue significando lo mismo. */
const CLAVES_ANTIGUAS: Record<string, string> = { todos: 'abiertos' }

/**
 * Filtros que viven en la URL, con la forma en que se escriben y en que se leen.
 *
 * La lista es explícita a propósito: una vista guardada vuelve por la URL, así
 * que cualquier filtro que no esté aquí se guardaría pero al abrir la vista no
 * se aplicaría. `forma` y `lectura` no se pueden fundir en un solo sitio: una
 * misma clave se escribe de una manera y se lee de otra (`1`/`true`, fechas,
 * listas de estados).
 */
type FiltroUrl = {
  etiqueta?: string
  /** Convierte el valor guardado en lo que se escribe en la URL. */
  forma?: (valor: unknown) => string
  /** Lee la URL y devuelve el valor del filtro, o `null` si no está. */
  lectura?: (params: URLSearchParams) => string | string[] | boolean | null
}

type OrdenTicket = NonNullable<FiltrosTicket['orden']>

const ORDEN_POR_COLUMNA: Record<string, OrdenTicket> = {
  codigo: 'codigo',
  afectado_nombre: 'afectado',
  estado: 'estado',
  sla: 'sla',
  activo_nombre: 'equipo',
  tecnico_nombre: 'tecnico',
  creado_en: 'antiguedad',
  cerrado_en: 'cierre',
  actualizado_en: 'actualizacion',
}

const FILTROS_URL: Record<string, FiltroUrl> = {
  con_valoracion: { forma: valor => valor ? '1' : '', lectura: p => p.get('con_valoracion') === '1' ? true : null },
  origen: { lectura: (p) => p.getAll('origen') },
  orden: { lectura: (p) => Object.values(ORDEN_POR_COLUMNA).find(orden => orden === p.get('orden')) ?? null },
  estado: { lectura: (p) => p.getAll('estado') },
  prioridad: { lectura: (p) => p.getAll('prioridad') },
  zona_id: { lectura: (p) => p.getAll('zona_id') },
  oficina_id: { lectura: (p) => p.getAll('oficina_id') },
  tecnico_id: { lectura: (p) => p.getAll('tecnico_id') },
  cerrado_por_id: { lectura: (p) => p.getAll('cerrado_por_id') },
  activo_id: { lectura: (p) => p.getAll('activo_id') },
  afectado_id: { lectura: (p) => p.getAll('afectado_id') },
  reportante_id: { lectura: (p) => p.getAll('reportante_id') },
  tipo_activo: { lectura: (p) => p.get('tipo_activo') },
  sistema_afectado: { lectura: (p) => p.get('sistema_afectado') },
  conjunto_id: { lectura: (p) => p.getAll('conjunto_id') },
  fecha_por: { lectura: (p) => p.get('fecha_por') === 'cierre' ? 'cierre' : null },
  direccion: { lectura: (p) => p.get('direccion') === 'asc' ? 'asc' : null },
  sin_asignar: { forma: (valor) => valor ? '1' : '', lectura: (p) => p.get('sin_asignar') === '1' ? true : null },
  categoria: { lectura: (p) => p.getAll('categoria') },
  sla: { lectura: (p) => p.get('sla') },
  falla_fisica_confirmada: { forma: (valor) => valor ? '1' : '', lectura: (p) => p.get('falla_fisica_confirmada') === '1' ? true : null },
  fecha_desde: { lectura: (p) => p.get('fecha_desde') },
  ...Object.fromEntries(['creado_desde', 'creado_hasta', 'cierre_desde', 'cierre_hasta',
    'codigo_patrimonial', 'diagnostico', 'vinculacion', 'valoracion', 'historial_usuario_id', 'relacion_historial'].map(clave => [clave, {}])),
  ...Object.fromEntries(['participante_id', 'solucion_por_id', 'reporte_para', 'alcance']
    .map(clave => [clave, { lectura: (p: URLSearchParams) => p.getAll(clave) }])),
  fecha_hasta: { lectura: (p) => p.get('fecha_hasta') },
  // `solo_abiertos` se escribía como `1` y las vistas guardadas lo dejaban como
  // `true`; al releerlo no coincidía con nada y el filtro se perdía en silencio.
  solo_abiertos: {
    forma: (valor) => (valor ? '1' : ''),
    lectura: (p) => {
      const bruto = p.get('solo_abiertos')
      return bruto === null ? null : bruto === '1' || bruto === 'true'
    },
  },
}

/** Un filtro con valor no vacío. */
function conValor(valor: string | string[] | boolean | null | undefined): boolean {
  if (valor === null || valor === undefined || valor === '') return false
  if (Array.isArray(valor)) return valor.length > 0
  return true
}

/**
 * Reconstruye los filtros que la tabla entiende a partir de una vista rápida y
 * de los filtros guardados, con la misma regla que usa `filtrosGuardados`.
 *
 * Sirve para dos cosas: guardar la vista con lo que de verdad filtra, y decidir
 * después si lo que se está viendo es esa vista o ya se le cambió algo.
 */
function filtrosEffectivos(
  vista: string | null | undefined,
  guardados: Record<string, unknown>,
): Partial<FiltrosTicket> {
  const deVista = VISTAS_RAPIDAS.find((item) => item.clave === (vista ? CLAVES_ANTIGUAS[vista] ?? vista : vista))?.filtros ?? {}
  const sueltos: Record<string, unknown> = {}
  for (const nombre of Object.keys(FILTROS_URL)) {
    const valor = guardados[nombre]
    if (conValor(valor as string | string[] | boolean | null)) sueltos[nombre] = valor
  }
  return { ...deVista, ...sueltos }
}

/**
 * Huella de un conjunto de filtros, comparable entre dos momentos.
 *
 * No se compara con `JSON.stringify` a pelo porque el orden de las claves y de
 * las listas no significa nada: `estado=resuelto&estado=cerrado` y
 * `estado=cerrado&estado=resuelto` son la misma vista. Cada valor se ordena y
 * se recorre siempre en el mismo orden de claves.
 */
function huellaDe(filtros: Partial<FiltrosTicket>, textoBusqueda = ''): string {
  const partes: string[] = []
  for (const clave of Object.keys(filtros).sort()) {
    const valor = (filtros as Record<string, unknown>)[clave]
    if (!conValor(valor as string | string[] | boolean | null)) continue
    const lista = (Array.isArray(valor) ? valor : [valor]).map(String).sort()
    partes.push(`${clave}=${lista.join(',')}`)
  }
  if (textoBusqueda.trim()) partes.push(`texto=${textoBusqueda.trim()}`)
  return partes.join('&')
}

/**
 * Opciones de SLA. Solo se ofrecen las que la API filtra de verdad: el backend
 * entiende `riesgo`, `vencido` e `incumplido`. Antes la lista traía `ok`,
 * `por_vencer` y `en_pausa`, que el servidor ignoraba en silencio y devolvía la
 * cola completa.
 */
const LEYENDA = [
  { clave: 'peligro', texto: 'Abierto · Prioridad crítica', franja: 'h-3 w-1 rounded-full bg-destructive' },
  { clave: 'aviso', texto: 'Abierto · Prioridad alta', franja: 'h-3 w-1 rounded-full bg-warning' },
  { clave: 'abierto', texto: 'Abierto · Media o baja', franja: 'h-3 w-1 rounded-full bg-primary' },
  { clave: 'cerrado', texto: 'Cerrado', franja: 'h-3 w-1 rounded-full bg-slate-500' },
]

/**
 * Filtros que se pueden guardar en una vista, con la palabra que se le enseña a
 * la persona. El diálogo los lista con su valor actual, para que quede claro qué
 * se está guardando.
 */
/**
 * La celda de «Equipo»: el nombre arriba y debajo qué clase de equipo es.
 *
 * El nombre del equipo en el inventario importado ya lleva el tipo pegado al
 * final —«Computadora N°01 - CPU»— y el conjunto al que pertenece es su prefijo.
 * Antes se mostraba el nombre y debajo el conjunto: la misma línea dos veces, y
 * como la columna es estrecha el «- CPU» era justo lo que se cutraba, así que no
 * había forma de saber si lo que se veía era una CPU o una impresora.
 *
 * Aquí el tipo baja a su propia línea y, si ya estaba escrito al final del nombre,
 * se quita de ahí para no repetirlo. El conjunto solo aparece cuando aporta algo:
 * cuando no es el comienzo del nombre.
 */
function CeldaEquipo({
  ticket,
}: {
  ticket: { activo_id?: string | null; activo_nombre?: string | null; activo_tipo?: string | null; conjunto_id?: string | null; conjunto_nombre?: string | null }
}) {
  const nombre = ticket.activo_nombre?.trim() || ticket.conjunto_nombre?.trim()
    || (ticket.conjunto_id ? 'Computadora de escritorio' : ticket.activo_id ? 'Equipo vinculado' : '')
  const tipo = ticket.activo_tipo?.trim() || (ticket.conjunto_id && !ticket.activo_id ? 'PC de escritorio' : '')
  const conjunto = ticket.conjunto_nombre?.trim() || ''

  // «Computadora N°01 - CPU» con tipo CPU pasa a «Computadora N°01». Solo se toca
  // si el final coincide de verdad con el tipo: si el nombre dice otra cosa, se
  // deja intacto, porque ahí el guion forma parte del nombre y no del tipo.
  const limpio = tipo && nombre.toLowerCase().endsWith(`- ${tipo.toLowerCase()}`)
    ? nombre.slice(0, -(tipo.length + 2)).trim()
    : nombre

  const conjuntoAporta = Boolean(conjunto) && !limpio.toLowerCase().startsWith(conjunto.toLowerCase())
  const detalle = tipo || (conjuntoAporta ? conjunto : '')

  const iconoTipo = ticket.activo_tipo?.trim() || (ticket.conjunto_id ? 'Computadora' : undefined)

  return (
    <span className="flex min-w-0 items-center gap-2" title={nombre}>
      <span className="flex size-8 shrink-0 items-center justify-center rounded-[var(--radius-control)] bg-muted/80">
        <IconoTipoEquipo tipo={iconoTipo} tamano={17} />
      </span>
      <span className="block min-w-0 flex-1">
        <span className="block truncate font-medium text-foreground">{limpio || nombre}</span>
        {detalle ? (
          <span className="block truncate text-2xs text-muted-foreground">
            {detalle}
            {tipo && conjuntoAporta ? ` · ${conjunto}` : ''}
          </span>
        ) : null}
      </span>
    </span>
  )
}

function CeldaEquipoSinEquipo({ tipo }: { tipo?: string | null }) {
  return (
    <span className="flex min-w-0 items-center gap-2" title={tipo ? `Es un ${tipo}, sin identificar` : undefined}>
      <span className="flex size-8 shrink-0 items-center justify-center rounded-[var(--radius-control)] bg-muted/50 opacity-75">
        <IconoTipoEquipo tipo={tipo} tamano={16} />
      </span>
      <span className="block min-w-0 flex-1">
        <span className="block truncate font-medium text-foreground">{tipo ?? 'Sin equipo'}</span>
        <span className="block truncate text-2xs text-muted-foreground">
          {tipo ? 'Sin identificar' : 'No se eligió ninguno'}
        </span>
      </span>
    </span>
  )
}

export function Bandeja() {
  const sesion = useSesion()
  const avisos = useAvisos()
  const navegar = useNavigate()
  const ubicacion = useLocation()
  const foco = useRef<HTMLElement | null>(null)
  const restauracion = useRef<string | null>(null)
  const invalidar = useQueryClient()
  const [parametros, setParametros] = useSearchParams()

  const texto = parametros.get('texto') ?? ''
  const [editor, setEditor] = useState<{ clave: string | null } | null>(null)
  const [explorar, setExplorar] = useState(false)
  const [menuVistas, setMenuVistas] = useState(false)
  const [mostrarDescargas, setMostrarDescargas] = useState(false)
  const [menuGuardadas, setMenuGuardadas] = useState(false)
  const [ticketRapido, setTicketRapido] = useState<string>()
  const [guardandoVista, setGuardandoVista] = useState(false)
  const [vistaGuardada, setVistaGuardada] = useState(false)
  const [nombreVista, setNombreVista] = useState('')
  const [eliminandoVista, setEliminandoVista] = useState<string | null>(null)
  const [destacados, setDestacados] = useState<string[]>([])
  const [columnasVisibles, setColumnasVisibles] = useState<string[]>([])
  /** Columnas que trajo una vista guardada al abrirla; `null` si no hay. */
  const [columnasDeVista, setColumnasDeVista] = useState<string[] | null>(null)

  const pedida = parametros.get('vista') ?? 'todos_estados'
  let vistaActiva = CLAVES_ANTIGUAS[pedida] ??
    (VISTAS_RAPIDAS.some(item => item.clave === pedida) ? pedida : 'todos_estados')
  if (vistaActiva === 'todos_estados') {
    const estados = parametros.getAll('estado')
    if (estados.length && estados.every(estado => estado === 'cerrado' || estado === 'resuelto')) vistaActiva = 'cerrados'
    else if (['1', 'true'].includes(parametros.get('solo_abiertos') ?? '')) {
      const sla = parametros.get('sla')
      vistaActiva = sla === 'riesgo' ? 'sla_riesgo' : sla === 'vencido' ? 'sla_vencido' : 'abiertos'
    }
  }

  const filtrosGuardados = useMemo(() => {
    // Un filtro fijo tiene prioridad sobre la URL: es la definición de la vista

    // Antes esta función ignoraba `?vista=`, así que las pestañas y los enlaces
    // del resumen cambiaban la URL sin cambiar una sola fila de la tabla.
    const deVista = VISTAS_RAPIDAS.find((item) => item.clave === vistaActiva)?.filtros ?? {}

    const sueltos: Partial<FiltrosTicket> = {}
    for (const [clave, definicion] of Object.entries(FILTROS_URL)) {
      const valor = (definicion.lectura ?? ((p: URLSearchParams) => p.get(clave)))(parametros)
      if (conValor(valor)) (sueltos as Record<string, unknown>)[clave] = valor
    }

    // Lo explícito va después de la vista, así que un filtro puesto a mano gana;
    // los valores vacíos se descartan para no borrar lo que la vista trajo.
    const propios = vistaActiva === 'mios' ? sesion.usuario?.id : undefined
    return {
      ...deVista,
      ...sueltos,
      ...(propios ? { tecnico_id: propios, solo_abiertos: true, sin_asignar: undefined } : {}),
    }
  }, [vistaActiva, parametros, sesion.usuario?.id])

  const ordenActual = filtrosGuardados.orden ?? 'antiguedad'
  const direccionActual = parametros.get('direccion') === 'asc' ? 'asc' : 'desc'
  const columnaOrdenada = Object.keys(ORDEN_POR_COLUMNA).find(clave => ORDEN_POR_COLUMNA[clave] === ordenActual)
  const ordenTabla = columnaOrdenada ? [{ id: columnaOrdenada, desc: direccionActual === 'desc' }] : []

  function cambiarOrden(orden: OrdenTicket, direccion: 'asc' | 'desc') {
    const nuevos = new URLSearchParams(parametros)
    if (orden === 'antiguedad') nuevos.delete('orden')
    else nuevos.set('orden', orden)
    if (direccion === 'asc') nuevos.set('direccion', 'asc')
    else nuevos.delete('direccion')
    nuevos.set('pagina', '1')
    setParametros(nuevos)
  }

  const filtros = useMemo<FiltrosTicket>(() => {
    const pagina = Number(parametros.get('pagina') ?? 1)
    return {
      ...filtrosGuardados, texto: texto.trim() || undefined,
      pagina: Number.isInteger(pagina) && pagina >= 1 && pagina <= 2_147_483_647 ? pagina : 1,
      por_pagina: 20, incluir_resumen: true, orden: ordenActual, direccion: direccionActual,
    }
  }, [texto, filtrosGuardados, parametros, ordenActual, direccionActual])

  const tickets = useTickets(filtros, true, false)
  // Las tarjetas miden el mismo ámbito, sin las condiciones que introduce la vista rápida.
  const filtrosAmbito = {
    ...filtros, pagina: 1, solo_conteo: true, solo_abiertos: undefined, vista: undefined,
    estado: undefined,
    tecnico_id: vistaActiva === 'mios' ? undefined : filtros.tecnico_id,
    sla: parametros.get('sla') || undefined,
  }
  const consultaAmbito = useTickets(filtrosAmbito, vistaActiva !== 'todos_estados' || Boolean(filtros.estado || filtros.solo_abiertos), false)
  const conteos = consultaAmbito.data?.resumen ??
    (vistaActiva === 'todos_estados' && !filtros.estado && !filtros.solo_abiertos ? tickets.data?.resumen : undefined)
  const zonas = useZonas()
  const zonaUnica = parametros.getAll('zona_id').length === 1 ? parametros.get('zona_id') ?? undefined : undefined
  const oficinas = useOficinas(zonaUnica ? { zona_id: zonaUnica } : {})
  const equipoTi = usePanelEquipo()
  const referencias = [...new Set(REFERENCIAS_EXPLORADOR.flatMap(clave => parametros.getAll(clave)))]
    .filter(valor => /^[\da-f]{24}$/i.test(valor)).slice(0, 60)
  const etiquetas = useSugerenciasTickets({ ids: referencias }, Boolean(referencias.length))
  const categorias = useCategoriasTicket(Boolean(editor && editor.clave === 'categoria'))
  const guardadas = useVistasGuardadas()

  useEffect(() => {
    document.title = 'Bandeja de tickets · Mesa de Ayuda TI'
  }, [])

  function aplicarFiltros(cambios: Record<string, string[]>) {
    // El buscador puede recibir otra acción antes de que React termine de
    // renderizar los filtros que ya quedaron escritos en la URL.
    const nuevos = new URLSearchParams(window.location.search)
    for (const [clave, valores] of Object.entries(cambios)) {
      nuevos.delete(clave)
      valores.filter(Boolean).forEach(valor => nuevos.append(clave, valor))
    }
    if (!nuevos.has('historial_usuario_id')) nuevos.delete('relacion_historial')
    const legado = nuevos.get('fecha_por') === 'cierre' ? 'cierre_' : 'creado_'
    if (Object.keys(cambios).some(campo => campo.startsWith(legado))) {
      nuevos.delete('fecha_por')
      nuevos.delete('fecha_desde')
      nuevos.delete('fecha_hasta')
    }
    if (cambios.estado?.length) {
      nuevos.set('vista', 'todos_estados')
      nuevos.delete('solo_abiertos')
    }
    if (cambios.tecnico_id?.length) {
      nuevos.delete('sin_asignar')
      if (vistaActiva === 'sin_asignar' || vistaActiva === 'mios') nuevos.set('vista', 'todos_estados')
    }
    if (cambios.sin_asignar?.length) nuevos.delete('tecnico_id')
    if (cambios.valoracion?.length) nuevos.delete('con_valoracion')
    if (cambios.con_valoracion?.length) nuevos.delete('valoracion')
    nuevos.set('pagina', '1')
    setParametros(nuevos, { preventScrollReset: true })
    setColumnasDeVista(null)
  }

  function seleccionar(clave: string, valor: string) {
    const anteriores = CRITERIO_POR_CLAVE[clave]?.multiple ? new URLSearchParams(window.location.search).getAll(clave) : []
    aplicarFiltros({ [clave]: [...new Set([...anteriores, valor])].slice(0, 20) })
  }

  function guardarFoco() {
    foco.current = document.activeElement instanceof HTMLElement ? document.activeElement : null
  }

  function abrirEditor(clave: string | null) {
    const destino = clave ?? '__mas__'
    setEditor(actual => (actual?.clave === destino ? null : { clave: destino }))
  }

  function restaurarFoco() { foco.current?.focus({ preventScroll: true }) }

  function verRapido(id: string) {
    guardarFoco()
    setTicketRapido(id)
  }

  function limpiar() {
    const nuevos = new URLSearchParams()
    if (vistaActiva !== 'todos_estados') nuevos.set('vista', vistaActiva)
    setParametros(nuevos, { preventScrollReset: true })
    setColumnasDeVista(null)
    window.scrollTo({ top: 0, behavior: 'smooth' })
  }

  function regreso(): RegresoExplorador {
    const posicion = window.scrollY
    try { sessionStorage.setItem(claveScrollTickets(ubicacion.key), String(posicion)) } catch { /* Modo privado. */ }
    return { url: ubicacion.pathname + ubicacion.search, posicion }
  }

  useEffect(() => {
    if (!tickets.data || restauracion.current === ubicacion.key) return
    let posicion = (ubicacion.state as { posicionTickets?: number } | null)?.posicionTickets
    try {
      const previa = sessionStorage.getItem(claveScrollTickets(ubicacion.key))
      if (posicion === undefined && previa !== null) posicion = Number(previa)
      sessionStorage.removeItem(claveScrollTickets(ubicacion.key))
    } catch { /* Modo privado. */ }
    if (posicion === undefined) return
    const id = window.requestAnimationFrame(() => {
      restauracion.current = ubicacion.key
      window.scrollTo(0, posicion)
    })
    return () => window.cancelAnimationFrame(id)
  }, [tickets.data, ubicacion.key, ubicacion.state])

  const irPagina = (pagina: number) => {
    const nuevos = new URLSearchParams(parametros)
    nuevos.set('pagina', String(pagina))
    setParametros(nuevos)
  }

  const refrescar = async () => {
    await invalidar.invalidateQueries({ queryKey: ['tickets'] })
    setDestacados(tickets.data?.items.map((ticket) => ticket.id) ?? [])
    window.setTimeout(() => setDestacados([]), 2000)
  }

  const columnas: ColumnaTabla<TicketResumen>[] = useMemo(
    () => [
      {
        accessorKey: 'codigo',
        header: 'Ticket',
        meta: { ancho: '17%' },
        cell: ({ row }) => (
          <span className="block min-w-0">
            <span className="inline-block font-mono text-xs font-bold tracking-tight text-primary-strong">{row.original.codigo}</span>
            <span className="mt-0.5 line-clamp-2 text-sm font-medium text-foreground" title={row.original.asunto}>{row.original.asunto}</span>
          </span>
        ),
      },
      {
        accessorKey: 'afectado_nombre',
        header: 'Afectado',
        // Sin recorte, por lo mismo que el estado: aquí viven insignias de zona y
        // de oficina, y recortadas se partían a media palabra. El nombre largo de
        // verdad se recorta con puntos suspensivos, que es lo único que funciona
        // con texto.
        meta: { celdaLibre: true, ancho: '12%' },
        cell: ({ row }) => (
          <span className="block min-w-0">
            <span className="flex min-w-0 items-center gap-1.5">
              {row.original.reporte_para !== 'oficina' && row.original.afectado_id ? <AvatarTecnico id={row.original.afectado_id} nombre={row.original.afectado_nombre || 'Persona'} tieneFoto={row.original.afectado_tiene_foto} tamano="sm" /> : null}
              <span className="min-w-0 line-clamp-2 break-words">{row.original.reporte_para === 'oficina' ? 'Reporte de oficina' : row.original.afectado_nombre}</span>
            </span>
            {/* Oficina con su raya y debajo la pastilla de zona, siempre en ese
                orden y siempre en dos líneas. Antes el reparto dependía del hueco
                que dejaba la columna de estado, y la misma celda se leía de una
                manera en «Cerrados» y de otra en «Abiertos». */}
            <Ubicacion
              zonaId={row.original.zona_id}
              zonaNombre={row.original.zona_nombre}
              colorIndice={zonas.data?.items.find((zona) => zona.id === row.original.zona_id)?.color_indice}
              oficinaId={row.original.oficina_id}
              oficinaNombre={row.original.oficina_nombre}
            />
          </span>
        ),
      },
      {
        accessorKey: 'estado',
        /*
          Estado y prioridad van en la misma casilla, así que la cabecera explica
          qué es cada pastilla y cada pastilla se explica al pasar el ratón. Antes
          eran dos círculos de colores sin rótulo: no se sabía cuál era cuál, y
          encima «Resuelto» y «Cerrado» son dos finales parecidos, lo que hace
          todavía más difícil leerlos de un vistazo.
        */
        header: () => (
          <span title="El estado dice en qué situación está el caso; la prioridad, cuánta urgencia tiene.">
            Estado y prioridad
          </span>
        ),
        // Sin recorte: una insignia no puede encogerse, y con la celda recortada
        // aparecía partida por la mitad, con el borde redondeado cortado. Aquí las
        // dos ocupan las líneas que necesiten y siempre se leen enteras.
        // El ancho está declarado porque «Estado y prioridad» es el título más
        // largo de la tabla: con menos de 190 px se partía en dos líneas en una
        // vista y no en la otra, y el encabezado quedaba descuadrado.
        meta: { celdaLibre: true, ancho: '15%' },
        cell: ({ row }) => (
          <span className="flex flex-col items-start gap-1.5">
            <EstadoBadge estado={row.original.estado} tamano="sm" />
            <PrioridadBadge prioridad={row.original.prioridad} tamano="sm" />
          </span>
        ),
      },
      {
        id: 'sla',
        accessorFn: ticket => {
          const minutos = ticket.sla?.activo === false ? ticket.sla.minutos_transcurridos : ticket.sla?.minutos_restantes
          return typeof minutos === 'number' ? minutos : undefined
        },
        header: 'SLA',
        sortUndefined: 'last',
        sortDescFirst: false,
        meta: { celdaLibre: true, ancho: '17%' },
        cell: ({ row }) => row.original.sla ? <span className="block min-w-0 space-y-1">
          <SlaBadge estado={row.original.sla.estado} minutos={row.original.sla.minutos_restantes} minutosTranscurridos={row.original.sla.minutos_transcurridos} activo={row.original.sla.activo} modo={row.original.sla.modo} tamano="sm" />
          <BarraProgreso etiqueta={row.original.sla.activo ? 'Parte del tiempo permitido ya usada' : 'Tiempo de trabajo que se tardó, sobre el que tenía'} valor={row.original.sla.progreso} tono={row.original.sla.activo ? 'carga' : 'neutro'} rotuloVisible={false} />
        </span> : <span className="text-sm text-muted-foreground">—</span>,
      },
      {
        id: 'activo_nombre',
        accessorFn: ticket => ticket.activo_nombre || ticket.conjunto_nombre || '',
        header: 'Equipo',
        // `celdaLibre` porque aquí solo hay texto, y el envoltorio que recorta en
        // una línea impedía que la columna encogiera a su ancho declarado: el
        // navegador la ensanchaba al contenido y el ancho depended de qué
        // equipos hubiera en cada vista. Sin el recorte la celda sí baja al ancho
        // declarado, y el nombre se corta con `line-clamp-1` por dentro.
        // 15 % porque el nombre del equipo es lo más largo de la fila después del
        // asunto: «Computadora N°01» no cabía en 13 % y se partía en dos líneas,
        // lo que descuadraba el alto de todas las filas de la tabla.
        meta: { celdaLibre: true, ancho: '15%' },
        // Sin esta columna el historial no decía qué equipo se reparó, que es
        // justo lo que se busca al revisar casos ya cerrados.
        cell: ({ row }) =>
          row.original.activo_id || row.original.conjunto_id || row.original.activo_nombre || row.original.conjunto_nombre ? (
            <CeldaEquipo ticket={row.original} />
          ) : (
            <CeldaEquipoSinEquipo tipo={row.original.activo_tipo} />
          ),
      },
      {
        accessorKey: 'tecnico_nombre',
        header: 'Técnico',
        meta: { celdaLibre: true, ancho: '12%' },
        cell: ({ row }) =>
          row.original.tecnico_nombre ? (
            <span className="flex min-w-0 items-center gap-1.5">
              {row.original.tecnico_id ? <AvatarTecnico id={row.original.tecnico_id} nombre={row.original.tecnico_nombre} tieneFoto={row.original.tecnico_tiene_foto} tamano="sm" /> : null}
              <Wrench size={12} className="shrink-0 text-primary" aria-hidden />
              <span className="truncate font-medium text-foreground">{row.original.tecnico_nombre}</span>
            </span>
          ) : (
            <span className="inline-flex items-center gap-1 rounded-full border border-warning-borde bg-warning-soft px-2.5 py-0.5 text-xs font-semibold text-warning-strong">
              <UserMinus size={12} className="shrink-0" aria-hidden />
              <span>Sin asignar</span>
            </span>
          ),
      },
      {
        accessorKey: 'creado_en',
        header: 'Creado',
        cell: ({ row }) => <span className="cifra text-xs font-medium text-foreground">{fechaHora(row.original.creado_en)}</span>,
      },
      {
        accessorKey: 'cerrado_en',
        header: 'Cierre y tiempo',
        meta: { celdaLibre: true },
        cell: ({ row }) => <FechasTicket ticket={row.original} soloCierre />,
      },
      {
        accessorKey: 'actualizado_en',
        header: 'Actualizado',
        // 13 % para que el contenido («hace 15 horas», que no se parte nunca) quepa
        // sin barra horizontal. Los siete porcentajes suman 100: por eso las
        // columnas salen exactamente iguales en las tres vistas y en cualquier
        // ancho de pantalla.
        meta: { ancho: '13%' },
        cell: ({ row }) => <span className="text-sm whitespace-nowrap">{desdeHace(row.original.actualizado_en)}</span>,
      },
    ],
    [zonas.data],
  )

  /**
   * Qué se guarda en una vista, en palabras y con los valores reales de ahora.
   * El diálogo la muestra antes de guardar: si no se dice qué incluye, el botón
   * parece no filtrar nada porque no se sabe qué se está guardando.
   */
  const chips = CRITERIOS_TICKETS.flatMap(criterio => {
    const valores = criterio.fechas ? criterio.fechas.flatMap(clave => parametros.getAll(clave)) : parametros.getAll(criterio.clave)
    const fechaLegada = criterio.fechas && (parametros.get('fecha_por') === 'cierre' ? criterio.clave === 'cierre' : criterio.clave === 'creacion')
    const visibles = valores.length ? valores : fechaLegada ? ['fecha_desde', 'fecha_hasta'].flatMap(clave => parametros.getAll(clave)) : []
    if (!visibles.length) return []
    const nombre = visibles.map(valor => criterio.fechas ? fechaCorta(valor)
      : criterio.opciones?.find(opcion => opcion.valor === valor)?.etiqueta
      ?? etiquetas.data?.items.find(item => item.id === valor)?.nombre
      ?? (valor === '__sin_categoria__' ? 'Sin clasificar' : /^[\da-f]{24}$/i.test(valor) ? `Ref. ${valor.slice(-6).toUpperCase()}` : valor),
    ).join(criterio.fechas ? ' – ' : ' o ')
    return [{ clave: criterio.clave, titulo: criterio.etiqueta, nombre, campos: criterio.fechas ?? [criterio.clave] }]
  })
  if (parametros.get('solo_abiertos') === '1' || parametros.get('solo_abiertos') === 'true') {
    chips.push({ clave: 'solo_abiertos', titulo: 'Estado', nombre: 'Solo abiertos', campos: ['solo_abiertos'] })
  }
  const partesDeLaVista = [
    VISTAS_RAPIDAS.find(item => item.clave === vistaActiva)?.texto,
    ...(texto ? [`Búsqueda «${texto}»`] : []),
    ...chips.map(chip => `${chip.titulo} · ${chip.nombre}`),
  ].filter(Boolean)

  /**
   * Abre una vista guardada.
   *
   * Todo lo que la vista guardó vuelve por la URL, que es la fuente de la tabla.
   * Antes se perdían tres cosas y por eso el botón «parecía que no hacía nada»:
   *
   * 1. La vista rápida de la que se guardó (`sin_asignar`, `criticos`,
   *    `cerrados`): se guardaba en el campo `vista` del registro y al abrirla no
   *    se leía, así que la cola volvía a la de por defecto.
   * 2. Las listas de valores: un `estado: ['cerrado']` se volcaba con
    *    `String(...)` y quedaba una lista de valores mogida en un solo parametro, que
    *    no corresponde a ningun estado.
   * 3. El texto buscado, que quedaba solo en el registro.
   *
   * Además se invalidan los tickets: si el filtro resultante es el mismo que ya
   * se está viendo, la consulta no se vuelve a lanzar y la tabla no se mueve.
   */
  const aplicarVista = async (vista: VistaGuardada) => {
    const guardados = (vista.filtros ?? {}) as Record<string, unknown>
    const nuevos = new URLSearchParams()

    // 1. La vista rápida, que es un filtro en sí misma
    const guardada = typeof guardados.vista === 'string' ? guardados.vista : (vista.vista ?? '')
    const clave = CLAVES_ANTIGUAS[guardada] ?? guardada
    if (VISTAS_RAPIDAS.some((item) => item.clave === clave)) nuevos.set('vista', clave)

    // 2. Los filtros de la lista, cada valor por separado
    for (const [nombre, definicion] of Object.entries(FILTROS_URL)) {
      const valor = guardados[nombre]
      if (!conValor(valor as string | string[] | boolean | null)) continue
      for (const elemento of Array.isArray(valor) ? valor : [valor]) {
        const escrito = definicion.forma ? definicion.forma(elemento) : String(elemento)
        if (escrito) nuevos.append(nombre, escrito)
      }
    }
    if (clave === 'mios') nuevos.delete('tecnico_id')
    nuevos.set('pagina', '1')

    // 3. El texto de la búsqueda
    const textoGuardado = typeof guardados.texto === 'string' ? guardados.texto : ''

    if (textoGuardado) nuevos.set('texto', textoGuardado)
    setParametros(nuevos)

    // Las columnas que guardó la vista; si no trajo, manda la preferencia
    const propias = Array.isArray(vista.columnas)
      ? vista.columnas.filter((columna): columna is string => typeof columna === 'string')
      : []
    setColumnasDeVista(propias.length ? propias : null)

    await invalidar.invalidateQueries({ queryKey: ['tickets'] })
    avisos.aviso(`Vista «${vista.nombre}» aplicada.`)
  }

  const guardarVista = async () => {
    setGuardandoVista(true)
    try {
      // Se guardan solo los filtros que la tabla entiende, y se toman de
      // `filtrosGuardados` (lo que hay en la URL) en vez de `filtros` (que ya
      // trae la página y el tamaño): lo que se guarda es lo que filtra.
      const aGuardar: Record<string, unknown> = { vista: vistaActiva }
      for (const [clave, definicion] of Object.entries(FILTROS_URL)) {
        if (clave === 'tecnico_id' && vistaActiva === 'mios') continue
        const valor = definicion.lectura ? definicion.lectura(parametros) : parametros.get(clave)
        if (!conValor(valor as string | string[] | boolean | null)) continue
        aGuardar[clave] = valor
      }
      if (texto.trim()) aGuardar.texto = texto.trim()

      await api.crear('/vistas-guardadas', {
        nombre: nombreVista.trim(),
        vista: vistaActiva,
        filtros: aGuardar,
        columnas: columnasVisibles.length ? columnasVisibles : null,
        compartida: sesion.puede('vistas.compartidas'),
      })
      avisos.exito(
        'Vista guardada',
        partesDeLaVista.length
          ? `«${nombreVista.trim()}» guarda: ${partesDeLaVista.join(' · ')}.`
          : `«${nombreVista.trim()}» guarda la cola tal como está ahora, sin filtros.`,
      )
      setVistaGuardada(false)
      setNombreVista('')
      await guardadas.refetch()
    } catch (fallo) {
      avisos.desdeError(fallo)
    } finally {
      setGuardandoVista(false)
    }
  }

  const borrarVista = async (id: string) => {
    try {
      await api.borrar(`/vistas-guardadas/${id}`)
      setEliminandoVista(null)
      await guardadas.refetch()
      avisos.exito('Vista eliminada')
    } catch (fallo) {
      avisos.desdeError(fallo)
    }
  }

  const hayFiltros = Boolean(texto || chips.length || parametros.has('orden') || parametros.has('direccion'))

  /**
   * Huella de lo que se está viendo ahora, y de cada vista guardada.
   *
   * La vista guardada que coincide se pinta distinta: es la forma de saber, de
   * un vistazo, por qué la tabla muestra lo que muestra. Y en cuanto se cambia
   * cualquier filtro a mano deja de coincidir y se apaga, porque ya no es esa
   * vista la que manda.
   */
  function cambiarVista(clave: string) {
    const nuevos = new URLSearchParams(parametros)
    nuevos.set('vista', clave)
    nuevos.delete('estado')
    nuevos.delete('solo_abiertos')
    if (clave === 'abiertos' || clave === 'mios' || clave === 'sin_asignar' || clave === 'criticos' || clave.startsWith('sla_')) {
      for (const campo of ['cerrado_por_id', 'cierre_desde', 'cierre_hasta', 'valoracion', 'con_valoracion']) nuevos.delete(campo)
      if (nuevos.get('fecha_por') === 'cierre') {
        for (const campo of ['fecha_por', 'fecha_desde', 'fecha_hasta']) nuevos.delete(campo)
      }
      if (nuevos.get('sla') === 'incumplido') nuevos.delete('sla')
      if (clave.startsWith('sla_')) nuevos.delete('sla')
    }
    if (clave === 'cerrados' && ['en_tiempo', 'riesgo', 'vencido'].includes(nuevos.get('sla') ?? '')) nuevos.delete('sla')
    nuevos.delete('pagina')
    if (clave === 'mios' || clave === 'sin_asignar') {
      nuevos.delete('tecnico_id')
      nuevos.delete('sin_asignar')
    }
    setParametros(nuevos, { preventScrollReset: true })
    setMenuVistas(false)
    setColumnasDeVista(null)
  }

  const huellaActual = useMemo(() => huellaDe(filtrosGuardados, texto), [filtrosGuardados, texto])

  const vistaAplicada = useMemo(() => {
    const candidatas: string[] = []
    for (const item of guardadas.data?.items ?? []) {
      const guardados = (item.filtros ?? {}) as Record<string, unknown>
      const textoGuardado = typeof guardados.texto === 'string' ? guardados.texto : ''
      const clave = item.vista ?? (typeof guardados.vista === 'string' ? guardados.vista : undefined)
      const candidatos = filtrosEffectivos(clave, guardados)
      if (clave === 'mios') {
        candidatos.tecnico_id = sesion.usuario?.id
        candidatos.solo_abiertos = true
      }
      if (huellaDe(candidatos, textoGuardado) === huellaActual) {
        candidatas.push(item.id)
      }
    }
    return candidatas
  }, [guardadas.data, huellaActual, sesion.usuario?.id])

  const secundarias = VISTAS_RAPIDAS.filter(item => !['todos_estados', 'abiertos', 'cerrados', 'mios'].includes(item.clave))
  const nombreVistaActiva = VISTAS_RAPIDAS.find(vista => vista.clave === vistaActiva)?.texto ?? 'Tickets'
  const puedeDescargar = vistaActiva === 'cerrados' && sesion.puede('exportar')
  const enlaceReportes = useMemo(() => {
    const p = new URLSearchParams()
    p.set('tipo', 'tickets')
    const estadoUrl = parametros.get('estado')
    if (estadoUrl) p.set('estado', estadoUrl)
    else if (vistaActiva === 'abiertos') p.set('estado', 'abiertos')
    else if (vistaActiva === 'cerrados') p.set('estado', 'cerrado')
    if (parametros.get('prioridad')) p.set('prioridad', parametros.get('prioridad')!)
    if (parametros.get('categoria')) p.set('categoria', parametros.get('categoria')!)
    if (parametros.get('zona_id')) p.set('zona_id', parametros.get('zona_id')!)
    if (parametros.get('oficina_id')) p.set('oficina_id', parametros.get('oficina_id')!)
    if (parametros.get('conjunto_id')) p.set('conjunto_id', parametros.get('conjunto_id')!)
    if (parametros.get('activo_id')) p.set('activo_id', parametros.get('activo_id')!)
    if (parametros.get('afectado_id')) p.set('usuario_id', parametros.get('afectado_id')!)
    if (parametros.get('sin_asignar') || vistaActiva === 'sin_asignar') p.set('tecnico_id', 'sin_asignar')
    else if (parametros.get('tecnico_id')) p.set('tecnico_id', parametros.get('tecnico_id')!)
    else if (vistaActiva === 'mios' && sesion.usuario?.id) p.set('tecnico_id', sesion.usuario.id)
    if (parametros.get('sla')) p.set('sla', parametros.get('sla')!)
    if (parametros.get('falla_fisica_confirmada')) p.set('falla_fisica_confirmada', '1')
    if (parametros.get('alcance')) p.set('alcance', parametros.get('alcance')!)
    if (parametros.get('tipo_activo')) p.set('tipo_activo', parametros.get('tipo_activo')!)
    if (parametros.get('sistema_afectado')) p.set('sistema_afectado', parametros.get('sistema_afectado')!)
    if (parametros.get('origen')) p.set('origen', parametros.get('origen')!)
    if (parametros.get('diagnostico')) p.set('diagnostico', parametros.get('diagnostico')!)
    if (parametros.get('con_valoracion')) p.set('con_valoracion', '1')
    const fechaDesde = parametros.get('fecha_desde') || parametros.get('cerrado_desde')
    const fechaHasta = parametros.get('fecha_hasta') || parametros.get('cerrado_hasta')
    if (fechaDesde) p.set('desde', fechaDesde)
    if (fechaHasta) p.set('hasta', fechaHasta)
    if (parametros.get('cerrado_desde') || parametros.get('cerrado_hasta')) p.set('fecha_por', 'cierre')
    return `/panel/reportes?${p.toString()}`
  }, [parametros, vistaActiva, sesion.usuario?.id])

  return (
    <div className="explorador-tickets min-w-0 space-y-3">
      <PageHeader titulo="Gestión de tickets"
        acciones={<>
          {sesion.puede('exportar') ? (
            <Button variante="secundario" icono={<FileBarChart2 size={16} aria-hidden />} onClick={() => navegar(enlaceReportes)}>
              Abrir en Reportes
            </Button>
          ) : null}
          {puedeDescargar ? <Button icono={<Download size={16} aria-hidden />}
            onClick={() => { guardarFoco(); setMostrarDescargas(true) }}>Descargas</Button> : null}
          <Button variante="secundario" icono={<RotateCw size={16} aria-hidden />} onClick={() => void refrescar()}>Actualizar</Button>
          <Button variante="destacado" icono={<Plus size={16} aria-hidden />} onClick={() => navegar('/panel/tickets/nuevo')}>Registrar ticket</Button>
        </>} />
      <div role="group" aria-label="Tickets con los filtros aplicados" className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        {([
          ['todos_estados', 'Total de tickets', conteos?.tickets_total, ListChecks, 'explorador-kpi-total', 'Todos los registros'],
          ['abiertos', 'Abiertos', conteos?.tickets_abiertos, Inbox, 'explorador-kpi-abiertos', 'En atención o espera'],
          ['cerrados', 'Cerrados', conteos?.tickets_cerrados, TicketCheck, 'explorador-kpi-cerrados', 'Resueltos y cerrados'],
        ] as const).map(([clave, etiqueta, cantidad, Icono, claseTono, subtitulo]) => (
          <button key={clave} type="button" aria-pressed={vistaActiva === clave} aria-label={etiqueta}
            aria-describedby={`cantidad-vista-${clave}`}
            className={`explorador-kpi-card ${claseTono}`}
            onClick={() => cambiarVista(clave)}>
            <span className="flex w-full items-center justify-between gap-2">
              <span className="flex min-w-0 items-center gap-2.5">
                <span className="explorador-kpi-icono">
                  <Icono size={18} aria-hidden strokeWidth={2.2} />
                </span>
                <span className="explorador-kpi-etiqueta truncate text-sm font-bold">{etiqueta}</span>
              </span>
              {vistaActiva === clave ? (
                <span className="explorador-kpi-activo-tag shrink-0">
                  <Check size={12} aria-hidden /> Activa
                </span>
              ) : null}
            </span>
            <span className="flex items-center gap-2">
              <strong id={`cantidad-vista-${clave}`} data-cantidad className="explorador-kpi-valor cifra text-[2rem] leading-none font-extrabold tracking-tight">
                {cantidad?.toLocaleString('es-PE') ?? '—'}
              </strong>
              <span className="explorador-kpi-etiqueta text-xs opacity-75">· {subtitulo}</span>
            </span>
          </button>
        ))}
      </div>

      <section aria-label="Consulta de tickets" className="explorador-tickets__herramientas space-y-3">
        {/* Fila 1: Buscador principal + Vistas rápidas alineadas */}
        <div className="flex flex-col gap-2 lg:flex-row lg:items-center">
          <div className="min-w-0 flex-1">
            <BuscadorTickets texto={texto} parametros={parametros} buscar={valor => aplicarFiltros({ texto: valor ? [valor] : [] })}
              seleccionar={seleccionar} verTicket={verRapido} />
          </div>
          <div className="flex flex-wrap items-center gap-1.5 lg:shrink-0">
            <button type="button" aria-pressed={vistaActiva === 'mios'} data-activo={vistaActiva === 'mios' || undefined}
              className="explorador-filtro-btn"
              onClick={() => cambiarVista('mios')}>
              <UserCheck size={14} className="text-ai" aria-hidden /> Mis asignaciones
            </button>
            <PopoverSimple abierto={menuVistas} alCambiar={setMenuVistas} alineado="end" ancho="w-64"
              disparador={
                <button type="button" className="explorador-filtro-btn"
                  data-activo={secundarias.some(s => s.clave === vistaActiva) || undefined}>
                  <span>Más vistas</span>
                  <ChevronDown size={14} className="text-muted-foreground" aria-hidden />
                </button>
              }
              contenido={
                <div className="space-y-1.5">
                  <p className="border-b border-border/70 px-2 pb-1.5 text-[11px] font-bold uppercase tracking-wider text-muted-foreground">
                    Vistas rápidas
                  </p>
                  <ul className="space-y-0.5">{secundarias.map(item => {
                    const activa = vistaActiva === item.clave
                    const visual = {
                      sin_asignar: { Icono: UserMinus, color: '#D97706' },
                      sla_riesgo: { Icono: Clock, color: '#D97706' },
                      sla_vencido: { Icono: AlertTriangle, color: '#DC2626' },
                      criticos: { Icono: Flame, color: '#DC2626' },
                      reportados_por_mi: { Icono: UserRound, color: '#2563EB' },
                    }[item.clave] ?? { Icono: Inbox, color: '#2563EB' }
                    const IconoVista = visual.Icono
                    return (
                      <li key={item.clave}>
                        <button type="button" aria-pressed={activa}
                          className={cn(
                            'flex w-full items-center justify-between gap-2.5 rounded-[var(--radius-control)] px-2 py-1.5 text-left text-xs transition-colors',
                            activa
                              ? 'bg-primary-soft font-semibold text-primary-strong'
                              : 'font-medium text-foreground hover:bg-muted',
                          )}
                          onClick={() => cambiarVista(item.clave)}>
                          <span className="flex min-w-0 items-center gap-2">
                            <span
                              className="grid size-6 shrink-0 place-items-center rounded-full"
                              style={{ backgroundColor: `color-mix(in srgb, ${visual.color} 18%, transparent)`, color: visual.color }}
                              aria-hidden
                            >
                              <IconoVista size={12} />
                            </span>
                            <span className="truncate">{item.texto}</span>
                          </span>
                          {activa ? <Check size={13} className="shrink-0 text-primary-strong" aria-hidden /> : null}
                        </button>
                      </li>
                    )
                  })}</ul>
                </div>
              } />
            <PopoverSimple abierto={menuGuardadas} alCambiar={setMenuGuardadas} alineado="end" ancho="w-72"
              disparador={
                <button type="button" className="explorador-filtro-btn"
                  data-activo={vistaAplicada.length > 0 || undefined}>
                  <Bookmark size={14} className="text-warning" aria-hidden />
                  <span>Vistas guardadas</span>
                  {guardadas.data?.items.length ? (
                    <span className="cifra rounded-full bg-muted px-1.5 py-0.2 text-[11px] font-bold text-muted-foreground">
                      {guardadas.data.items.length}
                    </span>
                  ) : null}
                </button>
              }
              contenido={
                <div className="space-y-2.5">
                  <div className="flex items-center justify-between gap-2 border-b border-border pb-2">
                    <span className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-muted-foreground">
                      <Bookmark size={13} className="text-warning" aria-hidden />
                      Vistas guardadas
                    </span>
                    <span className="cifra rounded-full bg-muted px-2 py-0.5 text-[11px] font-semibold text-muted-foreground">
                      {guardadas.data?.items.length ?? 0}
                    </span>
                  </div>

                  {guardadas.data?.items.length ? (
                    <ul className="max-h-60 space-y-1 overflow-y-auto pr-0.5">
                      {guardadas.data.items.map(item => {
                        const activa = vistaAplicada.includes(item.id)
                        return (
                          <li key={item.id} className={cn(
                            'group flex items-center gap-1.5 rounded-[var(--radius-control)] border px-2 py-1.5 transition-colors',
                            activa
                              ? 'border-primary-borde bg-primary-soft/80'
                              : 'border-transparent hover:border-border hover:bg-muted/70',
                          )}>
                            <button type="button" aria-current={activa ? 'true' : undefined}
                              className="flex min-w-0 flex-1 items-center gap-2 text-left text-sm"
                              onClick={() => { setMenuGuardadas(false); void aplicarVista(item) }}>
                              {activa ? (
                                <Check size={14} className="shrink-0 text-primary-strong" aria-hidden />
                              ) : (
                                <Bookmark size={13} className="shrink-0 text-muted-foreground group-hover:text-warning" aria-hidden />
                              )}
                              <span className={cn(
                                'min-w-0 flex-1 truncate',
                                activa ? 'font-semibold text-primary-strong' : 'font-medium text-foreground',
                              )}>
                                {item.nombre}
                              </span>
                            </button>
                            {item.puede_editar ? (
                              <button type="button"
                                aria-label={`Eliminar la vista ${item.nombre}`}
                                title="Eliminar vista"
                                className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-[var(--radius-badge)] text-muted-foreground transition-colors hover:bg-destructive-soft hover:text-destructive-strong"
                                onClick={() => { setMenuGuardadas(false); setEliminandoVista(item.id) }}>
                                <Trash2 size={13} aria-hidden />
                              </button>
                            ) : null}
                          </li>
                        )
                      })}
                    </ul>
                  ) : (
                    <div className="rounded-[var(--radius-control)] border border-dashed border-border bg-surface-2 px-3 py-4 text-center">
                      <Bookmark size={18} className="mx-auto mb-1 text-muted-foreground/70" aria-hidden />
                      <p className="text-xs font-medium text-muted-foreground">Todavía no hay vistas guardadas</p>
                      <p className="mt-0.5 text-[11px] text-muted-foreground/80">Guarda tus filtros frecuentes para volver en 1 clic.</p>
                    </div>
                  )}

                  <div className="border-t border-border pt-2">
                    <Button tamano="sm" variante="primario" className="w-full justify-center"
                      icono={<BookmarkPlus size={14} aria-hidden />}
                      onClick={() => { setMenuGuardadas(false); setVistaGuardada(true) }}>
                      Guardar vista actual
                    </Button>
                  </div>
                </div>
              } />
            <button type="button" aria-expanded={Boolean(editor)} data-abierto={Boolean(editor) || undefined}
              className="explorador-filtro-btn" onClick={() => abrirEditor(null)}>
              <SlidersHorizontal size={13} className="text-muted-foreground" aria-hidden />
              <span>Más filtros</span>
            </button>
          </div>
        </div>

        {/* Fila 2: 6 filtros directos de 1 clic (sin modales ni escribir para buscar) */}
        {(() => {
          const estadoActual = parametros.getAll('estado').length === 1 ? parametros.get('estado')! : ''
          const prioridadActual = parametros.getAll('prioridad').length === 1 ? parametros.get('prioridad')! : ''
          const zonaActual = parametros.getAll('zona_id').length === 1 ? parametros.get('zona_id')! : ''
          const oficinaActual = parametros.getAll('oficina_id').length === 1 ? parametros.get('oficina_id')! : ''
          const tecnicoActual = parametros.get('sin_asignar') === '1'
            ? '__sin_asignar__'
            : parametros.getAll('tecnico_id').length === 1
              ? parametros.get('tecnico_id')!
              : ''
          const hoy = fechaCalendario()
          const creadoDesde = parametros.get('creado_desde') ?? ''
          const creadoHasta = parametros.get('creado_hasta') ?? ''
          const fechaActual = !creadoDesde && !creadoHasta ? ''
            : creadoDesde === hoy && creadoHasta === hoy ? 'hoy'
            : creadoDesde === fechaCalendario(-6) && creadoHasta === hoy ? '7d'
            : creadoDesde === fechaCalendario(-29) && creadoHasta === hoy ? '30d'
            : creadoDesde === `${hoy.slice(0, 7)}-01` && creadoHasta === hoy ? 'mes'
            : creadoDesde === `${hoy.slice(0, 4)}-01-01` && creadoHasta === hoy ? 'anio'
            : '__personalizado__'

          function cambiarFecha(valor: string) {
            if (!valor) aplicarFiltros({ creado_desde: [], creado_hasta: [] })
            else if (valor === 'hoy') aplicarFiltros({ creado_desde: [hoy], creado_hasta: [hoy] })
            else if (valor === '7d') aplicarFiltros({ creado_desde: [fechaCalendario(-6)], creado_hasta: [hoy] })
            else if (valor === '30d') aplicarFiltros({ creado_desde: [fechaCalendario(-29)], creado_hasta: [hoy] })
            else if (valor === 'mes') aplicarFiltros({ creado_desde: [`${hoy.slice(0, 7)}-01`], creado_hasta: [hoy] })
            else if (valor === 'anio') aplicarFiltros({ creado_desde: [`${hoy.slice(0, 4)}-01-01`], creado_hasta: [hoy] })
          }

          return (
            <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3 xl:grid-cols-6">
              <SelectorEstadoTicketRico
                valor={estadoActual}
                alCambiar={v => aplicarFiltros({ estado: v ? [v] : [] })}
              />
              <SelectorPrioridadRico
                valor={prioridadActual}
                alCambiar={v => aplicarFiltros({ prioridad: v ? [v] : [] })}
              />
              <SelectorZonaRico
                valor={zonaActual}
                zonas={zonas.data?.items ?? []}
                alCambiar={v => aplicarFiltros({ zona_id: v ? [v] : [], oficina_id: [] })}
              />
              <SelectorOficinaRico
                valor={oficinaActual}
                oficinas={oficinas.data?.items ?? []}
                zonas={zonas.data?.items ?? []}
                mostrarZona={!zonaActual}
                alCambiar={v => aplicarFiltros({ oficina_id: v ? [v] : [] })}
              />
              {vistaActiva !== 'mios' ? (
                <SelectorTecnicoRico
                  valor={tecnicoActual}
                  tecnicos={(equipoTi.data?.items ?? []).map(t => ({
                    id: t.tecnico_id,
                    nombre: t.tecnico_nombre,
                    tiene_foto: Boolean((t as { tiene_foto?: boolean }).tiene_foto),
                  }))}
                  alCambiar={v => {
                    if (v === '__sin_asignar__') aplicarFiltros({ sin_asignar: ['1'], tecnico_id: [] })
                    else aplicarFiltros({ sin_asignar: [], tecnico_id: v ? [v] : [] })
                  }}
                />
              ) : null}
              <SelectorPeriodoRico
                etiqueta="Fecha"
                valor={fechaActual === '__personalizado__' ? '' : fechaActual}
                placeholder={fechaActual === '__personalizado__' ? 'Rango personalizado' : 'Todo el tiempo'}
                alineacion="fin"
                opciones={[
                  { valor: 'hoy', etiqueta: 'Hoy' },
                  { valor: '7d', etiqueta: 'Últimos 7 días' },
                  { valor: '30d', etiqueta: 'Últimos 30 días' },
                  { valor: 'mes', etiqueta: 'Este mes' },
                  { valor: 'anio', etiqueta: 'Este año' },
                ]}
                alCambiar={cambiarFecha}
              />
            </div>
          )
        })()}

        {/* Bandeja desplegable inline solo para "Más filtros" */}
        {editor ? (
          <PanelFiltroInline
            clave={editor.clave}
            parametros={parametros}
            categorias={categorias.data?.items ?? []}
            puedeVerEquipos={sesion.puede('equipos.ver')}
            puedeVerUsuarios={sesion.puede('usuarios.ver')}
            soloTecnico={vistaActiva === 'mios'}
            cambiarCriterio={clave => setEditor(clave ? { clave } : null)}
            aplicar={aplicarFiltros}
            cerrar={() => setEditor(null)}
          />
        ) : null}

        {chips.length || texto || hayFiltros ? <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border/70 pt-2.5">
          <ul aria-label="Filtros activos" className="flex min-w-0 flex-wrap gap-1.5">
            {texto ? <li className="explorador-chip-activo">
              <span className="min-w-0 break-words"><strong>Búsqueda:</strong> {texto}</span>
              <button type="button" aria-label="Quitar búsqueda" className="shrink-0 hover:text-destructive-strong"
                onClick={() => aplicarFiltros({ texto: [] })}><X size={13} aria-hidden /></button>
            </li> : null}
            {chips.map(chip => <li key={chip.clave} className="explorador-chip-activo">
              {chip.clave === 'solo_abiertos' ? <span>{chip.nombre}</span> : <button type="button" className="min-w-0 break-words text-left hover:underline"
                onClick={() => abrirEditor(chip.clave)}><strong>{chip.titulo}:</strong> {chip.nombre}</button>}
              <button type="button" className="shrink-0 hover:text-destructive-strong" aria-label={`Quitar ${chip.titulo}`}
                onClick={() => aplicarFiltros(Object.fromEntries(chip.campos.map(campo => [campo, []])))}><X size={13} aria-hidden /></button>
            </li>)}
          </ul>
          <button type="button" className="explorador-filtro-limpiar shrink-0" onClick={limpiar}>
            <X size={13} aria-hidden /> Limpiar filtros
          </button>
        </div> : null}
      </section>

      <div className="explorador-barra-resultados">
        <div className="flex flex-wrap items-center gap-2.5">
          <h2 className="text-base font-bold text-foreground">{nombreVistaActiva}</h2>
          <span aria-live="polite" className="cifra inline-flex items-center rounded-[var(--radius-badge)] border border-primary-borde bg-primary-soft px-2 py-0.5 text-xs font-bold text-primary-strong">
            {tickets.data ? `${tickets.data.total.toLocaleString('es-PE')} resultados` : 'Cargando…'}
          </span>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <label className="explorador-orden-inline">
            <ArrowUpDown size={14} className="shrink-0 text-muted-foreground" aria-hidden />
            <span className="sr-only">Ordenar por</span>
            <select
              aria-label="Ordenar por"
              value={`${ordenActual}:${direccionActual}`}
              className="bg-transparent text-xs font-semibold text-foreground outline-none cursor-pointer"
              onChange={e => {
                const [orden, direccion] = e.target.value.split(':')
                cambiarOrden(orden as OrdenTicket, direccion === 'asc' ? 'asc' : 'desc')
              }}
            >
              <option value="antiguedad:desc">Más recientes</option>
              <option value="antiguedad:asc">Más antiguos</option>
              <option value="urgencia:desc">Mayor prioridad / urgencia</option>
              <option value="sla:asc">SLA más próximo a vencer</option>
              <option value="estado:asc">Por estado operativo</option>
              <option value="actualizacion:desc">Última actualización</option>
              <option value="cierre:desc">Cierre más reciente</option>
            </select>
          </label>
          <Button tamano="sm" variante="secundario" icono={<ChartNoAxesColumn size={15} aria-hidden />}
            onClick={() => { guardarFoco(); setExplorar(true) }}>Explorar distribución</Button>
        </div>
      </div>
      {puedeDescargar ? <DescargasTickets abierto={mostrarDescargas} cerrar={() => setMostrarDescargas(false)} restaurarFoco={restaurarFoco} /> : null}
      <FacetasTickets abierto={explorar} filtros={filtros} cerrar={() => setExplorar(false)} restaurarFoco={restaurarFoco}
        seleccionar={(campo, valor) => aplicarFiltros({ [campo]: [valor] })} />
      <TicketEnVistaRapida id={ticketRapido} cerrar={() => setTicketRapido(undefined)} restaurarFoco={restaurarFoco} regreso={regreso} />

      {tickets.isError ? (
        <ErrorState
          mensaje="No pudimos cargar los tickets."
          detalle={tickets.error instanceof Error ? tickets.error.message : undefined}
          alReintentar={() => void tickets.refetch()}
        />
      ) : (tickets.data?.items.length ?? 0) === 0 && !tickets.isLoading ? (
        <EmptyState
          icono={<Inbox size={20} aria-hidden="true" />}
          titulo={hayFiltros ? 'Ningún ticket coincide con estos filtros' : 'No hay tickets todavía'}
          descripcion={
            hayFiltros
              ? 'Prueba con otros filtros o límpialos para ver toda la cola.'
              : 'Cuando alguien reporte un problema aparecerá aquí.'
          }
          accion={
            hayFiltros ? (
              <Button
                onClick={limpiar}
              >
                Limpiar filtros
              </Button>
            ) : (
              <Button variante="primario" icono={<Plus size={16} aria-hidden="true" />} onClick={() => navegar('/panel/tickets/nuevo')}>
                Registrar un ticket
              </Button>
            )
          }
        />
      ) : (
        <>
          <DataTable
            ordenExterno={{ valor: ordenTabla, alCambiar: cambio => {
              const [siguiente] = typeof cambio === 'function' ? cambio(ordenTabla) : cambio
              cambiarOrden(siguiente ? ORDEN_POR_COLUMNA[siguiente.id] : 'antiguedad', siguiente && !siguiente.desc ? 'asc' : 'desc')
            } }}
            columnas={columnas}
            datos={tickets.data?.items ?? []}
            claveFila={(fila) => fila.id}
            cargando={tickets.isLoading}
            destacados={destacados}
            columnasConfigurables
            selectorColumnasArriba
            columnasForzadas={columnasDeVista ?? undefined}
            tonoFila={tonoUrgenciaTicket}
            alCambiarColumnas={setColumnasVisibles}
            etiquetaVacia="Ningún ticket coincide con estos filtros."
            alPulsarFila={(fila) => verRapido(fila.id)}
            ocultasIniciales={['actualizado_en']}
            tarjeta={(ticket) => (
              <>
                <div className="flex items-start justify-between gap-2">
                  <p className="flex flex-wrap items-center gap-1.5">
                    <span className="rounded bg-muted px-1.5 py-0.5 text-2xs font-bold">{ticket.codigo}</span>
                    <span className="font-semibold">{ticket.asunto}</span>
                  </p>
                </div>
                <p className="mt-1 flex min-w-0 items-center gap-1 text-sm text-muted-foreground">
                  <span className="min-w-0 max-w-[45%] truncate" title={ticket.reporte_para === 'oficina' ? 'Equipo compartido de la oficina' : ticket.afectado_nombre}>{ticket.reporte_para === 'oficina' ? 'Reporte de oficina' : ticket.afectado_nombre}</span>
                  <span aria-hidden="true">·</span>
                  <span className="min-w-0 flex-1 truncate" title={ticket.oficina_nombre ?? 'Sin oficina'}>{ticket.oficina_nombre ?? 'Sin oficina'}</span>
                </p>
                <div className="mt-2 min-w-0 text-sm"><EquipoTicket ticket={ticket} /></div>
                <div className="mt-2"><FechasTicket ticket={ticket} /></div>
                <div className="mt-2 flex flex-wrap items-center gap-1.5">
                  <EstadoBadge estado={ticket.estado} tamano="sm" />
                  <PrioridadBadge prioridad={ticket.prioridad} tamano="sm" />
                  {ticket.sla ? <SlaBadge estado={ticket.sla.estado} minutos={ticket.sla.minutos_restantes} minutosTranscurridos={ticket.sla.minutos_transcurridos} activo={ticket.sla.activo} modo={ticket.sla.modo} tamano="sm" /> : null}
                  {ticket.tecnico_nombre ? (
                    <span className="flex items-center gap-1.5 text-2xs text-muted-foreground">
                      {ticket.tecnico_id ? <AvatarTecnico id={ticket.tecnico_id} nombre={ticket.tecnico_nombre} tieneFoto={ticket.tecnico_tiene_foto} tamano="sm" /> : null}
                      {ticket.tecnico_nombre}
                    </span>
                  ) : (
                    <span className="text-2xs font-semibold text-warning-strong">Sin asignar</span>
                  )}
                </div>
              </>
            )}
          />
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-[var(--radius-control)] border border-border/70 bg-surface px-3 py-2 text-xs text-muted-foreground">
            <span className="font-semibold text-foreground/80">Indicador lateral de fila:</span>
            <ul className="flex flex-wrap items-center gap-x-4 gap-y-1">
              {LEYENDA.map(item => (
                <li key={item.clave} className="flex items-center gap-1.5">
                  <span aria-hidden className={item.franja} />
                  <span>{item.texto}</span>
                </li>
              ))}
            </ul>
          </div>
          <Paginacion
            pagina={tickets.data?.pagina ?? 1}
            totalPaginas={tickets.data?.total_paginas ?? 1}
            total={tickets.data?.total ?? 0}
            porPagina={20}
            alCambiar={irPagina}
          />
        </>
      )}

      <DialogModal
        abierto={vistaGuardada}
        alCerrar={() => setVistaGuardada(false)}
        titulo="Guardar esta vista"
        descripcion="Ponle un nombre y aparecerá como un botón para volver aquí con un clic."
        tamano="sm"
        pie={
          <>
            <Button onClick={() => setVistaGuardada(false)}>Cancelar</Button>
            <Button variante="primario" cargando={guardandoVista} disabled={!nombreVista.trim()} onClick={() => void guardarVista()}>
              Guardar vista
            </Button>
          </>
        }
      >
        <div className="flex flex-col gap-3">
          <Input
            etiqueta="Nombre"
            requerido
            value={nombreVista}
            onChange={(evento) => setNombreVista(evento.target.value)}
            placeholder="Por ejemplo: Sin asignar de esta semana"
          />

          {/* Se enumera lo que se guarda con su valor actual. Antes el diálogo
              decía «los filtros y las columnas» sin decir cuáles, y además solo
              guardaba los filtros: por eso parecía no filtrara nada. */}
          <div className="rounded-[var(--radius-panel)] border border-border bg-muted/40 p-3">
            <p className="text-sm font-semibold">Se guarda</p>
            {partesDeLaVista.length ? (
              <ul className="mt-1.5 flex flex-col gap-1">
                {partesDeLaVista.map((parte) => (
                  <li key={parte} className="flex items-start gap-1.5 text-sm">
                    <Check size={14} aria-hidden="true" className="mt-0.5 shrink-0 text-success-strong" />
                    <span>{parte}</span>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="mt-1 text-sm text-muted-foreground">
                No hay filtros puestos: se guardaría la cola completa.
              </p>
            )}
            <ul className="mt-2 flex flex-col gap-0.5 text-2xs text-muted-foreground">
              <li>
                {columnasVisibles.length
                  ? `Las ${columnasVisibles.length} columnas que ves ahora, pero no su orden.`
                  : 'Las columnas que tengas visibles, pero no su orden.'}
              </li>
              <li>Siempre empieza en la primera página.</li>
              <li>
                {sesion.puede('vistas.compartidas')
                  ? 'La verán también los demás técnicos.'
                  : 'Solo la verás tú.'}
              </li>
            </ul>
          </div>
        </div>
      </DialogModal>

      <ConfirmDialog
        abierto={Boolean(eliminandoVista)}
        alCerrar={() => setEliminandoVista(null)}
        alConfirmar={() => void borrarVista(eliminandoVista as string)}
        titulo="Eliminar la vista"
        mensaje="Se quitará de tu lista de vistas guardadas. Los tickets no se modifican."
        textoConfirmar="Eliminar"
        peligro
      />
    </div>
  )
}
