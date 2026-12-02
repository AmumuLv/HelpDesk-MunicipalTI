import { Check, ChevronDown, ImagePlus, Mic, Paperclip, Send, SlidersHorizontal, Square, X } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { api } from '../../api/cliente'
import { claveSolicitud } from '../../api/solicitudes'
import { useAvisos } from '../../estado/useAvisos'
import { cn } from '../../lib/cn'
import { PopoverSimple } from '../base/Sobreposiciones'
import { useGrabacionVoz } from './useGrabacionVoz'

type Adjunto = { id: string; nombre: string; mime: string; url: string }

export function AdjuntosMensaje({ adjuntos, propio = false }: { adjuntos?: unknown[]; propio?: boolean }) {
  const lista = adjuntos?.filter((id): id is string => typeof id === 'string') ?? []
  if (!lista.length) return null
  return (
    <div className="mt-2 flex flex-col gap-2">
      {lista.map((id) => (
        <ArchivoMensaje key={id} id={id} propio={propio} />
      ))}
    </div>
  )
}

function ArchivoMensaje({ id, propio }: { id: string; propio: boolean }) {
  const archivo = useQuery({
    queryKey: ['adjunto-chat', id],
    queryFn: () => api.archivo(`/adjuntos/${id}`),
    staleTime: Infinity,
    retry: false,
  })
  const [url, setUrl] = useState('')

  useEffect(() => {
    if (!archivo.data) return
    const direccion = URL.createObjectURL(archivo.data)
    setUrl(direccion)
    return () => URL.revokeObjectURL(direccion)
  }, [archivo.data])

  if (archivo.isError) {
    return (
      <button
        type="button"
        className={cn('text-left text-xs font-semibold underline', propio ? 'text-blue-100' : 'text-primary-strong')}
        onClick={() => void archivo.refetch()}
      >
        Reintentar cargar adjunto
      </button>
    )
  }

  if (!url || !archivo.data) {
    return <p className={cn('text-xs', propio ? 'text-blue-100/80' : 'text-muted-foreground')}>Cargando adjunto…</p>
  }

  return (
    <div className="min-w-0">
      {archivo.data.type.startsWith('image/') ? (
        <a
          href={url}
          target="_blank"
          rel="noreferrer"
          aria-label="Abrir foto adjunta"
          className="group relative block overflow-hidden rounded-xl border border-black/10 bg-black/5 dark:border-white/10"
        >
          <img
            src={url}
            alt="Foto adjunta al mensaje"
            className="max-h-64 w-full max-w-full object-cover transition-transform duration-200 group-hover:scale-[1.01]"
          />
        </a>
      ) : archivo.data.type.startsWith('audio/') ? (
        <audio
          controls
          preload="metadata"
          src={url}
          aria-label="Audio adjunto"
          className="h-9 w-64 max-w-full rounded-lg"
        />
      ) : (
        <a
          href={url}
          download="adjunto"
          className={cn(
            'inline-flex items-center gap-2 rounded-xl border px-3 py-2 text-xs font-semibold transition-colors',
            propio
              ? 'border-white/25 bg-white/15 text-white hover:bg-white/25'
              : 'border-border bg-surface-2 text-foreground hover:border-primary/40',
          )}
        >
          <Paperclip size={14} aria-hidden="true" />
          <span>Descargar adjunto</span>
        </a>
      )}
    </div>
  )
}

