import { useEffect, useRef, useState } from 'react'
import { AlertTriangle, ArrowRight, ArrowUpRight, CheckCircle2, ChevronDown, Clock, Flame, HardDrive, Inbox, Layers, ListChecks, Star, TicketCheck, User, UserCheck, UsersRound, Wrench } from 'lucide-react'
import { Link, useLocation, useSearchParams } from 'react-router-dom'
import { consulta } from '../../api/cliente'
import { useOficinas, usePanelEquipo, useResumenEjecutivo, useTickets, useZonas } from '../../api/hooks'
import type { FiltrosActivos, FiltrosTicket, ItemPanelEquipo, ResumenEjecutivo } from '../../api/tipos'
import { SelectorOficinaRico, SelectorPeriodoRico, SelectorZonaRico } from '../../componentes/dominio/FiltrosRicos'
import { ErrorState, Panel, SkeletonKpis, SkeletonPanel } from '../../componentes/base/Estructura'
import { AvatarTecnico } from '../../componentes/dominio/AvatarTecnico'
import { DisponibilidadBadge, EstadoBadge, PrioridadBadge } from '../../componentes/dominio/Badge'
import { DetalleResumen, type SeleccionResumen } from '../../componentes/dominio/DetalleResumen'
import { EquipoTicket } from '../../componentes/dominio/EquipoTicket'
import { TicketEnVistaRapida } from '../../componentes/dominio/ExploradorTickets'
import { IndicadorResumen } from '../../componentes/dominio/IndicadorResumen'
import { ResumenGraficos, ResumenRankings } from '../../componentes/dominio/ResumenGestion'
import { fechaHora, fechaNumerica, numero } from '../../dominio/formato'
import { estadoRegistrado, normalizarEstadoResumen } from '../../dominio/resumen'
import { useSesion } from '../../estado/useSesion'
import { cn } from '../../lib/cn'
import './Resumen.css'

const PERIODOS = [{ valor: '7', etiqueta: 'Últimos 7 días' }, { valor: '30', etiqueta: 'Últimos 30 días' }, { valor: '90', etiqueta: 'Últimos 90 días' }, { valor: '0', etiqueta: 'Todo el tiempo' }]
const ATENCION: { clave: 'criticos' | 'vencidos' | 'sin_asignar' | 'sla_riesgo'; etiqueta: string; filtro: FiltrosTicket }[] = [
  { clave: 'criticos', etiqueta: 'Críticos o vencidos', filtro: { vista: 'criticos', solo_abiertos: true } },
  { clave: 'vencidos', etiqueta: 'SLA vencido', filtro: { sla: 'vencido', solo_abiertos: true } },
  { clave: 'sin_asignar', etiqueta: 'Sin asignar', filtro: { vista: 'sin_asignar', solo_abiertos: true } },
  { clave: 'sla_riesgo', etiqueta: 'SLA en riesgo', filtro: { sla: 'riesgo', solo_abiertos: true } },
]

