import { useEffect, useRef, useState } from 'react'
import { ArrowRight, ArrowUpRight, Clock, Flame, HardDrive, Inbox, ListChecks, Star, TicketCheck, UsersRound, Wrench } from 'lucide-react'
import { Link, useSearchParams } from 'react-router-dom'
import { consulta } from '../../api/cliente'
import { useOficinas, usePanelEquipo, useResumenEjecutivo, useTickets, useZonas } from '../../api/hooks'
import type { FiltrosActivos, FiltrosTicket, ItemPanelEquipo, ResumenEjecutivo } from '../../api/tipos'
import { Select } from '../../componentes/base/Campo'
import { ErrorState, Panel, SkeletonKpis, SkeletonPanel } from '../../componentes/base/Estructura'
import { AvatarTecnico } from '../../componentes/dominio/AvatarTecnico'
import { DisponibilidadBadge, EstadoBadge, PrioridadBadge } from '../../componentes/dominio/Badge'
import { DetalleResumen, type SeleccionResumen } from '../../componentes/dominio/DetalleResumen'
import { EquipoTicket } from '../../componentes/dominio/EquipoTicket'
import { IndicadorResumen } from '../../componentes/dominio/IndicadorResumen'
import { ResumenGraficos, ResumenRankings } from '../../componentes/dominio/ResumenGestion'
import { fechaHora, fechaNumerica, numero } from '../../dominio/formato'
import { estadoRegistrado } from '../../dominio/resumen'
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
  const [parametros, setParametros] = useSearchParams()
  const [detalle, setDetalle] = useState<SeleccionResumen | null>(null)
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

  return <div className="resumen-ejecutivo grid min-w-0 grid-cols-1 items-start gap-4 md:grid-cols-12 lg:gap-5">
    <header className="flex min-w-0 flex-wrap items-end justify-between gap-4 md:col-span-12">
      <div>
        <h1 className="text-3xl font-bold tracking-tight sm:text-4xl">Resumen</h1>
        <p className="mt-1 text-sm text-muted-foreground">Mesa de Ayuda e inventario municipal</p>
      </div>
      <div className="grid w-full min-w-0 gap-2 sm:grid-cols-3 xl:w-auto xl:grid-cols-[minmax(9rem,1fr)_minmax(9rem,1fr)_minmax(11rem,1.3fr)]">
        <Select etiqueta="Periodo" value={dias} opciones={PERIODOS} onChange={e => cambiar('periodo', e.target.value)} />
        <Select etiqueta="Zona" value={ubicacion.zona_id ?? ''} placeholder="Todas las zonas"
          opciones={(zonas.data?.items ?? []).map(z => ({ valor: z.id, etiqueta: z.nombre }))} onChange={e => cambiar('zona', e.target.value)} />
        <Select etiqueta="Oficina" value={ubicacion.oficina_id ?? ''} placeholder="Todas las oficinas"
          opciones={(oficinas.data?.items ?? []).map(o => ({ valor: o.id, etiqueta: o.nombre }))} onChange={e => cambiar('oficina', e.target.value)} />
      </div>
      <div className="flex w-full flex-wrap justify-between gap-x-4 gap-y-1 border-b border-border pb-3 text-sm text-muted-foreground">
        <span>{alcance}</span><span>{datos && `Actualizado ${fechaHora(datos.actualizado_en)}`}</span>
      </div>
    </header>
    {resumen.isPending ? <div className="md:col-span-12"><SkeletonKpis cantidad={3} /></div>
    : resumen.isError || !datos ? <div className="md:col-span-12"><ErrorState compacto mensaje="No pudimos cargar el Resumen." alReintentar={() => void resumen.refetch()} /></div>
    : <>
      <section aria-label="Situación de tickets" className="grid gap-3 sm:grid-cols-3 md:col-span-12 lg:gap-4">
        <IndicadorResumen destacado etiqueta="Total de tickets" valor={datos.total} icono={ListChecks} alAbrir={() => verTickets('Total de tickets')} />
        <IndicadorResumen etiqueta="Abiertos" valor={datos.abiertos} icono={Inbox} alAbrir={() => verTickets('Tickets abiertos', { solo_abiertos: true })} />
        <IndicadorResumen etiqueta="Cerrados" valor={datos.cerrados} icono={TicketCheck} tono="exito" alAbrir={() => verTickets('Tickets cerrados', { estado: 'cerrado' })} />
      </section>
      <section aria-label="Proporción de tickets" className="rounded-xl border border-border bg-surface px-4 py-3 shadow-tarjeta md:col-span-12">
        <Proporcion datos={datos} verTickets={verTickets} />
      </section>
      <div className="flex flex-wrap justify-between gap-2 text-sm md:col-span-12">
        <h2 className="font-semibold">Operación actual</h2><span className="text-muted-foreground">{ambito}</span>
      </div>
      <section aria-label="Indicadores operativos" className="grid grid-cols-2 gap-3 md:col-span-12 lg:grid-cols-4 lg:gap-4">
        {([['criticos', Flame, 'peligro'], ['sin_asignar', UsersRound, 'aviso'], ['sla_riesgo', Clock, 'aviso']] as const).map(([clave, Icono, tono]) => {
          const item = ATENCION.find(estado => estado.clave === clave)!
          return <IndicadorResumen key={clave} compacto etiqueta={item.etiqueta} valor={datos[clave]} icono={Icono}
            tono={datos[clave] ? tono : undefined} alAbrir={() => verActuales(item.etiqueta, item.filtro)} />
        })}
        <IndicadorResumen compacto etiqueta="Mis asignaciones" valor={datos.mios} icono={Inbox} detalle="Personal"
          alAbrir={() => verActuales('Mis asignaciones', { tecnico_id: datos.tecnico_id, solo_abiertos: true })} />
      </section>
      <div className="grid min-w-0 items-start gap-4 md:col-span-12 xl:grid-cols-12 lg:gap-5">
        <ResumenGraficos datos={datos} base={base} alcance={alcance} abrir={abrir} />
      </div>
      <section className="min-w-0 md:col-span-12">
        <Panel titulo="Estado del inventario" descripcion={`Inventario actual · ${ambito}. Las fallas confirmadas corresponden al periodo elegido.`}>
          <Inventario datos={datos} ubicacion={ubicacion} puedeVer={sesion.puede('equipos.ver')}
            abrirInventario={(titulo, filtros) => abrir({ tipo: 'inventario', titulo, filtros: { ...ubicacion, ...filtros }, contexto: `Inventario actual · ${ambito}` })}
            verFallas={() => verTickets('Equipos con falla física confirmada', { agrupar_fallas: true })} />
        </Panel>
      </section>
      <div className="grid min-w-0 items-start gap-4 md:col-span-12 lg:grid-cols-12 lg:gap-5">
        <ResumenRankings datos={datos} base={base} alcance={alcance} abrir={abrir} />
      </div>
      <div className="grid min-w-0 items-start gap-4 md:col-span-12 xl:grid-cols-12 lg:gap-5">
        <div className="min-w-0 xl:col-span-7"><Atencion datos={datos} filtros={ubicacion} verTickets={verActuales} /></div>
        <div className="min-w-0 space-y-4 xl:col-span-5">
          <Panel titulo="Carga del Equipo TI" descripcion="Disponibilidad actual de toda la municipalidad.">
            {equipo.isPending ? <SkeletonPanel filas={3} /> : equipo.isError ? (
              <ErrorState compacto mensaje="No pudimos cargar el equipo." alReintentar={() => void equipo.refetch()} />
            ) : <Equipo equipo={equipo.data?.items ?? []} abrir={abrir} />}
          </Panel>
          <Satisfaccion promedio={datos.satisfaccion_promedio} cantidad={datos.gestion.valoraciones} periodo={periodo}
            abrir={() => verTickets('Valoraciones de atención', { estado: 'cerrado', con_valoracion: true })} />
        </div>
      </div>
    </>}
    <DetalleResumen seleccion={detalle} cerrar={() => setDetalle(null)} restaurarFoco={() => foco.current?.focus({ preventScroll: true })}
      filaTecnico={tecnico => <FilaTecnico key={tecnico.tecnico_id} tecnico={tecnico} />} />
  </div>
}

