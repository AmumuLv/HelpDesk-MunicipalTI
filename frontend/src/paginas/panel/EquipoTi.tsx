/**
 * Panel ejecutivo de Equipo TI, disponibilidad, horarios, ausencias y calendario semanal.
 *
 * Permite al administrador supervisar de un vistazo quién está disponible, cuál es
 * la carga real de tickets abiertos/en espera de cada integrante, su valoración de
 * atención y gestionar jornadas o ausencias sin perder contexto.
 */

import { useQueryClient } from '@tanstack/react-query'
import {
  Activity,
  ArrowDownWideNarrow,
  ArrowUpAZ,
  ArrowUpRight,
  Box,
  BriefcaseBusiness,
  Building2,
  CalendarDays,
  CalendarOff,
  CheckCircle2,
  ChevronRight,
  Clock,
  ExternalLink,
  Gauge,
  Info,
  Layers,
  Mail,
  Minus,
  Plus,
  Save,
  Shield,
  SlidersHorizontal,
  Star,
  Ticket,
  Trash2,
  UserCheck,
  UserPlus,
  UserRound,
  Users,
  Wrench,
  type LucideIcon,
} from 'lucide-react'
import { useEffect, useMemo, useState } from 'react'
import { Link, useLocation, useSearchParams } from 'react-router-dom'

import { api, erroresDeValidacion } from '../../api/cliente'
import { useAusencias, usePanelEquipo, useTecnicos, useTickets } from '../../api/hooks'
import type { Ausencia } from '../../api/tipos'
import { Button } from '../../componentes/base/Button'
import { Input, SearchInput } from '../../componentes/base/Campo'
import {
  EmptyState,
  ErrorState,
  Nota,
  PageHeader,
  Panel,
  SkeletonPanel,
} from '../../componentes/base/Estructura'
import { ConfirmDialog, DialogModal, Sheet } from '../../componentes/base/Sobreposiciones'
import { AvatarTecnico } from '../../componentes/dominio/AvatarTecnico'
import { DisponibilidadBadge, EstadoBadge, PrioridadBadge } from '../../componentes/dominio/Badge'
import { CalendarioEquipoTi } from '../../componentes/dominio/CalendarioEquipoTi'
import { Paginacion } from '../../componentes/dominio/DataTable'
import { TicketEnVistaRapida } from '../../componentes/dominio/ExploradorTickets'
import { SelectorResponsableRico } from '../../componentes/dominio/FiltrosRicos'
import { HorarioTecnico } from '../../componentes/dominio/HorarioTecnico'
import { fechaCorta, hoy, numero, plural } from '../../dominio/formato'
import { useAvisos } from '../../estado/useAvisos'
import { useSesion } from '../../estado/useSesion'
import { cn } from '../../lib/cn'

type PestanaEquipo = 'disponibilidad' | 'horarios' | 'ausencias' | 'calendario' | 'capacidad'
type FiltroEquipo = 'todos' | 'disponibles' | 'pendientes' | 'ausentes'
type OrdenEquipo = 'carga' | 'nombre'

const INTEGRANTES_POR_PAGINA = 8
const AUSENCIAS_POR_PAGINA = 8
const TIPOS_AUSENCIA = [
  { valor: 'Vacaciones', etiqueta: 'Vacaciones' },
  { valor: 'Permiso', etiqueta: 'Permiso' },
  { valor: 'Capacitacion', etiqueta: 'Capacitación' },
  { valor: 'Enfermedad', etiqueta: 'Enfermedad' },
  { valor: 'Licencia', etiqueta: 'Licencia' },
  { valor: 'Otros', etiqueta: 'Otros' },
] as const

