import { ArrowUpRight, type LucideIcon } from 'lucide-react'
import { numero } from '../../dominio/formato'
import { cn } from '../../lib/cn'

export type TonoIndicador =
  | 'neutro'
  | 'azul'
  | 'esmeralda'
  | 'exito'
  | 'ambar'
  | 'rojo'
  | 'cian'
  | 'violeta'
  | 'pizarra'
  | 'aviso'
  | 'peligro'

const MAPA_TONO: Record<TonoIndicador, string> = {
  neutro: 'azul',
  azul: 'azul',
  esmeralda: 'esmeralda',
  exito: 'esmeralda',
  ambar: 'ambar',
  aviso: 'ambar',
  rojo: 'rojo',
  peligro: 'rojo',
  cian: 'cian',
  violeta: 'violeta',
  pizarra: 'pizarra',
}

export function IndicadorResumen({
  etiqueta,
  valor,
  icono: Icono,
  detalle,
  tono = 'azul',
  compacto = false,
  destacado = false,
  alAbrir,
}: {
  etiqueta: string
  valor: number | null | undefined
  icono: LucideIcon
  detalle?: string
  tono?: TonoIndicador
  compacto?: boolean
  destacado?: boolean
  alAbrir?: () => void
}) {
  const claveTono = MAPA_TONO[tono]
  const clase = cn(
    'indicador-resumen group relative overflow-hidden flex min-w-0 flex-col justify-between rounded-[var(--radius-panel)] border text-left',
    compacto ? 'gap-2 py-3 pr-3.5 pl-4' : 'gap-2.5 py-3.5 pr-4 pl-[1.125rem]',
    destacado ? 'resumen-tarjeta-total' : `indicador-tono-${claveTono}`,
    alAbrir && 'cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring',
  )

  const interior = (
    <>
      <span className="indicador-barra-lateral" aria-hidden="true" />
      <span className="flex w-full items-center justify-between gap-2">
        <span className="flex min-w-0 items-center gap-2.5">
          <span className="indicador-icono-caja">
            <Icono size={compacto ? 17 : 19} aria-hidden strokeWidth={2.2} />
          </span>
          <span className="indicador-etiqueta-top truncate">{etiqueta}</span>
        </span>
        {alAbrir ? (
          <ArrowUpRight
            size={16}
            className="indicador-flecha shrink-0 transition-transform duration-150 group-hover:translate-x-0.5 group-hover:-translate-y-0.5"
            aria-hidden
          />
        ) : null}
      </span>

      <span className="indicador-valor-grupo">
        <span className={cn('indicador-valor cifra', compacto ? 'text-[1.625rem]' : 'text-[2.125rem]')}>
          {valor == null ? '—' : numero(valor)}
        </span>
        <span className="indicador-separador" aria-hidden />
        <span className="indicador-etiqueta text-xs">{detalle ?? etiqueta}</span>
      </span>
    </>
  )

  return alAbrir ? (
    <button type="button" className={clase} onClick={alAbrir}>
      {interior}
    </button>
  ) : (
    <div className={clase}>{interior}</div>
  )
}
