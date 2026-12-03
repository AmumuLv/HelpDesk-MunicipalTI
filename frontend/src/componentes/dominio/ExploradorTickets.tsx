import { useEffect, useId, useState, type KeyboardEvent } from 'react'
import { useQuery } from '@tanstack/react-query'
import { api } from '../../api/cliente'
import {
  Activity,
  AppWindow,
  ArrowLeft,
  ArrowRight,
  Barcode,
  Boxes,
  Building2,
  Calendar,
  CalendarCheck,
  CalendarClock,
  Check,
  CheckCircle2,
  ChevronRight,
  CircleDot,
  Clock3,
  Cpu,
  Flame,
  Globe,
  History,
  Inbox,
  Layers,
  Layers3,
  Link2,
  Lock,
  MapPin,
  Monitor,
  Search,
  ShieldAlert,
  SlidersHorizontal,
  Star,
  Tag,
  UserCheck,
  UserMinus,
  UserPlus,
  UserRound,
  Users,
  UserX,
  Wrench,
  X,
  type LucideIcon,
} from 'lucide-react'
import { useNavigate } from 'react-router-dom'
import { useCatalogoEquipos, useConjuntos, useOficinas, useSugerenciasTickets, useTecnicos, useTicket, useTickets, useZonas } from '../../api/hooks'
import type { FiltrosTicket, SugerenciaTicket } from '../../api/tipos'
import { CRITERIOS_TICKETS, CRITERIO_POR_CLAVE, GRUPOS_BUSQUEDA, fechaCalendario, normalizarBusqueda, type Criterio, type Opcion, type RegresoExplorador } from '../../dominio/exploradorTickets'
import { estadoDe } from '../../dominio/estados'
import { numero } from '../../dominio/formato'
import { cn } from '../../lib/cn'
import { Button } from '../base/Button'
import { Input, Select } from '../base/Campo'
import { ErrorState, SkeletonPanel } from '../base/Estructura'
import { DialogModal, Sheet } from '../base/Sobreposiciones'
import { AvatarTecnico } from './AvatarTecnico'
import { EstadoBadge, PrioridadBadge, SlaBadge } from './Badge'
import { EquipoTicket } from './EquipoTicket'
import { FechasTicket } from './FechasTicket'
import { colorDeZona } from './FiltrosRicos'
import { IconoTipoEquipo } from './IconoTipoEquipo'
import { agruparCategorias, estiloCategoria } from '../../dominio/categorias'

const FILA_OPCION = 'flex w-full items-start justify-between gap-3 rounded-md px-3 py-2 text-left text-sm hover:bg-muted focus-visible:bg-muted'
const TI = new Set(['tecnico_id', 'participante_id', 'solucion_por_id', 'cerrado_por_id'])
const ETIQUETA_GRUPOS: Record<string, string> = {
  estado: 'Estados',
  oficina_id: 'Oficinas',
  zona_id: 'Zonas',
  categoria: 'Categorías',
  activo_id: 'Equipos',
  conjunto_id: 'Conjuntos',
  tecnico_id: 'Técnicos',
  sistema_afectado: 'Programas específicos',
}

function useTermino(texto: string) {
  const [termino, setTermino] = useState('')
  useEffect(() => {
    const demora = window.setTimeout(() => setTermino(texto.trim()), 250)
    return () => window.clearTimeout(demora)
  }, [texto])
  return termino
}

function contexto(parametros: URLSearchParams) {
  return { zona_id: parametros.get('zona_id') ?? undefined, oficina_id: parametros.get('oficina_id') ?? undefined, conjunto_id: parametros.get('conjunto_id') ?? undefined }
}

type AccionBusqueda = { id: string; grupo: SugerenciaTicket['grupo']; nombre: string; detalle: string; filtro?: string }
function accionesDe(item: SugerenciaTicket): AccionBusqueda[] {
  if (item.grupo === 'tickets') return [item]
  if (item.grupo === 'personas') {
    const criterios = ['afectado_id', 'reportante_id', ...(item.ti ? ['tecnico_id', 'participante_id', 'solucion_por_id', 'cerrado_por_id'] : [])]
    return criterios.map(filtro => ({ ...item, filtro, detalle: [CRITERIO_POR_CLAVE[filtro].etiqueta, item.detalle].filter(Boolean).join(' · ') }))
  }
  const filtro = { conjuntos: 'conjunto_id', equipos: 'activo_id', componentes: 'activo_id', oficinas: 'oficina_id', zonas: 'zona_id' }[item.grupo]
  return [{ ...item, filtro }]
}

export function BuscadorTickets({ texto, parametros, buscar, seleccionar, verTicket }: {
  texto: string; parametros: URLSearchParams; buscar: (texto: string) => void
  seleccionar: (clave: string, valor: string) => void; verTicket: (id: string) => void
}) {
  const [borrador, setBorrador] = useState(texto)
  const [abierto, setAbierto] = useState(false)
  const [resaltado, setResaltado] = useState(-1)
  const lista = useId()
  const control = useId()
  const termino = useTermino(borrador)
  const puedeBuscar = abierto && termino.length >= 2 && termino === borrador.trim()
  const sugerencias = useSugerenciasTickets({ texto: termino, ...contexto(parametros) }, puedeBuscar)
  const items = puedeBuscar ? (sugerencias.data?.items ?? []).flatMap(accionesDe) : []
  const grupos = Object.keys(GRUPOS_BUSQUEDA) as SugerenciaTicket['grupo'][]
  const opciones = grupos.flatMap(grupo => items.filter(item => item.grupo === grupo))
  const seleccion = opciones[resaltado]
  useEffect(() => { setBorrador(texto); setResaltado(-1) }, [texto])
  useEffect(() => {
    if (resaltado >= 0 && abierto) document.getElementById(`${lista}-${resaltado}`)?.scrollIntoView({ block: 'nearest' })
  }, [abierto, lista, resaltado])

  function elegir(item: AccionBusqueda) {
    if (item.filtro) {
      seleccionar(item.filtro, item.id)
      setBorrador(texto)
    } else {
      verTicket(item.id)
    }
    setAbierto(false)
    setResaltado(-1)
  }

  function teclado(evento: KeyboardEvent<HTMLInputElement>) {
    if (evento.key === 'Escape') {
      setAbierto(false)
      setResaltado(-1)
    } else if (evento.key === 'ArrowDown' || evento.key === 'ArrowUp') {
      evento.preventDefault()
      setAbierto(true)
      setResaltado(indice => Math.max(-1, Math.min(opciones.length - 1, indice + (evento.key === 'ArrowDown' ? 1 : -1))))
    } else if (evento.key === 'Enter') {
      evento.preventDefault()
      if (abierto && seleccion) elegir(seleccion)
      else { buscar(borrador.trim()); setAbierto(false); setResaltado(-1) }
    }
  }

  return <form role="search" className="relative min-w-0" onSubmit={evento => { evento.preventDefault(); buscar(borrador.trim()); setAbierto(false) }}>
    <label htmlFor={control} className="sr-only">Buscar tickets</label>
    <div className="flex min-w-0 items-center gap-2 rounded-[var(--radius-control)] border border-input bg-surface py-1 pr-1.5 pl-3 focus-within:border-accion">
      <Search className="shrink-0 text-muted-foreground" size={16} aria-hidden />
      <input id={control} value={borrador} role="combobox" type="text" autoComplete="off" maxLength={150}
        aria-autocomplete="list" aria-expanded={abierto && opciones.length > 0} aria-controls={lista}
        aria-activedescendant={abierto && seleccion ? `${lista}-${resaltado}` : undefined}
        className="h-8 min-w-0 flex-1 bg-transparent text-sm outline-none"
        placeholder="Buscar por código, asunto, persona, oficina o equipo…"
        onFocus={() => setAbierto(true)} onBlur={() => setAbierto(false)} onKeyDown={teclado}
        onChange={evento => { setBorrador(evento.target.value); setAbierto(true); setResaltado(-1) }} />
      {borrador ? <button type="button" aria-label="Borrar búsqueda" className="shrink-0 p-1 text-muted-foreground hover:text-foreground"
        onClick={() => { setBorrador(''); buscar(''); setAbierto(false) }}><X size={15} aria-hidden /></button> : null}
      <Button type="submit" variante="primario" tamano="sm">Buscar</Button>
    </div>
    <div id={lista} role="listbox" aria-label="Sugerencias de tickets" hidden={!abierto || !opciones.length}
      className="absolute inset-x-0 top-full z-30 mt-1 max-h-80 overflow-y-auto rounded-lg border border-border bg-surface p-2 shadow-dialogo">
      {grupos.map(grupo => {
        const filas = opciones.filter(item => item.grupo === grupo)
        return filas.length ? <div key={grupo} role="group" aria-label={GRUPOS_BUSQUEDA[grupo]}>
          <div className="px-3 py-1.5 text-xs font-semibold text-muted-foreground" aria-hidden>{GRUPOS_BUSQUEDA[grupo]}</div>
          {filas.map(item => {
            const indice = opciones.indexOf(item)
            return <div key={`${item.id}-${item.filtro ?? 'ticket'}`} id={`${lista}-${indice}`} role="option" aria-selected={indice === resaltado}
              className={cn(FILA_OPCION, 'cursor-pointer', indice === resaltado && 'bg-primary-soft text-primary-strong')}
              onMouseDown={evento => evento.preventDefault()} onClick={() => elegir(item)}>
              <span className="min-w-0 break-words"><strong>{item.nombre}</strong><span className="block text-muted-foreground">{item.detalle}</span></span>
              <ChevronRight className="shrink-0" size={15} aria-hidden />
            </div>
          })}
        </div> : null
      })}
    </div>
  </form>
}