export function EquipoTi() {
  const { pathname, search } = useLocation()
  const sesion = useSesion()
  const avisos = useAvisos()
  const invalidar = useQueryClient()
  const [parametros, setParametros] = useSearchParams()
  const [ticketVistaRapidaId, setTicketVistaRapidaId] = useState<string | null>(null)
  const [tecnicoTickets, setTecnicoTickets] = useState<{
    id: string
    nombre: string
    capacidad: number
    abiertos: number
  } | null>(null)

  const panel = usePanelEquipo()
  const tecnicos = useTecnicos()
  const puedeEditarTodos = sesion.puede('horarios.editar_todos')
  const puedeEditarPropio = sesion.puede('horarios.editar_propio')
  const puedeVerTodos = sesion.puede('horarios.ver_todos')

  const tabSolicitado = parametros.get('tab') || 'disponibilidad'
  const pestana: PestanaEquipo =
    tabSolicitado === 'horarios' ||
    tabSolicitado === 'ausencias' ||
    tabSolicitado === 'calendario' ||
    tabSolicitado === 'capacidad'
      ? tabSolicitado
      : 'disponibilidad'

  const seleccionado = parametros.get('tecnico_id') || sesion.usuario?.id || tecnicos.data?.items[0]?.id || ''
  const tecnico = tecnicos.data?.items.find((t) => t.id === seleccionado)

  const [buscarEquipo, setBuscarEquipo] = useState('')
  const [ordenEquipo, setOrdenEquipo] = useState<OrdenEquipo>('carga')
  const [filtroAusencias, setFiltroAusencias] = useState(parametros.get('tecnico_id') || '')
  const [paginaEquipo, setPaginaEquipo] = useState(1)
  const [paginaAusencias, setPaginaAusencias] = useState(1)
  const [periodo, setPeriodo] = useState<'vigentes' | 'todas'>('vigentes')

  const ausencias = useAusencias({ tecnico_id: puedeVerTodos ? filtroAusencias || undefined : sesion.usuario?.id })

  const [creando, setCreando] = useState(false)
  const [tecnicoId, setTecnicoId] = useState('')
  const [tipo, setTipo] = useState('Vacaciones')
  const [inicio, setInicio] = useState(hoy())
  const [fin, setFin] = useState(hoy())
  const [motivo, setMotivo] = useState('')
  const [guardando, setGuardando] = useState(false)
  const [errores, setErrores] = useState<Record<string, string>>({})
  const [errorGeneral, setErrorGeneral] = useState<string | null>(null)
  const [borrando, setBorrando] = useState<Ausencia | null>(null)
  const [eliminando, setEliminando] = useState(false)

  useEffect(() => {
    document.title = 'Equipo TI y horarios · Mesa de Ayuda TI'
  }, [])

  const refrescar = () =>
    Promise.all([
      invalidar.invalidateQueries({ queryKey: ['equipo-ti'] }),
      invalidar.invalidateQueries({ queryKey: ['ausencias'] }),
      invalidar.invalidateQueries({ queryKey: ['usuario'] }),
      invalidar.invalidateQueries({ queryKey: ['instalacion'] }),
    ])

  const registrar = async (evento: React.FormEvent) => {
    evento.preventDefault()
    if (guardando || !tecnicoId || !inicio || !fin || fin < inicio) return
    setGuardando(true)
    setErrores({})
    setErrorGeneral(null)
    try {
      await api.crear('/ausencias', {
        tecnico_id: tecnicoId,
        tipo,
        inicio,
        fin,
        motivo: motivo.trim() || undefined,
      })
      await refrescar()
      setCreando(false)
      setMotivo('')
      setParametros({ tab: 'ausencias' })
      setFiltroAusencias(puedeVerTodos ? tecnicoId : '')
      avisos.exito('Ausencia registrada')
    } catch (fallo) {
      setErrores(erroresDeValidacion(fallo))
      setErrorGeneral(fallo instanceof Error ? fallo.message : 'No se pudo registrar la ausencia.')
    } finally {
      setGuardando(false)
    }
  }

  const eliminar = async () => {
    if (!borrando || eliminando) return
    setEliminando(true)
    try {
      await api.borrar(`/ausencias/${borrando.id}`)
      await refrescar()
      setBorrando(null)
      avisos.exito('Ausencia eliminada')
    } catch (fallo) {
      avisos.desdeError(fallo)
    } finally {
      setEliminando(false)
    }
  }

  const personas = useMemo(() => panel.data?.items ?? [], [panel.data?.items])
  const puedeEditarCapacidad = sesion.esAdmin || puedeEditarTodos
  const [capacidadesEdit, setCapacidadesEdit] = useState<Record<string, string>>({})
  const [capacidadMasiva, setCapacidadMasiva] = useState('8')
  const [guardandoCapacidades, setGuardandoCapacidades] = useState(false)

  useEffect(() => {
    if (!personas.length) return
    setCapacidadesEdit((prev) => {
      const siguiente: Record<string, string> = {}
      for (const p of personas) {
        siguiente[p.tecnico_id] = prev[p.tecnico_id] ?? String(p.capacidad_diaria || 8)
      }
      return siguiente
    })
  }, [personas])

  const cambiosCapacidad = useMemo(() => {
    const lista: { id: string; valor: number }[] = []
    let hayInvalidos = false
    for (const p of personas) {
      const raw = capacidadesEdit[p.tecnico_id]
      if (raw === undefined) continue
      const num = Number(raw)
      if (!Number.isInteger(num) || num < 1 || num > 40) {
        hayInvalidos = true
        continue
      }
      if (num !== (p.capacidad_diaria || 8)) {
        lista.push({ id: p.tecnico_id, valor: num })
      }
    }
    return { lista, hayInvalidos }
  }, [personas, capacidadesEdit])

  const aplicarATodos = () => {
    const num = Number(capacidadMasiva)
    if (!Number.isInteger(num) || num < 1 || num > 40) {
      avisos.aviso('Ingresa un número entero entre 1 y 40.')
      return
    }
    const siguiente: Record<string, string> = {}
    for (const p of personas) siguiente[p.tecnico_id] = String(num)
    setCapacidadesEdit(siguiente)
  }

  const guardarCapacidades = async () => {
    if (!puedeEditarCapacidad || guardandoCapacidades || cambiosCapacidad.hayInvalidos || !cambiosCapacidad.lista.length) return
    setGuardandoCapacidades(true)
    try {
      await Promise.all(
        cambiosCapacidad.lista.map((item) =>
          api.editar(`/equipo-ti/${item.id}/perfil`, { capacidad_diaria: item.valor }),
        ),
      )
      await Promise.all([
        refrescar(),
        invalidar.invalidateQueries({ queryKey: ['analitica', 'resumen'] }),
      ])
      avisos.exito(
        cambiosCapacidad.lista.length === 1
          ? 'Capacidad diaria actualizada'
          : `Capacidad diaria actualizada para ${cambiosCapacidad.lista.length} integrantes`,
      )
    } catch (fallo) {
      avisos.desdeError(fallo)
    } finally {
      setGuardandoCapacidades(false)
    }
  }
  const filtroParam = parametros.get('filtro')
  const filtroEquipo: FiltroEquipo =
    filtroParam === 'disponibles' || filtroParam === 'ausentes' || filtroParam === 'pendientes'
      ? filtroParam
      : 'todos'

  const resumenEquipo = useMemo(() => {
    const disponibles = personas.filter((t) => t.estado === 'disponible').length
    const ausentes = personas.filter((t) => t.ausencias.length > 0).length
    const conPendientes = personas.filter((t) => t.carga_asignados > 0).length
    const totalAbiertos = personas.reduce((acc, t) => acc + t.carga_asignados, 0)
    const totalEspera = personas.reduce((acc, t) => acc + t.carga_espera, 0)
    const admins = personas.filter((t) => t.rol === 'administrador').length
    const tecnicosSolo = personas.length - admins
    const maxCarga = Math.max(1, ...personas.map((t) => t.carga_asignados))
    const valorados = personas.filter((t) => t.satisfaccion_atencion != null && (t.valoraciones_atencion ?? 0) > 0)
    const promedioSatisfaccion = valorados.length
      ? valorados.reduce((acc, t) => acc + (t.satisfaccion_atencion ?? 0), 0) / valorados.length
      : null
    return {
      disponibles,
      ausentes,
      conPendientes,
      totalAbiertos,
      totalEspera,
      admins,
      tecnicosSolo,
      maxCarga,
      promedioSatisfaccion,
    }
  }, [personas])

  const personasFiltradas = useMemo(() => {
    const consulta = buscarEquipo.trim().toLocaleLowerCase('es')
    const filtradas = personas.filter((t) => {
      if (filtroEquipo === 'disponibles' && t.estado !== 'disponible') return false
      if (filtroEquipo === 'ausentes' && t.ausencias.length === 0) return false
      if (filtroEquipo === 'pendientes' && t.carga_asignados <= 0) return false
      if (!consulta) return true
      return (
        t.tecnico_nombre.toLocaleLowerCase('es').includes(consulta) ||
        (t.email ?? '').toLocaleLowerCase('es').includes(consulta) ||
        (t.cargo ?? '').toLocaleLowerCase('es').includes(consulta)
      )
    })

    return [...filtradas].sort((a, b) => {
      if (ordenEquipo === 'carga') {
        if (b.carga_asignados !== a.carga_asignados) return b.carga_asignados - a.carga_asignados
        return a.tecnico_nombre.localeCompare(b.tecnico_nombre, 'es')
      }
      return a.tecnico_nombre.localeCompare(b.tecnico_nombre, 'es')
    })
  }, [personas, filtroEquipo, buscarEquipo, ordenEquipo])

  const filtrarEquipo = (filtro: FiltroEquipo) => {
    setPaginaEquipo(1)
    setParametros({ tab: 'disponibilidad', filtro })
  }

  const hoyIso = hoy()
  const ausenciasVigentes = useMemo(
    () => (ausencias.data?.items ?? []).filter((a) => a.fin >= hoyIso),
    [ausencias.data?.items, hoyIso],
  )
  const visibles = periodo === 'todas' ? (ausencias.data?.items ?? []) : ausenciasVigentes

  const paginaEquipoActual = Math.min(paginaEquipo, Math.max(1, Math.ceil(personasFiltradas.length / INTEGRANTES_POR_PAGINA)))
  const paginaAusenciasActual = Math.min(paginaAusencias, Math.max(1, Math.ceil(visibles.length / AUSENCIAS_POR_PAGINA)))

  const personasSelectables = useMemo(
    () => (tecnicos.data?.items ?? []).map((t) => ({ id: t.id, nombre: t.nombre, tiene_foto: t.tiene_foto })),
    [tecnicos.data?.items],
  )

  const kpis: {
    filtro: FiltroEquipo
    etiqueta: string
    valor: number
    badges: { texto: string; tono: string; punto?: string }[]
    icono: LucideIcon
    barraColor: string
    colorIcono: string
    bordeActivo: string
  }[] = [
    {
      filtro: 'todos',
      etiqueta: 'Integrantes TI',
      valor: personas.length,
      badges: [
        { texto: `${numero(resumenEquipo.tecnicosSolo)} técnicos`, tono: 'bg-blue-50 text-blue-700 dark:bg-blue-950/60 dark:text-blue-300' },
        { texto: `${numero(resumenEquipo.admins)} admins`, tono: 'bg-amber-50 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300' },
      ],
      icono: Users,
      barraColor: 'bg-blue-600 dark:bg-blue-500',
      colorIcono: 'bg-blue-500/15 text-blue-700 dark:text-blue-300',
      bordeActivo: 'border-blue-500/60 ring-2 ring-blue-500/20',
    },
    {
      filtro: 'disponibles',
      etiqueta: 'Disponibles ahora',
      valor: resumenEquipo.disponibles,
      badges: [
        resumenEquipo.disponibles > 0
          ? { texto: 'En turno activo', tono: 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300', punto: 'bg-emerald-500' }
          : { texto: 'Sin turno activo ahora', tono: 'bg-surface-2 text-muted-foreground', punto: 'bg-slate-400' },
      ],
      icono: UserCheck,
      barraColor: 'bg-emerald-500',
      colorIcono: 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300',
      bordeActivo: 'border-emerald-500/60 ring-2 ring-emerald-500/20',
    },
    {
      filtro: 'ausentes',
      etiqueta: 'Ausentes hoy',
      valor: resumenEquipo.ausentes,
      badges: [
        resumenEquipo.ausentes > 0
          ? { texto: 'Con ausencia registrada', tono: 'bg-amber-50 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300', punto: 'bg-amber-500' }
          : { texto: 'Sin ausencias hoy', tono: 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300', punto: 'bg-emerald-500' },
      ],
      icono: CalendarOff,
      barraColor: 'bg-amber-500',
      colorIcono: 'bg-amber-500/15 text-amber-700 dark:text-amber-300',
      bordeActivo: 'border-amber-500/60 ring-2 ring-amber-500/20',
    },
    {
      filtro: 'pendientes',
      etiqueta: 'Tickets abiertos',
      valor: resumenEquipo.totalAbiertos,
      badges: [
        { texto: `${numero(resumenEquipo.totalEspera)} en espera`, tono: 'bg-cyan-50 text-cyan-800 dark:bg-cyan-950/60 dark:text-cyan-300' },
        resumenEquipo.promedioSatisfaccion != null
          ? { texto: `★ ${resumenEquipo.promedioSatisfaccion.toFixed(1)}/5`, tono: 'bg-amber-50 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300' }
          : { texto: `${numero(resumenEquipo.conPendientes)} con carga`, tono: 'bg-surface-2 text-muted-foreground' },
      ],
      icono: Ticket,
      barraColor: 'bg-cyan-600 dark:bg-cyan-400',
      colorIcono: 'bg-cyan-500/15 text-cyan-700 dark:text-cyan-300',
      bordeActivo: 'border-cyan-500/60 ring-2 ring-cyan-500/20',
    },
  ]

  const pestanas: { valor: PestanaEquipo; etiqueta: string; icono: LucideIcon; contador?: number }[] = [
    { valor: 'disponibilidad', etiqueta: 'Disponibilidad', icono: Users, contador: personas.length },
    { valor: 'horarios', etiqueta: 'Horarios', icono: Clock },
    { valor: 'ausencias', etiqueta: 'Ausencias', icono: CalendarOff, contador: ausenciasVigentes.length },
    { valor: 'calendario', etiqueta: 'Calendario semanal', icono: CalendarDays },
    { valor: 'capacidad', etiqueta: 'Capacidad', icono: Gauge },
  ]

  return (
    <div className="flex min-w-0 flex-col gap-5">
      <PageHeader
        titulo="Equipo TI y horarios"
        descripcion="Disponibilidad en tiempo real, carga de tickets, valoraciones, jornadas y ausencias del personal de soporte."
        acciones={
          <>
            {sesion.esAdmin ? (
              <Button asChild variante="secundario">
                <Link to="/panel/usuarios?crear=tecnico">
                  <UserPlus size={16} aria-hidden="true" />
                  Registrar técnico
                </Link>
              </Button>
            ) : null}
            {puedeEditarTodos || puedeEditarPropio ? (
              <Button
                variante="primario"
                icono={<Plus size={16} aria-hidden="true" />}
                onClick={() => {
                  setTecnicoId(seleccionado)
                  setInicio(hoy())
                  setFin(hoy())
                  setMotivo('')
                  setErrores({})
                  setErrorGeneral(null)
                  setCreando(true)
                }}
              >
                Registrar ausencia
              </Button>
            ) : null}
          </>
        }
      />

      {/* 4 KPIs ejecutivos interactivos con barra superior de color */}
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {kpis.map((kpi) => {
          const IconoKpi = kpi.icono
          const seleccionadoKpi = pestana === 'disponibilidad' && filtroEquipo === kpi.filtro
          return (
            <button
              key={kpi.filtro}
              type="button"
              aria-pressed={seleccionadoKpi}
              onClick={() => filtrarEquipo(kpi.filtro)}
              className={cn(
                'group relative flex flex-col overflow-hidden rounded-2xl border bg-surface p-4 pt-4.5 text-left shadow-xs transition-all hover:-translate-y-0.5 hover:shadow-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
                seleccionadoKpi ? kpi.bordeActivo : 'border-border hover:border-primary/40',
              )}
            >
              <span className={cn('absolute inset-x-0 top-0 h-1', kpi.barraColor)} aria-hidden="true" />
              <div className="flex items-start justify-between gap-2">
                <span className="text-[11px] font-bold tracking-wider text-muted-foreground uppercase">
                  {kpi.etiqueta}
                </span>
                <span className={cn('flex size-9 shrink-0 items-center justify-center rounded-xl', kpi.colorIcono)}>
                  <IconoKpi size={17} aria-hidden="true" />
                </span>
              </div>
              <p className="mt-2 text-3xl font-bold tracking-tight tabular-nums text-foreground">
                {panel.isLoading ? '—' : numero(kpi.valor)}
              </p>
              <div className="mt-3 flex items-center justify-between gap-2 border-t border-border/60 pt-2.5">
                <div className="flex min-w-0 flex-wrap items-center gap-1.5">
                  {kpi.badges.map((badge) => (
                    <span
                      key={badge.texto}
                      className={cn(
                        'inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-[11px] font-bold',
                        badge.tono,
                      )}
                    >
                      {badge.punto ? <span className={cn('size-1.5 shrink-0 rounded-full', badge.punto)} aria-hidden="true" /> : null}
                      <span className="truncate">{badge.texto}</span>
                    </span>
                  ))}
                </div>
                <span
                  className={cn(
                    'flex size-6 shrink-0 items-center justify-center rounded-full transition-all group-hover:translate-x-0.5',
                    seleccionadoKpi
                      ? 'bg-primary-soft text-primary-strong'
                      : 'bg-surface-2/80 text-muted-foreground group-hover:bg-primary-soft group-hover:text-primary-strong',
                  )}
                  aria-hidden="true"
                >
                  <ChevronRight size={13} />
                </span>
              </div>
            </button>
          )
        })}
      </div>

      {/* Pestañas segmentadas con iconos */}
      <nav
        aria-label="Secciones de Equipo TI"
        className="flex flex-wrap items-center gap-1.5 rounded-xl border border-border bg-surface-2/60 p-1.5"
      >
        {pestanas.map((item) => {
          const IconoTab = item.icono
          const activa = pestana === item.valor
          return (
            <button
              key={item.valor}
              type="button"
              onClick={() => setParametros({ tab: item.valor })}
              aria-current={activa ? 'page' : undefined}
              className={cn(
                'inline-flex items-center gap-2 rounded-lg px-3.5 py-2 text-sm font-semibold transition-all',
                activa
                  ? 'bg-surface text-primary-strong shadow-xs ring-1 ring-primary/30'
                  : 'text-muted-foreground hover:bg-surface/60 hover:text-foreground',
              )}
            >
              <IconoTab size={16} aria-hidden="true" />
              <span>{item.etiqueta}</span>
              {typeof item.contador === 'number' ? (
                <span
                  className={cn(
                    'rounded-full px-2 py-0.5 text-[11px] font-bold tabular-nums',
                    activa ? 'bg-primary/12 text-primary-strong' : 'bg-surface text-muted-foreground',
                  )}
                >
                  {numero(item.contador)}
                </span>
              ) : null}
            </button>
          )
        })}
      </nav>

      {/* ══ PESTAÑA DISPONIBILIDAD ═══════════════════════════════ */}
      {pestana === 'disponibilidad' ? (
        <Panel
          titulo={
            <span className="flex items-center gap-2">
              <Users size={18} className="text-primary-strong" aria-hidden="true" />
              <span>Estado y carga del equipo TI</span>
              <span className="inline-flex items-center rounded-full border border-border bg-surface-2 px-2.5 py-0.5 text-xs font-bold tabular-nums text-foreground">
                {numero(personasFiltradas.length)}
              </span>
            </span>
          }
          descripcion="Vista operativa por integrante: disponibilidad actual, carga de tickets abiertos/en espera y valoración de atención."
        >
          <div className="flex flex-col gap-4">
            {/* Barra de filtros + búsqueda + orden */}
            <div className="flex flex-col gap-3 rounded-xl border border-border bg-surface-2/40 p-3 lg:flex-row lg:items-center lg:justify-between">
              <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label="Filtrar integrantes">
                {(
                  [
                    { valor: 'todos', etiqueta: 'Todo el equipo', total: personas.length },
                    { valor: 'disponibles', etiqueta: 'Disponibles', total: resumenEquipo.disponibles },
                    { valor: 'pendientes', etiqueta: 'Con carga', total: resumenEquipo.conPendientes },
                    { valor: 'ausentes', etiqueta: 'Ausentes hoy', total: resumenEquipo.ausentes },
                  ] as const
                ).map((op) => {
                  const activo = filtroEquipo === op.valor
                  return (
                    <button
                      key={op.valor}
                      type="button"
                      aria-pressed={activo}
                      onClick={() => filtrarEquipo(op.valor)}
                      className={cn(
                        'inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-semibold transition-colors',
                        activo
                          ? 'border-primary bg-primary text-primary-foreground shadow-2xs'
                          : 'border-border bg-surface text-foreground hover:border-primary/40 hover:bg-primary/5',
                      )}
                    >
                      <span>{op.etiqueta}</span>
                      <span
                        className={cn(
                          'rounded-full px-1.5 py-0.5 text-[10px] font-bold tabular-nums',
                          activo ? 'bg-white/20 text-white' : 'bg-surface-2 text-muted-foreground',
                        )}
                      >
                        {numero(op.total)}
                      </span>
                    </button>
                  )
                })}
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <div className="inline-flex rounded-full border border-border bg-surface p-0.5" role="group" aria-label="Ordenar integrantes">
                  <button
                    type="button"
                    onClick={() => setOrdenEquipo('carga')}
                    className={cn(
                      'inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-xs font-semibold transition-colors',
                      ordenEquipo === 'carga'
                        ? 'bg-primary/12 text-primary-strong'
                        : 'text-muted-foreground hover:text-foreground',
                    )}
                  >
                    <ArrowDownWideNarrow size={13} aria-hidden="true" />
                    Mayor carga
                  </button>
                  <button
                    type="button"
                    onClick={() => setOrdenEquipo('nombre')}
                    className={cn(
                      'inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-xs font-semibold transition-colors',
                      ordenEquipo === 'nombre'
                        ? 'bg-primary/12 text-primary-strong'
                        : 'text-muted-foreground hover:text-foreground',
                    )}
                  >
                    <ArrowUpAZ size={13} aria-hidden="true" />
                    Nombre
                  </button>
                </div>

                <div className="w-full sm:w-56">
                  <SearchInput
                    etiqueta="Buscar integrante TI"
                    ocultarEtiqueta
                    placeholder="Nombre, correo o cargo..."
                    valor={buscarEquipo}
                    alCambiar={(texto) => {
                      setBuscarEquipo(texto)
                      setPaginaEquipo(1)
                    }}
                  />
                </div>
              </div>
            </div>

            {/* Tarjetas de integrantes */}
            {panel.isLoading ? (
              <SkeletonPanel filas={4} />
            ) : panel.isError ? (
              <ErrorState mensaje="No pudimos cargar el equipo." alReintentar={() => void panel.refetch()} />
            ) : !personasFiltradas.length ? (
              <EmptyState
                titulo="Sin integrantes en esta vista"
                descripcion="No encontramos integrantes del equipo TI que coincidan con el filtro seleccionado."
                icono={<Users size={24} className="text-muted-foreground" aria-hidden="true" />}
                accion={
                  filtroEquipo !== 'todos' || buscarEquipo.trim() ? (
                    <Button
                      variante="secundario"
                      tamano="sm"
                      onClick={() => {
                        setBuscarEquipo('')
                        filtrarEquipo('todos')
                      }}
                    >
                      Ver todo el equipo
                    </Button>
                  ) : undefined
                }
              />
            ) : (
              <>
                <div className="grid grid-cols-1 gap-3.5 md:grid-cols-2">
                  {personasFiltradas
                    .slice((paginaEquipoActual - 1) * INTEGRANTES_POR_PAGINA, paginaEquipoActual * INTEGRANTES_POR_PAGINA)
                    .map((t) => {
                      const esAdmin = t.rol === 'administrador'
                      const capacidadMaxima = Math.max(1, t.capacidad_diaria || 8)
                      const abiertos = t.carga_asignados ?? 0
                      const porcentajeReal = Math.min(100, Math.round((abiertos / capacidadMaxima) * 100))
                      const saturado = abiertos >= capacidadMaxima
                      const cargaAlta = !saturado && porcentajeReal >= 70
                      const calificacion = t.satisfaccion_atencion
                      const estrellasLlenas = calificacion != null ? Math.round(calificacion) : 0

                      return (
                        <article
                          key={t.tecnico_id}
                          className="flex flex-col justify-between overflow-hidden rounded-2xl border border-border bg-surface shadow-2xs transition-all hover:border-primary/40 hover:shadow-xs"
                        >
                          <div className="p-4">
                            {/* Cabecera de persona: avatar + nombre + rol + disponibilidad */}
                            <div className="flex items-start justify-between gap-3">
                              <div className="flex min-w-0 items-start gap-3">
                                <AvatarTecnico id={t.tecnico_id} nombre={t.tecnico_nombre} tieneFoto={t.tiene_foto} tamano="md" />
                                <div className="min-w-0">
                                  <Link
                                    to={`/panel/usuarios/${t.tecnico_id}`}
                                    className="block truncate text-sm font-bold text-foreground hover:text-primary-strong hover:underline"
                                    title={t.tecnico_nombre}
                                  >
                                    {t.tecnico_nombre}
                                  </Link>
                                  <div className="mt-1 flex flex-wrap items-center gap-1.5">
                                    <span
                                      className={cn(
                                        'inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[11px] font-bold',
                                        esAdmin
                                          ? 'border-amber-500/45 bg-amber-500/15 text-amber-800 dark:border-amber-400/45 dark:bg-amber-500/20 dark:text-amber-200'
                                          : 'border-cyan-500/45 bg-cyan-500/15 text-cyan-800 dark:border-cyan-400/45 dark:bg-cyan-500/20 dark:text-cyan-200',
                                      )}
                                    >
                                      {esAdmin ? <Shield size={11} aria-hidden="true" /> : <Wrench size={11} aria-hidden="true" />}
                                      {esAdmin ? 'Administrador' : 'Técnico TI'}
                                    </span>
                                    {t.cargo && !t.cargo.includes('@') ? (
                                      <span className="inline-flex min-w-0 items-center gap-1 text-xs text-muted-foreground">
                                        <BriefcaseBusiness size={11} className="shrink-0" aria-hidden="true" />
                                        <span className="truncate">{t.cargo}</span>
                                      </span>
                                    ) : null}
                                  </div>
                                </div>
                              </div>
                              <div className="shrink-0">
                                <DisponibilidadBadge estado={t.estado} etiqueta={t.etiqueta} tamano="sm" />
                              </div>
                            </div>

                            {t.email ? (
                              <p className="mt-2.5 flex items-center gap-1.5 truncate text-xs text-muted-foreground">
                                <Mail size={12} className="shrink-0" aria-hidden="true" />
                                <span className="truncate" title={t.email}>
                                  {t.email}
                                </span>
                              </p>
                            ) : null}

                            {/* Bloque visual de Carga vs Capacidad máxima + Valoración */}
                            <div className="mt-3.5 grid grid-cols-1 gap-3 rounded-xl border border-border bg-surface-2/40 p-3 sm:grid-cols-12">
                              {/* Carga actual vs tope máximo */}
                              <div className="flex flex-col justify-between gap-2 sm:col-span-7">
                                <div className="flex items-center justify-between gap-2">
                                  <span className="text-[11px] font-bold tracking-wider text-muted-foreground uppercase">
                                    Tickets abiertos / Máx.
                                  </span>
                                  <span
                                    className={cn(
                                      'inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-xs font-bold tabular-nums',
                                      saturado
                                        ? 'bg-rose-500/15 text-rose-700 dark:text-rose-300'
                                        : cargaAlta
                                          ? 'bg-amber-500/15 text-amber-800 dark:text-amber-200'
                                          : 'bg-cyan-500/15 text-cyan-800 dark:text-cyan-200',
                                    )}
                                  >
                                    {numero(abiertos)} / {numero(capacidadMaxima)}
                                    {saturado ? ' · Al límite' : ''}
                                  </span>
                                </div>
                                <div className="h-2 w-full overflow-hidden rounded-full bg-border/80">
                                  <div
                                    className={cn(
                                      'h-full rounded-full transition-all',
                                      saturado
                                        ? 'bg-rose-500'
                                        : cargaAlta
                                          ? 'bg-amber-500'
                                          : abiertos === 0
                                            ? 'bg-emerald-500/60'
                                            : 'bg-cyan-600 dark:bg-cyan-400',
                                    )}
                                    style={{ width: abiertos === 0 ? '4%' : `${Math.max(10, porcentajeReal)}%` }}
                                  />
                                </div>
                                <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
                                  <span className="inline-flex items-center gap-1 rounded-full bg-surface px-2 py-0.5 font-semibold tabular-nums text-foreground">
                                    <Activity size={10} className="text-cyan-600 dark:text-cyan-400" aria-hidden="true" />
                                    {numero(t.en_progreso_count ?? 0)} en progreso
                                  </span>
                                  <span
                                    className={cn(
                                      'inline-flex items-center gap-1 rounded-full px-2 py-0.5 font-semibold tabular-nums',
                                      t.carga_espera > 0
                                        ? 'bg-amber-500/15 text-amber-800 dark:text-amber-200'
                                        : 'bg-surface text-muted-foreground',
                                    )}
                                  >
                                    <Clock size={10} aria-hidden="true" />
                                    {numero(t.carga_espera)} en espera
                                  </span>
                                </div>
                              </div>

                              {/* Valoración de atención */}
                              <div className="flex flex-col justify-between gap-1.5 border-t border-border/70 pt-2.5 sm:col-span-5 sm:border-t-0 sm:border-l sm:pt-0 sm:pl-3">
                                <span className="text-[11px] font-bold tracking-wider text-muted-foreground uppercase">
                                  Valoración
                                </span>
                                {calificacion != null ? (
                                  <>
                                    <div className="flex items-center gap-1.5">
                                      <div className="flex items-center gap-0.5" aria-label={`${calificacion} de 5 estrellas`}>
                                        {[1, 2, 3, 4, 5].map((n) => (
                                          <Star
                                            key={n}
                                            size={13}
                                            className={
                                              n <= estrellasLlenas
                                                ? 'fill-amber-400 text-amber-500'
                                                : 'text-border'
                                            }
                                            aria-hidden="true"
                                          />
                                        ))}
                                      </div>
                                      <span className="text-xs font-bold tabular-nums text-foreground">
                                        {calificacion.toFixed(1)} / 5
                                      </span>
                                    </div>
                                    <span className="text-[11px] text-muted-foreground">
                                      {plural(t.valoraciones_atencion ?? 0, 'valoración', 'valoraciones')}
                                    </span>
                                  </>
                                ) : (
                                  <div className="flex items-center gap-1.5 text-xs text-muted-foreground">
                                    <Star size={13} className="shrink-0 text-muted-foreground/60" aria-hidden="true" />
                                    <span>Sin valoraciones</span>
                                  </div>
                                )}
                              </div>
                            </div>

                            {/* Ticket que está atendiendo ahora mismo */}
                            {t.ticket_actual_id && t.ticket_actual_codigo ? (
                              <button
                                type="button"
                                onClick={() => setTicketVistaRapidaId(t.ticket_actual_id)}
                                className="group/ticket mt-3 flex w-full items-center justify-between gap-2.5 rounded-xl border border-cyan-500/35 bg-cyan-500/8 px-3 py-2.5 text-left transition-colors hover:border-cyan-500/60 hover:bg-cyan-500/12 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring dark:border-cyan-400/35 dark:bg-cyan-500/12"
                              >
                                <div className="min-w-0 flex-1">
                                  <div className="flex flex-wrap items-center gap-1.5">
                                    <span className="inline-flex items-center gap-1 text-[10px] font-bold tracking-wider text-cyan-700 uppercase dark:text-cyan-300">
                                      <span className="size-1.5 animate-pulse rounded-full bg-cyan-500" aria-hidden="true" />
                                      Atendiendo ahora
                                    </span>
                                    <span className="font-mono text-xs font-bold text-foreground">
                                      {t.ticket_actual_codigo}
                                    </span>
                                  </div>
                                  <p className="mt-0.5 truncate text-xs font-semibold text-foreground group-hover/ticket:text-cyan-700 dark:group-hover/ticket:text-cyan-300">
                                    {t.ticket_actual_asunto || 'Ticket en atención'}
                                  </p>
                                  {t.ticket_oficina ? (
                                    <p className="mt-0.5 inline-flex max-w-full items-center gap-1 truncate text-[11px] text-muted-foreground">
                                      <Building2 size={10} className="shrink-0" aria-hidden="true" />
                                      <span className="truncate">{t.ticket_oficina}</span>
                                    </p>
                                  ) : null}
                                </div>
                                <ChevronRight
                                  size={15}
                                  className="shrink-0 text-cyan-700 transition-transform group-hover/ticket:translate-x-0.5 dark:text-cyan-300"
                                  aria-hidden="true"
                                />
                              </button>
                            ) : abiertos > 0 ? (
                              <button
                                type="button"
                                onClick={() =>
                                  setTecnicoTickets({
                                    id: t.tecnico_id,
                                    nombre: t.tecnico_nombre,
                                    capacidad: capacidadMaxima,
                                    abiertos,
                                  })
                                }
                                className="group/asignados mt-3 flex w-full items-center justify-between gap-2 rounded-xl border border-border bg-surface-2/40 px-3 py-2 text-left text-xs text-muted-foreground transition-colors hover:border-primary/40 hover:bg-surface-2/80"
                              >
                                <span className="inline-flex items-center gap-1.5">
                                  <Ticket size={13} className="shrink-0 text-amber-600 dark:text-amber-400" aria-hidden="true" />
                                  <span className="group-hover/asignados:text-foreground">
                                    Sin caso en progreso ahora · {plural(abiertos, 'ticket asignado', 'tickets asignados')}
                                  </span>
                                </span>
                                <ChevronRight size={14} className="shrink-0 text-muted-foreground group-hover/asignados:text-primary-strong" aria-hidden="true" />
                              </button>
                            ) : (
                              <div className="mt-3 flex items-center gap-1.5 rounded-xl border border-dashed border-border px-3 py-2 text-xs text-muted-foreground">
                                <UserCheck size={13} className="shrink-0 text-emerald-600 dark:text-emerald-400" aria-hidden="true" />
                                <span>Sin tickets activos · Capacidad disponible ({numero(capacidadMaxima)} máx.)</span>
                              </div>
                            )}
                          </div>

                          {/* Pie con accesos rápidos de administración */}
                          <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border bg-surface-2/40 px-4 py-2">
                            <div className="flex flex-wrap items-center gap-1.5">
                              <Link
                                to={`/panel/usuarios/${t.tecnico_id}`}
                                className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-xs font-semibold text-foreground transition-colors hover:bg-surface hover:text-primary-strong"
                              >
                                <UserRound size={12} aria-hidden="true" />
                                Perfil
                              </Link>
                              <button
                                type="button"
                                onClick={() => setParametros({ tab: 'horarios', tecnico_id: t.tecnico_id })}
                                className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-xs font-semibold text-foreground transition-colors hover:bg-surface hover:text-primary-strong"
                              >
                                <Clock size={12} aria-hidden="true" />
                                Horario
                              </button>
                            </div>
                            <button
                              type="button"
                              onClick={() =>
                                setTecnicoTickets({
                                  id: t.tecnico_id,
                                  nombre: t.tecnico_nombre,
                                  capacidad: capacidadMaxima,
                                  abiertos,
                                })
                              }
                              className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-xs font-semibold text-primary-strong transition-colors hover:bg-primary/10"
                            >
                              <Ticket size={12} aria-hidden="true" />
                              Ver tickets ({numero(abiertos)})
                              <ChevronRight size={12} aria-hidden="true" />
                            </button>
                          </div>
                        </article>
                      )
                    })}
                </div>

                {personasFiltradas.length > INTEGRANTES_POR_PAGINA ? (
                  <Paginacion
                    pagina={paginaEquipoActual}
                    totalPaginas={Math.ceil(personasFiltradas.length / INTEGRANTES_POR_PAGINA)}
                    total={personasFiltradas.length}
                    porPagina={INTEGRANTES_POR_PAGINA}
                    alCambiar={setPaginaEquipo}
                  />
                ) : null}
              </>
            )}
          </div>
        </Panel>
      ) : null}

      {/* ══ PESTAÑA HORARIOS ═════════════════════════════════════ */}
      {pestana === 'horarios' ? (
        <Panel
          titulo={
            <span className="flex items-center gap-2">
              <Clock size={18} className="text-primary-strong" aria-hidden="true" />
              <span>Horario semanal por integrante</span>
            </span>
          }
          descripcion="Configura los turnos de lunes a domingo de cada miembro del equipo TI."
          acciones={
            tecnico ? (
              <Button asChild variante="secundario" tamano="sm">
                <Link to={`/panel/usuarios/${tecnico.id}`}>
                  <UserRound size={14} aria-hidden="true" />
                  Abrir perfil
                </Link>
              </Button>
            ) : undefined
          }
        >
          {tecnicos.isError ? (
            <ErrorState mensaje="No pudimos cargar el equipo." alReintentar={() => void tecnicos.refetch()} />
          ) : tecnicos.isPending ? (
            <SkeletonPanel />
          ) : (
            <div className="flex flex-col gap-4">
              <div className="max-w-sm">
                <SelectorResponsableRico
                  etiqueta="Integrante del equipo TI"
                  valor={seleccionado}
                  personas={personasSelectables}
                  placeholder="Selecciona un integrante"
                  alCambiar={(nuevoId) => {
                    if (nuevoId) setParametros({ tab: 'horarios', tecnico_id: nuevoId })
                  }}
                />
              </div>

              {tecnico ? (
                <HorarioTecnico
                  key={tecnico.id}
                  id={tecnico.id}
                  nombre={tecnico.nombre}
                  puedeEditar={tecnico.id === sesion.usuario?.id ? puedeEditarPropio : puedeEditarTodos}
                />
              ) : (
                <Nota>Selecciona un integrante del equipo para ver o editar su horario.</Nota>
              )}
            </div>
          )}
        </Panel>
      ) : null}

      {/* ══ PESTAÑA AUSENCIAS ════════════════════════════════════ */}
      {pestana === 'ausencias' ? (
        <Panel
          titulo={
            <span className="flex items-center gap-2">
              <CalendarOff size={18} className="text-primary-strong" aria-hidden="true" />
              <span>Registro de ausencias</span>
              <span className="inline-flex items-center rounded-full border border-border bg-surface-2 px-2.5 py-0.5 text-xs font-bold tabular-nums text-foreground">
                {numero(visibles.length)}
              </span>
            </span>
          }
          descripcion="Fechas inclusivas que actualizan automáticamente la disponibilidad y el calendario semanal."
        >
          <div className="flex flex-col gap-4">
            <div className="flex flex-col gap-3 rounded-xl border border-border bg-surface-2/40 p-3.5 sm:flex-row sm:items-end sm:justify-between">
              {puedeVerTodos ? (
                <div className="w-full sm:max-w-xs">
                  <SelectorResponsableRico
                    etiqueta="Filtrar por integrante"
                    valor={filtroAusencias}
                    personas={personasSelectables}
                    placeholder="Todo el equipo"
                    alCambiar={(idNuevo) => {
                      setFiltroAusencias(idNuevo)
                      setPaginaAusencias(1)
                    }}
                  />
                </div>
              ) : (
                <div />
              )}

              <div className="inline-flex rounded-full border border-border bg-surface p-0.5" role="group" aria-label="Periodo de ausencias">
                <button
                  type="button"
                  onClick={() => {
                    setPeriodo('vigentes')
                    setPaginaAusencias(1)
                  }}
                  className={cn(
                    'rounded-full px-3 py-1.5 text-xs font-semibold transition-colors',
                    periodo === 'vigentes'
                      ? 'bg-primary text-primary-foreground shadow-2xs'
                      : 'text-muted-foreground hover:text-foreground',
                  )}
                >
                  En curso y futuras
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setPeriodo('todas')
                    setPaginaAusencias(1)
                  }}
                  className={cn(
                    'rounded-full px-3 py-1.5 text-xs font-semibold transition-colors',
                    periodo === 'todas'
                      ? 'bg-primary text-primary-foreground shadow-2xs'
                      : 'text-muted-foreground hover:text-foreground',
                  )}
                >
                  Historial completo
                </button>
              </div>
            </div>

            {ausencias.isPending ? (
              <SkeletonPanel filas={3} />
            ) : ausencias.isError ? (
              <ErrorState mensaje="No pudimos cargar las ausencias." alReintentar={() => void ausencias.refetch()} />
            ) : !visibles.length ? (
              <EmptyState
                titulo="Sin ausencias registradas"
                descripcion="No hay ausencias para el periodo o integrante seleccionado."
                icono={<CalendarOff size={24} className="text-muted-foreground" aria-hidden="true" />}
              />
            ) : (
              <>
                <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
                  {visibles
                    .slice((paginaAusenciasActual - 1) * AUSENCIAS_POR_PAGINA, paginaAusenciasActual * AUSENCIAS_POR_PAGINA)
                    .map((a) => {
                      const nombrePersona =
                        a.tecnico_nombre ||
                        tecnicos.data?.items.find((t) => t.id === a.tecnico_id)?.nombre ||
                        'Integrante TI'
                      const estadoTemporal = a.fin < hoyIso ? 'finalizada' : a.inicio > hoyIso ? 'proxima' : 'curso'
                      return (
                        <div
                          key={a.id}
                          className="flex items-start justify-between gap-3 rounded-xl border border-border bg-surface p-4 shadow-2xs"
                        >
                          <div className="flex min-w-0 items-start gap-3">
                            <span
                              className={cn(
                                'mt-0.5 flex size-9 shrink-0 items-center justify-center rounded-xl',
                                estadoTemporal === 'curso'
                                  ? 'bg-amber-500/15 text-amber-700 dark:text-amber-300'
                                  : estadoTemporal === 'proxima'
                                    ? 'bg-blue-500/15 text-blue-700 dark:text-blue-300'
                                    : 'bg-surface-2 text-muted-foreground',
                              )}
                            >
                              <CalendarOff size={17} aria-hidden="true" />
                            </span>
                            <div className="min-w-0">
                              <div className="flex flex-wrap items-center gap-2">
                                <p className="truncate text-sm font-bold text-foreground">{nombrePersona}</p>
                                <span className="inline-flex items-center rounded-full border border-border bg-surface-2 px-2 py-0.5 text-[11px] font-semibold text-foreground">
                                  {a.tipo.replace('Capacitacion', 'Capacitación')}
                                </span>
                                <span
                                  className={cn(
                                    'inline-flex items-center rounded-full px-2 py-0.5 text-[11px] font-bold',
                                    estadoTemporal === 'curso'
                                      ? 'bg-amber-500/15 text-amber-800 dark:text-amber-200'
                                      : estadoTemporal === 'proxima'
                                        ? 'bg-blue-500/15 text-blue-800 dark:text-blue-200'
                                        : 'bg-surface-2 text-muted-foreground',
                                  )}
                                >
                                  {estadoTemporal === 'curso'
                                    ? 'En curso'
                                    : estadoTemporal === 'proxima'
                                      ? 'Próxima'
                                      : 'Finalizada'}
                                </span>
                              </div>
                              <p className="mt-1 inline-flex items-center gap-1.5 text-xs font-medium text-muted-foreground">
                                <CalendarDays size={12} aria-hidden="true" />
                                {fechaCorta(a.inicio)} – {fechaCorta(a.fin)}
                              </p>
                              {a.motivo ? <p className="mt-1 text-xs text-muted-foreground">{a.motivo}</p> : null}
                            </div>
                          </div>

                          {(a.tecnico_id === sesion.usuario?.id ? puedeEditarPropio : puedeEditarTodos) ? (
                            <Button
                              variante="destructivo"
                              tamano="sm"
                              icono={<Trash2 size={13} aria-hidden="true" />}
                              onClick={() => setBorrando(a)}
                            >
                              Eliminar
                            </Button>
                          ) : null}
                        </div>
                      )
                    })}
                </div>

                {visibles.length > AUSENCIAS_POR_PAGINA ? (
                  <Paginacion
                    pagina={paginaAusenciasActual}
                    totalPaginas={Math.ceil(visibles.length / AUSENCIAS_POR_PAGINA)}
                    total={visibles.length}
                    porPagina={AUSENCIAS_POR_PAGINA}
                    alCambiar={setPaginaAusencias}
                  />
                ) : null}
              </>
            )}
          </div>
        </Panel>
      ) : null}

      {/* ══ PESTAÑA CALENDARIO SEMANAL ═══════════════════════════ */}
      {pestana === 'calendario' ? (
        <Panel
          titulo={
            <span className="flex items-center gap-2">
              <CalendarDays size={18} className="text-primary-strong" aria-hidden="true" />
              <span>Calendario semanal del equipo TI</span>
            </span>
          }
          descripcion="Planificación diaria de horas disponibles, ausencias y vencimientos próximos."
        >
          <CalendarioEquipoTi />
        </Panel>
      ) : null}

      {/* ══ PESTAÑA CAPACIDAD ════════════════════════════════════ */}
      {pestana === 'capacidad' ? (
        <Panel
          titulo={
            <span className="flex items-center gap-2">
              <Gauge size={18} className="text-primary-strong" aria-hidden="true" />
              <span>Capacidad de tickets por integrante</span>
            </span>
          }
          descripcion="Referencia de tickets activos en simultáneo (1 a 40) para medir carga y sugerir asignaciones."
          acciones={
            puedeEditarCapacidad ? (
              <div className="flex items-center gap-2">
                {cambiosCapacidad.lista.length > 0 ? (
                  <Button
                    variante="secundario"
                    disabled={guardandoCapacidades}
                    onClick={() => {
                      const restaurado: Record<string, string> = {}
                      for (const p of personas) restaurado[p.tecnico_id] = String(p.capacidad_diaria || 8)
                      setCapacidadesEdit(restaurado)
                    }}
                  >
                    Descartar
                  </Button>
                ) : null}
                <Button
                  variante="primario"
                  icono={<Save size={15} aria-hidden="true" />}
                  cargando={guardandoCapacidades}
                  disabled={cambiosCapacidad.hayInvalidos || !cambiosCapacidad.lista.length}
                  onClick={() => void guardarCapacidades()}
                >
                  {cambiosCapacidad.lista.length > 0
                    ? `Guardar cambios (${cambiosCapacidad.lista.length})`
                    : 'Guardar cambios'}
                </Button>
              </div>
            ) : undefined
          }
        >
          {(() => {
            const capacidadTotal = personas.reduce((acc, p) => {
              const v = Number(capacidadesEdit[p.tecnico_id] ?? p.capacidad_diaria ?? 8)
              return acc + (Number.isInteger(v) && v >= 1 && v <= 40 ? v : p.capacidad_diaria || 8)
            }, 0)
            const activosTotal = personas.reduce((acc, p) => acc + p.carga_asignados, 0)
            const pctGlobal = capacidadTotal > 0 ? Math.round((activosTotal / capacidadTotal) * 100) : 0
            const promedioCap = personas.length ? Math.round((capacidadTotal / personas.length) * 10) / 10 : 0

            return (
              <div className="flex flex-col gap-5">
                {/* Resumen global de capacidad */}
                <div className="grid gap-3 sm:grid-cols-3">
                  <div className="flex items-center gap-3 rounded-xl border border-border bg-surface-2/40 px-4 py-3">
                    <span className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-blue-500/15 text-blue-600 dark:text-blue-300" aria-hidden="true">
                      <Gauge size={18} />
                    </span>
                    <div className="min-w-0">
                      <p className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground">Capacidad del equipo</p>
                      <p className="mt-0.5 text-lg font-extrabold tabular-nums text-foreground">
                        {numero(capacidadTotal)} <span className="text-xs font-semibold text-muted-foreground">tickets</span>
                      </p>
                    </div>
                  </div>

                  <div className="flex items-center gap-3 rounded-xl border border-border bg-surface-2/40 px-4 py-3">
                    <span className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-emerald-500/15 text-emerald-600 dark:text-emerald-300" aria-hidden="true">
                      <Activity size={18} />
                    </span>
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center justify-between gap-2">
                        <p className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground">Carga actual</p>
                        <span className="text-xs font-bold tabular-nums text-emerald-600 dark:text-emerald-300">{pctGlobal}%</span>
                      </div>
                      <p className="mt-0.5 text-sm font-bold tabular-nums text-foreground">
                        {numero(activosTotal)} / {numero(capacidadTotal)} activos
                      </p>
                      <div className="mt-1.5 h-1.5 w-full overflow-hidden rounded-full bg-surface">
                        <div
                          className={cn(
                            'h-full rounded-full transition-all duration-300',
                            pctGlobal >= 100 ? 'bg-danger-strong' : pctGlobal >= 70 ? 'bg-warning-strong' : 'bg-emerald-500',
                          )}
                          style={{ width: `${Math.min(100, pctGlobal)}%` }}
                        />
                      </div>
                    </div>
                  </div>

                  <div className="flex items-center gap-3 rounded-xl border border-border bg-surface-2/40 px-4 py-3">
                    <span className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-indigo-500/15 text-indigo-600 dark:text-indigo-300" aria-hidden="true">
                      <Users size={18} />
                    </span>
                    <div className="min-w-0">
                      <p className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground">Promedio por técnico</p>
                      <p className="mt-0.5 text-lg font-extrabold tabular-nums text-foreground">
                        {promedioCap.toLocaleString('es-PE')} <span className="text-xs font-semibold text-muted-foreground">tickets</span>
                      </p>
                    </div>
                  </div>
                </div>

                {/* Barra de ajuste masivo con accesos rápidos */}
                {puedeEditarCapacidad && personas.length > 1 ? (
                  <div className="flex flex-col gap-3 rounded-xl border border-border bg-surface-2/40 p-3.5 lg:flex-row lg:items-center lg:justify-between">
                    <div className="flex items-center gap-3 min-w-0">
                      <span className="flex size-9 shrink-0 items-center justify-center rounded-xl bg-primary/12 text-primary-strong" aria-hidden="true">
                        <SlidersHorizontal size={16} />
                      </span>
                      <div className="min-w-0">
                        <p className="text-sm font-bold text-foreground">Ajuste rápido para todo el equipo</p>
                        <p className="text-xs text-muted-foreground">
                          Elige un valor base común o personaliza cada tarjeta abajo.
                        </p>
                      </div>
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      <div className="flex items-center gap-1 rounded-lg border border-border bg-surface p-1">
                        {[6, 8, 10, 12].map((preset) => (
                          <button
                            key={preset}
                            type="button"
                            disabled={guardandoCapacidades}
                            onClick={() => {
                              setCapacidadMasiva(String(preset))
                              const siguiente: Record<string, string> = {}
                              for (const p of personas) siguiente[p.tecnico_id] = String(preset)
                              setCapacidadesEdit(siguiente)
                            }}
                            className={cn(
                              'rounded-md px-2.5 py-1 text-xs font-bold tabular-nums transition-colors',
                              capacidadMasiva === String(preset)
                                ? 'bg-primary text-primary-foreground shadow-2xs'
                                : 'text-muted-foreground hover:bg-surface-2 hover:text-foreground',
                            )}
                          >
                            {preset}
                          </button>
                        ))}
                      </div>
                      <input
                        aria-label="Capacidad base para todos"
                        type="number"
                        min={1}
                        max={40}
                        step={1}
                        inputMode="numeric"
                        disabled={guardandoCapacidades}
                        value={capacidadMasiva}
                        onChange={(e) => setCapacidadMasiva(e.target.value)}
                        className="h-9 w-16 rounded-[var(--radius-control)] border border-input bg-surface px-2 text-center text-sm font-bold tabular-nums text-foreground [appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none"
                      />
                      <Button variante="secundario" disabled={guardandoCapacidades} onClick={aplicarATodos}>
                        Aplicar a todos
                      </Button>
                    </div>
                  </div>
                ) : null}

                {/* Grilla de tarjetas por integrante */}
                {!personas.length ? (
                  <EmptyState
                    titulo="No hay integrantes TI activos"
                    descripcion="Cuando registres técnicos o administradores TI aparecerán aquí."
                  />
                ) : (
                  <div className="grid gap-3.5 md:grid-cols-2 xl:grid-cols-3">
                    {personas.map((t) => {
                      const base = t.capacidad_diaria || 8
                      const valorTexto = capacidadesEdit[t.tecnico_id] ?? String(base)
                      const valorNum = Number(valorTexto)
                      const valido = Number.isInteger(valorNum) && valorNum >= 1 && valorNum <= 40
                      const modificado = valido && valorNum !== base
                      const capVista = valido ? valorNum : base
                      const pct = capVista > 0 ? Math.round((t.carga_asignados / capVista) * 100) : 0
                      const barraTono =
                        pct >= 100 ? 'bg-danger-strong' : pct >= 70 ? 'bg-warning-strong' : 'bg-emerald-500'
                      const badgeTono =
                        pct >= 100
                          ? 'bg-danger-soft text-danger-strong'
                          : pct >= 70
                            ? 'bg-warning-soft text-warning-strong'
                            : 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'

                      return (
                        <article
                          key={t.tecnico_id}
                          className={cn(
                            'flex flex-col overflow-hidden rounded-2xl border bg-surface transition-all',
                            modificado
                              ? 'border-primary/60 ring-2 ring-primary/15'
                              : 'border-border hover:border-primary/35',
                          )}
                        >
                          {/* Acento superior por nivel de carga */}
                          <div className={cn('h-1 w-full', barraTono)} />

                          <div className="flex flex-1 flex-col gap-4 p-4">
                            {/* Cabecera del integrante */}
                            <div className="flex items-start justify-between gap-2.5">
                              <div className="flex min-w-0 items-center gap-3">
                                <AvatarTecnico
                                  id={t.tecnico_id}
                                  nombre={t.tecnico_nombre}
                                  tieneFoto={t.tiene_foto}
                                  tamano="md"
                                />
                                <div className="min-w-0">
                                  <Link
                                    to={`/panel/usuarios/${t.tecnico_id}`}
                                    className="block truncate text-sm font-bold text-foreground hover:text-primary-strong hover:underline"
                                  >
                                    {t.tecnico_nombre}
                                  </Link>
                                  <div className="mt-1 flex flex-wrap items-center gap-1.5">
                                    <span className="inline-flex items-center gap-1 rounded-md bg-surface-2 px-1.5 py-0.5 text-[10.5px] font-semibold text-muted-foreground">
                                      {t.rol === 'administrador' ? <Shield size={10} /> : <Wrench size={10} />}
                                      {t.rol === 'administrador' ? 'Admin' : 'Técnico'}
                                    </span>
                                    <DisponibilidadBadge estado={t.estado} etiqueta={t.etiqueta} />
                                  </div>
                                </div>
                              </div>
                              {modificado ? (
                                <span className="shrink-0 rounded-full bg-primary-soft px-2 py-0.5 text-[10.5px] font-bold text-primary-strong">
                                  Editado
                                </span>
                              ) : null}
                            </div>

                            {/* Medidor de carga */}
                            <div className="space-y-1.5">
                              <div className="flex items-baseline justify-between gap-2">
                                <span className="text-xs font-medium text-muted-foreground">
                                  <strong className="text-base font-extrabold tabular-nums text-foreground">
                                    {numero(t.carga_asignados)}
                                  </strong>{' '}
                                  / {numero(capVista)} activos
                                  {t.carga_espera > 0 ? ` · ${numero(t.carga_espera)} en espera` : ''}
                                </span>
                                <span className={cn('rounded-full px-2 py-0.5 text-xs font-bold tabular-nums', badgeTono)}>
                                  {pct}%
                                </span>
                              </div>
                              <div className="h-2 w-full overflow-hidden rounded-full bg-surface-2">
                                <div
                                  className={cn('h-full rounded-full transition-all duration-300', barraTono)}
                                  style={{ width: `${Math.min(100, pct)}%` }}
                                />
                              </div>
                            </div>
                          </div>

                          {/* Pie con control de capacidad */}
                          <div className="flex items-center justify-between gap-3 border-t border-border/80 bg-surface-2/40 px-4 py-3">
                            <div>
                              <p className="text-xs font-semibold text-foreground">Capacidad</p>
                              <p className="text-[11px] text-muted-foreground">Tickets simultáneos</p>
                            </div>

                            {puedeEditarCapacidad ? (
                              <div className="flex flex-col items-end gap-1">
                                <div className="flex items-center rounded-xl border border-input bg-surface p-0.5 shadow-2xs">
                                  <button
                                    type="button"
                                    aria-label={`Disminuir capacidad de ${t.tecnico_nombre}`}
                                    disabled={guardandoCapacidades || !valido || valorNum <= 1}
                                    onClick={() =>
                                      setCapacidadesEdit((prev) => ({
                                        ...prev,
                                        [t.tecnico_id]: String(Math.max(1, (valido ? valorNum : base) - 1)),
                                      }))
                                    }
                                    className="flex size-8 items-center justify-center rounded-lg text-muted-foreground transition-colors hover:bg-surface-2 hover:text-foreground disabled:opacity-40"
                                  >
                                    <Minus size={14} />
                                  </button>
                                  <input
                                    aria-label={`Capacidad diaria de ${t.tecnico_nombre}`}
                                    type="number"
                                    min={1}
                                    max={40}
                                    step={1}
                                    inputMode="numeric"
                                    disabled={guardandoCapacidades}
                                    value={valorTexto}
                                    onChange={(e) =>
                                      setCapacidadesEdit((prev) => ({
                                        ...prev,
                                        [t.tecnico_id]: e.target.value,
                                      }))
                                    }
                                    className="h-8 w-12 bg-transparent text-center text-sm font-extrabold tabular-nums text-foreground focus:outline-none [appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none"
                                  />
                                  <button
                                    type="button"
                                    aria-label={`Aumentar capacidad de ${t.tecnico_nombre}`}
                                    disabled={guardandoCapacidades || !valido || valorNum >= 40}
                                    onClick={() =>
                                      setCapacidadesEdit((prev) => ({
                                        ...prev,
                                        [t.tecnico_id]: String(Math.min(40, (valido ? valorNum : base) + 1)),
                                      }))
                                    }
                                    className="flex size-8 items-center justify-center rounded-lg text-muted-foreground transition-colors hover:bg-surface-2 hover:text-foreground disabled:opacity-40"
                                  >
                                    <Plus size={14} />
                                  </button>
                                </div>
                                {!valido ? (
                                  <span className="text-[11px] font-medium text-danger-strong">Entre 1 y 40</span>
                                ) : null}
                              </div>
                            ) : (
                              <span className="rounded-lg bg-surface px-3 py-1.5 text-sm font-extrabold tabular-nums text-foreground">
                                {numero(base)}
                              </span>
                            )}
                          </div>
                        </article>
                      )
                    })}
                  </div>
                )}

                {/* Nota explicativa clara */}
                <div className="flex items-start gap-2.5 rounded-xl border border-border/80 bg-surface-2/35 px-3.5 py-2.5 text-xs text-muted-foreground">
                  <Info size={15} className="mt-0.5 shrink-0 text-primary-strong" aria-hidden="true" />
                  <p>
                    Se contabilizan los tickets asignados en estado <strong className="text-foreground">Nuevo</strong>,{' '}
                    <strong className="text-foreground">En progreso</strong> o <strong className="text-foreground">En espera</strong>.
                    Se descuentan automáticamente al <strong className="text-foreground">cerrarlos</strong> o reasignarlos; esta referencia no bloquea asignaciones manuales.
                  </p>
                </div>
              </div>
            )
          })()}
        </Panel>
      ) : null}

      {/* Modal: Registrar ausencia */}
      <DialogModal
        abierto={creando}
        alCerrar={() => {
          if (!guardando) setCreando(false)
        }}
        titulo="Registrar ausencia"
        descripcion="La persona aparecerá como ausente en las fechas indicadas. Sus tickets asignados se conservan."
        pie={
          <>
            <Button variante="secundario" disabled={guardando} onClick={() => setCreando(false)}>
              Cancelar
            </Button>
            <Button
              type="submit"
              form="ausencia-ti"
              variante="primario"
              cargando={guardando}
              disabled={!tecnicoId || !inicio || !fin || fin < inicio}
            >
              Registrar ausencia
            </Button>
          </>
        }
      >
        <form id="ausencia-ti" onSubmit={registrar} className="flex flex-col gap-4">
          {errorGeneral ? (
            <Nota tono="peligro" titulo="No se pudo registrar">
              {errorGeneral}
            </Nota>
          ) : null}

          <SelectorResponsableRico
            etiqueta="Integrante TI"
            valor={tecnicoId}
            personas={(tecnicos.data?.items ?? [])
              .filter((t) => puedeEditarTodos || t.id === sesion.usuario?.id)
              .map((t) => ({ id: t.id, nombre: t.nombre, tiene_foto: t.tiene_foto }))}
            placeholder="Selecciona un integrante"
            disabled={guardando || !puedeEditarTodos}
            alCambiar={setTecnicoId}
          />
          {errores.tecnico_id ? <p className="text-xs text-danger">{errores.tecnico_id}</p> : null}

          <div className="flex flex-col gap-1.5">
            <span className="text-sm font-semibold text-foreground">Tipo de ausencia</span>
            <div className="flex flex-wrap gap-1.5">
              {TIPOS_AUSENCIA.map((op) => (
                <button
                  key={op.valor}
                  type="button"
                  disabled={guardando}
                  onClick={() => setTipo(op.valor)}
                  className={cn(
                    'rounded-full border px-3 py-1.5 text-xs font-semibold transition-colors',
                    tipo === op.valor
                      ? 'border-primary bg-primary text-primary-foreground shadow-2xs'
                      : 'border-border bg-surface text-foreground hover:border-primary/40 hover:bg-primary/5',
                  )}
                >
                  {op.etiqueta}
                </button>
              ))}
            </div>
            {errores.tipo ? <p className="text-xs text-danger">{errores.tipo}</p> : null}
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <Input
              etiqueta="Desde"
              type="date"
              requerido
              disabled={guardando}
              value={inicio}
              onChange={(evento) => setInicio(evento.target.value)}
              error={errores.inicio}
            />
            <Input
              etiqueta="Hasta"
              type="date"
              requerido
              disabled={guardando}
              min={inicio}
              value={fin}
              onChange={(evento) => setFin(evento.target.value)}
              error={fin < inicio ? 'La fecha final debe ser igual o posterior al inicio.' : errores.fin}
            />
          </div>

          <Input
            etiqueta="Motivo"
            maxLength={500}
            disabled={guardando}
            value={motivo}
            onChange={(evento) => setMotivo(evento.target.value)}
            ayuda="Opcional. Describe brevemente el motivo."
            error={errores.motivo}
          />
        </form>
      </DialogModal>

      <ConfirmDialog
        abierto={Boolean(borrando)}
        alCerrar={() => {
          if (!eliminando) setBorrando(null)
        }}
        alConfirmar={() => void eliminar()}
        titulo="Eliminar ausencia"
        mensaje="Se quitará esta ausencia y se actualizará inmediatamente la disponibilidad del equipo."
        textoConfirmar="Eliminar ausencia"
        cargando={eliminando}
        peligro
      />

      {tecnicoTickets ? (
        <TicketsTecnicoSheet
          key={tecnicoTickets.id}
          tecnico={tecnicoTickets}
          alCerrar={() => setTecnicoTickets(null)}
          alAbrirTicket={(ticketId) => setTicketVistaRapidaId(ticketId)}
        />
      ) : null}

      {ticketVistaRapidaId ? (
        <TicketEnVistaRapida
          id={ticketVistaRapidaId}
          regreso={() => ({ url: `${pathname}${search}`, posicion: window.scrollY })}
          cerrar={() => setTicketVistaRapidaId(null)}
          restaurarFoco={() => undefined}
        />
      ) : null}
    </div>
  )
}

