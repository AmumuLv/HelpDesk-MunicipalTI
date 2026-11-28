import { useEffect, useId, useState, type KeyboardEvent } from 'react'
import { useQuery } from '@tanstack/react-query'
import { api } from '../../api/cliente'
import { ArrowRight, Check, ChevronRight, Search, X } from 'lucide-react'
import { useNavigate } from 'react-router-dom'
import { useCatalogoEquipos, useSugerenciasTickets, useTicket, useTickets } from '../../api/hooks'
import type { FiltrosTicket, SugerenciaTicket } from '../../api/tipos'
import { CRITERIOS_TICKETS, CRITERIO_POR_CLAVE, GRUPOS_BUSQUEDA, fechaCalendario, normalizarBusqueda, type Criterio, type Opcion, type RegresoExplorador } from '../../dominio/exploradorTickets'
import { estadoDe } from '../../dominio/estados'
import { numero } from '../../dominio/formato'
import { cn } from '../../lib/cn'
import { Button } from '../base/Button'
import { Input, Select } from '../base/Campo'
import { ErrorState, SkeletonPanel } from '../base/Estructura'
import { DialogModal, Sheet } from '../base/Sobreposiciones'
import { EstadoBadge, PrioridadBadge, SlaBadge } from './Badge'
import { EquipoTicket } from './EquipoTicket'
import { FechasTicket } from './FechasTicket'

const FILA_OPCION = 'flex w-full items-start justify-between gap-3 rounded-md px-3 py-2 text-left text-sm hover:bg-muted focus-visible:bg-muted'
const TI = new Set(['tecnico_id', 'participante_id', 'solucion_por_id', 'cerrado_por_id'])
const ETIQUETA_GRUPOS: Record<string, string> = { estado: 'Estados', oficina_id: 'Oficinas', zona_id: 'Zonas', categoria: 'Categorías', activo_id: 'Equipos', conjunto_id: 'Conjuntos', tecnico_id: 'Técnicos', sistema_afectado: 'Programas' }

function useTermino(texto: string) {
  const [termino, setTermino] = useState('')
  useEffect(() => {
    const demora = window.setTimeout(() => setTermino(texto.trim()), 250)
    return () => window.clearTimeout(demora)
  }, [texto])
  return termino
}

function contexto(parametros: URLSearchParams) {
  return { zona_id: parametros.get('zona_id') ?? undefined, oficina_id: parametros.get('oficina_id') ?? undefined, conjunto_id: parametros.get('conjunto_id') ?? undefined }
}

type AccionBusqueda = { id: string; grupo: SugerenciaTicket['grupo']; nombre: string; detalle: string; filtro?: string }
function accionesDe(item: SugerenciaTicket): AccionBusqueda[] {
  if (item.grupo === 'tickets') return [item]
  if (item.grupo === 'personas') {
    const criterios = ['afectado_id', 'reportante_id', ...(item.ti ? ['tecnico_id', 'participante_id', 'solucion_por_id', 'cerrado_por_id'] : [])]
    return criterios.map(filtro => ({ ...item, filtro, detalle: [CRITERIO_POR_CLAVE[filtro].etiqueta, item.detalle].filter(Boolean).join(' · ') }))
  }
  const filtro = { conjuntos: 'conjunto_id', equipos: 'activo_id', componentes: 'activo_id', oficinas: 'oficina_id', zonas: 'zona_id' }[item.grupo]
  return [{ ...item, filtro }]
}