type VerTickets = (titulo: string, filtros?: FiltrosTicket) => void

function Proporcion({ datos, verTickets }: { datos: ResumenEjecutivo; verTickets: VerTickets }) {
  const abiertos = datos.total ? 100 * datos.abiertos / datos.total : 0
  const cerrados = datos.total ? 100 * datos.cerrados / datos.total : 0
  const porcentaje = new Intl.NumberFormat('es-PE', { style: 'percent', maximumFractionDigits: 1 })
  return <div className="space-y-2">
    <div className="flex flex-wrap justify-between gap-2 text-sm">
      <button className="inline-flex items-center gap-2 font-semibold hover:underline" onClick={() => verTickets('Tickets abiertos', { solo_abiertos: true })}>
        <span className="inline-block size-3 rounded-full bg-resumen-abierto shadow-[0_0_6px_rgba(59,122,217,0.3)]" aria-hidden />
        {numero(datos.abiertos)} abiertos · {porcentaje.format(abiertos / 100)}
      </button>
      <button className="inline-flex items-center gap-2 font-semibold hover:underline" onClick={() => verTickets('Tickets cerrados', { estado: 'cerrado' })}>
        <span className="inline-block size-3 rounded-full bg-resumen-cerrado shadow-[0_0_6px_rgba(34,166,122,0.3)]" aria-hidden />
        {numero(datos.cerrados)} cerrados · {porcentaje.format(cerrados / 100)}
      </button>
    </div>
    <div className="resumen-barra-proporcion" aria-hidden>
      <span className="bg-resumen-abierto" style={{ width: `${abiertos}%` }} /><span className="bg-resumen-cerrado" style={{ width: `${cerrados}%` }} />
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
    { etiqueta: 'Operativos', estado: estadoRegistrado(gestion, 'operativo'), tono: 'exito' },
    { etiqueta: 'En reparación', estado: estadoRegistrado(gestion, 'en reparación'), tono: 'aviso' },
    { etiqueta: 'Inoperativos', estado: estadoRegistrado(gestion, 'inoperativo'), tono: 'peligro' },
  ] as const
  const destacados = new Set(estados.map(item => item.estado?.estado))
  const restantes = gestion.inventario.filter(item => !destacados.has(item.estado ?? undefined) || !item.estado)
  const total = gestion.inventario.reduce((suma, item) => suma + item.total, 0)
  return <>
    <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-6">
      <IndicadorResumen compacto etiqueta="Registrados" valor={total} icono={HardDrive}
        alAbrir={puedeVer ? () => abrirInventario('Equipos registrados', ubicacion) : undefined} />
      {estados.map(({ etiqueta, estado, tono }) => <IndicadorResumen key={etiqueta} compacto etiqueta={etiqueta}
        valor={estado?.total} icono={HardDrive} tono={tono} detalle={estado ? undefined : 'Estado sin registrar'}
        alAbrir={puedeVer && estado ? () => abrirInventario(etiqueta, { estado: estado.estado }) : undefined} />)}
      <IndicadorResumen compacto etiqueta="Equipos con falla física confirmada" valor={datos.fallas} icono={Wrench}
        tono={datos.fallas ? 'peligro' : undefined} alAbrir={verFallas} />
      <IndicadorResumen compacto etiqueta="Datos pendientes" valor={gestion.inventario_faltantes} icono={ListChecks} tono="aviso"
        alAbrir={puedeVer ? () => abrirInventario('Equipos con datos pendientes', { solo_faltantes: true }) : undefined} />
    </div>
    {restantes.length ? <details className="mt-3 text-sm">
      <summary className="cursor-pointer font-semibold text-primary-strong">Otros estados del inventario</summary>
      <ul className="mt-2 flex flex-wrap gap-x-5 gap-y-2">{restantes.map(({ estado, total }) => <li key={estado ?? 'sin-estado'}>
        {estado && puedeVer ? <button className="text-primary-strong hover:underline"
          onClick={() => abrirInventario(estado, { estado })}>{estado} · {numero(total)}</button>
        : <span>{estado || 'Sin estado registrado'} · {numero(total)}</span>}
      </li>)}</ul>
    </details> : null}
  </>
}

