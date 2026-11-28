import { ArrowUpRight, type LucideIcon } from 'lucide-react'
import { numero } from '../../dominio/formato'
import { cn } from '../../lib/cn'

export function IndicadorResumen({ etiqueta, valor, icono: Icono, detalle, tono = 'neutro', compacto = false, destacado = false, alAbrir }: {
  etiqueta: string
  valor: number | null | undefined
  icono: LucideIcon
  detalle?: string
  tono?: 'neutro' | 'exito' | 'aviso' | 'peligro'
  compacto?: boolean
  destacado?: boolean
  alAbrir?: () => void
}) {
  const clase = cn(
    'indicador-resumen group flex min-w-0 flex-col rounded-xl border border-border bg-surface text-left shadow-tarjeta',
    compacto ? 'px-3 py-3 sm:px-4' : 'p-4 sm:p-5',
    destacado && 'resumen-tarjeta-total',
    `indicador-tono-${tono}`,
    alAbrir && 'cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring',
  )
  const interior = <>
    <span className="flex w-full items-start justify-between gap-2">
      <span className="indicador-icono-caja">
        <Icono size={18} aria-hidden strokeWidth={2.2} />
      </span>
      {alAbrir ? <ArrowUpRight size={16} className="shrink-0 opacity-50 transition-opacity group-hover:opacity-100" aria-hidden /> : null}
    </span>
    <span className="indicador-valor-grupo mt-2">
      <span className={cn('indicador-valor tabular-nums', compacto ? 'text-2xl' : 'text-[2.25rem] sm:text-[2.5rem]')}>
        {valor == null ? '—' : numero(valor)}
      </span>
      <span className="indicador-separador" aria-hidden />
      <span className="indicador-etiqueta text-sm">{etiqueta}</span>
    </span>
    {detalle ? <span className="mt-1 text-sm leading-snug text-muted-foreground">{detalle}</span> : null}
  </>
  return alAbrir ? <button type="button" className={clase} onClick={alAbrir}>{interior}</button> : <div className={clase}>{interior}</div>
}