export function CompositorMensaje({
  valor,
  alCambiar,
  cargando,
  onEnviar,
  textoEnviar = 'Enviar',
}: {
  valor: string
  alCambiar: (valor: string) => void
  cargando: boolean
  onEnviar: (adjuntos?: string[]) => Promise<boolean | void>
  textoEnviar?: string
}) {
  const avisos = useAvisos()
  const [adjuntos, setAdjuntos] = useState<Adjunto[]>([])
  const [subiendo, setSubiendo] = useState(false)
  const entrada = useRef<HTMLInputElement>(null)
  const vivo = useRef(true)
  const urls = useRef(new Set<string>())
  const ocupado = useRef(false)
  const enviando = useRef(false)
  const bloqueado = cargando || subiendo

  useEffect(() => {
    vivo.current = true
    const direcciones = urls.current
    return () => {
      vivo.current = false
      direcciones.forEach((url) => URL.revokeObjectURL(url))
    }
  }, [])

  const agregar = async (archivos: File[]) => {
    if (ocupado.current || !archivos.length) return
    if (adjuntos.length + archivos.length > 5) {
      avisos.error('Máximo 5 adjuntos por mensaje')
      return
    }
    if (archivos.some((archivo) => (archivo.type.startsWith('audio/') || /\.(webm|ogg|oga|wav|mp3|m4a)$/i.test(archivo.name)) && archivo.size > 5 * 1024 * 1024)) {
      avisos.error('Cada audio admite hasta 2 minutos y 5 MB')
      return
    }
    if (archivos.some((archivo) => archivo.size > 15 * 1024 * 1024 || !/\.(png|jpe?g|gif|webp|bmp|webm|ogg|oga|wav|mp3|m4a)$/i.test(archivo.name))) {
      avisos.error('Usa fotos o audios de hasta 15 MB por archivo')
      return
    }
    ocupado.current = true
    setSubiendo(true)
    try {
      for (const archivo of archivos) {
        const cuerpo = new FormData()
        cuerpo.append('archivo', archivo)
        const clave = claveSolicitud({ firma: '', clave: '' }, archivo.name)
        const resultado = await api.subir<Omit<Adjunto, 'url'>>('/adjuntos', cuerpo, { headers: { 'Idempotency-Key': clave } })
        if (!vivo.current) break
        const url = URL.createObjectURL(archivo)
        urls.current.add(url)
        setAdjuntos((anteriores) => [...anteriores, { ...resultado, url }])
      }
    } catch (fallo) {
      if (vivo.current) avisos.desdeError(fallo)
    } finally {
      ocupado.current = false
      if (vivo.current) setSubiendo(false)
    }
  }

  const voz = useGrabacionVoz((archivo) => agregar([archivo]))
  const { grabando, segundos } = voz
  const grabar = () => {
    if (bloqueado || adjuntos.length >= 5) return
    void voz.iniciar()
  }

  const puedeEnviar = !subiendo && !grabando && !voz.preparando && Boolean(valor.trim() || adjuntos.length)

  const enviar = async () => {
    if (bloqueado || grabando || voz.preparando || enviando.current || (!valor.trim() && !adjuntos.length)) return
    enviando.current = true
    try {
      const exito = await onEnviar(adjuntos.map((adjunto) => adjunto.id))
      if (exito === true) {
        adjuntos.forEach((adjunto) => {
          URL.revokeObjectURL(adjunto.url)
          urls.current.delete(adjunto.url)
        })
        setAdjuntos([])
      }
    } finally {
      enviando.current = false
    }
  }

  return (
    <div className="min-w-0 space-y-2">
      {/* Adjuntos preparados antes de enviar */}
      {adjuntos.length ? (
        <ul aria-label="Adjuntos preparados" className="flex flex-wrap gap-2">
          {adjuntos.map((adjunto) => (
            <li
              key={adjunto.id}
              className="flex max-w-full min-w-0 items-center gap-2 rounded-xl border border-border bg-surface-2/80 py-1.5 pr-2 pl-1.5"
            >
              {adjunto.mime.startsWith('image/') ? (
                <img src={adjunto.url} alt="Vista previa" className="size-9 rounded-lg object-cover" />
              ) : (
                <audio controls src={adjunto.url} aria-label="Vista previa del audio" className="h-8 w-40 max-w-full" />
              )}
              <span className="max-w-28 truncate text-xs font-medium text-foreground" title={adjunto.nombre}>
                {adjunto.nombre}
              </span>
              <button
                type="button"
                aria-label={`Quitar ${adjunto.nombre}`}
                disabled={bloqueado}
                onClick={() => {
                  URL.revokeObjectURL(adjunto.url)
                  urls.current.delete(adjunto.url)
                  setAdjuntos((anteriores) => anteriores.filter((a) => a.id !== adjunto.id))
                }}
                className="flex size-6 items-center justify-center rounded-full text-muted-foreground hover:bg-surface hover:text-destructive-strong"
              >
                <X size={13} />
              </button>
            </li>
          ))}
        </ul>
      ) : null}

      {/* Barra moderna unificada de mensaje */}
      <div className="rounded-2xl border border-border/90 bg-surface shadow-xs transition-all focus-within:border-primary focus-within:ring-3 focus-within:ring-primary/15">
        <label className="sr-only" htmlFor="compositor-mensaje-chat">Escribe un mensaje</label>
        <textarea
          id="compositor-mensaje-chat"
          value={valor}
          onChange={(e) => alCambiar(e.target.value)}
          rows={2}
          maxLength={8000}
          disabled={cargando}
          placeholder="Escribe un mensaje, adjunta una foto o graba un audio…"
          onKeyDown={(evento) => {
            if (evento.key === 'Enter' && !evento.shiftKey && !evento.nativeEvent.isComposing) {
              evento.preventDefault()
              void enviar()
            }
          }}
          className="block max-h-36 w-full resize-none bg-transparent px-4 pt-3 pb-1 text-sm leading-relaxed text-foreground placeholder:text-muted-foreground focus:outline-none disabled:opacity-60"
        />

        <div className="flex flex-wrap items-center justify-between gap-2 px-2.5 pt-1 pb-2">
          <div className="flex flex-wrap items-center gap-1">
            <input
              ref={entrada}
              type="file"
              multiple
              accept="image/png,image/jpeg,image/gif,image/webp,image/bmp,audio/webm,audio/ogg,audio/wav,audio/mpeg,audio/mp4,.m4a,.oga"
              aria-label="Adjuntar fotos o audios"
              className="sr-only"
              onChange={(e) => {
                const archivos = [...(e.target.files ?? [])]
                e.target.value = ''
                void agregar(archivos)
              }}
            />
            <button
              type="button"
              aria-label="Adjuntar fotos o audios"
              title="Adjuntar foto o audio"
              disabled={bloqueado || grabando || adjuntos.length >= 5}
              onClick={() => entrada.current?.click()}
              className="flex size-9 items-center justify-center rounded-xl text-muted-foreground transition-colors hover:bg-surface-2 hover:text-primary-strong disabled:opacity-40"
            >
              <ImagePlus size={18} />
            </button>
            <button
              type="button"
              aria-label={grabando ? 'Detener grabación' : 'Grabar audio'}
              title={grabando ? 'Detener grabación' : 'Grabar audio (máx. 2 min)'}
              disabled={bloqueado || voz.preparando}
              onClick={() => (grabando ? voz.detener() : grabar())}
              className={cn(
                'flex size-9 items-center justify-center rounded-xl transition-colors disabled:opacity-40',
                grabando
                  ? 'bg-rose-100 text-rose-600 dark:bg-rose-950/60 dark:text-rose-300'
                  : 'text-muted-foreground hover:bg-surface-2 hover:text-primary-strong',
              )}
            >
              {grabando ? <Square size={15} className="fill-current" /> : <Mic size={18} />}
            </button>
            <button
              type="button"
              aria-label="Elegir micrófono"
              title="Elegir micrófono"
              disabled={bloqueado || grabando || voz.preparando}
              onClick={() => void voz.elegirMicrofono()}
              className="flex size-9 items-center justify-center rounded-xl text-muted-foreground transition-colors hover:bg-surface-2 hover:text-primary-strong disabled:opacity-40"
            >
              <SlidersHorizontal size={16} />
            </button>

            {voz.dispositivos.length ? (
              <SelectorMicrofono
                valor={voz.dispositivo}
                dispositivos={voz.dispositivos}
                deshabilitado={grabando || voz.preparando}
                alCambiar={voz.setDispositivo}
              />
            ) : null}

            {grabando ? (
              <div className="ml-1 flex min-w-0 items-center gap-2 rounded-full bg-rose-50 px-2.5 py-1 dark:bg-rose-950/40">
                <span className="size-2 animate-pulse rounded-full bg-rose-600" aria-hidden="true" />
                <span role="status" className="text-xs font-bold text-rose-700 dark:text-rose-300">
                  {Math.floor(segundos / 60)}:{String(segundos % 60).padStart(2, '0')}
                </span>
                <meter aria-label="Nivel del micrófono" min={0} max={100} value={voz.nivel} className="h-2.5 w-16" />
                {segundos >= 3 && !voz.detectado ? (
                  <span className="text-[11px] font-medium text-amber-700 dark:text-amber-300">Sin señal</span>
                ) : null}
              </div>
            ) : subiendo ? (
              <span role="status" className="ml-1 text-xs font-medium text-muted-foreground">Subiendo adjunto…</span>
            ) : voz.preparando ? (
              <span role="status" className="ml-1 text-xs font-medium text-muted-foreground">Preparando micrófono…</span>
            ) : null}
          </div>

          <button
            type="button"
            onClick={() => void enviar()}
            disabled={!puedeEnviar || cargando}
            aria-label={textoEnviar}
            className="inline-flex h-9 items-center gap-1.5 rounded-xl bg-primary px-3.5 text-xs font-bold text-white shadow-xs transition-all hover:bg-primary-strong active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-40"
          >
            <Send size={14} aria-hidden="true" />
            <span>{cargando ? 'Enviando…' : textoEnviar}</span>
          </button>
        </div>
      </div>
    </div>
  )
}