const DETALLE_CRITERIO: Record<string, { icono: LucideIcon; descripcion: string }> = {
  sla: { icono: Clock3, descripcion: 'Vencidos, por vencer o dentro del plazo' },
  categoria: { icono: Tag, descripcion: 'Tipo de incidente o solicitud' },
  diagnostico: { icono: Activity, descripcion: 'Física, software, red o accesos' },
  falla_fisica_confirmada: { icono: Cpu, descripcion: 'Daño de hardware verificado' },
  alcance: { icono: Globe, descripcion: 'Caso individual o falla colectiva' },
  origen: { icono: Inbox, descripcion: 'Portal web, presencial o manual' },
  reporte_para: { icono: UserCheck, descripcion: 'Propio o reportado por tercero' },
  sistema_afectado: { icono: AppWindow, descripcion: 'SIAF, SIGA, correo u otro sistema' },
  estado: { icono: CircleDot, descripcion: 'Nuevo, en progreso, espera o cerrado' },
  prioridad: { icono: Flame, descripcion: 'Crítica, alta, media o baja' },
  sin_asignar: { icono: UserX, descripcion: 'Con técnico o pendientes de asignar' },
  afectado_id: { icono: UserRound, descripcion: 'Usuario que sufrió el problema' },
  reportante_id: { icono: UserPlus, descripcion: 'Quien registró el reporte' },
  historial_usuario_id: { icono: History, descripcion: 'Todos los casos de una persona' },
  relacion_historial: { icono: Link2, descripcion: 'Rol de esa persona en el caso' },
  tecnico_id: { icono: Wrench, descripcion: 'Responsable TI actual del ticket' },
  participante_id: { icono: Users, descripcion: 'Técnicos que colaboraron' },
  solucion_por_id: { icono: CheckCircle2, descripcion: 'Quién documentó la solución' },
  cerrado_por_id: { icono: Lock, descripcion: 'Quién dio cierre al ticket' },
  activo_id: { icono: Monitor, descripcion: 'Equipo o componente específico' },
  conjunto_id: { icono: Boxes, descripcion: 'PC completa agrupada' },
  tipo_activo: { icono: Layers, descripcion: 'Laptop, CPU, impresora, monitor…' },
  codigo_patrimonial: { icono: Barcode, descripcion: 'Buscar por código patrimonial' },
  vinculacion: { icono: Link2, descripcion: 'Con equipo asociado o sin equipo' },
  oficina_id: { icono: Building2, descripcion: 'Área u oficina municipal' },
  zona_id: { icono: MapPin, descripcion: 'Sede o zona municipal' },
  creacion: { icono: Calendar, descripcion: 'Rango de fecha de registro' },
  cierre: { icono: CalendarCheck, descripcion: 'Rango de fecha de finalización' },
  con_valoracion: { icono: Star, descripcion: 'Tickets con o sin calificación' },
  valoracion: { icono: Star, descripcion: 'Puntaje de 1 a 5 estrellas' },
}

const GRUPOS_MAS_FILTROS: {
  id: string
  titulo: string
  icono: typeof ShieldAlert
  claseIcono: string
  tonoSuave: string
  claves: string[]
}[] = [
  {
    id: 'atencion',
    titulo: 'Atención y SLA',
    icono: ShieldAlert,
    claseIcono: 'explorador-grupo-icono-atencion',
    tonoSuave: 'text-rose-500/75 dark:text-rose-400/75',
    claves: ['estado', 'prioridad', 'sla', 'categoria', 'diagnostico', 'falla_fisica_confirmada', 'alcance', 'origen', 'reporte_para', 'sistema_afectado'],
  },
  {
    id: 'personas',
    titulo: 'Personas y Equipo TI',
    icono: Users,
    claseIcono: 'explorador-grupo-icono-personas',
    tonoSuave: 'text-blue-500/75 dark:text-blue-400/75',
    claves: ['afectado_id', 'reportante_id', 'historial_usuario_id', 'relacion_historial', 'participante_id', 'solucion_por_id', 'cerrado_por_id'],
  },
  {
    id: 'equipos',
    titulo: 'Equipos y Activos',
    icono: Monitor,
    claseIcono: 'explorador-grupo-icono-equipos',
    tonoSuave: 'text-cyan-600/75 dark:text-cyan-400/75',
    claves: ['activo_id', 'conjunto_id', 'tipo_activo', 'codigo_patrimonial', 'vinculacion'],
  },
  {
    id: 'fechas',
    titulo: 'Fechas y Calidad',
    icono: CalendarClock,
    claseIcono: 'explorador-grupo-icono-fechas',
    tonoSuave: 'text-amber-500/80 dark:text-amber-400/75',
    claves: ['creacion', 'cierre', 'valoracion'],
  },
]

function contarValoresCriterio(criterio: Criterio, parametros: URLSearchParams) {
  if (criterio.fechas) {
    return (parametros.get(criterio.fechas[0]) || parametros.get(criterio.fechas[1])) ? 1 : 0
  }
  return parametros.getAll(criterio.clave).length
}

export function PanelFiltroInline({
  clave,
  parametros,
  categorias,
  puedeVerEquipos,
  puedeVerUsuarios,
  soloTecnico,
  cambiarCriterio,
  aplicar,
  cerrar,
}: {
  clave: string | null
  parametros: URLSearchParams
  categorias: string[]
  puedeVerEquipos: boolean
  puedeVerUsuarios: boolean
  soloTecnico: boolean
  cambiarCriterio: (clave: string | null) => void
  aplicar: (cambios: Record<string, string[]>) => void
  cerrar: () => void
}) {
  const criterio = clave && clave !== '__mas__' ? CRITERIO_POR_CLAVE[clave] : undefined
  const [busqueda, setBusqueda] = useState('')
  const accesibles = CRITERIOS_TICKETS.filter(item =>
    (item.clave !== 'relacion_historial' || parametros.has('historial_usuario_id')) &&
    (puedeVerUsuarios || item.clave !== 'historial_usuario_id') &&
    (!soloTecnico || !['tecnico_id', 'sin_asignar'].includes(item.clave)) &&
    (puedeVerEquipos || !['activo_id', 'conjunto_id', 'codigo_patrimonial'].includes(item.clave)),
  )

  useEffect(() => {
    const alEscape = (evento: KeyboardEvent | globalThis.KeyboardEvent) => {
      if (evento.key === 'Escape') cerrar()
    }
    window.addEventListener('keydown', alEscape)
    return () => window.removeEventListener('keydown', alEscape)
  }, [cerrar])

  if (!clave) return null

  const accesiblesPorClave = new Map(accesibles.map(item => [item.clave, item]))
  const terminoFiltro = normalizarBusqueda(busqueda)
  const gruposVisibles = GRUPOS_MAS_FILTROS.map(grupo => ({
    ...grupo,
    items: grupo.claves
      .map(c => accesiblesPorClave.get(c))
      .filter((item): item is Criterio => Boolean(item))
      .filter(item => {
        if (!terminoFiltro) return true
        const desc = DETALLE_CRITERIO[item.clave]?.descripcion ?? ''
        return normalizarBusqueda(`${item.etiqueta} ${desc}`).includes(terminoFiltro)
      }),
  })).filter(grupo => grupo.items.length > 0)

  const totalActivos = accesibles.reduce((acc, item) => acc + (contarValoresCriterio(item, parametros) > 0 ? 1 : 0), 0)
  const metaCriterioActivo = criterio ? DETALLE_CRITERIO[criterio.clave] : undefined
  const IconoCriterioActivo = metaCriterioActivo?.icono

  return (
    <div className="explorador-bandeja-filtro" role="region" aria-label={criterio?.etiqueta ?? 'Más filtros'}>
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2 border-b border-border pb-2.5">
        <div className="flex min-w-0 items-center gap-2">
          {criterio ? (
            <>
              <button
                type="button"
                className="explorador-filtro-volver"
                onClick={() => cambiarCriterio('__mas__')}
              >
                <ArrowLeft size={13} aria-hidden />
                <span>Todos los filtros</span>
              </button>
              <span className="text-muted-foreground/60" aria-hidden>/</span>
              {IconoCriterioActivo ? (
                <span className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-md bg-primary-soft text-primary-strong">
                  <IconoCriterioActivo size={13} aria-hidden />
                </span>
              ) : null}
              <div className="min-w-0">
                <span className="block truncate text-sm font-bold text-foreground">{criterio.etiqueta}</span>
                {metaCriterioActivo?.descripcion ? (
                  <span className="block truncate text-[11px] text-muted-foreground">{metaCriterioActivo.descripcion}</span>
                ) : null}
              </div>
            </>
          ) : (
            <div className="flex items-center gap-2">
              <span className="inline-flex h-6 w-6 items-center justify-center rounded-[var(--radius-badge)] bg-primary-soft text-primary-strong">
                <SlidersHorizontal size={13} aria-hidden />
              </span>
              <span className="text-sm font-bold text-foreground">Más filtros</span>
              {totalActivos > 0 ? (
                <span className="cifra rounded-full bg-primary-soft px-2 py-0.5 text-[11px] font-bold text-primary-strong">
                  {totalActivos} {totalActivos === 1 ? 'activo' : 'activos'}
                </span>
              ) : null}
            </div>
          )}
        </div>
        <button
          type="button"
          aria-label="Cerrar panel de filtro"
          className="inline-flex h-7 w-7 items-center justify-center rounded-[var(--radius-control)] text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
          onClick={cerrar}
        >
          <X size={15} aria-hidden />
        </button>
      </div>

      {criterio ? (
        <EditorFiltro
          key={criterio.clave}
          criterio={criterio}
          parametros={parametros}
          categorias={categorias}
          enVivo
          aplicar={aplicar}
          cancelar={() => {
            cerrar()
            window.scrollTo({ top: 0, behavior: 'smooth' })
          }}
        />
      ) : (
        <div className="space-y-3">
          <div className="relative">
            <Search size={15} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground" aria-hidden />
            <input
              type="text"
              aria-label="Buscar criterio de filtro"
              value={busqueda}
              placeholder="Buscar criterio (ej. SLA, categoría, código patrimonial, persona…)"
              onChange={e => setBusqueda(e.target.value)}
              className="explorador-filtro-buscador"
            />
            {busqueda ? (
              <button
                type="button"
                aria-label="Limpiar búsqueda de filtros"
                onClick={() => setBusqueda('')}
                className="absolute right-2 top-1/2 -translate-y-1/2 rounded p-0.5 text-muted-foreground hover:bg-muted hover:text-foreground"
              >
                <X size={14} aria-hidden />
              </button>
            ) : null}
          </div>

          {gruposVisibles.length ? (
            <div className="grid grid-cols-1 gap-2.5 md:grid-cols-2 xl:grid-cols-4">
              {gruposVisibles.map(grupo => {
                const Icono = grupo.icono
                return (
                  <div key={grupo.id} className="explorador-filtro-grupo">
                    <div className="mb-2 flex items-center gap-2 border-b border-border/70 pb-1.5">
                      <span className={cn('inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-[var(--radius-badge)]', grupo.claseIcono)}>
                        <Icono size={12} aria-hidden />
                      </span>
                      <h3 className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground">
                        {grupo.titulo}
                      </h3>
                    </div>
                    <ul className="space-y-0.5">
                      {grupo.items.map(item => {
                        const activos = contarValoresCriterio(item, parametros)
                        const IconoItem = DETALLE_CRITERIO[item.clave]?.icono ?? SlidersHorizontal
                        return (
                          <li key={item.clave}>
                            <button
                              type="button"
                              data-activo={activos > 0 || undefined}
                              onClick={() => cambiarCriterio(item.clave)}
                              className="explorador-filtro-item group"
                            >
                              <span className="flex min-w-0 items-center gap-2">
                                <IconoItem
                                  size={13}
                                  className={cn('shrink-0 transition-colors', activos > 0 ? 'text-primary-strong' : grupo.tonoSuave)}
                                  aria-hidden
                                />
                                <span className="truncate">{item.etiqueta}</span>
                              </span>
                              <span className="flex shrink-0 items-center gap-1">
                                {activos > 0 ? (
                                  <span className="cifra inline-flex h-4 min-w-4 items-center justify-center rounded-full bg-primary px-1 text-[10px] font-bold text-white">
                                    {activos}
                                  </span>
                                ) : null}
                                <ChevronRight size={13} className="text-muted-foreground/70 transition-transform group-hover:translate-x-0.5 group-hover:text-primary-strong" aria-hidden />
                              </span>
                            </button>
                          </li>
                        )
                      })}
                    </ul>
                  </div>
                )
              })}
            </div>
          ) : (
            <div className="explorador-criterio-vacio">
              <Search size={18} className="mx-auto mb-1.5 text-muted-foreground/70" aria-hidden />
              <p className="text-sm font-medium text-foreground">No encontramos filtros con «{busqueda}»</p>
              <p className="mt-0.5 text-xs text-muted-foreground">Prueba con otro término como SLA, categoría, fecha o persona.</p>
            </div>
          )}
        </div>
      )}
    </div>
  )
}

