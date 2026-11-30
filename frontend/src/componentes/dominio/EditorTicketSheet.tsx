import { useRef, useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { AlertTriangle, Building2, Check, CheckCircle2, CircleAlert, Clock, FileText, Flame, Image as ImageIcon, Info, Monitor, Paperclip, RotateCcw, Save, Search, Sparkles, Trash2, Upload, UserCheck, UserRound, X } from 'lucide-react'

import { api } from '../../api/cliente'
import { useBuscarUsuarios, useOficinas, useZonas } from '../../api/hooks'
import type { TicketDetalle } from '../../api/tipos'
import { categoriaDePc } from '../../dominio/categoriaDePc'
import { useSesion } from '../../estado/useSesion'
import { cn } from '../../lib/cn'
import { Button } from '../base/Button'
import { Input, Select, Textarea } from '../base/Campo'
import { ErrorState } from '../base/Estructura'
import { Sheet } from '../base/Sobreposiciones'
import { AvatarTecnico } from './AvatarTecnico'
import { CategoriaTicket, type DecisionCategoriaIA } from './CategoriaTicket'
import type { OpcionesDestino } from './DestinoIncidencia'
import { EquiposRegistroTicket } from './EquiposRegistroTicket'

const PRIORIDADES = [
  {
    valor: 'baja',
    etiqueta: 'Baja',
    ayuda: 'Sin urgencia',
    Icono: Clock,
    colorActivo: 'border-success-borde bg-success-soft text-success-strong ring-1 ring-success-borde',
    iconoInactivo: 'text-success-strong',
    barra: 'bg-success-strong',
  },
  {
    valor: 'media',
    etiqueta: 'Media',
    ayuda: 'Atención normal',
    Icono: Info,
    colorActivo: 'border-primary bg-primary-soft text-primary-strong ring-1 ring-primary',
    iconoInactivo: 'text-primary',
    barra: 'bg-primary',
  },
  {
    valor: 'alta',
    etiqueta: 'Alta',
    ayuda: 'Afecta el trabajo',
    Icono: AlertTriangle,
    colorActivo: 'border-warning-borde bg-warning-soft text-warning-strong ring-1 ring-warning-borde',
    iconoInactivo: 'text-warning-strong',
    barra: 'bg-warning-strong',
  },
  {
    valor: 'critica',
    etiqueta: 'Crítica',
    ayuda: 'Atención urgente',
    Icono: Flame,
    colorActivo: 'border-destructive-borde bg-destructive-soft text-destructive-strong ring-1 ring-destructive-borde',
    iconoInactivo: 'text-destructive-strong',
    barra: 'bg-destructive-strong',
  },
] as const

export type PayloadEdicionTicket = {
  version_esperada?: string
  asunto: string
  descripcion: string
  prioridad: string
  categoria: string
  confirmar_categoria: boolean
  alcance_incidencia: NonNullable<TicketDetalle['alcance_incidencia']>
  sistema_afectado: string
  activo_id?: string | null
  conjunto_id?: string | null
  corregir_origen?: boolean
  afectado_id?: string
  oficina_id?: string
  decision_categoria_ia?: DecisionCategoriaIA
  adjuntos_agregar?: string[]
  adjuntos_eliminar?: string[]
}

type ModoDestino = 'actual' | 'persona' | 'oficina' | 'propio'

export function EditorTicketSheet({
  ticket,
  categorias,
  puedeCambiarDestino,
  guardando,
  error,
  alCerrar,
  alGuardar,
}: {
  ticket: TicketDetalle
  categorias: string[]
  puedeCambiarDestino: boolean
  guardando: boolean
  error: string
  alCerrar: () => void
  alGuardar: (payload: PayloadEdicionTicket) => Promise<void>
}) {
  const { usuario: miUsuario } = useSesion()

  // 1. Campos de incidencia y clasificación
  const [asunto, setAsunto] = useState(ticket.asunto)
  const [descripcion, setDescripcion] = useState(ticket.descripcion ?? '')
  const [categoria, setCategoria] = useState(ticket.categoria ?? '')
  const [confirmarCategoria, setConfirmarCategoria] = useState(false)
  const [decisionIA, setDecisionIA] = useState<DecisionCategoriaIA | null>(null)
  const [prioridad, setPrioridad] = useState(ticket.prioridad)
  const [programa, setPrograma] = useState(ticket.sistema_afectado ?? '')

  // 2. Destino (a quién afecta)
  const [modoDestino, setModoDestino] = useState<ModoDestino>('actual')
  const [textoPersona, setTextoPersona] = useState('')
  const [nuevaPersonaId, setNuevaPersonaId] = useState('')
  const [nuevaPersonaNombre, setNuevaPersonaNombre] = useState('')
  const [nuevaPersonaOficina, setNuevaPersonaOficina] = useState('')
  const [zonaId, setZonaId] = useState('')
  const [nuevaOficinaId, setNuevaOficinaId] = useState('')
  const campoPersonaRef = useRef<HTMLInputElement>(null)

  const zonas = useZonas()
  const oficinas = useOficinas(zonaId ? { zona_id: zonaId } : {})
  const hayTextoPersona = textoPersona.trim().length >= 2
  const busquedaPersonas = useBuscarUsuarios(textoPersona.trim(), modoDestino === 'persona' && !nuevaPersonaId && hayTextoPersona)
  const personasEncontradas = !nuevaPersonaId && hayTextoPersona ? (busquedaPersonas.data?.items ?? []) : []

  // 3. Equipo o conjunto vinculado
  const [equipoId, setEquipoId] = useState<string | null>(ticket.activo_id ?? null)
  const [conjuntoId, setConjuntoId] = useState<string>(ticket.conjunto_id ?? '')
  const [equipoPendiente, setEquipoPendiente] = useState<boolean>(!ticket.activo_id && !ticket.conjunto_id)

  // 4. Evidencias adjuntas (existentes a quitar + nuevas por subir)
  const evidenciasIniciales = (ticket.adjuntos ?? []).filter(a => !a.nota_id && !a.mensaje_id)
  const [idsEliminar, setIdsEliminar] = useState<string[]>([])
  const [nuevosAdjuntos, setNuevosAdjuntos] = useState<Array<{ id: string; nombre: string }>>([])
  const [subiendoAdjunto, setSubiendoAdjunto] = useState(false)
  const [errorAdjunto, setErrorAdjunto] = useState('')
  const inputAdjuntoRef = useRef<HTMLInputElement>(null)

  async function manejarSubidaEvidencias(archivos: FileList | null) {
    if (!archivos || archivos.length === 0) return
    setSubiendoAdjunto(true)
    setErrorAdjunto('')
    try {
      const subidos: Array<{ id: string; nombre: string }> = []
      for (const archivo of Array.from(archivos)) {
        const datos = new FormData()
        datos.append('archivo', archivo)
        const resp = await api.subir<{ id: string; nombre: string }>('/adjuntos?ambito=ticket', datos)
        subidos.push({ id: resp.id, nombre: resp.nombre })
      }
      setNuevosAdjuntos(prev => [...prev, ...subidos])
    } catch (fallo) {
      setErrorAdjunto(fallo instanceof Error ? fallo.message : 'No pudimos subir el archivo.')
    } finally {
      setSubiendoAdjunto(false)
      if (inputAdjuntoRef.current) inputAdjuntoRef.current.value = ''
    }
  }

  function alternarEliminarExistente(adjuntoId: string) {
    setIdsEliminar(prev => (prev.includes(adjuntoId) ? prev.filter(id => id !== adjuntoId) : [...prev, adjuntoId]))
  }

  async function quitarNuevoAdjunto(adjuntoId: string) {
    setNuevosAdjuntos(prev => prev.filter(item => item.id !== adjuntoId))
    try {
      await api.borrar(`/adjuntos/${adjuntoId}`)
    } catch {
      // Si ya no existe o falla el borrado temporal, igualmente se retira de la lista por vincular
    }
  }

  // Resolver si el destino efectivo es una oficina o un trabajador
  const esOficinaActual = ticket.reporte_para === 'oficina'
  const esOficina = modoDestino === 'actual' ? esOficinaActual : modoDestino === 'oficina'

  const rutaEquipos = modoDestino === 'actual'
    ? (esOficinaActual
        ? (ticket.oficina_id ? `/oficinas/${ticket.oficina_id}/destinos-ticket` : `/tickets/${ticket.id}/vinculos?corregir_origen=true`)
        : (ticket.afectado_id ? `/usuarios/${ticket.afectado_id}/destinos-ticket` : `/tickets/${ticket.id}/vinculos?corregir_origen=true`))
    : modoDestino === 'oficina'
      ? (nuevaOficinaId ? `/oficinas/${nuevaOficinaId}/destinos-ticket` : undefined)
      : modoDestino === 'propio'
        ? (miUsuario?.id ? `/usuarios/${miUsuario.id}/destinos-ticket` : undefined)
        : (nuevaPersonaId ? `/usuarios/${nuevaPersonaId}/destinos-ticket` : undefined)

  const consultaEquipos = useQuery({
    queryKey: ['destinos-ticket', rutaEquipos],
    queryFn: () => api.obtener<OpcionesDestino>(rutaEquipos!),
    enabled: Boolean(rutaEquipos),
  })

  function limpiarSeleccionEquipo() {
    setEquipoId(null)
    setConjuntoId('')
    setEquipoPendiente(true)
  }

  function restaurarDestinoOriginal() {
    setModoDestino('actual')
    setTextoPersona('')
    setNuevaPersonaId('')
    setNuevaPersonaNombre('')
    setNuevaPersonaOficina('')
    setZonaId('')
    setNuevaOficinaId('')
    setEquipoId(ticket.activo_id ?? null)
    setConjuntoId(ticket.conjunto_id ?? '')
    setEquipoPendiente(!ticket.activo_id && !ticket.conjunto_id)
  }

  function cambiarModoDestino(nuevo: ModoDestino) {
    if (nuevo === 'actual') {
      restaurarDestinoOriginal()
      return
    }
    setModoDestino(nuevo)
    setTextoPersona('')
    setNuevaPersonaId('')
    setNuevaPersonaNombre('')
    setNuevaPersonaOficina('')
    setZonaId('')
    setNuevaOficinaId('')
    limpiarSeleccionEquipo()
  }

  // Validaciones claras y explícitas
  const destinoCambiado = modoDestino !== 'actual'
  const destinoValido =
    modoDestino === 'actual' ||
    (modoDestino === 'propio' && Boolean(miUsuario?.id)) ||
    (modoDestino === 'persona' && Boolean(nuevaPersonaId)) ||
    (modoDestino === 'oficina' && Boolean(nuevaOficinaId))

  const equipoElegido = consultaEquipos.data?.equipos.find(e => e.id === equipoId)
  const esPrograma = categoriaDePc(categoria)
  const conjuntoParaPrograma = esPrograma ? (equipoElegido?.conjunto_id || '') : ''
  const esFormateo = categoria.toLowerCase().includes('formate')
  const esPcIndividual = Boolean(equipoElegido && !equipoElegido.conjunto_id && /^(cpu|laptop|port[aá]til|computadora|pc)$/i.test(equipoElegido.tipo ?? ''))
  const equipoIncompatible =
    !equipoPendiente &&
    Boolean(equipoId || conjuntoId) &&
    (
      (esFormateo && !(equipoElegido && /^(cpu|laptop|computadora|pc)$/i.test(equipoElegido.tipo ?? ''))) ||
      (esPrograma && !(conjuntoId || conjuntoParaPrograma || esPcIndividual))
    )

  const motivoBloqueo =
    asunto.trim().length < 4
      ? 'El título debe tener al menos 4 caracteres.'
      : !destinoValido
        ? (modoDestino === 'persona' ? 'Selecciona el trabajador afectado.' : 'Selecciona la oficina afectada.')
        : equipoIncompatible
          ? `La categoría «${categoria}» requiere elegir una computadora o «Equipo por identificar».`
          : ''

  const puedeGuardar = !motivoBloqueo && !guardando && !subiendoAdjunto

  const manejarGuardar = async () => {
    if (!puedeGuardar) return
    const activoFinal = equipoPendiente ? null : (equipoId && !conjuntoParaPrograma ? equipoId : null)
    const conjuntoFinal = equipoPendiente ? null : (conjuntoParaPrograma || conjuntoId || null)
    const alcanceFinal: NonNullable<TicketDetalle['alcance_incidencia']> = esPrograma
      ? 'programa'
      : activoFinal
        ? 'equipo'
        : conjuntoFinal
          ? 'conjunto'
          : 'pendiente'

    const payload: PayloadEdicionTicket = {
      version_esperada: ticket.actualizado_en,
      asunto: asunto.trim(),
      descripcion: descripcion.trim(),
      prioridad,
      categoria,
      confirmar_categoria: confirmarCategoria,
      alcance_incidencia: alcanceFinal,
      sistema_afectado: esPrograma ? programa.trim() : '',
      corregir_origen: true,
      ...(activoFinal ? { activo_id: activoFinal } : {}),
      ...(conjuntoFinal ? { conjunto_id: conjuntoFinal } : {}),
      ...(modoDestino === 'persona' && nuevaPersonaId ? { afectado_id: nuevaPersonaId } : {}),
      ...(modoDestino === 'propio' && miUsuario?.id ? { afectado_id: miUsuario.id } : {}),
      ...(modoDestino === 'oficina' && nuevaOficinaId ? { oficina_id: nuevaOficinaId } : {}),
      ...(decisionIA ? { decision_categoria_ia: decisionIA } : {}),
      ...(nuevosAdjuntos.length ? { adjuntos_agregar: nuevosAdjuntos.map(item => item.id) } : {}),
      ...(idsEliminar.length ? { adjuntos_eliminar: idsEliminar } : {}),
    }
    await alGuardar(payload)
  }

  const categoriaYaConfirmada = Boolean(categoria && ticket.categoria_confirmada_ti === categoria)

  return (
    <Sheet
      abierto
      alCerrar={() => { if (!guardando) alCerrar() }}
      titulo={`Editar ${ticket.codigo}`}
      descripcion="Actualiza el detalle, la clasificación, a quién afecta y el equipo vinculado."
      ancho="lg"
      className="right-0"
      cerrarFuera={false}
      pie={
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="min-w-0 flex-1">
            {motivoBloqueo ? (
              <p className="flex items-center gap-1.5 text-xs font-medium text-warning-strong">
                <CircleAlert size={13} className="shrink-0" aria-hidden />
                <span className="truncate">{motivoBloqueo}</span>
              </p>
            ) : (
              <p className="text-xs text-muted-foreground">Los cambios quedarán registrados en el historial del ticket.</p>
            )}
          </div>
          <div className="flex shrink-0 items-center gap-2">
            <Button tamano="sm" variante="secundario" disabled={guardando} onClick={alCerrar}>
              Cancelar
            </Button>
            <Button
              tamano="sm"
              variante="primario"
              cargando={guardando}
              disabled={!puedeGuardar}
              icono={<Save size={14} aria-hidden />}
              onClick={() => void manejarGuardar()}
            >
              Guardar cambios
            </Button>
          </div>
        </div>
      }
    >
      <div className="flex flex-col gap-4">
        {/* ══ BLOQUE 1: INCIDENCIA Y CLASIFICACIÓN ══ */}
        <section className="space-y-3 rounded-[var(--radius-control)] border border-border bg-surface-2/60 p-3.5">
          <h3 className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-muted-foreground">
            <FileText size={13} className="text-primary" aria-hidden />
            <span>Incidencia y clasificación</span>
          </h3>

          <Input
            etiqueta="Título de la incidencia"
            requerido
            value={asunto}
            minLength={4}
            maxLength={200}
            onChange={evento => {
              setDecisionIA(null)
              setAsunto(evento.target.value)
            }}
          />

          <Textarea
            etiqueta="Descripción"
            maxLength={4000}
            filas={3}
            value={descripcion}
            onChange={evento => {
              setDecisionIA(null)
              setDescripcion(evento.target.value)
            }}
          />

          <CategoriaTicket
            categorias={categorias}
            valor={categoria}
            asunto={asunto}
            descripcion={descripcion}
            edicion
            activo={asunto.trim() !== ticket.asunto.trim() || descripcion.trim() !== (ticket.descripcion ?? '').trim()}
            alEvaluar={setDecisionIA}
            alCambiar={nuevaCat => {
              setCategoria(nuevaCat)
              setConfirmarCategoria(false)
            }}
          />

          {esPrograma ? (
            <Input
              etiqueta="Programa específico afectado"
              maxLength={120}
              placeholder="Ej. SIGA, SIAF, SGD, Office, Correo institucional…"
              value={programa}
              onChange={evento => setPrograma(evento.target.value)}
            />
          ) : null}

          {categoria ? (
            <button
              type="button"
              role="switch"
              aria-checked={confirmarCategoria}
              onClick={() => setConfirmarCategoria(prev => !prev)}
              className={cn(
                'group relative flex w-full items-center gap-3 overflow-hidden rounded-[var(--radius-control)] border px-3.5 py-3 text-left transition-all',
                confirmarCategoria
                  ? 'border-cyan-500/70 bg-gradient-to-r from-cyan-500/12 via-blue-500/10 to-violet-500/10 ring-1 ring-cyan-500/40 dark:border-cyan-400/60 dark:from-cyan-500/20 dark:via-blue-500/15 dark:to-violet-500/15'
                  : 'border-cyan-500/30 bg-surface hover:border-cyan-500/55 hover:bg-cyan-500/5 dark:border-cyan-400/25 dark:bg-[#111D35] dark:hover:border-cyan-400/50',
              )}
            >
              <span
                className={cn(
                  'grid size-9 shrink-0 place-items-center rounded-xl border transition-all',
                  confirmarCategoria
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
                    {categoria}
                  </span>
                  {categoriaYaConfirmada ? (
                    <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/15 px-2 py-0.5 text-[11px] font-semibold text-emerald-700 dark:text-emerald-300">
                      <CheckCircle2 size={11} aria-hidden />
                      <span>Ya confirmada</span>
                    </span>
                  ) : null}
                </span>
                <span className="mt-0.5 block text-[11px] text-muted-foreground">
                  Actívalo solo cuando la incidencia esté 100% comprobada para entrenar el clasificador local.
                </span>
              </span>
              <span
                aria-hidden
                className={cn(
                  'relative inline-flex h-5 w-9 shrink-0 items-center rounded-full border transition-colors',
                  confirmarCategoria
                    ? 'border-cyan-500 bg-cyan-500'
                    : 'border-input bg-muted dark:border-slate-600 dark:bg-slate-700',
                )}
              >
                <span
                  className={cn(
                    'inline-block size-3.5 rounded-full bg-white shadow-xs transition-transform',
                    confirmarCategoria ? 'translate-x-4' : 'translate-x-0.5',
                  )}
                />
              </span>
            </button>
          ) : null}

          <div className="space-y-2">
            <span className="block text-sm font-semibold text-foreground">Prioridad</span>
            <div role="group" aria-label="Prioridad del ticket" className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
              {PRIORIDADES.map(item => {
                const activo = prioridad === item.valor
                const Icono = item.Icono
                return (
                  <button
                    key={item.valor}
                    type="button"
                    aria-pressed={activo}
                    onClick={() => setPrioridad(item.valor)}
                    className={cn(
                      'relative flex flex-col items-start gap-0.5 overflow-hidden rounded-[var(--radius-control)] border px-3 py-2.5 text-left transition-all',
                      activo
                        ? item.colorActivo
                        : 'border-border bg-surface text-foreground hover:border-border-fuerte hover:bg-surface-2',
                    )}
                  >
                    <span
                      className={cn('absolute inset-y-0 left-0 w-1 transition-opacity', item.barra, activo ? 'opacity-100' : 'opacity-45')}
                      aria-hidden
                    />
                    <span className="flex w-full items-center justify-between gap-1.5 pl-1">
                      <span className="inline-flex items-center gap-1.5 text-xs font-bold">
                        <Icono size={13} className={cn('shrink-0', activo ? 'text-current' : item.iconoInactivo)} aria-hidden />
                        <span>{item.etiqueta}</span>
                      </span>
                      {activo ? <Check size={13} className="shrink-0" aria-hidden /> : null}
                    </span>
                    <span className={cn('pl-1 text-[11px]', activo ? 'opacity-85' : 'text-muted-foreground')}>
                      {item.ayuda}
                    </span>
                  </button>
                )
              })}
            </div>
          </div>
        </section>

        {/* ══ BLOQUE 2: A QUIÉN AFECTA ══ */}
        <section className="space-y-3 rounded-[var(--radius-control)] border border-border bg-surface-2/60 p-3.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-muted-foreground">
              <UserRound size={13} className="text-ai" aria-hidden />
              <span>A quién afecta</span>
            </h3>
            {puedeCambiarDestino && destinoCambiado ? (
              <button
                type="button"
                onClick={restaurarDestinoOriginal}
                className="inline-flex items-center gap-1 text-xs font-semibold text-primary-strong hover:underline"
              >
                <RotateCcw size={12} aria-hidden />
                <span>Restaurar original</span>
              </button>
            ) : null}
          </div>

          {modoDestino === 'actual' ? (
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-[var(--radius-control)] border border-border bg-surface px-3 py-2.5">
              <div className="flex min-w-0 items-center gap-2.5">
                {esOficinaActual ? (
                  <span className="grid size-8 shrink-0 place-items-center rounded-[var(--radius-control)] bg-ai-soft text-ai-strong">
                    <Building2 size={16} aria-hidden />
                  </span>
                ) : ticket.afectado_id ? (
                  <AvatarTecnico id={ticket.afectado_id} nombre={ticket.afectado_nombre || 'Persona'} tieneFoto={ticket.afectado_tiene_foto} tamano="sm" />
                ) : (
                  <span className="grid size-8 shrink-0 place-items-center rounded-full bg-muted text-muted-foreground">
                    <UserRound size={15} aria-hidden />
                  </span>
                )}
                <div className="min-w-0">
                  <p className="truncate text-sm font-semibold text-foreground">
                    {esOficinaActual ? (ticket.oficina_nombre || 'Oficina del reporte') : (ticket.afectado_nombre || 'Persona afectada')}
                  </p>
                  <p className="truncate text-xs text-muted-foreground">
                    {esOficinaActual
                      ? `Incidencia de oficina${ticket.zona_nombre ? ` · ${ticket.zona_nombre}` : ''}`
                      : ([ticket.oficina_nombre, ticket.zona_nombre].filter(Boolean).join(' · ') || 'Trabajador afectado')}
                  </p>
                </div>
              </div>
              {puedeCambiarDestino ? (
                <div className="flex flex-wrap shrink-0 items-center gap-1.5">
                  <Button tamano="sm" variante="secundario" onClick={() => cambiarModoDestino('persona')}>
                    Cambiar persona
                  </Button>
                  <Button tamano="sm" variante="secundario" onClick={() => cambiarModoDestino('oficina')}>
                    Cambiar a oficina
                  </Button>
                  {miUsuario?.id && (esOficinaActual || ticket.afectado_id !== miUsuario.id) ? (
                    <Button tamano="sm" variante="secundario" onClick={() => cambiarModoDestino('propio')}>
                      Para mí mismo
                    </Button>
                  ) : null}
                </div>
              ) : null}
            </div>
          ) : (
            <div className="space-y-3">
              <div role="group" aria-label="Tipo de afectado" className="grid grid-cols-1 gap-2 sm:grid-cols-3">
                <button
                  type="button"
                  aria-pressed={modoDestino === 'persona'}
                  onClick={() => cambiarModoDestino('persona')}
                  className={cn(
                    'flex items-center gap-2 rounded-[var(--radius-control)] border px-3 py-2 text-left text-xs font-semibold transition-colors',
                    modoDestino === 'persona'
                      ? 'border-primary bg-primary-soft text-primary-strong ring-1 ring-primary'
                      : 'border-border bg-surface text-foreground hover:border-primary-borde',
                  )}
                >
                  <UserRound size={15} className="shrink-0" aria-hidden />
                  <span>Un trabajador</span>
                </button>
                <button
                  type="button"
                  aria-pressed={modoDestino === 'oficina'}
                  onClick={() => cambiarModoDestino('oficina')}
                  className={cn(
                    'flex items-center gap-2 rounded-[var(--radius-control)] border px-3 py-2 text-left text-xs font-semibold transition-colors',
                    modoDestino === 'oficina'
                      ? 'border-primary bg-primary-soft text-primary-strong ring-1 ring-primary'
                      : 'border-border bg-surface text-foreground hover:border-primary-borde',
                  )}
                >
                  <Building2 size={15} className="shrink-0" aria-hidden />
                  <span>Una oficina</span>
                </button>
                {miUsuario?.id ? (
                  <button
                    type="button"
                    aria-pressed={modoDestino === 'propio'}
                    onClick={() => cambiarModoDestino('propio')}
                    className={cn(
                      'flex items-center gap-2 rounded-[var(--radius-control)] border px-3 py-2 text-left text-xs font-semibold transition-colors',
                      modoDestino === 'propio'
                        ? 'border-primary bg-primary-soft text-primary-strong ring-1 ring-primary'
                        : 'border-border bg-surface text-foreground hover:border-primary-borde',
                    )}
                  >
                    <UserCheck size={15} className="shrink-0" aria-hidden />
                    <span>Para mí mismo</span>
                  </button>
                ) : null}
              </div>

              {modoDestino === 'propio' && miUsuario ? (
                <div className="flex items-center gap-2.5 rounded-[var(--radius-control)] border border-primary-borde bg-primary-soft px-3 py-2.5">
                  <AvatarTecnico id={miUsuario.id} nombre={miUsuario.nombre} tamano="sm" />
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-bold text-primary-strong">{miUsuario.nombre}</p>
                    <p className="truncate text-xs text-muted-foreground">
                      {miUsuario.oficina_nombre ? `${miUsuario.oficina_nombre} · Incidencia propia` : 'Incidencia propia'}
                    </p>
                  </div>
                </div>
              ) : modoDestino === 'persona' ? (
                nuevaPersonaId ? (
                  <div className="flex items-center justify-between gap-2 rounded-[var(--radius-control)] border border-primary-borde bg-primary-soft px-3 py-2">
                    <div className="min-w-0">
                      <p className="truncate text-sm font-bold text-primary-strong">{nuevaPersonaNombre}</p>
                      {nuevaPersonaOficina ? <p className="truncate text-xs text-muted-foreground">{nuevaPersonaOficina}</p> : null}
                    </div>
                    <Button
                      tamano="sm"
                      variante="secundario"
                      onClick={() => {
                        setNuevaPersonaId('')
                        setNuevaPersonaNombre('')
                        setNuevaPersonaOficina('')
                        setTextoPersona('')
                        limpiarSeleccionEquipo()
                        window.requestAnimationFrame(() => campoPersonaRef.current?.focus())
                      }}
                    >
                      Cambiar
                    </Button>
                  </div>
                ) : (
                  <div className="space-y-2">
                    <div className="relative">
                      <Search size={15} className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-muted-foreground" aria-hidden />
                      <input
                        ref={campoPersonaRef}
                        type="text"
                        aria-label="Buscar trabajador afectado"
                        value={textoPersona}
                        placeholder="Escribe el nombre o apellido del trabajador…"
                        onChange={e => setTextoPersona(e.target.value)}
                        className="h-9 w-full rounded-[var(--radius-control)] border border-input bg-surface pr-8 pl-9 text-sm text-foreground placeholder:text-muted-foreground focus:border-primary focus:outline-none"
                      />
                      {textoPersona ? (
                        <button
                          type="button"
                          aria-label="Limpiar búsqueda"
                          onClick={() => setTextoPersona('')}
                          className="absolute top-1/2 right-2 -translate-y-1/2 rounded p-0.5 text-muted-foreground hover:bg-muted"
                        >
                          <X size={14} aria-hidden />
                        </button>
                      ) : null}
                    </div>
                    {personasEncontradas.length > 0 ? (
                      <ul className="max-h-44 divide-y divide-border/70 overflow-y-auto rounded-[var(--radius-control)] border border-border bg-surface">
                        {personasEncontradas.map(persona => (
                          <li key={persona.id}>
                            <button
                              type="button"
                              onClick={() => {
                                setNuevaPersonaId(persona.id)
                                setNuevaPersonaNombre(persona.nombre)
                                setNuevaPersonaOficina(persona.oficina_nombre || '')
                                setTextoPersona(persona.nombre)
                                limpiarSeleccionEquipo()
                              }}
                              className="flex w-full items-center justify-between gap-2.5 px-3 py-2 text-left text-sm hover:bg-muted"
                            >
                              <span className="flex min-w-0 items-center gap-2.5">
                                <AvatarTecnico id={persona.id} nombre={persona.nombre} tieneFoto={Boolean((persona as { tiene_foto?: boolean }).tiene_foto)} tamano="sm" />
                                <span className="truncate font-medium text-foreground">{persona.nombre}</span>
                              </span>
                              {persona.oficina_nombre ? (
                                <span className="max-w-[40%] shrink-0 truncate text-xs text-muted-foreground">{persona.oficina_nombre}</span>
                              ) : null}
                            </button>
                          </li>
                        ))}
                      </ul>
                    ) : busquedaPersonas.isFetching && hayTextoPersona ? (
                      <p className="text-xs text-muted-foreground">Buscando trabajadores…</p>
                    ) : hayTextoPersona && !busquedaPersonas.isLoading ? (
                      <p className="text-xs text-muted-foreground">No encontramos trabajadores con «{textoPersona.trim()}».</p>
                    ) : null}
                  </div>
                )
              ) : (
                <div className="grid gap-2.5 sm:grid-cols-2">
                  <Select
                    etiqueta="Zona"
                    value={zonaId}
                    placeholder="Todas las zonas"
                    opciones={(zonas.data?.items ?? []).map(z => ({ valor: z.id, etiqueta: z.nombre }))}
                    onChange={e => {
                      setZonaId(e.target.value)
                      setNuevaOficinaId('')
                      limpiarSeleccionEquipo()
                    }}
                  />
                  <Select
                    etiqueta="Oficina afectada"
                    value={nuevaOficinaId}
                    placeholder="Seleccionar oficina"
                    opciones={(oficinas.data?.items ?? []).map(o => ({
                      valor: o.id,
                      etiqueta: !zonaId && o.zona_nombre ? `${o.nombre} · ${o.zona_nombre}` : o.nombre,
                    }))}
                    onChange={e => {
                      setNuevaOficinaId(e.target.value)
                      limpiarSeleccionEquipo()
                    }}
                  />
                </div>
              )}
            </div>
          )}
        </section>

        {/* ══ BLOQUE 3: EQUIPO VINCULADO (100% COHERENTE CON REGISTRAR TICKET) ══ */}
        {rutaEquipos ? (
          <section className="space-y-2 rounded-[var(--radius-control)] border border-border bg-surface-2/60 p-3.5">
            <div className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-muted-foreground">
              <Monitor size={13} className="text-primary" aria-hidden />
              <span>Equipo vinculado</span>
            </div>

            {consultaEquipos.isPending ? (
              <p role="status" className="text-xs text-muted-foreground">Cargando equipos disponibles…</p>
            ) : consultaEquipos.isError ? (
              <ErrorState compacto mensaje="No pudimos cargar los equipos." alReintentar={() => void consultaEquipos.refetch()} />
            ) : (
              <EquiposRegistroTicket
                opciones={consultaEquipos.data}
                activo={equipoId}
                conjunto={conjuntoId}
                pendiente={equipoPendiente}
                esOficina={esOficina}
                soloPropios={!esOficina}
                seleccionar={(eq, pc, pend) => {
                  setEquipoId(eq)
                  setConjuntoId(pc)
                  setEquipoPendiente(pend)
                }}
              />
            )}

            {equipoIncompatible ? (
              <p role="status" className="flex items-center gap-2 rounded-[var(--radius-control)] border border-warning-borde bg-warning-soft px-3 py-2 text-xs font-medium text-warning-strong">
                <CircleAlert size={14} className="shrink-0" aria-hidden />
                <span>La categoría «{categoria}» requiere seleccionar una computadora (CPU/Laptop/Conjunto) o marcar «Equipo por identificar».</span>
              </p>
            ) : null}
          </section>
        ) : null}

        {/* ══ BLOQUE 4: EVIDENCIAS ADJUNTAS ══ */}
        <section className="space-y-3 rounded-[var(--radius-control)] border border-border bg-surface-2/60 p-3.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-muted-foreground">
              <Paperclip size={13} className="text-primary" aria-hidden />
              <span>Evidencias adjuntas</span>
              <span className="cifra rounded-full bg-muted px-1.5 py-0.2 text-[10px] font-bold text-muted-foreground">
                {evidenciasIniciales.length - idsEliminar.length + nuevosAdjuntos.length}
              </span>
            </h3>
            <span className="text-[11px] text-muted-foreground">Imágenes, PDF o documentos</span>
          </div>

          {evidenciasIniciales.length > 0 || nuevosAdjuntos.length > 0 ? (
            <ul className="space-y-1.5">
              {evidenciasIniciales.map(adjunto => {
                const marcadoEliminar = idsEliminar.includes(adjunto.id)
                const esImagen = /\.(png|jpe?g|webp|gif|bmp|heic)$/i.test(adjunto.nombre_original)
                return (
                  <li
                    key={adjunto.id}
                    className={cn(
                      'flex items-center justify-between gap-2.5 rounded-[var(--radius-control)] border px-3 py-2 text-xs transition-colors',
                      marcadoEliminar
                        ? 'border-destructive-borde bg-destructive-soft/50 opacity-80'
                        : 'border-border bg-surface',
                    )}
                  >
                    <div className="flex min-w-0 items-center gap-2">
                      <span className={cn(
                        'grid size-7 shrink-0 place-items-center rounded-[var(--radius-badge)]',
                        marcadoEliminar ? 'bg-destructive-soft text-destructive-strong' : esImagen ? 'bg-ai-soft text-ai-strong' : 'bg-primary-soft text-primary-strong',
                      )}>
                        {esImagen ? <ImageIcon size={14} aria-hidden /> : <FileText size={14} aria-hidden />}
                      </span>
                      <div className="min-w-0">
                        <p className={cn('truncate font-semibold', marcadoEliminar ? 'line-through text-destructive-strong' : 'text-foreground')} title={adjunto.nombre_original}>
                          {adjunto.nombre_original}
                        </p>
                        {marcadoEliminar ? (
                          <p className="text-[11px] text-destructive-strong">Se eliminará al guardar cambios</p>
                        ) : null}
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => alternarEliminarExistente(adjunto.id)}
                      className={cn(
                        'inline-flex shrink-0 items-center gap-1 rounded-[var(--radius-badge)] px-2 py-1 text-[11px] font-semibold transition-colors',
                        marcadoEliminar
                          ? 'bg-surface text-foreground hover:bg-surface-2'
                          : 'text-muted-foreground hover:bg-destructive-soft hover:text-destructive-strong',
                      )}
                    >
                      {marcadoEliminar ? (
                        <>
                          <RotateCcw size={12} aria-hidden />
                          <span>Deshacer</span>
                        </>
                      ) : (
                        <>
                          <Trash2 size={12} aria-hidden />
                          <span>Quitar</span>
                        </>
                      )}
                    </button>
                  </li>
                )
              })}

              {nuevosAdjuntos.map(adjunto => {
                const esImagen = /\.(png|jpe?g|webp|gif|bmp|heic)$/i.test(adjunto.nombre)
                return (
                  <li
                    key={adjunto.id}
                    className="flex items-center justify-between gap-2.5 rounded-[var(--radius-control)] border border-success-borde bg-success-soft/45 px-3 py-2 text-xs"
                  >
                    <div className="flex min-w-0 items-center gap-2">
                      <span className="grid size-7 shrink-0 place-items-center rounded-[var(--radius-badge)] bg-success-soft text-success-strong">
                        {esImagen ? <ImageIcon size={14} aria-hidden /> : <FileText size={14} aria-hidden />}
                      </span>
                      <div className="min-w-0">
                        <p className="truncate font-semibold text-foreground" title={adjunto.nombre}>{adjunto.nombre}</p>
                        <p className="text-[11px] font-medium text-success-strong">Nueva evidencia · se adjuntará al guardar</p>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => void quitarNuevoAdjunto(adjunto.id)}
                      aria-label={`Quitar ${adjunto.nombre}`}
                      className="inline-flex size-6 shrink-0 items-center justify-center rounded-full text-muted-foreground transition-colors hover:bg-destructive-soft hover:text-destructive-strong"
                    >
                      <X size={13} aria-hidden />
                    </button>
                  </li>
                )
              })}
            </ul>
          ) : null}

          <label className={cn(
            'flex cursor-pointer items-center justify-center gap-2.5 rounded-[var(--radius-control)] border border-dashed border-primary-borde/80 bg-surface px-3 py-3 text-xs font-semibold text-primary-strong transition-colors hover:border-primary hover:bg-primary-soft/50',
            subiendoAdjunto && 'pointer-events-none opacity-60',
          )}>
            <input
              ref={inputAdjuntoRef}
              type="file"
              multiple
              accept="image/*,.pdf,.txt,.csv,.log,.doc,.docx,.xls,.xlsx,.ppt,.pptx,.zip"
              className="sr-only"
              onChange={evento => void manejarSubidaEvidencias(evento.target.files)}
            />
            <Upload size={15} aria-hidden />
            <span>{subiendoAdjunto ? 'Subiendo archivo…' : 'Agregar nuevas evidencias o capturas'}</span>
          </label>

          {errorAdjunto ? (
            <p role="alert" className="text-xs font-medium text-destructive-strong">{errorAdjunto}</p>
          ) : null}
        </section>

        {error ? (
          <p role="alert" className="flex items-start gap-2 rounded-[var(--radius-control)] border border-destructive-borde bg-destructive-soft px-3 py-2.5 text-sm text-destructive-strong">
            <CircleAlert size={16} className="mt-0.5 shrink-0" aria-hidden />
            <span>{error}</span>
          </p>
        ) : null}
      </div>
    </Sheet>
  )
}
