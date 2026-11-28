import { useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { CalendarMinus, Check, Clock3, ListTodo, UserCheck, Wrench } from 'lucide-react'
import { api } from '../../api/cliente'
import { Input } from '../base/Campo'
import { AvatarTecnico } from './AvatarTecnico'
import type { TecnicoResumen } from '../../api/tipos'

type DatosTecnico = { tecnico_id: string; etiqueta: string; estado: string; carga_asignados: number; carga_espera?: number; ticket_actual_codigo?: string; ticket_actual_asunto?: string }

export function SelectorTecnicoTicket({ tecnicos, valor, alCambiar }: {
  tecnicos: TecnicoResumen[]; valor: string; alCambiar: (id: string) => void
}) {
  const [texto, setTexto] = useState('')
  const estado = useQuery({
    queryKey: ['equipo-ti', 'asignacion'],
    queryFn: () => api.obtener<{ items: DatosTecnico[] }>('/equipo-ti/panel'),
    retry: false,
  })
  const normal = (v: string) => v.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLocaleLowerCase().trim()
  const coincidencias = tecnicos.filter(tecnico => normal(tecnico.nombre).includes(normal(texto)))
  return <div className="space-y-3">
    <Input etiqueta="Buscar técnico" value={texto} placeholder="Nombre del integrante" onChange={evento => setTexto(evento.target.value)} />
    <ul aria-label="Integrantes disponibles para asignar" className="grid gap-2.5 sm:grid-cols-2">
      {coincidencias.map(tecnico => {
        const datos = estado.data?.items.find(item => item.tecnico_id === tecnico.id)
        const disponible = datos?.estado === 'disponible'
        const ausente = datos?.estado === 'ausente'
        const ocupado = datos?.estado === 'ocupado'
        const Icono = disponible ? UserCheck : ausente ? CalendarMinus : ocupado ? Wrench : Clock3
        const tono = disponible ? 'bg-success-soft text-success-strong' : ocupado ? 'bg-info-soft text-info-strong' : 'bg-warning-soft text-warning-strong'
        const elegido = valor === tecnico.id
        return <li key={tecnico.id}><button type="button" aria-pressed={elegido} onClick={() => alCambiar(tecnico.id)}
          className={`h-full w-full min-w-0 rounded-xl border p-3 text-left focus-visible:ring-2 focus-visible:ring-accion ${elegido ? 'border-accion bg-primary-soft' : 'border-border bg-surface hover:border-warning'}`}>
          <span className="flex items-center gap-2.5">
            <AvatarTecnico id={tecnico.id} nombre={tecnico.nombre} tieneFoto={Boolean((tecnico as TecnicoResumen & { tiene_foto?: boolean }).tiene_foto)} />
            <span className="min-w-0 flex-1 break-words text-sm font-semibold">{tecnico.nombre}</span>
            {elegido ? <Check size={18} aria-hidden className="shrink-0 text-primary-strong" /> : null}
          </span>
          <span className={`mt-2.5 inline-flex items-center gap-1.5 rounded-md px-2 py-1 text-xs font-semibold ${tono}`}>
            <Icono size={18} aria-hidden />{datos?.etiqueta ?? (estado.isPending ? 'Consultando disponibilidad' : 'Disponibilidad sin datos')}
          </span>
          {datos ? <>
            <span className="mt-2 flex flex-wrap items-center gap-1.5 text-xs text-muted-foreground"><ListTodo size={16} aria-hidden />{datos.carga_asignados} pendientes{datos.carga_espera ? ` · ${datos.carga_espera} en espera` : ''}</span>
            {datos.ticket_actual_codigo ? <span className="mt-1 block break-words text-xs text-muted-foreground">Atiende {datos.ticket_actual_codigo}{datos.ticket_actual_asunto ? ` · ${datos.ticket_actual_asunto}` : ''}</span> : null}
          </> : null}
        </button></li>
      })}
      {!coincidencias.length ? <li className="text-sm text-muted-foreground">Ningún integrante coincide.</li> : null}
    </ul>
  </div>
}
