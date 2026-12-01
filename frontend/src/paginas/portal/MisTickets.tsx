import { AvatarTecnicoDeTicket } from '../../componentes/dominio/PerfilTecnicoTicket'
import { FechasTicket } from '../../componentes/dominio/FechasTicket'
/**
 * Mis reportes: la lista de lo que la persona ha reportado.
 *
 * Diseñado mobile-first con píldoras rápidas de estado y tarjetas limpias
 * sin sobrecarga visual.
 */

import { ArrowRight, CheckCircle2, Clock, Headphones, Inbox, MessageCircle, PauseCircle, Plus, Search, Ticket, Wrench } from 'lucide-react'
import { useEffect, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'

import { useMisTickets } from '../../api/hooks'
import type { FiltrosMisTickets } from '../../api/tipos'
import { EstadoReporte } from '../../componentes/dominio/EstadoReporte'
import { Paginacion } from '../../componentes/dominio/DataTable'
import { Button } from '../../componentes/base/Button'
import { BotonVolver } from '../../componentes/base/BotonVolver'
import { SearchInput } from '../../componentes/base/Campo'
import { EmptyState, ErrorState, PageHeader } from '../../componentes/base/Estructura'

const ESTADOS_FILTRO = [
  { valor: '', etiqueta: 'Todos' },
  { valor: 'nuevo', etiqueta: 'Recibidos' },
  { valor: 'en_progreso', etiqueta: 'En atención' },
  { valor: 'en_espera', etiqueta: 'En espera' },
  { valor: 'cerrado', etiqueta: 'Finalizados' },
] as const

export function MisTickets() {
  const navegar = useNavigate()
  const [texto, setTexto] = useState('')
  const [estado, setEstado] = useState('')
  const [pagina, setPagina] = useState(1)

  useEffect(() => {
    document.title = 'Mis reportes · Mesa de Ayuda'
  }, [])

  const filtros: FiltrosMisTickets = {
    ...(texto.trim() ? { texto: texto.trim() } : {}),
    ...(estado ? { estado } : {}),
    pagina,
    por_pagina: 25,
  }
  const tickets = useMisTickets(filtros)

  const items = tickets.data?.items ?? []

  return (
    <div className="space-y-5">
      <div className="space-y-1.5">
        <div className="flex items-center justify-between gap-2">
          <BotonVolver destino="/" />
          <div className="lg:hidden">
            <Button asChild variante="primario" tamano="sm" className="rounded-full px-3.5 shadow-xs">
              <Link to="/reportar" className="flex items-center gap-1.5">
                <Plus size={15} aria-hidden="true" />
                Pedir ayuda
              </Link>
            </Button>
          </div>
        </div>
        <PageHeader
          titulo="Mis reportes"
          descripcion="Toca un reporte para ver su avance o conversar con soporte."
          acciones={
            <div className="hidden lg:block">
              <Button asChild variante="primario" tamano="tactil">
                <Link to="/reportar" className="flex items-center gap-2">
                  <Plus size={18} aria-hidden="true" />
                  Pedir ayuda
                </Link>
              </Button>
            </div>
          }
        />
      </div>

      {/* ── Buscador + píldoras táctiles de estado (sin selectores duros) ── */}
      <div className="space-y-3">
        <SearchInput
          etiqueta="Buscar un reporte"
          ocultarEtiqueta
          valor={texto}
          alCambiar={(valor) => {
            setTexto(valor)
            setPagina(1)
          }}
          placeholder="Buscar por código o problema…"
        />
        <div className="sin-barra flex items-center gap-2 overflow-x-auto pb-1" role="group" aria-label="Filtrar por estado">
          {ESTADOS_FILTRO.map((opcion) => {
            const activo = estado === opcion.valor
            return (
              <button
                key={opcion.etiqueta}
                type="button"
                aria-pressed={activo}
                onClick={() => { setEstado(opcion.valor); setPagina(1) }}
                className={`shrink-0 rounded-full px-3.5 py-2 text-xs font-bold transition-all ${
                  activo
                    ? 'bg-primary text-primary-foreground shadow-xs'
                    : 'border border-border bg-surface text-muted-foreground hover:border-primary/40 hover:text-foreground'
                }`}
              >
                {opcion.etiqueta}
              </button>
            )
          })}
        </div>
      </div>

      {tickets.isLoading ? (
        <div className="flex flex-col gap-2.5" role="status" aria-live="polite">
          <span className="solo-lectores">Cargando tus avisos…</span>
          {Array.from({ length: 4 }, (_, indice) => (
            <div key={indice} className="h-24 animate-pulse rounded-2xl bg-muted" />
          ))}
        </div>
      ) : tickets.isError ? (
        <ErrorState
          mensaje="No pudimos cargar tus avisos."
          detalle={tickets.error instanceof Error ? tickets.error.message : undefined}
          alReintentar={() => void tickets.refetch()}
        />
      ) : items.length === 0 ? (
        <EmptyState
          icono={texto || estado ? <Search size={20} aria-hidden="true" /> : <Inbox size={20} aria-hidden="true" />}
          titulo={texto || estado ? 'Ningún reporte coincide con la búsqueda' : 'Todavía no tienes reportes'}
          descripcion={
            texto || estado
              ? 'Prueba con otras palabras o quita el filtro de estado.'
              : 'Cuando reportes un problema aparecerá aquí con su avance.'
          }
          accion={
            texto || estado ? (
              <Button onClick={() => { setTexto(''); setEstado('') }}>
                Quitar filtros
              </Button>
            ) : (
              <Button asChild variante="primario" tamano="tactil">
                <Link to="/reportar">Pedir ayuda</Link>
              </Button>
            )
          }
        />
      ) : (
        <>
          <ul className="flex flex-col gap-3">
            {items.map((ticket) => {
              const est = ticket.estado === 'cerrado'
                ? { borde: 'border-l-emerald-500', caja: 'bg-emerald-100/90 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300', Icono: CheckCircle2 }
                : ticket.estado === 'en_progreso'
                  ? { borde: 'border-l-cyan-500', caja: 'bg-cyan-100/90 text-cyan-700 dark:bg-cyan-950/60 dark:text-cyan-300', Icono: Wrench }
                  : ticket.estado === 'en_espera'
                    ? { borde: 'border-l-amber-500', caja: 'bg-amber-100/90 text-amber-700 dark:bg-amber-950/60 dark:text-amber-300', Icono: PauseCircle }
                    : { borde: 'border-l-blue-600', caja: 'bg-blue-100/90 text-blue-700 dark:bg-blue-950/60 dark:text-blue-300', Icono: Clock }
              const IconoEstado = est.Icono
              return (
                <li key={ticket.id}>
                  <Link
                    to={`/mis-tickets/${ticket.id}`}
                    className={`group block overflow-hidden rounded-2xl border border-border border-l-4 ${est.borde} bg-surface p-4 shadow-xs transition-all hover:border-primary/50 hover:shadow-md active:scale-[0.995]`}
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="inline-flex items-center gap-1 rounded-md bg-primary-soft px-2 py-0.5 font-mono text-xs font-bold text-primary-strong">
                        <Ticket size={11} aria-hidden="true" />
                        {ticket.codigo}
                      </span>
                      <EstadoReporte estado={ticket.estado} />
                    </div>

                    <div className="mt-3 flex items-start gap-3">
                      <span className={`flex size-9 shrink-0 items-center justify-center rounded-xl ${est.caja}`} aria-hidden="true">
                        <IconoEstado size={18} />
                      </span>
                      <div className="min-w-0 flex-1">
                        <h2 className="line-clamp-2 break-words text-base font-bold leading-snug text-foreground group-hover:text-primary-strong" title={ticket.asunto}>
                          {ticket.asunto}
                        </h2>
                        <div className="mt-1.5">
                          <FechasTicket ticket={ticket} />
                        </div>
                      </div>
                    </div>

                    <div className="mt-3.5 flex flex-col gap-2.5 border-t border-border/70 pt-3 sm:flex-row sm:items-center sm:justify-between">
                      <div className="flex min-w-0 items-center gap-2">
                        {ticket.tecnico_id && ticket.tecnico_nombre ? (
                          <>
                            <AvatarTecnicoDeTicket
                              ticketId={ticket.id}
                              tecnicoId={ticket.tecnico_id}
                              nombre={ticket.tecnico_nombre}
                              tieneFoto={ticket.tecnico_tiene_foto}
                            />
                            <span className="truncate text-xs text-muted-foreground">
                              {ticket.estado === 'cerrado' ? 'Atendió ' : 'Te atiende '}
                              <strong className="font-semibold text-foreground">{ticket.tecnico_nombre}</strong>
                            </span>
                          </>
                        ) : (
                          <span className="inline-flex items-center gap-1.5 rounded-full bg-blue-50/90 px-2.5 py-1 text-xs font-medium text-blue-700 dark:bg-blue-950/50 dark:text-blue-300">
                            <Headphones size={13} className="shrink-0" aria-hidden="true" />
                            Recibido · Esperando técnico
                          </span>
                        )}
                      </div>

                      <div className="grid grid-cols-2 gap-2 sm:flex sm:shrink-0 sm:items-center">
                        <button
                          type="button"
                          onClick={(e) => {
                            e.preventDefault()
                            e.stopPropagation()
                            navegar(`/mis-tickets/${ticket.id}?chat=1`)
                          }}
                          className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-primary-soft px-3 py-2 text-xs font-bold text-primary-strong transition-colors hover:bg-primary hover:text-white active:scale-[0.98] sm:rounded-full sm:py-1.5"
                        >
                          <MessageCircle size={13} aria-hidden="true" />
                          Abrir chat
                        </button>
                        <span className="inline-flex items-center justify-center gap-1 rounded-xl border border-border bg-surface-2/60 px-3 py-2 text-xs font-bold text-foreground transition-colors group-hover:border-primary/40 group-hover:text-primary-strong sm:rounded-full sm:py-1.5">
                          Ver detalle <ArrowRight size={13} aria-hidden="true" />
                        </span>
                      </div>
                    </div>
                  </Link>
                </li>
              )
            })}
          </ul>
          <Paginacion
            pagina={pagina}
            totalPaginas={tickets.data?.total_paginas ?? 1}
            total={tickets.data?.total ?? items.length}
            porPagina={25}
            alCambiar={setPagina}
          />
        </>
      )}
    </div>
  )
}