export function Resumen() {
  useEffect(() => { document.title = 'Resumen · Mesa de Ayuda TI' }, [])
  const { pathname, search } = useLocation()
  const [parametros, setParametros] = useSearchParams()
  const [detalle, setDetalle] = useState<SeleccionResumen | null>(null)
  const [ticketRapidoId, setTicketRapidoId] = useState<string | null>(null)
  const foco = useRef<HTMLElement | null>(null)
  const sesion = useSesion()
  const ubicacion = { zona_id: parametros.get('zona') || undefined, oficina_id: parametros.get('oficina') || undefined }
  const dias = PERIODOS.find(p => p.valor === parametros.get('periodo'))?.valor ?? '30'
  const zonas = useZonas()
  const oficinas = useOficinas(ubicacion.zona_id ? { zona_id: ubicacion.zona_id } : {})
  const resumen = useResumenEjecutivo({ dias, ...ubicacion })
  const equipo = usePanelEquipo()
  const datos = resumen.data
  const base = { ...ubicacion, fecha_desde: datos?.gestion.desde, fecha_hasta: datos?.gestion.hasta }
  const nombreZona = zonas.data?.items.find(zona => zona.id === ubicacion.zona_id)?.nombre
  const nombreOficina = oficinas.data?.items.find(oficina => oficina.id === ubicacion.oficina_id)?.nombre
  const ambito = [nombreZona ?? (ubicacion.zona_id ? 'Zona seleccionada' : ''), nombreOficina ?? (ubicacion.oficina_id ? 'Oficina seleccionada' : '')].filter(Boolean).join(' · ') || 'Toda la municipalidad'
  const periodo = datos ? `${fechaNumerica(datos.gestion.desde)} – ${fechaNumerica(datos.gestion.hasta)}` : ''
  const alcance = [periodo, ambito].filter(Boolean).join(' · ')

  function cambiar(campo: string, valor: string) {
    setParametros(previo => {
      const siguiente = new URLSearchParams(previo)
      if (valor) siguiente.set(campo, valor)
      else siguiente.delete(campo)
      if (campo === 'zona') siguiente.delete('oficina')
      return siguiente
    }, { replace: true, preventScrollReset: true })
  }

  function abrir(seleccion: SeleccionResumen) {
    foco.current = document.activeElement instanceof HTMLElement ? document.activeElement : null
    setDetalle(seleccion)
  }

  function verTickets(titulo: string, filtros: FiltrosTicket = {}) {
    abrir({ tipo: 'tickets', titulo, filtros: { ...base, ...filtros }, contexto: alcance })
  }

  function verActuales(titulo: string, filtros: FiltrosTicket = {}) {
    abrir({ tipo: 'tickets', titulo, filtros: { ...ubicacion, ...filtros }, contexto: `Estado actual · ${ambito}` })
  }

  return <div className="resumen-ejecutivo grid min-w-0 grid-cols-1 items-start gap-3 md:grid-cols-12">
    <header className="flex min-w-0 flex-wrap items-end justify-between gap-x-4 gap-y-2.5 border-b border-border pb-3 md:col-span-12">
      <div className="min-w-0">
        <h1 className="text-2xl font-bold tracking-tight text-foreground sm:text-3xl">Resumen</h1>
        <p className="mt-0.5 text-xs text-muted-foreground">
          {alcance}{datos ? ` · Actualizado ${fechaHora(datos.actualizado_en)}` : ''}
        </p>
      </div>
      <div className="grid w-full min-w-0 gap-2 sm:grid-cols-3 xl:w-auto xl:grid-cols-[minmax(10rem,1fr)_minmax(10.5rem,1fr)_minmax(11.5rem,1.25fr)]">
        <SelectorPeriodoRico
          etiqueta="Periodo"
          valor={dias}
          opciones={PERIODOS}
          alCambiar={v => cambiar('periodo', v)}
        />
        <SelectorZonaRico
          etiqueta="Zona"
          valor={ubicacion.zona_id ?? ''}
          zonas={zonas.data?.items ?? []}
          alCambiar={v => cambiar('zona', v)}
        />
        <SelectorOficinaRico
          etiqueta="Oficina"
          valor={ubicacion.oficina_id ?? ''}
          oficinas={oficinas.data?.items ?? []}
          zonas={zonas.data?.items ?? []}
          mostrarZona={!ubicacion.zona_id}
          alineacion="fin"
          alCambiar={v => cambiar('oficina', v)}
        />
      </div>
    </header>
    {resumen.isPending ? <div className="md:col-span-12"><SkeletonKpis cantidad={3} /></div>
    : resumen.isError || !datos ? <div className="md:col-span-12"><ErrorState compacto mensaje="No pudimos cargar el Resumen." alReintentar={() => void resumen.refetch()} /></div>
    : <>
      <section aria-label="Situación de tickets" className="grid gap-3 sm:grid-cols-3 md:col-span-12">
        <IndicadorResumen destacado etiqueta="Total de tickets" valor={datos.total} icono={ListChecks} detalle="Periodo seleccionado" alAbrir={() => verTickets('Total de tickets')} />
        <IndicadorResumen etiqueta="Abiertos" valor={datos.abiertos} icono={Inbox} tono="azul" detalle="En atención o espera" alAbrir={() => verTickets('Tickets abiertos', { solo_abiertos: true })} />
        <IndicadorResumen etiqueta="Cerrados" valor={datos.cerrados} icono={TicketCheck} tono="pizarra" detalle="Resueltos en el periodo" alAbrir={() => verTickets('Tickets cerrados', { estado: 'cerrado' })} />
      </section>
      <section aria-label="Proporción de tickets" className="rounded-[var(--radius-panel)] border border-border bg-surface px-4 py-2.5 shadow-tarjeta md:col-span-12">
        <Proporcion datos={datos} verTickets={verTickets} />
      </section>
      <div className="flex flex-wrap items-baseline justify-between gap-2 pt-1 text-sm md:col-span-12">
        <h2 className="text-[15px] font-bold text-foreground">Operación actual</h2><span className="text-xs text-muted-foreground">{ambito}</span>
      </div>
      <section aria-label="Indicadores operativos" className="grid grid-cols-2 gap-3 md:col-span-12 lg:grid-cols-4">
        {([['criticos', Flame, 'rojo'], ['sin_asignar', UsersRound, 'ambar'], ['sla_riesgo', Clock, 'violeta']] as const).map(([clave, Icono, tono]) => {
          const item = ATENCION.find(estado => estado.clave === clave)!
          return <IndicadorResumen key={clave} compacto etiqueta={item.etiqueta} valor={datos[clave]} icono={Icono}
            tono={tono} detalle="Activos ahora" alAbrir={() => verActuales(item.etiqueta, item.filtro)} />
        })}
        <IndicadorResumen compacto etiqueta="Mis asignaciones" valor={datos.mios} icono={UserCheck} tono="cian" detalle="Personal"
          alAbrir={() => verActuales('Mis asignaciones', { tecnico_id: datos.tecnico_id, solo_abiertos: true })} />
      </section>
      <div className="grid min-w-0 items-start gap-3 md:col-span-12 xl:grid-cols-12">
        <div className="min-w-0 space-y-3 xl:col-span-5">
          <Panel titulo="Carga del Equipo TI" descripcion="Disponibilidad actual de toda la municipalidad.">
            {equipo.isPending ? <SkeletonPanel filas={3} /> : equipo.isError ? (
              <ErrorState compacto mensaje="No pudimos cargar el equipo." alReintentar={() => void equipo.refetch()} />
            ) : <Equipo equipo={equipo.data?.items ?? []} abrir={abrir} />}
          </Panel>
          <Satisfaccion promedio={datos.satisfaccion_promedio} cantidad={datos.gestion.valoraciones} periodo={periodo}
            abrir={() => verTickets('Valoraciones de atención', { estado: 'cerrado', con_valoracion: true })} />
        </div>
        <div className="min-w-0 xl:col-span-7">
          <Atencion
            datos={datos}
            filtros={ubicacion}
            verTickets={verActuales}
            abrirTicket={(id) => {
              foco.current = document.activeElement instanceof HTMLElement ? document.activeElement : null
              setTicketRapidoId(id)
            }}
          />
        </div>
      </div>
      <div className="grid min-w-0 items-start gap-3 md:col-span-12 xl:grid-cols-12">
        <ResumenGraficos datos={datos} base={base} alcance={alcance} abrir={abrir} />
      </div>
      <section className="min-w-0 md:col-span-12">
        <Panel titulo="Estado del inventario" descripcion={`Inventario actual · ${ambito}.`}>
          <Inventario datos={datos} ubicacion={ubicacion} puedeVer={sesion.puede('equipos.ver')}
            abrirInventario={(titulo, filtros) => abrir({ tipo: 'inventario', titulo, filtros: { ...ubicacion, ...filtros }, contexto: `Inventario actual · ${ambito}` })}
            verFallas={() => verTickets('Equipos con falla física confirmada', { agrupar_fallas: true })} />
        </Panel>
      </section>
      <div className="grid min-w-0 items-start gap-3 md:col-span-12 lg:grid-cols-12">
        <ResumenRankings datos={datos} base={base} alcance={alcance} abrir={abrir} />
      </div>
    </>}
    <DetalleResumen seleccion={detalle} cerrar={() => setDetalle(null)} restaurarFoco={() => foco.current?.focus({ preventScroll: true })}
      filaTecnico={tecnico => <FilaTecnico key={tecnico.tecnico_id} tecnico={tecnico} />} />
    {ticketRapidoId ? (
      <TicketEnVistaRapida
        id={ticketRapidoId}
        regreso={() => ({ url: `${pathname}${search}`, posicion: window.scrollY })}
        cerrar={() => setTicketRapidoId(null)}
        restaurarFoco={() => foco.current?.focus({ preventScroll: true })}
      />
    ) : null}
  </div>
}

