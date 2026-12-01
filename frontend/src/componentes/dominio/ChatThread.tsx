/**
 * Conversación del ticket (vista de técnicos y administradores).
 *
 * Mensajes del usuario y del equipo TI agrupados por remitente y día,
 * con respuestas rápidas integradas, burbujas estilo mensajería y
 * pantalla desplegable estilo WhatsApp (pantalla completa en móvil y
 * ventana centrada en PC).
 */

import * as Dialog from '@radix-ui/react-dialog'
import { ArrowLeft, CheckCheck, Maximize2, MessageCircle, Sparkles, X, Zap } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { useQuery } from '@tanstack/react-query'
import { api } from '../../api/cliente'
import { useMensajesTicket } from '../../api/hooks'
import type { RespuestasRapidasRespuesta } from '../../api/tipos'
import { fechaCorta } from '../../dominio/formato'
import { useSesion } from '../../estado/useSesion'
import { cn } from '../../lib/cn'
import { AvatarTecnico } from './AvatarTecnico'
import { AdjuntosMensaje, CompositorMensaje } from './MultimediaChat'

function horaCorta(valor: string): string {
  const fecha = new Date(valor)
  if (Number.isNaN(fecha.getTime())) return ''
  return new Intl.DateTimeFormat('es-PE', { hour: '2-digit', minute: '2-digit', hour12: false }).format(fecha)
}

function etiquetaDia(valor: string): string {
  const fecha = new Date(valor)
  if (Number.isNaN(fecha.getTime())) return ''
  const hoy = new Date()
  if (fecha.toDateString() === hoy.toDateString()) return 'Hoy'
  const ayer = new Date(hoy)
  ayer.setDate(hoy.getDate() - 1)
  if (fecha.toDateString() === ayer.toDateString()) return 'Ayer'
  return fechaCorta(valor)
}

