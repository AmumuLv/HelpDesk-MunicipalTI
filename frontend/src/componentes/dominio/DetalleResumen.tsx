import { useEffect, useState } from 'react'
import { ArrowUpRight, Building2, Calendar, Filter, Layers, Monitor, Tag, User, Wrench } from 'lucide-react'
import { Link } from 'react-router-dom'
import { useActivos, useTickets } from '../../api/hooks'
import { consulta } from '../../api/cliente'
import type { FiltrosActivos, FiltrosTicket, ItemPanelEquipo, TicketResumen } from '../../api/tipos'
import { fechaNumerica, numero } from '../../dominio/formato'
import { enlaceInventario } from '../../dominio/resumen'
import { ErrorState, SkeletonPanel } from '../base/Estructura'
import { SearchInput, Select } from '../base/Campo'
import { Sheet } from '../base/Sobreposiciones'
import { EstadoBadge, PrioridadBadge } from './Badge'
import { Paginacion } from './DataTable'
import { EquipoTicket } from './EquipoTicket'
import { IconoTipoEquipo } from './IconoTipoEquipo'

export type SeleccionResumen =
  | { tipo: 'tickets'; titulo: string; filtros: FiltrosTicket; contexto: string }
  | { tipo: 'inventario'; titulo: string; filtros: FiltrosActivos; contexto: string }
  | { tipo: 'equipo'; titulo: string; equipo: ItemPanelEquipo[]; contexto: string }

export type AbrirDetalle = (seleccion: SeleccionResumen) => void

const TAMANO = 10

const FILTROS_ESTADO = [
  { valor: '', etiqueta: 'Todos', tono: 'dorado' },
  { valor: 'nuevo', etiqueta: 'Nuevo', tono: 'azul' },
  { valor: 'en_progreso', etiqueta: 'En progreso', tono: 'cian' },
  { valor: 'cerrado', etiqueta: 'Cerrado', tono: 'esmeralda' },
] as const

const FILTROS_PRIORIDAD = [
  { valor: '', etiqueta: 'Todas', tono: 'dorado' },
  { valor: 'critica', etiqueta: 'Crítica', tono: 'rojo' },
  { valor: 'alta', etiqueta: 'Alta', tono: 'ambar' },
  { valor: 'media', etiqueta: 'Media', tono: 'violeta' },
  { valor: 'baja', etiqueta: 'Baja', tono: 'esmeralda' },
] as const

function tonoBordeTicket(ticket: TicketResumen): string {
  const estado = (ticket.estado ?? '').toLowerCase()
  if (estado === 'cerrado' || estado === 'resuelto') return 'detalle-borde-pizarra'
  const prioridad = (ticket.prioridad ?? '').toLowerCase()
  if (prioridad === 'critica' || prioridad === 'urgente') return 'detalle-borde-rojo'
  if (prioridad === 'alta') return 'detalle-borde-ambar'
  return 'detalle-borde-azul'
}

function tonoBordeActivo(estado?: string | null): string {
  const valor = (estado ?? '').toLowerCase()
  if (valor.includes('operativo') && !valor.includes('inoperativo')) return 'detalle-borde-esmeralda'
  if (valor.includes('reparaci')) return 'detalle-borde-ambar'
  if (valor.includes('inoperativo') || valor.includes('baja') || valor.includes('falla')) return 'detalle-borde-rojo'
  return 'detalle-borde-dorado'
}

function tonoEstadoActivoBadge(estado?: string | null): string {
  const valor = (estado ?? '').toLowerCase()
  if (valor.includes('operativo') && !valor.includes('inoperativo')) return 'border-success-borde bg-success-soft text-success-strong'
  if (valor.includes('reparaci')) return 'border-warning-borde bg-warning-soft text-warning-strong'
  if (valor.includes('inoperativo') || valor.includes('baja') || valor.includes('falla')) return 'border-destructive-borde bg-destructive-soft text-destructive-strong'
  return 'border-border bg-surface-2 text-muted-foreground'
}

export function DetalleResumen({ seleccion, cerrar, restaurarFoco, filaTecnico }: {
  seleccion: SeleccionResumen | null
  cerrar: () => void
  restaurarFoco: () => void
  filaTecnico: (tecnico: ItemPanelEquipo) => React.ReactNode
}) {
  const claveSeleccion = seleccion ? `${seleccion.tipo}:${seleccion.titulo}:${seleccion.contexto}` : 'vacio'
  return (
    <Sheet
      abierto={Boolean(seleccion)}
      alCerrar={cerrar}
      restaurarFoco={restaurarFoco}
      titulo={seleccion?.titulo ?? 'Detalle'}
      descripcion={seleccion?.contexto}
      ancho="lg"
      className="resumen-panel-detalle right-0"
    >
      {seleccion && <Registros key={claveSeleccion} seleccion={seleccion} filaTecnico={filaTecnico} />}
    </Sheet>
  )
}

