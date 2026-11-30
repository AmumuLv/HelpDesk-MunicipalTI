/**
 * Indicadores ejecutivos (estilo Stripe / Linear / Power BI corporativo).
 *
 * Layout compacto: franja superior de acento de 3px por categoría, fila superior
 * con etiqueta + icono funcional o pill de tendencia, cifra principal nítida de
 * 32px en `tabular-nums` y línea inferior de contexto comparativo.
 */

import { ArrowDownRight, ArrowUpRight, Minus } from 'lucide-react'
import type { ReactNode } from 'react'

import { cn } from '../../lib/cn'
import { numero, porcentaje, variacion } from '../../dominio/formato'

type Tono = 'neutro' | 'primario' | 'exito' | 'aviso' | 'peligro' | 'ia'

const BARRA_LATERAL: Record<Tono, string> = {
  neutro: 'before:bg-primary',
  primario: 'before:bg-primary',
  exito: 'before:bg-success',
  aviso: 'before:bg-warning',
  peligro: 'before:bg-destructive',
  ia: 'before:bg-ai',
}

const ICONO_TONO: Record<Tono, string> = {
  neutro: 'bg-primary-soft text-primary-strong',
  primario: 'bg-primary-soft text-primary-strong',
  exito: 'bg-success-soft text-success-strong',
  aviso: 'bg-warning-soft text-warning-strong',
  peligro: 'bg-destructive-soft text-destructive-strong',
  ia: 'bg-ai-soft text-ai-strong',
}

const CIFRA_TONO: Record<Tono, string> = {
  neutro: 'text-foreground',
  primario: 'text-foreground',
  exito: 'text-success-strong',
  aviso: 'text-warning-strong',
  peligro: 'text-destructive-strong',
  ia: 'text-ai-strong',
}

export function KpiCard({
  etiqueta,
  valor,
  detalle,
  periodo,
  variacion: cambio,
  /** `true` si bajar es una buena noticia (por ejemplo, incidencias). */
  menosEsMejor,
  tono = 'neutro',
  icono,
  accion,
  cargando,
  sufijo,
}: {
  etiqueta: string
  valor: number | string | null | undefined
  detalle?: ReactNode
  periodo?: string
  variacion?: number | null
  menosEsMejor?: boolean
  tono?: Tono
  icono?: ReactNode
  accion?: ReactNode
  cargando?: boolean
  /** Por ejemplo "%" o "días". */
  sufijo?: string
}) {
  if (cargando) {
    return (
      <div className="rounded-[var(--radius-panel)] border border-border border-t-[3px] border-t-border bg-surface p-4 shadow-tarjeta">
        <div className="h-3 w-24 animate-pulse rounded bg-muted" />
        <div className="mt-3 h-8 w-20 animate-pulse rounded bg-muted" />
        <div className="mt-2 h-3 w-36 animate-pulse rounded bg-muted" />
      </div>
    )
  }

  const texto = typeof valor === 'number' ? numero(valor) : (valor ?? '—')
  const tieneCambio = cambio !== undefined && cambio !== null

  return (
    <div
      className={cn(
        'group relative flex h-full flex-col justify-between gap-2 overflow-hidden rounded-[var(--radius-panel)] border border-border bg-surface py-3.5 pr-4 pl-4.5 shadow-tarjeta',
        'before:pointer-events-none before:absolute before:inset-y-0 before:left-0 before:w-1 before:rounded-l-[var(--radius-panel)] before:content-[""]',
        'transition-colors duration-[var(--transition-ui)] hover:border-border-fuerte',
        BARRA_LATERAL[tono],
      )}
    >
      {/* Fila superior: etiqueta clara + pill de tendencia o icono funcional */}
      <div className="flex items-center justify-between gap-2">
        <p className="truncate text-xs font-semibold uppercase tracking-wide text-muted-foreground">{etiqueta}</p>
        <div className="flex shrink-0 items-center gap-1.5">
          {tieneCambio ? <Cambio valor={cambio} menosEsMejor={menosEsMejor} /> : null}
          {icono ? (
            <span
              aria-hidden="true"
              className={cn('inline-flex size-7 shrink-0 items-center justify-center rounded-[var(--radius-control)]', ICONO_TONO[tono])}
            >
              {icono}
            </span>
          ) : null}
        </div>
      </div>

      {/* Cifra grande y nítida (32px, bold, tabular-nums) */}
      <div className="flex items-baseline gap-1">
        <p className={cn('cifra text-[2rem] leading-none font-bold tracking-tight', CIFRA_TONO[tono])}>
          {texto}
          {sufijo && texto !== '—' ? <span className="ml-0.5 text-base font-semibold text-muted-foreground">{sufijo}</span> : null}
        </p>
      </div>

      {/* Línea inferior de contexto comparativo */}
      {(detalle || periodo) ? (
        <div className="flex flex-col gap-0.5 border-t border-border/70 pt-2">
          {detalle ? <p className="text-xs leading-snug text-muted-foreground">{detalle}</p> : null}
          {periodo ? <p className="text-[11px] font-medium text-muted-foreground">{periodo}</p> : null}
        </div>
      ) : null}
      {accion ? <div className="pt-0.5">{accion}</div> : null}
    </div>
  )
}