export function BuscadorTickets({ texto, parametros, buscar, seleccionar, verTicket }: {
  texto: string; parametros: URLSearchParams; buscar: (texto: string) => void
  seleccionar: (clave: string, valor: string) => void; verTicket: (id: string) => void
}) {
  const [borrador, setBorrador] = useState(texto)
  const [abierto, setAbierto] = useState(false)
  const [resaltado, setResaltado] = useState(-1)
  const lista = useId()
  const control = useId()
  const termino = useTermino(borrador)
  const puedeBuscar = abierto && termino.length >= 2 && termino === borrador.trim()
  const sugerencias = useSugerenciasTickets({ texto: termino, ...contexto(parametros) }, puedeBuscar)
  const items = puedeBuscar ? (sugerencias.data?.items ?? []).flatMap(accionesDe) : []
  const grupos = Object.keys(GRUPOS_BUSQUEDA) as SugerenciaTicket['grupo'][]
  const opciones = grupos.flatMap(grupo => items.filter(item => item.grupo === grupo))
  const seleccion = opciones[resaltado]
  useEffect(() => { setBorrador(texto); setResaltado(-1) }, [texto])
  useEffect(() => {
    if (resaltado >= 0 && abierto) document.getElementById(`${lista}-${resaltado}`)?.scrollIntoView({ block: 'nearest' })
  }, [abierto, lista, resaltado])

  function elegir(item: AccionBusqueda) {
    if (item.filtro) {
      seleccionar(item.filtro, item.id)
      setBorrador(texto)
    } else {
      verTicket(item.id)
    }
    setAbierto(false)
    setResaltado(-1)
  }

  function teclado(evento: KeyboardEvent<HTMLInputElement>) {
    if (evento.key === 'Escape') {
      setAbierto(false)
      setResaltado(-1)
    } else if (evento.key === 'ArrowDown' || evento.key === 'ArrowUp') {
      evento.preventDefault()
      setAbierto(true)
      setResaltado(indice => Math.max(-1, Math.min(opciones.length - 1, indice + (evento.key === 'ArrowDown' ? 1 : -1))))
    } else if (evento.key === 'Enter') {
      evento.preventDefault()
      if (abierto && seleccion) elegir(seleccion)
      else { buscar(borrador.trim()); setAbierto(false); setResaltado(-1) }
    }
  }

  return <form role="search" className="relative min-w-0" onSubmit={evento => { evento.preventDefault(); buscar(borrador.trim()); setAbierto(false) }}>
    <label htmlFor={control} className="sr-only">Buscar tickets</label>
    <div className="flex min-w-0 items-center gap-2 rounded-lg border border-input bg-surface px-3 focus-within:border-accion">
      <Search className="shrink-0 text-muted-foreground" size={18} aria-hidden />
      <input id={control} value={borrador} role="combobox" type="text" autoComplete="off" maxLength={150}
        aria-autocomplete="list" aria-expanded={abierto && opciones.length > 0} aria-controls={lista}
        aria-activedescendant={abierto && seleccion ? `${lista}-${resaltado}` : undefined}
        className="h-11 min-w-0 flex-1 bg-transparent text-sm outline-none"
        placeholder="Código, asunto, persona, oficina o equipo"
        onFocus={() => setAbierto(true)} onBlur={() => setAbierto(false)} onKeyDown={teclado}
        onChange={evento => { setBorrador(evento.target.value); setAbierto(true); setResaltado(-1) }} />
      {borrador ? <button type="button" aria-label="Borrar búsqueda" className="shrink-0 text-muted-foreground hover:text-foreground"
        onClick={() => { setBorrador(''); buscar(''); setAbierto(false) }}><X size={16} aria-hidden /></button> : null}
      <Button type="submit" variante="fantasma" tamano="sm">Buscar</Button>
    </div>
    <div id={lista} role="listbox" aria-label="Sugerencias de tickets" hidden={!abierto || !opciones.length}
      className="absolute inset-x-0 top-full z-30 mt-1 max-h-80 overflow-y-auto rounded-lg border border-border bg-surface p-2 shadow-dialogo">
      {grupos.map(grupo => {
        const filas = opciones.filter(item => item.grupo === grupo)
        return filas.length ? <div key={grupo} role="group" aria-label={GRUPOS_BUSQUEDA[grupo]}>
          <div className="px-3 py-1.5 text-xs font-semibold text-muted-foreground" aria-hidden>{GRUPOS_BUSQUEDA[grupo]}</div>
          {filas.map(item => {
            const indice = opciones.indexOf(item)
            return <div key={`${item.id}-${item.filtro ?? 'ticket'}`} id={`${lista}-${indice}`} role="option" aria-selected={indice === resaltado}
              className={cn(FILA_OPCION, 'cursor-pointer', indice === resaltado && 'bg-primary-soft text-primary-strong')}
              onMouseDown={evento => evento.preventDefault()} onClick={() => elegir(item)}>
              <span className="min-w-0 break-words"><strong>{item.nombre}</strong><span className="block text-muted-foreground">{item.detalle}</span></span>
              <ChevronRight className="shrink-0" size={15} aria-hidden />
            </div>
          })}
        </div> : null
      })}
    </div>
  </form>
}

