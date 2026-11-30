import { Children, type ReactNode } from 'react'
import { cn } from '../../lib/cn'

/**
 * Grilla asimétrica ejecutiva de 12 columnas para gráficos:
 * - Fila 1: gráfico principal ancho (8 cols) + panel lateral/ranking (4 cols)
 * - Filas siguientes: pares equilibrados de 6 + 6 columnas
 * - Si el último elemento queda impar después del bloque principal, ocupa 12 columnas.
 */
export function MosaicoGraficos({
  children,
  className,
}: {
  children: ReactNode
  className?: string
}) {
  const tarjetas = Children.toArray(children).filter(Boolean)
  const restantes = tarjetas.length - 2

  return (
    <div
      data-testid="mosaico-graficos"
      className={cn('grid grid-cols-1 items-start gap-4 xl:grid-cols-12', className)}
    >
      {tarjetas.map((tarjeta, indice) => {
        let span = 'xl:col-span-6'
        if (indice === 0) span = 'xl:col-span-8'
        else if (indice === 1) span = 'xl:col-span-4'
        else if (restantes > 0 && restantes % 2 === 1 && indice === tarjetas.length - 1) span = 'xl:col-span-12'

        return (
          <div key={indice} className={cn('min-w-0', span)}>
            {tarjeta}
          </div>
        )
      })}
    </div>
  )
}