type VerTickets = (titulo: string, filtros?: FiltrosTicket) => void

function Proporcion({ datos, verTickets }: { datos: ResumenEjecutivo; verTickets: VerTickets }) {
  const abiertos = datos.total ? 100 * datos.abiertos / datos.total : 0
  const cerrados = datos.total ? 100 * datos.cerrados / datos.total : 0
  const porcentaje = new Intl.NumberFormat('es-PE', { style: 'percent', maximumFractionDigits: 1 })
  return <div className="space-y-2.5">
    <div className="flex flex-wrap items-center justify-between gap-2">
      <button type="button" className="resumen-prop-chip resumen-prop-abierto" onClick={() => verTickets('Tickets abiertos', { solo_abiertos: true })}>
        <Inbox size={14} className="shrink-0" aria-hidden />
        <span>Abiertos</span>
        <span className="resumen-prop-numero cifra">{numero(datos.abiertos)}</span>
        <span className="resumen-prop-pct cifra">{porcentaje.format(abiertos / 100)}</span>
      </button>
      <button type="button" className="resumen-prop-chip resumen-prop-cerrado" onClick={() => verTickets('Tickets cerrados', { estado: 'cerrado' })}>
        <TicketCheck size={14} className="shrink-0" aria-hidden />
        <span>Cerrados</span>
        <span className="resumen-prop-numero cifra">{numero(datos.cerrados)}</span>
        <span className="resumen-prop-pct cifra">{porcentaje.format(cerrados / 100)}</span>
      </button>
    </div>
    <div className="resumen-barra-proporcion" aria-hidden>
      <span className="bg-resumen-abierto" style={{ width: `${abiertos}%` }} />
      <span className="bg-resumen-cerrado" style={{ width: `${cerrados}%` }} />
    </div>
  </div>
}