function Atencion({ datos, filtros, verTickets }: { datos: ResumenEjecutivo; filtros: FiltrosTicket; verTickets: VerTickets }) {
  const [vista, setVista] = useState(0)
  const atencion = ATENCION[vista]
  const urgentes = useTickets({ ...filtros, ...atencion.filtro, orden: 'urgencia', por_pagina: 5 }, true, false)
  const abrir = () => verTickets(atencion.etiqueta, atencion.filtro)
  return <Panel titulo="Atención prioritaria" descripcion="Casos abiertos que requieren intervención · ubicación seleccionada.">
    <div className="flex flex-wrap gap-2" role="group" aria-label="Tipo de atención">
      {ATENCION.map((item, i) => <button key={item.clave} type="button" aria-pressed={i === vista}
        className="atencion-boton"
        onClick={() => setVista(i)}>{item.etiqueta} <span className="atencion-numero">{numero(datos[item.clave])}</span></button>)}
    </div>
    {urgentes.isPending ? <SkeletonPanel filas={3} /> : urgentes.isError ? <ErrorState compacto mensaje="No pudimos cargar las prioridades."
      alReintentar={() => void urgentes.refetch()} /> : urgentes.data?.items.length ? <ul className="mt-2 divide-y divide-border">
      {urgentes.data.items.map(ticket => <li key={ticket.id} className="grid gap-2 py-3 sm:grid-cols-[minmax(0,1.2fr)_minmax(0,0.95fr)_auto] sm:items-center">
        <div className="min-w-0 break-words text-sm">
          <Link to={`/panel/tickets/${ticket.id}`} className="font-semibold text-primary-strong hover:underline">
            <span className="block font-mono text-xs">{ticket.codigo}</span>{ticket.asunto}
          </Link>
          <p className="text-muted-foreground">{[ticket.reporte_para !== 'oficina' ? ticket.afectado_nombre : null, ticket.oficina_nombre].filter(Boolean).join(' · ') || 'Afectado sin registrar'}</p>
        </div>
        <div className="min-w-0 text-sm"><EquipoTicket ticket={ticket} /><p className="break-words text-muted-foreground">{ticket.tecnico_nombre || 'Sin asignar'}</p></div>
        <div className="flex flex-wrap gap-1"><EstadoBadge estado={ticket.estado} tamano="sm" /><PrioridadBadge prioridad={ticket.prioridad} tamano="sm" /></div>
      </li>)}
    </ul> : <p className="py-4 text-sm text-muted-foreground">No hay tickets en esta vista.</p>}
    <div className="flex flex-wrap items-center justify-between gap-3 border-t border-border pt-3 text-sm">
      <button className="font-semibold text-primary-strong hover:underline" onClick={abrir}>Consultar {numero(datos[atencion.clave])} registros</button>
      <Link className="font-semibold text-primary-strong hover:underline"
        to={`/panel/tickets${consulta({ vista: 'todos_estados', ...filtros, ...atencion.filtro, solo_abiertos: '1' })}`}>
        Abrir bandeja <ArrowUpRight size={14} className="inline" aria-hidden />
      </Link>
    </div>
  </Panel>
}

