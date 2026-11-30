/**
 * Línea de tiempo del ticket.
 *
 * Los eventos llegan ya dentro de `GET /tickets/{id}`, filtrados por la API según
 * quién mira: el portal solo ve los marcados como visibles. Antes este
 * componente pedía `/tickets/{id}/eventos`, una ruta que el backend nunca tuvo,
 * así que la respuesta era un 404, la caja se ocultaba y el historial no se veía
 * nunca. Los eventos marcados por la IA llevan su etiqueta y su color teal, no el
 * azul de los datos reales.
 */

import { CheckCircle2, CircleDot, Play, RefreshCw, TicketPlus, UserCheck } from 'lucide-react'
import { Link } from 'react-router-dom'

import { useTicket } from '../../api/hooks'
import { fechaHora } from '../../dominio/formato'
import { cn } from '../../lib/cn'
import { hitosDelTicket, type EventoTicket } from '../../dominio/historial-ticket'
import { useSesion } from '../../estado/useSesion'
import { AvatarTecnico } from './AvatarTecnico'
import { Panel, Skeleton } from '../base/Estructura'

function iconoEvento(evento: { tipo?: string; titulo: string; tono?: string }) {
  const titulo = evento.titulo.toLowerCase()
  if (evento.tono === 'exito' || titulo.includes('cerrado') || titulo.includes('resuelto')) {
    return { Icono: CheckCircle2, clase: 'border-success-borde bg-success-soft text-success-strong' }
  }
  if (evento.tipo === 'asignado' || titulo.includes('asignad')) {
    return { Icono: UserCheck, clase: 'border-primary-borde bg-primary-soft text-primary-strong' }
  }
  if (titulo.includes('registrado') || titulo.includes('creado')) {
    return { Icono: TicketPlus, clase: 'border-primary-borde bg-primary-soft text-primary-strong' }
  }
  if (titulo.includes('en progreso')) {
    return { Icono: Play, clase: 'border-ai-borde bg-ai-soft text-ai-strong' }
  }
  if (evento.tono === 'aviso') {
    return { Icono: RefreshCw, clase: 'border-warning-borde bg-warning-soft text-warning-strong' }
  }
  return { Icono: CircleDot, clase: 'border-border bg-muted text-muted-foreground' }
}

export function Timeline({ ticketId }: { ticketId: string }) {
  const sesion = useSesion()
  const consulta = useTicket(ticketId)

  if (consulta.isLoading) {
    return (
      <Panel titulo="Historial" descripcion="Cambios importantes del reporte">
        <div className="flex flex-col gap-2">
          {Array.from({ length: 3 }, (_, indice) => (
            <Skeleton key={indice} className="h-12 w-full" />
          ))}
        </div>
      </Panel>
    )
  }

  if (!consulta.data) return null
  const eventos = hitosDelTicket((consulta.data.eventos ?? []) as EventoTicket[])

  return (
    <Panel
      titulo={
        <span className="flex items-center gap-2">
          <span>Historial</span>
          {eventos.length > 0 ? (
            <span className="cifra rounded-full bg-primary-soft px-2 py-0.5 text-[11px] font-bold text-primary-strong">
              {eventos.length}
            </span>
          ) : null}
        </span>
      }
      descripcion="Registro cronológico de cambios importantes del ticket."
    >
      {eventos.length === 0 ? (
        <p className="rounded-[var(--radius-control)] border border-dashed border-border bg-surface-2/50 py-4 text-center text-xs text-muted-foreground">
          Sin cambios importantes registrados todavía.
        </p>
      ) : (
        <ol aria-label="Cambios importantes del ticket" className="flex flex-col">
          {eventos.map((evento, indice) => {
            const { Icono, clase } = iconoEvento(evento)
            const esUltimo = indice === eventos.length - 1
            return (
              <li key={evento.id} className="relative flex gap-3.5 pb-5 last:pb-0">
                <div className="relative flex flex-col items-center">
                  <span
                    aria-hidden="true"
                    className={cn(
                      'relative z-10 flex size-7 shrink-0 items-center justify-center rounded-full border',
                      clase,
                    )}
                  >
                    <Icono size={13} />
                  </span>
                  {!esUltimo ? (
                    <span aria-hidden="true" className="mt-1.5 w-px flex-1 bg-border" />
                  ) : null}
                </div>

                <div className="min-w-0 flex-1 pt-0.5">
                  <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-0.5">
                    <span className="flex min-w-0 items-center gap-1.5 text-sm font-semibold text-foreground [overflow-wrap:anywhere]">
                      <span>{evento.titulo}</span>
                      {evento.origen_ia ? (
                        <span className="rounded-full border border-ai-borde bg-ai-soft px-1.5 py-0.2 text-[10px] font-bold text-ai-strong">
                          IA
                        </span>
                      ) : null}
                    </span>
                    <time dateTime={evento.fecha} className="cifra shrink-0 text-xs text-muted-foreground">
                      {fechaHora(evento.fecha)}
                    </time>
                  </div>

                  {evento.actor?.nombre ? (
                    <div className="mt-1 flex items-center gap-1.5 text-xs text-muted-foreground">
                      {sesion.esTecnico && evento.actor.id && !evento.origen_ia ? (
                        <AvatarTecnico id={evento.actor.id} nombre={evento.actor.nombre} tieneFoto={evento.actor.tiene_foto} tamano="sm" />
                      ) : null}
                      <span>por</span>
                      {sesion.esTecnico && sesion.puede('usuarios.ver') && evento.actor.id && !evento.origen_ia ? (
                        <Link to={`/panel/usuarios/${evento.actor.id}`} className="font-medium text-foreground hover:text-primary-strong hover:underline">
                          {evento.actor.nombre}
                        </Link>
                      ) : (
                        <span className="font-medium text-foreground">{evento.actor.nombre}</span>
                      )}
                    </div>
                  ) : null}

                  {typeof evento.detalle?.trabajo === 'string' ? (
                    <p className="mt-2 rounded-[var(--radius-control)] border-l-2 border-primary/40 bg-surface-2/60 px-3 py-2 whitespace-pre-wrap break-words text-sm text-foreground">
                      {evento.detalle.trabajo}
                    </p>
                  ) : null}
                  {typeof evento.detalle?.pausa_motivo === 'string' ? (
                    <p className="mt-2 rounded-[var(--radius-control)] border-l-2 border-warning bg-warning-soft/50 px-3 py-2 break-words text-sm text-warning-strong">
                      {evento.detalle.pausa_motivo}
                    </p>
                  ) : null}
                </div>
              </li>
            )
          })}
        </ol>
      )}
    </Panel>
  )
}