function Registros({ seleccion, filaTecnico }: {
  seleccion: SeleccionResumen
  filaTecnico: (tecnico: ItemPanelEquipo) => React.ReactNode
}) {
  const [texto, setTexto] = useState('')
  const [busqueda, setBusqueda] = useState({ texto: '', pagina: 1 })
  const [orden, setOrden] = useState('recientes')
  const [filtroEstado, setFiltroEstado] = useState('')
  const [filtroPrioridad, setFiltroPrioridad] = useState('')

  useEffect(() => {
    const timer = window.setTimeout(() => {
      setBusqueda(anterior => (anterior.texto === texto.trim() ? anterior : { texto: texto.trim(), pagina: 1 }))
    }, 250)
    return () => window.clearTimeout(timer)
  }, [texto])

  const { pagina } = busqueda
  const parametros = { pagina, por_pagina: TAMANO, texto: busqueda.texto || undefined }
  const filtroTickets = seleccion.tipo === 'tickets' ? seleccion.filtros : undefined
  const filtroInventario = seleccion.tipo === 'inventario' ? seleccion.filtros : undefined

  const puedeFiltrarEstado = Boolean(filtroTickets && !filtroTickets.estado && !filtroTickets.solo_abiertos)
  const puedeFiltrarPrioridad = Boolean(filtroTickets && !filtroTickets.prioridad)

  const ordenFecha = filtroTickets?.fecha_por === 'cierre' && !filtroTickets.agrupar_fallas ? 'cierre' : 'antiguedad'
  const ordenTickets: FiltrosTicket['orden'] =
    orden === 'urgencia'
      ? 'urgencia'
      : orden === 'estado'
        ? 'estado'
        : orden === 'codigo'
          ? 'codigo'
          : ordenFecha
  const direccion: 'asc' | 'desc' =
    orden === 'antiguos' || orden === 'estado' ? 'asc' : 'desc'

  const ordenActivos = orden === 'nombre' ? 'nombre_equipo' : 'creado_en'
  const filtrosTicketsActivos: FiltrosTicket | undefined = filtroTickets
    ? {
        ...filtroTickets,
        ...(puedeFiltrarEstado && filtroEstado ? { estado: filtroEstado } : {}),
        ...(puedeFiltrarPrioridad && filtroPrioridad ? { prioridad: filtroPrioridad } : {}),
        ...parametros,
        orden: ordenTickets,
        direccion,
      }
    : undefined

  const tickets = useTickets(filtrosTicketsActivos ?? {}, Boolean(filtrosTicketsActivos), false)
  const activos = useActivos(
    { ...filtroInventario, ...parametros, orden: ordenActivos },
    Boolean(filtroInventario),
    false,
  )
  const equipo = seleccion.tipo === 'equipo'
    ? seleccion.equipo
        .filter(persona => persona.tecnico_nombre.toLocaleLowerCase('es').includes(busqueda.texto.toLocaleLowerCase('es')))
        .sort((a, b) => (orden === 'nombre' ? a.tecnico_nombre.localeCompare(b.tecnico_nombre, 'es') : b.porcentaje_carga - a.porcentaje_carga))
    : []

  const consultaActiva = seleccion.tipo === 'tickets' ? tickets : seleccion.tipo === 'inventario' ? activos : null
  const total = consultaActiva ? consultaActiva.data?.total : equipo.length
  const enlace = seleccion.tipo === 'tickets'
    ? `/panel/tickets${consulta({
        vista: 'todos_estados',
        ...seleccion.filtros,
        ...(puedeFiltrarEstado && filtroEstado ? { estado: filtroEstado } : {}),
        ...(puedeFiltrarPrioridad && filtroPrioridad ? { prioridad: filtroPrioridad } : {}),
        agrupar_fallas: undefined,
        falla_fisica_confirmada: seleccion.filtros.agrupar_fallas ? '1' : undefined,
        ...(seleccion.filtros.solo_abiertos ? { solo_abiertos: '1' } : {}),
        ...(seleccion.filtros.con_valoracion ? { con_valoracion: '1' } : {}),
      })}`
    : seleccion.tipo === 'inventario'
      ? enlaceInventario(seleccion.filtros)
      : '/panel/equipo-ti'

  const opciones = seleccion.tipo === 'tickets'
    ? [
        { valor: 'recientes', etiqueta: 'Más recientes' },
        { valor: 'antiguos', etiqueta: 'Más antiguos' },
        { valor: 'urgencia', etiqueta: 'Mayor urgencia / prioridad' },
        { valor: 'estado', etiqueta: 'Por estado' },
        { valor: 'codigo', etiqueta: 'Código (mayor a menor)' },
      ]
    : seleccion.tipo === 'inventario'
      ? [
          { valor: 'recientes', etiqueta: 'Más recientes' },
          { valor: 'nombre', etiqueta: 'Nombre (A–Z)' },
        ]
      : [
          { valor: 'recientes', etiqueta: 'Mayor carga' },
          { valor: 'nombre', etiqueta: 'Nombre (A–Z)' },
        ]

  function mover(paginaNueva: number) {
    setBusqueda(anterior => ({ ...anterior, pagina: paginaNueva }))
  }

  return (
    <div className="detalle-resumen-contenedor space-y-3.5">
      {/* Barra superior de resumen con acento dorado institucional */}
      <div className="detalle-barra-resumen flex flex-wrap items-center justify-between gap-2 rounded-[var(--radius-control)] border border-border px-3 py-2">
        <p role="status" className="flex items-center gap-2 text-sm font-semibold text-foreground">
          {total === undefined ? (
            'Cargando registros…'
          ) : (
            <>
              <span className="detalle-contador-dorado cifra inline-flex items-center justify-center rounded-[var(--radius-badge)] px-2 py-0.5 text-xs font-bold">
                {numero(total)}
              </span>
              <span>{total === 1 ? 'registro encontrado' : 'registros encontrados'}</span>
            </>
          )}
        </p>
        <Link
          to={enlace}
          className="detalle-enlace-dorado inline-flex items-center gap-1 rounded-[var(--radius-control)] px-2.5 py-1 text-xs font-semibold transition-colors"
        >
          {filtroTickets?.agrupar_fallas ? 'Ver tickets de respaldo' : 'Abrir vista completa'}
          <ArrowUpRight size={14} aria-hidden />
        </Link>
      </div>

      {/* Buscador y selector de orden */}
      <div className="grid gap-2.5 sm:grid-cols-2">
        <SearchInput
          etiqueta="Buscar en el detalle"
          valor={texto}
          alCambiar={setTexto}
          placeholder={
            seleccion.tipo === 'inventario'
              ? 'Nombre, tipo, código patrimonial, oficina…'
              : seleccion.tipo === 'equipo'
                ? 'Nombre del técnico…'
                : 'Código, asunto, oficina…'
          }
        />
        <Select
          etiqueta="Ordenar resultados"
          value={orden}
          opciones={opciones}
          onChange={evento => {
            setOrden(evento.target.value)
            mover(1)
          }}
        />
      </div>

      {/* Filtros rápidos por color (Estado y Prioridad) para tickets */}
      {seleccion.tipo === 'tickets' && (puedeFiltrarEstado || puedeFiltrarPrioridad) ? (
        <div className="space-y-2 rounded-[var(--radius-control)] border border-border bg-surface-2/70 p-2.5">
          {puedeFiltrarEstado ? (
            <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label="Filtrar por estado">
              <span className="mr-1 inline-flex items-center gap-1 text-[11px] font-bold uppercase tracking-wide text-muted-foreground">
                <Filter size={11} aria-hidden /> Estado:
              </span>
              {FILTROS_ESTADO.map(item => (
                <button
                  key={item.valor || 'todos'}
                  type="button"
                  aria-pressed={filtroEstado === item.valor}
                  className={`detalle-filtro-chip detalle-chip-${item.tono}`}
                  onClick={() => {
                    setFiltroEstado(item.valor)
                    mover(1)
                  }}
                >
                  {item.etiqueta}
                </button>
              ))}
            </div>
          ) : null}

          {puedeFiltrarPrioridad ? (
            <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label="Filtrar por prioridad">
              <span className="mr-1 inline-flex items-center gap-1 text-[11px] font-bold uppercase tracking-wide text-muted-foreground">
                <Tag size={11} aria-hidden /> Prioridad:
              </span>
              {FILTROS_PRIORIDAD.map(item => (
                <button
                  key={item.valor || 'todas'}
                  type="button"
                  aria-pressed={filtroPrioridad === item.valor}
                  className={`detalle-filtro-chip detalle-chip-${item.tono}`}
                  onClick={() => {
                    setFiltroPrioridad(item.valor)
                    mover(1)
                  }}
                >
                  {item.etiqueta}
                </button>
              ))}
            </div>
          ) : null}
        </div>
      ) : null}

      {/* Lista de tarjetas ejecutivas */}
      {consultaActiva?.isPending ? (
        <div aria-hidden="true">
          <SkeletonPanel filas={5} />
        </div>
      ) : consultaActiva?.isError ? (
        <ErrorState compacto mensaje="No pudimos cargar los registros." alReintentar={() => void consultaActiva.refetch()} />
      ) : !total ? (
        <p className="rounded-[var(--radius-panel)] border border-border bg-surface-2 py-6 text-center text-sm text-muted-foreground">
          No hay registros para estos filtros.
        </p>
      ) : seleccion.tipo === 'equipo' ? (
        <ul className="divide-y divide-border rounded-[var(--radius-panel)] border border-border bg-surface px-3">
          {equipo.slice((pagina - 1) * TAMANO, pagina * TAMANO).map(filaTecnico)}
        </ul>
      ) : seleccion.tipo === 'tickets' ? (
        <ul className="space-y-2.5" aria-label={seleccion.titulo}>
          {tickets.data?.items.map(ticket => {
            const ubicacionTexto = [ticket.oficina_nombre, ticket.zona_nombre].filter(Boolean).join(' · ')
            const afectadoTexto = ticket.reporte_para !== 'oficina' ? ticket.afectado_nombre : null
            const fechaMostrada = fechaNumerica(filtroTickets?.fecha_por === 'cierre' ? ticket.cerrado_en : ticket.creado_en)
            const sinAsignar = !ticket.tecnico_nombre

            return (
              <li key={ticket.id} className={`detalle-tarjeta-item ${tonoBordeTicket(ticket)}`}>
                {/* Fila 1: Código dorado + categoría violeta | Estado + Prioridad */}
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="detalle-codigo-badge cifra inline-flex items-center rounded-[var(--radius-badge)] px-1.5 py-0.5 font-mono text-[11px] font-bold">
                      {ticket.codigo}
                    </span>
                    {ticket.categoria ? (
                      <span className="detalle-categoria-badge inline-flex items-center gap-1 rounded-[var(--radius-badge)] px-1.5 py-0.5 text-[11px] font-semibold">
                        <Tag size={11} aria-hidden />
                        {ticket.categoria}
                      </span>
                    ) : null}
                  </div>
                  <div className="flex flex-wrap items-center gap-1.5">
                    <EstadoBadge estado={ticket.estado} tamano="sm" />
                    <PrioridadBadge prioridad={ticket.prioridad} tamano="sm" />
                  </div>
                </div>

                {/* Fila 2: Asunto clicable */}
                <Link
                  to={`/panel/tickets/${ticket.id}`}
                  className="group mt-1.5 flex items-start justify-between gap-2 text-sm font-bold leading-snug text-foreground hover:text-warning-strong"
                >
                  <span className="min-w-0 break-words">{ticket.asunto}</span>
                  <ArrowUpRight size={15} className="mt-0.5 shrink-0 text-warning-strong opacity-75 transition-transform group-hover:translate-x-0.5 group-hover:-translate-y-0.5 group-hover:opacity-100" aria-hidden />
                </Link>

                {/* Fila 3: Metadatos clave con variedad de colores */}
                <div className="mt-2.5 grid grid-cols-1 gap-x-3 gap-y-1.5 border-t border-border/70 pt-2 text-xs sm:grid-cols-2">
                  {ubicacionTexto ? (
                    <span className="flex min-w-0 items-center gap-1.5 text-muted-foreground">
                      <Building2 size={13} className="shrink-0 text-ai" aria-hidden />
                      <span className="truncate font-medium text-foreground">{ubicacionTexto}</span>
                    </span>
                  ) : null}

                  {afectadoTexto ? (
                    <span className="flex min-w-0 items-center gap-1.5 text-muted-foreground">
                      <User size={13} className="shrink-0 text-warning" aria-hidden />
                      <span className="truncate">{afectadoTexto}</span>
                    </span>
                  ) : null}

                  <span className="flex min-w-0 items-center gap-1.5">
                    <Wrench size={13} className={sinAsignar ? 'shrink-0 text-destructive' : 'shrink-0 text-success'} aria-hidden />
                    <span className={sinAsignar ? 'truncate font-semibold text-destructive-strong' : 'truncate font-medium text-success-strong'}>
                      {ticket.tecnico_nombre || 'Sin asignar'}
                    </span>
                  </span>

                  <span className="cifra flex items-center gap-1.5 text-muted-foreground">
                    <Calendar size={13} className="shrink-0 text-muted-foreground" aria-hidden />
                    <span>
                      {filtroTickets?.fecha_por === 'cierre' ? 'Cerrado: ' : 'Creado: '}
                      <strong className="font-semibold text-foreground">{fechaMostrada}</strong>
                    </span>
                  </span>

                  {ticket.equipo_diagnosticado ? (
                    <span className="flex min-w-0 items-center gap-1.5 sm:col-span-2">
                      <Monitor size={13} className="shrink-0 text-ai" aria-hidden />
                      <span className="truncate font-medium text-foreground">
                        {ticket.equipo_diagnosticado.nombre || `Equipo ${ticket.equipo_diagnosticado.id.slice(-6)}`}
                        {ticket.equipo_diagnosticado.codigo ? ` · ${ticket.equipo_diagnosticado.codigo}` : ''}
                      </span>
                    </span>
                  ) : (
                    <div className="sm:col-span-2">
                      <EquipoTicket ticket={ticket} />
                    </div>
                  )}
                </div>
              </li>
            )
          })}
        </ul>
      ) : (
        <ul className="space-y-2.5" aria-label={seleccion.titulo}>
          {activos.data?.items.map(activo => {
            const ubicacionActivo = [activo.oficina_nombre, activo.zona_nombre].filter(Boolean).join(' · ')
            const marcaModelo = [activo.marca, activo.modelo].filter(Boolean).join(' ')
            const subtituloTecnico = [activo.tipo, marcaModelo].filter(Boolean).join(' · ')
            return (
              <li key={activo.id} className={`detalle-tarjeta-item ${tonoBordeActivo(activo.estado)}`}>
                <div className="flex items-start justify-between gap-3">
                  <div className="flex min-w-0 items-start gap-2.5">
                    <span className="mt-0.5 inline-flex size-8 shrink-0 items-center justify-center rounded-[var(--radius-control)] border border-border bg-surface-2">
                      <IconoTipoEquipo tipo={activo.tipo} tamano={20} />
                    </span>
                    <div className="min-w-0">
                      <Link
                        to={`/panel/equipos/${activo.id}`}
                        className="group inline-flex max-w-full items-center gap-1.5 text-sm font-bold leading-snug text-foreground hover:text-primary-strong"
                      >
                        <span className="truncate">{activo.nombre_equipo || activo.tipo || 'Sin nombre'}</span>
                        <ArrowUpRight size={14} className="shrink-0 text-primary-strong opacity-65 transition-transform group-hover:translate-x-0.5 group-hover:-translate-y-0.5 group-hover:opacity-100" aria-hidden />
                      </Link>
                      <div className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-muted-foreground">
                        {subtituloTecnico ? <span className="font-medium text-foreground/80">{subtituloTecnico}</span> : null}
                        {activo.codigo_patrimonial ? (
                          <span className="detalle-codigo-badge cifra rounded-[var(--radius-badge)] px-1.5 py-0.5 font-mono text-[10px] font-bold">
                            {activo.codigo_patrimonial}
                          </span>
                        ) : null}
                      </div>
                    </div>
                  </div>
                  <span className={`shrink-0 rounded-[var(--radius-badge)] border px-2 py-0.5 text-[11px] font-bold ${tonoEstadoActivoBadge(activo.estado)}`}>
                    {activo.estado || 'Sin estado'}
                  </span>
                </div>

                <div className="mt-2.5 flex flex-wrap items-center gap-x-3.5 gap-y-1 border-t border-border/70 pt-2 text-xs text-muted-foreground">
                  <span className="inline-flex min-w-0 items-center gap-1.5">
                    <User size={12} className="shrink-0 text-warning" aria-hidden />
                    <span className={activo.responsable_nombre ? 'truncate font-medium text-foreground' : 'truncate'}>
                      {activo.responsable_nombre || 'Uso común'}
                    </span>
                  </span>
                  {ubicacionActivo ? (
                    <span className="inline-flex min-w-0 items-center gap-1.5">
                      <Building2 size={12} className="shrink-0 text-ai" aria-hidden />
                      <span className="truncate">{ubicacionActivo}</span>
                    </span>
                  ) : null}
                  {activo.conjunto_nombre ? (
                    <span className="inline-flex min-w-0 items-center gap-1.5">
                      <Layers size={12} className="shrink-0 text-primary" aria-hidden />
                      <span className="truncate">{activo.conjunto_nombre}</span>
                    </span>
                  ) : null}
                </div>
              </li>
            )
          })}
        </ul>
      )}

      {total !== undefined && total > TAMANO ? (
        <Paginacion
          pagina={pagina}
          total={total}
          totalPaginas={Math.ceil(total / TAMANO)}
          porPagina={TAMANO}
          alCambiar={mover}
        />
      ) : null}
    </div>
  )
}
