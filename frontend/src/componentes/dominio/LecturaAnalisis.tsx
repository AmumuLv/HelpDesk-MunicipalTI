import { ArrowRight, HelpCircle, Lightbulb } from 'lucide-react'
import { useState, type ReactNode } from 'react'

import { Button } from '../base/Button'
import { PopoverSimple } from '../base/Sobreposiciones'

/**
 * Botón compacto de ayuda contextual (`?`) que abre un popover limpio sin
 * ocupar espacio vertical debajo de cada tarjeta KPI o gráfico.
 */
export function GuiaIndicador({
  titulo = 'Cómo interpretar este dato',
  significado,
  calculo,
  limite,
  pregunta,
  alPreguntar,
  discreto = false,
  enFondoOscuro = false,
}: {
  titulo?: string
  significado: string
  calculo: string
  limite: string
  pregunta?: string
  alPreguntar?: (pregunta: string) => void
  /** En tarjetas KPI, muestra un botón circular compacto en lugar de una barra inferior. */
  discreto?: boolean
  /** Estilo claro sobre cabeceras de color azul institucional. */
  enFondoOscuro?: boolean
}) {
  const [abierto, setAbierto] = useState(false)

  return (
    <PopoverSimple
      abierto={abierto}
      alCambiar={setAbierto}
      ancho="w-80"
      alineado="end"
      disparador={
        <button
          type="button"
          aria-label={titulo}
          title={titulo}
          className={
            discreto
              ? 'inline-flex size-6 items-center justify-center rounded-full border border-border bg-surface text-muted-foreground transition-colors hover:border-primary/50 hover:bg-primary/10 hover:text-primary-strong focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring'
              : enFondoOscuro
                ? 'inline-flex items-center gap-1 rounded-full border border-white/25 bg-white/15 px-2.5 py-1 text-[11px] font-semibold text-white transition-colors hover:bg-white/25 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/60'
                : 'inline-flex items-center gap-1 rounded-full border border-border bg-surface-2/80 px-2 py-1 text-[11px] font-semibold text-muted-foreground transition-colors hover:border-primary/50 hover:bg-primary/10 hover:text-primary-strong focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring'
          }
        >
          <HelpCircle size={13} aria-hidden="true" />
          {!discreto ? <span>Guía</span> : null}
        </button>
      }
      contenido={
        <div className="space-y-2.5 text-xs">
          <div className="flex items-center gap-1.5 border-b border-border pb-2 font-bold text-foreground">
            <Lightbulb size={14} className="shrink-0 text-amber-500" aria-hidden="true" />
            <span>{titulo}</span>
          </div>
          <dl className="space-y-2">
            <div>
              <dt className="font-bold text-foreground">En palabras sencillas</dt>
              <dd className="mt-0.5 leading-relaxed text-muted-foreground">{significado}</dd>
            </div>
            <div>
              <dt className="font-bold text-foreground">Cómo se obtiene</dt>
              <dd className="mt-0.5 leading-relaxed text-muted-foreground">{calculo}</dd>
            </div>
            <div>
              <dt className="font-bold text-foreground">Ten en cuenta</dt>
              <dd className="mt-0.5 leading-relaxed text-muted-foreground">{limite}</dd>
            </div>
          </dl>
          {pregunta && alPreguntar ? (
            <div className="border-t border-border pt-2">
              <Button
                tamano="sm"
                variante="secundario"
                className="w-full justify-center"
                icono={<ArrowRight size={13} />}
                onClick={() => {
                  setAbierto(false)
                  alPreguntar(pregunta)
                }}
              >
                Preguntar por este dato
              </Button>
            </div>
          ) : null}
        </div>
      }
    />
  )
}

export function BloqueLectura({
  children,
}: {
  children: ReactNode
  significado?: string
  calculo?: string
  limite?: string
}) {
  return <div className="analisis-chart-group min-w-0">{children}</div>
}