const CRITERIOS_PRINCIPALES = new Set([
  'estado', 'prioridad', 'oficina_id', 'zona_id', 'tecnico_id', 'sin_asignar',
  'categoria', 'sla', 'afectado_id', 'activo_id', 'conjunto_id', 'creacion', 'cierre',
])

export function MenuFiltrosTickets({ abierto, clave, parametros, categorias, puedeVerEquipos, puedeVerUsuarios, soloTecnico, cambiarCriterio, aplicar, cerrar, restaurarFoco }: {
  abierto: boolean; clave: string | null; parametros: URLSearchParams; categorias: string[]; puedeVerEquipos: boolean; puedeVerUsuarios: boolean; soloTecnico: boolean
  cambiarCriterio: (clave: string | null) => void; aplicar: (cambios: Record<string, string[]>) => void; cerrar: () => void; restaurarFoco: () => void
}) {
  const criterio = clave ? CRITERIO_POR_CLAVE[clave] : undefined
  const [busqueda, setBusqueda] = useState('')
  const accesibles = CRITERIOS_TICKETS.filter(item =>
    (item.clave !== 'relacion_historial' || parametros.has('historial_usuario_id')) &&
    (puedeVerUsuarios || item.clave !== 'historial_usuario_id') && (!soloTecnico || !['tecnico_id', 'sin_asignar'].includes(item.clave)) &&
    (puedeVerEquipos || !['activo_id', 'conjunto_id', 'codigo_patrimonial'].includes(item.clave)))
  const filtrados = accesibles.filter(item => normalizarBusqueda(item.etiqueta).includes(normalizarBusqueda(busqueda)))
  const principales = filtrados.filter(item => CRITERIOS_PRINCIPALES.has(item.clave))
  const avanzados = filtrados.filter(item => !CRITERIOS_PRINCIPALES.has(item.clave))
  useEffect(() => { if (!abierto) setBusqueda('') }, [abierto])
  return <DialogModal abierto={abierto} alCerrar={cerrar} restaurarFoco={restaurarFoco}
    titulo={criterio?.etiqueta ?? 'Filtrar tickets'} descripcion={criterio ? 'Selecciona los valores que quieras consultar.' : 'Elige un filtro principal o despliega los filtros avanzados.'} tamano="sm">
    {criterio ? <>
      <button type="button" className="mb-3 text-sm font-semibold text-primary-strong hover:underline" onClick={() => cambiarCriterio(null)}>← Todos los filtros</button>
      <EditorFiltro key={criterio.clave} criterio={criterio} parametros={parametros} categorias={categorias}
        aplicar={cambios => { aplicar(cambios); cerrar() }} />
    </> : <div className="space-y-3">
      <Input etiqueta="Buscar filtro" value={busqueda} placeholder="Ej. Estado, prioridad, oficina…" onChange={evento => setBusqueda(evento.target.value)} />
      {principales.length ? (
        <ul className="divide-y divide-border rounded-[var(--radius-control)] border border-border">
          {principales.map(item => (
            <li key={item.clave}><button type="button" className={FILA_OPCION} onClick={() => cambiarCriterio(item.clave)}>
              <span className="font-medium text-foreground">{item.etiqueta}</span><ChevronRight size={15} className="text-muted-foreground" aria-hidden />
            </button></li>
          ))}
        </ul>
      ) : null}
      {avanzados.length ? (
        <details className="rounded-[var(--radius-control)] border border-border bg-surface-2/60" open={Boolean(busqueda.trim())}>
          <summary className="cursor-pointer px-3 py-2 text-xs font-bold uppercase tracking-wide text-muted-foreground">
            Filtros avanzados ({avanzados.length})
          </summary>
          <ul className="divide-y divide-border border-t border-border bg-surface">
            {avanzados.map(item => (
              <li key={item.clave}><button type="button" className={FILA_OPCION} onClick={() => cambiarCriterio(item.clave)}>
                <span className="text-foreground">{item.etiqueta}</span><ChevronRight size={15} className="text-muted-foreground" aria-hidden />
              </button></li>
            ))}
          </ul>
        </details>
      ) : null}
    </div>}
  </DialogModal>
}

const CLAVES_PERSONA = new Set([
  'afectado_id', 'reportante_id', 'historial_usuario_id',
  'tecnico_id', 'participante_id', 'solucion_por_id', 'cerrado_por_id',
])

function tonoPillActivo(clave: string, valor: string): string {
  if (clave === 'estado') {
    const mapa: Record<string, string> = {
      nuevo: '!border-blue-500/60 !bg-blue-500/12 !text-blue-700 dark:!text-blue-300',
      en_progreso: '!border-amber-500/60 !bg-amber-500/12 !text-amber-800 dark:!text-amber-300',
      en_espera: '!border-violet-500/60 !bg-violet-500/12 !text-violet-700 dark:!text-violet-300',
      cerrado: '!border-emerald-500/60 !bg-emerald-500/12 !text-emerald-700 dark:!text-emerald-300',
    }
    return mapa[valor] ?? ''
  }
  if (clave === 'prioridad') {
    const mapa: Record<string, string> = {
      critica: '!border-rose-500/60 !bg-rose-500/12 !text-rose-700 dark:!text-rose-300',
      alta: '!border-orange-500/60 !bg-orange-500/12 !text-orange-700 dark:!text-orange-300',
      media: '!border-amber-500/60 !bg-amber-500/12 !text-amber-800 dark:!text-amber-300',
      baja: '!border-sky-500/60 !bg-sky-500/12 !text-sky-700 dark:!text-sky-300',
    }
    return mapa[valor] ?? ''
  }
  if (clave === 'sla') {
    const mapa: Record<string, string> = {
      vencido: '!border-rose-500/60 !bg-rose-500/12 !text-rose-700 dark:!text-rose-300',
      incumplido: '!border-rose-600/60 !bg-rose-600/12 !text-rose-700 dark:!text-rose-300',
      riesgo: '!border-amber-500/60 !bg-amber-500/12 !text-amber-800 dark:!text-amber-300',
      en_tiempo: '!border-emerald-500/60 !bg-emerald-500/12 !text-emerald-700 dark:!text-emerald-300',
    }
    return mapa[valor] ?? ''
  }
  if (clave === 'valoracion' && valor !== 'sin') {
    return '!border-amber-500/60 !bg-amber-500/12 !text-amber-800 dark:!text-amber-300'
  }
  return ''
}

