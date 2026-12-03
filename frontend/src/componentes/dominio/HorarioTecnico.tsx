import { CalendarDays, Clock, Pencil, RotateCcw, Save, X } from 'lucide-react'
import { useState } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { api } from '../../api/cliente'
import { useTecnico } from '../../api/hooks'
import type { HorarioSemanal } from '../../api/tipos'
import { DIAS_TI, horarioBaseTI } from '../../dominio/horario-base'
import { useAvisos } from '../../estado/useAvisos'
import { cn } from '../../lib/cn'
import { Button } from '../base/Button'
import { Input } from '../base/Campo'
import { ErrorState, Nota, SkeletonPanel } from '../base/Estructura'

type Dias = NonNullable<HorarioSemanal['dias']>

export function HorarioTecnico({ id, nombre, puedeEditar }: { id: string; nombre: string; puedeEditar: boolean }) {
  const consulta = useTecnico(id)
  const invalidar = useQueryClient()
  const avisos = useAvisos()
  const [editados, setEditados] = useState<Dias | null>(null)
  const [guardando, setGuardando] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const dias: Dias = editados ?? consulta.data?.horario?.dias ?? {}

  const cambiar = (dia: number, cambio: Partial<Dias[number]>) => {
    setEditados({ ...dias, [dia]: { ...(dias[dia] ?? { libre: true, tramos: [] }), ...cambio } })
    setError(null)
  }

  const guardar = async (evento: React.FormEvent) => {
    evento.preventDefault()
    if (!editados || guardando) return
    setGuardando(true)
    setError(null)
    try {
      await api.reemplazar(`/equipo-ti/${id}/horario`, { dias: editados })
      await Promise.all([
        invalidar.invalidateQueries({ queryKey: ['equipo-ti'] }),
        invalidar.invalidateQueries({ queryKey: ['usuario', id] }),
        invalidar.invalidateQueries({ queryKey: ['instalacion'] }),
      ])
      setEditados(null)
      avisos.exito('Horario guardado', nombre)
    } catch (fallo) {
      setError(fallo instanceof Error ? fallo.message : 'No se pudo guardar el horario.')
    } finally {
      setGuardando(false)
    }
  }

  if (consulta.isPending) return <SkeletonPanel filas={3} />
  if (consulta.isError) return <ErrorState mensaje="No pudimos cargar el horario." alReintentar={() => void consulta.refetch()} />

  const diasLaborables = DIAS_TI.filter((_, indice) => {
    const config = dias[indice]
    return Boolean(config && !config.libre && config.tramos?.length)
  }).length

  return (
    <form onSubmit={guardar} aria-label={`Horario de ${nombre}`} className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border bg-surface-2/50 px-4 py-3">
        <div className="flex items-start gap-2.5 text-sm">
          <CalendarDays size={16} className="mt-0.5 shrink-0 text-primary-strong" aria-hidden="true" />
          <div>
            <p className="font-semibold text-foreground">
              Jornada activa: {diasLaborables} {diasLaborables === 1 ? 'día laborable' : 'días laborables'} por semana
            </p>
            <p className="text-xs text-muted-foreground">
              Referencia base: lunes a viernes, 08:00–13:00 y 14:00–17:00 (descanso 13:00–14:00).
            </p>
          </div>
        </div>

        {puedeEditar ? (
          <div className="flex flex-wrap items-center gap-2">
            {editados ? (
              <>
                <Button type="submit" variante="primario" tamano="sm" cargando={guardando} icono={<Save size={14} aria-hidden="true" />}>
                  Guardar horario
                </Button>
                <Button variante="secundario" tamano="sm" disabled={guardando} icono={<X size={14} aria-hidden="true" />} onClick={() => { setEditados(null); setError(null) }}>
                  Cancelar
                </Button>
              </>
            ) : (
              <Button variante="primario" tamano="sm" icono={<Pencil size={14} aria-hidden="true" />} onClick={() => setEditados(structuredClone(dias))}>
                Editar horario
              </Button>
            )}
            <Button variante="secundario" tamano="sm" disabled={guardando} icono={<RotateCcw size={14} aria-hidden="true" />} onClick={() => { setEditados(horarioBaseTI()); setError(null) }}>
              Aplicar horario base
            </Button>
          </div>
        ) : null}
      </div>

      {error ? <Nota tono="peligro" titulo="No se pudo guardar">{error}</Nota> : null}

      {!editados ? (
        <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4 lg:grid-cols-7">
          {DIAS_TI.map((dia, indice) => {
            const config = dias[indice] ?? { libre: true, tramos: [] }
            const tramos = config.tramos ?? []
            const activo = !config.libre && tramos.length > 0
            return (
              <div
                key={dia}
                className={cn(
                  'flex flex-col justify-between rounded-xl border p-3 transition-colors',
                  activo
                    ? 'border-cyan-500/35 bg-cyan-500/8 dark:border-cyan-400/35 dark:bg-cyan-500/12'
                    : 'border-border bg-surface-2/40',
                )}
              >
                <div className="flex items-center justify-between gap-1">
                  <span className="text-xs font-bold tracking-wide text-foreground uppercase">{dia.slice(0, 3)}</span>
                  <span className={cn('size-2 rounded-full', activo ? 'bg-cyan-500' : 'bg-border')} aria-hidden="true" />
                </div>
                <p className="mt-0.5 text-[11px] text-muted-foreground">{dia}</p>
                <div className="mt-3">
                  {activo ? (
                    <div className="flex flex-col gap-1">
                      {tramos.map((tramo, n) => (
                        <span
                          key={n}
                          className="inline-flex items-center gap-1 rounded-md bg-surface px-2 py-1 text-[11px] font-bold tabular-nums text-cyan-700 shadow-2xs dark:text-cyan-300"
                        >
                          <Clock size={11} className="shrink-0" aria-hidden="true" />
                          {tramo.entrada}–{tramo.salida}
                        </span>
                      ))}
                    </div>
                  ) : (
                    <span className="inline-flex items-center rounded-full border border-border bg-surface px-2 py-0.5 text-[11px] font-medium text-muted-foreground">
                      Día libre
                    </span>
                  )}
                </div>
              </div>
            )
          })}
        </div>
      ) : (
        <fieldset disabled={guardando} className="min-w-0 divide-y divide-border overflow-hidden rounded-xl border border-border bg-surface">
          <legend className="sr-only">Jornada semanal</legend>
          {DIAS_TI.map((dia, indice) => {
            const config = dias[indice] ?? { libre: true, tramos: [] }
            const tramos = config.tramos ?? []
            const activo = !config.libre
            return (
              <div
                key={dia}
                className={cn(
                  'flex flex-col gap-3 px-4 py-3 sm:flex-row sm:items-center',
                  activo ? 'bg-surface' : 'bg-surface-2/40',
                )}
              >
                <div className="w-36 shrink-0">
                  <label className="inline-flex cursor-pointer items-center gap-2.5 text-sm font-semibold text-foreground">
                    <input
                      type="checkbox"
                      className="size-4 rounded accent-primary"
                      checked={activo}
                      onChange={(evento) =>
                        cambiar(indice, {
                          libre: !evento.target.checked,
                          tramos: evento.target.checked ? horarioBaseTI()[0].tramos : [],
                        })
                      }
                    />
                    <span>{dia}</span>
                  </label>
                </div>
                {config.libre || !tramos.length ? (
                  <span className="inline-flex w-fit items-center rounded-full border border-border bg-surface px-2.5 py-0.5 text-xs font-medium text-muted-foreground">
                    Día libre / no laborable
                  </span>
                ) : (
                  <div className="flex min-w-0 flex-1 flex-wrap items-end gap-3">
                    {tramos.map((tramo, n) => (
                      <div key={n} className="flex min-w-0 items-end gap-2 rounded-lg border border-border bg-surface-2/40 p-2">
                        <Input
                          etiqueta={`Entrada ${n + 1}`}
                          aria-label={`Entrada ${dia} ${n + 1}`}
                          type="time"
                          requerido
                          value={tramo.entrada}
                          onChange={(evento) =>
                            cambiar(indice, {
                              tramos: tramos.map((t, i) => (i === n ? { ...t, entrada: evento.target.value } : t)),
                            })
                          }
                        />
                        <Input
                          etiqueta={`Salida ${n + 1}`}
                          aria-label={`Salida ${dia} ${n + 1}`}
                          type="time"
                          requerido
                          value={tramo.salida}
                          onChange={(evento) =>
                            cambiar(indice, {
                              tramos: tramos.map((t, i) => (i === n ? { ...t, salida: evento.target.value } : t)),
                            })
                          }
                        />
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )
          })}
        </fieldset>
      )}
    </form>
  )
}
