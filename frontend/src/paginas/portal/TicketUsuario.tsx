/**
 * Detalle de un ticket visto por quien lo reportó.
 *
 * La regla del chat la pone la API: `tiene_chat`. Si el equipo TI registró el
 * caso, no hay conversación y la pantalla lo explica en vez de mostrar una caja
 * de mensajes que nadie puede usar.
 */

import * as Dialog from '@radix-ui/react-dialog'
import {
  ArrowLeft,
  BookOpen,
  Building2,
  Calendar,
  Check,
  CheckCheck,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Clock,
  FileText,
  Headphones,
  Lightbulb,
  Maximize2,
  MessageSquare,
  Monitor,
  Star,
  UserRound,
  Wrench,
  X,
} from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { Link, useLocation, useParams, useSearchParams } from 'react-router-dom'

import { api, ErrorPeticion } from '../../api/cliente'
import { useMensajesTicket, usePreferenciaIa, useSugerenciaReporte, useTicket } from '../../api/hooks'
import { useTiempoReal } from '../../api/tiempoReal'
import type { CuerpoMensaje } from '../../api/tipos'
import { Button } from '../../componentes/base/Button'
import { BotonVolver } from '../../componentes/base/BotonVolver'
import { ErrorState, Nota, PageHeader, SkeletonPanel } from '../../componentes/base/Estructura'
import { ConfirmDialog } from '../../componentes/base/Sobreposiciones'
import { AdjuntosMensaje, CompositorMensaje } from '../../componentes/dominio/MultimediaChat'
import { AvatarTecnicoDeTicket, EsperandoTecnicoCard, PerfilTecnicoTicket } from '../../componentes/dominio/PerfilTecnicoTicket'
import { desdeHace, fechaCorta, fechaHora } from '../../dominio/formato'
import { useAvisos } from '../../estado/useAvisos'
import { useSesion } from '../../estado/useSesion'
import { cn } from '../../lib/cn'