function renderAdornoOpcion(clave: string, valor: string, etiqueta: string, extra?: { tieneFoto?: boolean; colorZona?: number }) {
  if (clave === 'estado') {
    const color: Record<string, string> = {
      nuevo: 'bg-blue-500',
      en_progreso: 'bg-amber-500',
      en_espera: 'bg-violet-500',
      cerrado: 'bg-emerald-500',
    }
    return <span className={cn('size-2.5 shrink-0 rounded-full', color[valor] ?? 'bg-slate-400')} aria-hidden />
  }
  if (clave === 'prioridad') {
    const color: Record<string, string> = {
      critica: 'text-rose-500',
      alta: 'text-orange-500',
      media: 'text-amber-500',
      baja: 'text-sky-500',
    }
    return <Flame size={14} className={cn('shrink-0', color[valor] ?? 'text-muted-foreground')} aria-hidden />
  }
  if (clave === 'sla') {
    const color: Record<string, string> = {
      vencido: 'text-rose-500',
      incumplido: 'text-rose-600',
      riesgo: 'text-amber-500',
      en_tiempo: 'text-emerald-500',
    }
    return <Clock3 size={14} className={cn('shrink-0', color[valor] ?? 'text-muted-foreground')} aria-hidden />
  }
  if (clave === 'valoracion') {
    if (valor === 'sin') return <Star size={13} className="shrink-0 text-muted-foreground/70" aria-hidden />
    const estrellas = Math.max(1, Math.min(5, Number(valor) || 0))
    return (
      <span className="inline-flex items-center gap-0.5 text-amber-500" aria-hidden>
        {Array.from({ length: estrellas }).map((_, i) => (
          <Star key={i} size={12} className="fill-amber-400 text-amber-500" />
        ))}
      </span>
    )
  }
  if (clave === 'con_valoracion') {
    return <Star size={14} className="shrink-0 fill-amber-400 text-amber-500" aria-hidden />
  }
  if (clave === 'diagnostico') {
    if (valor === 'pendiente') return <Clock3 size={14} className="shrink-0 text-amber-500" aria-hidden />
    if (valor === 'con_causa') return <CheckCircle2 size={14} className="shrink-0 text-emerald-500" aria-hidden />
    if (valor === 'sin_falla') return <Cpu size={14} className="shrink-0 text-slate-400" aria-hidden />
    return <Activity size={14} className="shrink-0 text-muted-foreground" aria-hidden />
  }
  if (clave === 'falla_fisica_confirmada') {
    return <Cpu size={14} className="shrink-0 text-rose-500" aria-hidden />
  }
  if (clave === 'alcance') {
    const mapa: Record<string, { Icono: LucideIcon; tono: string }> = {
      equipo: { Icono: Monitor, tono: 'text-blue-500' },
      conjunto: { Icono: Boxes, tono: 'text-indigo-500' },
      programa: { Icono: AppWindow, tono: 'text-violet-500' },
      servicio: { Icono: Globe, tono: 'text-cyan-500' },
      pendiente: { Icono: Clock3, tono: 'text-amber-500' },
    }
    const info = mapa[valor]
    const Icono = info?.Icono ?? Globe
    return <Icono size={14} className={cn('shrink-0', info?.tono ?? 'text-muted-foreground')} aria-hidden />
  }
  if (clave === 'origen') {
    if (valor === 'usuario') return <Globe size={14} className="shrink-0 text-blue-500" aria-hidden />
    if (valor === 'usuario_por_companero') return <Users size={14} className="shrink-0 text-indigo-500" aria-hidden />
    if (valor === 'tecnico') return <Wrench size={14} className="shrink-0 text-cyan-600 dark:text-cyan-400" aria-hidden />
    if (valor === 'administrador') return <ShieldAlert size={14} className="shrink-0 text-amber-500" aria-hidden />
    return <Inbox size={14} className="shrink-0 text-muted-foreground" aria-hidden />
  }
  if (clave === 'reporte_para') {
    if (valor === 'propio') return <UserRound size={14} className="shrink-0 text-blue-500" aria-hidden />
    if (valor === 'companero') return <Users size={14} className="shrink-0 text-indigo-500" aria-hidden />
    if (valor === 'oficina') return <Building2 size={14} className="shrink-0 text-amber-500" aria-hidden />
    return <UserCheck size={14} className="shrink-0 text-muted-foreground" aria-hidden />
  }
  if (clave === 'relacion_historial') {
    if (valor === 'creados') return <UserPlus size={14} className="shrink-0 text-blue-500" aria-hidden />
    if (valor === 'afectado') return <UserRound size={14} className="shrink-0 text-rose-500" aria-hidden />
    if (valor === 'terceros') return <Users size={14} className="shrink-0 text-indigo-500" aria-hidden />
    if (valor === 'asignados') return <Wrench size={14} className="shrink-0 text-cyan-600 dark:text-cyan-400" aria-hidden />
    return <History size={14} className="shrink-0 text-muted-foreground" aria-hidden />
  }
  if (clave === 'sin_asignar') {
    return <UserX size={14} className="shrink-0 text-amber-500" aria-hidden />
  }
  if (clave === 'vinculacion') {
    if (valor === 'compartido') return <Building2 size={14} className="shrink-0 text-cyan-500" aria-hidden />
    if (valor === 'sin_identificar') return <X size={13} className="shrink-0 text-muted-foreground" aria-hidden />
    return <Monitor size={14} className="shrink-0 text-blue-500" aria-hidden />
  }
  if (clave === 'tipo_activo') {
    return <IconoTipoEquipo tipo={valor} tamano={15} conFondo />
  }
  if (clave === 'categoria') {
    return (
      <span className="inline-flex size-6 shrink-0 items-center justify-center rounded-md bg-blue-500/12 text-blue-600 dark:text-blue-300" aria-hidden>
        <Tag size={12} />
      </span>
    )
  }
  if (CLAVES_PERSONA.has(clave)) {
    return <AvatarTecnico id={valor} nombre={etiqueta} tieneFoto={extra?.tieneFoto} tamano="sm" />
  }
  if (clave === 'oficina_id') {
    return (
      <span
        className="size-2.5 shrink-0 rounded-full"
        style={{ backgroundColor: colorDeZona(extra?.colorZona) }}
        aria-hidden
      />
    )
  }
  if (clave === 'zona_id') {
    return (
      <span
        className="size-2.5 shrink-0 rounded-full"
        style={{ backgroundColor: colorDeZona(extra?.colorZona) }}
        aria-hidden
      />
    )
  }
  if (clave === 'activo_id') {
    return (
      <span className="inline-flex size-6 shrink-0 items-center justify-center rounded-md bg-indigo-500/12 text-indigo-600 dark:text-indigo-300" aria-hidden>
        <Monitor size={12} />
      </span>
    )
  }
  if (clave === 'conjunto_id') {
    return (
      <span className="inline-flex size-6 shrink-0 items-center justify-center rounded-md bg-indigo-500/12 text-indigo-600 dark:text-indigo-300" aria-hidden>
        <Boxes size={12} />
      </span>
    )
  }
  return null
}

type OpcionRica = Opcion & {
  tieneFoto?: boolean
  colorZona?: number
  conjuntoUsuario?: string
  conjuntoNombre?: string
  conjuntoOficina?: string
}

