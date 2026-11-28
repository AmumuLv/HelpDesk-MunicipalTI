import { useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { CheckCircle2, Clock3, PackageCheck, TriangleAlert } from 'lucide-react'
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
  { valor: 'solucionado', nombre: 'Problema solucionado', Icono: CheckCircle2 },
  { valor: 'reemplazo', nombre: 'Servicio restablecido con reemplazo', Icono: PackageCheck },
  { valor: 'pendiente', nombre: 'Reparación o trámite pendiente', Icono: Clock3 },
  { valor: 'sin_solucion', nombre: 'Cerrar sin solución', Icono: TriangleAlert },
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
    titulo={{ finalizar: 'Finalizar ticket', equipo: 'Actualizar equipo', obsolescencia: 'Recomendar evaluación de obsolescencia' }[modo]}
    descripcion={[ticket.codigo, ticket.activo_nombre || ticket.conjunto_nombre, ticket.oficina_nombre].filter(Boolean).join(' · ')}
    pie={<>
      <Button disabled={guardando} onClick={alCerrar}>Cancelar</Button>
      <Button variante={baja ? 'destructivo' : 'primario'} cargando={guardando} disabled={!puedeGuardar} onClick={() => void guardar()}>
        {baja ? 'Cerrar y dar de baja' : cerrar ? 'Cerrar ticket' : modo === 'equipo' ? 'Actualizar equipo' : finalizando ? 'Guardar y mantener abierto' : 'Guardar recomendación'}
      </Button>
    </>}>
    <div className="space-y-3">
      <Textarea etiqueta={modo === 'obsolescencia' ? 'Justificación técnica de la evaluación' : 'Qué se hizo y cuál fue el resultado'} filas={3}
        requerido maxLength={4000} value={trabajo} onChange={evento => setTrabajo(evento.target.value)}
        placeholder={modo === 'obsolescencia' ? 'Antigüedad, rendimiento, compatibilidad, soporte o viabilidad de reparación' : 'Por ejemplo, se cambió el cable y el monitor volvió a dar imagen.'} />
      {finalizando ? <fieldset className="space-y-1.5">
        <legend className="mb-2 text-sm font-semibold">¿Qué sucede ahora?</legend>
        <div className="grid gap-2 sm:grid-cols-2">{resultados.map(({ valor, nombre, Icono }) => <label key={valor}
          className={`flex min-h-12 cursor-pointer items-center gap-2 rounded-lg border px-2.5 py-2 text-sm font-medium focus-within:ring-2 focus-within:ring-accion ${resultado === valor ? 'border-accion bg-primary-soft text-primary-strong' : 'border-border hover:bg-surface-2'}`}>
          <input type="radio" className="sr-only" name="resultado-ticket" checked={resultado === valor} onChange={() => { setResultado(valor); setEstado(''); setConfirmadaBaja(false) }} />
          <Icono className="shrink-0" size={20} aria-hidden />{nombre}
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
      {estados.length && modo !== 'obsolescencia' ? <Select etiqueta="Qué hacer con el equipo" value={estado} opciones={[
        { valor: '', etiqueta: `Mantener como está · ${valor}` }, ...estados,
      ]} onChange={evento => { setEstado(evento.target.value); setConfirmadaBaja(false) }} /> : null}
      {baja ? <label className="flex items-start gap-2 rounded-lg bg-destructive-soft p-3 text-sm text-destructive-strong">
        <input type="checkbox" className="mt-1" checked={confirmadaBaja} onChange={evento => setConfirmadaBaja(evento.target.checked)} />
        Confirmo la baja. El equipo saldrá del inventario activo y conservará su historial.
      </label> : null}
      {finalizando ? <div className="rounded-lg bg-surface-2 px-3 py-2 text-sm" aria-live="polite">
        <p>{siguiente}</p>
        {estado ? <p className="mt-1 font-semibold">{equipo.data?.nombre_equipo || ticket.activo_nombre || 'Componente'} → {estado}</p> : null}
      </div> : null}
      {error ? <p role="alert" className="rounded-lg bg-destructive-soft p-3 text-sm text-destructive-strong">{error}</p> : null}
    </div>
  </DialogModal>
}
