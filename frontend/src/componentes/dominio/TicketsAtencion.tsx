import { Link, useNavigate } from 'react-router-dom'
import type { TicketResumen } from '../../api/tipos'
import { DataTable, type ColumnaTabla } from './DataTable'
import { EstadoBadge, PrioridadBadge } from './Badge'
import { Ubicacion } from './Ubicacion'
import { FechasTicket } from './FechasTicket'
import { AvatarTecnico } from './AvatarTecnico'
import { EquipoTicket } from './EquipoTicket'
import { tonoUrgenciaTicket } from '../../dominio/estados'

const columnasTicket = (alAbrirTicket?: () => void): ColumnaTabla<TicketResumen>[] => [
  { accessorKey: 'codigo', header: 'Ticket', meta: { ancho: '29%' }, cell: ({ row }) => <Link to={`/panel/tickets/${row.original.id}`} onClick={() => alAbrirTicket?.()} className="block min-w-0"><span className="block font-mono text-2xs font-bold">{row.original.codigo}</span><span className="line-clamp-2 font-medium" title={row.original.asunto}>{row.original.asunto}</span></Link> },
  { accessorKey: 'afectado_nombre', header: 'Afectado', meta: { celdaLibre: true, ancho: '25%' }, cell: ({ row }) => <span className="block min-w-0 overflow-hidden"><span className="flex min-w-0 items-center gap-1.5">{row.original.afectado_id && row.original.reporte_para !== 'oficina' ? <AvatarTecnico id={row.original.afectado_id} nombre={row.original.afectado_nombre || 'Persona'} tieneFoto={row.original.afectado_tiene_foto} tamano="sm" /> : null}<span className="block truncate" title={row.original.reporte_para === 'oficina' ? 'Equipo compartido de la oficina' : row.original.afectado_nombre}>{row.original.reporte_para === 'oficina' ? 'Reporte de oficina' : row.original.afectado_nombre}</span></span><Ubicacion oficinaId={row.original.oficina_id} oficinaNombre={row.original.oficina_nombre} zonaId={row.original.zona_id} zonaNombre={row.original.zona_nombre} /></span> },
  { accessorKey: 'estado', header: 'Estado y prioridad', meta: { celdaLibre: true, ancho: '23%' }, cell: ({ row }) => <span className="flex flex-col items-start gap-1.5"><EstadoBadge estado={row.original.estado} tamano="sm" /><PrioridadBadge prioridad={row.original.prioridad} tamano="sm" /></span> },
  { id: 'equipo', header: 'Equipo', meta: { celdaLibre: true }, cell: ({ row }) => <EquipoTicket ticket={row.original} /> },
  { id: 'tecnico', header: 'Técnico', cell: ({ row }) => row.original.tecnico_id ?
    <span className="flex items-center gap-1.5"><AvatarTecnico id={row.original.tecnico_id} nombre={row.original.tecnico_nombre || 'Soporte TI'} tieneFoto={row.original.tecnico_tiene_foto} tamano="sm" /><span>{row.original.tecnico_nombre}</span></span> : 'Sin asignar' },
  { id: 'fechas', header: 'Fechas y tiempo', cell: ({ row }) => <FechasTicket ticket={row.original} /> },
]
export function TicketsAtencion({ tickets, alAbrirTicket }: { tickets: TicketResumen[]; alAbrirTicket?: () => void }) {
  const navegar = useNavigate()
  return <DataTable className="[&_table]:min-w-0" columnas={columnasTicket(alAbrirTicket)} datos={tickets} claveFila={t => t.id} permitirOrdenar={false} alPulsarFila={t => { alAbrirTicket?.(); navegar(`/panel/tickets/${t.id}`) }} tonoFila={t => tonoUrgenciaTicket(t)} />
}