function TicketsTecnicoSheet({
  tecnico,
  alCerrar,
  alAbrirTicket,
}: {
  tecnico: { id: string; nombre: string; capacidad: number; abiertos: number }
  alCerrar: () => void
  alAbrirTicket: (ticketId: string) => void
}) {
  const [vista, setVista] = useState<'abiertos' | 'todos_estados' | 'cerrados'>('abiertos')
  const [texto, setTexto] = useState('')
  const [pagina, setPagina] = useState(1)

  const consulta = useTickets({
    tecnico_id: tecnico.id,
    vista,
    texto: texto.trim() || undefined,
    pagina,
    por_pagina: 8,
  })

  const items = consulta.data?.items ?? []
  const total = consulta.data?.total ?? 0
  const totalPaginas = Math.max(1, consulta.data?.total_paginas ?? 1)
  const urlModulo = `/panel/tickets?tecnico_id=${tecnico.id}&vista=${vista}${texto.trim() ? `&texto=${encodeURIComponent(texto.trim())}` : ''}`
  const porcentajeCarga = Math.min(100, Math.round((tecnico.abiertos / Math.max(1, tecnico.capacidad)) * 100))
  const saturado = tecnico.abiertos >= tecnico.capacidad
  const cargaAlta = !saturado && porcentajeCarga >= 70

  return (
    <Sheet
      abierto
      alCerrar={alCerrar}
      ancho="lg"
      lado="derecha"
      titulo={`Tickets de ${tecnico.nombre}`}
      descripcion="Consulta y revisa los casos asignados sin salir de Equipo TI."
      pie={
        <div className="flex w-full flex-wrap items-center justify-between gap-2">
          <Button variante="secundario" onClick={alCerrar}>
            Cerrar
          </Button>
          <Button asChild variante="primario">
            <Link to={urlModulo}>
              <ExternalLink size={15} aria-hidden="true" />
              Abrir en Tickets
            </Link>
          </Button>
        </div>
      }
    >
      <div className="flex flex-col gap-4">
        {/* Resumen ejecutivo de carga del técnico */}
        <div className="rounded-2xl border border-border bg-surface-2/50 p-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <span className="flex size-8 items-center justify-center rounded-xl bg-cyan-500/15 text-cyan-700 dark:text-cyan-300">
                <Ticket size={16} aria-hidden="true" />
              </span>
              <div>
                <p className="text-xs font-bold tracking-wider text-muted-foreground uppercase">
                  Capacidad de atención
                </p>
                <p className="text-sm font-bold text-foreground">
                  {numero(tecnico.abiertos)} abiertos de {numero(tecnico.capacidad)} máximo
                </p>
              </div>
            </div>
            <span
              className={cn(
                'inline-flex items-center rounded-full px-2.5 py-1 text-xs font-bold tabular-nums',
                saturado
                  ? 'bg-rose-500/15 text-rose-700 dark:text-rose-300'
                  : cargaAlta
                    ? 'bg-amber-500/15 text-amber-800 dark:text-amber-200'
                    : 'bg-cyan-500/15 text-cyan-800 dark:text-cyan-200',
              )}
            >
              {porcentajeCarga}% ocupado{saturado ? ' · Al límite' : ''}
            </span>
          </div>
          <div className="mt-3 h-2 w-full overflow-hidden rounded-full bg-border/80">
            <div
              className={cn(
                'h-full rounded-full transition-all',
                saturado ? 'bg-rose-500' : cargaAlta ? 'bg-amber-500' : 'bg-cyan-600 dark:bg-cyan-400',
              )}
              style={{ width: tecnico.abiertos === 0 ? '4%' : `${Math.max(10, porcentajeCarga)}%` }}
            />
          </div>
        </div>

        {/* Barra de filtros + buscador */}
        <div className="flex flex-col gap-2.5 sm:flex-row sm:items-center sm:justify-between">
          <div className="inline-flex w-fit rounded-full border border-border bg-surface-2/70 p-0.5" role="group" aria-label="Filtrar por estado">
            {(
              [
                { valor: 'abiertos', etiqueta: 'Abiertos', icono: Clock },
                { valor: 'todos_estados', etiqueta: 'Todos', icono: Layers },
                { valor: 'cerrados', etiqueta: 'Cerrados', icono: CheckCircle2 },
              ] as const
            ).map((op) => {
              const IconoOp = op.icono
              const activo = vista === op.valor
              return (
                <button
                  key={op.valor}
                  type="button"
                  onClick={() => {
                    setVista(op.valor)
                    setPagina(1)
                  }}
                  className={cn(
                    'inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-semibold transition-colors',
                    activo
                      ? 'bg-primary text-primary-foreground shadow-2xs'
                      : 'text-muted-foreground hover:text-foreground',
                  )}
                >
                  <IconoOp size={12} aria-hidden="true" />
                  {op.etiqueta}
                </button>
              )
            })}
          </div>

          <div className="w-full sm:w-60">
            <SearchInput
              etiqueta="Buscar tickets asignados"
              ocultarEtiqueta
              placeholder="Código o asunto..."
              valor={texto}
              alCambiar={(nuevo) => {
                setTexto(nuevo)
                setPagina(1)
              }}
            />
          </div>
        </div>

        {/* Tarjetas de tickets con indicador lateral de estado */}
        {consulta.isLoading ? (
          <SkeletonPanel filas={4} />
        ) : consulta.isError ? (
          <ErrorState
            mensaje="No pudimos cargar los tickets de este integrante."
            alReintentar={() => void consulta.refetch()}
          />
        ) : items.length === 0 ? (
          <EmptyState
            titulo="Sin tickets en esta vista"
            descripcion={
              vista === 'abiertos'
                ? `${tecnico.nombre} no tiene tickets abiertos en este momento.`
                : 'No encontramos tickets asignados con los filtros actuales.'
            }
            icono={<Ticket size={24} className="text-muted-foreground" aria-hidden="true" />}
            accion={
              vista !== 'todos_estados' || texto.trim() ? (
                <Button
                  variante="secundario"
                  tamano="sm"
                  onClick={() => {
                    setVista('todos_estados')
                    setTexto('')
                    setPagina(1)
                  }}
                >
                  Ver todo el historial
                </Button>
              ) : undefined
            }
          />
        ) : (
          <>
            <div className="flex min-w-0 flex-col gap-3">
              {items.map((ticket) => {
                const prioridadNorm = (ticket.prioridad ?? '').toLowerCase()
                const barraPrioridad =
                  prioridadNorm === 'critica'
                    ? 'bg-rose-600'
                    : prioridadNorm === 'alta'
                      ? 'bg-amber-500'
                      : prioridadNorm === 'baja'
                        ? 'bg-slate-400'
                        : 'bg-blue-500'
                const personaAfectada = ticket.afectado_nombre || ticket.reportante_nombre
                const personaYOficina = [personaAfectada, ticket.oficina_nombre].filter(Boolean).join(' · ')
                const equipoEtiqueta = ticket.conjunto_nombre || ticket.activo_nombre

                return (
                  <button
                    key={ticket.id}
                    type="button"
                    onClick={() => alAbrirTicket(ticket.id)}
                    className="group relative flex w-full min-w-0 shrink-0 flex-col gap-2 overflow-hidden rounded-xl border border-border bg-surface p-3.5 pl-4 text-left shadow-2xs transition-all hover:border-primary/45 hover:bg-surface-2/40 hover:shadow-xs focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                  >
                    <span className={cn('absolute inset-y-0 left-0 w-1', barraPrioridad)} aria-hidden="true" />

                    {/* Fila 1: Código a la izquierda · Estado y Prioridad a la derecha */}
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="inline-flex items-center rounded-md border border-amber-500/40 bg-amber-500/12 px-2.5 py-0.5 font-mono text-xs font-bold text-amber-800 dark:border-amber-400/40 dark:bg-amber-500/20 dark:text-amber-200">
                        {ticket.codigo}
                      </span>
                      <div className="flex flex-wrap items-center gap-1.5">
                        <EstadoBadge estado={ticket.estado} tamano="sm" />
                        {ticket.prioridad ? <PrioridadBadge prioridad={ticket.prioridad} tamano="sm" /> : null}
                      </div>
                    </div>

                    {/* Fila 2: Asunto en negrita + flecha diagonal a la derecha */}
                    <div className="flex items-center justify-between gap-3">
                      <p className="min-w-0 flex-1 truncate text-sm font-bold text-foreground group-hover:text-primary-strong">
                        {ticket.asunto}
                      </p>
                      <ArrowUpRight
                        size={15}
                        className="shrink-0 text-muted-foreground transition-transform group-hover:translate-x-0.5 group-hover:-translate-y-0.5 group-hover:text-primary-strong"
                        aria-hidden="true"
                      />
                    </div>

                    {/* Fila 3: Persona · Oficina, Equipo / Conjunto y Fecha */}
                    <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-muted-foreground">
                      {personaYOficina ? (
                        <span className="inline-flex min-w-0 items-center gap-1.5">
                          <UserRound size={13} className="shrink-0 text-amber-600 dark:text-amber-400" aria-hidden="true" />
                          <span className="truncate font-medium text-foreground/85">{personaYOficina}</span>
                        </span>
                      ) : null}
                      {equipoEtiqueta ? (
                        <span className="inline-flex min-w-0 items-center gap-1.5">
                          <Box size={13} className="shrink-0 text-slate-500 dark:text-slate-400" aria-hidden="true" />
                          <span className="truncate font-medium text-foreground/85">{equipoEtiqueta}</span>
                        </span>
                      ) : null}
                      <span className="inline-flex items-center gap-1">
                        <CalendarDays size={12} className="shrink-0 text-muted-foreground" aria-hidden="true" />
                        {fechaCorta(ticket.creado_en)}
                      </span>
                    </div>
                  </button>
                )
              })}
            </div>

            {totalPaginas > 1 ? (
              <Paginacion
                pagina={pagina}
                totalPaginas={totalPaginas}
                total={total}
                porPagina={8}
                alCambiar={setPagina}
              />
            ) : null}
          </>
        )}
      </div>
    </Sheet>
  )
}