export function MenuFiltrosTickets({ abierto, clave, parametros, categorias, puedeVerEquipos, puedeVerUsuarios, soloTecnico, cambiarCriterio, aplicar, cerrar, restaurarFoco }: {
  abierto: boolean; clave: string | null; parametros: URLSearchParams; categorias: string[]; puedeVerEquipos: boolean; puedeVerUsuarios: boolean; soloTecnico: boolean
  cambiarCriterio: (clave: string | null) => void; aplicar: (cambios: Record<string, string[]>) => void; cerrar: () => void; restaurarFoco: () => void
}) {
  const criterio = clave ? CRITERIO_POR_CLAVE[clave] : undefined
  const [busqueda, setBusqueda] = useState('')
  const accesibles = CRITERIOS_TICKETS.filter(item =>
    (item.clave !== 'relacion_historial' || parametros.has('historial_usuario_id')) &&
    (puedeVerUsuarios || item.clave !== 'historial_usuario_id') && (!soloTecnico || !['tecnico_id', 'sin_asignar'].includes(item.clave)) &&
    (puedeVerEquipos || !['activo_id', 'conjunto_id', 'codigo_patrimonial'].includes(item.clave)))
  useEffect(() => { if (!abierto) setBusqueda('') }, [abierto])
  return <DialogModal abierto={abierto} alCerrar={cerrar} restaurarFoco={restaurarFoco}
    titulo={criterio?.etiqueta ?? 'Añadir filtro'} descripcion={criterio ? 'Selecciona los valores que quieras consultar.' : 'Busca un criterio para combinarlo con los filtros actuales.'} tamano="sm">
    {criterio ? <>
      <button type="button" className="mb-3 text-sm font-semibold text-primary-strong hover:underline" onClick={() => cambiarCriterio(null)}>Todos los criterios</button>
      <EditorFiltro key={criterio.clave} criterio={criterio} parametros={parametros} categorias={categorias}
        aplicar={cambios => { aplicar(cambios); cerrar() }} />
    </> : <div className="space-y-2">
      <Input etiqueta="Buscar criterio" value={busqueda} onChange={evento => setBusqueda(evento.target.value)} />
      <ul className="divide-y divide-border">{accesibles.filter(item => normalizarBusqueda(item.etiqueta).includes(normalizarBusqueda(busqueda))).map(item => (
        <li key={item.clave}><button type="button" className={FILA_OPCION} onClick={() => cambiarCriterio(item.clave)}>
          {item.etiqueta}<ChevronRight size={15} aria-hidden />
        </button></li>
      ))}</ul>
    </div>}
  </DialogModal>
}

