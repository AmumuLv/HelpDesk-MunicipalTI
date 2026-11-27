import { ArrowRight, Clock, Flame, HardDrive, Inbox, ListChecks, Star, TicketCheck, UsersRound, Wrench } from 'lucide-react'
import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { consulta } from '../../api/cliente'
import { usePanelEquipo, useResumenAnalitica, useResumenTickets, useTickets } from '../../api/hooks'
import type { FiltrosTicket, ItemPanelEquipo } from '../../api/tipos'
import { ErrorState, PageHeader, Panel, SkeletonKpis, SkeletonPanel } from '../../componentes/base/Estructura'
import { AvatarTecnico } from '../../componentes/dominio/AvatarTecnico'
import { DisponibilidadBadge, EstadoBadge, PrioridadBadge } from '../../componentes/dominio/Badge'
import { EquipoTicket } from '../../componentes/dominio/EquipoTicket'
import { IndicadorResumen } from '../../componentes/dominio/IndicadorResumen'
import { ResumenGestion } from '../../componentes/dominio/ResumenGestion'
import { fechaNumerica, numero } from '../../dominio/formato'
import { enlaceInventario, estadoRegistrado, periodoBandeja } from '../../dominio/resumen'
import { cn } from '../../lib/cn'

const ATENCION: { clave: string; etiqueta: string; filtro: FiltrosTicket; destino: string }[] = [
  { clave: 'criticos', etiqueta: 'Críticos o vencidos', filtro: { vista: 'criticos' }, destino: 'vista=criticos' },
  { clave: 'vencidos', etiqueta: 'SLA vencido', filtro: { sla: 'vencido', solo_abiertos: true }, destino: 'vista=todos_estados&solo_abiertos=1&sla=vencido' },
  { clave: 'sin_asignar', etiqueta: 'Sin asignar', filtro: { vista: 'sin_asignar' }, destino: 'vista=sin_asignar' },
  { clave: 'riesgo', etiqueta: 'SLA en riesgo', filtro: { sla: 'riesgo', solo_abiertos: true }, destino: 'vista=sla_riesgo' },
]

const TONO_BARRA = { exito: 'bg-success', aviso: 'bg-warning', peligro: 'bg-destructive' }

