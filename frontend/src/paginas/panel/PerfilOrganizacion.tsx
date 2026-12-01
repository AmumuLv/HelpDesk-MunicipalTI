/**
 * Ficha interactiva de zona y de oficina.
 *
 * En ambos perfiles se presentan en una sola vista equilibrada:
 * - Oficinas (en zona), Personas, Equipos y Tickets globales con desglose
 *   interactivo separado de Abiertos y Cerrados.
 * - Barra de totalidad del inventario con acceso directo a Calidad.
 * - Listas interactivas con iconos, búsqueda rápida y enlaces directos a
 *   oficinas, equipos, personas y tickets filtrados.
 */

import { useMemo, useState, type ReactNode } from 'react'
import { useQuery } from '@tanstack/react-query'
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  Barcode,
  Briefcase,
  Building2,
  CalendarDays,
  CheckCircle2,
  ChevronRight,
  Clock,
  ExternalLink,
  Layers,
  MapPin,
  Monitor,
  Repeat,
  ShieldCheck,
  Tag,
  Ticket,
  TrendingUp,
  UserCheck,
  Users,
  Wrench,
} from 'lucide-react'
import { Link, useParams } from 'react-router-dom'

import { api } from '../../api/cliente'
import { useTickets } from '../../api/hooks'
import { Button } from '../../componentes/base/Button'
import { SearchInput } from '../../componentes/base/Campo'
import {
  ErrorState,
  PageHeader,
  Panel,
  PantallaFormulario,
  SkeletonPanel,
} from '../../componentes/base/Estructura'
import { AvatarTecnico } from '../../componentes/dominio/AvatarTecnico'
import { DisponibilidadBadge, EstadoBadge, PrioridadBadge } from '../../componentes/dominio/Badge'
import { Paginacion } from '../../componentes/dominio/DataTable'
import { EnlaceOficina } from '../../componentes/dominio/EnlaceOficina'
import { EquipoEnVistaRapida } from '../../componentes/dominio/EquipoEnVistaRapida'
import { TicketEnVistaRapida } from '../../componentes/dominio/ExploradorTickets'
import { IconoTipoEquipo } from '../../componentes/dominio/IconoTipoEquipo'
import { UsuarioEnVistaRapida } from '../../componentes/dominio/UsuarioEnVistaRapida'
import { ZonaBadge } from '../../componentes/dominio/ZonaBadge'
import { fechaCorta, numero, plural } from '../../dominio/formato'
import { useSesion } from '../../estado/useSesion'
import { cn } from '../../lib/cn'

const EQUIPOS_POR_PAGINA = 8

type Equipo = {
  id: string
  nombre?: string
  tipo: string
  codigo_patrimonial?: string | null
  estado?: string
  conjunto_nombre?: string | null
  responsable_id?: string | null
  responsable_nombre?: string | null
}
type Oficina = { id: string; nombre: string; total_equipos: number; total_usuarios: number }
type Comun = {
  id: string
  nombre: string
  descripcion?: string | null
  total_equipos: number
  total_usuarios: number
  tickets_total: number
  tickets_abiertos: number
  tickets_cerrados: number
  completitud_inventario: number
}
type Zona = Comun & {
  color_indice: number
  total_oficinas: number
  oficinas: Oficina[]
  categorias_frecuentes: { categoria: string; total: number }[]
  oficinas_con_mas_fallas: { id: string | null; nombre: string | null; tickets: number }[]
}
type Persona = { id: string; nombre: string; cargo?: string | null; tiene_foto?: boolean; equipos?: number }
type OficinaPerfil = Comun & {
  zona_id: string
  zona_nombre: string
  zona_color_indice: number
  usuarios: Persona[]
  equipos_uso_comun: Equipo[]
  equipos_por_usuario: { responsable_id?: string | null; responsable: string; equipos: Equipo[] }[]
  tickets_recientes: { id: string; codigo: string; asunto: string; estado: string }[]
  tendencia: { mes: string; total: number }[]
  incidencias_recurrentes: { categoria: string; equipo?: string; total: number }[]
}

function colorBarraTotalidad(valor: number): { barra: string; pill: string } {
  if (valor >= 80) {
    return {
      barra: 'bg-emerald-500 dark:bg-emerald-400',
      pill: 'bg-emerald-500/12 text-emerald-700 dark:text-emerald-300',
    }
  }
  if (valor >= 40) {
    return {
      barra: 'bg-amber-500 dark:bg-amber-400',
      pill: 'bg-amber-500/12 text-amber-800 dark:text-amber-300',
    }
  }
  return {
    barra: 'bg-rose-500 dark:bg-rose-400',
    pill: 'bg-rose-500/12 text-rose-700 dark:text-rose-300',
  }
}

/** Tarjeta interactiva de Tickets globales con desglose clicable de Abiertos y Cerrados. */
function TarjetaTicketsGlobales({
  total,
  abiertos,
  cerrados,
  campo,
  entidadId,
}: {
  total: number
  abiertos: number
  cerrados: number
  campo: 'zona_id' | 'oficina_id'
  entidadId: string
}) {
  return (
    <div className="flex flex-col justify-between gap-2.5 rounded-[var(--radius-panel)] border border-border bg-surface p-3.5 shadow-xs transition-colors hover:border-primary/40">
      <Link
        to={`/panel/tickets?vista=todos_estados&${campo}=${entidadId}`}
        className="group flex items-start justify-between gap-2"
      >
        <div className="min-w-0">
          <p className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground">Tickets globales</p>
          <p className="mt-1 text-2xl font-extrabold leading-none tabular-nums text-foreground group-hover:text-primary">
            {numero(total)}
          </p>
        </div>
        <span className="flex size-9 shrink-0 items-center justify-center rounded-xl bg-amber-500/12 text-amber-600 dark:text-amber-400">
          <Ticket size={17} aria-hidden="true" />
        </span>
      </Link>
      <div className="flex flex-wrap items-center gap-1.5 border-t border-border/60 pt-2">
        <Link
          to={`/panel/tickets?vista=abiertos&${campo}=${entidadId}`}
          className="inline-flex items-center gap-1 rounded-full border border-amber-500/35 bg-amber-500/10 px-2 py-0.5 text-[11px] font-semibold text-amber-800 transition-colors hover:bg-amber-500/20 dark:text-amber-300"
        >
          <Clock size={10} aria-hidden="true" />
          <span>Abiertos: {numero(abiertos)}</span>
        </Link>
        <Link
          to={`/panel/tickets?vista=cerrados&${campo}=${entidadId}`}
          className="inline-flex items-center gap-1 rounded-full border border-emerald-500/35 bg-emerald-500/10 px-2 py-0.5 text-[11px] font-semibold text-emerald-700 transition-colors hover:bg-emerald-500/20 dark:text-emerald-300"
        >
          <CheckCircle2 size={10} aria-hidden="true" />
          <span>Cerrados: {numero(cerrados)}</span>
        </Link>
      </div>
    </div>
  )
}