function Inventario({ datos, ubicacion, puedeVer, abrirInventario, verFallas }: {
  datos: ResumenEjecutivo
  ubicacion: Pick<FiltrosActivos, 'zona_id' | 'oficina_id'>
  puedeVer: boolean
  abrirInventario: (titulo: string, filtros: FiltrosActivos) => void
  verFallas: () => void
}) {
  const gestion = datos.gestion
  const estados = [
    { etiqueta: 'Operativos', estado: estadoRegistrado(gestion, 'operativo'), tono: 'esmeralda', icono: CheckCircle2 },
    { etiqueta: 'En reparación', estado: estadoRegistrado(gestion, 'en reparación'), tono: 'ambar', icono: Wrench },
    { etiqueta: 'Inoperativos', estado: estadoRegistrado(gestion, 'inoperativo'), tono: 'violeta', icono: AlertTriangle },
    { etiqueta: 'Dados de baja', estado: estadoRegistrado(gestion, 'dado de baja'), tono: 'rojo', icono: Flame },
  ] as const
  const destacados = new Set(
    estados.flatMap(item => item.estado?.estado ? [normalizarEstadoResumen(item.estado.estado)] : []),
  )
  const restantes = gestion.inventario.filter(
    item => !item.estado || !destacados.has(normalizarEstadoResumen(item.estado)),
  )
  const total = gestion.inventario.reduce((suma, item) => suma + item.total, 0)
  void verFallas
  return <>
    <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3 lg:grid-cols-6">
      <IndicadorResumen compacto etiqueta="Registrados" valor={total} icono={HardDrive} tono="azul" detalle="Total inventario"
        alAbrir={puedeVer ? () => abrirInventario('Equipos registrados', ubicacion) : undefined} />
      {estados.map(({ etiqueta, estado, tono, icono }) => <IndicadorResumen key={etiqueta} compacto etiqueta={etiqueta}
        valor={estado?.total ?? 0} icono={icono} tono={tono} detalle={estado ? 'Inventario actual' : 'Sin registrar'}
        alAbrir={puedeVer && estado ? () => abrirInventario(etiqueta, { estado: estado.estado }) : undefined} />)}
      <IndicadorResumen compacto etiqueta="Datos pendientes" valor={gestion.inventario_faltantes} icono={ListChecks} tono="cian"
        detalle="Por completar"
        alAbrir={puedeVer ? () => abrirInventario('Equipos con datos pendientes', { solo_faltantes: true }) : undefined} />
    </div>
    {restantes.length ? <details className="resumen-desplegable mt-3">
      <summary>
        <span className="inline-flex items-center gap-2">
          <Layers size={15} className="text-primary-strong" aria-hidden />
          Otros estados del inventario
          <span className="cifra rounded-[var(--radius-badge)] border border-border bg-surface px-1.5 py-0.5 text-[11px] font-semibold text-muted-foreground">
            {numero(restantes.length)}
          </span>
        </span>
        <ChevronDown size={16} className="resumen-desplegable-chevron" aria-hidden />
      </summary>
      <div className="resumen-desplegable-cuerpo">
        <ul className="flex flex-wrap gap-2">{restantes.map(({ estado, total }) => <li key={estado ?? 'sin-estado'}>
          {estado && puedeVer ? <button type="button" className="resumen-chip-estado cursor-pointer"
            onClick={() => abrirInventario(estado, { estado })}>
            <span>{estado}</span>
            <span className="resumen-chip-contador">{numero(total)}</span>
            <ArrowUpRight size={14} className="opacity-70" aria-hidden />
          </button>
          : <span className="resumen-chip-estado">
            <span>{estado || 'Sin estado registrado'}</span>
            <span className="resumen-chip-contador">{numero(total)}</span>
          </span>}
        </li>)}</ul>
      </div>
    </details> : null}
  </>
}

