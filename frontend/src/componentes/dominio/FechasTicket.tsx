import { Calendar, CheckCircle2, Clock, Timer } from 'lucide-react'
import type { TicketResumen } from '../../api/tipos'
import { fechaHora } from '../../dominio/formato'

function tiempoTranscurrido(desde: string, hasta?: string | null) {
  const diferencia = (hasta ? Date.parse(hasta) : Date.now()) - Date.parse(desde)
  if (!Number.isFinite(diferencia) || diferencia < 0) return null
  const minutos = Math.floor(diferencia / 60000)
  if (minutos < 60) return minutos ? `${minutos} min` : '< 1 min'
  const horas = Math.floor(minutos / 60)
  if (horas < 24) return `${horas} h`
  const dias = Math.floor(horas / 24)
  return `${dias} d ${horas % 24} h`
}

export function FechasTicket({ ticket, soloCierre = false }: {
  ticket: Pick<TicketResumen, 'creado_en' | 'cerrado_en' | 'estado'>
  soloCierre?: boolean
}) {
  const finalizado = ticket.estado === 'cerrado' || ticket.estado === 'resuelto'
  const cierre = finalizado ? ticket.cerrado_en : null
  const tiempo = !finalizado || cierre ? tiempoTranscurrido(ticket.creado_en, cierre) : null

  if (soloCierre) {
    if (!finalizado) {
      return (
        <div className="flex min-w-0 flex-col items-start gap-1">
          <span className="inline-flex items-center gap-1 rounded-full border border-primary-borde bg-primary-soft px-2 py-0.5 text-[11px] font-semibold text-primary-strong">
            <Clock size={11} className="shrink-0" aria-hidden />
            <span>En curso</span>
          </span>
          {tiempo ? (
            <span className="cifra inline-flex items-center gap-1 text-2xs text-muted-foreground" title="Tiempo transcurrido desde la creación">
              <Timer size={11} className="shrink-0 opacity-75" aria-hidden />
              <span>Hace {tiempo}</span>
            </span>
          ) : null}
        </div>
      )
    }

    return (
      <div className="flex min-w-0 flex-col items-start gap-1">
        <span className="cifra inline-flex items-center gap-1.5 text-xs font-medium text-foreground">
          <CheckCircle2 size={12} className="shrink-0 text-slate-500" aria-hidden />
          <span>{cierre ? fechaHora(cierre) : 'Sin fecha'}</span>
        </span>
        {tiempo ? (
          <span className="cifra inline-flex items-center gap-1 rounded-full border border-border bg-muted/70 px-2 py-0.5 text-[11px] font-medium text-muted-foreground" title="Tiempo total hasta el cierre">
            <Timer size={10} className="shrink-0" aria-hidden />
            <span>Duración: {tiempo}</span>
          </span>
        ) : null}
      </div>
    )
  }

  return (
    <div className="min-w-0 space-y-1.5 text-xs">
      <p className="cifra flex items-center gap-1.5 text-foreground">
        <Calendar size={12} className="shrink-0 text-muted-foreground" aria-hidden />
        <span><span className="text-muted-foreground">Creado:</span> {fechaHora(ticket.creado_en)}</span>
      </p>
      <p className="cifra flex items-center gap-1.5 text-foreground">
        {finalizado ? (
          <CheckCircle2 size={12} className="shrink-0 text-slate-500" aria-hidden />
        ) : (
          <Clock size={12} className="shrink-0 text-primary" aria-hidden />
        )}
        <span>{cierre ? `Cerrado: ${fechaHora(cierre)}` : finalizado ? 'Cerrado sin fecha' : 'En curso'}</span>
      </p>
      {tiempo ? (
        <p className="cifra flex items-center gap-1.5 text-muted-foreground" title="Tiempo calendario desde la creación, incluidas las esperas">
          <Timer size={12} className="shrink-0 opacity-80" aria-hidden />
          <span>{cierre ? `Duración total: ${tiempo}` : `Abierto hace ${tiempo}`}</span>
        </p>
      ) : null}
    </div>
  )
}
