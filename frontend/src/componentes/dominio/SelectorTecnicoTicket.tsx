import { useMemo, useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { CalendarMinus, Check, Clock3, Moon, Search, Sparkles, UserCheck, Wrench, X } from 'lucide-react'
import { api } from '../../api/cliente'
import { AvatarTecnico } from './AvatarTecnico'
import type { TecnicoResumen } from '../../api/tipos'

type DatosTecnico = {
  tecnico_id: string
  etiqueta: string
  estado: string
  carga_asignados: number
  carga_espera?: number
  capacidad_diaria?: number
  carga_porcentaje?: number
  en_progreso_count?: number
  ticket_actual_codigo?: string
  ticket_actual_asunto?: string
}

type FiltroEstado = 'todos' | 'disponible' | 'ocupado' | 'no_disponible'

function categoriaEstado(estado?: string): Exclude<FiltroEstado, 'todos'> {
  if (estado === 'disponible') return 'disponible'
  if (estado === 'ocupado') return 'ocupado'
  return 'no_disponible'
}

function ordenEstado(estado?: string): number {
  if (estado === 'disponible') return 0
  if (estado === 'ocupado') return 1
  if (estado === 'fuera_horario' || estado === 'dia_libre' || estado === 'sin_horario') return 2
  if (estado === 'ausente') return 3
  return 4
}

function estilosEstado(estado?: string) {
  if (estado === 'disponible') {
    return {
      Icono: UserCheck,
      pill: 'border-success-borde bg-success-soft text-success-strong',
      borde: '#059669',
      atenuado: false,
    }
  }
  if (estado === 'ocupado') {
    return {
      Icono: Wrench,
      pill: 'border-primary-borde bg-primary-soft text-primary-strong',
      borde: '#2563EB',
      atenuado: false,
    }
  }
  if (estado === 'ausente') {
    return {
      Icono: CalendarMinus,
      pill: 'border-destructive-borde bg-destructive-soft text-destructive-strong',
      borde: '#DC2626',
      atenuado: true,
    }
  }
  if (estado === 'fuera_horario') {
    return {
      Icono: Moon,
      pill: 'border-border bg-muted text-muted-foreground',
      borde: '#64748B',
      atenuado: true,
    }
  }
  return {
    Icono: Clock3,
    pill: 'border-border bg-muted text-muted-foreground',
    borde: '#64748B',
    atenuado: true,
  }
}

export function SelectorTecnicoTicket({ tecnicos, valor, alCambiar }: {
  tecnicos: TecnicoResumen[]
  valor: string
  alCambiar: (id: string) => void
}) {
  const [texto, setTexto] = useState('')
  const [filtro, setFiltro] = useState<FiltroEstado>('todos')
  const panel = useQuery({
    queryKey: ['equipo-ti', 'asignacion'],
    queryFn: () => api.obtener<{ items: DatosTecnico[] }>('/equipo-ti/panel'),
    retry: false,
  })

  const datosPorId = useMemo(
    () => new Map((panel.data?.items ?? []).map(item => [item.tecnico_id, item])),
    [panel.data?.items],
  )

  const ordenados = useMemo(() => {
    return [...tecnicos].sort((a, b) => {
      const da = datosPorId.get(a.id)
      const db = datosPorId.get(b.id)
      const diffEstado = ordenEstado(da?.estado) - ordenEstado(db?.estado)
      if (diffEstado !== 0) return diffEstado
      const pctA = da?.carga_porcentaje ?? (da?.carga_asignados ?? 0) * 10
      const pctB = db?.carga_porcentaje ?? (db?.carga_asignados ?? 0) * 10
      if (pctA !== pctB) return pctA - pctB
      return a.nombre.localeCompare(b.nombre, 'es')
    })
  }, [tecnicos, datosPorId])

  const conteos = useMemo(() => {
    let disponibles = 0
    let ocupados = 0
    let noDisponibles = 0
    for (const t of ordenados) {
      const cat = categoriaEstado(datosPorId.get(t.id)?.estado)
      if (cat === 'disponible') disponibles++
      else if (cat === 'ocupado') ocupados++
      else noDisponibles++
    }
    return { todos: ordenados.length, disponible: disponibles, ocupado: ocupados, no_disponible: noDisponibles }
  }, [ordenados, datosPorId])

  const recomendadoId = useMemo(() => {
    const candidato = ordenados.find(t => {
      const d = datosPorId.get(t.id)
      return d?.estado === 'disponible' && (d.carga_porcentaje ?? 0) < 100
    })
    return candidato?.id ?? null
  }, [ordenados, datosPorId])

  const normal = (v: string) => v.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLocaleLowerCase().trim()
  const coincidencias = ordenados.filter(tecnico => {
    if (texto.trim() && !normal(tecnico.nombre).includes(normal(texto))) return false
    if (filtro !== 'todos' && categoriaEstado(datosPorId.get(tecnico.id)?.estado) !== filtro) return false
    return true
  })

  return (
    <div className="space-y-3 rounded-[var(--radius-control)] border border-border bg-surface-2/60 p-3">
      {/* Cabecera rápida: filtros por disponibilidad + buscador */}
      <div className="flex flex-col gap-2.5 sm:flex-row sm:items-center sm:justify-between">
        <div role="group" aria-label="Filtrar por disponibilidad" className="flex flex-wrap items-center gap-1.5">
          {([
            { clave: 'todos', etiqueta: 'Todos', dot: null },
            { clave: 'disponible', etiqueta: 'Disponibles', dot: '#059669' },
            { clave: 'ocupado', etiqueta: 'En atención', dot: '#2563EB' },
            { clave: 'no_disponible', etiqueta: 'No disponibles', dot: '#64748B' },
          ] as const).map(item => {
            const activo = filtro === item.clave
            const cantidad = conteos[item.clave]
            return (
              <button
                key={item.clave}
                type="button"
                aria-pressed={activo}
                onClick={() => setFiltro(item.clave)}
                className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs font-semibold transition-colors ${
                  activo
                    ? 'border-primary bg-primary text-white'
                    : 'border-border bg-surface text-foreground hover:border-primary-borde hover:bg-primary-soft hover:text-primary-strong'
                }`}
              >
                {item.dot ? (
                  <span
                    className="h-2 w-2 shrink-0 rounded-full"
                    style={{ backgroundColor: activo ? '#FFFFFF' : item.dot }}
                    aria-hidden
                  />
                ) : null}
                <span>{item.etiqueta}</span>
                <span className={`cifra rounded-full px-1.5 text-[11px] font-bold ${activo ? 'bg-white/20 text-white' : 'bg-muted text-muted-foreground'}`}>
                  {cantidad}
                </span>
              </button>
            )
          })}
        </div>

        <div className="relative sm:w-56">
          <Search size={14} className="pointer-events-none absolute top-1/2 left-2.5 -translate-y-1/2 text-muted-foreground" aria-hidden />
          <input
            type="text"
            aria-label="Buscar técnico"
            value={texto}
            placeholder="Buscar técnico…"
            onChange={evento => setTexto(evento.target.value)}
            className="h-8 w-full rounded-[var(--radius-control)] border border-input bg-surface pr-7 pl-8 text-xs text-foreground placeholder:text-muted-foreground focus:border-primary focus:outline-none"
          />
          {texto ? (
            <button
              type="button"
              aria-label="Limpiar búsqueda de técnico"
              onClick={() => setTexto('')}
              className="absolute top-1/2 right-1.5 -translate-y-1/2 rounded p-0.5 text-muted-foreground hover:bg-muted hover:text-foreground"
            >
              <X size={13} aria-hidden />
            </button>
          ) : null}
        </div>
      </div>

      {/* Aviso útil si nadie está disponible en turno */}
      {!panel.isPending && conteos.disponible === 0 && conteos.ocupado === 0 && ordenados.length > 0 ? (
        <p className="flex items-center gap-2 rounded-[var(--radius-control)] border border-warning-borde bg-warning-soft px-3 py-2 text-xs font-medium text-warning-strong">
          <Clock3 size={14} className="shrink-0" aria-hidden />
          <span>Ningún técnico está en turno disponible ahora mismo. Igual puedes asignar el caso para su próximo ingreso.</span>
        </p>
      ) : null}

      {/* Grilla compacta y con scroll controlado */}
      {coincidencias.length > 0 ? (
        <ul aria-label="Integrantes disponibles para asignar" className="grid max-h-[26rem] gap-2.5 overflow-y-auto pr-0.5 sm:grid-cols-2">
          {coincidencias.map(tecnico => {
            const datos = datosPorId.get(tecnico.id)
            const estilo = estilosEstado(datos?.estado)
            const Icono = estilo.Icono
            const elegido = valor === tecnico.id
            const esRecomendado = recomendadoId === tecnico.id
            const asignados = datos?.carga_asignados ?? 0
            const capacidad = datos?.capacidad_diaria ?? 0
            const porcentaje = datos?.carga_porcentaje ?? (capacidad > 0 ? Math.round((asignados / capacidad) * 100) : 0)
            const barraColor = porcentaje >= 100 ? '#DC2626' : porcentaje >= 70 ? '#D97706' : '#059669'
            const enProgresoExtra = Math.max(0, (datos?.en_progreso_count ?? 0) - 1)

            return (
              <li key={tecnico.id}>
                <button
                  type="button"
                  aria-pressed={elegido}
                  onClick={() => alCambiar(tecnico.id)}
                  className={`relative flex h-full w-full min-w-0 flex-col justify-between gap-2.5 overflow-hidden rounded-[var(--radius-control)] border p-3 pl-3.5 text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accion ${
                    elegido
                      ? 'border-primary bg-primary-soft ring-1 ring-primary'
                      : estilo.atenuado
                        ? 'border-border bg-surface/80 opacity-85 hover:border-primary-borde hover:opacity-100'
                        : 'border-border bg-surface hover:border-primary-borde hover:bg-surface-2'
                  }`}
                >
                  {/* Barra lateral de disponibilidad */}
                  <span
                    aria-hidden="true"
                    className="pointer-events-none absolute inset-y-0 left-0 w-1"
                    style={{ backgroundColor: elegido ? 'var(--color-primary)' : estilo.borde }}
                  />

                  {/* Fila 1: Avatar + Nombre + Estado + Radio */}
                  <div className="flex items-start gap-2.5">
                    <AvatarTecnico
                      id={tecnico.id}
                      nombre={tecnico.nombre}
                      tieneFoto={Boolean((tecnico as TecnicoResumen & { tiene_foto?: boolean }).tiene_foto)}
                    />
                    <div className="min-w-0 flex-1">
                      <span className={`block truncate text-sm font-bold ${elegido ? 'text-primary-strong' : 'text-foreground'}`} title={tecnico.nombre}>
                        {tecnico.nombre}
                      </span>
                      <div className="mt-1 flex flex-wrap items-center gap-1.5">
                        <span className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[11px] font-semibold ${estilo.pill}`}>
                          <Icono size={11} aria-hidden />
                          <span>{datos?.etiqueta ?? (panel.isPending ? 'Consultando…' : 'Sin horario')}</span>
                        </span>
                        {esRecomendado ? (
                          <span className="inline-flex items-center gap-1 rounded-full bg-success px-2 py-0.5 text-[10px] font-bold text-white">
                            <Sparkles size={10} aria-hidden />
                            Recomendado
                          </span>
                        ) : null}
                      </div>
                    </div>
                    <span className={`grid size-5 shrink-0 place-items-center rounded-full border transition-colors ${
                      elegido ? 'border-primary bg-primary text-white' : 'border-input bg-surface'
                    }`}>
                      {elegido ? <Check size={12} strokeWidth={2.8} aria-hidden /> : null}
                    </span>
                  </div>

                  {/* Fila 2: Carga y capacidad */}
                  {datos ? (
                    <div className="space-y-1">
                      <div className="flex items-center justify-between gap-2 text-xs">
                        <span className="cifra font-semibold text-foreground">
                          {asignados} {asignados === 1 ? 'pendiente' : 'pendientes'}
                          {capacidad > 0 ? <span className="font-normal text-muted-foreground"> / máx. {capacidad}</span> : null}
                          {datos.carga_espera ? <span className="font-normal text-muted-foreground"> · {datos.carga_espera} en espera</span> : null}
                        </span>
                        {capacidad > 0 ? (
                          <span className={`cifra text-[11px] font-bold ${porcentaje >= 100 ? 'text-destructive-strong' : porcentaje >= 70 ? 'text-warning-strong' : 'text-success-strong'}`}>
                            {porcentaje}%
                          </span>
                        ) : null}
                      </div>
                      {capacidad > 0 ? (
                        <div className="h-1.5 w-full overflow-hidden rounded-full bg-muted" aria-hidden="true">
                          <div
                            className="h-full rounded-full transition-all"
                            style={{ width: `${Math.min(100, Math.max(asignados > 0 ? 6 : 0, porcentaje))}%`, backgroundColor: barraColor }}
                          />
                        </div>
                      ) : null}
                    </div>
                  ) : null}

                  {/* Fila 3: Ticket en curso o estado libre */}
                  {datos?.ticket_actual_codigo ? (
                    <div className="flex items-center justify-between gap-1.5 border-t border-border/60 pt-1.5 text-[11px] text-muted-foreground">
                      <span className="min-w-0 truncate">
                        <span className="font-semibold text-primary-strong">{datos.ticket_actual_codigo}</span>
                        {datos.ticket_actual_asunto ? ` · ${datos.ticket_actual_asunto}` : ''}
                      </span>
                      {enProgresoExtra > 0 ? (
                        <span className="cifra shrink-0 rounded-[var(--radius-badge)] bg-ai-soft px-1.5 py-0.5 text-[10px] font-bold text-ai-strong">
                          +{enProgresoExtra} más
                        </span>
                      ) : null}
                    </div>
                  ) : datos?.estado === 'disponible' && asignados === 0 ? (
                    <p className="border-t border-border/60 pt-1.5 text-[11px] font-medium text-success-strong">
                      Sin carga pendiente · Listo para atender
                    </p>
                  ) : null}
                </button>
              </li>
            )
          })}
        </ul>
      ) : (
        <div className="rounded-[var(--radius-control)] border border-dashed border-border bg-surface px-4 py-5 text-center">
          <p className="text-xs font-semibold text-foreground">No hay integrantes en esta vista</p>
          <p className="mt-0.5 text-[11px] text-muted-foreground">Prueba cambiando el filtro de disponibilidad o el nombre buscado.</p>
        </div>
      )}
    </div>
  )
}