const TONO_ATENCION: Record<'criticos' | 'vencidos' | 'sin_asignar' | 'sla_riesgo', string> = {
  criticos: 'atencion-rojo',
  vencidos: 'atencion-rojo',
  sin_asignar: 'atencion-ambar',
  sla_riesgo: 'atencion-violeta',
}

function tonoPrioridadBorde(prioridad?: string | null): string {
  const valor = (prioridad ?? '').toLowerCase()
  if (valor === 'critica' || valor === 'urgente') return 'atencion-item-rojo'
  if (valor === 'alta') return 'atencion-item-ambar'
  return 'atencion-item-azul'
}

function Atencion({
  datos,
  filtros,
  verTickets,
  abrirTicket,
}: {
  datos: ResumenEjecutivo
  filtros: FiltrosTicket
  verTickets: VerTickets
  abrirTicket: (ticketId: string) => void
}) {
  const [vista, setVista] = useState(0)
  const atencion = ATENCION[vista]
  const urgentes = useTickets({ ...filtros, ...atencion.filtro, orden: 'urgencia', por_pagina: 5 }, true, false)
  const abrir = () => verTickets(atencion.etiqueta, atencion.filtro)
  return <Panel titulo="Atención prioritaria" descripcion="Casos abiertos que requieren intervención · ubicación seleccionada.">
    <div className="flex flex-wrap gap-1.5" role="group" aria-label="Tipo de atención">
      {ATENCION.map((item, i) => <button key={item.clave} type="button" aria-pressed={i === vista}
        className={`atencion-boton ${TONO_ATENCION[item.clave]}`}
        onClick={() => setVista(i)}>{item.etiqueta} <span className="atencion-numero">{numero(datos[item.clave])}</span></button>)}
    </div>
    {urgentes.isPending ? <SkeletonPanel filas={3} /> : urgentes.isError ? <ErrorState compacto mensaje="No pudimos cargar las prioridades."
      alReintentar={() => void urgentes.refetch()} /> : urgentes.data?.items.length ? <ul className="mt-3 space-y-2">
      {urgentes.data.items.map(ticket => {
        const afectado = [ticket.reporte_para !== 'oficina' ? ticket.afectado_nombre : null, ticket.oficina_nombre].filter(Boolean).join(' · ')
        const sinAsignar = !ticket.tecnico_nombre
        return <li key={ticket.id} className={`resumen-atencion-item ${tonoPrioridadBorde(ticket.prioridad)}`}>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="detalle-codigo-badge cifra inline-flex items-center rounded-[var(--radius-badge)] px-1.5 py-0.5 font-mono text-[11px] font-bold">
              {ticket.codigo}
            </span>
            <div className="flex flex-wrap items-center gap-1.5">
              <EstadoBadge estado={ticket.estado} tamano="sm" />
              <PrioridadBadge prioridad={ticket.prioridad} tamano="sm" />
            </div>
          </div>
          <button
            type="button"
            onClick={() => abrirTicket(ticket.id)}
            className="group mt-1.5 flex w-full items-start justify-between gap-2 text-left text-sm font-bold leading-snug text-foreground hover:text-primary-strong focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            <span className="min-w-0 break-words">{ticket.asunto}</span>
            <ArrowUpRight size={15} className="mt-0.5 shrink-0 text-muted-foreground opacity-60 transition-transform group-hover:translate-x-0.5 group-hover:-translate-y-0.5 group-hover:text-primary-strong group-hover:opacity-100" aria-hidden />
          </button>
          <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted-foreground">
            <span className="inline-flex min-w-0 items-center gap-1">
              <User size={12} className="shrink-0 text-warning" aria-hidden />
              <span className="truncate">{afectado || 'Afectado sin registrar'}</span>
            </span>
            <span className="inline-flex min-w-0 items-center gap-1">
              <Wrench size={12} className={sinAsignar ? 'shrink-0 text-destructive' : 'shrink-0 text-success'} aria-hidden />
              <span className={sinAsignar ? 'truncate font-semibold text-destructive-strong' : 'truncate font-medium text-foreground'}>
                {ticket.tecnico_nombre || 'Sin asignar'}
              </span>
            </span>
            <span className="inline-flex min-w-0 items-center">
              <EquipoTicket ticket={ticket} />
            </span>
          </div>
        </li>
      })}
    </ul> : <p className="py-5 text-center text-sm text-muted-foreground">No hay tickets en esta vista.</p>}
    <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-border pt-3 text-xs">
      <button type="button" className="inline-flex items-center gap-1 rounded-[var(--radius-control)] border border-border bg-surface-2 px-2.5 py-1.5 font-semibold text-foreground transition-colors hover:border-primary hover:text-primary-strong" onClick={abrir}>
        Consultar {numero(datos[atencion.clave])} registros
      </button>
      <Link className="inline-flex items-center gap-1 rounded-[var(--radius-control)] border border-primary-borde bg-primary-soft px-2.5 py-1.5 font-semibold text-primary-strong transition-colors hover:bg-primary hover:text-primary-foreground"
        to={`/panel/tickets${consulta({ vista: 'todos_estados', ...filtros, ...atencion.filtro, solo_abiertos: '1' })}`}>
        Abrir bandeja <ArrowUpRight size={14} aria-hidden />
      </Link>
    </div>
  </Panel>
}