export function Resumen() {
  useEffect(() => { document.title = 'Resumen · Mesa de Ayuda TI' }, [])

  const resumen = useResumenTickets()
  const gestion = useResumenAnalitica()
  const panel = usePanelEquipo()
  const datos = resumen.data
  const analitica = gestion.data
  const desglose = analitica?.gestion
  const [vista, elegirVista] = useState(0)
  const atencion = ATENCION[vista]
  const urgentes = useTickets({ ...atencion.filtro, orden: 'urgencia', por_pagina: 6 })
  const equipo = panel.data?.items ?? []
  const disponibles = panel.data ? equipo.filter(t => t.estado === 'disponible').length : undefined
  const totalPeriodo = desglose && Object.values(desglose.estados).reduce((suma, total) => suma + total, 0)
  const periodo = desglose ? `${fechaNumerica(desglose.desde)} – ${fechaNumerica(desglose.hasta)}` : undefined
  const obsoletos = desglose && estadoRegistrado(desglose, 'obsoleto')
  const fallas = datos?.equipos_con_falla_confirmada
  const cuenta = analitica?.satisfaccion_promedio
  const reporteAtencion = desglose && periodoBandeja(desglose, { con_valoracion: '1', estado: 'cerrado' })

  return <div className="space-y-5">
    <PageHeader titulo="Resumen" descripcion="Situación de soporte e inventario de la municipalidad." />
    <section aria-label="Situación de tickets" className="rounded-2xl border border-border bg-surface p-3 sm:p-4">
      <div className="mb-3 flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
        <h2 className="text-base font-bold">Situación de tickets</h2>
        <span className="text-xs text-muted-foreground">Historial completo</span>
      </div>
      {resumen.isLoading ? <SkeletonKpis cantidad={6} /> : resumen.isError ? (
        <ErrorState compacto mensaje="No pudimos cargar los indicadores de tickets." alReintentar={() => void resumen.refetch()} />
      ) : <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 xl:grid-cols-6">
        <IndicadorResumen etiqueta="Total de tickets" valor={datos?.total} icono={ListChecks} tono="principal" to="/panel/tickets?vista=todos_estados" />
        <IndicadorResumen etiqueta="Abiertos" valor={datos?.abiertos} icono={Inbox} to="/panel/tickets?vista=abiertos" />
        <IndicadorResumen etiqueta="Cerrados" valor={datos?.cerrados} icono={TicketCheck} tono="exito" to="/panel/tickets?vista=todos_estados&estado=cerrado" />
        <IndicadorResumen etiqueta="Críticos o vencidos" valor={datos?.criticos} icono={Flame} tono={datos?.criticos ? 'peligro' : 'neutro'} to="/panel/tickets?vista=criticos" />
        <IndicadorResumen etiqueta="Sin asignar" valor={datos?.sin_asignar} icono={UsersRound} tono={datos?.sin_asignar ? 'aviso' : 'neutro'} to="/panel/tickets?vista=sin_asignar" />
        <IndicadorResumen etiqueta="SLA en riesgo" valor={datos?.sla_riesgo} icono={Clock} tono={datos?.sla_riesgo ? 'aviso' : 'neutro'} to="/panel/tickets?vista=sla_riesgo" />
      </div>}
      <div className="mt-3 flex justify-end">
        <Link className="flex items-center gap-1 text-sm font-semibold text-primary-strong hover:underline" to="/panel/mis-asignaciones">
          Mis asignaciones{datos?.mios !== undefined ? ` · ${numero(datos.mios)}` : ''}<ArrowRight size={15} aria-hidden />
        </Link>
      </div>
    </section>

    <section aria-label="Indicadores ejecutivos" className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-5">
      <IndicadorResumen compacto etiqueta="Equipos con falla física confirmada" etiquetaAccesible={fallas === undefined ? undefined : `${fallas} equipos con falla física confirmada`}
        valor={fallas} icono={Wrench} tono={fallas ? 'peligro' : 'neutro'} to="/panel/tickets?vista=todos_estados&falla_fisica_confirmada=1" />
      <IndicadorResumen compacto etiqueta="Equipos obsoletos" valor={obsoletos?.total} icono={HardDrive}
        detalle={desglose && !obsoletos ? 'Estado no registrado en inventario' : undefined} to={obsoletos && enlaceInventario(obsoletos.estado)} />
      <IndicadorResumen compacto etiqueta="Técnicos disponibles" valor={disponibles === undefined ? null : `${disponibles} de ${equipo.length}`} icono={UsersRound} to="#carga-equipo" />
      <IndicadorResumen compacto etiqueta="Tickets del periodo" valor={totalPeriodo} icono={ListChecks} detalle={periodo} to={desglose && periodoBandeja(desglose)} />
      <IndicadorResumen compacto etiqueta="Satisfacción de atención" valor={cuenta == null ? null : `${numero(cuenta)}/5`} icono={Star}
        detalle={desglose ? desglose.valoraciones ? `${numero(desglose.valoraciones)} valoraciones · 30 días` : 'Sin valoraciones en el periodo' : undefined} to={reporteAtencion} />
    </section>

    <Panel titulo="Necesitan atención ya" descripcion="Hasta seis tickets de la vista seleccionada.">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <div role="group" aria-label="Tipo de atención" className="flex flex-wrap gap-1.5">
          {ATENCION.map(({ clave, etiqueta }, indice) => <button type="button" key={clave} aria-pressed={vista === indice}
            className={cn('min-h-10 rounded-lg border px-3 text-sm font-medium focus-visible:outline-2 focus-visible:outline-ring',
              vista === indice ? 'border-primary/45 bg-primary-soft text-primary-strong' : 'border-border bg-surface hover:bg-muted')}
            onClick={() => elegirVista(indice)}>{etiqueta}</button>)}
        </div>
        <Link className="flex items-center gap-1 text-sm font-semibold text-primary-strong hover:underline" to={`/panel/tickets?${atencion.destino}`}>
          Abrir vista completa <ArrowRight size={15} aria-hidden />
        </Link>
      </div>
      {urgentes.isLoading ? <SkeletonPanel filas={3} /> : urgentes.isError ? (
        <ErrorState compacto mensaje="No pudimos cargar los tickets de esta vista." alReintentar={() => void urgentes.refetch()} />
      ) : urgentes.data?.items.length ? <ul className="divide-y divide-border">
        {urgentes.data.items.map(ticket => <li key={ticket.id} className="grid min-w-0 gap-2 py-3 sm:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)_minmax(0,1fr)] sm:items-center">
          <div className="min-w-0">
            <Link to={`/panel/tickets/${ticket.id}`} className="block min-w-0 font-semibold text-primary-strong hover:underline">
              <span className="block font-mono text-xs">{ticket.codigo}</span>
              <span className="block break-words">{ticket.asunto}</span>
            </Link>
            <p className="mt-0.5 break-words text-sm text-muted-foreground">
              {[ticket.reporte_para !== 'oficina' ? ticket.afectado_nombre : null, ticket.oficina_nombre].filter(Boolean).join(' · ') || 'Afectado sin registrar'}
            </p>
          </div>
          <div className="min-w-0 text-sm"><EquipoTicket ticket={ticket} />
            <p className="mt-0.5 break-words text-muted-foreground">{ticket.tecnico_nombre || 'Sin asignar'}</p>
          </div>
          <div className="flex flex-wrap gap-1.5 sm:justify-end">
            <EstadoBadge estado={ticket.estado} tamano="sm" /><PrioridadBadge prioridad={ticket.prioridad} tamano="sm" />
          </div>
        </li>)}
      </ul> : <p className="py-4 text-sm text-muted-foreground">No hay tickets en esta vista.</p>}
    </Panel>

    <ResumenGestion resumen={gestion} />

    <section id="carga-equipo" className="scroll-mt-24" aria-label="Carga del equipo">
      <Panel titulo="Carga del equipo" descripcion="Disponibilidad según horario y ausencias. La carga compara las asignaciones con la capacidad diaria."
        acciones={<Link className="text-sm font-semibold text-primary-strong hover:underline" to="/panel/equipo-ti">Ver Equipo TI</Link>}>
        {panel.isLoading ? <SkeletonPanel filas={4} /> : panel.isError ? (
          <ErrorState compacto mensaje="No pudimos cargar el equipo." alReintentar={() => void panel.refetch()} />
        ) : !equipo.length ? <p className="text-sm text-muted-foreground">Sin integrantes activos para mostrar.</p> : (
          <ul className="divide-y divide-border">{[...equipo].sort((a, b) => b.porcentaje_carga - a.porcentaje_carga).map(tecnico =>
            <FilaTecnico key={tecnico.tecnico_id} tecnico={tecnico} />)}</ul>
        )}
      </Panel>
    </section>
  </div>
}