function Equipo({ equipo, abrir }: { equipo: ItemPanelEquipo[]; abrir: (seleccion: SeleccionResumen) => void }) {
  const disponibles = equipo.filter(tecnico => tecnico.estado === 'disponible').length
  const prioridad = [...equipo].sort((a, b) => b.porcentaje_carga - a.porcentaje_carga).slice(0, 3)
  return <>
    <div className="flex flex-wrap items-baseline justify-between gap-2 pb-2">
      <p><strong className="text-2xl tabular-nums">{numero(disponibles)} de {numero(equipo.length)}</strong> <span className="text-sm text-muted-foreground">disponibles</span></p>
      <button className="text-sm font-semibold text-primary-strong hover:underline"
        onClick={() => abrir({ tipo: 'equipo', titulo: 'Disponibilidad y carga del Equipo TI', equipo, contexto: 'Estado actual · Toda la municipalidad' })}>
        Consultar equipo <ArrowRight size={14} className="inline" aria-hidden />
      </button>
    </div>
    <ul className="divide-y divide-border">{prioridad.map(tecnico => <FilaTecnico key={tecnico.tecnico_id} tecnico={tecnico} />)}</ul>
  </>
}

function FilaTecnico({ tecnico }: { tecnico: ItemPanelEquipo }) {
  const porcentaje = Math.max(0, Math.round(tecnico.porcentaje_carga))
  const tono = porcentaje >= 90 ? 'bg-destructive' : porcentaje >= 60 ? 'bg-warning' : 'bg-success'
  const plazo = tecnico.sla_mas_critico_min
  return <li className="py-2.5">
    <div className="flex flex-wrap items-start justify-between gap-2">
      <div className="flex min-w-0 items-center gap-2">
        <AvatarTecnico id={tecnico.tecnico_id} nombre={tecnico.tecnico_nombre} tieneFoto={tecnico.tiene_foto} tamano="sm" />
        <div className="min-w-0"><p className="break-words text-sm font-semibold">{tecnico.tecnico_nombre}</p>
          <DisponibilidadBadge estado={tecnico.estado} etiqueta={tecnico.etiqueta} tamano="sm" /></div>
      </div>
      <Link className="text-sm font-semibold text-primary-strong hover:underline" to={`/panel/tickets${consulta({ vista: 'abiertos', tecnico_id: tecnico.tecnico_id })}`}>
        {numero(tecnico.carga_asignados)} asignados
      </Link>
    </div>
    <div className="mt-2 h-1.5 rounded-full bg-muted" role="meter" aria-label={`Carga de ${tecnico.tecnico_nombre}`}
      aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.min(porcentaje, 100)} aria-valuetext={`${porcentaje}% de la capacidad diaria`}>
      <div className={cn('h-full rounded-full', tono)} style={{ width: `${Math.min(porcentaje, 100)}%` }} />
    </div>
    <div className="mt-1 flex flex-wrap gap-x-3 text-sm text-muted-foreground">
      <span>{porcentaje}% · {numero(tecnico.capacidad_diaria)} al día · {numero(tecnico.carga_espera)} en espera</span>
      {porcentaje >= 90 ? <strong className="text-destructive-strong">Necesita apoyo</strong> : null}
      {plazo != null ? <span className="text-warning-strong">{plazo <= 0 ? 'SLA vencido' : `SLA más cercano · ${numero(Math.ceil(plazo))} min`}</span> : null}
      {tecnico.satisfaccion_atencion != null ? <span>{numero(tecnico.satisfaccion_atencion)}/5 · {numero(tecnico.valoraciones_atencion)} valoraciones</span> : null}
      {tecnico.ticket_actual_id ? <Link to={`/panel/tickets/${tecnico.ticket_actual_id}`} className="text-primary-strong hover:underline">{tecnico.ticket_actual_codigo}</Link> : null}
      {tecnico.ausencias?.length ? <span>Ausencia registrada</span> : null}
    </div>
  </li>
}

