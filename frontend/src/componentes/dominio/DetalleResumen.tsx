import { useEffect, useState } from 'react'
import { ArrowUpRight } from 'lucide-react'
import { Link } from 'react-router-dom'
import { useActivos, useTickets } from '../../api/hooks'
import { consulta } from '../../api/cliente'
import type { FiltrosActivos, FiltrosTicket, ItemPanelEquipo } from '../../api/tipos'
import { fechaNumerica, numero } from '../../dominio/formato'
import { enlaceInventario } from '../../dominio/resumen'
import { ErrorState, SkeletonPanel } from '../base/Estructura'
import { SearchInput, Select } from '../base/Campo'
import { Sheet } from '../base/Sobreposiciones'
import { EstadoBadge } from './Badge'
import { Paginacion } from './DataTable'

export type SeleccionResumen =
  | { tipo: 'tickets'; titulo: string; filtros: FiltrosTicket; contexto: string }
  | { tipo: 'inventario'; titulo: string; filtros: FiltrosActivos; contexto: string }
  | { tipo: 'equipo'; titulo: string; equipo: ItemPanelEquipo[]; contexto: string }

export type AbrirDetalle = (seleccion: SeleccionResumen) => void

const TAMANO = 10

export function DetalleResumen({ seleccion, cerrar, restaurarFoco, filaTecnico }: {
  seleccion: SeleccionResumen | null
  cerrar: () => void
  restaurarFoco: () => void
  filaTecnico: (tecnico: ItemPanelEquipo) => React.ReactNode
}) {
  return <Sheet abierto={Boolean(seleccion)} alCerrar={cerrar} restaurarFoco={restaurarFoco}
    titulo={seleccion?.titulo ?? 'Detalle'} descripcion={seleccion?.contexto} ancho="lg" className="resumen-panel-detalle right-0">
    {seleccion && <Registros seleccion={seleccion} filaTecnico={filaTecnico} />}
  </Sheet>
}