/** Pill de variación con color, icono y texto: nunca solo color. */
export function Cambio({ valor, menosEsMejor }: { valor: number; menosEsMejor?: boolean }) {
  if (valor === 0) {
    return (
      <span className="cifra inline-flex items-center gap-1 rounded-[var(--radius-badge)] border border-border bg-muted px-1.5 py-0.5 text-[11px] font-semibold text-muted-foreground">
        <Minus size={11} aria-hidden="true" />
        0%
      </span>
    )
  }
  const sube = valor > 0
  const bueno = menosEsMejor ? !sube : sube
  const Icono = sube ? ArrowUpRight : ArrowDownRight
  return (
    <span
      className={cn(
        'cifra inline-flex items-center gap-0.5 rounded-[var(--radius-badge)] border px-1.5 py-0.5 text-[11px] font-semibold',
        bueno
          ? 'border-success-borde bg-success-soft text-success-strong'
          : 'border-destructive-borde bg-destructive-soft text-destructive-strong',
      )}
      title={`${sube ? 'Aumentó' : 'Disminuyó'} ${variacion(Math.abs(valor))} respecto al periodo anterior`}
    >
      <Icono size={12} aria-hidden="true" />
      {variacion(Math.abs(valor))}
    </span>
  )
}

/** Tarjeta de porcentaje con barra: para completitud del inventario y SLA. */
export function KpiPorcentaje({
  etiqueta,
  porcentaje: valor,
  detalle,
  tono = 'primario',
  cargando,
}: {
  etiqueta: string
  porcentaje: number | null | undefined
  detalle?: ReactNode
  tono?: Tono
  cargando?: boolean
}) {
  const ancho = Math.max(0, Math.min(100, valor ?? 0))
  const color = {
    neutro: 'bg-chart-real',
    primario: 'bg-chart-real',
    exito: 'bg-chart-ok',
    aviso: 'bg-chart-warn',
    peligro: 'bg-chart-critical',
    ia: 'bg-chart-ai',
  }[tono]

  if (cargando) {
    return (
      <div className="rounded-[var(--radius-panel)] border border-border border-t-[3px] border-t-border bg-surface p-4 shadow-tarjeta">
        <div className="h-3 w-24 animate-pulse rounded bg-muted" />
        <div className="mt-3 h-8 w-20 animate-pulse rounded bg-muted" />
        <div className="mt-2 h-2 w-full animate-pulse rounded bg-muted" />
      </div>
    )
  }

  return (
    <div
      className={cn(
        'group relative flex h-full flex-col justify-between gap-2 overflow-hidden rounded-[var(--radius-panel)] border border-border bg-surface py-3.5 pr-4 pl-4.5 shadow-tarjeta',
        'before:pointer-events-none before:absolute before:inset-y-0 before:left-0 before:w-1 before:rounded-l-[var(--radius-panel)] before:content-[""]',
        'transition-colors duration-[var(--transition-ui)] hover:border-border-fuerte',
        BARRA_LATERAL[tono],
      )}
    >
      <div className="flex items-center justify-between gap-2">
        <p className="truncate text-xs font-semibold uppercase tracking-wide text-muted-foreground">{etiqueta}</p>
        <span
          className={cn(
            'cifra inline-flex items-center rounded-[var(--radius-badge)] border px-1.5 py-0.5 text-[11px] font-semibold',
            tono === 'exito'
              ? 'border-success-borde bg-success-soft text-success-strong'
              : tono === 'ia'
                ? 'border-ai-borde bg-ai-soft text-ai-strong'
                : tono === 'aviso'
                  ? 'border-warning-borde bg-warning-soft text-warning-strong'
                  : tono === 'peligro'
                    ? 'border-destructive-borde bg-destructive-soft text-destructive-strong'
                    : 'border-primary-borde bg-primary-soft text-primary-strong',
          )}
        >
          {porcentaje(valor, 0)}
        </span>
      </div>

      <p className={cn('cifra text-[2rem] leading-none font-bold tracking-tight', CIFRA_TONO[tono])}>
        {porcentaje(valor, 0)}
      </p>

      <div className="space-y-1.5">
        <div
          role="meter"
          aria-valuenow={Math.round(ancho)}
          aria-valuemin={0}
          aria-valuemax={100}
          aria-label={etiqueta}
          className="h-2 w-full overflow-hidden rounded-[var(--radius-badge)] bg-muted"
        >
          <div className={cn('h-full rounded-[var(--radius-badge)] transition-all duration-300', color)} style={{ width: `${ancho}%` }} />
        </div>
        {detalle ? <p className="text-xs leading-snug text-muted-foreground">{detalle}</p> : null}
      </div>
    </div>
  )
}
