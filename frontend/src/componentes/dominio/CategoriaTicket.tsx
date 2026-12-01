import { Check, Info, Sparkles, X } from 'lucide-react'
import { useEffect, useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { api } from '../../api/cliente'
import { useSesion } from '../../estado/useSesion'
import { usePreferenciaIa } from '../../api/hooks'
import { Button } from '../base/Button'
import { Select } from '../base/Campo'
import { PopoverSimple } from '../base/Sobreposiciones'

export type DecisionCategoriaIA = { categoria: string; version?: string; decision: 'aceptada' | 'descartada' | 'ignorada' }

export function CategoriaTicket({ categorias, valor, alCambiar, asunto, descripcion, activo = true, edicion = false, alEvaluar }: {
  categorias: string[]
  valor: string
  alCambiar: (valor: string) => void
  asunto: string
  descripcion: string
  activo?: boolean
  edicion?: boolean
  alEvaluar?: (decision: DecisionCategoriaIA | null) => void
}) {
  const preferencia = usePreferenciaIa()
  const { usuario } = useSesion()
  const [detalle, setDetalle] = useState(false)
  const [consultado, setConsultado] = useState(false)
  const [tratadas, setTratadas] = useState<Set<string>>(() => new Set())
  const [estable, setEstable] = useState({ asunto: '', descripcion: '' })
  const titulo = asunto.trim()
  const texto = descripcion.trim()
  const coincide = estable.asunto === titulo && estable.descripcion === texto
  const habilitado = activo && preferencia.data?.recomendaciones_visibles === true
  useEffect(() => {
    const espera = window.setTimeout(() => setEstable({ asunto: titulo, descripcion: texto }), 650)
    return () => window.clearTimeout(espera)
  }, [titulo, texto])
  useEffect(() => { setConsultado(false) }, [titulo, texto])
  const identidad = JSON.stringify([titulo, texto])
  const relevante = titulo.length >= 4 && titulo.length + texto.length >= 12
  const consulta = useQuery({
    queryKey: ['ia-categoria-borrador', usuario?.id, estable],
    queryFn: ({ signal }) => api.crear<{ categoria?: string; version?: string; explicacion?: string }>('/ia/categoria-ticket', estable, { signal }),
    enabled: habilitado && relevante && coincide && (!edicion || consultado) && !tratadas.has(identidad),
    retry: false,
    staleTime: 300_000,
    gcTime: 60_000,
    refetchOnWindowFocus: false,
  })
  const propuesta = habilitado && coincide && !tratadas.has(identidad) && (!edicion || consultado) ? consulta.data : undefined
  const categoria = propuesta?.categoria
  useEffect(() => {
    if (!tratadas.has(identidad) && consulta.data?.categoria && coincide && consulta.data.categoria !== valor) {
      alEvaluar?.({ categoria: consulta.data.categoria, version: consulta.data.version, decision: 'ignorada' })
    }
    // La propuesta se asocia al texto que la produjo. Las decisiones explícitas se conservan en el formulario.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [identidad, consulta.data])
  function decidir(nueva: string, decision: 'aceptada' | 'descartada') {
    setTratadas(anteriores => new Set(anteriores).add(identidad))
    if (decision === 'aceptada') alCambiar(nueva)
    alEvaluar?.({ categoria: nueva, version: propuesta?.version, decision })
    setDetalle(false)
  }
  const opciones = [...new Set([...categorias, ...(valor ? [valor] : [])])]
    .map(item => ({ valor: item, etiqueta: item }))
  const familias = [
    { etiqueta: 'Equipos y mantenimiento', categorias: ['Equipo lento', 'Formateo', 'Hardware', 'Impresora', 'No enciende'] },
    { etiqueta: 'Red y acceso', categorias: ['Accesos y permisos', 'Correo / Cuenta', 'Internet / Red', 'Red / Conectividad'] },
    { etiqueta: 'Programas', categorias: ['Sistema / Programa', 'Software instalado'] },
  ]
  const grupos = [
    ...familias.map(grupo => ({ etiqueta: grupo.etiqueta, opciones: opciones.filter(item => grupo.categorias.includes(item.valor)) })),
    { etiqueta: 'Otras categorías', opciones: opciones.filter(item => !familias.some(grupo => grupo.categorias.includes(item.valor))) },
  ].filter(grupo => grupo.opciones.length)
  const mostrarSugerencia = Boolean(habilitado && categoria && categoria !== valor && categorias.includes(categoria))

  return <div className="space-y-2.5">
    <div className="grid items-end gap-2 sm:grid-cols-[minmax(0,1fr)_auto]">
      <Select etiqueta="Categoría" value={valor} grupos={grupos} placeholder="Sin clasificar" onChange={e => alCambiar(e.target.value)} />
      {habilitado && !mostrarSugerencia ? (
        <PopoverSimple
          abierto={detalle}
          alCambiar={abierto => { setDetalle(abierto); if (abierto) setConsultado(true) }}
          disparador={
            <button
              type="button"
              className="inline-flex h-9 w-full items-center justify-center gap-1.5 rounded-[var(--radius-control)] border border-ai-borde bg-ai-soft px-3.5 text-xs font-bold text-ai-strong transition-colors hover:bg-ai/15 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accion sm:h-[var(--spacing-control)] sm:w-auto"
            >
              <Sparkles size={14} aria-hidden />
              <span>{consulta.isFetching ? 'Analizando…' : 'Sugerencia IA'}</span>
            </button>
          }
          contenido={<p role="status" className="text-sm">{!relevante ? 'Añade detalles del problema para consultar.' : consulta.isFetching ? 'Buscando una categoría…' : propuesta?.explicacion || 'Por ahora puedes elegir la categoría manualmente.'}</p>}
        />
      ) : null}
    </div>

    {mostrarSugerencia && categoria ? (
      <div
        aria-live="polite"
        className="flex flex-col gap-2.5 rounded-xl border border-ai-borde bg-ai-soft/90 p-3 shadow-2xs sm:flex-row sm:items-center sm:justify-between sm:gap-3 sm:px-3.5 sm:py-2.5"
      >
        <div className="flex min-w-0 items-center gap-2.5">
          <span className="flex size-8 shrink-0 items-center justify-center rounded-lg bg-ai/15 text-ai-strong" aria-hidden>
            <Sparkles size={15} />
          </span>
          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-1.5">
              <span className="text-[11px] font-bold uppercase tracking-wide text-ai-strong">Sugerencia IA</span>
              {propuesta?.explicacion ? (
                <PopoverSimple
                  abierto={detalle}
                  alCambiar={setDetalle}
                  disparador={
                    <button
                      type="button"
                      aria-label="Ver motivo de la sugerencia IA"
                      className="inline-flex size-5 items-center justify-center rounded-full text-ai-strong/80 transition-colors hover:bg-ai/15 hover:text-ai-strong"
                    >
                      <Info size={13} aria-hidden />
                    </button>
                  }
                  contenido={<p role="status" className="text-sm">{propuesta.explicacion}</p>}
                />
              ) : null}
            </div>
            <p className="truncate text-sm font-bold text-foreground">
              {edicion && valor ? <span className="font-medium text-muted-foreground">{valor} → </span> : null}
              {categoria}
            </p>
          </div>
        </div>

        <div className="grid grid-cols-2 gap-2 sm:flex sm:shrink-0 sm:items-center sm:gap-1.5">
          <Button
            tamano="sm"
            variante="primario"
            className="w-full sm:w-auto"
            icono={<Check size={14} aria-hidden />}
            onClick={() => decidir(categoria, 'aceptada')}
          >
            {edicion ? 'Aceptar' : 'Usar'}
          </Button>
          <Button
            tamano="sm"
            variante="secundario"
            className="w-full sm:w-auto"
            icono={<X size={14} aria-hidden />}
            onClick={() => decidir(categoria, 'descartada')}
          >
            Descartar
          </Button>
        </div>
      </div>
    ) : null}
  </div>
}