export function ChatThread({
  ticketId,
  valor,
  alCambiar,
  cargando,
  onEnviar,
  codigoTicket,
  usuarioNombre,
}: {
  ticketId: string
  valor: string
  alCambiar: (valor: string) => void
  cargando: boolean
  onEnviar: (adjuntos?: string[]) => Promise<boolean | void>
  codigoTicket?: string
  usuarioNombre?: string | null
}) {
  const sesion = useSesion()
  const mensajes = useMensajesTicket(ticketId, true)
  const miId = sesion.usuario?.id
  const listaRef = useRef<HTMLUListElement>(null)
  const listaModalRef = useRef<HTMLUListElement>(null)
  const [chatAmpliado, setChatAmpliado] = useState(false)
  const items = mensajes.data?.items ?? []
  const plantillas = useQuery({
    queryKey: ['kb', 'respuestas-rapidas'],
    queryFn: () => api.obtener<RespuestasRapidasRespuesta>('/kb/respuestas-rapidas'),
    enabled: sesion.esTecnico,
  })

  useEffect(() => {
    if (listaRef.current) listaRef.current.scrollTop = listaRef.current.scrollHeight
    if (listaModalRef.current) listaModalRef.current.scrollTop = listaModalRef.current.scrollHeight
  }, [items.length, chatAmpliado])

  const renderMensajes = () => (
    <>
      {items.map((item, idx) => {
        const propio = item.autor_id === miId
        const anterior = idx > 0 ? items[idx - 1] : null
        const diaActual = etiquetaDia(item.creado_en)
        const diaAnterior = anterior ? etiquetaDia(anterior.creado_en) : null
        const mostrarDia = diaActual !== diaAnterior
        const mismoAutor = !mostrarDia && anterior?.autor_id === item.autor_id && anterior?.es_ia === item.es_ia
        const etiquetaRol = item.autor_rol === 'administrador' ? 'Admin TI' : item.autor_rol === 'tecnico' ? 'Técnico TI' : 'Usuario'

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
                  {!mismoAutor && !item.es_ia && item.autor_id ? (
                    <AvatarTecnico id={item.autor_id} nombre={item.autor_nombre} tieneFoto={item.autor_tiene_foto} tamano="sm" />
                  ) : null}
                </div>
              ) : null}

              <div className={cn('flex max-w-[84%] flex-col sm:max-w-[78%]', propio ? 'items-end' : 'items-start')}>
                {!mismoAutor && !propio ? (
                  <div className="mb-1 flex flex-wrap items-center gap-1.5 px-1 text-xs">
                    {sesion.esTecnico && sesion.puede('usuarios.ver') && item.autor_id && !item.es_ia ? (
                      <Link
                        to={`/panel/usuarios/${item.autor_id}`}
                        onClick={() => setChatAmpliado(false)}
                        className="font-bold text-foreground hover:text-primary-strong hover:underline"
                      >
                        {item.autor_nombre}
                      </Link>
                    ) : (
                      <span className="font-bold text-foreground">{item.autor_nombre}</span>
                    )}
                    <span className="rounded-full bg-surface px-2 py-0.2 text-[10px] font-semibold text-muted-foreground shadow-2xs">
                      {etiquetaRol}
                    </span>
                    {item.es_ia ? (
                      <span className="inline-flex items-center gap-0.5 rounded-full bg-indigo-100 px-2 py-0.2 text-[10px] font-bold text-indigo-700 dark:bg-indigo-950/60 dark:text-indigo-300">
                        <Sparkles size={9} aria-hidden="true" />
                        IA
                      </span>
                    ) : null}
                  </div>
                ) : null}

                <div
                  style={{ borderRadius: propio ? '18px 18px 5px 18px' : '18px 18px 18px 5px' }}
                  className={cn(
                    'min-w-0 break-words px-3.5 py-2 shadow-xs',
                    propio
                      ? 'bg-gradient-to-br from-[#1d5ce5] to-[#174bc4] text-white'
                      : 'border border-border/75 bg-surface text-foreground',
                  )}
                >
                  {item.cuerpo ? (
                    <p className="whitespace-pre-line text-[14px] leading-relaxed">{item.cuerpo}</p>
                  ) : null}
                  <AdjuntosMensaje adjuntos={item.adjuntos} propio={propio} />
                  <div
                    className={cn(
                      'mt-1 flex items-center justify-end gap-1 text-[10.5px] leading-none',
                      propio ? 'text-blue-100/90' : 'text-muted-foreground',
                    )}
                  >
                    <span>{horaCorta(item.creado_en)}</span>
                    {propio ? <CheckCheck size={13} className="shrink-0 opacity-90" aria-hidden="true" /> : null}
                  </div>
                </div>
              </div>
            </div>
          </li>
        )
      })}

      {items.length === 0 && !mensajes.isLoading ? (
        <li className="my-auto flex flex-col items-center justify-center py-8 text-center">
          <span className="flex size-12 items-center justify-center rounded-2xl bg-surface text-blue-600 shadow-xs dark:text-blue-400" aria-hidden="true">
            <MessageCircle size={22} />
          </span>
          <p className="mt-3 text-sm font-bold text-foreground">Sin mensajes todavía</p>
          <p className="mt-0.5 max-w-xs text-xs text-muted-foreground">
            Escribe el primer mensaje, adjunta una foto o inserta una respuesta rápida abajo.
          </p>
        </li>
      ) : null}
    </>
  )

  const renderRespuestasRapidas = () =>
    sesion.esTecnico && (plantillas.data?.items.length ?? 0) > 0 ? (
      <div className="flex flex-wrap items-center gap-2">
        <span className="inline-flex items-center gap-1 text-xs font-bold text-primary-strong">
          <Zap size={13} aria-hidden="true" />
          Respuesta rápida:
        </span>
        <select
          aria-label="Insertar respuesta rápida"
          className="min-w-0 flex-1 rounded-xl border border-border bg-surface-2/60 px-3 py-1.5 text-xs font-medium text-foreground focus:border-primary focus:outline-none sm:max-w-xs"
          value=""
          disabled={cargando}
          onChange={(e) => {
            const plantilla = plantillas.data?.items.find((p) => p.id === e.target.value)
            if (plantilla) alCambiar(valor.trim() ? `${valor}\n\n${plantilla.cuerpo}` : plantilla.cuerpo)
          }}
        >
          <option value="">Elegir plantilla para revisar…</option>
          {plantillas.data?.items.map((p) => (
            <option key={p.id} value={p.id}>
              {p.titulo}
            </option>
          ))}
        </select>
      </div>
    ) : null

  return (
    <>
      <section className="overflow-hidden rounded-2xl border border-border/80 bg-surface shadow-xs">
        {/* Cabecera del chat */}
        <header className="flex flex-wrap items-center justify-between gap-2.5 border-b border-border/80 bg-surface px-4 py-3 sm:px-5">
          <div className="flex min-w-0 items-center gap-2.5">
            <span className="flex size-9 shrink-0 items-center justify-center rounded-xl bg-blue-100 text-blue-700 dark:bg-blue-950/60 dark:text-blue-300" aria-hidden="true">
              <MessageCircle size={18} />
            </span>
            <div className="min-w-0">
              <h2 className="truncate text-sm font-extrabold text-foreground">Conversación con el usuario</h2>
              <p className="truncate text-xs text-muted-foreground">
                {usuarioNombre ? `En tiempo real con ${usuarioNombre}` : 'El usuario ve este mismo hilo en tiempo real.'}
              </p>
            </div>
          </div>

          <div className="flex shrink-0 items-center gap-1.5">
            <span className="inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full bg-emerald-50 px-2.5 py-1 text-[11px] font-bold text-emerald-700 dark:bg-emerald-950/50 dark:text-emerald-300">
              <span className="size-1.5 rounded-full bg-emerald-500" aria-hidden="true" />
              {items.length} {items.length === 1 ? 'mensaje' : 'mensajes'}
            </span>
            <button
              type="button"
              onClick={() => setChatAmpliado(true)}
              className="inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full border border-blue-200/90 bg-blue-50 px-2.5 py-1 text-[11px] font-bold text-blue-700 transition-colors hover:bg-blue-100 dark:border-blue-800/70 dark:bg-blue-950/50 dark:text-blue-300 dark:hover:bg-blue-900/50"
              aria-label="Abrir chat ampliado"
            >
              <Maximize2 size={12} aria-hidden="true" />
              <span>Ampliar</span>
            </button>
          </div>
        </header>

        {/* Lienzo de mensajes */}
        <ul
          ref={listaRef}
          className="sin-barra flex max-h-[300px] min-h-44 flex-col gap-1.5 overflow-y-auto bg-[#edf2f8] px-3.5 py-3.5 dark:bg-[#0c1424] sm:max-h-[420px] sm:min-h-52 sm:px-5 sm:py-4"
        >
          {renderMensajes()}
        </ul>

        {/* Pie con respuestas rápidas + compositor moderno */}
        <div className="space-y-2.5 border-t border-border/80 bg-surface p-3 sm:p-4">
          {renderRespuestasRapidas()}
          <CompositorMensaje key={ticketId} valor={valor} alCambiar={alCambiar} cargando={cargando} onEnviar={onEnviar} />
        </div>
      </section>

      {/* Pantalla desplegable estilo WhatsApp (pantalla completa en móvil, centrada en PC) */}
      <Dialog.Root open={chatAmpliado} onOpenChange={setChatAmpliado}>
        <Dialog.Portal>
          <Dialog.Overlay className="fixed inset-0 z-50 bg-slate-950/55 backdrop-blur-xs" />
          <Dialog.Content
            aria-describedby={undefined}
            onOpenAutoFocus={(e) => e.preventDefault()}
            className="fixed inset-0 z-50 flex h-[100dvh] w-full flex-col overflow-hidden bg-surface focus:outline-none sm:inset-auto sm:top-1/2 sm:left-1/2 sm:h-[min(46rem,calc(100dvh-2.5rem))] sm:w-[min(38rem,calc(100vw-2rem))] sm:-translate-x-1/2 sm:-translate-y-1/2 sm:rounded-3xl sm:border sm:border-border sm:shadow-2xl"
          >
            {/* Cabecera institucional estilo mensajería */}
            <header className="flex shrink-0 items-center justify-between gap-3 bg-[#0d2248] px-3.5 py-3 text-white shadow-sm sm:px-5">
              <div className="flex min-w-0 items-center gap-2.5">
                <button
                  type="button"
                  onClick={() => setChatAmpliado(false)}
                  className="flex size-9 shrink-0 items-center justify-center rounded-xl text-white/90 transition-colors hover:bg-white/10 sm:hidden"
                  aria-label="Cerrar chat"
                >
                  <ArrowLeft size={20} />
                </button>
                <span className="flex size-9 shrink-0 items-center justify-center rounded-full bg-white/15 text-cyan-200" aria-hidden="true">
                  <MessageCircle size={18} />
                </span>
                <div className="min-w-0">
                  <Dialog.Title className="truncate text-sm font-bold text-white">
                    {usuarioNombre || 'Conversación con el usuario'}
                  </Dialog.Title>
                  <p className="flex items-center gap-1.5 truncate text-[11px] text-blue-200/90">
                    <span className="size-1.5 shrink-0 rounded-full bg-emerald-400" aria-hidden="true" />
                    <span className="truncate">
                      {codigoTicket ? `${codigoTicket} · En vivo` : 'En vivo'}
                    </span>
                  </p>
                </div>
              </div>

              <Dialog.Close asChild>
                <button
                  type="button"
                  className="hidden size-9 shrink-0 items-center justify-center rounded-xl text-white/85 transition-colors hover:bg-white/15 hover:text-white sm:flex"
                  aria-label="Cerrar ventana de chat"
                >
                  <X size={18} />
                </button>
              </Dialog.Close>
            </header>

            {/* Mensajes a pantalla completa */}
            <ul
              ref={listaModalRef}
              className="sin-barra flex flex-1 flex-col gap-1.5 overflow-y-auto bg-[#edf2f8] px-3.5 py-4 dark:bg-[#0c1424] sm:px-5"
            >
              {renderMensajes()}
            </ul>

            {/* Respuestas rápidas + compositor fijo al pie */}
            <div className="shrink-0 space-y-2 border-t border-border/80 bg-surface px-3 py-2.5 pb-[max(0.65rem,env(safe-area-inset-bottom))] sm:px-4 sm:py-3">
              {renderRespuestasRapidas()}
              <CompositorMensaje
                key={`${ticketId}-modal`}
                valor={valor}
                alCambiar={alCambiar}
                cargando={cargando}
                onEnviar={onEnviar}
              />
            </div>
          </Dialog.Content>
        </Dialog.Portal>
      </Dialog.Root>
    </>
  )
}
