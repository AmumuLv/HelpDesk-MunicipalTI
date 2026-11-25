import type { TicketResumen } from '../../api/tipos'
import { fechaHora } from '../../dominio/formato'

function tiempoTranscurrido(desde: string, hasta?: string | null) {
  const diferencia = (hasta ? Date.parse(hasta) : Date.now()) - Date.parse(desde)
  if (!Number.isFinite(diferencia) || diferencia < 0) return null
  const minutos = Math.floor(diferencia / 60000)
  if (minutos < 60) return minutos ? minutos + ' min' : 'Menos de 1 min'
  const horas = Math.floor(minutos / 60)
  if (horas < 24) return horas + ' h'
  const dias = Math.floor(horas / 24)
  return dias + ' d ' + (horas % 24) + ' h'
}

export function FechasTicket({ ticket, soloCierre = false }: {
  ticket: Pick<TicketResumen, 'creado_en' | 'cerrado_en' | 'estado'>
  soloCierre?: boolean
}) {
  const finalizado = ticket.estado === 'cerrado' || ticket.estado === 'resuelto'
  const cierre = finalizado ? ticket.cerrado_en : null
  const tiempo = !finalizado || cierre ? tiempoTranscurrido(ticket.creado_en, cierre) : null
  return <div className="min-w-0 space-y-0.5 text-xs">
    {!soloCierre ? <p>Creado {fechaHora(ticket.creado_en)}</p> : null}
    <p>{cierre ? (soloCierre ? '' : 'Cerrado ') + fechaHora(cierre) : finalizado ? 'Cierre sin fecha registrada' : 'Sigue abierto'}</p>
    {tiempo ? <p className="text-muted-foreground" title="Tiempo calendario desde la creación, incluidas las esperas">{cierre ? `Tiempo hasta el cierre · ${tiempo}` : `Abierto desde hace ${tiempo.toLowerCase()}`}</p> : null}
  </div>
}
