import * as Dialog from '@radix-ui/react-dialog'
import { ImagePlus, Loader2, Trash2, X, ZoomIn } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { useQuery } from '@tanstack/react-query'

import { api } from '../../api/cliente'
import { useAvisos } from '../../estado/useAvisos'

function useUrlAdjunto(id: string) {
  const consulta = useQuery({
    queryKey: ['adjunto-kb', id],
    queryFn: () => api.archivo(`/adjuntos/${id}`),
    staleTime: Infinity,
    retry: false,
  })
  const [url, setUrl] = useState<string | null>(null)

  useEffect(() => {
    if (!consulta.data) return
    const objetoUrl = URL.createObjectURL(consulta.data)
    setUrl(objetoUrl)
    return () => {
      URL.revokeObjectURL(objetoUrl)
    }
  }, [consulta.data])

  return { url, cargando: consulta.isLoading, error: consulta.isError }
}

function MiniaturaImagenKb({
  id,
  onAmpliar,
  onQuitar,
  deshabilitado,
}: {
  id: string
  onAmpliar: (url: string) => void
  onQuitar?: () => void
  deshabilitado?: boolean
}) {
  const { url, cargando, error } = useUrlAdjunto(id)

  return (
    <div className="group relative overflow-hidden rounded-xl border border-border bg-surface-2/60">
      {cargando ? (
        <div className="flex h-36 w-full items-center justify-center text-muted-foreground">
          <Loader2 size={18} className="animate-spin" aria-hidden="true" />
        </div>
      ) : error || !url ? (
        <div className="flex h-36 w-full items-center justify-center px-3 text-center text-xs text-muted-foreground">
          No se pudo cargar la imagen.
        </div>
      ) : (
        <button
          type="button"
          onClick={() => onAmpliar(url)}
          className="relative block h-40 w-full overflow-hidden text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          title="Ampliar imagen"
        >
          <img
            src={url}
            alt="Imagen del artículo"
            className="h-full w-full object-cover transition-transform duration-200 group-hover:scale-[1.02]"
          />
          <span className="pointer-events-none absolute right-2 bottom-2 flex size-7 items-center justify-center rounded-full bg-slate-950/65 text-white opacity-0 transition-opacity group-hover:opacity-100">
            <ZoomIn size={14} aria-hidden="true" />
          </span>
        </button>
      )}
      {onQuitar ? (
        <button
          type="button"
          disabled={deshabilitado}
          onClick={onQuitar}
          aria-label="Quitar imagen"
          className="absolute top-2 right-2 flex size-7 items-center justify-center rounded-full bg-slate-950/75 text-white shadow-sm transition-colors hover:bg-destructive disabled:opacity-50"
        >
          <Trash2 size={13} aria-hidden="true" />
        </button>
      ) : null}
    </div>
  )
}