function EditorFiltro({ criterio, parametros, categorias, aplicar }: {
  criterio: Criterio; parametros: URLSearchParams; categorias: string[]; aplicar: (cambios: Record<string, string[]>) => void
}) {
  const [buscar, setBuscar] = useState('')
  const [seleccion, setSeleccion] = useState(() => parametros.getAll(criterio.clave))
  const [desde, setDesde] = useState(() => criterio.fechas ? parametros.get(criterio.fechas[0]) ?? (parametros.get('fecha_por') === (criterio.clave === 'cierre' ? 'cierre' : null) ? parametros.get('fecha_desde') : null) ?? '' : '')
  const [hasta, setHasta] = useState(() => criterio.fechas ? parametros.get(criterio.fechas[1]) ?? (parametros.get('fecha_por') === (criterio.clave === 'cierre' ? 'cierre' : null) ? parametros.get('fecha_hasta') : null) ?? '' : '')
  const termino = useTermino(buscar)
  const sugerencias = useSugerenciasTickets({ texto: termino, ...contexto(parametros) },
    Boolean(criterio.grupos && termino.length >= 2 && termino === buscar.trim()))
  const seleccionadas = useSugerenciasTickets({ ids: seleccion.filter(valor => /^[\da-f]{24}$/i.test(valor)).slice(0, 20) }, Boolean(criterio.grupos && seleccion.length))
  const catalogo = useCatalogoEquipos()
  const cierres = useQuery({
    queryKey: ['tickets', 'responsables-cierre'],
    queryFn: () => api.obtener<{ items: { id: string; nombre: string }[] }>('/tickets/responsables-cierre'),
    enabled: criterio.clave === 'cerrado_por_id', retry: false,
  })
  const porCatalogo: Opcion[] | undefined = criterio.clave === 'categoria'
    ? [...new Set([...categorias, '__sin_categoria__', ...seleccion])].map(valor => ({ valor, etiqueta: valor === '__sin_categoria__' ? 'Sin clasificar' : valor }))
    : criterio.clave === 'tipo_activo'
      ? [...new Set([...(catalogo.data?.tipos_dispositivo ?? []).map(item => item.valor), ...seleccion])].map(valor => ({ valor, etiqueta: valor }))
      : criterio.opciones
  const deReferencias = [...(seleccionadas.data?.items ?? []), ...(termino === buscar.trim() ? sugerencias.data?.items ?? [] : [])]
    .filter(item => criterio.grupos?.includes(item.grupo) && (!TI.has(criterio.clave) || item.ti))
    .map(item => ({ valor: item.id, etiqueta: item.nombre, detalle: item.detalle }))
  const deCierre = (cierres.data?.items ?? []).filter(item => normalizarBusqueda(item.nombre).includes(normalizarBusqueda(buscar)))
    .slice(0, 20).map(item => ({ valor: item.id, etiqueta: item.nombre, detalle: 'Historial de cierres' }))
  const opciones = porCatalogo?.filter(item => normalizarBusqueda(item.etiqueta).includes(normalizarBusqueda(buscar))) ??
    [...new Map([...deCierre, ...deReferencias].map(item => [item.valor, item])).values()]

  function alternar(valor: string) {
    setSeleccion(anterior => anterior.includes(valor) ? anterior.filter(item => item !== valor) :
      criterio.multiple ? [...anterior, valor].slice(0, 20) : [valor])
  }

  if (criterio.fechas) {
    const claves = criterio.fechas
    const hoy = fechaCalendario()
    const rangos = [
      ['Hoy', hoy], ['Últimos 7 días', fechaCalendario(-6)], ['Últimos 30 días', fechaCalendario(-29)],
      ['Mes actual', `${hoy.slice(0, 7)}-01`], ['Año actual', `${hoy.slice(0, 4)}-01-01`],
    ]
    return <form className="space-y-3" onSubmit={evento => {
      evento.preventDefault()
      aplicar({ [claves[0]]: desde ? [desde] : [], [claves[1]]: hasta ? [hasta] : [] })
    }}>
      <div className="flex flex-wrap gap-1.5">{rangos.map(([nombre, inicio]) => <Button type="button" tamano="sm" key={nombre}
        onClick={() => { setDesde(inicio); setHasta(hoy) }}>{nombre}</Button>)}</div>
      <div className="grid gap-2 sm:grid-cols-2">
        <Input etiqueta="Desde" type="date" value={desde} max={hasta || undefined} onChange={e => setDesde(e.target.value)} />
        <Input etiqueta="Hasta" type="date" value={hasta} min={desde || undefined} onChange={e => setHasta(e.target.value)} />
      </div>
      <Button type="submit" variante="primario">Aplicar filtro</Button>
    </form>
  }

  if (!criterio.grupos && !porCatalogo) return <form className="space-y-3" onSubmit={evento => {
    evento.preventDefault()
    aplicar({ [criterio.clave]: seleccion.map(valor => valor.trim()).filter(Boolean) })
  }}>
    <Input etiqueta={criterio.etiqueta} value={seleccion[0] ?? ''} maxLength={criterio.clave === 'codigo_patrimonial' ? 60 : 120}
      onChange={evento => setSeleccion([evento.target.value])} />
    <Button type="submit" variante="primario">Aplicar filtro</Button>
  </form>

  const usaBuscador = criterio.grupos || (porCatalogo?.length ?? 0) > 8
  return <div className="space-y-3">
    {usaBuscador ? <Input etiqueta={`Buscar ${criterio.etiqueta.toLowerCase()}`} value={buscar}
      onChange={evento => setBuscar(evento.target.value)} maxLength={150} /> : null}
    {opciones.length ? <ul className="max-h-52 divide-y divide-border overflow-auto">{opciones.map(item => (
      <li key={item.valor}><button type="button" className={cn(FILA_OPCION, seleccion.includes(item.valor) && 'bg-primary-soft text-primary-strong')}
        aria-pressed={seleccion.includes(item.valor)} onClick={() => alternar(item.valor)}>
        <span className="min-w-0 break-words">{item.etiqueta}{item.detalle ? <span className="block text-muted-foreground">{item.detalle}</span> : null}</span>
        {seleccion.includes(item.valor) ? <Check size={16} aria-hidden className="shrink-0" /> : null}
      </button></li>
    ))}</ul> : <p className="text-sm text-muted-foreground">{criterio.grupos && buscar.trim().length < 2 ? 'Escribe dos caracteres para buscar.' : 'No hay coincidencias.'}</p>}
    <div className="flex flex-wrap items-center justify-between gap-2">
      <span className="text-sm text-muted-foreground">{numero(seleccion.length)} seleccionados</span>
      <Button variante="primario" onClick={() => aplicar({ [criterio.clave]: seleccion })}>Aplicar filtro</Button>
    </div>
  </div>
}

