import {
  AlertTriangle,
  Calendar as CalendarIcon,
  CalendarDays,
  CalendarOff,
  ChevronLeft,
  ChevronRight,
  Clock,
  LayoutGrid,
  List,
  Ticket,
} from 'lucide-react'
import { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { useCalendarioEquipo } from '../../api/hooks'
import { fechaCorta, hoy, numero, sumarDias } from '../../dominio/formato'
import { DIAS_TI } from '../../dominio/horario-base'
import { cn } from '../../lib/cn'
import { Button } from '../base/Button'
import { ErrorState, Nota, SkeletonPanel } from '../base/Estructura'
import { AvatarTecnico } from './AvatarTecnico'
import { Paginacion } from './DataTable'
import { SelectorResponsableRico } from './FiltrosRicos'

const MESES_ES = [
  'Enero',
  'Febrero',
  'Marzo',
  'Abril',
  'Mayo',
  'Junio',
  'Julio',
  'Agosto',
  'Septiembre',
  'Octubre',
  'Noviembre',
  'Diciembre',
] as const

function lunes(fecha: string) {
  const dia = new Date(`${fecha}T12:00:00`).getDay()
  return sumarDias(fecha, -((dia + 6) % 7))
}

function primerDiaMes(fecha: string) {
  const [anio, mes] = fecha.split('-')
  return `${anio}-${mes}-01`
}

function moverMes(fecha: string, delta: number) {
  const base = new Date(`${primerDiaMes(fecha)}T12:00:00`)
  base.setMonth(base.getMonth() + delta)
  const anio = base.getFullYear()
  const mes = String(base.getMonth() + 1).padStart(2, '0')
  return `${anio}-${mes}-01`
}

function cuadriculaMes(fechaMes: string) {
  const inicioMes = new Date(`${primerDiaMes(fechaMes)}T12:00:00`)
  const anio = inicioMes.getFullYear()
  const mes = inicioMes.getMonth()
  const primerIso = `${anio}-${String(mes + 1).padStart(2, '0')}-01`
  const ultimoDia = new Date(anio, mes + 1, 0).getDate()
  const ultimoIso = `${anio}-${String(mes + 1).padStart(2, '0')}-${String(ultimoDia).padStart(2, '0')}`
  const inicioGrid = lunes(primerIso)
  const finSemanaUltimo = sumarDias(lunes(ultimoIso), 6)

  const dias: string[] = []
  let cursor = inicioGrid
  while (cursor <= finSemanaUltimo) {
    dias.push(cursor)
    cursor = sumarDias(cursor, 1)
  }
  return {
    inicioGrid,
    finGrid: finSemanaUltimo,
    dias,
    etiquetaMes: `${MESES_ES[mes]} ${anio}`,
    prefijoMes: `${anio}-${String(mes + 1).padStart(2, '0')}`,
  }
}

function formatearAusencia(texto: string) {
  const limpio = texto.trim().replace(/capacitacion/i, 'Capacitación')
  return limpio ? limpio.charAt(0).toUpperCase() + limpio.slice(1) : 'Ausente'
}

export function CalendarioEquipoTi({ tecnicoInicial = '' }: { tecnicoInicial?: string }) {
  const hoyIso = hoy()
  const [desde, setDesde] = useState(() => lunes(hoyIso))
  const [mesActual, setMesActual] = useState(() => primerDiaMes(hoyIso))
  const [fechaFiltro, setFechaFiltro] = useState('')
  const [filtro, setFiltro] = useState(tecnicoInicial)
  const [modo, setModo] = useState<'semana' | 'mes'>(tecnicoInicial ? 'mes' : 'semana')
  const [pagina, setPagina] = useState(1)

  const hayPersonaSeleccionada = Boolean(filtro)
  const enModoMes = hayPersonaSeleccionada && modo === 'mes'

  const infoMes = useMemo(() => cuadriculaMes(mesActual), [mesActual])
  const rangoDesde = enModoMes ? infoMes.inicioGrid : desde
  const rangoHasta = enModoMes ? infoMes.finGrid : sumarDias(desde, 6)

  const calendario = useCalendarioEquipo(rangoDesde, rangoHasta)
  const items = useMemo(() => calendario.data?.items ?? [], [calendario.data?.items])

  const tecnicos = [
    ...new Map(
      items.map((fila) => [
        fila.tecnico_id,
        { id: fila.tecnico_id, nombre: fila.tecnico_nombre, carga: fila.carga_pendiente },
      ]),
    ).values(),
  ]
  const personaElegida = tecnicos.find((t) => t.id === filtro)
  const personasVisibles = tecnicos.filter((t) => !filtro || t.id === filtro)
  const paginaActual = Math.min(pagina, Math.max(1, Math.ceil(personasVisibles.length / 8)))

  const resumenMes = useMemo(() => {
    if (!enModoMes || !filtro) return null
    const filasMes = items.filter(
      (f) => f.tecnico_id === filtro && f.fecha.startsWith(infoMes.prefijoMes),
    )
    const horas = filasMes.reduce((acc, f) => acc + (f.ausencia ? 0 : f.horas_disponibles || 0), 0)
    const diasLaborables = filasMes.filter((f) => !f.ausencia && (f.horas_disponibles ?? 0) > 0).length
    const diasAusencia = filasMes.filter((f) => Boolean(f.ausencia)).length
    const vencimientos = filasMes.reduce((acc, f) => acc + (f.vencimientos || 0), 0)
    return { horas, diasLaborables, diasAusencia, vencimientos }
  }, [enModoMes, filtro, items, infoMes.prefijoMes])

  const irAFecha = (valor: string) => {
    setFechaFiltro(valor)
    if (!valor) return
    setDesde(lunes(valor))
    setMesActual(primerDiaMes(valor))
  }

  return (
    <div className="flex flex-col gap-4">
      {/* Barra de controles nivelada */}
      <div className="flex flex-col gap-3 rounded-xl border border-border bg-surface-2/40 p-3.5 xl:flex-row xl:items-end xl:justify-between">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-end">
          <div className="w-full sm:w-64">
            <SelectorResponsableRico
              etiqueta="Integrante en el calendario"
              valor={filtro}
              personas={tecnicos.map((t) => ({ id: t.id, nombre: t.nombre }))}
              placeholder="Todo el equipo"
              alCambiar={(id) => {
                setFiltro(id)
                setPagina(1)
                if (!id) {
                  setModo('semana')
                  setFechaFiltro('')
                }
              }}
            />
          </div>

          {/* Solo cuando hay un miembro TI seleccionado: selector de fecha + vista Semana/Mes */}
          {hayPersonaSeleccionada ? (
            <>
              <div className="flex flex-col gap-1.5">
                <label htmlFor="calendario-ir-fecha" className="text-sm font-semibold text-foreground">
                  Ir a fecha
                </label>
                <div className="relative">
                  <input
                    id="calendario-ir-fecha"
                    type="date"
                    value={fechaFiltro}
                    onChange={(evento) => irAFecha(evento.target.value)}
                    className="h-[var(--spacing-control)] rounded-[var(--radius-control)] border border-input bg-surface px-3 text-sm text-foreground focus:border-primary focus:outline-none"
                  />
                </div>
              </div>

              <div className="flex flex-col gap-1.5">
                <span className="text-sm font-semibold text-foreground">Vista</span>
                <div
                  className="inline-flex h-[var(--spacing-control)] items-center rounded-[var(--radius-control)] border border-border bg-surface p-0.5"
                  role="group"
                  aria-label="Tipo de vista del calendario"
                >
                  <button
                    type="button"
                    onClick={() => setModo('semana')}
                    className={cn(
                      'inline-flex h-full items-center gap-1.5 rounded-md px-3 text-xs font-semibold transition-colors',
                      !enModoMes
                        ? 'bg-primary text-primary-foreground shadow-2xs'
                        : 'text-muted-foreground hover:text-foreground',
                    )}
                  >
                    <List size={13} aria-hidden="true" />
                    Semana
                  </button>
                  <button
                    type="button"
                    onClick={() => setModo('mes')}
                    className={cn(
                      'inline-flex h-full items-center gap-1.5 rounded-md px-3 text-xs font-semibold transition-colors',
                      enModoMes
                        ? 'bg-primary text-primary-foreground shadow-2xs'
                        : 'text-muted-foreground hover:text-foreground',
                    )}
                  >
                    <LayoutGrid size={13} aria-hidden="true" />
                    Calendario
                  </button>
                </div>
              </div>
            </>
          ) : null}
        </div>

        {/* Navegación temporal */}
        <div className="flex flex-wrap items-center gap-2">
          <span className="inline-flex items-center gap-1.5 rounded-full border border-primary/25 bg-primary/10 px-3 py-1.5 text-xs font-bold whitespace-nowrap text-primary">
            <CalendarDays size={13} aria-hidden="true" />
            {enModoMes ? infoMes.etiquetaMes : `${fechaCorta(desde)} – ${fechaCorta(rangoHasta)}`}
          </span>
          <div className="inline-flex items-center gap-1.5">
            <Button
              variante="secundario"
              tamano="sm"
              onClick={() => {
                if (enModoMes) setMesActual(moverMes(mesActual, -1))
                else setDesde(sumarDias(desde, -7))
              }}
              aria-label={enModoMes ? 'Mes anterior' : 'Semana anterior'}
            >
              <span className="inline-flex items-center gap-1 whitespace-nowrap">
                <ChevronLeft size={14} aria-hidden="true" />
                <span>Anterior</span>
              </span>
            </Button>
            <Button
              variante="secundario"
              tamano="sm"
              onClick={() => {
                setDesde(lunes(hoyIso))
                setMesActual(primerDiaMes(hoyIso))
                setFechaFiltro('')
              }}
            >
              <span className="whitespace-nowrap">Hoy</span>
            </Button>
            <Button
              variante="secundario"
              tamano="sm"
              onClick={() => {
                if (enModoMes) setMesActual(moverMes(mesActual, 1))
                else setDesde(sumarDias(desde, 7))
              }}
              aria-label={enModoMes ? 'Mes siguiente' : 'Semana siguiente'}
            >
              <span className="inline-flex items-center gap-1 whitespace-nowrap">
                <span>Siguiente</span>
                <ChevronRight size={14} aria-hidden="true" />
              </span>
            </Button>
          </div>
        </div>
      </div>

      {/* Leyenda clara */}
      <div className="flex flex-wrap items-center justify-between gap-2 px-0.5 text-xs text-muted-foreground">
        <p>
          {hayPersonaSeleccionada
            ? 'Puedes alternar entre la vista semanal y el calendario mensual real o saltar a una fecha específica.'
            : 'Selecciona un integrante del equipo TI para habilitar el calendario mensual real y el filtro por fecha.'}
        </p>
        <div className="flex flex-wrap items-center gap-3.5 pr-1">
          <span className="inline-flex items-center gap-1.5 font-medium text-foreground/80">
            <span className="size-2.5 rounded-full bg-emerald-500" aria-hidden="true" />
            En turno
          </span>
          <span className="inline-flex items-center gap-1.5 font-medium text-foreground/80">
            <span className="size-2.5 rounded-full bg-amber-500" aria-hidden="true" />
            Ausencia
          </span>
          <span className="inline-flex items-center gap-1.5 font-medium text-foreground/80">
            <span className="size-2.5 rounded-full bg-slate-300 dark:bg-slate-600" aria-hidden="true" />
            No laborable
          </span>
        </div>
      </div>

      {calendario.isPending ? (
        <SkeletonPanel filas={3} />
      ) : calendario.isError ? (
        <ErrorState mensaje="No pudimos cargar el calendario." alReintentar={() => void calendario.refetch()} />
      ) : !personasVisibles.length ? (
        <Nota>No hay integrantes activos para este filtro.</Nota>
      ) : enModoMes && personaElegida ? (
        /* ══ VISTA DE CALENDARIO MENSUAL REAL (SOLO PARA UN INTEGRANTE) ══ */
        <div className="flex flex-col gap-3.5">
          {/* Encabezado resumen del mes para el integrante */}
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-border bg-surface p-4 shadow-2xs">
            <div className="flex items-center gap-3">
              <AvatarTecnico id={personaElegida.id} nombre={personaElegida.nombre} tamano="md" />
              <div>
                <Link
                  to={`/panel/usuarios/${personaElegida.id}`}
                  className="text-base font-bold text-foreground hover:text-primary-strong hover:underline"
                >
                  {personaElegida.nombre}
                </Link>
                <p className="mt-0.5 flex items-center gap-1.5 text-xs text-muted-foreground">
                  <CalendarIcon size={12} className="text-primary-strong" aria-hidden="true" />
                  <span>{infoMes.etiquetaMes}</span>
                  <span>·</span>
                  <span>
                    {numero(personaElegida.carga)} {personaElegida.carga === 1 ? 'ticket pendiente ahora' : 'tickets pendientes ahora'}
                  </span>
                </p>
              </div>
            </div>

            {resumenMes ? (
              <div className="flex flex-wrap items-center gap-2">
                <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-500/30 bg-emerald-500/10 px-3 py-1 text-xs font-bold text-emerald-800 dark:text-emerald-200">
                  <Clock size={12} aria-hidden="true" />
                  {numero(resumenMes.horas)} h · {numero(resumenMes.diasLaborables)} días
                </span>
                <span className="inline-flex items-center gap-1.5 rounded-full border border-amber-500/30 bg-amber-500/10 px-3 py-1 text-xs font-bold text-amber-800 dark:text-amber-200">
                  <CalendarOff size={12} aria-hidden="true" />
                  {numero(resumenMes.diasAusencia)} {resumenMes.diasAusencia === 1 ? 'ausencia' : 'ausencias'}
                </span>
                {resumenMes.vencimientos > 0 ? (
                  <span className="inline-flex items-center gap-1.5 rounded-full border border-rose-500/30 bg-rose-500/10 px-3 py-1 text-xs font-bold text-rose-700 dark:text-rose-300">
                    <AlertTriangle size={12} aria-hidden="true" />
                    {numero(resumenMes.vencimientos)} {resumenMes.vencimientos === 1 ? 'vencimiento' : 'vencimientos'}
                  </span>
                ) : null}
              </div>
            ) : null}
          </div>

          {/* Cuadrícula de calendario real 7 columnas */}
          <div className="overflow-x-auto rounded-2xl border border-border bg-surface shadow-xs">
            <div className="min-w-[780px]">
              {/* Cabecera azul de días de la semana */}
              <div className="grid grid-cols-7 border-b border-blue-700/40 bg-blue-600 text-white dark:border-blue-500/35 dark:bg-blue-950/90 dark:text-blue-100">
                {DIAS_TI.map((dia) => (
                  <div
                    key={dia}
                    className="border-l border-white/10 px-3 py-2.5 text-center text-xs font-bold tracking-wide uppercase first:border-l-0"
                  >
                    {dia}
                  </div>
                ))}
              </div>

              {/* Celdas del mes */}
              <div className="grid grid-cols-7 divide-x divide-y divide-border/70">
                {infoMes.dias.map((fechaDia) => {
                  const perteneceMes = fechaDia.startsWith(infoMes.prefijoMes)
                  const esHoy = fechaDia === hoyIso
                  const esSeleccionada = fechaFiltro === fechaDia
                  const numeroDia = Number(fechaDia.slice(8, 10))
                  const fila = items.find((f) => f.tecnico_id === filtro && f.fecha === fechaDia)
                  const esAusencia = Boolean(fila?.ausencia)
                  const esTurno = Boolean(!esAusencia && fila?.horas_disponibles)
                  const vencidos = fila?.vencimientos ?? 0
                  const esPasado = fechaDia < hoyIso

                  return (
                    <div
                      key={fechaDia}
                      className={cn(
                        'flex min-h-[112px] flex-col justify-between p-2.5 transition-colors',
                        !perteneceMes && 'bg-surface-2/40 opacity-55',
                        esHoy && 'bg-primary/5',
                        esSeleccionada && 'ring-2 ring-inset ring-primary',
                      )}
                    >
                      <div className="flex items-center justify-between gap-1">
                        <span
                          className={cn(
                            'inline-flex size-6 items-center justify-center rounded-full text-xs font-bold tabular-nums',
                            esHoy
                              ? 'bg-primary text-primary-foreground shadow-2xs'
                              : perteneceMes
                                ? 'text-foreground'
                                : 'text-muted-foreground',
                          )}
                        >
                          {numeroDia}
                        </span>
                        {esHoy ? (
                          <span className="rounded-full bg-primary/15 px-1.5 py-0.5 text-[9px] font-bold tracking-wider text-primary-strong uppercase">
                            Hoy
                          </span>
                        ) : null}
                      </div>

                      <div className="mt-2 flex flex-col gap-1">
                        {esAusencia ? (
                          <div className="rounded-lg border border-amber-500/30 bg-amber-500/15 px-2 py-1 text-[11px] font-bold text-amber-800 dark:text-amber-200">
                            <span className="inline-flex items-center gap-1">
                              <CalendarOff size={10} className="shrink-0" aria-hidden="true" />
                              <span className="truncate">{formatearAusencia(fila?.ausencia ?? '')}</span>
                            </span>
                          </div>
                        ) : esTurno ? (
                          <div className="rounded-lg border border-emerald-500/25 bg-emerald-500/10 px-2 py-1 dark:border-emerald-400/25 dark:bg-emerald-500/15">
                            <span className="inline-flex items-center gap-1 text-[11px] font-bold text-emerald-800 dark:text-emerald-200">
                              <Clock size={10} aria-hidden="true" />
                              {fila?.horas_disponibles} h
                            </span>
                            {fila?.tramos.map((tramo) => (
                              <span
                                key={tramo.entrada}
                                className="block text-[10px] font-medium tabular-nums text-muted-foreground"
                              >
                                {tramo.entrada}–{tramo.salida}
                              </span>
                            ))}
                          </div>
                        ) : (
                          <span className="inline-flex w-fit items-center rounded-md border border-dashed border-border bg-surface-2/60 px-2 py-0.5 text-[10px] font-medium text-muted-foreground">
                            {fila?.feriado ? 'Feriado' : 'Libre'}
                          </span>
                        )}

                        {vencidos > 0 ? (
                          <span
                            className={cn(
                              'inline-flex w-fit items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-bold tabular-nums',
                              esPasado
                                ? 'bg-rose-500/15 text-rose-700 dark:text-rose-300'
                                : 'bg-amber-500/15 text-amber-800 dark:text-amber-200',
                            )}
                          >
                            <AlertTriangle size={10} className="shrink-0" aria-hidden="true" />
                            {numero(vencidos)}{' '}
                            {esPasado ? (vencidos === 1 ? 'vencido' : 'vencidos') : vencidos === 1 ? 'vence' : 'vencen'}
                          </span>
                        ) : null}
                      </div>
                    </div>
                  )
                })}
              </div>
            </div>
          </div>
        </div>
      ) : (
        /* ══ VISTA SEMANAL EN TABLA ══ */
        <div className="overflow-x-auto rounded-2xl border border-border bg-surface shadow-xs">
          <table aria-label="Planificación semanal del equipo TI" className="w-full min-w-[960px] table-fixed border-collapse text-left text-sm">
            <colgroup>
              <col className="w-60" />
              {DIAS_TI.map((dia) => (
                <col key={dia} />
              ))}
            </colgroup>
            <thead className="border-b border-blue-700/40 bg-blue-600 text-white dark:border-blue-500/35 dark:bg-blue-950/90 dark:text-blue-100">
              <tr>
                <th scope="col" className="px-4 py-3 text-xs font-bold tracking-wide uppercase">
                  Integrante / carga actual
                </th>
                {DIAS_TI.map((dia, indice) => {
                  const fechaDia = sumarDias(desde, indice)
                  const esHoy = fechaDia === hoyIso
                  const esSeleccionada = fechaFiltro === fechaDia
                  return (
                    <th
                      scope="col"
                      key={dia}
                      className={cn(
                        'border-l border-white/10 px-2 py-2.5 text-center text-xs font-bold tracking-wide uppercase',
                        (esHoy || esSeleccionada) && 'bg-blue-700/70 dark:bg-blue-900/80',
                      )}
                    >
                      <div className="flex items-center justify-center gap-1">
                        <span>{dia.slice(0, 3)}</span>
                        {esHoy ? (
                          <span className="rounded-full bg-white/20 px-1.5 py-0.5 text-[9px] font-bold tracking-wider text-white">
                            HOY
                          </span>
                        ) : null}
                      </div>
                      <span className="mt-0.5 block text-[11px] font-medium text-white/80">
                        {fechaCorta(fechaDia)}
                      </span>
                    </th>
                  )
                })}
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {personasVisibles.slice((paginaActual - 1) * 8, paginaActual * 8).map((tecnico) => (
                <tr key={tecnico.id} className="transition-colors hover:bg-surface-2/30">
                  <th scope="row" className="px-4 py-3 align-middle font-medium">
                    <div className="flex items-center gap-2.5">
                      <AvatarTecnico id={tecnico.id} nombre={tecnico.nombre} tamano="sm" />
                      <div className="min-w-0 flex-1">
                        <Link
                          to={`/panel/usuarios/${tecnico.id}`}
                          className="block truncate text-sm font-bold text-foreground hover:text-primary-strong hover:underline"
                          title={tecnico.nombre}
                        >
                          {tecnico.nombre}
                        </Link>
                        <span
                          className={cn(
                            'mt-1 inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-semibold tabular-nums',
                            tecnico.carga > 0
                              ? 'bg-cyan-500/15 text-cyan-800 dark:bg-cyan-500/20 dark:text-cyan-200'
                              : 'bg-surface-2 text-muted-foreground',
                          )}
                        >
                          <Ticket size={10} aria-hidden="true" />
                          {numero(tecnico.carga)} {tecnico.carga === 1 ? 'pendiente' : 'pendientes'}
                        </span>
                      </div>
                    </div>
                  </th>
                  {DIAS_TI.map((dia, indice) => {
                    const fechaDia = sumarDias(desde, indice)
                    const esHoy = fechaDia === hoyIso
                    const esSeleccionada = fechaFiltro === fechaDia
                    const fila = items.find((f) => f.tecnico_id === tecnico.id && f.fecha === fechaDia)
                    const esAusencia = Boolean(fila?.ausencia)
                    const esTurno = Boolean(!esAusencia && fila?.horas_disponibles)
                    const vencidos = fila?.vencimientos ?? 0
                    const esPasado = fechaDia < hoyIso

                    return (
                      <td
                        key={dia}
                        className={cn(
                          'border-l border-border/50 p-2 text-center align-top',
                          esHoy && 'bg-primary/5',
                          esSeleccionada && 'ring-2 ring-inset ring-primary/50',
                        )}
                      >
                        <div className="flex flex-col items-center gap-1.5">
                          {esAusencia ? (
                            <div className="flex w-full flex-col items-center rounded-lg border border-amber-500/30 bg-amber-500/12 px-2 py-1.5 text-amber-800 dark:border-amber-400/30 dark:bg-amber-500/18 dark:text-amber-200">
                              <span className="inline-flex items-center gap-1 text-[11px] font-bold">
                                <CalendarOff size={11} className="shrink-0" aria-hidden="true" />
                                <span className="truncate">{formatearAusencia(fila?.ausencia ?? '')}</span>
                              </span>
                            </div>
                          ) : esTurno ? (
                            <div className="flex w-full flex-col items-center rounded-lg border border-emerald-500/25 bg-emerald-500/8 px-2 py-1.5 dark:border-emerald-400/25 dark:bg-emerald-500/12">
                              <span className="inline-flex items-center gap-1 text-[11px] font-bold text-emerald-800 dark:text-emerald-200">
                                <Clock size={10} aria-hidden="true" />
                                {fila?.horas_disponibles} h
                              </span>
                              <div className="mt-0.5 flex flex-col gap-0.5">
                                {fila?.tramos.map((tramo) => (
                                  <span
                                    key={tramo.entrada}
                                    className="text-[10px] font-medium tabular-nums text-muted-foreground"
                                  >
                                    {tramo.entrada}–{tramo.salida}
                                  </span>
                                ))}
                              </div>
                            </div>
                          ) : (
                            <span className="inline-flex w-full items-center justify-center rounded-lg border border-dashed border-border bg-surface-2/50 px-2 py-1.5 text-[11px] font-medium text-muted-foreground">
                              {fila?.feriado ? 'Feriado' : 'Libre'}
                            </span>
                          )}

                          {vencidos > 0 ? (
                            <span
                              className={cn(
                                'inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-bold tabular-nums',
                                esPasado
                                  ? 'bg-rose-500/15 text-rose-700 dark:text-rose-300'
                                  : 'bg-amber-500/15 text-amber-800 dark:text-amber-200',
                              )}
                            >
                              <AlertTriangle size={10} className="shrink-0" aria-hidden="true" />
                              {numero(vencidos)}{' '}
                              {esPasado ? (vencidos === 1 ? 'vencido' : 'vencidos') : vencidos === 1 ? 'vence' : 'vencen'}
                            </span>
                          ) : null}
                        </div>
                      </td>
                    )
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {!enModoMes && !calendario.isPending && !calendario.isError && personasVisibles.length > 8 ? (
        <Paginacion
          pagina={paginaActual}
          totalPaginas={Math.ceil(personasVisibles.length / 8)}
          total={personasVisibles.length}
          porPagina={8}
          alCambiar={setPagina}
        />
      ) : null}
    </div>
  )
}