function Equipo({ equipo, abrir }: { equipo: ItemPanelEquipo[]; abrir: (seleccion: SeleccionResumen) => void }) {
  const disponibles = equipo.filter(tecnico => tecnico.estado === 'disponible').length
  const prioridad = [...equipo].sort((a, b) => b.porcentaje_carga - a.porcentaje_carga).slice(0, 3)
  return <div className="space-y-3">
    <div className="flex flex-wrap items-center justify-between gap-2 rounded-[var(--radius-control)] border border-border bg-surface-2 px-3 py-2">
      <div className="flex items-center gap-2">
        <span aria-hidden className={cn('size-2.5 rounded-full', disponibles > 0 ? 'bg-success' : 'bg-destructive')} />
        <p className="cifra text-sm text-muted-foreground">
          <strong className="text-lg font-extrabold text-foreground">{numero(disponibles)} de {numero(equipo.length)}</strong> disponibles
        </p>
      </div>
      <button type="button" className="inline-flex items-center gap-1 rounded-[var(--radius-control)] border border-primary-borde bg-primary-soft px-2.5 py-1 text-xs font-semibold text-primary-strong transition-colors hover:bg-primary hover:text-primary-foreground"
        onClick={() => abrir({ tipo: 'equipo', titulo: 'Disponibilidad y carga del Equipo TI', equipo, contexto: 'Estado actual · Toda la municipalidad' })}>
        Consultar equipo <ArrowRight size={13} aria-hidden />
      </button>
    </div>
    <ul className="space-y-2">{prioridad.map(tecnico => <FilaTecnico key={tecnico.tecnico_id} tecnico={tecnico} />)}</ul>
  </div>
}