export function FacetasTickets({ abierto, filtros, cerrar, restaurarFoco, seleccionar }: {
  abierto: boolean; filtros: FiltrosTicket; cerrar: () => void; restaurarFoco: () => void; seleccionar: (campo: string, valor: string) => void
}) {
  const [grupo, setGrupo] = useState('estado')
  const facetas = useTickets({ ...filtros, explorar: true, solo_conteo: true, incluir_resumen: false }, abierto, false)
  const filas = facetas.data?.facetas?.[grupo] ?? []
  return <Sheet abierto={abierto} alCerrar={cerrar} restaurarFoco={restaurarFoco} className="right-0" titulo="Explorar resultados"
    descripcion="Distribución de la consulta completa. Se muestran hasta doce valores por criterio.">
    <Select etiqueta="Distribuir por" value={grupo} opciones={Object.entries(ETIQUETA_GRUPOS).map(([valor, etiqueta]) => ({ valor, etiqueta }))}
      onChange={evento => setGrupo(evento.target.value)} />
    {facetas.isPending ? <SkeletonPanel filas={4} /> : facetas.isError ? <ErrorState compacto mensaje="No se pudo cargar la distribución." alReintentar={() => void facetas.refetch()} /> : <>
      <p className="my-3 text-sm text-muted-foreground">{numero(facetas.data?.total ?? 0)} tickets en esta consulta</p>
      {filas.length ? <ul className="divide-y divide-border">{filas.map(fila => (
        <li key={fila.valor}><button type="button" className={FILA_OPCION} onClick={() => { seleccionar(grupo, fila.valor); cerrar() }}>
          <span className="min-w-0 break-words">{grupo === 'estado' ? estadoDe(fila.valor).texto : fila.valor === '__sin_categoria__' ? 'Sin clasificar' : fila.nombre}</span>
          <strong className="shrink-0 tabular-nums">{numero(fila.total)}</strong>
        </button></li>
      ))}</ul> : <p className="text-sm text-muted-foreground">Sin registros para este criterio.</p>}
    </>}
  </Sheet>
}

