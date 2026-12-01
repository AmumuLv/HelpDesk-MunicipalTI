import { ArrowLeft } from 'lucide-react'
import { useNavigate } from 'react-router-dom'

export function BotonVolver({
  destino = '/',
  etiqueta = 'Volver',
}: {
  destino?: string
  etiqueta?: string
}) {
  const navegar = useNavigate()

  return (
    <button
      type="button"
      onClick={() => {
        if (window.history.length > 1) navegar(-1)
        else navegar(destino)
      }}
      className="inline-flex w-fit items-center gap-1.5 rounded-lg px-2 py-1 -ml-2 text-xs font-semibold text-muted-foreground transition-colors hover:bg-surface-2 hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
    >
      <ArrowLeft size={14} aria-hidden="true" />
      <span>{etiqueta}</span>
    </button>
  )
}
