import { ArrowUpRight, type LucideIcon } from 'lucide-react'
import { Link } from 'react-router-dom'
import { numero } from '../../dominio/formato'
import { cn } from '../../lib/cn'

const acento = {
  principal: 'border-primary/45 bg-primary-soft text-primary-strong',
  neutro: 'border-border bg-surface-2 text-foreground',
  exito: 'border-success/30 bg-success-soft text-success-strong',
  aviso: 'border-warning/35 bg-warning-soft text-warning-strong',
  peligro: 'border-destructive/35 bg-destructive-soft text-destructive-strong',
}

export function IndicadorResumen({ etiqueta, valor, icono: Icono, to, detalle, tono = 'neutro', compacto = false, etiquetaAccesible }: {
  etiqueta: string
  valor: number | string | null | undefined
  icono: LucideIcon
  to?: string
  detalle?: string
  tono?: keyof typeof acento
  compacto?: boolean
  etiquetaAccesible?: string
}) {
  const clase = cn('group flex min-w-0 flex-col rounded-xl border px-3 py-3 sm:px-4', acento[tono],
    to && 'transition-shadow hover:shadow-md focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring')
  const interior = <>
    <span className="flex justify-between gap-2">
      <span className="inline-flex size-8 items-center justify-center rounded-lg border border-current/20"><Icono size={17} aria-hidden /></span>
      {to ? <ArrowUpRight size={16} aria-hidden className="opacity-65 transition-transform group-hover:translate-x-0.5 group-hover:-translate-y-0.5" /> : null}
    </span>
    <strong className={cn('mt-2 leading-none font-bold tabular-nums', compacto ? 'text-xl sm:text-2xl' : 'text-2xl sm:text-3xl')}>
      {typeof valor === 'number' ? numero(valor) : valor ?? '—'}
    </strong>
    <span className="mt-1 text-sm leading-snug font-semibold">{etiqueta}</span>
    {detalle ? <span className="mt-1 text-xs leading-snug text-muted-foreground">{detalle}</span> : null}
  </>
  if (to?.startsWith('#')) return <a href={to} aria-label={etiquetaAccesible} className={clase}>{interior}</a>
  return to ? <Link to={to} aria-label={etiquetaAccesible} className={clase}>{interior}</Link> : <div className={clase}>{interior}</div>
}