function SelectorMicrofono({
  valor,
  dispositivos,
  deshabilitado,
  alCambiar,
}: {
  valor: string
  dispositivos: MediaDeviceInfo[]
  deshabilitado: boolean
  alCambiar: (deviceId: string) => void
}) {
  const [abierto, setAbierto] = useState(false)
  const opciones = [
    { id: '', etiqueta: 'Predeterminado' },
    ...dispositivos.map((d, i) => ({
      id: d.deviceId,
      etiqueta: d.label || `Micrófono ${i + 1}`,
    })),
  ]
  const actual = opciones.find((o) => o.id === valor) ?? opciones[0]

  return (
    <PopoverSimple
      abierto={abierto}
      alCambiar={setAbierto}
      alineado="start"
      ancho="w-64"
      disparador={
        <button
          type="button"
          aria-label="Micrófono"
          disabled={deshabilitado}
          className={cn(
            'inline-flex h-8 max-w-44 items-center gap-1.5 rounded-full border px-2.5 text-xs font-semibold shadow-2xs transition-all disabled:cursor-not-allowed disabled:opacity-45',
            abierto
              ? 'border-primary bg-primary-soft text-primary-strong ring-2 ring-primary/20'
              : 'border-border/90 bg-surface-2/80 text-foreground hover:border-primary/45 hover:bg-primary-soft/45',
          )}
        >
          <span className="flex size-4 shrink-0 items-center justify-center rounded-full bg-blue-100 text-blue-700 dark:bg-blue-950/70 dark:text-blue-300" aria-hidden="true">
            <Mic size={10} />
          </span>
          <span className="min-w-0 flex-1 truncate text-left">{actual.etiqueta}</span>
          <ChevronDown
            size={13}
            aria-hidden="true"
            className={cn('shrink-0 text-muted-foreground transition-transform duration-150', abierto && 'rotate-180 text-primary-strong')}
          />
        </button>
      }
      contenido={
        <div className="space-y-1.5">
          <p className="px-2 pt-0.5 text-[10.5px] font-bold uppercase tracking-wider text-muted-foreground">
            Micrófono activo
          </p>
          <ul className="sin-barra max-h-48 space-y-0.5 overflow-y-auto" role="listbox" aria-label="Lista de micrófonos">
            {opciones.map((op) => {
              const elegido = op.id === valor
              return (
                <li key={op.id || 'default'}>
                  <button
                    type="button"
                    role="option"
                    aria-selected={elegido}
                    onClick={() => {
                      alCambiar(op.id)
                      setAbierto(false)
                    }}
                    className={cn(
                      'flex w-full items-center gap-2 rounded-xl px-2.5 py-2 text-left text-xs transition-colors',
                      elegido
                        ? 'bg-primary-soft font-bold text-primary-strong'
                        : 'text-foreground hover:bg-surface-2',
                    )}
                  >
                    <span
                      className={cn(
                        'flex size-6 shrink-0 items-center justify-center rounded-lg',
                        elegido
                          ? 'bg-primary text-white shadow-2xs'
                          : 'bg-surface-2 text-muted-foreground',
                      )}
                      aria-hidden="true"
                    >
                      <Mic size={12} />
                    </span>
                    <span className="min-w-0 flex-1 truncate" title={op.etiqueta}>{op.etiqueta}</span>
                    {elegido ? <Check size={14} className="shrink-0 text-primary-strong" aria-hidden="true" /> : null}
                  </button>
                </li>
              )
            })}
          </ul>
        </div>
      }
    />
  )
}