export function PerfilZona() {
  const { id } = useParams()
  const [busquedaOficina, setBusquedaOficina] = useState('')
  const datos = useQuery({
    queryKey: ['zona', id],
    queryFn: () => api.obtener<Zona>(`/zonas/${id}`),
    enabled: Boolean(id),
    retry: false,
    refetchOnMount: 'always',
    refetchInterval: 30_000,
  })

  const zona = datos.data
  const ticketsPorOficina = useMemo(() => {
    const mapa = new Map<string, number>()
    for (const item of zona?.oficinas_con_mas_fallas ?? []) {
      if (item.id) mapa.set(item.id, item.tickets)
    }
    return mapa
  }, [zona?.oficinas_con_mas_fallas])

  const oficinasFiltradas = useMemo(() => {
    const lista = zona?.oficinas ?? []
    const q = busquedaOficina.trim().toLocaleLowerCase('es')
    if (!q) return lista
    return lista.filter((o) => o.nombre.toLocaleLowerCase('es').includes(q))
  }, [zona?.oficinas, busquedaOficina])

  if (datos.isLoading) return <SkeletonPanel />
  if (!zona) return <ErrorState mensaje="No pudimos cargar la zona." alReintentar={() => void datos.refetch()} />

  const colorZona = zona.color_indice ? `var(--zona-${zona.color_indice})` : 'var(--color-primary)'
  const estiloTotalidad = colorBarraTotalidad(zona.completitud_inventario)
  const maxCat = Math.max(1, ...(zona.categorias_frecuentes.map((c) => c.total)))
  const maxFallas = Math.max(1, ...(zona.oficinas_con_mas_fallas.map((o) => o.tickets)))

  return (
    <PantallaFormulario>
      <PageHeader
        titulo="Resumen de zona"
        descripcion={zona.descripcion}
        acciones={
          <Button variante="secundario" asChild>
            <Link to="/panel/organizacion">
              <ArrowLeft size={16} aria-hidden="true" />
              Volver a zonas y oficinas
            </Link>
          </Button>
        }
        migas={[
          { texto: 'Zonas y oficinas', enlace: '/panel/organizacion' },
          { texto: zona.nombre },
        ]}
      />

      {/* Cabecera interactiva con el color de la zona + accesos directos */}
      <section
        className="overflow-hidden rounded-[var(--radius-panel)] border border-border bg-surface shadow-sm"
        style={{ borderTopWidth: '4px', borderTopColor: colorZona }}
      >
        <div
          className="flex flex-wrap items-center justify-between gap-4 px-5 py-4"
          style={{ backgroundColor: `color-mix(in srgb, ${colorZona} 10%, transparent)` }}
        >
          <div className="flex min-w-0 items-center gap-3.5">
            <span
              className="flex size-12 shrink-0 items-center justify-center rounded-2xl shadow-xs"
              style={{
                backgroundColor: `color-mix(in srgb, ${colorZona} 18%, var(--color-surface))`,
                color: colorZona,
              }}
            >
              <MapPin size={24} aria-hidden="true" />
            </span>
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="truncate text-xl font-extrabold text-foreground">{zona.nombre}</h2>
                <ZonaBadge id={zona.id} nombre={zona.nombre} colorIndice={zona.color_indice} />
              </div>
              {zona.descripcion ? (
                <p className="mt-0.5 text-xs text-muted-foreground">{zona.descripcion}</p>
              ) : (
                <p className="mt-0.5 text-xs text-muted-foreground">
                  Pulsa cualquier tarjeta para abrir directamente sus oficinas, personas, equipos o tickets.
                </p>
              )}
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <Button variante="secundario" tamano="sm" asChild>
              <Link to={`/panel/equipos?zona_id=${zona.id}`}>
                <Monitor size={14} aria-hidden="true" />
                Ver inventario
              </Link>
            </Button>
            <Button variante="secundario" tamano="sm" asChild>
              <Link to={`/panel/tickets?vista=todos_estados&zona_id=${zona.id}`}>
                <Ticket size={14} aria-hidden="true" />
                Ver tickets
              </Link>
            </Button>
          </div>
        </div>

        {/* 4 paneles KPI interactivos: Oficinas, Personas, Equipos y Tickets globales (Abiertos + Cerrados) */}
        <div className="grid grid-cols-1 gap-3 border-t border-border/70 bg-surface-2/30 p-4 sm:grid-cols-2 xl:grid-cols-4">
          <a
            href="#zona-oficinas"
            className="group flex flex-col justify-between gap-2 rounded-[var(--radius-panel)] border border-border bg-surface p-3.5 shadow-xs transition-colors hover:border-primary/40"
          >
            <div className="flex items-start justify-between gap-2">
              <div>
                <p className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground">Oficinas</p>
                <p className="mt-1 text-2xl font-extrabold leading-none tabular-nums text-foreground group-hover:text-primary">
                  {numero(zona.total_oficinas)}
                </p>
              </div>
              <span className="flex size-9 shrink-0 items-center justify-center rounded-xl bg-primary/10 text-primary">
                <Building2 size={17} aria-hidden="true" />
              </span>
            </div>
            <p className="flex items-center justify-between border-t border-border/60 pt-2 text-[11px] font-medium text-muted-foreground group-hover:text-primary">
              <span>Ver oficinas debajo</span>
              <ChevronRight size={13} aria-hidden="true" />
            </p>
          </a>

          <Link
            to={`/panel/usuarios?zona_id=${zona.id}`}
            className="group flex flex-col justify-between gap-2 rounded-[var(--radius-panel)] border border-border bg-surface p-3.5 shadow-xs transition-colors hover:border-primary/40"
          >
            <div className="flex items-start justify-between gap-2">
              <div>
                <p className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground">Personas</p>
                <p className="mt-1 text-2xl font-extrabold leading-none tabular-nums text-foreground group-hover:text-primary">
                  {numero(zona.total_usuarios)}
                </p>
              </div>
              <span className="flex size-9 shrink-0 items-center justify-center rounded-xl bg-violet-500/12 text-violet-600 dark:text-violet-400">
                <Users size={17} aria-hidden="true" />
              </span>
            </div>
            <p className="flex items-center justify-between border-t border-border/60 pt-2 text-[11px] font-medium text-muted-foreground group-hover:text-primary">
              <span>Ver directorio de la zona</span>
              <ChevronRight size={13} aria-hidden="true" />
            </p>
          </Link>

          <Link
            to={`/panel/equipos?zona_id=${zona.id}`}
            className="group flex flex-col justify-between gap-2 rounded-[var(--radius-panel)] border border-border bg-surface p-3.5 shadow-xs transition-colors hover:border-primary/40"
          >
            <div className="flex items-start justify-between gap-2">
              <div>
                <p className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground">Equipos</p>
                <p className="mt-1 text-2xl font-extrabold leading-none tabular-nums text-foreground group-hover:text-primary">
                  {numero(zona.total_equipos)}
                </p>
              </div>
              <span className="flex size-9 shrink-0 items-center justify-center rounded-xl bg-cyan-500/12 text-cyan-600 dark:text-cyan-400">
                <Monitor size={17} aria-hidden="true" />
              </span>
            </div>
            <p className="flex items-center justify-between border-t border-border/60 pt-2 text-[11px] font-medium text-muted-foreground group-hover:text-primary">
              <span>Abrir inventario filtrado</span>
              <ChevronRight size={13} aria-hidden="true" />
            </p>
          </Link>

          <TarjetaTicketsGlobales
            total={zona.tickets_total}
            abiertos={zona.tickets_abiertos}
            cerrados={zona.tickets_cerrados}
            campo="zona_id"
            entidadId={zona.id}
          />
        </div>
      </section>

      {/* Totalidad del inventario interactiva */}
      <Link
        to={`/panel/calidad?zona_id=${zona.id}`}
        className="group flex flex-col gap-2 rounded-[var(--radius-panel)] border border-border bg-surface px-4 py-3.5 shadow-xs transition-colors hover:border-primary/40"
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="inline-flex items-center gap-2 text-sm font-bold text-foreground">
            <ShieldCheck size={16} className="text-primary" aria-hidden="true" />
            <span>Totalidad del inventario en esta zona</span>
          </span>
          <div className="flex items-center gap-2">
            <span className={`rounded-full px-2.5 py-0.5 text-xs font-extrabold tabular-nums ${estiloTotalidad.pill}`}>
              {Math.round(zona.completitud_inventario)}%
            </span>
            <span className="inline-flex items-center gap-1 text-xs font-semibold text-primary group-hover:underline">
              <span>Ver calidad</span>
              <ArrowRight size={12} aria-hidden="true" />
            </span>
          </div>
        </div>
        <div className="h-2 w-full overflow-hidden rounded-full bg-muted">
          <div
            className={`h-full rounded-full transition-all ${estiloTotalidad.barra}`}
            style={{ width: `${Math.min(100, Math.max(0, zona.completitud_inventario))}%` }}
          />
        </div>
      </Link>

      {/* Panel de oficinas interactivo */}
      <Panel
        id="zona-oficinas"
        titulo="Oficinas de la zona"
        descripcion={`${plural(zona.oficinas.length, 'oficina')} registrada${zona.oficinas.length === 1 ? '' : 's'}. Pulsa cualquiera para ver sus personas, equipos y tickets.`}
      >
        {zona.oficinas.length > 5 ? (
          <div className="mb-3">
            <SearchInput
              etiqueta="Filtrar oficinas de esta zona"
              placeholder="Escribe el nombre de la oficina…"
              valor={busquedaOficina}
              alCambiar={setBusquedaOficina}
            />
          </div>
        ) : null}

        {zona.oficinas.length === 0 ? (
          <Vacio texto="Esta zona todavía no tiene oficinas." />
        ) : oficinasFiltradas.length === 0 ? (
          <Vacio texto={`Ninguna oficina coincide con «${busquedaOficina.trim()}».`} />
        ) : (
          <ListaPaginada key={`${id}-${busquedaOficina}`} items={oficinasFiltradas} porPagina={15}>
            {(items) => (
              <ul className="divide-y divide-border/70">
                {items.map((oficina) => {
                  const ticketsOf = ticketsPorOficina.get(oficina.id) ?? 0
                  return (
                    <li
                      key={oficina.id}
                      className="group flex flex-wrap items-center justify-between gap-2.5 rounded-lg px-2 py-2.5 transition-colors hover:bg-primary/5"
                    >
                      <div className="flex min-w-0 flex-1 items-center gap-2.5">
                        <span
                          className="flex size-7 shrink-0 items-center justify-center rounded-lg"
                          style={{
                            backgroundColor: `color-mix(in srgb, ${colorZona} 14%, transparent)`,
                            color: colorZona,
                          }}
                        >
                          <Building2 size={14} aria-hidden="true" />
                        </span>
                        <EnlaceOficina id={oficina.id} nombre={oficina.nombre} zonaId={zona.id} colorIndice={zona.color_indice} />
                      </div>
                      <div className="flex flex-wrap items-center gap-1.5 text-xs">
                        <span className="inline-flex items-center gap-1 rounded-full border border-border/70 bg-surface-2/80 px-2 py-0.5 font-medium text-muted-foreground tabular-nums">
                          <Users size={11} className="text-violet-600 dark:text-violet-400" aria-hidden="true" />
                          <span>{plural(oficina.total_usuarios, 'persona')}</span>
                        </span>
                        <span className="inline-flex items-center gap-1 rounded-full border border-border/70 bg-surface-2/80 px-2 py-0.5 font-medium text-muted-foreground tabular-nums">
                          <Monitor size={11} className="text-cyan-600 dark:text-cyan-400" aria-hidden="true" />
                          <span>{plural(oficina.total_equipos, 'equipo')}</span>
                        </span>
                        {ticketsOf > 0 ? (
                          <Link
                            to={`/panel/tickets?vista=todos_estados&oficina_id=${oficina.id}`}
                            className="inline-flex items-center gap-1 rounded-full border border-amber-500/35 bg-amber-500/10 px-2 py-0.5 font-semibold text-amber-800 transition-colors hover:bg-amber-500/20 dark:text-amber-300"
                          >
                            <Ticket size={11} aria-hidden="true" />
                            <span>{plural(ticketsOf, 'ticket')}</span>
                          </Link>
                        ) : null}
                        <ChevronRight size={14} className="text-muted-foreground/60 transition-transform group-hover:translate-x-0.5 group-hover:text-primary" aria-hidden="true" />
                      </div>
                    </li>
                  )
                })}
              </ul>
            )}
          </ListaPaginada>
        )}
      </Panel>

      {/* Análisis de incidencias en la zona */}
      <div className="grid items-stretch gap-4 lg:grid-cols-2">
        <Panel titulo="Categorías frecuentes" descripcion="Motivos de reporte más comunes registrados en esta zona.">
          {zona.categorias_frecuentes.length === 0 ? (
            <Vacio texto="Sin incidencias registradas en esta zona." />
          ) : (
            <ListaPaginada key={id} items={zona.categorias_frecuentes} porPagina={6}>
              {(items) => (
                <ul className="flex flex-col gap-2.5">
                  {items.map((c) => (
                    <li key={c.categoria} className="space-y-1">
                      <div className="flex items-center justify-between gap-2 text-sm">
                        <span className="inline-flex min-w-0 items-center gap-2 font-medium text-foreground">
                          <Tag size={13} className="shrink-0 text-primary" aria-hidden="true" />
                          <span className="truncate">{c.categoria}</span>
                        </span>
                        <span className="shrink-0 rounded-full bg-surface-2 px-2 py-0.5 text-xs font-bold tabular-nums text-foreground">
                          {plural(c.total, 'ticket')}
                        </span>
                      </div>
                      <div className="h-1.5 overflow-hidden rounded-full bg-muted">
                        <div className="h-full rounded-full bg-primary" style={{ width: `${Math.round((100 * c.total) / maxCat)}%` }} />
                      </div>
                    </li>
                  ))}
                </ul>
              )}
            </ListaPaginada>
          )}
        </Panel>

        <Panel titulo="Oficinas con más incidencias" descripcion="Total de tickets registrados por oficina, de mayor a menor.">
          {zona.oficinas_con_mas_fallas.length === 0 ? (
            <Vacio texto="No hay incidencias registradas en las oficinas de esta zona." />
          ) : (
            <ListaPaginada key={id} items={zona.oficinas_con_mas_fallas} porPagina={6}>
              {(items) => (
                <ul className="flex flex-col gap-2.5">
                  {items.map((e, i) => (
                    <li key={e.id || i} className="space-y-1">
                      <div className="flex items-center justify-between gap-2 text-sm">
                        <span className="inline-flex min-w-0 items-center gap-2">
                          <AlertTriangle size={13} className="shrink-0 text-amber-600 dark:text-amber-400" aria-hidden="true" />
                          {e.id ? (
                            <Link className="truncate font-medium text-primary-strong hover:underline" to={`/panel/oficinas/${e.id}`}>
                              {e.nombre || 'Ver oficina'}
                            </Link>
                          ) : (
                            <span className="truncate font-medium">{e.nombre || 'Oficina sin identificar'}</span>
                          )}
                        </span>
                        <span className="shrink-0 rounded-full bg-amber-500/12 px-2 py-0.5 text-xs font-bold tabular-nums text-amber-800 dark:text-amber-300">
                          {plural(e.tickets, 'ticket')}
                        </span>
                      </div>
                      <div className="h-1.5 overflow-hidden rounded-full bg-muted">
                        <div className="h-full rounded-full bg-amber-500" style={{ width: `${Math.round((100 * e.tickets) / maxFallas)}%` }} />
                      </div>
                    </li>
                  ))}
                </ul>
              )}
            </ListaPaginada>
          )}
        </Panel>
      </div>
    </PantallaFormulario>
  )
}