function Satisfaccion({ promedio, cantidad, periodo, abrir }: { promedio: number | null; cantidad: number; periodo: string; abrir: () => void }) {
  return <Panel titulo="Satisfacción de atención" descripcion={periodo}>
    <button onClick={abrir} className="resumen-satisfaccion group flex w-full min-w-0 flex-wrap items-center justify-between gap-3 rounded-lg border border-border bg-surface-2 p-3 text-left hover:border-primary">
      <span className="min-w-0">
        <span className="block text-3xl font-bold tabular-nums">{promedio == null ? '—' : `${numero(promedio)}/5`}</span>
        <span className="text-sm text-muted-foreground">{cantidad ? `${numero(cantidad)} valoraciones` : 'Sin valoraciones en el periodo'}</span>
      </span>
      {promedio != null ? <span className="flex gap-1 text-warning-strong" aria-label={`${numero(promedio)} de 5 estrellas`}>
        {Array.from({ length: 5 }, (_, i) => <span className="relative" key={i} aria-hidden>
          <Star size={20} /><span className="absolute inset-y-0 left-0 overflow-hidden" style={{ width: `${Math.min(1, Math.max(0, promedio - i)) * 100}%` }}>
            <Star size={20} className="max-w-none fill-current" />
          </span>
        </span>)}
      </span> : null}
      <ArrowUpRight size={17} aria-hidden className="text-primary-strong" />
    </button>
  </Panel>
}
