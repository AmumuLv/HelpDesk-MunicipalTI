/**
 * Historial interactivo de tickets integrado directamente dentro del perfil de una persona
 * (Usuario, Técnico TI o Administrador).
 *
 * Presenta cada ticket en una tarjeta individual con franja lateral por estado, código
 * destacado, usuario afectado, oficina, técnico asignado y fecha. Al hacer clic abre el
 * panel lateral derecho `TicketEnVistaRapida` sin salir del perfil.
 */

import {
  ArrowUpRight,
  Box,
  CalendarDays,
  CheckCircle2,
  Clock,
  ExternalLink,
  Layers,
  Ticket,
  UserRound,
  Wrench,
} from 'lucide-react'
import { useState } from 'react'
import { Link, useLocation } from 'react-router-dom'

import { useTickets } from '../../api/hooks'
import { fechaCorta, numero, plural } from '../../dominio/formato'
import { cn } from '../../lib/cn'
import { Button } from '../base/Button'
import { SearchInput } from '../base/Campo'
import { EmptyState, ErrorState, Panel, SkeletonPanel } from '../base/Estructura'
import { EstadoBadge, PrioridadBadge } from './Badge'
import { Paginacion } from './DataTable'
import { TicketEnVistaRapida } from './ExploradorTickets'

const TICKETS_POR_PAGINA = 5

type VistaTickets = 'todos_estados' | 'abiertos' | 'cerrados'
type RelacionTickets = 'todos' | 'asignados' | 'creados' | 'afectado' | 'terceros'

interface PropsTicketsUsuario {
  usuarioId: string
  rol?: string
  nombrePersona?: string
}