function FilaTecnico({ tecnico }: { tecnico: ItemPanelEquipo }) {
  const porcentaje = Math.max(0, Math.round(tecnico.porcentaje_carga))
  const sobrecarga = porcentaje >= 90
  const mediaCarga = porcentaje >= 60 && porcentaje < 90
  const tono = sobrecarga ? 'bg-destructive' : mediaCarga ? 'bg-warning' : 'bg-success'
  const textoPorcentaje = sobrecarga ? 'text-destructive-strong' : mediaCarga ? 'text-warning-strong' : 'text-success-strong'
  const plazo = tecnico.sla_mas_critico_min
  return <li className="resumen-tecnico-item">
    <div className="flex flex-wrap items-center justify-between gap-2">
      <div className="flex min-w-0 items-center gap-2.5">
        <AvatarTecnico id={tecnico.tecnico_id} nombre={tecnico.tecnico_nombre} tieneFoto={tecnico.tiene_foto} tamano="sm" />
        <div className="min-w-0">
          <p className="truncate text-sm font-bold text-foreground">{tecnico.tecnico_nombre}</p>
          <div className="mt-0.5"><DisponibilidadBadge estado={tecnico.estado} etiqueta={tecnico.etiqueta} tamano="sm" /></div>
        </div>
      </div>
      <Link className={cn(
        'cifra inline-flex items-center rounded-[var(--radius-badge)] border px-2 py-0.5 text-xs font-bold transition-colors',
        sobrecarga
          ? 'border-destructive-borde bg-destructive-soft text-destructive-strong hover:bg-destructive hover:text-white'
          : 'border-primary-borde bg-primary-soft text-primary-strong hover:bg-primary hover:text-primary-foreground',
      )} to={`/panel/tickets${consulta({ vista: 'abiertos', tecnico_id: tecnico.tecnico_id })}`}>
        {numero(tecnico.carga_asignados)} asignados
      </Link>
    </div>

    <div className="mt-2.5 flex items-center gap-2.5">
      <div className="h-2 flex-1 overflow-hidden rounded-full bg-muted" role="meter" aria-label={`Carga de ${tecnico.tecnico_nombre}`}
        aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.min(porcentaje, 100)} aria-valuetext={`${porcentaje}% de la capacidad diaria`}>
        <div className={cn('h-full rounded-full transition-all duration-300', tono)} style={{ width: `${Math.min(porcentaje, 100)}%` }} />
      </div>
      <span className={cn('cifra shrink-0 text-xs font-extrabold', textoPorcentaje)}>{porcentaje}%</span>
      {sobrecarga ? <span className="rounded-[var(--radius-badge)] border border-destructive-borde bg-destructive-soft px-1.5 py-0.5 text-[10px] font-bold uppercase text-destructive-strong">Apoyo</span> : null}
    </div>

    <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted-foreground">
      <span className="cifra">
        Capacidad máx.: <strong className="font-semibold text-foreground">{numero(tecnico.capacidad_diaria)} tickets/día</strong> · {numero(tecnico.carga_espera)} en espera
      </span>
      {plazo != null ? (
        <span className={cn('cifra inline-flex items-center gap-1 font-semibold', plazo <= 0 ? 'text-destructive-strong' : 'text-warning-strong')}>
          <Clock size={11} aria-hidden />
          {plazo <= 0 ? 'SLA vencido' : `SLA ${numero(Math.ceil(plazo))} min`}
        </span>
      ) : null}
      {tecnico.satisfaccion_atencion != null ? (
        <span className="cifra inline-flex items-center gap-1">
          <Star size={11} className="fill-warning text-warning" aria-hidden />
          {numero(tecnico.satisfaccion_atencion)}/5 ({numero(tecnico.valoraciones_atencion)})
        </span>
      ) : null}
      {tecnico.ausencias?.length ? <span className="text-warning-strong">Ausencia</span> : null}
    </div>
    {tecnico.ticket_actual_id ? (() => {
      const extra = ((tecnico as ItemPanelEquipo & { en_progreso_count?: number; ticket_actual_asunto?: string | null }).en_progreso_count ?? 1) - 1
      const asuntoActual = (tecnico as ItemPanelEquipo & { ticket_actual_asunto?: string | null }).ticket_actual_asunto
      return <div className="mt-1.5 flex min-w-0 items-center gap-1.5 border-t border-border/60 pt-1.5 text-xs">
        <span aria-hidden className="size-1.5 shrink-0 rounded-full bg-ai" />
        <span className="shrink-0 text-muted-foreground">En curso:</span>
        <Link to={`/panel/tickets/${tecnico.ticket_actual_id}`} title={asuntoActual ? `${tecnico.ticket_actual_codigo} · ${asuntoActual}` : tecnico.ticket_actual_codigo ?? undefined}
          className="shrink-0 font-mono text-[11px] font-bold text-primary-strong hover:underline">
          {tecnico.ticket_actual_codigo}
        </Link>
        {asuntoActual ? <span className="min-w-0 truncate text-muted-foreground" title={asuntoActual}>· {asuntoActual}</span> : null}
        {extra > 0 ? (
          <Link to={`/panel/tickets${consulta({ vista: 'abiertos', estado: 'en_progreso', tecnico_id: tecnico.tecnico_id })}`}
            className="cifra ml-auto shrink-0 rounded-[var(--radius-badge)] border border-ai-borde bg-ai-soft px-1.5 py-0.5 text-[10px] font-bold text-ai-strong hover:bg-ai hover:text-white">
            +{numero(extra)} más
          </Link>
        ) : null}
      </div>
    })() : null}
  </li>
}