function EditorFiltro({ criterio, parametros, categorias, enVivo = false, aplicar, cancelar }: {
  criterio: Criterio; parametros: URLSearchParams; categorias: string[]; enVivo?: boolean; aplicar: (cambios: Record<string, string[]>) => void; cancelar?: () => void
}) {
  const [buscar, setBuscar] = useState('')
  const [seleccion, setSeleccion] = useState(() => parametros.getAll(criterio.clave))
  const [desde, setDesde] = useState(() => criterio.fechas ? parametros.get(criterio.fechas[0]) ?? (parametros.get('fecha_por') === (criterio.clave === 'cierre' ? 'cierre' : null) ? parametros.get('fecha_desde') : null) ?? '' : '')
  const [hasta, setHasta] = useState(() => criterio.fechas ? parametros.get(criterio.fechas[1]) ?? (parametros.get('fecha_por') === (criterio.clave === 'cierre' ? 'cierre' : null) ? parametros.get('fecha_hasta') : null) ?? '' : '')
  const termino = useTermino(buscar)
  const esZona = criterio.clave === 'zona_id'
  const esOficina = criterio.clave === 'oficina_id'
  const esConjunto = criterio.clave === 'conjunto_id'
  const esEquipoTi = TI.has(criterio.clave)
  const precargado = esZona || esOficina || esConjunto || esEquipoTi

  const zonasQ = useZonas()
  const oficinasQ = useOficinas()
  const tecnicosQ = useTecnicos()
  const conjuntosQ = useConjuntos(
    { resumen: true, incluir_inactivos: true, zona_id: parametros.get('zona_id') || undefined, oficina_id: parametros.get('oficina_id') || undefined },
    esConjunto,
  )
  const sugerencias = useSugerenciasTickets({ texto: termino, ...contexto(parametros) },
    Boolean(!precargado && criterio.grupos && termino.length >= 2 && termino === buscar.trim()))
  const seleccionadas = useSugerenciasTickets({ ids: seleccion.filter(valor => /^[\da-f]{24}$/i.test(valor)).slice(0, 20) }, Boolean(!precargado && criterio.grupos && seleccion.length))
  const catalogo = useCatalogoEquipos()
  const cierres = useQuery({
    queryKey: ['tickets', 'responsables-cierre'],
    queryFn: () => api.obtener<{ items: { id: string; nombre: string }[] }>('/tickets/responsables-cierre'),
    enabled: criterio.clave === 'cerrado_por_id', retry: false,
  })

  const colorPorZonaId = new Map((zonasQ.data?.items ?? []).map(z => [z.id, z.color_indice]))
  const porCatalogo: OpcionRica[] | undefined = criterio.clave === 'categoria'
    ? [...new Set([...categorias.filter(valor => valor !== 'Sistema / Programa'), '__sin_categoria__', ...seleccion])].map(valor => ({ valor, etiqueta: valor === '__sin_categoria__' ? 'Sin clasificar' : valor }))
    : criterio.clave === 'tipo_activo'
      ? [...new Set([...(catalogo.data?.tipos_dispositivo ?? []).map(item => item.valor), ...seleccion])].map(valor => ({ valor, etiqueta: valor }))
      : esZona
        ? (zonasQ.data?.items ?? []).map(z => ({ valor: z.id, etiqueta: z.nombre, colorZona: z.color_indice }))
        : esOficina
          ? (oficinasQ.data?.items ?? [])
              .filter(o => !parametros.get('zona_id') || o.zona_id === parametros.get('zona_id'))
              .map(o => ({ valor: o.id, etiqueta: o.nombre, detalle: o.zona_nombre || undefined, colorZona: o.zona_id ? colorPorZonaId.get(o.zona_id) : undefined }))
          : esConjunto
            ? (conjuntosQ.data?.items ?? []).map(c => ({
                valor: c.id,
                etiqueta: c.responsable_nombre ? `${c.responsable_nombre} · ${c.nombre}` : `${c.nombre} · Uso común`,
                detalle: c.oficina_nombre || 'Sin oficina',
                conjuntoUsuario: c.responsable_nombre || '',
                conjuntoNombre: c.nombre,
                conjuntoOficina: c.oficina_nombre || 'Sin oficina',
              }))
            : esEquipoTi
              ? [
                  ...(tecnicosQ.data?.items ?? []).map(t => ({
                    valor: t.id,
                    etiqueta: t.nombre,
                    detalle: t.cargo && !t.cargo.includes('@') ? t.cargo : (t.rol === 'administrador' ? 'Administrador TI' : 'Técnico TI'),
                    tieneFoto: t.tiene_foto,
                  })),
                  ...(criterio.clave === 'cerrado_por_id'
                    ? (cierres.data?.items ?? [])
                        .filter(c => !(tecnicosQ.data?.items ?? []).some(t => t.id === c.id))
                        .map(c => ({ valor: c.id, etiqueta: c.nombre, detalle: 'Historial de cierres' }))
                    : []),
                ]
              : criterio.opciones

  const deReferencias: OpcionRica[] = [...(seleccionadas.data?.items ?? []), ...(termino === buscar.trim() ? sugerencias.data?.items ?? [] : [])]
    .filter(item => criterio.grupos?.includes(item.grupo) && (!TI.has(criterio.clave) || item.ti))
    .map(item => ({ valor: item.id, etiqueta: item.nombre, detalle: item.detalle, tieneFoto: item.tiene_foto }))
  const todasOpciones: OpcionRica[] = porCatalogo ?? [...new Map(deReferencias.map(item => [item.valor, item])).values()]
  const qNorm = normalizarBusqueda(buscar)
  const opciones: OpcionRica[] = porCatalogo
    ? porCatalogo.filter(item => !qNorm || normalizarBusqueda(`${item.etiqueta} ${item.detalle ?? ''} ${item.conjuntoNombre ?? ''} ${item.conjuntoUsuario ?? ''}`).includes(qNorm))
    : todasOpciones
  const etiquetaPorValor = new Map(todasOpciones.map(item => [item.valor, item.etiqueta]))

  function alternar(valor: string) {
    const siguiente = seleccion.includes(valor)
      ? seleccion.filter(item => item !== valor)
      : criterio.multiple
        ? [...seleccion, valor].slice(0, 20)
        : [valor]
    setSeleccion(siguiente)
    if (enVivo) aplicar({ [criterio.clave]: siguiente })
  }

  function limpiarSeleccion() {
    setSeleccion([])
    if (enVivo) aplicar({ [criterio.clave]: [] })
  }

  /* ── 1. Rango de fechas ── */
  if (criterio.fechas) {
    const claves = criterio.fechas
    const hoy = fechaCalendario()
    const rangos = [
      ['Hoy', hoy], ['Últimos 7 días', fechaCalendario(-6)], ['Últimos 30 días', fechaCalendario(-29)],
      ['Mes actual', `${hoy.slice(0, 7)}-01`], ['Año actual', `${hoy.slice(0, 4)}-01-01`],
    ] as const
    const aplicarFechas = (d: string, h: string) => {
      setDesde(d)
      setHasta(h)
      if (enVivo) aplicar({ [claves[0]]: d ? [d] : [], [claves[1]]: h ? [h] : [] })
    }
    return (
      <form className="space-y-3" onSubmit={evento => {
        evento.preventDefault()
        aplicar({ [claves[0]]: desde ? [desde] : [], [claves[1]]: hasta ? [hasta] : [] })
        if (enVivo && cancelar) cancelar()
      }}>
        <div className="space-y-1.5">
          <p className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground">Accesos rápidos</p>
          <div className="flex flex-wrap gap-1.5">
            {rangos.map(([nombre, inicio]) => {
              const activo = desde === inicio && hasta === hoy
              return (
                <button
                  type="button"
                  key={nombre}
                  aria-pressed={activo}
                  onClick={() => aplicarFechas(inicio, hoy)}
                  className="explorador-criterio-pill"
                >
                  {activo ? <Check size={12} aria-hidden /> : null}
                  <span>{nombre}</span>
                </button>
              )
            })}
          </div>
        </div>

        <div className="grid gap-2.5 sm:grid-cols-2">
          <Input etiqueta="Desde" type="date" value={desde} max={hasta || undefined} onChange={e => aplicarFechas(e.target.value, hasta)} />
          <Input etiqueta="Hasta" type="date" value={hasta} min={desde || undefined} onChange={e => aplicarFechas(desde, e.target.value)} />
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border/70 pt-2.5">
          <div>
            {desde || hasta ? (
              <button type="button" className="text-xs font-semibold text-destructive-strong hover:underline"
                onClick={() => aplicarFechas('', '')}>
                Limpiar fechas
              </button>
            ) : (
              <span className="text-xs text-muted-foreground">Sin rango seleccionado</span>
            )}
          </div>
          <div className="flex items-center gap-2">
            {enVivo ? (
              <Button type="button" tamano="sm" variante="primario" onClick={cancelar}>Listo</Button>
            ) : (
              <>
                {cancelar ? <Button type="button" tamano="sm" variante="secundario" onClick={cancelar}>Cancelar</Button> : null}
                <Button type="submit" tamano="sm" variante="primario">Aplicar filtro</Button>
              </>
            )}
          </div>
        </div>
      </form>
    )
  }

  /* ── 2. Texto libre (código patrimonial, programa/sistema) ── */
  if (!criterio.grupos && !porCatalogo) {
    const valorActual = seleccion[0] ?? ''
    const cambiarTextoLibre = (nuevo: string) => {
      setSeleccion(nuevo ? [nuevo] : [])
      if (enVivo) aplicar({ [criterio.clave]: nuevo.trim() ? [nuevo.trim()] : [] })
    }
    return (
      <form className="space-y-3" onSubmit={evento => {
        evento.preventDefault()
        aplicar({ [criterio.clave]: seleccion.map(valor => valor.trim()).filter(Boolean) })
        if (enVivo && cancelar) cancelar()
      }}>
        <div className="relative">
          <Search size={15} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground" aria-hidden />
          <input
            type="text"
            aria-label={criterio.etiqueta}
            value={valorActual}
            maxLength={criterio.clave === 'codigo_patrimonial' ? 60 : 120}
            placeholder={`Escribe ${criterio.etiqueta.toLowerCase()}…`}
            onChange={evento => cambiarTextoLibre(evento.target.value)}
            className="explorador-filtro-buscador"
          />
          {valorActual ? (
            <button type="button" aria-label="Limpiar texto" onClick={() => cambiarTextoLibre('')}
              className="absolute right-2 top-1/2 -translate-y-1/2 rounded p-0.5 text-muted-foreground hover:bg-muted hover:text-foreground">
              <X size={14} aria-hidden />
            </button>
          ) : null}
        </div>
        <div className="flex flex-wrap items-center justify-end gap-2 border-t border-border/70 pt-2.5">
          {enVivo ? (
            <Button type="button" tamano="sm" variante="primario" onClick={cancelar}>Listo</Button>
          ) : (
            <>
              {cancelar ? <Button type="button" tamano="sm" variante="secundario" onClick={cancelar}>Cancelar</Button> : null}
              <Button type="submit" tamano="sm" variante="primario">Aplicar filtro</Button>
            </>
          )}
        </div>
      </form>
    )
  }

  /* ── 3. Opciones cortas de selección directa (chips/tarjetas con color semántico) ── */
  const esOpcionesCortas = !precargado && !criterio.grupos && criterio.clave !== 'categoria' && Boolean(porCatalogo) && (porCatalogo?.length ?? 0) <= 8
  if (esOpcionesCortas) {
    return (
      <div className="space-y-3">
        <p className="text-xs text-muted-foreground">
          {criterio.multiple ? 'Selecciona una o varias opciones:' : 'Selecciona una opción:'}
        </p>
        <div className="flex flex-wrap gap-2">
          {opciones.map(item => {
            const activo = seleccion.includes(item.valor)
            const adorno = renderAdornoOpcion(criterio.clave, item.valor, item.etiqueta, { tieneFoto: item.tieneFoto, colorZona: item.colorZona })
            const tonoActivo = activo ? tonoPillActivo(criterio.clave, item.valor) : ''
            return (
              <button
                key={item.valor}
                type="button"
                aria-pressed={activo}
                onClick={() => alternar(item.valor)}
                className={cn('explorador-criterio-pill', tonoActivo)}
              >
                <span className="explorador-criterio-check">
                  {activo ? <Check size={11} strokeWidth={2.8} aria-hidden /> : null}
                </span>
                {adorno}
                <span>{item.etiqueta}</span>
              </button>
            )
          })}
        </div>
        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border/70 pt-2.5">
          <div className="flex items-center gap-2.5">
            <span className="explorador-criterio-contador cifra">
              {numero(seleccion.length)} {seleccion.length === 1 ? 'seleccionado' : 'seleccionados'}
            </span>
            {seleccion.length > 0 ? (
              <button type="button" className="text-xs font-semibold text-destructive-strong hover:underline"
                onClick={limpiarSeleccion}>
                Limpiar
              </button>
            ) : null}
          </div>
          <div className="flex items-center gap-2">
            {enVivo ? (
              <Button type="button" tamano="sm" variante="primario" onClick={cancelar}>Listo</Button>
            ) : (
              <>
                {cancelar ? <Button type="button" tamano="sm" variante="secundario" onClick={cancelar}>Cancelar</Button> : null}
                <Button tamano="sm" variante="primario" onClick={() => aplicar({ [criterio.clave]: seleccion })}>Aplicar filtro</Button>
              </>
            )}
          </div>
        </div>
      </div>
    )
  }

  /* ── 4. Búsqueda de entidades o catálogos largos ── */
  const usaBuscador = criterio.grupos || precargado || (porCatalogo?.length ?? 0) > 8
  return (
    <div className="space-y-2.5">
      {usaBuscador ? (
        <div className="relative">
          <Search size={15} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground" aria-hidden />
          <input
            type="text"
            aria-label={`Buscar ${criterio.etiqueta.toLowerCase()}`}
            value={buscar}
            maxLength={150}
            placeholder={esConjunto ? 'Buscar por responsable, oficina o conjunto…' : `Buscar ${criterio.etiqueta.toLowerCase()}…`}
            onChange={evento => setBuscar(evento.target.value)}
            className="explorador-filtro-buscador"
          />
          {buscar ? (
            <button type="button" aria-label="Limpiar búsqueda" onClick={() => setBuscar('')}
              className="absolute right-2 top-1/2 -translate-y-1/2 rounded p-0.5 text-muted-foreground hover:bg-muted hover:text-foreground">
              <X size={14} aria-hidden />
            </button>
          ) : null}
        </div>
      ) : null}

      {seleccion.length > 0 ? (
        <div className="flex flex-wrap items-center gap-1.5">
          {seleccion.map(valor => (
            <span key={valor} className="inline-flex items-center gap-1 rounded-full border border-primary-borde bg-primary-soft px-2.5 py-0.5 text-xs font-semibold text-primary-strong">
              <span className="max-w-[14rem] truncate">{etiquetaPorValor.get(valor) ?? valor}</span>
              <button type="button" aria-label={`Quitar ${etiquetaPorValor.get(valor) ?? valor}`}
                className="rounded-full p-0.5 hover:bg-primary/15"
                onClick={() => alternar(valor)}>
                <X size={11} aria-hidden />
              </button>
            </span>
          ))}
        </div>
      ) : null}

      {opciones.length ? (
        criterio.clave === 'categoria' ? (
          <div className="explorador-criterio-lista space-y-2.5 p-2">
            {agruparCategorias(
              opciones.map((o) => o.valor),
              { incluirSinClasificar: opciones.some((o) => o.valor === '__sin_categoria__') },
            ).map((grupo) => {
              const IconoGrupo = grupo.Icono
              return (
                <div key={grupo.id} className="space-y-1">
                  <div className="flex items-center justify-between gap-2 rounded-md bg-surface-2/80 px-2.5 py-1 text-[10.5px] font-bold uppercase tracking-wide text-muted-foreground">
                    <span className="flex min-w-0 items-center gap-1.5">
                      <IconoGrupo size={12} className={`shrink-0 ${grupo.tonoCabecera}`} aria-hidden />
                      <span className="truncate">{grupo.etiqueta}</span>
                    </span>
                    <span className="shrink-0 rounded-full bg-surface px-1.5 py-0.2 text-[10px] font-bold text-foreground">
                      {grupo.opciones.length}
                    </span>
                  </div>
                  <ul className="divide-y divide-border/50">
                    {grupo.opciones.map((op) => {
                      const activo = seleccion.includes(op.valor)
                      const est = estiloCategoria(op.valor)
                      const Ico = est.Icono
                      return (
                        <li key={op.valor}>
                          <button
                            type="button"
                            aria-pressed={activo}
                            onClick={() => alternar(op.valor)}
                            className="explorador-criterio-fila"
                          >
                            <span className="explorador-criterio-check">
                              {activo ? <Check size={11} strokeWidth={2.8} aria-hidden /> : null}
                            </span>
                            <span className={`grid size-6 shrink-0 place-items-center rounded-md ${est.iconoBox}`} aria-hidden>
                              <Ico size={13} />
                            </span>
                            <span className={cn('min-w-0 flex-1 truncate text-left', activo ? 'font-semibold' : 'font-medium')}>
                              {op.etiqueta}
                            </span>
                          </button>
                        </li>
                      )
                    })}
                  </ul>
                </div>
              )
            })}
          </div>
        ) : (
        <ul className="explorador-criterio-lista divide-y divide-border/60">
          {opciones.map(item => {
            const activo = seleccion.includes(item.valor)
            if (esConjunto && item.conjuntoNombre) {
              return (
                <li key={item.valor}>
                  <button
                    type="button"
                    aria-pressed={activo}
                    onClick={() => alternar(item.valor)}
                    className="explorador-criterio-fila"
                  >
                    <span className="explorador-criterio-check">
                      {activo ? <Check size={11} strokeWidth={2.8} aria-hidden /> : null}
                    </span>
                    <span className="min-w-0 flex-1 space-y-0.5 text-left">
                      <span className="flex items-center justify-between gap-2">
                        <span className="flex min-w-0 items-center gap-1.5">
                          {item.conjuntoUsuario ? (
                            <UserRound size={13} className="shrink-0 text-primary" aria-hidden />
                          ) : (
                            <Layers3 size={13} className="shrink-0 text-cyan-600 dark:text-cyan-400" aria-hidden />
                          )}
                          <span className="truncate text-xs font-semibold text-foreground">
                            {item.conjuntoUsuario || 'Uso común'}
                          </span>
                        </span>
                        <span className="shrink-0 rounded-full bg-muted px-2 py-0.5 text-[10.5px] font-semibold text-muted-foreground">
                          {item.conjuntoNombre}
                        </span>
                      </span>
                      <span className="flex min-w-0 items-center gap-1.5 text-[11px] text-muted-foreground">
                        <Building2 size={11} className="shrink-0 opacity-75" aria-hidden />
                        <span className="truncate">{item.conjuntoOficina}</span>
                      </span>
                    </span>
                  </button>
                </li>
              )
            }
            const adorno = renderAdornoOpcion(criterio.clave, item.valor, item.etiqueta, { tieneFoto: item.tieneFoto, colorZona: item.colorZona })
            return (
              <li key={item.valor}>
                <button
                  type="button"
                  aria-pressed={activo}
                  onClick={() => alternar(item.valor)}
                  className="explorador-criterio-fila"
                >
                  <span className="explorador-criterio-check">
                    {activo ? <Check size={11} strokeWidth={2.8} aria-hidden /> : null}
                  </span>
                  {adorno}
                  <span className="min-w-0 flex-1">
                    <span className={cn('block truncate', activo ? 'font-semibold' : 'font-medium')}>{item.etiqueta}</span>
                    {item.detalle ? <span className="block truncate text-xs text-muted-foreground">{item.detalle}</span> : null}
                  </span>
                </button>
              </li>
            )
          })}
        </ul>
        )
      ) : (
        <div className="explorador-criterio-vacio">
          <Search size={17} className="mx-auto mb-1 text-muted-foreground/70" aria-hidden />
          <p className="text-xs font-medium text-muted-foreground">
            {!precargado && criterio.grupos && buscar.trim().length < 2
              ? `Escribe al menos 2 caracteres para buscar ${criterio.etiqueta.toLowerCase()}.`
              : 'No se encontraron coincidencias.'}
          </p>
        </div>
      )}

      <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border/70 pt-2.5">
        <div className="flex items-center gap-2.5">
          <span className="explorador-criterio-contador cifra">
            {numero(seleccion.length)} {seleccion.length === 1 ? 'seleccionado' : 'seleccionados'}
          </span>
          {seleccion.length > 0 ? (
            <button type="button" className="text-xs font-semibold text-destructive-strong hover:underline"
              onClick={limpiarSeleccion}>
              Limpiar
            </button>
          ) : null}
        </div>
        <div className="flex items-center gap-2">
          {enVivo ? (
            <Button type="button" tamano="sm" variante="primario" onClick={cancelar}>Listo</Button>
          ) : (
            <>
              {cancelar ? <Button type="button" tamano="sm" variante="secundario" onClick={cancelar}>Cancelar</Button> : null}
              <Button tamano="sm" variante="primario" onClick={() => aplicar({ [criterio.clave]: seleccion })}>Aplicar filtro</Button>
            </>
          )}
        </div>
      </div>
    </div>
  )
}