function Registros({ seleccion, filaTecnico }: {
  seleccion: SeleccionResumen
  filaTecnico: (tecnico: ItemPanelEquipo) => React.ReactNode
}) {
  const [texto, setTexto] = useState('')
  const [busqueda, setBusqueda] = useState({ texto: '', pagina: 1 })
  const [orden, setOrden] = useState('recientes')
  useEffect(() => {
    const timer = window.setTimeout(() => {
      setBusqueda(anterior => anterior.texto === texto.trim() ? anterior : { texto: texto.trim(), pagina: 1 })
    }, 250)
    return () => window.clearTimeout(timer)
  }, [texto])
  const { pagina } = busqueda
  const parametros = { pagina, por_pagina: TAMANO, texto: busqueda.texto || undefined }
  const filtroTickets = seleccion.tipo === 'tickets' ? seleccion.filtros : undefined
  const filtroInventario = seleccion.tipo === 'inventario' ? seleccion.filtros : undefined
  const ordenFecha = filtroTickets?.fecha_por === 'cierre' && !filtroTickets.agrupar_fallas ? 'cierre' : 'antiguedad'
  const ordenTickets: FiltrosTicket['orden'] = orden === 'codigo' ? 'codigo' : ordenFecha
  const direccion = orden === 'antiguos' || orden === 'codigo' ? 'asc' : 'desc'
  const ordenActivos = orden === 'nombre' ? 'nombre_equipo' : 'creado_en'
  const tickets = useTickets({ ...filtroTickets, ...parametros, orden: ordenTickets, direccion }, Boolean(filtroTickets), false)
  const activos = useActivos({ ...filtroInventario, ...parametros, orden: ordenActivos }, Boolean(filtroInventario), false)
  const equipo = seleccion.tipo === 'equipo' ? seleccion.equipo.filter(persona =>
    persona.tecnico_nombre.toLocaleLowerCase('es').includes(busqueda.texto.toLocaleLowerCase('es')),
  ).sort((a, b) => orden === 'nombre' ? a.tecnico_nombre.localeCompare(b.tecnico_nombre, 'es') : b.porcentaje_carga - a.porcentaje_carga) : []
  const consultaActiva = seleccion.tipo === 'tickets' ? tickets : seleccion.tipo === 'inventario' ? activos : null
  const total = consultaActiva ? consultaActiva.data?.total : equipo.length
  const enlace = seleccion.tipo === 'tickets' ? `/panel/tickets${consulta({
    vista: 'todos_estados', ...seleccion.filtros,
    agrupar_fallas: undefined, falla_fisica_confirmada: seleccion.filtros.agrupar_fallas ? '1' : undefined,
    ...(seleccion.filtros.solo_abiertos ? { solo_abiertos: '1' } : {}),
    ...(seleccion.filtros.con_valoracion ? { con_valoracion: '1' } : {}),
  })}` : seleccion.tipo === 'inventario' ? enlaceInventario(seleccion.filtros) : '/panel/equipo-ti'
  const opciones = seleccion.tipo === 'tickets' ? [
    { valor: 'recientes', etiqueta: 'Más recientes' }, { valor: 'antiguos', etiqueta: 'Más antiguos' }, { valor: 'codigo', etiqueta: 'Código' },
  ] : seleccion.tipo === 'inventario' ? [
    { valor: 'recientes', etiqueta: 'Más recientes' }, { valor: 'nombre', etiqueta: 'Nombre' },
  ] : [{ valor: 'recientes', etiqueta: 'Mayor carga' }, { valor: 'nombre', etiqueta: 'Nombre' }]
  function mover(paginaNueva: number) { setBusqueda(anterior => ({ ...anterior, pagina: paginaNueva })) }

  return <div className="space-y-4">
    <div className="flex flex-wrap items-center justify-between gap-3">
      <p role="status" className="text-base font-semibold">
        {total === undefined ? 'Cargando registros…' : `${numero(total)} ${total === 1 ? 'registro' : 'registros'}`}
      </p>
      <Link to={enlace} className="inline-flex items-center gap-1 text-sm font-semibold text-primary-strong hover:underline">
        {filtroTickets?.agrupar_fallas ? 'Abrir todos los tickets de respaldo' : 'Abrir vista completa'} <ArrowUpRight size={15} aria-hidden />
      </Link>
    </div>
    <div className="grid gap-3 sm:grid-cols-2">
      <SearchInput etiqueta="Buscar en el detalle" valor={texto} alCambiar={setTexto} placeholder="Buscar registros…" />
      <Select etiqueta="Ordenar resultados" value={orden} opciones={opciones} onChange={evento => { setOrden(evento.target.value); mover(1) }} />
    </div>
    {consultaActiva?.isPending ? <div aria-hidden="true"><SkeletonPanel filas={5} /></div> : consultaActiva?.isError ? (
      <ErrorState compacto mensaje="No pudimos cargar los registros." alReintentar={() => void consultaActiva.refetch()} />
    ) : !total ? <p className="py-5 text-sm text-muted-foreground">No hay registros para estos filtros.</p>
    : seleccion.tipo === 'equipo' ? <ul className="divide-y divide-border">
        {equipo.slice((pagina - 1) * TAMANO, pagina * TAMANO).map(filaTecnico)}
      </ul> : <table className="w-full table-fixed text-sm">
        <caption className="sr-only">{seleccion.titulo}</caption>
        <thead className="border-b border-border text-left text-muted-foreground"><tr>
          <th className="w-[60%] py-2" scope="col">{seleccion.tipo === 'tickets' ? 'Ticket' : 'Equipo'}</th>
          <th className="py-2" scope="col">Estado</th>
        </tr></thead>
        <tbody className="divide-y divide-border">
          {seleccion.tipo === 'tickets' ? tickets.data?.items.map(ticket => <tr key={ticket.id}>
            <td className="break-words py-3 pr-3">
              <Link to={`/panel/tickets/${ticket.id}`} className="font-semibold text-primary-strong hover:underline">
                <span className="block font-mono text-xs">{ticket.codigo}</span>{ticket.asunto}
              </Link>
              <p className="text-muted-foreground">{ticket.oficina_nombre || ticket.afectado_nombre || ticket.zona_nombre}</p>
              {ticket.equipo_diagnosticado ? <p className="break-words font-medium">
                {ticket.equipo_diagnosticado.nombre || `Equipo ${ticket.equipo_diagnosticado.id.slice(-6)}`}
                {ticket.equipo_diagnosticado.codigo ? ` · ${ticket.equipo_diagnosticado.codigo}` : ''}
              </p> : null}
            </td>
            <td className="break-words py-3"><EstadoBadge estado={ticket.estado} tamano="sm" />
              <p className="mt-1 text-muted-foreground">{fechaNumerica(filtroTickets?.fecha_por === 'cierre' ? ticket.cerrado_en : ticket.creado_en)}</p>
            </td>
          </tr>) : activos.data?.items.map(activo => <tr key={activo.id}>
            <td className="break-words py-3 pr-3">
              <Link to={`/panel/equipos/${activo.id}`} className="font-semibold text-primary-strong hover:underline">{activo.nombre_equipo || activo.tipo}</Link>
              <p className="text-muted-foreground">{[activo.codigo_patrimonial, activo.oficina_nombre, activo.zona_nombre].filter(Boolean).join(' · ')}</p>
            </td>
            <td className="break-words py-3">{activo.estado || 'Sin estado'}</td>
          </tr>)}
        </tbody>
      </table>}
    {total !== undefined && total > TAMANO ? <Paginacion pagina={pagina} total={total}
      totalPaginas={Math.ceil(total / TAMANO)} porPagina={TAMANO} alCambiar={mover} /> : null}
  </div>
}
