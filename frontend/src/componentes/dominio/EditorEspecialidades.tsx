import { Plus, Wrench, X } from 'lucide-react'
import { useState } from 'react'
import { cn } from '../../lib/cn'
import { Button } from '../base/Button'

const SUGERENCIAS_ESPECIALIDADES = [
  'Redes y conectividad',
  'Impresoras y escáneres',
  'Hardware / PC',
  'Software y Office',
  'SIAF / SIGA',
  'Telefonía IP',
  'Cámaras / CCTV',
  'Servidores y respaldos',
] as const

const MAX_ESPECIALIDADES = 12

interface PropsEditorEspecialidades {
  valor: string[]
  alCambiar: (nuevas: string[]) => void
  disabled?: boolean
}

export function EditorEspecialidades({ valor, alCambiar, disabled = false }: PropsEditorEspecialidades) {
  const [texto, setTexto] = useState('')

  const normalizar = (s: string) => s.trim().replace(/\s+/g, ' ').slice(0, 50)
  const existe = (candidata: string) =>
    valor.some((item) => item.toLocaleLowerCase('es') === candidata.toLocaleLowerCase('es'))

  const agregar = (raw: string) => {
    const limpia = normalizar(raw)
    if (!limpia || existe(limpia) || valor.length >= MAX_ESPECIALIDADES) return
    alCambiar([...valor, limpia])
    setTexto('')
  }

  const quitar = (objetivo: string) => {
    alCambiar(valor.filter((item) => item !== objetivo))
  }

  const alternarSugerencia = (sugerencia: string) => {
    if (disabled) return
    if (existe(sugerencia)) {
      alCambiar(valor.filter((item) => item.toLocaleLowerCase('es') !== sugerencia.toLocaleLowerCase('es')))
    } else if (valor.length < MAX_ESPECIALIDADES) {
      alCambiar([...valor, sugerencia])
    }
  }

  return (
    <div className="flex flex-col gap-3">
      {/* Etiquetas seleccionadas */}
      {valor.length > 0 ? (
        <div className="flex flex-wrap gap-1.5">
          {valor.map((esp) => (
            <span
              key={esp}
              className="inline-flex items-center gap-1.5 rounded-full border border-primary/30 bg-primary-soft px-2.5 py-1 text-xs font-semibold text-primary-strong"
            >
              <Wrench size={11} className="shrink-0" aria-hidden="true" />
              <span>{esp}</span>
              {!disabled ? (
                <button
                  type="button"
                  aria-label={`Quitar especialidad ${esp}`}
                  onClick={() => quitar(esp)}
                  className="ml-0.5 flex size-4 items-center justify-center rounded-full text-primary-strong/70 transition-colors hover:bg-primary/20 hover:text-primary-strong"
                >
                  <X size={11} />
                </button>
              ) : null}
            </span>
          ))}
        </div>
      ) : (
        <p className="text-xs italic text-muted-foreground">Sin especialidades seleccionadas todavía.</p>
      )}

      {/* Campo de texto libre */}
      {!disabled ? (
        <>
          <div className="flex gap-2">
            <input
              type="text"
              aria-label="Nueva especialidad técnica"
              placeholder="Ej. Soporte de laptops, Active Directory…"
              maxLength={50}
              disabled={disabled || valor.length >= MAX_ESPECIALIDADES}
              value={texto}
              onChange={(e) => setTexto(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' || e.key === ',') {
                  e.preventDefault()
                  agregar(texto)
                }
              }}
              className="h-9 min-w-0 flex-1 rounded-[var(--radius-control)] border border-input bg-surface px-3 text-sm text-foreground placeholder:text-muted-foreground focus:border-primary focus:outline-none"
            />
            <Button
              type="button"
              variante="secundario"
              icono={<Plus size={14} aria-hidden="true" />}
              disabled={!normalizar(texto) || existe(normalizar(texto)) || valor.length >= MAX_ESPECIALIDADES}
              onClick={() => agregar(texto)}
            >
              Agregar
            </Button>
          </div>

          {/* Sugerencias rápidas */}
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="mr-1 text-[11px] font-semibold text-muted-foreground">Sugerencias:</span>
            {SUGERENCIAS_ESPECIALIDADES.map((sug) => {
              const activa = existe(sug)
              return (
                <button
                  key={sug}
                  type="button"
                  onClick={() => alternarSugerencia(sug)}
                  disabled={!activa && valor.length >= MAX_ESPECIALIDADES}
                  className={cn(
                    'rounded-full border px-2.5 py-0.5 text-[11px] font-semibold transition-colors disabled:opacity-40',
                    activa
                      ? 'border-primary/40 bg-primary/15 text-primary-strong'
                      : 'border-border bg-surface text-muted-foreground hover:border-primary/35 hover:text-foreground',
                  )}
                >
                  {activa ? `✓ ${sug}` : `+ ${sug}`}
                </button>
              )
            })}
          </div>
        </>
      ) : null}
    </div>
  )
}