export function TicketUsuario() {
  const { id } = useParams<{ id: string }>()
  const ubicacion = useLocation()
  const [searchParams, setSearchParams] = useSearchParams()
  const sesion = useSesion()
  const listaMensajes = useRef<HTMLUListElement>(null)
  const listaMensajesModal = useRef<HTMLUListElement>(null)
  const seguirMensajes = useRef(true)
  const [chatExpandido, setChatExpandido] = useState(false)
  const chatAutoAbierto = useRef<string | null>(null)
  const avisos = useAvisos()
  const ticket = useTicket(id)
  const cache = useQueryClient()
  const preferencias = usePreferenciaIa()
  const recomendacionesActivas = Boolean(preferencias.data?.recomendaciones_visibles)

  const ticketActual = ticket.data
  const ayuda = useSugerenciaReporte(
    { tipo_problema: ticketActual?.tipo_problema ?? undefined, descripcion: ticketActual?.descripcion ?? undefined },
    Boolean(ticketActual && recomendacionesActivas),
  )
  const tieneChat = Boolean(ticketActual?.tiene_chat)
  useTiempoReal('ticket', id, tieneChat)
  const mensajes = useMensajesTicket(id, tieneChat)
  const cantidadMensajes = mensajes.data?.items.length ?? 0
  const recargarTicket = ticket.refetch
  const recargarMensajes = mensajes.refetch

  useEffect(() => {
    if (!id || !tieneChat) return
    if (searchParams.get('chat') === '1' && chatAutoAbierto.current !== id) {
      chatAutoAbierto.current = id
      setChatExpandido(true)
      const siguiente = new URLSearchParams(searchParams)
      siguiente.delete('chat')
      setSearchParams(siguiente, { replace: true })
    }
  }, [id, tieneChat, searchParams, setSearchParams])

  useEffect(() => {
    if (listaMensajes.current && seguirMensajes.current) {
      listaMensajes.current.scrollTop = listaMensajes.current.scrollHeight
    }
    if (chatExpandido && listaMensajesModal.current) {
      listaMensajesModal.current.scrollTop = listaMensajesModal.current.scrollHeight
    }
  }, [cantidadMensajes, chatExpandido])

  useEffect(() => {
    const temporizador = window.setInterval(() => {
      if (document.visibilityState !== 'visible') return
      void recargarTicket()
      if (tieneChat) void recargarMensajes()
    }, 5_000)
    return () => window.clearInterval(temporizador)
  }, [id, tieneChat, recargarTicket, recargarMensajes])

  const [mensaje, setMensaje] = useState('')
  const [enviando, setEnviando] = useState(false)
  const [verDetalle, setVerDetalle] = useState(false)
  const [estrellaHover, setEstrellaHover] = useState<number | null>(null)
  const [valoracion, setValoracion] = useState<{ id: string; valor: number } | null>(null)
  const [valorando, setValorando] = useState(false)
  const bloqueoValoracion = useRef(false)
  const calificacion = typeof ticketActual?.satisfaccion === 'number'
    ? ticketActual.satisfaccion
    : valoracion && valoracion.id === id
      ? valoracion.valor
      : null
  const [confirmarReapertura, setConfirmarReapertura] = useState(false)
  const [reabriendo, setReabriendo] = useState(false)

  useEffect(() => {
    setMensaje('')
    setValoracion(null)
    setConfirmarReapertura(false)
    setVerDetalle(false)
    setChatExpandido(false)
    seguirMensajes.current = true
  }, [id])

  useEffect(() => {
    if (ticketActual) document.title = `${ticketActual.codigo} · Mesa de Ayuda`
  }, [ticketActual])

  const enviar = async (adjuntos: string[] = []) => {
    if (!id || (!mensaje.trim() && !adjuntos.length) || enviando) return false
    setEnviando(true)
    try {
      const cuerpo: CuerpoMensaje = { cuerpo: mensaje.trim(), adjuntos }
      await api.crear(`/tickets/${id}/mensajes`, cuerpo)
      setMensaje('')
      await mensajes.refetch()
      await ticket.refetch()
      return true
    } catch (fallo) {
      avisos.desdeError(fallo instanceof ErrorPeticion ? fallo : new Error('No pudimos enviar el mensaje.'))
      return false
    } finally {
      setEnviando(false)
    }
  }

  const valorar = async (estrellas: number) => {
    if (!id || calificacion || bloqueoValoracion.current) return
    bloqueoValoracion.current = true
    setValorando(true)
    try {
      const respuesta = await api.crear<{ satisfaccion: number }>(`/tickets/${id}/valorar`, { puntuacion: estrellas })
      setValoracion({ id, valor: respuesta.satisfaccion })
      cache.setQueryData(['ticket', id], (anterior: typeof ticketActual) => anterior ? { ...anterior, satisfaccion: respuesta.satisfaccion } : anterior)
      void cache.invalidateQueries({ queryKey: ['mis-tickets'] })
      avisos.exito('Gracias por tu valoración')
    } catch (fallo) {
      void ticket.refetch()
      avisos.desdeError(fallo)
    } finally {
      bloqueoValoracion.current = false
      setValorando(false)
    }
  }

  const reabrir = async () => {
    if (!id) return
    setReabriendo(true)
    try {
      await api.crear(`/tickets/${id}/estado`, { estado: 'en_progreso' })
      setConfirmarReapertura(false)
      await ticket.refetch()
      avisos.exito('Aviso reabierto', 'El equipo TI volverá a revisarlo.')
    } catch (fallo) {
      avisos.desdeError(fallo)
    } finally {
      setReabriendo(false)
    }
  }

  if (ticket.isLoading) return <SkeletonPanel filas={5} />

  if (ticket.isError) {
    const fallo = ticket.error
    return (
      <ErrorState
        mensaje={fallo instanceof ErrorPeticion && fallo.estado === 404 ? 'Ese ticket no existe o no es tuyo.' : 'No pudimos cargar el ticket.'}
        detalle={fallo instanceof Error ? fallo.message : undefined}
        alReintentar={() => void ticket.refetch()}
      />
    )
  }

  const datos = ticket.data
  if (!datos) return null

  const pasoActual = datos.estado === 'cerrado' ? 3 : datos.estado === 'nuevo' ? 1 : 2
  const tituloEstado = datos.estado === 'cerrado'
    ? 'Atención finalizada'
    : datos.estado === 'en_espera'
      ? 'En espera'
      : datos.estado === 'en_progreso'
        ? 'Técnico en atención'
        : 'Reporte recibido'
  const subtituloEstado = datos.estado === 'cerrado'
    ? 'Tu incidencia fue cerrada por el equipo TI.'
    : datos.estado === 'en_espera'
      ? 'La atención está pausada momentáneamente. Te avisaremos al retomar.'
      : datos.estado === 'en_progreso'
        ? 'Un especialista TI está trabajando en tu caso.'
        : 'Tu reporte llegó a soporte. En breve se asignará un técnico.'

  return (
    <div className="space-y-4 pb-6">
      <div className="space-y-1.5">
        <BotonVolver destino="/mis-tickets" />
        <PageHeader
          titulo={datos.asunto}
          descripcion={datos.codigo}
          migas={[
            { texto: 'Inicio', enlace: '/' },
            { texto: 'Mis reportes', enlace: '/mis-tickets' },
            { texto: datos.codigo },
          ]}
        />
      </div>

      {/* Aviso de envío exitoso */}
      {ubicacion.state?.reporteRecibido && datos.estado === 'nuevo' ? (
        <div role="status" className="flex items-center gap-3 rounded-2xl border border-emerald-200 bg-emerald-50/80 px-4 py-3.5 text-emerald-900 dark:border-emerald-800/60 dark:bg-emerald-950/40 dark:text-emerald-200">
          <span className="flex size-9 shrink-0 items-center justify-center rounded-xl bg-emerald-600 text-white" aria-hidden="true">
            <CheckCircle2 size={19} />
          </span>
          <div className="min-w-0">
            <p className="text-sm font-bold">¡Tu reporte fue enviado!</p>
            <p className="text-xs opacity-90">
              Código <strong className="font-mono">{datos.codigo}</strong> · Puedes enviar fotos o audios abajo en el chat.
            </p>
          </div>
        </div>
      ) : null}

      {/* ── Tarjeta unificada de seguimiento en vivo + fechas + detalles ── */}
      <section className="overflow-hidden rounded-2xl border border-border/80 bg-surface shadow-xs">
        <div className="p-5">
          <div className="flex items-start justify-between gap-3">
            <div className="flex items-center gap-3">
              <span
                className={cn(
                  'flex size-11 shrink-0 items-center justify-center rounded-2xl',
                  datos.estado === 'cerrado'
                    ? 'bg-emerald-100 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300'
                    : datos.estado === 'en_espera'
                      ? 'bg-amber-100 text-amber-700 dark:bg-amber-950/60 dark:text-amber-300'
                      : 'bg-blue-100 text-blue-700 dark:bg-blue-950/60 dark:text-blue-300',
                )}
                aria-hidden="true"
              >
                {datos.estado === 'cerrado' ? <CheckCircle2 size={22} /> : datos.estado === 'en_progreso' ? <Wrench size={20} /> : <Clock size={21} />}
              </span>
              <div>
                <h2 className="text-base font-extrabold text-foreground sm:text-lg">{tituloEstado}</h2>
                <p className="text-xs text-muted-foreground sm:text-sm">{subtituloEstado}</p>
              </div>
            </div>
          </div>

          {/* Línea de progreso con 3 hitos claros */}
          <ol aria-label="Progreso de tu reporte" className="mt-5 grid grid-cols-3 gap-2">
            {[
              { numero: 1, etiqueta: 'Recibido' },
              { numero: 2, etiqueta: 'En atención' },
              { numero: 3, etiqueta: 'Finalizado' },
            ].map((etapa) => {
              const completado = pasoActual > etapa.numero || (pasoActual === 3 && etapa.numero === 3)
              const actual = pasoActual === etapa.numero && pasoActual < 3
              return (
                <li key={etapa.numero} className="flex flex-col gap-1.5">
                  <div
                    className={cn(
                      'h-2 w-full rounded-full transition-colors',
                      completado
                        ? 'bg-emerald-500'
                        : actual
                          ? 'bg-primary'
                          : 'bg-surface-2',
                    )}
                  />
                  <span
                    className={cn(
                      'inline-flex items-center gap-1 text-xs font-bold',
                      completado
                        ? 'text-emerald-700 dark:text-emerald-400'
                        : actual
                          ? 'text-primary-strong'
                          : 'text-muted-foreground',
                    )}
                  >
                    {completado ? <Check size={12} strokeWidth={3} aria-hidden="true" /> : null}
                    {etapa.etiqueta}
                  </span>
                </li>
              )
            })}
          </ol>
        </div>

        {/* Franja inferior limpia con fechas y botón para desplegar datos del reporte */}
        <div className="flex flex-col gap-2.5 border-t border-border/70 bg-surface-2/40 px-4 py-3 text-xs text-muted-foreground sm:flex-row sm:flex-wrap sm:items-center sm:justify-between sm:px-5">
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
            <span className="inline-flex items-center gap-1.5">
              <Calendar size={13} aria-hidden="true" />
              <span>Creado: <strong className="font-semibold text-foreground">{fechaHora(datos.creado_en)}</strong></span>
            </span>
            <span className="inline-flex items-center gap-1.5">
              <Clock size={13} aria-hidden="true" />
              <span>{datos.estado === 'cerrado' && datos.cerrado_en ? `Cerrado ${desdeHace(datos.cerrado_en)}` : `Abierto ${desdeHace(datos.creado_en)}`}</span>
            </span>
          </div>

          <button
            type="button"
            aria-expanded={verDetalle}
            onClick={() => setVerDetalle((v) => !v)}
            className="inline-flex w-full items-center justify-center gap-1.5 rounded-xl border border-border bg-surface px-3 py-1.5 text-xs font-bold text-foreground transition-colors hover:border-primary/50 hover:text-primary-strong sm:w-auto sm:rounded-full sm:py-1"
          >
            <FileText size={12} aria-hidden="true" />
            <span>{verDetalle ? 'Ocultar detalle' : 'Ver mi reporte'}</span>
            <ChevronDown size={13} className={cn('transition-transform', verDetalle && 'rotate-180')} aria-hidden="true" />
          </button>
        </div>

        {verDetalle ? (
          <div className="space-y-3.5 border-t border-border/70 bg-surface px-4 py-4 sm:px-5">
            <p className="whitespace-pre-line text-sm leading-relaxed text-foreground sm:text-base">
              {datos.descripcion}
            </p>
            <dl className="grid grid-cols-2 gap-2.5 border-t border-border/60 pt-3.5 text-sm sm:grid-cols-3 sm:gap-3">
              <div className="rounded-xl border border-border/60 bg-surface-2/40 p-2.5 sm:border-0 sm:bg-transparent sm:p-0">
                <Dato
                  Icono={UserRound}
                  etiqueta="Solicitud"
                  valor={datos.reporte_para === 'oficina' ? 'Para mi oficina' : datos.reporte_para === 'companero' ? 'Para un compañero' : 'Para mí'}
                  tono="bg-blue-100/90 text-blue-700 dark:bg-blue-950/70 dark:text-blue-300"
                />
              </div>
              <div className="rounded-xl border border-border/60 bg-surface-2/40 p-2.5 sm:border-0 sm:bg-transparent sm:p-0">
                <Dato
                  Icono={Monitor}
                  etiqueta="Equipo"
                  valor={datos.activo_nombre ?? 'No indicado'}
                  tono="bg-indigo-100/90 text-indigo-700 dark:bg-indigo-950/70 dark:text-indigo-300"
                />
              </div>
              <div className="col-span-2 rounded-xl border border-border/60 bg-surface-2/40 p-2.5 sm:col-span-1 sm:border-0 sm:bg-transparent sm:p-0">
                <Dato
                  Icono={Building2}
                  etiqueta="Oficina"
                  valor={datos.oficina_nombre ?? 'Sin oficina'}
                  tono="bg-cyan-100/90 text-cyan-700 dark:bg-cyan-950/70 dark:text-cyan-300"
                />
              </div>
            </dl>
          </div>
        ) : null}
      </section>

      {/* ── Presentación del técnico (estilo Rappi) o estado "Asignando técnico" ── */}
      {datos.tecnico_nombre && datos.tecnico_id ? (
        <PerfilTecnicoTicket
          ticketId={id!}
          tecnicoId={datos.tecnico_id}
          nombre={datos.tecnico_nombre}
          tieneFoto={datos.tecnico_tiene_foto}
          cerrado={datos.estado === 'cerrado'}
        />
      ) : datos.tecnico_nombre ? (
        <div className="flex items-center gap-2 rounded-2xl border border-border bg-surface px-4 py-3 text-sm">
          <span className="size-2 rounded-full bg-emerald-500" aria-hidden="true" />
          <span>Te atiende <strong>{datos.tecnico_nombre}</strong> · Soporte TI</span>
        </div>
      ) : datos.estado !== 'cerrado' ? (
        <EsperandoTecnicoCard />
      ) : null}

      {recomendacionesActivas && ayuda.data?.disponible && ayuda.data.articulos?.length ? (
        <aside className="overflow-hidden rounded-2xl border border-emerald-200/80 bg-surface shadow-xs dark:border-emerald-900/50" aria-label="Guías recomendadas">
          <div className="flex items-center gap-2.5 border-b border-emerald-100/90 bg-gradient-to-r from-emerald-50/80 via-surface to-surface px-4 py-3 dark:border-emerald-900/40 dark:from-emerald-950/35">
            <span className="flex size-8 shrink-0 items-center justify-center rounded-xl bg-emerald-100 text-emerald-700 dark:bg-emerald-900/60 dark:text-emerald-300" aria-hidden="true">
              <Lightbulb size={16} />
            </span>
            <div className="min-w-0">
              <p className="text-xs font-extrabold uppercase tracking-wider text-emerald-800 dark:text-emerald-300">
                Guías que pueden ayudarte
              </p>
              <p className="text-xs text-muted-foreground">Soluciones rápidas mientras te atiende soporte</p>
            </div>
          </div>
          <ul className="divide-y divide-border/60">
            {ayuda.data.articulos.slice(0, 3).map((articulo) => (
              <li key={articulo.id}>
                <Link
                  className="group flex items-center gap-3 px-4 py-3 transition-colors hover:bg-emerald-50/40 dark:hover:bg-emerald-950/20"
                  title={articulo.titulo}
                  to={`/ayuda/${articulo.id}`}
                >
                  <span className="flex size-9 shrink-0 items-center justify-center rounded-xl bg-surface-2 text-emerald-700 transition-colors group-hover:bg-emerald-100 dark:text-emerald-300 dark:group-hover:bg-emerald-900/60" aria-hidden="true">
                    <BookOpen size={16} />
                  </span>
                  <div className="min-w-0 flex-1">
                    <span className="block truncate text-sm font-bold text-foreground group-hover:text-emerald-700 dark:group-hover:text-emerald-300">
                      {articulo.titulo}
                    </span>
                    <span className="block text-xs text-muted-foreground">Ver solución paso a paso</span>
                  </div>
                  <ChevronRight size={16} className="shrink-0 text-muted-foreground transition-transform group-hover:translate-x-0.5 group-hover:text-emerald-700 dark:group-hover:text-emerald-300" aria-hidden="true" />
                </Link>
              </li>
            ))}
          </ul>
        </aside>
      ) : null}

      {/* ── Resultado de la atención ── */}
      {datos.nota_resolucion ? (
        <section
          aria-label={datos.resultado_cierre === 'sin_solucion' ? 'Último cierre sin solución' : 'Resultado de la atención'}
          className={cn(
            'overflow-hidden rounded-2xl border bg-surface shadow-sm',
            datos.resultado_cierre === 'sin_solucion'
              ? 'border-amber-300/80 dark:border-amber-800/70'
              : 'portal-resultado border-emerald-300/80 dark:border-emerald-800/70',
          )}
        >
          <header
            className={cn(
              'flex flex-wrap items-center justify-between gap-2.5 border-b px-4 py-3',
              datos.resultado_cierre === 'sin_solucion'
                ? 'border-amber-200/80 bg-gradient-to-r from-amber-50 via-amber-50/60 to-transparent dark:border-amber-800/60 dark:from-amber-950/50'
                : 'border-emerald-200/80 bg-gradient-to-r from-emerald-50 via-emerald-50/60 to-transparent dark:border-emerald-800/60 dark:from-emerald-950/50',
            )}
          >
            <div className="flex items-center gap-2.5">
              <span
                className={cn(
                  'grid size-9 shrink-0 place-items-center rounded-xl',
                  datos.resultado_cierre === 'sin_solucion'
                    ? 'bg-amber-100 text-amber-700 dark:bg-amber-900/60 dark:text-amber-300'
                    : 'bg-emerald-100 text-emerald-700 dark:bg-emerald-900/60 dark:text-emerald-300',
                )}
                aria-hidden="true"
              >
                <CheckCircle2 size={18} />
              </span>
              <div>
                <h2 className="text-sm font-bold text-foreground">
                  {datos.resultado_cierre === 'sin_solucion' ? 'Último cierre sin solución' : 'Resultado de la atención'}
                </h2>
                <p className="text-xs text-muted-foreground">Respuesta final registrada por el equipo TI.</p>
              </div>
            </div>
            <span
              className={cn(
                'inline-flex items-center rounded-full px-2.5 py-1 text-[11px] font-bold',
                datos.resultado_cierre === 'sin_solucion'
                  ? 'bg-amber-100 text-amber-800 dark:bg-amber-900/60 dark:text-amber-200'
                  : 'bg-emerald-100 text-emerald-800 dark:bg-emerald-900/60 dark:text-emerald-200',
              )}
            >
              {datos.resultado_cierre === 'sin_solucion' ? 'Sin solución' : 'Finalizado'}
            </span>
          </header>
          <div className="p-4">
            <div
              className={cn(
                'rounded-xl border border-border/80 border-l-4 bg-surface-2/50 p-3.5',
                datos.resultado_cierre === 'sin_solucion' ? 'border-l-amber-500' : 'border-l-emerald-500',
              )}
            >
              <p className="break-words whitespace-pre-line text-base leading-relaxed text-foreground">
                {datos.nota_resolucion}
              </p>
            </div>
          </div>
        </section>
      ) : null}

      {/* ── Conversación con soporte (diseño estilo WhatsApp + pantalla desplegable) ── */}
      {tieneChat ? (() => {
        const renderListaMensajes = (
          refLista: React.RefObject<HTMLUListElement | null>,
          claseLista: string,
        ) => (
          <ul
            ref={refLista}
            aria-label="Mensajes con soporte"
            onScroll={() => {
              const lista = refLista.current
              if (lista) seguirMensajes.current = lista.scrollHeight - lista.scrollTop - lista.clientHeight < 100
            }}
            className={cn(
              'sin-barra flex flex-col gap-1.5 overflow-y-auto overscroll-y-auto bg-[#edf2f8] px-3.5 py-4 dark:bg-[#0c1424] sm:px-5',
              claseLista,
            )}
          >
            {mensajes.isPending ? (
              <li role="status" className="my-auto py-6 text-center text-sm text-muted-foreground">Cargando mensajes…</li>
            ) : null}

            {(mensajes.data?.items ?? []).map((item, idx, arr) => {
              const propio = item.autor_id === sesion.usuario?.id
              const anterior = idx > 0 ? arr[idx - 1] : null
              const diaActual = etiquetaDiaChat(item.creado_en)
              const diaAnterior = anterior ? etiquetaDiaChat(anterior.creado_en) : null
              const mostrarDia = diaActual !== diaAnterior
              const mismoAutor = !mostrarDia && anterior?.autor_id === item.autor_id
              const esSoporte = ['tecnico', 'administrador'].includes(item.autor_rol)

              return (
                <li key={item.id} className={cn('flex flex-col', !mismoAutor && idx > 0 && 'mt-2.5')}>
                  {mostrarDia ? (
                    <div className="my-2 flex justify-center">
                      <span className="rounded-full border border-border/70 bg-surface/95 px-3 py-0.5 text-[11px] font-semibold text-muted-foreground shadow-2xs">
                        {diaActual}
                      </span>
                    </div>
                  ) : null}

                  <div className={cn('flex items-end gap-2', propio ? 'justify-end' : 'justify-start')}>
                    {!propio ? (
                      <div className="w-8 shrink-0">
                        {!mismoAutor && id && item.autor_id && item.autor_id === datos.tecnico_id && esSoporte ? (
                          <AvatarTecnicoDeTicket
                            ticketId={id}
                            tecnicoId={item.autor_id}
                            nombre={item.autor_nombre}
                            tieneFoto={item.autor_tiene_foto}
                          />
                        ) : null}
                      </div>
                    ) : null}

                    <div className={cn('flex max-w-[84%] flex-col sm:max-w-[78%]', propio ? 'items-end' : 'items-start')}>
                      {!mismoAutor && !propio ? (
                        <div className="mb-1 flex flex-wrap items-center gap-1.5 px-1 text-xs">
                          <span className="font-bold text-foreground">{item.autor_nombre}</span>
                          {esSoporte ? (
                            <span className="rounded-full bg-blue-100 px-2 py-0.5 text-[10px] font-bold text-blue-700 dark:bg-blue-950/60 dark:text-blue-300">
                              Soporte TI
                            </span>
                          ) : null}
                        </div>
                      ) : null}

                      <div
                        style={{
                          borderRadius: propio ? '18px 18px 5px 18px' : '18px 18px 18px 5px',
                        }}
                        className={cn(
                          'min-w-[4.5rem] break-words px-3.5 py-2 shadow-xs',
                          propio
                            ? 'bg-gradient-to-br from-blue-600 to-blue-700 text-white'
                            : 'border border-border/70 bg-surface text-foreground',
                        )}
                      >
                        {item.cuerpo ? (
                          <p className="whitespace-pre-line text-sm leading-relaxed sm:text-[15px]">{item.cuerpo}</p>
                        ) : null}
                        <AdjuntosMensaje adjuntos={item.adjuntos} propio={propio} />
                        <div className={cn('mt-1 flex items-center justify-end gap-1 text-[10.5px] leading-none', propio ? 'text-blue-100/90' : 'text-muted-foreground')}>
                          <span className="tabular-nums">{horaCortaChat(item.creado_en)}</span>
                          {propio ? <CheckCheck size={13} className="shrink-0 opacity-90" aria-hidden="true" /> : null}
                        </div>
                      </div>
                    </div>
                  </div>
                </li>
              )
            })}

            {!mensajes.isPending && !mensajes.isError && cantidadMensajes === 0 ? (
              <li className="my-auto flex flex-col items-center justify-center py-8 text-center">
                <span className="flex size-12 items-center justify-center rounded-2xl bg-surface text-primary-strong shadow-xs" aria-hidden="true">
                  <MessageSquare size={22} />
                </span>
                <p className="mt-2.5 text-sm font-bold text-foreground">Tu reporte ya llegó a soporte</p>
                <p className="mt-0.5 max-w-xs text-xs text-muted-foreground">
                  Escribe aquí abajo o abre el chat completo para conversar con el técnico como en WhatsApp.
                </p>
              </li>
            ) : null}
          </ul>
        )

        return (
          <>
            <section className="overflow-hidden rounded-2xl border border-border/80 bg-surface shadow-xs">
              <header className="flex items-center justify-between gap-2.5 border-b border-border/80 bg-surface px-4 py-3 sm:px-5">
                <div className="flex min-w-0 items-center gap-2.5">
                  {datos.tecnico_nombre && datos.tecnico_id && id ? (
                    <AvatarTecnicoDeTicket
                      ticketId={id}
                      tecnicoId={datos.tecnico_id}
                      nombre={datos.tecnico_nombre}
                      tieneFoto={datos.tecnico_tiene_foto}
                    />
                  ) : (
                    <span className="flex size-9 shrink-0 items-center justify-center rounded-xl bg-blue-100 text-blue-700 dark:bg-blue-950/60 dark:text-blue-300" aria-hidden="true">
                      <MessageSquare size={18} />
                    </span>
                  )}
                  <div className="min-w-0 flex-1">
                    <h2 className="truncate text-sm font-extrabold text-foreground">
                      {datos.tecnico_nombre ? datos.tecnico_nombre : 'Habla con soporte'}
                    </h2>
                    <div className="mt-0.5 flex items-center gap-1.5 text-xs text-muted-foreground">
                      <span className="inline-flex shrink-0 items-center gap-1 whitespace-nowrap font-bold text-emerald-700 dark:text-emerald-400">
                        <span className="size-1.5 shrink-0 rounded-full bg-emerald-500" aria-hidden="true" />
                        En vivo
                      </span>
                      <span className="opacity-45" aria-hidden="true">·</span>
                      <span className="truncate">Fotos, audio y texto</span>
                    </div>
                  </div>
                </div>

                <button
                  type="button"
                  onClick={() => setChatExpandido(true)}
                  className="inline-flex shrink-0 items-center gap-1.5 rounded-full border border-primary/25 bg-primary-soft px-3 py-1.5 text-xs font-bold text-primary-strong transition-colors hover:bg-primary hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                  title="Abrir chat en pantalla desplegable"
                >
                  <Maximize2 size={13} aria-hidden="true" />
                  <span className="hidden sm:inline">Abrir chat</span>
                  <span className="sm:hidden">Ampliar</span>
                </button>
              </header>

              {mensajes.isError ? (
                <div className="p-4">
                  <ErrorState compacto mensaje="No pudimos cargar la conversación." alReintentar={() => void mensajes.refetch()} />
                </div>
              ) : null}

              {renderListaMensajes(listaMensajes, 'max-h-56 min-h-36 sm:max-h-[42vh] sm:min-h-48')}

              <div className="border-t border-border/80 bg-surface p-3 sm:p-4">
                <CompositorMensaje key={`inline-${id}`} valor={mensaje} alCambiar={setMensaje} cargando={enviando} onEnviar={enviar} textoEnviar="Enviar" />
              </div>
            </section>

            {/* ── Pantalla desplegable estilo WhatsApp (solo usuario) ── */}
            <Dialog.Root open={chatExpandido} onOpenChange={setChatExpandido}>
              <Dialog.Portal>
                <Dialog.Overlay className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-xs" />
                <Dialog.Content
                  aria-describedby={undefined}
                  className="fixed inset-0 z-50 flex h-[100dvh] w-screen flex-col overflow-hidden bg-surface shadow-2xl focus:outline-none sm:inset-auto sm:top-1/2 sm:left-1/2 sm:h-[min(46rem,calc(100dvh-2.5rem))] sm:w-[min(36rem,calc(100vw-2rem))] sm:-translate-x-1/2 sm:-translate-y-1/2 sm:rounded-3xl sm:border sm:border-border/80"
                >
                  {/* Cabecera estilo WhatsApp institucional */}
                  <header className="flex shrink-0 items-center justify-between gap-2.5 bg-gradient-to-r from-[#0b1f44] via-[#13387a] to-[#1d4ed8] px-3.5 py-3 text-white shadow-sm sm:px-5">
                    <div className="flex min-w-0 items-center gap-2.5">
                      <button
                        type="button"
                        onClick={() => setChatExpandido(false)}
                        aria-label="Volver al reporte"
                        className="flex size-9 shrink-0 items-center justify-center rounded-full bg-white/10 text-white transition-colors hover:bg-white/20"
                      >
                        <ArrowLeft size={18} />
                      </button>

                      {datos.tecnico_nombre && datos.tecnico_id && id ? (
                        <AvatarTecnicoDeTicket
                          ticketId={id}
                          tecnicoId={datos.tecnico_id}
                          nombre={datos.tecnico_nombre}
                          tieneFoto={datos.tecnico_tiene_foto}
                        />
                      ) : (
                        <span className="flex size-9 shrink-0 items-center justify-center rounded-full bg-white/15 text-white ring-1 ring-white/25" aria-hidden="true">
                          <Headphones size={18} />
                        </span>
                      )}

                      <div className="min-w-0 leading-tight">
                        <Dialog.Title className="truncate text-sm font-extrabold text-white sm:text-base">
                          {datos.tecnico_nombre || 'Soporte TI · OTIC'}
                        </Dialog.Title>
                        <p className="mt-0.5 flex items-center gap-1.5 truncate text-[11px] text-sky-100/90">
                          <span className="size-1.5 shrink-0 rounded-full bg-emerald-400" aria-hidden="true" />
                          <span>En vivo</span>
                          <span className="opacity-60">·</span>
                          <span className="truncate font-mono">{datos.codigo}</span>
                        </p>
                      </div>
                    </div>

                    <Dialog.Close asChild>
                      <button
                        type="button"
                        aria-label="Cerrar chat desplegable"
                        className="flex size-9 shrink-0 items-center justify-center rounded-full bg-white/10 text-white transition-colors hover:bg-white/20"
                      >
                        <X size={18} />
                      </button>
                    </Dialog.Close>
                  </header>

                  {/* Mensajes ocupando toda la pantalla disponible */}
                  {renderListaMensajes(listaMensajesModal, 'flex-1')}

                  {/* Compositor fijo abajo (como WhatsApp) */}
                  <div className="shrink-0 border-t border-border/80 bg-surface p-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] sm:p-4">
                    <CompositorMensaje key={`modal-${id}`} valor={mensaje} alCambiar={setMensaje} cargando={enviando} onEnviar={enviar} textoEnviar="Enviar" />
                  </div>
                </Dialog.Content>
              </Dialog.Portal>
            </Dialog.Root>
          </>
        )
      })() : (
        <Nota tono="info" titulo="Este ticket no tiene conversación" icono={<MessageSquare size={16} aria-hidden="true" />}>
          Lo registró el equipo TI directamente, así que no hay un canal de chat. El seguimiento está en su estado y solución.
        </Nota>
      )}

      {/* ── Valoración interactiva al cerrar ── */}
      {datos.estado === 'cerrado' ? (
        <section className="overflow-hidden rounded-2xl border border-amber-200/80 bg-surface shadow-xs dark:border-amber-900/50">
          <div className="bg-gradient-to-b from-amber-50/75 via-surface to-surface px-5 pt-5 pb-4 text-center dark:from-amber-950/30 dark:via-surface">
            <span className="mx-auto flex size-11 items-center justify-center rounded-2xl bg-amber-100 text-amber-600 shadow-xs dark:bg-amber-900/60 dark:text-amber-300" aria-hidden="true">
              <Star size={22} className="fill-amber-400 text-amber-500" />
            </span>
            <h2 className="mt-3 text-base font-extrabold text-foreground sm:text-lg">
              ¿Cómo te fue con la atención?
            </h2>
            <p className="mt-0.5 text-xs text-muted-foreground sm:text-sm">
              Tu calificación aparece en el perfil del especialista.
            </p>

            <div
              className="mt-4 flex items-center justify-center gap-1.5 sm:gap-2"
              aria-busy={valorando}
              onMouseLeave={() => setEstrellaHover(null)}
            >
              {[1, 2, 3, 4, 5].map((estrella) => {
                const iluminada = calificacion ? estrella <= calificacion : estrellaHover !== null && estrella <= estrellaHover
                return (
                  <button
                    key={estrella}
                    type="button"
                    onMouseEnter={() => { if (!calificacion) setEstrellaHover(estrella) }}
                    onClick={() => void valorar(estrella)}
                    aria-label={`Valorar con ${estrella} ${estrella === 1 ? 'estrella' : 'estrellas'}`}
                    aria-pressed={calificacion === estrella}
                    disabled={valorando || Boolean(calificacion)}
                    className={cn(
                      'flex size-12 items-center justify-center rounded-2xl border transition-all hover:scale-110 active:scale-95 disabled:cursor-default disabled:hover:scale-100',
                      iluminada
                        ? 'border-amber-300/80 bg-amber-50 shadow-xs dark:border-amber-700/60 dark:bg-amber-950/50'
                        : 'border-border/70 bg-surface hover:border-amber-300/70 hover:bg-amber-50/50 dark:hover:bg-amber-950/30',
                    )}
                  >
                    <Star
                      size={24}
                      aria-hidden="true"
                      className={iluminada ? 'text-amber-500' : 'text-muted-foreground/45'}
                      fill={iluminada ? 'currentColor' : 'none'}
                    />
                  </button>
                )
              })}
            </div>

            <div className="mt-3 min-h-6">
              {valorando ? (
                <span role="status" className="text-xs font-medium text-muted-foreground">Guardando calificación…</span>
              ) : calificacion ? (
                <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-100/90 px-3 py-1 text-xs font-bold text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300">
                  <CheckCircle2 size={14} aria-hidden="true" />
                  ¡Gracias! Calificaste con {calificacion}/5 · {ETIQUETAS_CALIFICACION[calificacion - 1]}
                </span>
              ) : (
                <span className="text-xs font-semibold text-amber-800/90 dark:text-amber-300/90">
                  {estrellaHover ? ETIQUETAS_CALIFICACION[estrellaHover - 1] : 'Toca una estrella para calificar'}
                </span>
              )}
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border/70 bg-surface-2/40 px-5 py-3">
            <span className="text-xs text-muted-foreground">¿El problema volvió a ocurrir?</span>
            <Button variante="secundario" tamano="sm" onClick={() => setConfirmarReapertura(true)}>
              El problema continúa
            </Button>
          </div>
        </section>
      ) : null}

      <div className="pt-1">
        <Link
          to="/mis-tickets"
          className="group inline-flex w-full items-center justify-center gap-2 rounded-full border border-border/80 bg-surface py-2 pr-4 pl-2 text-xs font-bold text-foreground shadow-2xs transition-all hover:border-primary/45 hover:bg-primary-soft/50 hover:text-primary-strong active:scale-[0.99] sm:w-auto sm:py-1.5"
        >
          <span
            className="flex size-6 shrink-0 items-center justify-center rounded-full bg-surface-2 text-primary-strong transition-transform group-hover:-translate-x-0.5 group-hover:bg-primary group-hover:text-white"
            aria-hidden="true"
          >
            <ArrowLeft size={13} strokeWidth={2.4} />
          </span>
          <span>Volver a mis reportes</span>
        </Link>
      </div>

      <ConfirmDialog
        abierto={confirmarReapertura}
        alCerrar={() => setConfirmarReapertura(false)}
        alConfirmar={() => void reabrir()}
        titulo="Reabrir aviso"
        mensaje={<>Vas a reabrir el ticket <strong>{datos.codigo}</strong>. Volverá a <strong>En progreso</strong>.</>}
        textoConfirmar="Reabrir aviso"
        cargando={reabriendo}
      />
    </div>
  )
}