function FilaTecnico({ tecnico }: { tecnico: ItemPanelEquipo }) {
  const porcentaje = Math.max(0, Math.round(tecnico.porcentaje_carga))
  const apoyo = porcentaje >= 90
  const tono = apoyo ? 'peligro' : porcentaje >= 60 ? 'aviso' : 'exito'
  const sobreCupo = Math.max(0, tecnico.carga_asignados - tecnico.capacidad_diaria)
  return <li className="grid gap-2 py-3 md:grid-cols-[minmax(0,1.1fr)_minmax(0,1fr)_minmax(0,1fr)] md:items-center md:gap-4">
    <div className="flex min-w-0 items-center gap-2">
      <AvatarTecnico id={tecnico.tecnico_id} nombre={tecnico.tecnico_nombre} tieneFoto={tecnico.tiene_foto} tamano="sm" />
      <div className="min-w-0"><p className="break-words text-sm font-semibold">{tecnico.tecnico_nombre}</p>
        <DisponibilidadBadge estado={tecnico.estado} etiqueta={tecnico.etiqueta} tamano="sm" /></div>
    </div>
    <div className="min-w-0">
      <div className="flex flex-wrap justify-between gap-1 text-sm">
        <Link className="font-semibold text-primary-strong hover:underline"
          to={`/panel/tickets${consulta({ vista: 'abiertos', tecnico_id: tecnico.tecnico_id })}`}>
          {numero(tecnico.carga_asignados)} asignados
        </Link>
        <span className="tabular-nums">{porcentaje}%</span>
      </div>
      <div role="meter" aria-label={`Carga de ${tecnico.tecnico_nombre}`} aria-valuemin={0} aria-valuemax={100}
        aria-valuenow={Math.min(porcentaje, 100)} aria-valuetext={`${porcentaje}% de la capacidad diaria`}
        className="my-1 h-1.5 overflow-hidden rounded-full bg-muted">
        <div className={cn('h-full rounded-full', TONO_BARRA[tono])} style={{ width: `${Math.min(porcentaje, 100)}%` }} />
      </div>
      <p className="text-xs text-muted-foreground">{numero(tecnico.capacidad_diaria)} al día · {numero(tecnico.carga_espera)} en espera</p>
    </div>
    <div className="space-y-1 text-sm">
      {apoyo ? <p className="font-semibold text-destructive-strong">{sobreCupo ? `Necesita apoyo · ${sobreCupo} sobre el cupo` : 'Carga alta'}</p> : null}
      {tecnico.satisfaccion_atencion == null ? <p className="text-xs text-muted-foreground">Sin valoraciones</p> :
        <p className="flex items-center gap-1"><Star size={14} aria-hidden className="text-warning-strong" />
          {numero(tecnico.satisfaccion_atencion)}/5 · {numero(tecnico.valoraciones_atencion)} valoraciones</p>}
      {tecnico.ticket_actual_id && tecnico.ticket_actual_codigo ? <Link to={`/panel/tickets/${tecnico.ticket_actual_id}`}
        className="block break-words text-xs font-medium text-primary-strong hover:underline">
        Atendiendo {tecnico.ticket_actual_codigo}{tecnico.ticket_oficina ? ` · ${tecnico.ticket_oficina}` : ''}
      </Link> : null}
      {tecnico.sla_mas_critico_min != null ? <p className="text-xs text-warning-strong">
        {tecnico.sla_mas_critico_min < 0 ? 'SLA vencido' : `SLA más cercano · ${numero(Math.round(tecnico.sla_mas_critico_min))} min`}
      </p> : null}
      {tecnico.ausencias?.length ? <p className="text-xs text-muted-foreground">
        Ausencia: {tecnico.ausencias.map((ausencia: unknown) => {
          const rango = ausencia as { inicio?: string; fin?: string }
          return `${fechaNumerica(rango.inicio)} – ${fechaNumerica(rango.fin)}`
        }).join(', ')}
      </p> : null}
    </div>
  </li>
}