export function GaleriaImagenesKb({
  imagenes,
  editable = false,
  deshabilitado = false,
  maximo = 5,
  alCambiar,
}: {
  imagenes?: readonly unknown[] | null
  editable?: boolean
  deshabilitado?: boolean
  maximo?: number
  alCambiar?: (nuevas: string[]) => void
}) {
  const avisos = useAvisos()
  const inputRef = useRef<HTMLInputElement | null>(null)
  const [subiendo, setSubiendo] = useState(false)
  const [ampliada, setAmpliada] = useState<string | null>(null)
  const lista = (imagenes ?? []).filter((item): item is string => typeof item === 'string' && item.length > 0)

  if (!editable && lista.length === 0) return null

  const manejarArchivos = async (archivos: FileList | null) => {
    if (!archivos || archivos.length === 0 || !alCambiar) return
    const disponibles = maximo - lista.length
    if (disponibles <= 0) {
      avisos.error('Límite alcanzado', `Puedes adjuntar hasta ${maximo} fotos por artículo.`)
      return
    }
    const elegidos = Array.from(archivos).slice(0, disponibles)
    setSubiendo(true)
    const agregadas: string[] = []
    try {
      for (const archivo of elegidos) {
        if (!archivo.type.startsWith('image/')) {
          avisos.error('Archivo no válido', `${archivo.name} no es una imagen.`)
          continue
        }
        const form = new FormData()
        form.append('archivo', archivo)
        const resp = await api.subir<{ id: string }>('/adjuntos?ambito=kb', form)
        if (resp?.id) agregadas.push(resp.id)
      }
      if (agregadas.length > 0) {
        alCambiar([...lista, ...agregadas])
      }
    } catch (fallo) {
      avisos.desdeError(fallo)
    } finally {
      setSubiendo(false)
      if (inputRef.current) inputRef.current.value = ''
    }
  }

  const quitar = (id: string) => {
    if (!alCambiar) return
    alCambiar(lista.filter((item) => item !== id))
  }

  return (
    <div className="space-y-2.5">
      {editable ? (
        <div className="rounded-lg border border-border p-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <p className="flex items-center gap-1.5 text-xs font-semibold text-foreground">
                <ImagePlus size={15} className="text-primary-strong" aria-hidden="true" />
                <span>Fotos del artículo (opcional)</span>
              </p>
              <p className="text-[11px] text-muted-foreground">
                Agrega capturas de pantalla o fotos paso a paso (JPG, PNG o WebP · máx. {maximo}).
              </p>
            </div>
            <button
              type="button"
              disabled={deshabilitado || subiendo || lista.length >= maximo}
              onClick={() => inputRef.current?.click()}
              className="inline-flex h-8 items-center gap-1.5 rounded-[var(--radius-control)] border border-primary/30 bg-primary-soft px-3 text-xs font-semibold text-primary-strong transition-colors hover:bg-primary hover:text-primary-foreground disabled:pointer-events-none disabled:opacity-50"
            >
              {subiendo ? <Loader2 size={13} className="animate-spin" aria-hidden="true" /> : <ImagePlus size={13} aria-hidden="true" />}
              <span>{subiendo ? 'Subiendo…' : lista.length > 0 ? 'Agregar otra foto' : 'Subir foto'}</span>
            </button>
            <input
              ref={inputRef}
              type="file"
              accept="image/jpeg,image/png,image/webp"
              multiple
              className="hidden"
              onChange={(e) => void manejarArchivos(e.target.files)}
            />
          </div>

          {lista.length > 0 ? (
            <div className="mt-3 grid grid-cols-2 gap-2.5 sm:grid-cols-3">
              {lista.map((id) => (
                <MiniaturaImagenKb
                  key={id}
                  id={id}
                  onAmpliar={setAmpliada}
                  onQuitar={() => quitar(id)}
                  deshabilitado={deshabilitado || subiendo}
                />
              ))}
            </div>
          ) : null}
        </div>
      ) : (
        <div className={lista.length === 1 ? 'grid grid-cols-1' : 'grid grid-cols-1 gap-3 sm:grid-cols-2'}>
          {lista.map((id) => (
            <MiniaturaImagenKb key={id} id={id} onAmpliar={setAmpliada} />
          ))}
        </div>
      )}

      <Dialog.Root open={Boolean(ampliada)} onOpenChange={(abierto) => { if (!abierto) setAmpliada(null) }}>
        <Dialog.Portal>
          <Dialog.Overlay className="fixed inset-0 z-50 bg-slate-950/80 backdrop-blur-xs" />
          <Dialog.Content
            aria-describedby={undefined}
            className="fixed top-1/2 left-1/2 z-50 flex max-h-[90vh] max-w-[92vw] -translate-x-1/2 -translate-y-1/2 flex-col items-center justify-center focus:outline-none"
          >
            <Dialog.Title className="sr-only">Vista ampliada de imagen</Dialog.Title>
            <Dialog.Close asChild>
              <button
                type="button"
                aria-label="Cerrar imagen"
                className="mb-2 self-end rounded-full bg-slate-900/80 p-2 text-white transition-colors hover:bg-slate-800"
              >
                <X size={18} />
              </button>
            </Dialog.Close>
            {ampliada ? (
              <img
                src={ampliada}
                alt="Vista ampliada"
                className="max-h-[82vh] max-w-[90vw] rounded-2xl border border-white/15 object-contain shadow-2xl"
              />
            ) : null}
          </Dialog.Content>
        </Dialog.Portal>
      </Dialog.Root>
    </div>
  )
}
