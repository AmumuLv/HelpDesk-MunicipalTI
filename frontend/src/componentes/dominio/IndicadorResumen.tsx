import { ArrowUpRight, type LucideIcon } from 'lucide-react'
import { numero } from '../../dominio/formato'
import { cn } from '../../lib/cn'

const acento = {
  neutro: 'text-primary-strong bg-primary-soft',
  aviso: 'text-warning-strong bg-warning-soft',
  peligro: 'text-destructive-strong bg-destructive-soft',
}

export function IndicadorResumen({ etiqueta, valor, icono: Icono, detalle, tono = 'neutro', compacto = false, destacado = false, alAbrir }: {
  etiqueta: string
  valor: number | null | undefined
  icono: LucideIcon
  detalle?: string
  tono?: keyof typeof acento
  compacto?: boolean
  destacado?: boolean
  alAbrir?: () => void
}) {
  const clase = cn(
    'group flex min-w-0 flex-col rounded-xl border border-border bg-surface text-left',
    compacto ? 'px-3 py-3 sm:px-4' : 'p-4 sm:p-5',
    destacado && 'resumen-tarjeta-total',
    alAbrir && 'transition-colors hover:border-primary focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring',
  )
  const interior = <>
    <span className="flex w-full items-start justify-between gap-2">
      <span className={cn('inline-flex size-8 shrink-0 items-center justify-center rounded-lg', destacado ? 'bg-white/15 text-white' : acento[tono])}>
        <Icono size={17} aria-hidden />
      </span>
      {alAbrir ? <ArrowUpRight size={16} className="shrink-0 opacity-65" aria-hidden /> : null}
    </span>
    <span className={cn('mt-2 font-bold leading-none tabular-nums', compacto ? 'text-2xl' : 'text-[2.25rem] sm:text-[2.5rem]')}>
      {valor == null ? '—' : numero(valor)}
    </span>
    <span className="mt-1.5 break-words text-sm font-semibold leading-snug">{etiqueta}</span>
    {detalle ? <span className="mt-1 text-sm leading-snug text-muted-foreground">{detalle}</span> : null}
  </>
  return alAbrir ? <button type="button" className={clase} onClick={alAbrir}>{interior}</button> : <div className={clase}>{interior}</div>
}