const ETIQUETAS_CALIFICACION = ['Muy mala', 'Regular', 'Buena', 'Muy buena', '¡Excelente!']

function horaCortaChat(valor: string): string {
  const fecha = new Date(valor)
  if (Number.isNaN(fecha.getTime())) return ''
  return new Intl.DateTimeFormat('es-PE', { hour: '2-digit', minute: '2-digit', hour12: false }).format(fecha)
}

function etiquetaDiaChat(valor: string): string {
  const fecha = new Date(valor)
  if (Number.isNaN(fecha.getTime())) return ''
  const hoy = new Date()
  if (fecha.toDateString() === hoy.toDateString()) return 'Hoy'
  const ayer = new Date(hoy)
  ayer.setDate(hoy.getDate() - 1)
  if (fecha.toDateString() === ayer.toDateString()) return 'Ayer'
  return fechaCorta(valor)
}

function Dato({
  Icono,
  etiqueta,
  valor,
  tono,
}: {
  Icono: typeof UserRound
  etiqueta: string
  valor: string
  tono?: string
}) {
  return (
    <div className="flex min-w-0 items-start gap-2.5">
      {tono ? (
        <span className={`flex size-7 shrink-0 items-center justify-center rounded-lg ${tono}`} aria-hidden="true">
          <Icono size={14} />
        </span>
      ) : (
        <Icono size={15} className="mt-0.5 shrink-0 text-muted-foreground" aria-hidden="true" />
      )}
      <div className="min-w-0">
        <dt className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">{etiqueta}</dt>
        <dd className="mt-0.5 break-words font-semibold text-foreground">{valor}</dd>
      </div>
    </div>
  )
}
