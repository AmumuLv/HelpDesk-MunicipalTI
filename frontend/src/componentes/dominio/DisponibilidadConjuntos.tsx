import { useQuery } from '@tanstack/react-query'
import { Hash, Layers } from 'lucide-react'

import { api } from '../../api/cliente'
import { Button } from '../base/Button'
import { IconoTipoEquipo } from './IconoTipoEquipo'

type Conjunto = {
  id: string
  nombre: string
  numero: number
  total_activos: number
  siguiente_numero_equipo: number
  componentes?: { id: string; tipo: string; nombre?: string; numero_equipo?: number }[]
}

export function DisponibilidadConjuntos({
  oficinaId,
  conjuntoId,
  equipoActualId,
  registrando = false,
}: {
  oficinaId?: string
  conjuntoId?: string
  equipoActualId?: string
  registrando?: boolean
}) {
  const consulta = useQuery({
    queryKey: ['conjuntos-disponibilidad', oficinaId, equipoActualId],
    queryFn: () => api.obtener<{ items: Conjunto[] }>(`/conjuntos?oficina_id=${oficinaId}`),
    enabled: Boolean(oficinaId),
    refetchOnMount: 'always',
  })
  if (!oficinaId) return null
  const lista = consulta.data?.items ?? []
  const actual = lista.find(c => c.id === conjuntoId)
  const equipo = actual?.componentes?.find(c => c.id === equipoActualId)
  const otrosComponentes = (actual?.componentes ?? []).filter(c => c.id !== equipoActualId)

  return (
    <div
      aria-label="Numeración de conjuntos"
      className="relative overflow-hidden rounded-[var(--radius-control)] border border-border bg-surface-2/60 p-3.5 pl-4 text-sm dark:border-slate-700/80 dark:bg-[#111D35]/70"
    >
      <span className="absolute inset-y-0 left-0 w-1 bg-primary" aria-hidden />

      {consulta.isPending ? (
        <p className="text-xs text-muted-foreground">Cargando numeración…</p>
      ) : consulta.isError ? (
        <div className="flex items-center justify-between gap-2">
          <p className="text-xs text-muted-foreground">No se pudo consultar la numeración.</p>
          <Button tamano="sm" variante="secundario" onClick={() => void consulta.refetch()}>
            Reintentar
          </Button>
        </div>
      ) : (
        <div className="space-y-2.5">
          {/* Cabecera compacta: Conjunto + Número del dispositivo + Conjuntos en oficina */}
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex min-w-0 items-center gap-2.5">
              <span className="grid size-8 shrink-0 place-items-center rounded-lg bg-primary-soft text-primary-strong">
                <Layers size={16} aria-hidden />
              </span>
              <div className="min-w-0">
                <p className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                  {actual ? 'Pertenece al conjunto' : 'Numeración de esta oficina'}
                </p>
                <p className="truncate text-sm font-bold text-foreground">
                  {actual ? actual.nombre : (lista.length ? `${lista.length} ${lista.length === 1 ? 'conjunto registrado' : 'conjuntos registrados'}` : 'Sin conjuntos numerados')}
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-1.5">
              {!registrando && equipo?.numero_equipo ? (
                <span className="cifra inline-flex items-center gap-1 rounded-full border border-primary-borde bg-primary-soft px-2.5 py-0.5 text-xs font-bold text-primary-strong">
                  <Hash size={11} aria-hidden />
                  <span>Este dispositivo: N°{equipo.numero_equipo}</span>
                </span>
              ) : null}
              {lista.length > 0 ? (
                <span className="cifra inline-flex items-center rounded-full border border-border bg-surface px-2.5 py-0.5 text-[11px] font-medium text-muted-foreground">
                  En oficina: {lista.map(c => `N°${c.numero}`).join(', ')}
                </span>
              ) : null}
            </div>
          </div>

          {registrando ? (
            <div className="rounded-[var(--radius-control)] border border-primary-borde bg-primary-soft/70 px-3 py-2 text-xs text-primary-strong">
              <p className="font-bold">Número previsto del nuevo equipo: N°{actual?.siguiente_numero_equipo ?? 1}</p>
              <p className="mt-0.5 opacity-85">
                {actual?.total_activos ?? 0} equipos registrados · {(actual?.total_activos ?? 0) + 1} equipos al guardar. El número se confirma al registrar.
              </p>
            </div>
          ) : null}

          {actual?.componentes?.length ? (
            <div className="border-t border-border/70 pt-2.5">
              <p className="mb-1.5 text-[11px] font-bold uppercase tracking-wider text-muted-foreground">
                {equipoActualId ? 'Otros dispositivos del mismo conjunto' : 'Componentes registrados'}
              </p>
              {otrosComponentes.length > 0 ? (
                <ul className="flex flex-wrap gap-1.5">
                  {otrosComponentes.map(c => (
                    <li
                      key={c.id}
                      className="inline-flex items-center gap-1.5 rounded-full border border-border bg-surface px-2.5 py-1 text-xs"
                    >
                      <IconoTipoEquipo tipo={c.tipo} tamano={14} />
                      <span className="cifra font-bold text-primary-strong">N°{c.numero_equipo}</span>
                      <span className="text-foreground">{c.nombre || c.tipo}</span>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="text-xs italic text-muted-foreground">
                  No hay otros dispositivos registrados en este conjunto.
                </p>
              )}
            </div>
          ) : null}
        </div>
      )}
    </div>
  )
}