export function PerfilOficina() {
  const sesion = useSesion()
  const { id } = useParams()
  const datos = useQuery({
    queryKey: ['oficina', id],
    queryFn: () => api.obtener<OficinaPerfil>(`/oficinas/${id}`),
    enabled: Boolean(id),
    retry: false,
    refetchOnMount: 'always',
    refetchInterval: 30_000,
  })
  const [pestana, setPestana] = useState<'personas' | 'asignados' | 'comun'>('personas')
  const [busquedaPersonas, setBusquedaPersonas] = useState('')
  const [busquedaAsignados, setBusquedaAsignados] = useState('')
  const [paginaComun, setPaginaComun] = useState(1)

  // Explorador integrado de tickets de esta oficina (con filtros y vista rápida en panel lateral)
  const [filtroTickets, setFiltroTickets] = useState<'todos_estados' | 'abiertos' | 'cerrados'>('todos_estados')
  const [busquedaTickets, setBusquedaTickets] = useState('')
  const [paginaTickets, setPaginaTickets] = useState(1)
  const [ticketRapidoId, setTicketRapidoId] = useState<string | undefined>(undefined)
  const [usuarioRapidoId, setUsuarioRapidoId] = useState<string | undefined>(undefined)
  const [equipoRapidoId, setEquipoRapidoId] = useState<string | undefined>(undefined)

  const ticketsOficina = useTickets(
    {
      oficina_id: id,
      vista: filtroTickets,
      texto: busquedaTickets.trim() || undefined,
      pagina: paginaTickets,
      por_pagina: 6,
    },
    Boolean(id),
  )

  const oficina = datos.data

  const fotoPorPersona = useMemo(() => {
    const mapa = new Map<string, boolean>()
    for (const u of oficina?.usuarios ?? []) {
      if (u.tiene_foto) mapa.set(u.id, true)
    }
    return mapa
  }, [oficina?.usuarios])

  const personasFiltradas = useMemo(() => {
    const lista = oficina?.usuarios ?? []
    const q = busquedaPersonas.trim().toLocaleLowerCase('es')
    if (!q) return lista
    return lista.filter((p) => `${p.nombre} ${p.cargo ?? ''}`.toLocaleLowerCase('es').includes(q))
  }, [oficina?.usuarios, busquedaPersonas])

  const gruposAsignadosFiltrados = useMemo(() => {
    const lista = oficina?.equipos_por_usuario ?? []
    const q = busquedaAsignados.trim().toLocaleLowerCase('es')
    const filtrados = !q
      ? [...lista]
      : lista.filter(
          (g) =>
            g.responsable.toLocaleLowerCase('es').includes(q) ||
            g.equipos.some((e) => `${e.nombre ?? ''} ${e.tipo} ${e.conjunto_nombre ?? ''}`.toLocaleLowerCase('es').includes(q)),
        )

    const claveOrden = (equipos: Equipo[]) => {
      let minNum = Number.POSITIVE_INFINITY
      let etiqueta = ''
      for (const eq of equipos) {
        const ref = (eq.conjunto_nombre || eq.nombre || '').trim()
        if (!ref) continue
        const match = ref.match(/\d+/)
        if (match) {
          const n = Number.parseInt(match[0], 10)
          if (n < minNum) {
            minNum = n
            etiqueta = ref
          }
        } else if (!etiqueta) {
          etiqueta = ref
        }
      }
      return { minNum, etiqueta }
    }

    return filtrados.sort((a, b) => {
      const oa = claveOrden(a.equipos)
      const ob = claveOrden(b.equipos)
      if (oa.minNum !== ob.minNum) return oa.minNum - ob.minNum
      if (oa.etiqueta && ob.etiqueta) {
        const cmpEt = oa.etiqueta.localeCompare(ob.etiqueta, 'es', { numeric: true, sensitivity: 'base' })
        if (cmpEt !== 0) return cmpEt
      }
      return a.responsable.localeCompare(b.responsable, 'es', { numeric: true, sensitivity: 'base' })
    })
  }, [oficina?.equipos_por_usuario, busquedaAsignados])

  const equiposUsoComunOrdenados = useMemo(() => {
    const lista = oficina?.equipos_uso_comun ?? []
    return [...lista].sort((a, b) => {
      const na = (a.conjunto_nombre || a.nombre || a.tipo || '').trim()
      const nb = (b.conjunto_nombre || b.nombre || b.tipo || '').trim()
      return na.localeCompare(nb, 'es', { numeric: true, sensitivity: 'base' })
    })
  }, [oficina?.equipos_uso_comun])

  if (datos.isLoading) return <SkeletonPanel />
  if (!oficina) return <ErrorState mensaje="No pudimos cargar la oficina." alReintentar={() => void datos.refetch()} />

  const colorZona = oficina.zona_color_indice ? `var(--zona-${oficina.zona_color_indice})` : 'var(--color-primary)'
  const estiloTotalidad = colorBarraTotalidad(oficina.completitud_inventario)
  const totalPaginasComun = Math.max(1, Math.ceil(equiposUsoComunOrdenados.length / EQUIPOS_POR_PAGINA))
  const paginaComunNumero = Math.min(paginaComun, totalPaginasComun)
  const equiposComunPagina = equiposUsoComunOrdenados.slice(
    (paginaComunNumero - 1) * EQUIPOS_POR_PAGINA,
    paginaComunNumero * EQUIPOS_POR_PAGINA,
  )

  const equiposPorResponsable = new Map<string, number>()
  for (const grupo of oficina.equipos_por_usuario) {
    const clave = grupo.responsable_id ?? `nombre:${grupo.responsable}`
    equiposPorResponsable.set(clave, grupo.equipos.length)
  }
  const equiposDe = (persona: Persona) =>
    equiposPorResponsable.get(persona.id) ?? equiposPorResponsable.get(`nombre:${persona.nombre}`) ?? 0
  const usoComun = oficina.equipos_uso_comun.length
  const asignados = Math.max(0, oficina.total_equipos - usoComun)
  const sinEquipos = oficina.usuarios.filter((persona) => equiposDe(persona) === 0).length
  const maxTendencia = Math.max(1, ...oficina.tendencia.map((t) => t.total))
  const totalTendencia30 = oficina.tendencia.reduce((acc, t) => acc + t.total, 0)
  const maxRecurrente = Math.max(1, ...oficina.incidencias_recurrentes.map((r) => r.total))
  const listaTickets = ticketsOficina.data?.items ?? []
  const totalTicketsFiltrados = ticketsOficina.data?.total ?? 0
  const totalPaginasTickets = ticketsOficina.data?.total_paginas ?? 1

  return (
    <PantallaFormulario>
      <PageHeader
        titulo="Ficha de la oficina"
        descripcion={oficina.descripcion}
        acciones={
          <Button variante="secundario" asChild>
            <Link to={`/panel/zonas/${oficina.zona_id}`}>
              <ArrowLeft size={16} aria-hidden="true" />
              Volver a {oficina.zona_nombre}
            </Link>
          </Button>
        }
        migas={[
          { texto: 'Zonas y oficinas', enlace: '/panel/organizacion' },
          { texto: oficina.zona_nombre, enlace: `/panel/zonas/${oficina.zona_id}` },
          { texto: oficina.nombre },
        ]}
      />

      {/* Cabecera interactiva de la oficina con los 4 KPIs (incluyendo Tickets globales + Abiertos/Cerrados) */}
      <section
        className="overflow-hidden rounded-[var(--radius-panel)] border border-border bg-surface shadow-sm"
        style={{ borderTopWidth: '4px', borderTopColor: colorZona }}
      >
        <div
          className="flex flex-wrap items-center justify-between gap-4 px-5 py-4"
          style={{ backgroundColor: `color-mix(in srgb, ${colorZona} 10%, transparent)` }}
        >
          <div className="flex min-w-0 items-center gap-3.5">
            <span
              className="flex size-12 shrink-0 items-center justify-center rounded-2xl shadow-xs"
              style={{
                backgroundColor: `color-mix(in srgb, ${colorZona} 18%, var(--color-surface))`,
                color: colorZona,
              }}
            >
              <Building2 size={24} aria-hidden="true" />
            </span>
            <div className="min-w-0">
              <h2 className="truncate text-xl font-extrabold text-foreground">{oficina.nombre}</h2>
              <div className="mt-1 flex flex-wrap items-center gap-2">
                <ZonaBadge id={oficina.zona_id} nombre={oficina.zona_nombre} colorIndice={oficina.zona_color_indice} />
                {/(otic|tecnolog[ií]as?\s+de\s+la\s+informaci[oó]n|soporte\s+ti|inform[aá]tica)/i.test(oficina.nombre) ? (
                  <span className="inline-flex items-center gap-1 rounded-full border border-indigo-500/35 bg-indigo-500/12 px-2.5 py-0.5 text-[11px] font-bold text-indigo-700 dark:border-indigo-400/40 dark:bg-indigo-500/20 dark:text-indigo-200">
                    <Wrench size={11} aria-hidden="true" />
                    <span>Oficina de soporte TI</span>
                  </span>
                ) : null}
                {oficina.descripcion ? <span className="text-xs text-muted-foreground">{oficina.descripcion}</span> : null}
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <Button variante="secundario" tamano="sm" asChild>
              <Link to={`/panel/equipos?oficina_id=${oficina.id}`}>
                <Monitor size={14} aria-hidden="true" />
                Ver equipos
              </Link>
            </Button>
            <Button variante="secundario" tamano="sm" asChild>
              <Link to={`/panel/tickets?vista=todos_estados&oficina_id=${oficina.id}`}>
                <Ticket size={14} aria-hidden="true" />
                Ver tickets
              </Link>
            </Button>
          </div>
        </div>

        <div className="grid grid-cols-1 gap-3 border-t border-border/70 bg-surface-2/30 p-4 sm:grid-cols-2 xl:grid-cols-4">
          <button
            type="button"
            onClick={() => setPestana('personas')}
            className="group flex flex-col justify-between gap-2 rounded-[var(--radius-panel)] border border-border bg-surface p-3.5 text-left shadow-xs transition-colors hover:border-primary/40"
          >
            <div className="flex items-start justify-between gap-2">
              <div>
                <p className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground">Personas</p>
                <p className="mt-1 text-2xl font-extrabold leading-none tabular-nums text-foreground group-hover:text-primary">
                  {numero(oficina.total_usuarios)}
                </p>
              </div>
              <span className="flex size-9 shrink-0 items-center justify-center rounded-xl bg-violet-500/12 text-violet-600 dark:text-violet-400">
                <Users size={17} aria-hidden="true" />
              </span>
            </div>
            <p className="border-t border-border/60 pt-2 text-[11px] text-muted-foreground">
              {sinEquipos > 0 ? `${plural(sinEquipos, 'persona')} sin equipo` : 'Todas con equipo asignado'}
            </p>
          </button>

          <Link
            to={`/panel/equipos?oficina_id=${oficina.id}`}
            className="group flex flex-col justify-between gap-2 rounded-[var(--radius-panel)] border border-border bg-surface p-3.5 shadow-xs transition-colors hover:border-primary/40"
          >
            <div className="flex items-start justify-between gap-2">
              <div>
                <p className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground">Equipos</p>
                <p className="mt-1 text-2xl font-extrabold leading-none tabular-nums text-foreground group-hover:text-primary">
                  {numero(oficina.total_equipos)}
                </p>
              </div>
              <span className="flex size-9 shrink-0 items-center justify-center rounded-xl bg-cyan-500/12 text-cyan-600 dark:text-cyan-400">
                <Monitor size={17} aria-hidden="true" />
              </span>
            </div>
            <p className="border-t border-border/60 pt-2 text-[11px] text-muted-foreground">
              {numero(asignados)} asignados · {numero(usoComun)} uso común
            </p>
          </Link>

          <TarjetaTicketsGlobales
            total={oficina.tickets_total}
            abiertos={oficina.tickets_abiertos}
            cerrados={oficina.tickets_cerrados}
            campo="oficina_id"
            entidadId={oficina.id}
          />

          <Link
            to={`/panel/calidad?oficina_id=${oficina.id}`}
            className="group flex flex-col justify-between gap-2 rounded-[var(--radius-panel)] border border-border bg-surface p-3.5 shadow-xs transition-colors hover:border-primary/40"
          >
            <div className="flex items-start justify-between gap-2">
              <div>
                <p className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground">Totalidad</p>
                <p className="mt-1 text-2xl font-extrabold leading-none tabular-nums text-foreground group-hover:text-primary">
                  {Math.round(oficina.completitud_inventario)}%
                </p>
              </div>
              <span className="flex size-9 shrink-0 items-center justify-center rounded-xl bg-primary/10 text-primary">
                <ShieldCheck size={17} aria-hidden="true" />
              </span>
            </div>
            <div className="space-y-1 border-t border-border/60 pt-2">
              <div className="h-1.5 w-full overflow-hidden rounded-full bg-muted">
                <div
                  className={`h-full rounded-full ${estiloTotalidad.barra}`}
                  style={{ width: `${Math.min(100, Math.max(0, oficina.completitud_inventario))}%` }}
                />
              </div>
            </div>
          </Link>
        </div>
      </section>

      {/* Pestañas segmentadas modernas con iconos para Personas, Equipos asignados y Uso común */}
      <div className="space-y-3">
        <div
          role="tablist"
          aria-label="Recursos de la oficina"
          className="inline-flex flex-wrap items-center gap-1.5 rounded-[var(--radius-panel)] border border-border bg-surface-2/60 p-1.5"
        >
          {(
            [
              { id: 'personas' as const, label: 'Personas', count: oficina.usuarios.length, icono: Users },
              { id: 'asignados' as const, label: 'Equipos asignados', count: asignados, icono: UserCheck },
              { id: 'comun' as const, label: 'Uso común', count: usoComun, icono: Building2 },
            ] as const
          ).map(({ id: tabId, label, count, icono: Icono }) => {
            const activo = pestana === tabId
            return (
              <button
                key={tabId}
                type="button"
                role="tab"
                aria-selected={activo}
                onClick={() => setPestana(tabId)}
                className={cn(
                  'inline-flex items-center gap-2 rounded-[var(--radius-control)] px-3.5 py-2 text-xs font-bold transition-all',
                  activo
                    ? 'bg-primary text-primary-foreground shadow-xs'
                    : 'text-muted-foreground hover:bg-surface hover:text-foreground',
                )}
              >
                <Icono size={14} aria-hidden="true" />
                <span>{label}</span>
                <span
                  className={cn(
                    'rounded-full px-1.5 py-0.5 text-[11px] font-bold tabular-nums',
                    activo ? 'bg-white/20 text-primary-foreground' : 'bg-surface text-foreground',
                  )}
                >
                  {numero(count)}
                </span>
              </button>
            )
          })}
        </div>

        {pestana === 'personas' ? (
          <Panel
            titulo={
              <span className="flex items-center gap-2">
                <Users size={18} className="text-violet-600 dark:text-violet-400" aria-hidden="true" />
                <span>Personas de la oficina</span>
              </span>
            }
            descripcion={
              sinEquipos > 0
                ? `${plural(oficina.usuarios.length, 'persona')} · ${plural(sinEquipos, 'persona')} sin equipo asignado.`
                : `${plural(oficina.usuarios.length, 'persona')} · Todas tienen al menos un equipo asignado.`
            }
          >
            {oficina.usuarios.length > 5 ? (
              <div className="mb-3 space-y-1.5">
                <SearchInput
                  etiqueta="Buscar persona en esta oficina"
                  placeholder="Nombre o cargo…"
                  valor={busquedaPersonas}
                  alCambiar={setBusquedaPersonas}
                />
                {busquedaPersonas.trim() ? (
                  <p className="text-[11px] text-muted-foreground">
                    Mostrando <strong className="text-foreground">{numero(personasFiltradas.length)}</strong> de {numero(oficina.usuarios.length)} personas
                  </p>
                ) : null}
              </div>
            ) : null}

            {oficina.usuarios.length === 0 ? (
              <Vacio texto="No hay personas asignadas a esta oficina." />
            ) : personasFiltradas.length === 0 ? (
              <Vacio texto={`Ninguna persona coincide con «${busquedaPersonas.trim()}».`} />
            ) : (
              <ListaPaginada key={`${id}-${busquedaPersonas}`} items={personasFiltradas} porPagina={8}>
                {(items) => (
                  <ul className="grid grid-cols-1 gap-2.5 md:grid-cols-2">
                    {items.map((persona) => {
                      const contenido = (
                        <div className="group flex items-center gap-3 rounded-[var(--radius-control)] border border-border/80 bg-surface-2/40 px-3.5 py-3 text-left transition-colors hover:border-primary/40 hover:bg-primary/5">
                          <AvatarTecnico id={persona.id} nombre={persona.nombre} tieneFoto={persona.tiene_foto} tamano="sm" />
                          <div className="min-w-0 flex-1">
                            <p className="truncate text-sm font-bold text-foreground group-hover:text-primary" title={persona.nombre}>
                              {persona.nombre}
                            </p>
                            <p className="mt-0.5 flex items-center gap-1.5 truncate text-xs text-muted-foreground" title={persona.cargo || 'Sin cargo registrado'}>
                              <Briefcase size={11} className="shrink-0 text-primary/70" aria-hidden="true" />
                              <span className="truncate">{persona.cargo?.trim() || 'Sin cargo registrado'}</span>
                            </p>
                          </div>
                          {sesion.puede('usuarios.ver') ? (
                            <ChevronRight size={15} className="shrink-0 text-muted-foreground/60 transition-transform group-hover:translate-x-0.5 group-hover:text-primary" aria-hidden="true" />
                          ) : null}
                        </div>
                      )
                      return (
                        <li key={persona.id}>
                          {sesion.puede('usuarios.ver') ? (
                            <button
                              type="button"
                              onClick={() => setUsuarioRapidoId(persona.id)}
                              className="block w-full text-left"
                            >
                              {contenido}
                            </button>
                          ) : (
                            contenido
                          )}
                        </li>
                      )
                    })}
                  </ul>
                )}
              </ListaPaginada>
            )}
          </Panel>
        ) : null}

        {pestana === 'asignados' ? (
          <Panel
            titulo={
              <span className="flex items-center gap-2">
                <UserCheck size={18} className="text-primary" aria-hidden="true" />
                <span>Equipos asignados por responsable</span>
              </span>
            }
            descripcion="Cada tarjeta agrupa todos los equipos que tiene a cargo una persona en esta oficina."
          >
            {oficina.equipos_por_usuario.length > 4 ? (
              <div className="mb-3">
                <SearchInput
                  etiqueta="Buscar responsable o equipo"
                  placeholder="Nombre del responsable, equipo o tipo…"
                  valor={busquedaAsignados}
                  alCambiar={setBusquedaAsignados}
                />
              </div>
            ) : null}

            {oficina.equipos_por_usuario.length === 0 ? (
              <Vacio texto="Ningún equipo de esta oficina tiene responsable asignado." />
            ) : gruposAsignadosFiltrados.length === 0 ? (
              <Vacio texto={`Ningún responsable o equipo coincide con «${busquedaAsignados.trim()}».`} />
            ) : (
              <ListaPaginada key={`${id}-${busquedaAsignados}`} porPagina={5} items={gruposAsignadosFiltrados}>
                {(items) => (
                  <ul className="flex flex-col gap-3">
                    {items.map((grupo) => {
                      const cuenta = grupo.equipos.length
                      const responsableId =
                        grupo.responsable_id ?? grupo.equipos.find((equipo) => equipo.responsable_id)?.responsable_id
                      const sinCuenta = equipoDe(grupo.equipos) && !responsableId
                      const tieneFoto = responsableId ? fotoPorPersona.get(responsableId) : false
                      return (
                        <li
                          key={grupo.responsable_id ?? grupo.responsable}
                          className="overflow-hidden rounded-[var(--radius-panel)] border border-border bg-surface shadow-xs"
                        >
                          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border/70 bg-surface-2/60 px-3.5 py-2.5">
                            <div className="flex min-w-0 items-center gap-2.5">
                              {responsableId ? (
                                <AvatarTecnico id={responsableId} nombre={grupo.responsable} tieneFoto={tieneFoto} tamano="sm" />
                              ) : (
                                <span className="flex size-7 shrink-0 items-center justify-center rounded-full bg-amber-500/15 text-amber-700 dark:text-amber-300">
                                  <Users size={13} aria-hidden="true" />
                                </span>
                              )}
                              {responsableId && sesion.puede('usuarios.ver') ? (
                                <button
                                  type="button"
                                  onClick={() => setUsuarioRapidoId(responsableId)}
                                  className="truncate text-left text-sm font-bold text-primary-strong hover:underline"
                                  title={grupo.responsable}
                                >
                                  {grupo.responsable}
                                </button>
                              ) : (
                                <span className="truncate text-sm font-bold text-foreground" title={grupo.responsable}>
                                  {grupo.responsable}
                                </span>
                              )}
                              {sinCuenta ? (
                                <span className="rounded-full border border-amber-500/35 bg-amber-500/12 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-amber-800 dark:text-amber-300">
                                  Sin cuenta vinculada
                                </span>
                              ) : null}
                            </div>
                            <span className="inline-flex shrink-0 items-center gap-1 rounded-full border border-cyan-500/30 bg-cyan-500/10 px-2.5 py-0.5 text-xs font-semibold text-cyan-800 dark:text-cyan-200">
                              <Monitor size={11} aria-hidden="true" />
                              <span>{plural(cuenta, 'equipo')}</span>
                            </span>
                          </div>
                          <div className="p-3.5">
                            <EquiposAgrupadosPorConjunto equipos={grupo.equipos} alAbrirEquipo={setEquipoRapidoId} />
                          </div>
                        </li>
                      )
                    })}
                  </ul>
                )}
              </ListaPaginada>
            )}
          </Panel>
        ) : null}

        {pestana === 'comun' ? (
          <Panel
            titulo={
              <span className="flex items-center gap-2">
                <Building2 size={18} className="text-cyan-600 dark:text-cyan-400" aria-hidden="true" />
                <span>Equipos de uso común</span>
              </span>
            }
            descripcion="Equipos compartidos por toda la oficina, sin persona asignada."
          >
            {oficina.equipos_uso_comun.length === 0 ? (
              <Vacio texto="Todos los equipos de esta oficina tienen responsable asignado." />
            ) : (
              <ul className="grid grid-cols-1 gap-2.5 md:grid-cols-2">
                {equiposComunPagina.map((equipo) => (
                  <li key={equipo.id}>
                    <TarjetaEquipoOficina equipo={equipo} mostrarConjunto alAbrirEquipo={setEquipoRapidoId} />
                  </li>
                ))}
              </ul>
            )}
            {totalPaginasComun > 1 ? (
              <div className="mt-2 border-t border-border/70 pt-3">
                <Paginacion
                  pagina={paginaComunNumero}
                  totalPaginas={totalPaginasComun}
                  total={oficina.equipos_uso_comun.length}
                  porPagina={EQUIPOS_POR_PAGINA}
                  alCambiar={setPaginaComun}
                />
              </div>
            ) : null}
          </Panel>
        ) : null}
      </div>

      {/* Tickets de la oficina (filtrable, acotado y con vista rápida) + Tendencia + Incidencias recurrentes */}
      <div className="grid items-start gap-4 xl:grid-cols-[minmax(0,2fr)_minmax(300px,1fr)]">
        <Panel
          titulo={
            <span className="flex items-center gap-2">
              <Ticket size={18} className="text-amber-600 dark:text-amber-400" aria-hidden="true" />
              <span>Tickets de la oficina</span>
            </span>
          }
          descripcion="Filtra y consulta los tickets directamente aquí o abre el módulo oficial de Tickets."
          acciones={
            <Button asChild variante="secundario" tamano="sm">
              <Link to={`/panel/tickets?vista=${filtroTickets}&oficina_id=${oficina.id}`}>
                <span>Abrir en Tickets</span>
                <ExternalLink size={13} aria-hidden="true" />
              </Link>
            </Button>
          }
        >
          {/* Barra de filtros integrada: pastillas de estado + buscador */}
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2.5 rounded-[var(--radius-control)] border border-border/70 bg-surface-2/50 p-2.5">
            <div className="flex flex-wrap items-center gap-1.5">
              {(
                [
                  { id: 'todos_estados' as const, label: 'Todos', count: oficina.tickets_total, icono: Ticket },
                  { id: 'abiertos' as const, label: 'Abiertos', count: oficina.tickets_abiertos, icono: Clock },
                  { id: 'cerrados' as const, label: 'Cerrados', count: oficina.tickets_cerrados, icono: CheckCircle2 },
                ] as const
              ).map(({ id: vistaId, label, count, icono: Icono }) => {
                const activa = filtroTickets === vistaId
                return (
                  <button
                    key={vistaId}
                    type="button"
                    aria-pressed={activa}
                    onClick={() => {
                      setFiltroTickets(vistaId)
                      setPaginaTickets(1)
                    }}
                    className={cn(
                      'inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs font-semibold transition-colors',
                      activa
                        ? 'border-primary bg-primary text-primary-foreground shadow-xs'
                        : 'border-border bg-surface text-foreground hover:border-primary/40',
                    )}
                  >
                    <Icono size={11} aria-hidden="true" />
                    <span>{label}</span>
                    <span className={cn('tabular-nums', activa ? 'opacity-90' : 'text-muted-foreground')}>
                      ({numero(count)})
                    </span>
                  </button>
                )
              })}
            </div>
            <div className="w-full sm:w-56">
              <SearchInput
                etiqueta="Buscar ticket de la oficina"
                placeholder="Código o asunto…"
                valor={busquedaTickets}
                alCambiar={(v) => {
                  setBusquedaTickets(v)
                  setPaginaTickets(1)
                }}
              />
            </div>
          </div>

          {ticketsOficina.isLoading ? (
            <SkeletonPanel filas={3} />
          ) : ticketsOficina.isError ? (
            <ErrorState compacto mensaje="No pudimos cargar los tickets de esta oficina." alReintentar={() => void ticketsOficina.refetch()} />
          ) : listaTickets.length === 0 ? (
            <div className="rounded-[var(--radius-control)] border border-dashed border-border bg-surface-2/30 px-4 py-6 text-center text-sm text-muted-foreground">
              {busquedaTickets.trim() || filtroTickets !== 'todos_estados'
                ? 'No hay tickets que coincidan con este filtro.'
                : 'Esta oficina no tiene tickets registrados.'}
            </div>
          ) : (
            <>
              <ul className="flex max-h-[380px] flex-col gap-2 overflow-y-auto pr-1">
                {listaTickets.map((t) => (
                  <li key={t.id}>
                    <button
                      type="button"
                      onClick={() => setTicketRapidoId(t.id)}
                      className="group flex w-full flex-col gap-2 rounded-[var(--radius-control)] border border-border/80 bg-surface-2/40 px-3.5 py-2.5 text-left transition-colors hover:border-primary/40 hover:bg-primary/5"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex min-w-0 flex-1 items-center gap-2">
                          <span className="shrink-0 rounded-md bg-primary/10 px-2 py-0.5 text-xs font-bold tabular-nums text-primary">
                            {t.codigo}
                          </span>
                          <span className="truncate text-sm font-semibold text-foreground group-hover:text-primary">
                            {t.asunto}
                          </span>
                        </div>
                        <div className="flex shrink-0 items-center gap-1.5">
                          <PrioridadBadge prioridad={t.prioridad} tamano="sm" />
                          <EstadoBadge estado={t.estado} tamano="sm" />
                        </div>
                      </div>
                      <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-muted-foreground">
                        <span className="inline-flex items-center gap-2 truncate">
                          {t.categoria ? (
                            <span className="inline-flex items-center gap-1">
                              <Tag size={11} className="text-primary/80" aria-hidden="true" />
                              <span>{t.categoria}</span>
                            </span>
                          ) : null}
                          {t.creado_en ? (
                            <span className="inline-flex items-center gap-1">
                              <CalendarDays size={11} aria-hidden="true" />
                              <span>{fechaCorta(t.creado_en)}</span>
                            </span>
                          ) : null}
                        </span>
                        <span className="inline-flex items-center gap-1 font-semibold text-primary opacity-80 group-hover:opacity-100">
                          <span>Vista rápida</span>
                          <ChevronRight size={12} aria-hidden="true" />
                        </span>
                      </div>
                    </button>
                  </li>
                ))}
              </ul>
              {totalPaginasTickets > 1 ? (
                <div className="mt-3 border-t border-border/70 pt-2.5">
                  <Paginacion
                    pagina={paginaTickets}
                    totalPaginas={totalPaginasTickets}
                    total={totalTicketsFiltrados}
                    porPagina={6}
                    alCambiar={setPaginaTickets}
                  />
                </div>
              ) : null}
            </>
          )}
        </Panel>

        <aside className="flex min-w-0 flex-col gap-4">
          <Panel
            titulo={
              <span className="flex items-center gap-2">
                <TrendingUp size={17} className="text-cyan-600 dark:text-cyan-400" aria-hidden="true" />
                <span>Tendencia (30 días)</span>
              </span>
            }
            descripcion={
              totalTendencia30 > 0
                ? `${plural(totalTendencia30, 'ticket')} registrados en el último mes.`
                : 'Actividad reciente de reportes.'
            }
          >
            {oficina.tendencia.length === 0 ? (
              <Vacio texto="No se han registrado tickets en los últimos 30 días." />
            ) : (
              <ListaPaginada key={id} items={oficina.tendencia} porPagina={6}>
                {(items) => (
                  <ul className="flex flex-col gap-2.5">
                    {items.map((t) => (
                      <li key={t.mes} className="space-y-1">
                        <div className="flex items-center justify-between gap-2 text-xs">
                          <span className="inline-flex items-center gap-1.5 font-medium text-foreground">
                            <CalendarDays size={12} className="text-cyan-600 dark:text-cyan-400" aria-hidden="true" />
                            <span>{/^\d{4}-\d{2}-\d{2}$/.test(t.mes) ? fechaCorta(t.mes) : t.mes}</span>
                          </span>
                          <span className="rounded-full bg-cyan-500/12 px-2 py-0.5 text-[11px] font-bold tabular-nums text-cyan-800 dark:text-cyan-200">
                            {plural(t.total, 'ticket')}
                          </span>
                        </div>
                        <div className="h-1.5 overflow-hidden rounded-full bg-muted">
                          <div
                            className="h-full rounded-full bg-cyan-500 dark:bg-cyan-400"
                            style={{ width: `${Math.round((100 * t.total) / maxTendencia)}%` }}
                          />
                        </div>
                      </li>
                    ))}
                  </ul>
                )}
              </ListaPaginada>
            )}
          </Panel>

          <Panel
            titulo={
              <span className="flex items-center gap-2">
                <Repeat size={17} className="text-amber-600 dark:text-amber-400" aria-hidden="true" />
                <span>Incidencias recurrentes</span>
              </span>
            }
            descripcion="Problemas que más se repiten en esta oficina."
          >
            {oficina.incidencias_recurrentes.length === 0 ? (
              <Vacio texto="Ninguna categoría se repite en esta oficina." />
            ) : (
              <ListaPaginada key={id} items={oficina.incidencias_recurrentes} porPagina={6}>
                {(items) => (
                  <ul className="flex flex-col gap-2.5">
                    {items.map((r, i) => (
                      <li key={i} className="space-y-1">
                        <div className="flex items-center justify-between gap-2 text-xs">
                          <span className="inline-flex min-w-0 items-center gap-1.5 font-medium text-foreground">
                            <Tag size={12} className="shrink-0 text-amber-600 dark:text-amber-400" aria-hidden="true" />
                            <span className="truncate">
                              {r.categoria}
                              {r.equipo ? <span className="text-muted-foreground"> · {r.equipo}</span> : null}
                            </span>
                          </span>
                          <span className="shrink-0 rounded-full bg-amber-500/12 px-2 py-0.5 text-[11px] font-bold tabular-nums text-amber-800 dark:text-amber-300">
                            {plural(r.total, 'vez', 'veces')}
                          </span>
                        </div>
                        <div className="h-1.5 overflow-hidden rounded-full bg-muted">
                          <div
                            className="h-full rounded-full bg-amber-500 dark:bg-amber-400"
                            style={{ width: `${Math.round((100 * r.total) / maxRecurrente)}%` }}
                          />
                        </div>
                      </li>
                    ))}
                  </ul>
                )}
              </ListaPaginada>
            )}
          </Panel>
        </aside>
      </div>

      {/* Paneles laterales de vista rápida (ticket, usuario y equipo) sin salir de la oficina */}
      <TicketEnVistaRapida
        id={ticketRapidoId}
        cerrar={() => setTicketRapidoId(undefined)}
        restaurarFoco={() => {}}
        regreso={() => ({
          url: `/panel/oficinas/${oficina.id}`,
          posicion: window.scrollY,
        })}
      />
      <UsuarioEnVistaRapida
        id={usuarioRapidoId}
        cerrar={() => setUsuarioRapidoId(undefined)}
        alAbrirEquipo={setEquipoRapidoId}
      />
      <EquipoEnVistaRapida
        equipoId={equipoRapidoId}
        zonaColorIndice={oficina.zona_color_indice}
        volverInventario={`/panel/oficinas/${oficina.id}`}
        cerrar={() => setEquipoRapidoId(undefined)}
      />
    </PantallaFormulario>
  )
}

