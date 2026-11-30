import { useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import {
  AlertTriangle,
  ArrowRight,
  Check,
  CheckCircle2,
  Clock3,
  Cpu,
  Eye,
  FileText,
  KeyRound,
  Monitor,
  PackageCheck,
  Settings,
  ShieldAlert,
  Sparkles,
  Stethoscope,
  TriangleAlert,
  Wifi,
  Wrench,
} from 'lucide-react'

import { api } from '../../api/cliente'
import { useActivo, useAjustesTicket } from '../../api/hooks'
import type { TicketDetalle } from '../../api/tipos'
import { cn } from '../../lib/cn'
import { Button } from '../base/Button'
import { Input, Select, Textarea } from '../base/Campo'
import { DialogModal } from '../base/Sobreposiciones'
import type { OpcionesDestino } from './DestinoIncidencia'

type ResultadoCierre = 'solucionado' | 'reemplazo' | 'sin_solucion'
type OpcionResultado = ResultadoCierre | 'pendiente'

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

const DIAGNOSTICOS = [
  { valor: 'sin_determinar', etiqueta: 'Sin especificar', Icono: Stethoscope, peligro: false },
  { valor: 'fisica', etiqueta: 'Hardware / Falla física', Icono: ShieldAlert, peligro: true },
  { valor: 'software', etiqueta: 'Software', Icono: Cpu, peligro: false },
  { valor: 'configuracion', etiqueta: 'Configuración', Icono: Settings, peligro: false },
  { valor: 'conectividad', etiqueta: 'Red / Internet', Icono: Wifi, peligro: false },
  { valor: 'accesos', etiqueta: 'Accesos / Permisos', Icono: KeyRound, peligro: false },
] as const

const RESULTADOS: ReadonlyArray<{
  valor: OpcionResultado
  nombre: string
  ayuda: string
  avisoUsuario: string
  etiquetaTrabajo: string
  placeholderTrabajo: string
  Icono: typeof CheckCircle2
  iconoClase: string
  activoClase: string
  barra: string
}> = [
  {
    valor: 'solucionado',
    nombre: 'Solucionado / Reparado',
    ayuda: 'El problema se resolvió y el equipo continúa funcionando.',
    avisoUsuario: 'El trabajador recibirá aviso de «Problema resuelto».',
    etiquetaTrabajo: 'Qué se hizo para resolverlo (visible para el trabajador)',
    placeholderTrabajo: 'Ej. Se cambió el cable de poder y se verificó que el equipo enciende con normalidad.',
    Icono: CheckCircle2,
    iconoClase: 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-300',
    activoClase: 'border-emerald-500/70 bg-emerald-500/10 ring-1 ring-emerald-500/50 dark:border-emerald-400/60 dark:bg-emerald-500/15',
    barra: 'bg-emerald-500',
  },
  {
    valor: 'reemplazo',
    nombre: 'Restablecido con reemplazo',
    ayuda: 'El usuario trabaja con otro equipo; el dañado puede ir a reparación o inoperativo.',
    avisoUsuario: 'El trabajador verá que su servicio fue restablecido con un equipo de reemplazo.',
    etiquetaTrabajo: 'Detalle del reemplazo y estado del equipo anterior',
    placeholderTrabajo: 'Ej. Se entregó una impresora de respaldo; el equipo original pasa a reparación.',
    Icono: PackageCheck,
    iconoClase: 'bg-blue-500/15 text-blue-600 dark:text-blue-300',
    activoClase: 'border-blue-500/70 bg-blue-500/10 ring-1 ring-blue-500/50 dark:border-blue-400/60 dark:bg-blue-500/15',
    barra: 'bg-blue-500',
  },
  {
    valor: 'pendiente',
    nombre: 'Mantener abierto (en seguimiento)',
    ayuda: 'El ticket NO se cierra; registra un avance o envía el equipo a reparación.',
    avisoUsuario: 'El ticket seguirá abierto en su estado actual; no se enviará aviso de cierre.',
    etiquetaTrabajo: 'Avance realizado y qué queda pendiente',
    placeholderTrabajo: 'Ej. Se revisó el equipo y se envió a taller; pendiente llegada de repuesto.',
    Icono: Clock3,
    iconoClase: 'bg-amber-500/15 text-amber-600 dark:text-amber-300',
    activoClase: 'border-amber-500/70 bg-amber-500/10 ring-1 ring-amber-500/50 dark:border-amber-400/60 dark:bg-amber-500/15',
    barra: 'bg-amber-500',
  },
  {
    valor: 'sin_solucion',
    nombre: 'Cerrar sin solución',
    ayuda: 'El equipo no tiene reparación o no pudo resolverse. No se marca como solucionado.',
    avisoUsuario: 'El trabajador verá claramente «Ticket cerrado sin solución» con tu explicación.',
    etiquetaTrabajo: 'Motivo por el que cierra sin solución (visible para el trabajador)',
    placeholderTrabajo: 'Ej. La placa base está dañada sin reparación viable; se deja el equipo inoperativo / de baja.',
    Icono: TriangleAlert,
    iconoClase: 'bg-red-500/15 text-red-600 dark:text-red-300',
    activoClase: 'border-red-500/70 bg-red-500/10 ring-1 ring-red-500/50 dark:border-red-400/60 dark:bg-red-500/15',
    barra: 'bg-red-500',
  },
]

const AYUDA_ESTADO_EQUIPO: Record<string, string> = {
  'En reparación': 'En revisión técnica o taller',
  Inoperativo: 'Fuera de uso (sigue en inventario)',
  Operativo: 'Vuelve a funcionar con normalidad',
  'Dado de baja': 'Queda marcado como baja en el inventario y perfil del usuario',
}

export function IntervencionTicket({ ticket, modo, puedeEditarEquipo, puedeBaja, alCerrar, alGuardar }: {
  ticket: TicketDetalle
  modo: 'finalizar' | 'equipo' | 'obsolescencia'
  puedeEditarEquipo: boolean
  puedeBaja: boolean
  alCerrar: () => void
  alGuardar: (datos: DatosIntervencion, cerrar: boolean, confirmarCategoriaIA?: boolean) => Promise<void>
}) {
  const [causante, setCausante] = useState(ticket.activo_diagnostico_id ?? ticket.activo_id ?? '')
  const [version] = useState(ticket.actualizado_en)
  const [tipo, setTipo] = useState(ticket.diagnostico_tipo ?? (ticket.falla_fisica_confirmada ? 'fisica' : 'sin_determinar'))
  const [causa, setCausa] = useState(ticket.diagnostico_causa ?? '')
  const [trabajo, setTrabajo] = useState('')
  const [estado, setEstado] = useState('')
  const [resultado, setResultado] = useState<OpcionResultado>('solucionado')
  const [confirmadaBaja, setConfirmadaBaja] = useState(false)
  const [confirmarCategoriaIA, setConfirmarCategoriaIA] = useState(false)
  const [guardando, setGuardando] = useState(false)
  const [error, setError] = useState('')

  const categoriaYaConfirmada = Boolean(ticket.categoria && ticket.categoria_confirmada_ti === ticket.categoria)
  const activo = tipo === 'fisica' && causante ? causante : ticket.activo_id
  const equipo = useActivo(puedeEditarEquipo && modo !== 'obsolescencia' ? activo || undefined : undefined)
  const catalogo = useAjustesTicket()
  const opciones = useQuery({
    queryKey: ['destinos-ticket', ticket.id, 'causa'],
    queryFn: () => api.obtener<OpcionesDestino>(`/tickets/${ticket.id}/vinculos`),
    enabled: tipo === 'fisica' && Boolean(ticket.conjunto_id),
    retry: false,
  })

  const componentes = (opciones.data?.equipos ?? []).filter(item => item.conjunto_id === ticket.conjunto_id)
  const finalizando = modo === 'finalizar'
  const cerrar = finalizando && resultado !== 'pendiente'
  const valorActualEquipo = equipo.data?.estado

  const estadosDisponibles = [
    ...(valorActualEquipo === 'Operativo' || valorActualEquipo === 'Inoperativo'
      ? [{ valor: 'En reparación', etiqueta: 'Enviar a reparación' }]
      : []),
    ...(valorActualEquipo === 'Operativo' || valorActualEquipo === 'En reparación'
      ? [{ valor: 'Inoperativo', etiqueta: 'Marcar como inoperativo' }]
      : []),
    ...(valorActualEquipo === 'En reparación' && ticket.equipo_en_reparacion_id === activo
      ? [{ valor: 'Operativo', etiqueta: 'Volver a operativo' }]
      : []),
    ...(finalizando && resultado === 'sin_solucion' && puedeBaja && ['Operativo', 'En reparación', 'Inoperativo', 'Dado de baja'].includes(valorActualEquipo ?? '')
      ? [{ valor: 'Dado de baja', etiqueta: 'Dar de baja definitiva' }]
      : []),
  ].filter(opcion => catalogo.data?.estados?.includes(opcion.valor))

  const baja = estado === 'Dado de baja'
  const enReparacion = estado === 'En reparación' || (!estado && Boolean(ticket.equipo_en_reparacion_id))
  const bloqueadoReparacion = cerrar && enReparacion && resultado !== 'reemplazo'
  const bloqueadoInoperativo = cerrar && estado === 'Inoperativo' && resultado === 'solucionado'
  const bloqueado = bloqueadoReparacion || bloqueadoInoperativo

  const motivoBloqueo = !trabajo.trim()
    ? 'Escribe la explicación del trabajo o resultado.'
    : modo !== 'obsolescencia' && tipo === 'fisica' && !(activo && causa.trim())
      ? 'Para falla física confirmada, indica el equipo y la causa.'
      : modo === 'equipo' && !estado
        ? 'Selecciona el nuevo estado del equipo.'
        : baja && !confirmadaBaja
          ? 'Marca la confirmación de baja definitiva del equipo.'
          : bloqueadoReparacion
            ? 'El equipo sigue en reparación: mantén el ticket abierto o elige «Restablecido con reemplazo».'
            : bloqueadoInoperativo
              ? 'Un equipo «Inoperativo» no puede cerrarse como «Solucionado»: elige reemplazo, seguimiento o cerrar sin solución.'
              : ''

  const puedeGuardar = Boolean(version && !motivoBloqueo && !guardando)

  const infoResultado = RESULTADOS.find(opcion => opcion.valor === resultado)!
  const IconoImpacto = infoResultado.Icono
  const nombreEquipo = equipo.data?.nombre_equipo || ticket.activo_nombre

  const textoBoton = baja
    ? 'Cerrar y dar de baja'
    : modo === 'equipo'
      ? 'Actualizar equipo'
      : modo === 'obsolescencia'
        ? 'Guardar recomendación'
        : resultado === 'solucionado'
          ? 'Finalizar como solucionado'
          : resultado === 'reemplazo'
            ? 'Cerrar con reemplazo'
            : resultado === 'sin_solucion'
              ? 'Cerrar sin solución'
              : 'Guardar avance (mantener abierto)'

  const claseBoton = baja || resultado === 'sin_solucion'
    ? ''
    : resultado === 'solucionado' && finalizando
      ? '!border-emerald-600 !bg-emerald-600 !text-white hover:!bg-emerald-700'
      : resultado === 'pendiente' && finalizando
        ? '!border-amber-600 !bg-amber-600 !text-white hover:!bg-amber-700'
        : ''

  async function guardar() {
    if (!puedeGuardar) return
    setGuardando(true)
    setError('')
    try {
      await alGuardar({
        version_esperada: version,
        trabajo: trabajo.trim(),
        diagnostico_tipo: tipo,
        activo_causante_id: modo !== 'obsolescencia' && tipo === 'fisica' ? causante || null : null,
        diagnostico_causa: causa.trim() || null,
        estado_equipo: estado || null,
        resultado_cierre: cerrar ? resultado : null,
        confirmar_baja: baja && confirmadaBaja,
        restablecido_sustitucion: cerrar && resultado === 'reemplazo',
        recomendar_obsolescencia: modo === 'obsolescencia',
      }, cerrar, finalizando && confirmarCategoriaIA && !categoriaYaConfirmada)
    } catch (fallo) {
      setError(fallo instanceof Error ? fallo.message : 'No pudimos guardar los cambios.')
    } finally {
      setGuardando(false)
    }
  }

  return (
    <DialogModal
      abierto
      alCerrar={() => { if (!guardando) alCerrar() }}
      tamano={finalizando ? 'lg' : 'md'}
      titulo={{
        finalizar: 'Finalizar o registrar avance',
        equipo: 'Actualizar estado del equipo',
        obsolescencia: 'Recomendar dar de baja al equipo',
      }[modo]}
      descripcion={[ticket.codigo, ticket.activo_nombre || ticket.conjunto_nombre, ticket.oficina_nombre].filter(Boolean).join(' · ')}
      pie={
        <div className="flex w-full flex-wrap items-center justify-between gap-2.5">
          <div className="min-w-0 flex-1">
            {motivoBloqueo ? (
              <p className="flex items-center gap-1.5 text-xs font-medium text-warning-strong">
                <AlertTriangle size={13} className="shrink-0" aria-hidden />
                <span className="truncate">{motivoBloqueo}</span>
              </p>
            ) : (
              <p className="text-xs text-muted-foreground">
                {cerrar ? 'Esta acción quedará registrada en el historial y notificará al trabajador.' : 'Se guardará en el historial sin cerrar el ticket.'}
              </p>
            )}
          </div>
          <div className="flex shrink-0 items-center gap-2">
            <Button tamano="sm" variante="secundario" disabled={guardando} onClick={alCerrar}>
              Cancelar
            </Button>
            <Button
              tamano="sm"
              variante={baja || (finalizando && resultado === 'sin_solucion') ? 'destructivo' : 'primario'}
              className={claseBoton}
              cargando={guardando}
              disabled={!puedeGuardar}
              onClick={() => void guardar()}
            >
              {textoBoton}
            </Button>
          </div>
        </div>
      }
    >
      <div className={finalizando ? 'grid gap-5 lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]' : 'space-y-4'}>
        {/* ══ COLUMNA IZQUIERDA: DECISIÓN, EXPLICACIÓN Y EQUIPO ══ */}
        <div className="min-w-0 space-y-4">
          {/* 1. Resultado de la atención (PRIMERO para evitar cierres erróneos) */}
          {finalizando ? (
            <fieldset className="space-y-2">
              <legend className="text-xs font-bold uppercase tracking-wider text-muted-foreground">
                1. ¿Cuál es el resultado real de la atención?
              </legend>
              <div className="grid gap-2 sm:grid-cols-2">
                {RESULTADOS.map(item => {
                  const elegido = resultado === item.valor
                  const Icono = item.Icono
                  return (
                    <label
                      key={item.valor}
                      className={cn(
                        'relative flex cursor-pointer items-start gap-2.5 overflow-hidden rounded-[var(--radius-control)] border p-3 text-left transition-all',
                        elegido
                          ? item.activoClase
                          : 'border-border bg-surface hover:border-border-fuerte hover:bg-surface-2 dark:bg-[#111D35]/70',
                      )}
                    >
                      <span
                        className={cn('absolute inset-y-0 left-0 w-1 transition-opacity', item.barra, elegido ? 'opacity-100' : 'opacity-40')}
                        aria-hidden
                      />
                      <input
                        type="radio"
                        className="sr-only"
                        name="resultado-ticket"
                        checked={elegido}
                        onChange={() => {
                          setResultado(item.valor)
                          setEstado('')
                          setConfirmadaBaja(false)
                        }}
                      />
                      <span className={cn('ml-0.5 grid size-8 shrink-0 place-items-center rounded-lg', item.iconoClase)}>
                        <Icono size={16} aria-hidden />
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="flex items-center justify-between gap-1">
                          <span className="text-xs font-bold text-foreground">{item.nombre}</span>
                          {elegido ? <Check size={14} className="shrink-0 text-foreground" aria-hidden /> : null}
                        </span>
                        <span className="mt-0.5 block text-[11px] leading-snug text-muted-foreground">
                          {item.ayuda}
                        </span>
                      </span>
                    </label>
                  )
                })}
              </div>
            </fieldset>
          ) : null}

          {/* 2. Explicación para el trabajador */}
          <section className="space-y-2 rounded-[var(--radius-control)] border border-border bg-surface-2/50 p-3.5 dark:bg-[#111D35]/70">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <label htmlFor="trabajo-intervencion" className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-muted-foreground">
                <FileText size={13} className="text-primary" aria-hidden />
                <span>
                  {modo === 'obsolescencia'
                    ? 'Justificación técnica de la evaluación'
                    : finalizando
                      ? `2. ${infoResultado.etiquetaTrabajo}`
                      : 'Qué se hizo en el equipo'}
                </span>
                <span className="text-destructive-strong" aria-hidden>*</span>
              </label>
              <span className="cifra text-[11px] text-muted-foreground">{trabajo.length}/4000</span>
            </div>
            <Textarea
              id="trabajo-intervencion"
              filas={3}
              requerido
              maxLength={4000}
              value={trabajo}
              onChange={evento => setTrabajo(evento.target.value)}
              placeholder={
                modo === 'obsolescencia'
                  ? 'Antigüedad, rendimiento, compatibilidad, soporte o viabilidad de reparación…'
                  : infoResultado.placeholderTrabajo
              }
            />
          </section>

          {/* 3. Estado del equipo en Inventario (visible y claro si hay equipo) */}
          {modo !== 'obsolescencia' && estadosDisponibles.length > 0 ? (
            <section className="space-y-2 rounded-[var(--radius-control)] border border-border bg-surface-2/60 p-3.5 dark:bg-[#111D35]/70">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-muted-foreground">
                  <Wrench size={13} className="text-primary" aria-hidden />
                  <span>{finalizando ? '3. Estado del equipo en Inventario' : 'Nuevo estado del equipo'}</span>
                </span>
                {valorActualEquipo ? (
                  <span className="rounded-full border border-border bg-surface px-2 py-0.5 text-[11px] font-semibold text-muted-foreground">
                    Actual: <strong className="text-foreground">{valorActualEquipo}</strong>
                  </span>
                ) : null}
              </div>

              <div className="grid gap-1.5 sm:grid-cols-2">
                {finalizando ? (
                  <button
                    type="button"
                    aria-pressed={estado === ''}
                    onClick={() => { setEstado(''); setConfirmadaBaja(false) }}
                    className={cn(
                      'flex flex-col items-start rounded-[var(--radius-control)] border px-3 py-2 text-left transition-colors',
                      estado === ''
                        ? 'border-primary bg-primary-soft text-primary-strong ring-1 ring-primary'
                        : 'border-border bg-surface text-foreground hover:border-primary-borde',
                    )}
                  >
                    <span className="text-xs font-bold">Mantener como está</span>
                    <span className="text-[11px] text-muted-foreground">Sigue como {valorActualEquipo || 'actual'}</span>
                  </button>
                ) : null}

                {estadosDisponibles.map(opcion => {
                  const activoEstado = estado === opcion.valor
                  const esBaja = opcion.valor === 'Dado de baja'
                  return (
                    <button
                      key={opcion.valor}
                      type="button"
                      aria-pressed={activoEstado}
                      onClick={() => { setEstado(opcion.valor); setConfirmadaBaja(false) }}
                      className={cn(
                        'flex flex-col items-start rounded-[var(--radius-control)] border px-3 py-2 text-left transition-colors',
                        activoEstado
                          ? (esBaja
                              ? 'border-destructive-borde bg-destructive-soft text-destructive-strong ring-1 ring-destructive-borde'
                              : 'border-primary bg-primary-soft text-primary-strong ring-1 ring-primary')
                          : 'border-border bg-surface text-foreground hover:border-primary-borde',
                      )}
                    >
                      <span className="text-xs font-bold">{opcion.etiqueta}</span>
                      <span className="text-[11px] text-muted-foreground">
                        {AYUDA_ESTADO_EQUIPO[opcion.valor] ?? opcion.valor}
                      </span>
                    </button>
                  )
                })}
              </div>

              {baja ? (
                <label className="mt-2 flex cursor-pointer items-start gap-2 rounded-[var(--radius-control)] border border-destructive-borde bg-destructive-soft p-2.5 text-xs text-destructive-strong">
                  <input
                    type="checkbox"
                    className="mt-0.5 rounded"
                    checked={confirmadaBaja}
                    onChange={evento => setConfirmadaBaja(evento.target.checked)}
                  />
                  <span>
                    <strong>Confirmo marcar como dado de baja.</strong> El equipo cambiará a estado «Dado de baja» y permanecerá visible en el inventario y en el perfil del usuario con su historial.
                  </span>
                </label>
              ) : null}
            </section>
          ) : null}

          {/* 4. Causa técnica del problema (píldoras directas en 1 clic) */}
          {modo !== 'obsolescencia' ? (
            <section className="space-y-2.5 rounded-[var(--radius-control)] border border-border bg-surface-2/50 p-3.5 dark:bg-[#111D35]/70">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-muted-foreground">
                  <Stethoscope size={13} className="text-primary" aria-hidden />
                  <span>Causa técnica del problema</span>
                </span>
                <span className="text-[11px] text-muted-foreground">Opcional · alimenta reportes e historial</span>
              </div>

              <div role="group" aria-label="Tipo de causa técnica" className="flex flex-wrap gap-1.5">
                {DIAGNOSTICOS.map(opcion => {
                  const sinEquipoParaFisica = opcion.valor === 'fisica' && !(ticket.activo_id || ticket.conjunto_id)
                  const activoDiag = tipo === opcion.valor
                  const IconoDiag = opcion.Icono
                  return (
                    <button
                      key={opcion.valor}
                      type="button"
                      aria-pressed={activoDiag}
                      disabled={sinEquipoParaFisica}
                      title={sinEquipoParaFisica ? 'Vincula primero un equipo en Editar ticket para confirmar falla de hardware' : undefined}
                      onClick={() => { setTipo(opcion.valor); setEstado('') }}
                      className={cn(
                        'inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-semibold transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/50',
                        sinEquipoParaFisica
                          ? 'cursor-not-allowed border-dashed border-border bg-surface/50 text-muted-foreground/60'
                          : activoDiag
                            ? (opcion.peligro
                                ? 'border-red-500/60 bg-red-500/12 text-red-700 ring-1 ring-red-500/40 dark:border-red-400/60 dark:bg-red-500/20 dark:text-red-200'
                                : 'border-primary bg-primary-soft text-primary-strong ring-1 ring-primary/50')
                            : 'border-border bg-surface text-muted-foreground hover:border-border-fuerte hover:text-foreground dark:bg-[#16223C] dark:text-slate-300',
                      )}
                    >
                      <IconoDiag size={12} className="shrink-0" aria-hidden />
                      <span>{opcion.etiqueta}</span>
                    </button>
                  )
                })}
              </div>

              {!(ticket.activo_id || ticket.conjunto_id) ? (
                <p className="text-[11px] text-muted-foreground">
                  Para marcar <strong>Hardware / Falla física</strong>, vincula primero un equipo desde <strong>Editar</strong>.
                </p>
              ) : null}

              {tipo === 'fisica' && ticket.conjunto_id ? (
                <Select
                  etiqueta="¿Qué componente del conjunto falló?"
                  value={causante}
                  placeholder="Seleccionar componente"
                  opciones={componentes.map(item => ({ valor: item.id, etiqueta: [item.nombre, item.codigo].filter(Boolean).join(' · ') }))}
                  onChange={evento => { setCausante(evento.target.value); setEstado('') }}
                />
              ) : null}

              {tipo !== 'sin_determinar' || causa ? (
                <Input
                  etiqueta="Detalle de la causa identificada"
                  requerido={tipo === 'fisica'}
                  maxLength={2000}
                  placeholder="Ej. Fuente de poder quemada, fusor dañado, error de controlador…"
                  value={causa}
                  onChange={evento => setCausa(evento.target.value)}
                />
              ) : null}
            </section>
          ) : null}

          {/* 5. Confirmación de aprendizaje IA (tarjeta interactiva futurista) */}
          {finalizando && ticket.categoria ? (
            categoriaYaConfirmada ? (
              <div className="flex items-center gap-2.5 rounded-[var(--radius-control)] border border-emerald-500/35 bg-emerald-500/10 px-3.5 py-2.5 text-xs font-medium text-emerald-700 dark:border-emerald-400/35 dark:bg-emerald-950/45 dark:text-emerald-200">
                <span className="grid size-7 shrink-0 place-items-center rounded-lg bg-emerald-500/15 text-emerald-600 dark:text-emerald-300">
                  <CheckCircle2 size={15} aria-hidden />
                </span>
                <span>
                  Categoría <strong className="font-bold">«{ticket.categoria}»</strong> ya confirmada para el aprendizaje local de IA.
                </span>
              </div>
            ) : (
              <button
                type="button"
                role="switch"
                aria-checked={confirmarCategoriaIA}
                onClick={() => setConfirmarCategoriaIA(prev => !prev)}
                className={cn(
                  'group relative flex w-full items-center gap-3 overflow-hidden rounded-[var(--radius-control)] border px-3.5 py-3 text-left transition-all',
                  confirmarCategoriaIA
                    ? 'border-cyan-500/70 bg-gradient-to-r from-cyan-500/12 via-blue-500/10 to-violet-500/10 ring-1 ring-cyan-500/40 dark:border-cyan-400/60 dark:from-cyan-500/20 dark:via-blue-500/15 dark:to-violet-500/15'
                    : 'border-cyan-500/30 bg-surface hover:border-cyan-500/55 hover:bg-cyan-500/5 dark:border-cyan-400/25 dark:bg-[#111D35] dark:hover:border-cyan-400/50',
                )}
              >
                <span
                  className={cn(
                    'grid size-9 shrink-0 place-items-center rounded-xl border transition-all',
                    confirmarCategoriaIA
                      ? 'border-cyan-400/50 bg-gradient-to-br from-cyan-500 to-blue-600 text-white shadow-[0_0_14px_rgba(34,211,238,0.3)]'
                      : 'border-cyan-500/25 bg-cyan-500/10 text-cyan-600 dark:border-cyan-400/30 dark:bg-cyan-400/15 dark:text-cyan-300',
                  )}
                >
                  <Sparkles size={16} aria-hidden />
                </span>
                <span className="min-w-0 flex-1">
                  <span className="flex flex-wrap items-center gap-1.5 text-xs font-bold text-foreground">
                    <span>Confirmar para aprendizaje IA</span>
                    <span className="rounded-full border border-cyan-500/30 bg-cyan-500/10 px-2 py-0.5 text-[11px] font-semibold text-cyan-700 dark:border-cyan-400/35 dark:bg-cyan-400/15 dark:text-cyan-200">
                      {ticket.categoria}
                    </span>
                  </span>
                  <span className="mt-0.5 block text-[11px] text-muted-foreground">
                    Actívalo si la categoría quedó 100% comprobada para entrenar el clasificador local.
                  </span>
                </span>
                <span
                  aria-hidden
                  className={cn(
                    'relative inline-flex h-5 w-9 shrink-0 items-center rounded-full border transition-colors',
                    confirmarCategoriaIA
                      ? 'border-cyan-500 bg-cyan-500'
                      : 'border-input bg-muted dark:border-slate-600 dark:bg-slate-700',
                  )}
                >
                  <span
                    className={cn(
                      'inline-block size-3.5 rounded-full bg-white shadow-xs transition-transform',
                      confirmarCategoriaIA ? 'translate-x-4' : 'translate-x-0.5',
                    )}
                  />
                </span>
              </button>
            )
          ) : null}
        </div>

        {/* ══ COLUMNA DERECHA: RESUMEN EN VIVO DE QUÉ CAMBIARÁ ══ */}
        {finalizando ? (
          <aside
            aria-label="Resumen de cambios al guardar"
            className="self-start space-y-3.5 rounded-[var(--radius-panel)] border border-border bg-surface-2/70 p-4 dark:border-slate-700/80 dark:bg-[#0F1A30]"
          >
            <h2 className="text-xs font-bold uppercase tracking-wider text-muted-foreground">
              Qué cambiará al guardar
            </h2>

            {/* 1. Ticket */}
            <div className="flex items-start gap-2.5" aria-live="polite">
              <span className={cn('grid size-8 shrink-0 place-items-center rounded-lg', bloqueado ? 'bg-warning-soft text-warning-strong' : infoResultado.iconoClase)}>
                {bloqueado ? <TriangleAlert size={16} aria-hidden /> : <IconoImpacto size={16} aria-hidden />}
              </span>
              <div className="min-w-0">
                <h3 className="text-xs font-bold text-foreground">Estado del ticket</h3>
                <p className="mt-0.5 text-xs leading-relaxed text-muted-foreground">
                  {bloqueado
                    ? motivoBloqueo
                    : cerrar
                      ? `El ticket pasará a Cerrado (${infoResultado.nombre.toLowerCase()}).`
                      : 'El ticket permanecerá abierto en su estado actual.'}
                </p>
              </div>
            </div>

            {/* 2. Lo que verá el trabajador */}
            <div className="flex items-start gap-2.5 border-t border-border pt-3" aria-live="polite">
              <span className="grid size-8 shrink-0 place-items-center rounded-lg bg-primary-soft text-primary-strong">
                <Eye size={16} aria-hidden />
              </span>
              <div className="min-w-0">
                <h3 className="text-xs font-bold text-foreground">Lo que verá el trabajador</h3>
                <p className="mt-0.5 text-xs leading-relaxed text-muted-foreground">
                  {infoResultado.avisoUsuario}
                </p>
              </div>
            </div>

            {/* 3. Inventario */}
            <div className="flex items-start gap-2.5 border-t border-border pt-3" aria-live="polite">
              <span className={cn('grid size-8 shrink-0 place-items-center rounded-lg', baja ? 'bg-destructive-soft text-destructive-strong' : 'bg-info-soft text-info-strong')}>
                <Monitor size={16} aria-hidden />
              </span>
              <div className="min-w-0 break-words">
                <h3 className="text-xs font-bold text-foreground">Inventario de equipos</h3>
                {estado ? (
                  <p className="mt-1 flex flex-wrap items-center gap-1 text-xs font-semibold text-foreground">
                    <span>{nombreEquipo || 'Equipo'}</span>
                    <ArrowRight size={12} className="shrink-0 text-muted-foreground" aria-hidden />
                    <span className={cn(
                      'rounded-full px-2 py-0.5 text-[11px] font-bold',
                      baja ? 'bg-destructive-soft text-destructive-strong' : 'bg-primary-soft text-primary-strong',
                    )}>
                      {estado}
                    </span>
                  </p>
                ) : (
                  <p className="mt-0.5 text-xs leading-relaxed text-muted-foreground">
                    {valorActualEquipo
                      ? `${nombreEquipo || 'Equipo'} mantiene su estado actual (${valorActualEquipo}).`
                      : activo
                        ? 'El estado del equipo se mantiene sin cambios.'
                        : ticket.conjunto_nombre
                          ? 'El estado del conjunto se mantiene sin cambios.'
                          : 'Este ticket no tiene un equipo vinculado.'}
                  </p>
                )}
              </div>
            </div>
          </aside>
        ) : null}

        {error ? (
          <p role="alert" className="rounded-[var(--radius-control)] border border-destructive-borde bg-destructive-soft p-3 text-xs font-medium text-destructive-strong lg:col-span-full">
            {error}
          </p>
        ) : null}
      </div>
    </DialogModal>
  )
}
