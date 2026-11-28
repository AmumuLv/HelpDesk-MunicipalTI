import { useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { Check, CheckCircle2, Clock3, Monitor, PackageCheck, TriangleAlert } from 'lucide-react'
import { api } from '../../api/cliente'
import type { OpcionesDestino } from './DestinoIncidencia'
import { useActivo, useAjustesTicket } from '../../api/hooks'
import type { TicketDetalle } from '../../api/tipos'
import { Button } from '../base/Button'
import { Input, Select, Textarea } from '../base/Campo'
import { DialogModal } from '../base/Sobreposiciones'

type ResultadoCierre = 'solucionado' | 'reemplazo' | 'sin_solucion'

export type DatosIntervencion = {
  version_esperada: string
  activo_causante_id: string | null
  trabajo: string
  diagnostico_tipo: string
  diagnostico_causa: string | null
  estado_equipo: string | null
  resultado_cierre: ResultadoCierre | null
  confirmar_baja: boolean
  restablecido_sustitucion: boolean
  recomendar_obsolescencia: boolean
}

const diagnosticos = [
  { valor: 'sin_determinar', etiqueta: 'Sin diagnóstico adicional' },
  { valor: 'fisica', etiqueta: 'Falla física confirmada' },
  { valor: 'software', etiqueta: 'Software' },
  { valor: 'configuracion', etiqueta: 'Configuración' },
  { valor: 'conectividad', etiqueta: 'Conectividad' },
  { valor: 'accesos', etiqueta: 'Accesos y permisos' },
]

const resultados = [
  { valor: 'solucionado', nombre: 'Problema solucionado', Icono: CheckCircle2, color: 'bg-success-soft text-success-strong' },
  { valor: 'reemplazo', nombre: 'Servicio restablecido con reemplazo', Icono: PackageCheck, color: 'bg-info-soft text-info-strong' },
  { valor: 'pendiente', nombre: 'Reparación o trámite pendiente', Icono: Clock3, color: 'bg-warning-soft text-warning-strong' },
  { valor: 'sin_solucion', nombre: 'Cerrar sin solución', Icono: TriangleAlert, color: 'bg-destructive-soft text-destructive-strong' },
] as const

export function IntervencionTicket({ ticket, modo, puedeEditarEquipo, puedeBaja, alCerrar, alGuardar }: {
  ticket: TicketDetalle
  modo: 'finalizar' | 'equipo' | 'obsolescencia'
  puedeEditarEquipo: boolean
  puedeBaja: boolean
  alCerrar: () => void
  alGuardar: (datos: DatosIntervencion, cerrar: boolean) => Promise<void>
}) {
  const [causante, setCausante] = useState(ticket.activo_diagnostico_id ?? ticket.activo_id ?? '')
  const [version] = useState(ticket.actualizado_en)
  const [tipo, setTipo] = useState(ticket.diagnostico_tipo ?? (ticket.falla_fisica_confirmada ? 'fisica' : 'sin_determinar'))
  const [causa, setCausa] = useState(ticket.diagnostico_causa ?? '')
  const [trabajo, setTrabajo] = useState('')
  const [estado, setEstado] = useState('')
  const [resultado, setResultado] = useState<ResultadoCierre | 'pendiente'>('solucionado')
  const [confirmadaBaja, setConfirmadaBaja] = useState(false)
  const [guardando, setGuardando] = useState(false)
  const [error, setError] = useState('')
  const activo = tipo === 'fisica' && causante ? causante : ticket.activo_id
  const equipo = useActivo(puedeEditarEquipo && modo !== 'obsolescencia' ? activo || undefined : undefined)
  const catalogo = useAjustesTicket()
  const opciones = useQuery({
    queryKey: ['destinos-ticket', ticket.id, 'causa'],
    queryFn: () => api.obtener<OpcionesDestino>(`/tickets/${ticket.id}/vinculos`),
    enabled: tipo === 'fisica' && Boolean(ticket.conjunto_id),
    retry: false,
  })
  const componentes = (opciones.data?.equipos ?? []).filter(equipo => equipo.conjunto_id === ticket.conjunto_id)
  const finalizando = modo === 'finalizar'
  const cerrar = finalizando && resultado !== 'pendiente'
  const valor = equipo.data?.estado
  const estados = [
    ...(valor === 'Operativo' || valor === 'Inoperativo' ? [{ valor: 'En reparación', etiqueta: 'Enviar a reparación' }] : []),
    ...(valor === 'Operativo' || valor === 'En reparación' ? [{ valor: 'Inoperativo', etiqueta: 'Marcar como inoperativo' }] : []),
    ...(valor === 'En reparación' && ticket.equipo_en_reparacion_id === activo ? [{ valor: 'Operativo', etiqueta: 'Volver a operativo' }] : []),
    ...(finalizando && resultado === 'sin_solucion' && puedeBaja && ['Operativo', 'En reparación', 'Inoperativo', 'Dado de baja'].includes(valor ?? '') ? [{ valor: 'Dado de baja', etiqueta: 'Dar de baja del inventario activo' }] : []),
  ].filter(opcion => catalogo.data?.estados?.includes(opcion.valor))
  const baja = estado === 'Dado de baja'
  const enReparacion = estado === 'En reparación' || (!estado && Boolean(ticket.equipo_en_reparacion_id))
  const bloqueadoReparacion = cerrar && enReparacion && resultado !== 'reemplazo'
  const bloqueadoInoperativo = cerrar && estado === 'Inoperativo' && resultado === 'solucionado'
  const puedeGuardar = Boolean(version && trabajo.trim() && (modo === 'obsolescencia' || tipo !== 'fisica' || (activo && causa.trim()))
    && (modo !== 'equipo' || estado) && (!baja || confirmadaBaja) && !bloqueadoReparacion && !bloqueadoInoperativo)
  const siguiente = bloqueadoReparacion ? 'El equipo sigue en reparación. Elige mantener el ticket abierto o registra cómo se restableció el servicio.'
    : bloqueadoInoperativo ? 'Si el equipo quedará inoperativo, elige seguimiento, reemplazo o cierre sin solución.'
    : cerrar ? resultado === 'sin_solucion' ? 'El ticket se cerrará y el trabajador verá que quedó sin solución.' : 'El ticket saldrá de los abiertos y el trabajador verá el resultado.'
    : 'El ticket seguirá abierto y conservará su estado actual.'

  const impacto = resultados.find(opcion => opcion.valor === resultado)!
  const IconoImpacto = impacto.Icono
  const bloqueado = bloqueadoReparacion || bloqueadoInoperativo
  const nombreEquipo = equipo.data?.nombre_equipo || ticket.activo_nombre
  const cambioEquipo = estado ? `${nombreEquipo || 'Componente'} → ${estado}`
    : valor ? `Se mantiene el estado actual · ${valor}`
      : activo ? 'El estado del equipo se mantiene.'
        : ticket.conjunto_nombre ? 'El estado del conjunto se mantiene.' : 'El ticket no tiene un equipo identificado.'

  async function guardar() {
    if (guardando || !version || !puedeGuardar) return
    setGuardando(true)
    setError('')
    try {
      await alGuardar({
        version_esperada: version, trabajo: trabajo.trim(), diagnostico_tipo: tipo,
        activo_causante_id: modo !== 'obsolescencia' && tipo === 'fisica' ? causante || null : null,
        diagnostico_causa: causa.trim() || null, estado_equipo: estado || null,
        resultado_cierre: cerrar ? resultado : null,
        confirmar_baja: baja && confirmadaBaja,
        restablecido_sustitucion: cerrar && resultado === 'reemplazo', recomendar_obsolescencia: modo === 'obsolescencia',
      }, cerrar)
    } catch (fallo) {
      setError(fallo instanceof Error ? fallo.message : 'No pudimos guardar los cambios.')
    } finally {
      setGuardando(false)
    }
  }

  return <DialogModal abierto alCerrar={() => { if (!guardando) alCerrar() }}
    tamano={finalizando ? 'lg' : 'md'}
    titulo={{ finalizar: 'Finalizar ticket', equipo: 'Actualizar equipo', obsolescencia: 'Recomendar evaluación de obsolescencia' }[modo]}
    descripcion={[ticket.codigo, ticket.activo_nombre || ticket.conjunto_nombre, ticket.oficina_nombre].filter(Boolean).join(' · ')}
    pie={<>
      <Button disabled={guardando} onClick={alCerrar}>Cancelar</Button>
      <Button variante={baja ? 'destructivo' : finalizando ? 'destacado' : 'primario'} cargando={guardando} disabled={!puedeGuardar} onClick={() => void guardar()}>
        {baja ? 'Cerrar y dar de baja' : cerrar ? 'Cerrar ticket' : modo === 'equipo' ? 'Actualizar equipo' : finalizando ? 'Guardar y mantener abierto' : 'Guardar recomendación'}
      </Button>
    </>}>
    <div className={finalizando ? 'grid gap-5 lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]' : 'space-y-3'}>
      <div className="min-w-0 space-y-3">
        <Textarea etiqueta={modo === 'obsolescencia' ? 'Justificación técnica de la evaluación' : 'Qué se hizo y cuál fue el resultado'} filas={3}
          requerido maxLength={4000} value={trabajo} onChange={evento => setTrabajo(evento.target.value)}
          placeholder={modo === 'obsolescencia' ? 'Antigüedad, rendimiento, compatibilidad, soporte o viabilidad de reparación' : 'Por ejemplo, se cambió el cable y el monitor volvió a dar imagen.'} />
        {finalizando ? <fieldset className="space-y-1.5">
          <legend className="mb-2 text-sm font-semibold">¿Qué sucede ahora?</legend>
          <div className="grid gap-2 sm:grid-cols-2">{resultados.map(({ valor, nombre, Icono, color }) => <label key={valor}
            className={`flex min-h-14 cursor-pointer items-center gap-2 rounded-lg border px-2.5 py-2 text-sm focus-within:ring-2 focus-within:ring-accion ${resultado === valor ? 'border-accion bg-info-soft/40 font-semibold' : 'border-border hover:bg-surface-2'}`}>
            <input type="radio" className="sr-only" name="resultado-ticket" checked={resultado === valor} onChange={() => { setResultado(valor); setEstado(''); setConfirmadaBaja(false) }} />
            <span className={`grid size-8 shrink-0 place-items-center rounded-md ${color}`}><Icono size={18} aria-hidden /></span>
            <span className="min-w-0 flex-1">{nombre}</span>{resultado === valor ? <Check size={16} className="shrink-0 text-info-strong" aria-hidden /> : null}
          </label>)}</div>
        </fieldset> : null}
        {modo !== 'obsolescencia' ? <details className="rounded-lg border border-border px-3 py-2 text-sm" open={modo === 'equipo' || undefined}>
          <summary className="cursor-pointer font-semibold">Diagnóstico y componente afectado</summary>
          <div className="mt-2 space-y-2">
            <Select etiqueta="Diagnóstico técnico" value={tipo} opciones={diagnosticos.filter(opcion => opcion.valor !== 'fisica' || Boolean(ticket.activo_id || ticket.conjunto_id))}
              onChange={evento => { setTipo(evento.target.value); setEstado('') }} />
            {tipo === 'fisica' && ticket.conjunto_id ? <Select etiqueta="Componente causante" value={causante} placeholder="Seleccionar componente"
              opciones={componentes.map(item => ({ valor: item.id, etiqueta: [item.nombre, item.codigo].filter(Boolean).join(' · ') }))}
              onChange={evento => { setCausante(evento.target.value); setEstado('') }} /> : null}
            {tipo !== 'sin_determinar' || causa ? <Input etiqueta="Causa identificada" requerido={tipo === 'fisica'} maxLength={2000} value={causa} onChange={evento => setCausa(evento.target.value)} /> : null}
          </div>
        </details> : null}
      </div>
      {modo !== 'obsolescencia' ? <div className={finalizando ? 'self-start space-y-4 rounded-xl border border-border bg-surface-2/60 p-3.5 sm:p-4' : 'space-y-3'}>
        {finalizando ? <section aria-label="Qué cambiará al guardar" className="space-y-3">
          <h2 className="text-base font-bold">Qué cambiará al guardar</h2>
          <div className="flex items-start gap-2.5" aria-live="polite">
            <span className={`grid size-9 shrink-0 place-items-center rounded-lg ${bloqueado ? 'bg-warning-soft text-warning-strong' : impacto.color}`}>
              {bloqueado ? <TriangleAlert size={18} aria-hidden /> : <IconoImpacto size={18} aria-hidden />}
            </span>
            <div><h3 className="text-sm font-semibold">Ticket</h3><p className="text-sm text-muted-foreground">{siguiente}</p></div>
          </div>
          <div className="flex items-start gap-2.5 border-t border-border pt-3" aria-live="polite">
            <span className={`grid size-9 shrink-0 place-items-center rounded-lg ${baja ? 'bg-destructive-soft text-destructive-strong' : 'bg-info-soft text-info-strong'}`}><Monitor size={18} aria-hidden /></span>
            <div className="min-w-0 break-words"><h3 className="text-sm font-semibold">Inventario</h3><p className="text-sm text-muted-foreground">{cambioEquipo}</p></div>
          </div>
        </section> : null}
        {estados.length > 0 ? <Select etiqueta="Qué hacer con el equipo" value={estado} opciones={[
          { valor: '', etiqueta: `Mantener como está · ${valor}` }, ...estados,
        ]} onChange={evento => { setEstado(evento.target.value); setConfirmadaBaja(false) }} /> : null}
        {baja ? <label className="flex items-start gap-2 rounded-lg bg-destructive-soft p-3 text-sm text-destructive-strong">
          <input type="checkbox" className="mt-1" checked={confirmadaBaja} onChange={evento => setConfirmadaBaja(evento.target.checked)} />
          Confirmo la baja. El equipo saldrá del inventario activo y conservará su historial.
        </label> : null}
      </div> : null}
      {error ? <p role="alert" className="rounded-lg bg-destructive-soft p-3 text-sm text-destructive-strong lg:col-span-full">{error}</p> : null}
    </div>
  </DialogModal>
}