function equipoDe(equipos: Equipo[]): boolean {
  return equipos.every((equipo) => !equipo.responsable_id)
}

function TarjetaEquipoOficina({
  equipo,
  mostrarConjunto = false,
  alAbrirEquipo,
}: {
  equipo: Equipo
  mostrarConjunto?: boolean
  alAbrirEquipo?: (id: string) => void
}) {
  const cuerpo = (
    <div className="group flex items-center justify-between gap-3 rounded-[var(--radius-control)] border border-border/80 bg-surface-2/40 px-3 py-2.5 text-left transition-colors hover:border-primary/40 hover:bg-primary/5">
      <div className="flex min-w-0 items-center gap-2.5">
        <IconoTipoEquipo tipo={equipo.tipo} tamano={18} conFondo />
        <div className="min-w-0">
          <p className="truncate text-sm font-bold text-foreground group-hover:text-primary" title={equipo.nombre || equipo.tipo}>
            {equipo.nombre || equipo.tipo || 'Equipo'}
          </p>
          <div className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11px] text-muted-foreground">
            <span className="font-medium text-foreground/80">{equipo.tipo || 'Sin tipo'}</span>
            {equipo.codigo_patrimonial ? (
              <span className="inline-flex items-center gap-1 tabular-nums">
                <Barcode size={11} aria-hidden="true" />
                <span>{equipo.codigo_patrimonial}</span>
              </span>
            ) : null}
            {mostrarConjunto && equipo.conjunto_nombre ? (
              <span className="inline-flex items-center gap-1 rounded-full bg-primary/10 px-2 py-0.2 text-[10px] font-semibold text-primary">
                <Layers size={10} aria-hidden="true" />
                <span>{equipo.conjunto_nombre}</span>
              </span>
            ) : null}
          </div>
        </div>
      </div>
      <div className="flex shrink-0 items-center gap-1.5">
        {equipo.estado ? <DisponibilidadBadge estado={equipo.estado} tamano="sm" /> : null}
        <ChevronRight size={14} className="text-muted-foreground/60 transition-transform group-hover:translate-x-0.5 group-hover:text-primary" aria-hidden="true" />
      </div>
    </div>
  )
  if (alAbrirEquipo) {
    return (
      <button type="button" onClick={() => alAbrirEquipo(equipo.id)} className="block w-full text-left">
        {cuerpo}
      </button>
    )
  }
  return <Link to={`/panel/equipos/${equipo.id}`} className="block">{cuerpo}</Link>
}