function Satisfaccion({ promedio, cantidad, periodo, abrir }: { promedio: number | null; cantidad: number; periodo: string; abrir: () => void }) {
  const nivel = promedio == null ? null
    : promedio >= 4.5 ? { texto: 'Excelente', clase: 'border-success-borde bg-success-soft text-success-strong' }
    : promedio >= 3.8 ? { texto: 'Muy buena', clase: 'border-warning-borde bg-warning-soft text-warning-strong' }
    : promedio >= 3 ? { texto: 'Aceptable', clase: 'border-primary-borde bg-primary-soft text-primary-strong' }
    : { texto: 'Por mejorar', clase: 'border-destructive-borde bg-destructive-soft text-destructive-strong' }
  const porcentaje = promedio == null ? 0 : Math.min(100, Math.max(0, (promedio / 5) * 100))

  return <Panel titulo="Satisfacción de atención" descripcion={periodo}>
    <button type="button" onClick={abrir} className="resumen-satisfaccion group block w-full min-w-0 text-left">
      <span className="flex flex-wrap items-center justify-between gap-3">
        <span className="flex items-baseline gap-1.5">
          <span className="cifra text-4xl font-extrabold leading-none tracking-tight text-foreground">
            {promedio == null ? '—' : numero(promedio)}
          </span>
          {promedio != null ? <span className="cifra text-base font-semibold text-muted-foreground">/ 5</span> : null}
          {nivel ? (
            <span className={cn('ml-1.5 rounded-[var(--radius-badge)] border px-2 py-0.5 text-[11px] font-bold', nivel.clase)}>
              {nivel.texto}
            </span>
          ) : null}
        </span>

        <span className="flex items-center gap-2">
          {promedio != null ? <span className="resumen-estrellas flex gap-1" aria-label={`${numero(promedio)} de 5 estrellas`}>
            {Array.from({ length: 5 }, (_, i) => <span className="relative inline-block" key={i} aria-hidden>
              <Star size={22} className="resumen-estrella-base" />
              <span className="absolute inset-y-0 left-0 overflow-hidden" style={{ width: `${Math.min(1, Math.max(0, promedio - i)) * 100}%` }}>
                <Star size={22} className="resumen-estrella-dorada max-w-none fill-current" />
              </span>
            </span>)}
          </span> : null}
          <ArrowUpRight size={16} aria-hidden className="text-muted-foreground opacity-70 transition-transform group-hover:translate-x-0.5 group-hover:-translate-y-0.5 group-hover:text-warning-strong group-hover:opacity-100" />
        </span>
      </span>

      <span className="mt-3 block h-2 w-full overflow-hidden rounded-full bg-muted" aria-hidden>
        <span className="resumen-satisfaccion-barra block h-full rounded-full transition-all duration-300" style={{ width: `${porcentaje}%` }} />
      </span>

      <span className="mt-2 flex items-center justify-between text-xs text-muted-foreground">
        <span className="cifra font-medium">{cantidad ? `${numero(cantidad)} valoraciones registradas` : 'Sin valoraciones en el periodo'}</span>
        <span className="font-semibold text-warning-strong group-hover:underline">Ver detalle</span>
      </span>
    </button>
  </Panel>
}