export function TicketsUsuario({ usuarioId, rol = 'usuario', nombrePersona }: PropsTicketsUsuario) {
  const { pathname, search } = useLocation()
  const esOperadorTI = rol === 'tecnico' || rol === 'administrador'

  const [vista, setVista] = useState<VistaTickets>('todos_estados')
  const [relacion, setRelacion] = useState<RelacionTickets>(esOperadorTI ? 'asignados' : 'todos')
  const [texto, setTexto] = useState('')
  const [pagina, setPagina] = useState(1)
  const [ticketSeleccionado, setTicketSeleccionado] = useState<string | null>(null)

  const consulta = useTickets({
    historial_usuario_id: usuarioId,
    relacion_historial: relacion === 'todos' ? undefined : relacion,
    vista,
    texto: texto.trim() || undefined,
    pagina,
    por_pagina: TICKETS_POR_PAGINA,
  })

  const items = consulta.data?.items ?? []
  const total = consulta.data?.total ?? 0
  const totalPaginas = Math.max(1, consulta.data?.total_paginas ?? 1)

  const opcionesRelacion: { valor: RelacionTickets; etiqueta: string }[] = esOperadorTI
    ? [
        { valor: 'asignados', etiqueta: 'Asignados para atención' },
        { valor: 'creados', etiqueta: 'Registrados por esta cuenta' },
        { valor: 'afectado', etiqueta: 'Incidencias propias' },
        { valor: 'todos', etiqueta: 'Todo el historial' },
      ]
    : [
        { valor: 'todos', etiqueta: 'Todos' },
        { valor: 'afectado', etiqueta: 'Incidencias propias' },
        { valor: 'terceros', etiqueta: 'Para su oficina o terceros' },
      ]

  const parametrosExternos = new URLSearchParams({
    historial_usuario_id: usuarioId,
    vista,
  })
  if (relacion !== 'todos') parametrosExternos.set('relacion_historial', relacion)
  if (texto.trim()) parametrosExternos.set('texto', texto.trim())
  const urlModuloTickets = `/panel/tickets?${parametrosExternos.toString()}`

  return (
    <>
      <Panel
        titulo={
          <span className="flex items-center gap-2">
            <Ticket size={18} className="text-primary-strong" aria-hidden="true" />
            <span>{esOperadorTI ? 'Tickets en gestión e historial' : 'Tickets de esta persona'}</span>
            {!consulta.isLoading ? (
              <span className="inline-flex items-center rounded-full border border-primary-borde bg-primary-soft px-2.5 py-0.5 text-xs font-bold tabular-nums text-primary-strong">
                {numero(total)}
              </span>
            ) : null}
          </span>
        }
        descripcion={
          esOperadorTI
            ? 'Consulta los casos asignados, registrados para usuarios u oficinas e incidencias propias sin salir del perfil.'
            : 'Incidencias reportadas por esta persona o en las que figura como afectada. Haz clic en cualquiera para ver el detalle.'
        }
        acciones={
          <Button asChild variante="secundario" tamano="sm">
            <Link to={urlModuloTickets} className="whitespace-nowrap">
              <ExternalLink size={14} aria-hidden="true" />
              Abrir en Tickets
            </Link>
          </Button>
        }
      >
        <div className="flex flex-col gap-4">
          {/* Barra de filtros unificada */}
          <div className="flex flex-col gap-2.5 rounded-xl border border-border bg-surface-2/40 p-2.5 xl:flex-row xl:items-center xl:justify-between">
            <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label="Filtrar por relación con el ticket">
              {opcionesRelacion.map((opcion) => {
                const activo = relacion === opcion.valor
                return (
                  <button
                    key={opcion.valor}
                    type="button"
                    onClick={() => {
                      setRelacion(opcion.valor)
                      setPagina(1)
                    }}
                    className={cn(
                      'inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-semibold transition-colors',
                      activo
                        ? 'border-primary-borde bg-primary-soft text-primary-strong shadow-2xs'
                        : 'border-border bg-surface text-muted-foreground hover:bg-surface-2 hover:text-foreground',
                    )}
                  >
                    {opcion.etiqueta}
                  </button>
                )
              })}
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <div className="inline-flex rounded-full border border-border bg-surface p-0.5" role="group" aria-label="Filtrar por estado">
                {(
                  [
                    { valor: 'todos_estados', etiqueta: 'Todos', icono: Layers },
                    { valor: 'abiertos', etiqueta: 'Abiertos', icono: Clock },
                    { valor: 'cerrados', etiqueta: 'Cerrados', icono: CheckCircle2 },
                  ] as const
                ).map((item) => {
                  const Icono = item.icono
                  const activo = vista === item.valor
                  return (
                    <button
                      key={item.valor}
                      type="button"
                      onClick={() => {
                        setVista(item.valor)
                        setPagina(1)
                      }}
                      className={cn(
                        'inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-xs font-semibold transition-colors',
                        activo
                          ? 'bg-primary-soft text-primary-strong shadow-2xs'
                          : 'text-muted-foreground hover:text-foreground',
                      )}
                    >
                      <Icono size={12} aria-hidden="true" />
                      {item.etiqueta}
                    </button>
                  )
                })}
              </div>

              <div className="w-full sm:w-56">
                <SearchInput
                  etiqueta="Buscar tickets del perfil"
                  ocultarEtiqueta
                  placeholder="Código o asunto..."
                  valor={texto}
                  alCambiar={(nuevoTexto) => {
                    setTexto(nuevoTexto)
                    setPagina(1)
                  }}
                />
              </div>
            </div>
          </div>

          {/* Tarjetas individuales de tickets con franja lateral por estado */}
          {consulta.isLoading ? (
            <SkeletonPanel filas={3} />
          ) : consulta.isError ? (
            <ErrorState
              mensaje="No pudimos cargar los tickets de esta persona."
              alReintentar={() => void consulta.refetch()}
            />
          ) : items.length === 0 ? (
            <EmptyState
              titulo="Sin tickets en esta vista"
              descripcion={
                texto.trim()
                  ? `No encontramos tickets que coincidan con «${texto.trim()}».`
                  : esOperadorTI && relacion === 'asignados'
                    ? `${nombrePersona ?? 'Esta cuenta'} no tiene tickets asignados en este estado.`
                    : 'No hay tickets registrados con los filtros actuales.'
              }
              icono={<Ticket size={24} className="text-muted-foreground" aria-hidden="true" />}
              accion={
                relacion !== 'todos' || vista !== 'todos_estados' || texto.trim() ? (
                  <Button
                    variante="secundario"
                    tamano="sm"
                    onClick={() => {
                      setRelacion('todos')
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
                      onClick={() => setTicketSeleccionado(ticket.id)}
                      className="group relative flex w-full min-w-0 shrink-0 flex-col gap-2 overflow-hidden rounded-xl border border-border bg-surface p-3.5 pl-4 text-left shadow-2xs transition-all hover:border-primary-borde hover:bg-surface-2/40 hover:shadow-xs focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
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

                      {/* Fila 3: Persona · Oficina, Técnico asignado, Equipo y Fecha */}
                      <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-muted-foreground">
                        {personaYOficina ? (
                          <span className="inline-flex min-w-0 items-center gap-1.5">
                            <UserRound size={13} className="shrink-0 text-amber-600 dark:text-amber-400" aria-hidden="true" />
                            <span className="truncate font-medium text-foreground/85">{personaYOficina}</span>
                          </span>
                        ) : null}
                        {ticket.tecnico_nombre ? (
                          <span className="inline-flex min-w-0 items-center gap-1.5">
                            <Wrench size={13} className="shrink-0 text-emerald-600 dark:text-emerald-400" aria-hidden="true" />
                            <span className="truncate">{ticket.tecnico_nombre}</span>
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

              <div className="flex flex-wrap items-center justify-between gap-2 pt-1 text-xs text-muted-foreground">
                <span>
                  Mostrando {numero(items.length)} de {plural(total, 'ticket', 'tickets')}
                </span>
                {totalPaginas > 1 ? (
                  <Paginacion
                    pagina={pagina}
                    totalPaginas={totalPaginas}
                    total={total}
                    porPagina={TICKETS_POR_PAGINA}
                    alCambiar={setPagina}
                  />
                ) : null}
              </div>
            </>
          )}
        </div>
      </Panel>

      {ticketSeleccionado ? (
        <TicketEnVistaRapida
          id={ticketSeleccionado}
          regreso={() => ({ url: `${pathname}${search}`, posicion: window.scrollY })}
          cerrar={() => setTicketSeleccionado(null)}
          restaurarFoco={() => undefined}
        />
      ) : null}
    </>
  )
}