/** Agrupa los equipos asignados de una persona en conjuntos (con sus componentes) y equipos individuales. */
function EquiposAgrupadosPorConjunto({
  equipos,
  alAbrirEquipo,
}: {
  equipos: Equipo[]
  alAbrirEquipo?: (id: string) => void
}) {
  const conjuntos = new Map<string, Equipo[]>()
  const individuales: Equipo[] = []

  for (const eq of equipos) {
    const nombreConj = eq.conjunto_nombre?.trim()
    if (nombreConj) {
      const lista = conjuntos.get(nombreConj) ?? []
      lista.push(eq)
      conjuntos.set(nombreConj, lista)
    } else {
      individuales.push(eq)
    }
  }

  const bloquesConjunto = [...conjuntos.entries()].sort((a, b) => a[0].localeCompare(b[0], 'es', { numeric: true }))

  if (!bloquesConjunto.length) {
    return (
      <ul className="grid grid-cols-1 gap-2 md:grid-cols-2">
        {individuales.map((equipo) => (
          <li key={equipo.id}>
            <TarjetaEquipoOficina equipo={equipo} alAbrirEquipo={alAbrirEquipo} />
          </li>
        ))}
      </ul>
    )
  }

  return (
    <div className="space-y-3">
      {bloquesConjunto.map(([nombreConjunto, componentes]) => (
        <div
          key={nombreConjunto}
          className="rounded-[var(--radius-control)] border border-primary/25 bg-primary/[0.03] p-3 dark:bg-primary/[0.06]"
        >
          <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
            <span className="inline-flex items-center gap-1.5 text-xs font-bold text-primary">
              <Layers size={13} aria-hidden="true" />
              <span>{nombreConjunto}</span>
            </span>
            <span className="rounded-full bg-primary/12 px-2 py-0.5 text-[11px] font-semibold text-primary">
              {plural(componentes.length, 'componente')}
            </span>
          </div>
          <ul className="grid grid-cols-1 gap-2 md:grid-cols-2">
            {componentes.map((equipo) => (
              <li key={equipo.id}>
                <TarjetaEquipoOficina equipo={equipo} alAbrirEquipo={alAbrirEquipo} />
              </li>
            ))}
          </ul>
        </div>
      ))}

      {individuales.length > 0 ? (
        <div className="space-y-2">
          <p className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground">
            Equipos individuales ({numero(individuales.length)})
          </p>
          <ul className="grid grid-cols-1 gap-2 md:grid-cols-2">
            {individuales.map((equipo) => (
              <li key={equipo.id}>
                <TarjetaEquipoOficina equipo={equipo} alAbrirEquipo={alAbrirEquipo} />
              </li>
            ))}
          </ul>
        </div>
      ) : null}
    </div>
  )
}

function Vacio({ texto }: { texto: string }) {
  return <p className="text-sm text-muted-foreground">{texto}</p>
}

function ListaPaginada<T>({
  items,
  children,
  porPagina = 10,
}: {
  items: T[]
  children: (items: T[]) => ReactNode
  porPagina?: number
}) {
  const [pagina, setPagina] = useState(1)
  const totalPaginas = Math.max(1, Math.ceil(items.length / porPagina))
  const actual = Math.min(pagina, totalPaginas)
  return (
    <div className="flex flex-col gap-3">
      {children(items.slice((actual - 1) * porPagina, actual * porPagina))}
      {totalPaginas > 1 && (
        <Paginacion pagina={actual} totalPaginas={totalPaginas} total={items.length} porPagina={porPagina} alCambiar={setPagina} />
      )}
    </div>
  )
}
