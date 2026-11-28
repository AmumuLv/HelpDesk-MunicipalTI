import { useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { api } from '../../api/cliente'
import type { OpcionesDestino } from './DestinoIncidencia'
import { useActivo } from '../../api/hooks'
import type { TicketDetalle } from '../../api/tipos'
import { Button } from '../base/Button'
import { Input, Select, Textarea } from '../base/Campo'
import { DialogModal } from '../base/Sobreposiciones'

export type DatosIntervencion = {
  version_esperada: string
  activo_causante_id: string | null
  trabajo: string
  diagnostico_tipo: string
  diagnostico_causa: string | null
  estado_equipo: string | null
  restablecido_sustitucion: boolean
  recomendar_obsolescencia: boolean
}

const diagnosticos = [
  { valor: 'sin_determinar', etiqueta: 'Causa por determinar' },
  { valor: 'fisica', etiqueta: 'Falla física confirmada' },
  { valor: 'software', etiqueta: 'Software' },
  { valor: 'configuracion', etiqueta: 'Configuración' },
  { valor: 'conectividad', etiqueta: 'Conectividad' },
  { valor: 'accesos', etiqueta: 'Accesos y permisos' },
]

export function IntervencionTicket({ ticket, modo, puedeEditarEquipo, alCerrar, alGuardar }: {
  ticket: TicketDetalle
  modo: 'finalizar' | 'avance' | 'equipo' | 'obsolescencia'
  puedeEditarEquipo: boolean
  alCerrar: () => void
  alGuardar: (datos: DatosIntervencion, cerrar: boolean) => Promise<void>
}) {
  const [causante, setCausante] = useState(ticket.activo_diagnostico_id ?? ticket.activo_id ?? '')
  const [version] = useState(ticket.actualizado_en)
  const [tipo, setTipo] = useState(ticket.diagnostico_tipo ?? (ticket.falla_fisica_confirmada ? 'fisica' : 'sin_determinar'))
  const [causa, setCausa] = useState(ticket.diagnostico_causa ?? '')
  const [trabajo, setTrabajo] = useState(modo === 'finalizar' ? ticket.ultimo_avance ?? '' : '')
  const [estado, setEstado] = useState('')
  const [resultado, setResultado] = useState('')
  const [guardando, setGuardando] = useState(false)
  const activo = tipo === 'fisica' && causante ? causante : ticket.activo_id
  const equipo = useActivo(puedeEditarEquipo && modo !== 'obsolescencia' ? activo || undefined : undefined)
  const opciones = useQuery({
    queryKey: ['destinos-ticket', ticket.id, 'causa'],
    queryFn: () => api.obtener<OpcionesDestino>(`/tickets/${ticket.id}/vinculos`),
    enabled: tipo === 'fisica' && Boolean(ticket.conjunto_id),
    retry: false,
  })
  const componentes = (opciones.data?.equipos ?? []).filter(equipo => equipo.conjunto_id === ticket.conjunto_id)
  const finalizando = modo === 'finalizar'
  const valor = equipo.data?.estado
  const siguiente = valor === 'En reparación' && ticket.equipo_en_reparacion_id === activo ? 'Operativo'
    : valor === 'Operativo' || valor === 'Inoperativo' ? 'En reparación' : ''
  const reparacion = estado === 'En reparación' || (!estado && Boolean(ticket.equipo_en_reparacion_id))
  const puedeGuardar = Boolean(version && trabajo.trim() && (modo === 'obsolescencia' || tipo !== 'fisica' || (activo && causa.trim())) && (modo !== 'equipo' || estado))
  const puedeCerrar = puedeGuardar && Boolean(resultado) && (!reparacion || resultado === 'sustitucion')

  async function guardar(cerrar: boolean) {
    if (guardando || !version || !(cerrar ? puedeCerrar : puedeGuardar)) return
    setGuardando(true)
    try {
      await alGuardar({
        version_esperada: version, trabajo: trabajo.trim(), diagnostico_tipo: tipo,
        activo_causante_id: modo !== 'obsolescencia' && tipo === 'fisica' ? causante || null : null,
        diagnostico_causa: causa.trim() || null, estado_equipo: estado || null,
        restablecido_sustitucion: resultado === 'sustitucion', recomendar_obsolescencia: modo === 'obsolescencia',
      }, cerrar)
    } finally {
      setGuardando(false)
    }
  }

  const botones = <>
      <Button disabled={guardando} onClick={alCerrar}>Cancelar</Button>
      <Button cargando={guardando} disabled={!puedeGuardar} onClick={() => void guardar(false)}>{modo === 'equipo' ? 'Actualizar equipo' : 'Guardar avance'}</Button>
      {finalizando ? <Button variante="primario" cargando={guardando} disabled={!puedeCerrar} onClick={() => void guardar(true)}>Cerrar ticket</Button> : null}
    </>
  const campos = <div className="space-y-3">
      {modo !== 'obsolescencia' ? <Select etiqueta="Diagnóstico" value={tipo} opciones={diagnosticos.filter(opcion => opcion.valor !== 'fisica' || Boolean(ticket.activo_id || ticket.conjunto_id))}
        onChange={evento => { setTipo(evento.target.value); setEstado('') }} /> : null}
      {modo !== 'obsolescencia' && tipo === 'fisica' && ticket.conjunto_id ? <Select etiqueta="Componente causante" value={causante} placeholder="Seleccionar componente"
        opciones={componentes.map(equipo => ({ valor: equipo.id, etiqueta: [equipo.nombre, equipo.codigo].filter(Boolean).join(' · ') }))}
        onChange={evento => { setCausante(evento.target.value); setEstado('') }} /> : null}
      {modo !== 'obsolescencia' && (tipo !== 'sin_determinar' || causa) ? <Input etiqueta="Causa identificada" requerido={tipo === 'fisica'} maxLength={2000} value={causa} onChange={evento => setCausa(evento.target.value)} /> : null}
      <Textarea etiqueta={modo === 'obsolescencia' ? 'Justificación técnica de la evaluación' : 'Trabajo realizado y resultado'} filas={4} maxLength={4000} value={trabajo} onChange={evento => setTrabajo(evento.target.value)}
        placeholder={modo === 'obsolescencia' ? 'Antigüedad, rendimiento, compatibilidad, soporte o viabilidad de reparación' : undefined} />
      {siguiente && modo !== 'obsolescencia' ? <Select etiqueta="Estado final del equipo" value={estado} opciones={[
        { valor: '', etiqueta: `Mantener estado actual · ${valor}` }, { valor: siguiente, etiqueta: siguiente },
      ]} onChange={evento => setEstado(evento.target.value)} /> : null}
      {finalizando ? <>
        <Select etiqueta="Resultado de la incidencia" value={resultado} opciones={[
          { valor: '', etiqueta: 'La intervención sigue pendiente' },
          { valor: 'solucion', etiqueta: 'Incidencia solucionada' },
          { valor: 'sustitucion', etiqueta: 'Servicio restablecido mediante reemplazo' },
        ]} onChange={evento => setResultado(evento.target.value)} />
        <details className="rounded-lg border border-border px-3 py-2 text-sm">
          <summary className="cursor-pointer font-semibold">Vista previa para el trabajador</summary>
          <p className="mt-2 whitespace-pre-wrap break-words">{trabajo.trim() || 'Escribe el resultado para ver el mensaje.'}</p>
        </details>
      </> : null}
    </div>
  if (modo === 'avance') return <section aria-label="Registrar avance" className="space-y-3 rounded-lg border border-border bg-surface p-4">
    <h3 className="text-sm font-semibold">Registrar avance</h3>
    {campos}
    <div className="flex flex-wrap justify-end gap-2">{botones}</div>
  </section>
  return <DialogModal abierto alCerrar={() => { if (!guardando) alCerrar() }}
    titulo={{ finalizar: 'Finalizar ticket', equipo: 'Actualizar equipo', obsolescencia: 'Recomendar evaluación de obsolescencia' }[modo]}
    descripcion={[ticket.codigo, ticket.categoria, ticket.activo_nombre || ticket.conjunto_nombre, ticket.oficina_nombre].filter(Boolean).join(' · ')}
    pie={botones}>
    {campos}
  </DialogModal>
}
