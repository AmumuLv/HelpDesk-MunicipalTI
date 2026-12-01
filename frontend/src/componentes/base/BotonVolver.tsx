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
      className="group inline-flex w-fit items-center gap-2 rounded-full border border-border/80 bg-surface py-1 pr-3.5 pl-1.5 text-xs font-bold text-foreground shadow-2xs transition-all hover:border-primary/45 hover:bg-primary-soft/50 hover:text-primary-strong active:scale-[0.98] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
    >
      <span
        className="flex size-6 shrink-0 items-center justify-center rounded-full bg-surface-2 text-primary-strong transition-transform group-hover:-translate-x-0.5 group-hover:bg-primary group-hover:text-white"
        aria-hidden="true"
      >
        <ArrowLeft size={13} strokeWidth={2.4} />
      </span>
      <span>{etiqueta}</span>
    </button>
  )
}