export function FacetasTickets({ abierto, filtros, cerrar, restaurarFoco, seleccionar }: {
  abierto: boolean; filtros: FiltrosTicket; cerrar: () => void; restaurarFoco: () => void; seleccionar: (campo: string, valor: string) => void
}) {
  const [grupo, setGrupo] = useState('estado')
  const facetas = useTickets({ ...filtros, explorar: true, solo_conteo: true, incluir_resumen: false }, abierto, false)
  const filasBrutas = facetas.data?.facetas?.[grupo] ?? []
  const filas = grupo === 'categoria'
    ? filasBrutas.filter(fila => fila.valor !== 'Sistema / Programa')
    : filasBrutas
  const totalConsulta = facetas.data?.total ?? 0
  const sumaMostrada = filas.reduce((acc, fila) => acc + fila.total, 0)
  const maximo = filas.reduce((acc, fila) => Math.max(acc, fila.total), 0)
  const sinValor = Math.max(0, totalConsulta - sumaMostrada)

  return (
    <Sheet
      abierto={abierto}
      alCerrar={cerrar}
      restaurarFoco={restaurarFoco}
      className="right-0"
      titulo="Explorar distribución"
      descripcion="Agrupa los tickets de la consulta actual (hasta 12 valores principales). Haz clic en una fila para filtrar."
    >
      <div className="space-y-4">
        <Select
          etiqueta="Distribuir por"
          value={grupo}
          opciones={Object.entries(ETIQUETA_GRUPOS).map(([valor, etiqueta]) => ({ valor, etiqueta }))}
          onChange={evento => setGrupo(evento.target.value)}
        />

        {facetas.isPending ? (
          <SkeletonPanel filas={5} />
        ) : facetas.isError ? (
          <ErrorState compacto mensaje="No se pudo cargar la distribución." alReintentar={() => void facetas.refetch()} />
        ) : (
          <>
            <div className="explorador-faceta-resumen">
              <div>
                <p className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground">Consulta actual</p>
                <p className="cifra text-lg font-extrabold text-foreground">
                  {numero(totalConsulta)} <span className="text-xs font-medium text-muted-foreground">tickets</span>
                </p>
              </div>
              <div className="text-right">
                <p className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground">Con dato</p>
                <p className="cifra text-sm font-bold text-primary-strong">
                  {numero(sumaMostrada)} {totalConsulta > 0 ? `(${Math.round((sumaMostrada / totalConsulta) * 100)}%)` : ''}
                </p>
              </div>
            </div>

            {filas.length ? (
              <ul className="space-y-2">
                {filas.map((fila, indice) => {
                  const nombre = grupo === 'estado'
                    ? estadoDe(fila.valor).texto
                    : fila.valor === '__sin_categoria__'
                      ? 'Sin clasificar'
                      : fila.nombre
                  const porcentajeTotal = totalConsulta > 0 ? Math.round((fila.total / totalConsulta) * 100) : 0
                  const anchoBarra = maximo > 0 ? Math.max(6, Math.round((fila.total / maximo) * 100)) : 0
                  return (
                    <li key={fila.valor}>
                      <button
                        type="button"
                        className="explorador-faceta-card group"
                        onClick={() => { seleccionar(grupo, fila.valor); cerrar() }}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="flex min-w-0 items-center gap-2">
                            <span className={cn(
                              'cifra inline-flex h-5 min-w-5 shrink-0 items-center justify-center rounded-[var(--radius-badge)] px-1 text-[11px] font-bold',
                              indice === 0
                                ? 'bg-primary text-white'
                                : 'bg-muted text-muted-foreground',
                            )}>
                              #{indice + 1}
                            </span>
                            {grupo === 'estado' ? (
                              <EstadoBadge estado={fila.valor} tamano="sm" />
                            ) : (
                              <span className="min-w-0 flex-1">
                                <span className="block truncate text-sm font-semibold text-foreground group-hover:text-primary-strong">
                                  {nombre}
                                </span>
                                {fila.detalle ? (
                                  <span className="block truncate text-xs text-muted-foreground">
                                    {fila.detalle}
                                  </span>
                                ) : null}
                              </span>
                            )}
                          </span>
                          <span className="flex shrink-0 items-center gap-2">
                            <span className="cifra text-sm font-bold text-foreground">{numero(fila.total)}</span>
                            <span className="cifra rounded-[var(--radius-badge)] bg-muted px-1.5 py-0.5 text-[11px] font-semibold text-muted-foreground">
                              {porcentajeTotal}%
                            </span>
                            <ChevronRight size={14} className="text-muted-foreground/60 transition-transform group-hover:translate-x-0.5 group-hover:text-primary-strong" aria-hidden />
                          </span>
                        </div>
                        <div className="explorador-faceta-barra-fondo" aria-hidden="true">
                          <div className="explorador-faceta-barra-relleno" style={{ width: `${anchoBarra}%` }} />
                        </div>
                      </button>
                    </li>
                  )
                })}
              </ul>
            ) : (
              <div className="explorador-criterio-vacio">
                <p className="text-sm font-medium text-foreground">Sin registros para este criterio</p>
                <p className="mt-0.5 text-xs text-muted-foreground">Ningún ticket de la consulta actual tiene este dato registrado.</p>
              </div>
            )}

            {filas.length > 0 && filas.length < 12 && sinValor > 0 ? (
              <p className="rounded-[var(--radius-control)] border border-border/70 bg-surface-2 px-3 py-2 text-xs text-muted-foreground">
                <strong className="cifra font-semibold text-foreground">{numero(sinValor)}</strong>{' '}
                {sinValor === 1 ? 'ticket no tiene' : 'tickets no tienen'} registrado el campo{' '}
                <strong className="font-semibold text-foreground">{ETIQUETA_GRUPOS[grupo].toLowerCase()}</strong>.
              </p>
            ) : null}
          </>
        )}
      </div>
    </Sheet>
  )
}

