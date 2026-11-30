/**
 * Conversación del ticket (vista de técnicos y administradores).
 *
 * Mensajes del usuario y del equipo TI agrupados por remitente y día,
 * con respuestas rápidas integradas y compositor moderno.
 */

import { MessageCircle, Sparkles, Zap } from 'lucide-react'
import { useEffect, useRef } from 'react'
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
}: {
  ticketId: string
  valor: string
  alCambiar: (valor: string) => void
  cargando: boolean
  onEnviar: (adjuntos?: string[]) => Promise<boolean | void>
}) {
  const sesion = useSesion()
  const mensajes = useMensajesTicket(ticketId, true)
  const miId = sesion.usuario?.id
  const listaRef = useRef<HTMLUListElement>(null)
  const items = mensajes.data?.items ?? []
  const plantillas = useQuery({
    queryKey: ['kb', 'respuestas-rapidas'],
    queryFn: () => api.obtener<RespuestasRapidasRespuesta>('/kb/respuestas-rapidas'),
    enabled: sesion.esTecnico,
  })

  useEffect(() => {
    if (listaRef.current) listaRef.current.scrollTop = listaRef.current.scrollHeight
  }, [items.length])

  return (
    <section className="overflow-hidden rounded-2xl border border-border/80 bg-surface shadow-xs">
      {/* Cabecera del chat */}
      <header className="flex items-center justify-between gap-3 border-b border-border/80 bg-surface px-4 py-3.5 sm:px-5">
        <div className="flex items-center gap-2.5">
          <span className="flex size-9 shrink-0 items-center justify-center rounded-xl bg-blue-100 text-blue-700 dark:bg-blue-950/60 dark:text-blue-300" aria-hidden="true">
            <MessageCircle size={18} />
          </span>
          <div>
            <h2 className="text-sm font-extrabold text-foreground">Conversación con el usuario</h2>
            <p className="text-xs text-muted-foreground">El usuario ve este mismo hilo en tiempo real.</p>
          </div>
        </div>
        <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-50 px-2.5 py-1 text-[11px] font-bold text-emerald-700 dark:bg-emerald-950/50 dark:text-emerald-300">
          <span className="size-1.5 rounded-full bg-emerald-500" aria-hidden="true" />
          {items.length} {items.length === 1 ? 'mensaje' : 'mensajes'}
        </span>
      </header>

      {/* Lienzo de mensajes */}
      <ul
        ref={listaRef}
        className="sin-barra flex max-h-[26rem] min-h-52 flex-col gap-1.5 overflow-y-auto bg-slate-50/80 px-4 py-4 dark:bg-slate-950/40 sm:px-5"
      >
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
                  <span className="rounded-full border border-border/70 bg-surface px-3 py-0.5 text-[11px] font-semibold text-muted-foreground shadow-2xs">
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

                <div className={cn('flex max-w-[82%] flex-col', propio ? 'items-end' : 'items-start')}>
                  {!mismoAutor && !propio ? (
                    <div className="mb-1 flex flex-wrap items-center gap-1.5 px-1 text-xs">
                      {sesion.esTecnico && sesion.puede('usuarios.ver') && item.autor_id && !item.es_ia ? (
                        <Link to={`/panel/usuarios/${item.autor_id}`} className="font-bold text-foreground hover:text-primary-strong hover:underline">
                          {item.autor_nombre}
                        </Link>
                      ) : (
                        <span className="font-bold text-foreground">{item.autor_nombre}</span>
                      )}
                      <span className="rounded-full bg-surface-2 px-2 py-0.2 text-[10px] font-semibold text-muted-foreground">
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
                    className={cn(
                      'min-w-0 break-words px-3.5 py-2.5 shadow-2xs',
                      propio
                        ? 'rounded-2xl rounded-br-sm bg-blue-600 text-white'
                        : 'rounded-2xl rounded-bl-sm border border-border/80 bg-surface text-foreground',
                    )}
                  >
                    {item.cuerpo ? (
                      <p className="whitespace-pre-line text-sm leading-relaxed">{item.cuerpo}</p>
                    ) : null}
                    <AdjuntosMensaje adjuntos={item.adjuntos} propio={propio} />
                    <div className={cn('mt-1 flex justify-end text-[10.5px]', propio ? 'text-blue-100/85' : 'text-muted-foreground')}>
                      <span>{horaCorta(item.creado_en)}</span>
                    </div>
                  </div>
                </div>
              </div>
            </li>
          )
        })}

        {items.length === 0 && !mensajes.isLoading ? (
          <li className="my-auto flex flex-col items-center justify-center py-8 text-center">
            <span className="flex size-11 items-center justify-center rounded-2xl bg-surface text-muted-foreground shadow-xs" aria-hidden="true">
              <MessageCircle size={20} />
            </span>
            <p className="mt-2.5 text-sm font-semibold text-foreground">Sin mensajes todavía</p>
            <p className="mt-0.5 text-xs text-muted-foreground">Escribe el primer mensaje o inserta una respuesta rápida abajo.</p>
          </li>
        ) : null}
      </ul>

      {/* Pie con respuestas rápidas + compositor moderno */}
      <div className="space-y-2.5 border-t border-border/80 bg-surface p-3.5 sm:p-4">
        {sesion.esTecnico && (plantillas.data?.items.length ?? 0) > 0 ? (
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
        ) : null}
        <CompositorMensaje key={ticketId} valor={valor} alCambiar={alCambiar} cargando={cargando} onEnviar={onEnviar} />
      </div>
    </section>
  )
}
