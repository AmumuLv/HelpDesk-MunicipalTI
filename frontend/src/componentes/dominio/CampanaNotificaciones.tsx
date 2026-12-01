/**
 * Campana de notificaciones.
 *
 * Vive en los dos cascarones (panel y portal) porque las notificaciones no son
 * solo del equipo TI: quien reporta un problema es quien recibe el aviso de que
 * se resolvió, y antes el portal no tenía ninguna forma de verlo.
 *
 * El enlace lo decide este componente y no el backend. La API guarda `ticket_id`
 * y además un `enlace` con la forma `/tickets/{id}`, que no corresponde a
 * ninguna ruta: el panel usa `/panel/tickets/{id}` y el portal
 * `/mis-tickets/{id}`. Con `ticket_id` se construye la ruta según el rol.
 */

import {
  AlertTriangle,
  Bell,
  Check,
  CheckCheck,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Clock3,
  MessageSquare,
  RefreshCw,
  Ticket,
  Trash2,
  UserCheck,
} from 'lucide-react'
import { useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'
import { useNavigate } from 'react-router-dom'

import { api } from '../../api/cliente'
import { useNotificaciones } from '../../api/hooks'
import { desdeHace, fechaHora } from '../../dominio/formato'
import { cn } from '../../lib/cn'
import { useSesion } from '../../estado/useSesion'
import { useAvisos } from '../../estado/useAvisos'
import { ErrorState, SkeletonPanel } from '../base/Estructura'
import { Button } from '../base/Button'
import { ConfirmDialog, PopoverSimple } from '../base/Sobreposiciones'

/** La forma antigua que guardó la API, que no lleva a ninguna parte. */
const ENLACE_TICKET_VIEJO = /^\/tickets\/([^/]+)$/
const PATRON_CODIGO_TICKET = /\b(TKT-\d{4}-\d+)\b/

function estiloNotificacion(tipo?: string | null) {
  const t = (tipo || '').toLowerCase()
  if (t === 'mensaje_cerrado') {
    return {
      Icono: MessageSquare,
      caja: 'bg-amber-100 text-amber-700 dark:bg-amber-900/50 dark:text-amber-300',
      borde: 'border-l-amber-500',
    }
  }
  if (t.startsWith('mensaje')) {
    return {
      Icono: MessageSquare,
      caja: 'bg-indigo-100 text-indigo-700 dark:bg-indigo-900/50 dark:text-indigo-300',
      borde: 'border-l-indigo-500',
    }
  }
  if (t.includes('sla') || t.includes('venc') || t.includes('alerta')) {
    return {
      Icono: AlertTriangle,
      caja: 'bg-rose-100 text-rose-700 dark:bg-rose-900/50 dark:text-rose-300',
      borde: 'border-l-rose-500',
    }
  }
  if (t.includes('resuel') || t.includes('cerrad')) {
    return {
      Icono: CheckCircle2,
      caja: 'bg-emerald-100 text-emerald-700 dark:bg-emerald-900/50 dark:text-emerald-300',
      borde: 'border-l-emerald-500',
    }
  }
  if (t.includes('asign')) {
    return {
      Icono: UserCheck,
      caja: 'bg-cyan-100 text-cyan-700 dark:bg-cyan-900/50 dark:text-cyan-300',
      borde: 'border-l-cyan-500',
    }
  }
  if (t.includes('ticket')) {
    return {
      Icono: Ticket,
      caja: 'bg-blue-100 text-blue-700 dark:bg-blue-900/50 dark:text-blue-300',
      borde: 'border-l-blue-500',
    }
  }
  return {
    Icono: Bell,
    caja: 'bg-primary-soft text-primary-strong',
    borde: 'border-l-primary',
  }
}

function separarCodigoTicket(titulo: string, mensaje: string) {
  const match = titulo.match(PATRON_CODIGO_TICKET) || mensaje.match(PATRON_CODIGO_TICKET)
  const codigo = match ? match[1] : null
  if (!codigo) return { codigo: null, tituloLimpio: titulo, mensajeLimpio: mensaje }
  const tituloLimpio = titulo.replace(codigo, '').replace(/\s{2,}/g, ' ').replace(/[:·-]\s*$/, '').trim() || titulo
  const mensajeLimpio = mensaje.replace(new RegExp(`^${codigo}\\s*[:·-]\\s*`, 'i'), '').trim() || mensaje
  return { codigo, tituloLimpio, mensajeLimpio }
}

export function CampanaNotificaciones({ className }: { className?: string }) {
  const sesion = useSesion()
  const consultas = useQueryClient()
  const navegar = useNavigate()
  const avisos = useAvisos()
  const [soloPendientes, setSoloPendientes] = useState(false)
  const [pagina, setPagina] = useState(1)
  const notificaciones = useNotificaciones({ limite: 100, solo_no_leidas: soloPendientes })
  const [abierta, setAbierta] = useState(false)
  const [guardando, setGuardando] = useState(false)
  const [confirmarVaciado, setConfirmarVaciado] = useState(false)

  const eliminar = async (id?: string) => {
    if (guardando) return
    setGuardando(true)
    try {
      await api.borrar(id ? `/notificaciones/${encodeURIComponent(id)}` : '/notificaciones')
      setConfirmarVaciado(false)
      await refrescar()
    } catch (fallo) {
      avisos.desdeError(fallo, 'No pudimos eliminar las notificaciones')
    } finally {
      setGuardando(false)
    }
  }

  const noLeidas = notificaciones.data?.no_leidas ?? 0
  const hay = Boolean(notificaciones.data?.items.length)
  const totalPaginas = Math.max(1, Math.ceil((notificaciones.data?.items.length ?? 0) / 5))
  const paginaActual = Math.min(pagina, totalPaginas)
  const refrescar = () => consultas.invalidateQueries({ queryKey: ['notificaciones'] })

  const marcarTodas = async () => {
    if (guardando) return
    setGuardando(true)
    try {
      await api.crear('/notificaciones/leer', {})
      await refrescar()
    } catch (fallo) {
      avisos.desdeError(fallo)
    } finally {
      setGuardando(false)
    }
  }

  /** Ruta según el rol: el panel y el portal organizan distinto. */
  const rutaDe = (ticketId: string | null | undefined, enlace: string | null | undefined): string | null => {
    const id = ticketId ?? enlace?.match(ENLACE_TICKET_VIEJO)?.[1]
    if (id) return sesion.esTecnico ? `/panel/tickets/${id}` : `/mis-tickets/${id}`
    if (!enlace) return null
    if (enlace.startsWith('/panel/') && !sesion.esTecnico) return null
    return enlace.startsWith('/') && !enlace.startsWith('//') ? enlace : null
  }

  /** Abrir el aviso lo marca como leído: si no, nunca se marcan y la lista no baja. */
  const abrir = async (id: string, destino: string | null, leida: boolean) => {
    if (destino) {
      setAbierta(false)
      navegar(destino)
      const ticketId = destino.match(/\/(?:mis-tickets|panel\/tickets)\/([^/]+)$/)?.[1]
      if (ticketId) void consultas.invalidateQueries({ queryKey: ['ticket', ticketId] })
    }
    if (leida) return
    try {
      await api.crear(`/notificaciones/leer?ids=${encodeURIComponent(id)}`, {})
      await refrescar()
    } catch (fallo) {
      avisos.desdeError(fallo)
    }
  }

  return (
    <>
      <ConfirmDialog
        abierto={confirmarVaciado}
        alCerrar={() => setConfirmarVaciado(false)}
        titulo="¿Eliminar todas tus notificaciones?"
        mensaje="Se vaciará tu bandeja de avisos. Tus tickets y conversaciones se conservan."
        textoConfirmar="Eliminar todas"
        alConfirmar={() => void eliminar()}
        peligro
        cargando={guardando}
      />
      <PopoverSimple
        alineado="end"
        ancho="w-[min(26rem,calc(100vw-1.5rem))]"
        abierto={abierta}
        alCambiar={(valor) => {
          setAbierta(valor)
          if (valor) {
            setPagina(1)
            void notificaciones.refetch()
          }
        }}
        disparador={
          <Button
            variante="fantasma"
            soloIcono
            tamano={sesion.esTecnico ? 'sm' : 'md'}
            className={cn('relative text-nav-foreground hover:bg-nav-foreground/10', className)}
            aria-label={`Notificaciones${noLeidas ? `: ${noLeidas} sin leer` : ''}`}
          >
            <Bell size={sesion.esTecnico ? 18 : 20} aria-hidden="true" />
            {noLeidas > 0 ? (
              <span className="absolute -top-0.5 -right-0.5 flex min-w-4 items-center justify-center rounded-full bg-destructive px-1 text-2xs font-bold text-primary-foreground">
                {noLeidas > 9 ? '9+' : noLeidas}
              </span>
            ) : null}
          </Button>
        }
        contenido={
          <div className="flex flex-col gap-3">
            {/* Cabecera limpia */}
            <div className="flex items-center justify-between gap-2 border-b border-border pb-3">
              <div className="flex items-center gap-2.5">
                <span className="flex size-9 shrink-0 items-center justify-center rounded-xl bg-primary-soft text-primary-strong" aria-hidden="true">
                  <Bell size={17} />
                </span>
                <div>
                  <p className="text-sm font-bold text-foreground">Notificaciones</p>
                  <p className="text-xs text-muted-foreground">
                    {noLeidas === 0 ? 'Todo al día' : `${noLeidas} ${noLeidas === 1 ? 'aviso sin leer' : 'avisos sin leer'}`}
                  </p>
                </div>
              </div>
              {noLeidas > 0 ? (
                <Button variante="secundario" tamano="sm" cargando={guardando} icono={<CheckCheck size={14} />} onClick={() => void marcarTodas()}>
                  Marcar todas
                </Button>
              ) : null}
            </div>

            {/* Segmentado + acciones */}
            <div className="flex items-center gap-1.5">
              <div className="flex flex-1 items-center gap-1 rounded-xl border border-border bg-surface-2/70 p-1">
                <button
                  type="button"
                  aria-pressed={!soloPendientes}
                  onClick={() => { setSoloPendientes(false); setPagina(1) }}
                  className={cn(
                    'flex-1 rounded-lg px-2.5 py-1.5 text-xs font-semibold transition-all',
                    !soloPendientes ? 'bg-surface text-foreground shadow-xs' : 'text-muted-foreground hover:text-foreground',
                  )}
                >
                  Todas
                </button>
                <button
                  type="button"
                  aria-pressed={soloPendientes}
                  onClick={() => { setSoloPendientes(true); setPagina(1) }}
                  className={cn(
                    'inline-flex flex-1 items-center justify-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-semibold transition-all',
                    soloPendientes ? 'bg-surface text-foreground shadow-xs' : 'text-muted-foreground hover:text-foreground',
                  )}
                >
                  <span>Sin leer</span>
                  {noLeidas > 0 ? (
                    <span className="rounded-full bg-primary-soft px-1.5 py-0.2 text-[10px] font-bold text-primary-strong">
                      {noLeidas}
                    </span>
                  ) : null}
                </button>
              </div>
              <Button
                variante="fantasma"
                tamano="sm"
                soloIcono
                aria-label="Actualizar notificaciones"
                title="Actualizar"
                disabled={notificaciones.isFetching}
                onClick={() => void notificaciones.refetch()}
              >
                <RefreshCw size={14} className={notificaciones.isFetching ? 'animate-spin' : undefined} />
              </Button>
              {hay ? (
                <Button
                  variante="fantasma"
                  tamano="sm"
                  soloIcono
                  aria-label="Eliminar todas las notificaciones"
                  title="Vaciar bandeja"
                  disabled={guardando}
                  onClick={() => setConfirmarVaciado(true)}
                >
                  <Trash2 size={14} />
                </Button>
              ) : null}
            </div>

            {/* Lista de avisos */}
            {notificaciones.isPending ? (
              <SkeletonPanel filas={2} />
            ) : notificaciones.isError ? (
              <ErrorState compacto mensaje="No se pudieron cargar los avisos." alReintentar={() => void notificaciones.refetch()} />
            ) : hay ? (
              <ul className="sin-barra flex max-h-[56dvh] flex-col gap-2 overflow-y-auto">
                {notificaciones.data!.items.slice((paginaActual - 1) * 5, paginaActual * 5).map((notificacion) => {
                  const destino = rutaDe(notificacion.ticket_id, notificacion.enlace)
                  const cerrado = notificacion.tipo === 'mensaje_cerrado'
                  const estilo = estiloNotificacion(notificacion.tipo)
                  const Icono = estilo.Icono
                  const { codigo, tituloLimpio, mensajeLimpio } = separarCodigoTicket(notificacion.titulo, notificacion.mensaje)
                  return (
                    <li
                      key={notificacion.id}
                      className={cn(
                        'group relative flex items-start gap-2.5 rounded-xl border border-l-[3.5px] p-3 transition-colors',
                        cerrado
                          ? 'border-amber-200 border-l-amber-500 bg-amber-50/50 dark:border-amber-800/60 dark:bg-amber-950/25'
                          : notificacion.leida
                            ? 'border-border border-l-border bg-surface hover:bg-surface-2/50'
                            : cn('border-border/90 bg-primary-soft/20 hover:bg-primary-soft/35', estilo.borde),
                      )}
                    >
                      <span className={cn('relative mt-0.5 flex size-9 shrink-0 items-center justify-center rounded-xl', estilo.caja)} aria-hidden="true">
                        <Icono size={16} />
                        {!notificacion.leida ? (
                          <span className="absolute -top-0.5 -right-0.5 size-2.5 rounded-full bg-primary ring-2 ring-surface" aria-label="sin leer" />
                        ) : null}
                      </span>

                      <button
                        type="button"
                        onClick={() => void abrir(notificacion.id, destino, notificacion.leida)}
                        className={cn('min-w-0 flex-1 text-left', !destino && 'cursor-default')}
                      >
                        <div className="flex flex-wrap items-center gap-1.5 pr-12">
                          {codigo ? (
                            <span className="shrink-0 rounded-md bg-amber-100/90 px-1.5 py-0.5 font-mono text-[10.5px] font-bold text-amber-900 dark:bg-amber-900/50 dark:text-amber-200">
                              {codigo}
                            </span>
                          ) : null}
                          <span className="min-w-0 truncate text-xs font-bold text-foreground">{tituloLimpio}</span>
                        </div>

                        {cerrado ? (
                          <span className="mt-1 inline-block text-[11px] font-semibold text-amber-700 dark:text-amber-300">
                            Mensaje en ticket finalizado
                          </span>
                        ) : null}

                        <p className="mt-1 line-clamp-2 break-words text-xs leading-relaxed text-muted-foreground">
                          {mensajeLimpio}
                        </p>

                        <span
                          className="mt-1.5 inline-flex items-center gap-1 text-[11px] text-muted-foreground/85"
                          title={fechaHora(notificacion.creado_en)}
                        >
                          <Clock3 size={11} aria-hidden="true" />
                          {desdeHace(notificacion.creado_en)}
                        </span>
                      </button>

                      <div className="absolute top-2 right-2 flex items-center gap-0.5">
                        {!notificacion.leida ? (
                          <button
                            type="button"
                            aria-label={`Marcar como leída: ${notificacion.titulo}`}
                            title="Marcar como leída"
                            onClick={() => void abrir(notificacion.id, null, false)}
                            className="rounded-md p-1 text-muted-foreground transition-colors hover:bg-surface hover:text-primary-strong"
                          >
                            <Check size={14} />
                          </button>
                        ) : null}
                        <button
                          type="button"
                          aria-label={`Eliminar notificación: ${notificacion.titulo}`}
                          title="Eliminar"
                          disabled={guardando}
                          onClick={() => void eliminar(notificacion.id)}
                          className="rounded-md p-1 text-muted-foreground transition-colors hover:bg-surface hover:text-destructive-strong"
                        >
                          <Trash2 size={13} />
                        </button>
                      </div>
                    </li>
                  )
                })}
              </ul>
            ) : (
              <div className="flex flex-col items-center gap-1.5 py-6 text-center">
                <span className="flex size-10 items-center justify-center rounded-full bg-surface-2 text-muted-foreground">
                  <CheckCheck size={20} aria-hidden="true" />
                </span>
                <p className="text-sm font-semibold text-foreground">
                  {soloPendientes ? 'No tienes avisos sin leer' : 'Bandeja vacía'}
                </p>
                <p className="max-w-xs text-xs text-muted-foreground">
                  {sesion.esTecnico
                    ? 'Aquí verás avisos cuando te asignen un caso o respondan a tu consulta.'
                    : 'Aquí verás avisos cuando el equipo TI tome tu caso, responda o lo resuelva.'}
                </p>
              </div>
            )}

            {hay && totalPaginas > 1 ? (
              <div className="flex items-center justify-between border-t border-border pt-2.5 text-xs text-muted-foreground">
                <span>
                  Página <strong className="text-foreground">{paginaActual}</strong> de <strong className="text-foreground">{totalPaginas}</strong>
                </span>
                <div className="flex items-center gap-1">
                  <Button tamano="sm" variante="fantasma" soloIcono aria-label="Notificaciones anteriores" disabled={paginaActual === 1} onClick={() => setPagina(paginaActual - 1)}>
                    <ChevronLeft size={15} />
                  </Button>
                  <Button tamano="sm" variante="fantasma" soloIcono aria-label="Notificaciones siguientes" disabled={paginaActual === totalPaginas} onClick={() => setPagina(paginaActual + 1)}>
                    <ChevronRight size={15} />
                  </Button>
                </div>
              </div>
            ) : null}
          </div>
        }
      />
    </>
  )
}