export function TicketEnVistaRapida({ id, cerrar, restaurarFoco, regreso }: {
  id: string | undefined; cerrar: () => void; restaurarFoco: () => void; regreso: () => RegresoExplorador
}) {
  const ticket = useTicket(id)
  const navegar = useNavigate()
  const datos = id ? ticket.data : undefined

  const tieneUbicacion = Boolean(datos?.oficina_nombre || datos?.zona_nombre)
  const hayContexto = Boolean(
    tieneUbicacion ||
    datos?.conjunto_nombre ||
    datos?.categoria ||
    datos?.sistema_afectado ||
    datos?.satisfaccion != null,
  )

  return (
    <Sheet
      abierto={Boolean(id)}
      alCerrar={cerrar}
      restaurarFoco={restaurarFoco}
      className="right-0"
      ancho="lg"
      titulo={datos?.codigo ?? 'Vista rápida del ticket'}
      descripcion={datos?.asunto ?? 'Resumen de la incidencia.'}
      pie={datos ? (
        <div className="flex items-center justify-end gap-2">
          <Button variante="secundario" onClick={cerrar}>Cerrar</Button>
          <Button
            variante="primario"
            icono={<ArrowRight size={15} aria-hidden />}
            onClick={() => navegar(`/panel/tickets/${datos.id}`, { state: { regresoExplorador: regreso() } })}
          >
            Abrir ticket completo
          </Button>
        </div>
      ) : undefined}
    >
      {ticket.isPending ? (
        <SkeletonPanel filas={4} />
      ) : ticket.isError ? (
        <ErrorState compacto mensaje="No se pudo abrir el ticket." alReintentar={() => void ticket.refetch()} />
      ) : datos ? (
        <div className="space-y-4">
          {/* Fila 1: 3 tarjetas compactas de Estado, Prioridad y SLA */}
          <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-3">
            <div className="flex flex-col items-start gap-1.5 rounded-[var(--radius-control)] border border-border bg-surface-2/70 px-3 py-2.5">
              <span className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground">Estado</span>
              <EstadoBadge estado={datos.estado} />
            </div>
            <div className="flex flex-col items-start gap-1.5 rounded-[var(--radius-control)] border border-border bg-surface-2/70 px-3 py-2.5">
              <span className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground">Prioridad</span>
              <PrioridadBadge prioridad={datos.prioridad} />
            </div>
            <div className="flex flex-col items-start gap-1.5 rounded-[var(--radius-control)] border border-border bg-surface-2/70 px-3 py-2.5">
              <span className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground">Plazo SLA</span>
              {datos.sla ? (
                <SlaBadge
                  estado={datos.sla.estado}
                  minutos={datos.sla.minutos_restantes}
                  minutosTranscurridos={datos.sla.minutos_transcurridos}
                  activo={datos.sla.activo}
                  modo={datos.sla.modo}
                />
              ) : (
                <span className="text-xs font-medium text-muted-foreground">Sin SLA asignado</span>
              )}
            </div>
          </div>

          {/* Fila 2: Título destacado + Descripción */}
          <section
            className={cn(
              'rounded-[var(--radius-control)] border border-border border-l-[3px] bg-surface-2/60 p-4',
              datos.estado === 'cerrado' || datos.estado === 'resuelto'
                ? 'border-l-slate-500'
                : datos.prioridad === 'critica'
                  ? 'border-l-destructive'
                  : datos.prioridad === 'alta'
                    ? 'border-l-warning'
                    : 'border-l-primary',
            )}
          >
            <p className="text-[11px] font-bold uppercase tracking-wider text-primary-strong">Asunto del ticket</p>
            <h3 className="mt-1 break-words text-base font-extrabold leading-snug text-foreground">
              {datos.asunto || 'Sin asunto registrado'}
            </h3>
            <div className="mt-2.5 border-t border-border/70 pt-2.5">
              <p className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground">Descripción</p>
              {datos.descripcion ? (
                <p className="mt-1 whitespace-pre-wrap break-words text-sm leading-relaxed text-foreground">
                  {datos.descripcion}
                </p>
              ) : (
                <p className="mt-1 text-sm italic text-muted-foreground">Sin descripción registrada.</p>
              )}
            </div>
          </section>

          {/* Fila 3: Personas involucradas (aireado y con avatares) */}
          <section className="rounded-[var(--radius-control)] border border-border bg-surface p-3.5">
            <h3 className="mb-3 flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-muted-foreground">
              <Users size={13} className="text-primary" aria-hidden />
              <span>Personas involucradas</span>
            </h3>
            <dl className="grid gap-3 sm:grid-cols-2">
              <div className="rounded-[var(--radius-control)] border border-border/60 bg-surface-2/50 px-3 py-2">
                <dt className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">Persona afectada</dt>
                <dd className="mt-1.5 flex min-w-0 items-center gap-2">
                  {datos.reporte_para !== 'oficina' && datos.afectado_id ? (
                    <AvatarTecnico
                      id={datos.afectado_id}
                      nombre={datos.afectado_nombre || 'Persona'}
                      tieneFoto={datos.afectado_tiene_foto}
                      tamano="sm"
                    />
                  ) : null}
                  <span className="min-w-0 break-words text-sm font-semibold text-foreground">
                    {datos.reporte_para === 'oficina' ? 'Reporte de oficina' : datos.afectado_nombre || '—'}
                  </span>
                </dd>
              </div>
              <div className="rounded-[var(--radius-control)] border border-border/60 bg-surface-2/50 px-3 py-2">
                <dt className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">Reportante</dt>
                <dd className="mt-1.5 flex min-w-0 items-center gap-2">
                  {datos.reportante_id ? (
                    <AvatarTecnico
                      id={datos.reportante_id}
                      nombre={datos.reportante_nombre || 'Persona'}
                      tieneFoto={datos.reportante_tiene_foto}
                      tamano="sm"
                    />
                  ) : null}
                  <span className="min-w-0 break-words text-sm font-semibold text-foreground">
                    {datos.reportante_nombre || '—'}
                  </span>
                </dd>
              </div>
              <div className="rounded-[var(--radius-control)] border border-border/60 bg-surface-2/50 px-3 py-2 sm:col-span-2">
                <dt className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">Técnico responsable</dt>
                <dd className="mt-1.5">
                  {datos.tecnico_nombre ? (
                    <span className="flex min-w-0 items-center gap-2">
                      {datos.tecnico_id ? (
                        <AvatarTecnico
                          id={datos.tecnico_id}
                          nombre={datos.tecnico_nombre}
                          tieneFoto={datos.tecnico_tiene_foto}
                          tamano="sm"
                        />
                      ) : null}
                      <Wrench size={13} className="shrink-0 text-primary" aria-hidden />
                      <span className="min-w-0 break-words text-sm font-semibold text-foreground">{datos.tecnico_nombre}</span>
                    </span>
                  ) : (
                    <span className="inline-flex items-center gap-1 rounded-full border border-warning-borde bg-warning-soft px-2.5 py-0.5 text-xs font-semibold text-warning-strong">
                      <UserMinus size={12} className="shrink-0" aria-hidden />
                      <span>Sin asignar</span>
                    </span>
                  )}
                </dd>
              </div>
            </dl>
          </section>

          {/* Fila 4: Ubicación y clasificación (con íconos dedicados) */}
          {hayContexto ? (
            <section className="rounded-[var(--radius-control)] border border-border bg-surface p-3.5">
              <h3 className="mb-3 flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-muted-foreground">
                <Tag size={13} className="text-ai" aria-hidden />
                <span>Ubicación y clasificación</span>
              </h3>
              <dl className="grid gap-2.5 sm:grid-cols-2">
                {tieneUbicacion ? (
                  <div className="flex items-start gap-2.5 rounded-[var(--radius-control)] border border-border/60 bg-surface-2/50 px-3 py-2 sm:col-span-2">
                    <span className="mt-0.5 grid size-7 shrink-0 place-items-center rounded-[var(--radius-badge)] bg-ai-soft text-ai-strong">
                      <Building2 size={14} aria-hidden />
                    </span>
                    <div className="min-w-0 flex-1">
                      <dt className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">Ubicación</dt>
                      <dd className="mt-0.5 break-words text-sm font-semibold text-foreground">
                        {datos.oficina_nombre || 'Sin oficina'}
                      </dd>
                      {datos.zona_nombre ? (
                        <p className="truncate text-xs text-muted-foreground">{datos.zona_nombre}</p>
                      ) : null}
                    </div>
                  </div>
                ) : null}

                {datos.conjunto_nombre ? (
                  <div className="flex items-start gap-2.5 rounded-[var(--radius-control)] border border-border/60 bg-surface-2/50 px-3 py-2">
                    <span className="mt-0.5 grid size-7 shrink-0 place-items-center rounded-[var(--radius-badge)] bg-primary-soft text-primary-strong">
                      <Monitor size={14} aria-hidden />
                    </span>
                    <div className="min-w-0 flex-1">
                      <dt className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">Conjunto</dt>
                      <dd className="mt-0.5 break-words text-sm font-semibold text-foreground">{datos.conjunto_nombre}</dd>
                    </div>
                  </div>
                ) : null}

                {datos.categoria ? (
                  <div className="flex items-start gap-2.5 rounded-[var(--radius-control)] border border-border/60 bg-surface-2/50 px-3 py-2">
                    <span className="mt-0.5 grid size-7 shrink-0 place-items-center rounded-[var(--radius-badge)] bg-warning-soft text-warning-strong">
                      <Tag size={14} aria-hidden />
                    </span>
                    <div className="min-w-0 flex-1">
                      <dt className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">Categoría</dt>
                      <dd className="mt-0.5 break-words text-sm font-semibold text-foreground">{datos.categoria}</dd>
                    </div>
                  </div>
                ) : null}

                {datos.sistema_afectado ? (
                  <div className="flex items-start gap-2.5 rounded-[var(--radius-control)] border border-border/60 bg-surface-2/50 px-3 py-2">
                    <span className="mt-0.5 grid size-7 shrink-0 place-items-center rounded-[var(--radius-badge)] bg-ai-soft text-ai-strong">
                      <AppWindow size={14} aria-hidden />
                    </span>
                    <div className="min-w-0 flex-1">
                      <dt className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">Programa específico</dt>
                      <dd className="mt-0.5 break-words text-sm font-semibold text-foreground">{datos.sistema_afectado}</dd>
                    </div>
                  </div>
                ) : null}

                {typeof datos.satisfaccion === 'number' ? (
                  <div className="flex items-start gap-2.5 rounded-[var(--radius-control)] border border-border/60 bg-surface-2/50 px-3 py-2">
                    <span className="mt-0.5 grid size-7 shrink-0 place-items-center rounded-[var(--radius-badge)] bg-warning-soft text-warning-strong">
                      <Star size={14} aria-hidden />
                    </span>
                    <div className="min-w-0 flex-1">
                      <dt className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">Valoración</dt>
                      <dd className="cifra mt-0.5 text-sm font-semibold text-foreground">{datos.satisfaccion} / 5</dd>
                    </div>
                  </div>
                ) : null}
              </dl>
            </section>
          ) : null}

          {/* Fila 4: Equipo y Fechas lado a lado */}
          <div className="grid gap-3 sm:grid-cols-2">
            <section className="rounded-[var(--radius-control)] border border-border bg-surface p-3.5">
              <h3 className="mb-2 text-[11px] font-bold uppercase tracking-wider text-muted-foreground">Equipo vinculado</h3>
              <EquipoTicket ticket={datos} />
            </section>
            <section className="rounded-[var(--radius-control)] border border-border bg-surface p-3.5">
              <h3 className="mb-2 text-[11px] font-bold uppercase tracking-wider text-muted-foreground">Fechas y tiempo</h3>
              <FechasTicket ticket={datos} />
            </section>
          </div>

          {/* Fila 5: Diagnóstico */}
          <section className="rounded-[var(--radius-control)] border border-border bg-surface p-3.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground">Diagnóstico técnico</h3>
              {datos.falla_fisica_confirmada ? (
                <span className="inline-flex items-center rounded-[var(--radius-badge)] border border-destructive-borde bg-destructive-soft px-2 py-0.5 text-[11px] font-bold text-destructive-strong">
                  Falla física confirmada
                </span>
              ) : null}
            </div>
            {datos.diagnostico_causa ? (
              <p className="mt-1.5 break-words text-sm text-foreground">{datos.diagnostico_causa}</p>
            ) : (
              <p className="mt-1 text-sm italic text-muted-foreground">Causa pendiente de diagnóstico.</p>
            )}
          </section>
        </div>
      ) : null}
    </Sheet>
  )
}