export function TicketEnVistaRapida({ id, cerrar, restaurarFoco, regreso }: {
  id: string | undefined; cerrar: () => void; restaurarFoco: () => void; regreso: () => RegresoExplorador
}) {
  const ticket = useTicket(id)
  const navegar = useNavigate()
  const datos = id ? ticket.data : undefined
  return <Sheet abierto={Boolean(id)} alCerrar={cerrar} restaurarFoco={restaurarFoco} className="right-0" ancho="lg"
    titulo={datos?.codigo ?? 'Vista rápida del ticket'} descripcion={datos?.asunto ?? 'Resumen de la incidencia.'}
    pie={datos ? <Button variante="primario" icono={<ArrowRight size={16} aria-hidden />}
      onClick={() => navegar(`/panel/tickets/${datos.id}`, { state: { regresoExplorador: regreso() } })}>
      Abrir ticket completo
    </Button> : undefined}>
    {ticket.isPending ? <SkeletonPanel filas={4} /> : ticket.isError ? <ErrorState compacto mensaje="No se pudo abrir el ticket."
      alReintentar={() => void ticket.refetch()} /> : datos ? <div className="space-y-5">
      <div className="flex flex-wrap gap-2">
        <EstadoBadge estado={datos.estado} /><PrioridadBadge prioridad={datos.prioridad} />
        {datos.sla ? <SlaBadge estado={datos.sla.estado} minutos={datos.sla.minutos_restantes}
          activo={datos.sla.activo} modo={datos.sla.modo} /> : null}
      </div>
      <div><h3 className="font-semibold">Descripción</h3><p className="mt-1 whitespace-pre-wrap break-words">{datos.descripcion || 'Sin descripción registrada'}</p></div>
      <dl className="grid gap-3 rounded-lg border border-border bg-surface-2 p-4 sm:grid-cols-2">
        {([
          ['Persona afectada', datos.reporte_para === 'oficina' ? 'Reporte de oficina' : datos.afectado_nombre],
          ['Reportante', datos.reportante_nombre], ['Oficina', datos.oficina_nombre], ['Zona', datos.zona_nombre],
          ['Técnico responsable', datos.tecnico_nombre || 'Sin asignar'], ['Conjunto', datos.conjunto_nombre],
          ['Programa o sistema', datos.sistema_afectado], ['Valoración', datos.satisfaccion == null ? null : `${datos.satisfaccion}/5`],
        ] as const).map(([titulo, valor]) => <div key={titulo}><dt className="text-sm text-muted-foreground">{titulo}</dt>
          <dd className="break-words font-medium">{valor || '—'}</dd></div>)}
      </dl>
      <div><h3 className="font-semibold">Equipo y fechas</h3><div className="mt-2"><EquipoTicket ticket={datos} /><FechasTicket ticket={datos} /></div></div>
      <div><h3 className="font-semibold">Diagnóstico</h3><p className="mt-1 break-words">{datos.diagnostico_causa || 'Causa pendiente'}</p>
        {datos.falla_fisica_confirmada ? <p className="mt-1 text-sm text-destructive-strong">Falla física confirmada</p> : null}</div>
    </div> : null}
  </Sheet>
}
