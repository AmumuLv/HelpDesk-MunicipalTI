import { categoriaDePc } from '../../dominio/categoriaDePc'
/**
 * Registrar ticket manual: el técnico atiende un caso que no viene del portal.
 *
 * Flujo en 3 pasos coherentes:
 *   1. Identificar (a quién afecta + equipo/conjunto)
 *   2. Describir (asunto, detalle, categoría, prioridad y evidencias)
 *   3. Asignar y registrar (quién atiende el caso)
 */

import { AlertTriangle, ArrowLeft, ArrowRight, Building2, Check, CircleAlert, ClipboardCheck, Clock, FileText, Flame, Inbox, Info, MapPin, Monitor, Paperclip, Search, Tag, TicketPlus, Trash2, UploadCloud, UserCheck, UserCog, UserRound, Users, Wrench, X } from 'lucide-react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { useEffect, useRef, useState, type ReactNode } from 'react'
import { useNavigate } from 'react-router-dom'

import { api } from '../../api/cliente'
import { useAjustesTicket, useBuscarUsuarios, useOficinas, useTecnicos, useZonas } from '../../api/hooks'
import type { CuerpoTicketManual, TicketCreado } from '../../api/tipos'
import { claveSolicitud } from '../../api/solicitudes'
import { Button } from '../../componentes/base/Button'
import { Input, Textarea } from '../../componentes/base/Campo'
import { PageHeader, Panel, PantallaFormulario } from '../../componentes/base/Estructura'
import { AvatarTecnico } from '../../componentes/dominio/AvatarTecnico'
import { PrioridadBadge } from '../../componentes/dominio/Badge'
import { CategoriaTicket, type DecisionCategoriaIA } from '../../componentes/dominio/CategoriaTicket'
import type { OpcionesDestino } from '../../componentes/dominio/DestinoIncidencia'
import { EquiposRegistroTicket } from '../../componentes/dominio/EquiposRegistroTicket'
import { SelectorOficinaRico, SelectorZonaRico } from '../../componentes/dominio/FiltrosRicos'
import { SelectorTecnicoTicket } from '../../componentes/dominio/SelectorTecnicoTicket'
import { useSesion } from '../../estado/useSesion'
import { cn } from '../../lib/cn'
import './RegistrarTicketManual.css'

type DestinoReporte = 'persona' | 'oficina' | 'propio'

const PRIORIDADES_DISPONIBLES = [
  {
    valor: 'baja',
    etiqueta: 'Baja',
    detalle: 'Sin urgencia',
    Icono: Clock,
    colorActivo: 'border-success-borde bg-success-soft text-success-strong ring-1 ring-success-borde',
    iconoInactivo: 'text-success-strong',
    barra: 'bg-success-strong',
  },
  {
    valor: 'media',
    etiqueta: 'Media',
    detalle: 'Atención normal',
    Icono: Info,
    colorActivo: 'border-primary bg-primary-soft text-primary-strong ring-1 ring-primary',
    iconoInactivo: 'text-primary',
    barra: 'bg-primary',
  },
  {
    valor: 'alta',
    etiqueta: 'Alta',
    detalle: 'Afecta el trabajo',
    Icono: AlertTriangle,
    colorActivo: 'border-warning-borde bg-warning-soft text-warning-strong ring-1 ring-warning-borde',
    iconoInactivo: 'text-warning-strong',
    barra: 'bg-warning-strong',
  },
  {
    valor: 'critica',
    etiqueta: 'Crítica',
    detalle: 'Atención urgente',
    Icono: Flame,
    colorActivo: 'border-destructive-borde bg-destructive-soft text-destructive-strong ring-1 ring-destructive-borde',
    iconoInactivo: 'text-destructive-strong',
    barra: 'bg-destructive-strong',
  },
] as const

function formatearTamano(bytes: number) {
  if (bytes < 1024) return `${bytes} B`
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(0)} KB`
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`
}

export function RegistrarTicketManual() {
  const sesion = useSesion()
  const navegar = useNavigate()
  const consultas = useQueryClient()

  const catalogos = useAjustesTicket()
  const tecnicos = useTecnicos()
  const zonas = useZonas()
  const [paso, setPaso] = useState(0)
  const focoPaso = useRef<HTMLSpanElement>(null)
  const [asignacion, setAsignacion] = useState<'propia' | 'equipo' | 'libre'>('propia')

  function irAPaso(indice: number) {
    setPaso(indice)
    window.requestAnimationFrame(() => focoPaso.current?.focus())
  }

  const [zonaId, setZonaId] = useState('')
  const oficinas = useOficinas(zonaId ? { zona_id: zonaId } : {})
  const [destino, setDestino] = useState<DestinoReporte>('persona')
  const [oficinaId, setOficinaId] = useState('')
  const [equipoPendiente, setEquipoPendiente] = useState(false)

  const [textoPersona, setTextoPersona] = useState('')
  const [personaId, setPersonaId] = useState<string | null>(null)
  const [personaNombre, setPersonaNombre] = useState('')
  const [personaDetalle, setPersonaDetalle] = useState('')
  const [asunto, setAsunto] = useState('')
  const [descripcion, setDescripcion] = useState('')
  const [categoria, setCategoria] = useState('')
  const [decisionIA, setDecisionIA] = useState<DecisionCategoriaIA | null>(null)
  const [prioridad, setPrioridad] = useState('media')
  const [equipoId, setEquipoId] = useState<string | null>(null)
  const [conjuntoId, setConjuntoId] = useState('')
  const [programaNombre, setProgramaNombre] = useState('')
  const [tecnicoId, setTecnicoId] = useState('')
  const [archivos, setArchivos] = useState<File[]>([])
  const campoArchivos = useRef<HTMLInputElement>(null)
  const subidos = useRef(new Map<File, { clave: string; id?: string }>())
  const [enviando, setEnviando] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const bloqueoEnvio = useRef(false)
  const solicitud = useRef({ firma: '', clave: '' })

  const afectadoId = destino === 'propio' ? sesion.usuario?.id : personaId
  const rutaDestinos = destino === 'oficina'
    ? (oficinaId ? `/oficinas/${oficinaId}/destinos-ticket` : undefined)
    : (afectadoId ? `/usuarios/${afectadoId}/destinos-ticket` : undefined)
  const oficinaElegida = oficinas.data?.items.find(oficina => oficina.id === oficinaId)
  const asignado = asignacion === 'libre'
    ? 'Sin asignar'
    : asignacion === 'equipo'
      ? (tecnicos.data?.items.find(tecnico => tecnico.id === tecnicoId)?.nombre || 'Por elegir técnico')
      : (sesion.usuario?.nombre || 'Mi cuenta')

  const limpiarEquipo = () => {
    setEquipoId(null)
    setConjuntoId('')
    setEquipoPendiente(false)
    setProgramaNombre('')
  }

  const cambiarDestino = (valor: DestinoReporte) => {
    setDestino(valor)
    limpiarEquipo()
  }

  const destinos = useQuery({
    queryKey: ['destinos-ticket', rutaDestinos],
    queryFn: () => api.obtener<OpcionesDestino>(rutaDestinos!),
    enabled: Boolean(rutaDestinos),
  })
  const equipoElegido = destinos.data?.equipos.find(e => e.id === equipoId)
  const computadoraElegida = destinos.data?.conjuntos.find(c => c.id === conjuntoId)

  useEffect(() => {
    document.title = 'Registrar ticket · Mesa de Ayuda TI'
  }, [])

  const campoPersona = useRef<HTMLInputElement>(null)
  useEffect(() => {
    const vaciar = () => {
      const elemento = campoPersona.current
      if (!elemento || elemento.value === '') return
      const nativo = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set
      if (nativo) nativo.call(elemento, '')
      else elemento.value = ''
    }
    vaciar()
    const alVolver = () => vaciar()
    window.addEventListener('pageshow', alVolver)
    return () => window.removeEventListener('pageshow', alVolver)
  }, [])

  const hayTexto = textoPersona.trim().length > 1
  const consulta = useBuscarUsuarios(textoPersona.trim(), destino === 'persona' && !personaId && hayTexto)
  const encontrados = !personaId && hayTexto ? (consulta.data?.items ?? []) : []

  const computadoraIndividual = Boolean(equipoElegido && !equipoElegido.conjunto_id && /^(cpu|laptop|port[aá]til|computadora|pc)$/i.test(equipoElegido.tipo || ''))
  const destinoElegido = destino === 'oficina' ? oficinaElegida?.nombre : destino === 'propio' ? sesion.usuario?.nombre : personaNombre
  const conjuntoParaPrograma = categoriaDePc(categoria) ? equipoElegido?.conjunto_id || '' : ''
  const equipoValido = categoriaDePc(categoria)
    ? conjuntoId || conjuntoParaPrograma || computadoraIndividual
    : categoria.toLowerCase().includes('formate')
      ? equipoElegido && /^(cpu|laptop|computadora|pc)$/i.test(equipoElegido.tipo ?? '')
      : equipoId || conjuntoId
  const destinoListo = Boolean(destinoElegido && (equipoPendiente || (destinos.isSuccess && (equipoId || conjuntoId))))
  const descripcionLista = asunto.trim().length >= 4 && (equipoPendiente || Boolean(equipoValido))
  const asignacionLista = asignacion !== 'equipo' || Boolean(tecnicoId)
  const puedeEnviar = destinoListo && descripcionLista && asignacionLista
  const puedeAsignar = sesion.puede('tickets.reasignar')

  const enviar = async () => {
    if (bloqueoEnvio.current || !puedeEnviar) return
    bloqueoEnvio.current = true
    setError(null)
    setEnviando(true)
    try {
      const adjuntos: string[] = []
      for (const archivo of archivos) {
        const previa = subidos.current.get(archivo) ?? { clave: crypto.randomUUID() }
        subidos.current.set(archivo, previa)
        if (!previa.id) {
          const datos = new FormData()
          datos.append('archivo', archivo)
          const guardado = await api.subir<{ id: string }>('/adjuntos', datos, { headers: { 'Idempotency-Key': previa.clave } })
          previa.id = guardado.id
        }
        adjuntos.push(previa.id)
      }
      const cuerpo: CuerpoTicketManual = {
        persona: {
          ...(destino !== 'oficina' && afectadoId ? { afectado_id: afectadoId } : {}),
          detectado_por_tec: true,
        },
        asunto: asunto.trim(),
        prioridad,
        origen: 'tecnico',
        adjuntos,
        iniciar_atencion: false,
        ...(decisionIA ? { decision_categoria_ia: decisionIA } : {}),
        ...(descripcion.trim() ? { descripcion: descripcion.trim() } : {}),
        ...(categoria ? { categoria } : {}),
        ...(destino === 'oficina' ? { oficina_id: oficinaId } : {}),
        equipo_pendiente: equipoPendiente,
        ...(tecnicoId === 'sin_asignar' ? { asignacion: 'sin_asignar' as const } : tecnicoId ? { tecnico_id: tecnicoId } : {}),
        ...(equipoId && !conjuntoParaPrograma ? { activo_id: equipoId } : {}),
        ...(conjuntoParaPrograma || conjuntoId ? { conjunto_id: conjuntoParaPrograma || conjuntoId } : {}),
        ...(categoriaDePc(categoria) && programaNombre.trim() ? { sistema_afectado: programaNombre.trim() } : {}),
      }
      const creado = await api.crear<TicketCreado>('/tickets/manual', cuerpo, { headers: { 'Idempotency-Key': claveSolicitud(solicitud.current, cuerpo) } })
      await consultas.invalidateQueries({ queryKey: ['tickets'] })
      navegar(`/panel/tickets/${creado.ticket.id}`, { replace: true })
    } catch (fallo) {
      setError(fallo instanceof Error ? fallo.message : 'No pudimos registrar el ticket.')
    } finally {
      bloqueoEnvio.current = false
      setEnviando(false)
    }
  }

  const pasos = [
    { nombre: 'Identificar', subtitulo: 'Persona y equipo', listo: destinoListo },
    { nombre: 'Describir', subtitulo: 'Detalle y prioridad', listo: descripcionLista },
    { nombre: 'Registrar', subtitulo: 'Asignación final', listo: puedeEnviar },
  ]
  const pasosCompletos = (destinoListo ? 1 : 0) + (descripcionLista ? 1 : 0) + (puedeEnviar && paso === 2 ? 1 : 0)

  const equipoResumen = equipoPendiente
    ? (destino === 'oficina' ? 'Incidencia general de oficina' : 'Equipo por identificar')
    : destinos.data?.conjuntos.find(pc => pc.id === conjuntoParaPrograma)?.nombre || equipoElegido?.nombre || computadoraElegida?.nombre || ''

  return (
    <PantallaFormulario>
      <PageHeader
        titulo="Registrar ticket"
        descripcion="Registra una incidencia de forma ordenada y prepara su atención."
        acciones={
          <Button variante="secundario" icono={<ArrowLeft size={16} aria-hidden="true" />} onClick={() => navegar('/panel/tickets')}>
            Volver a la bandeja
          </Button>
        }
      />

      {/* Stepper horizontal clicable */}
      <ol aria-label="Progreso del registro" className="registro-stepper">
        {pasos.map((item, indice) => {
          const estado = indice === paso ? 'activo' : indice < paso && item.listo ? 'completado' : 'pendiente'
          const puedeSaltar = indice < paso || (indice === 1 && destinoListo) || (indice === 2 && destinoListo && descripcionLista)
          return (
            <li key={item.nombre}>
              <button
                type="button"
                disabled={!puedeSaltar}
                aria-current={indice === paso ? 'step' : undefined}
                data-estado={estado}
                onClick={() => puedeSaltar && irAPaso(indice)}
                className="registro-paso disabled:cursor-default"
              >
                <span className="registro-paso-num" aria-hidden>
                  {estado === 'completado' ? <Check size={13} strokeWidth={2.8} /> : indice + 1}
                </span>
                <span className="min-w-0">
                  <span className="block truncate leading-tight">{item.nombre}</span>
                  <span className="hidden truncate text-[11px] font-normal opacity-75 sm:block">{item.subtitulo}</span>
                </span>
              </button>
            </li>
          )
        })}
      </ol>

      <div className="mt-4 grid min-w-0 grid-cols-1 items-start gap-4 lg:grid-cols-[minmax(0,2fr)_minmax(280px,1fr)]">
        <div className="flex min-w-0 flex-col gap-5">
          <Panel
            titulo={
              <span ref={focoPaso} tabIndex={-1} className="outline-none">
                {['1. ¿A quién afecta la incidencia?', '2. Describe el problema', '3. Asigna y registra el ticket'][paso]}
              </span>
            }
            descripcion={
              [
                'Selecciona a la persona u oficina afectada y el equipo involucrado.',
                'Detalla qué sucede, clasifica el caso y define la prioridad.',
                'Define quién atenderá este ticket antes de registrarlo.',
              ][paso]
            }
            className="shadow-sm"
          >
            {/* ── PASO 1: IDENTIFICAR ── */}
            <div hidden={paso !== 0} className="space-y-4">
              <div className="space-y-3">
                <div role="group" aria-label="Destino del reporte" className="grid gap-2.5 sm:grid-cols-3">
                  {([
                    { valor: 'persona', nombre: 'Un trabajador', detalle: 'Persona específica', Icono: UserRound, tono: 'azul' },
                    { valor: 'oficina', nombre: 'Una oficina', detalle: 'Área o equipo común', Icono: Building2, tono: 'turquesa' },
                    { valor: 'propio', nombre: 'Mi incidencia', detalle: 'Mi propio equipo', Icono: UserCheck, tono: 'violeta' },
                  ] as const).map(({ valor, nombre, detalle, Icono, tono }) => (
                    <button
                      key={valor}
                      type="button"
                      aria-pressed={destino === valor}
                      data-tono={tono}
                      onClick={() => destino !== valor && cambiarDestino(valor)}
                      className="registro-opcion-card"
                    >
                      <span className="registro-opcion-icono">
                        <Icono size={18} aria-hidden />
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-sm font-semibold text-foreground">{nombre}</span>
                        <span className="block truncate text-xs text-muted-foreground">{detalle}</span>
                      </span>
                    </button>
                  ))}
                </div>

                {destino === 'oficina' ? (
                  <div className="grid gap-3 sm:grid-cols-2">
                    <SelectorZonaRico
                      etiqueta="Zona"
                      valor={zonaId}
                      zonas={zonas.data?.items ?? []}
                      placeholder="Todas las zonas"
                      alCambiar={(nuevaZona) => {
                        setZonaId(nuevaZona)
                        setOficinaId('')
                        limpiarEquipo()
                      }}
                    />
                    <SelectorOficinaRico
                      etiqueta="Oficina afectada"
                      valor={oficinaId}
                      oficinas={oficinas.data?.items ?? []}
                      zonas={zonas.data?.items ?? []}
                      placeholder="Selecciona una oficina"
                      alCambiar={(nuevaOficina) => {
                        setOficinaId(nuevaOficina)
                        limpiarEquipo()
                      }}
                    />
                  </div>
                ) : destino === 'propio' ? (
                  <div className="registro-persona-card">
                    <div className="flex min-w-0 items-center gap-3">
                      {sesion.usuario?.id ? (
                        <AvatarTecnico id={sesion.usuario.id} nombre={sesion.usuario.nombre} tamano="sm" />
                      ) : null}
                      <div className="min-w-0">
                        <p className="truncate text-sm font-bold text-foreground">{sesion.usuario?.nombre}</p>
                        <p className="truncate text-xs text-muted-foreground">
                          {[sesion.usuario?.oficina_nombre, sesion.usuario?.zona_nombre].filter(Boolean).join(' · ') || 'Cuenta actual de TI'}
                        </p>
                      </div>
                    </div>
                  </div>
                ) : personaId ? (
                  <div className="registro-persona-card">
                    <div className="flex min-w-0 items-center gap-3">
                      <AvatarTecnico id={personaId} nombre={personaNombre} tamano="sm" />
                      <div className="min-w-0">
                        <p className="truncate text-sm font-bold text-foreground" title={personaNombre}>{personaNombre}</p>
                        {personaDetalle ? (
                          <p className="truncate text-xs text-muted-foreground">{personaDetalle}</p>
                        ) : null}
                      </div>
                    </div>
                    <Button
                      tamano="sm"
                      variante="secundario"
                      onClick={() => {
                        setPersonaId(null)
                        setPersonaNombre('')
                        setPersonaDetalle('')
                        setTextoPersona('')
                        limpiarEquipo()
                        window.requestAnimationFrame(() => campoPersona.current?.focus())
                      }}
                    >
                      Cambiar
                    </Button>
                  </div>
                ) : (
                  <div className="space-y-2">
                    <label htmlFor="buscar-persona" className="block text-sm font-semibold text-foreground">
                      Persona afectada
                    </label>
                    <div className="relative">
                      <Search
                        size={16}
                        className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-muted-foreground"
                        aria-hidden="true"
                      />
                      <input
                        id="buscar-persona"
                        ref={campoPersona}
                        value={textoPersona}
                        onChange={(evento) => {
                          setTextoPersona(evento.target.value)
                          setPersonaId(null)
                          setPersonaNombre('')
                          setPersonaDetalle('')
                          limpiarEquipo()
                        }}
                        placeholder="Escribe el nombre o apellido del trabajador…"
                        className="h-[var(--spacing-control)] w-full rounded-[var(--radius-control)] border border-input bg-surface pr-9 pl-9 text-sm text-foreground placeholder:text-muted-foreground focus:border-primary focus:outline-none"
                        role="combobox"
                        aria-autocomplete="list"
                        aria-expanded={encontrados.length > 0}
                        aria-controls="resultados-persona"
                        autoComplete="off"
                        autoCorrect="off"
                        autoCapitalize="off"
                        spellCheck={false}
                        name="persona-filtro"
                        data-1p-ignore="true"
                        data-lpignore="true"
                        data-form-type="other"
                        onClick={(evento) => {
                          if (evento.currentTarget.value) evento.currentTarget.select()
                        }}
                      />
                      {textoPersona ? (
                        <button
                          type="button"
                          aria-label="Limpiar búsqueda"
                          onClick={() => setTextoPersona('')}
                          className="absolute top-1/2 right-2.5 -translate-y-1/2 rounded p-0.5 text-muted-foreground hover:bg-muted hover:text-foreground"
                        >
                          <X size={14} aria-hidden />
                        </button>
                      ) : null}
                    </div>

                    {encontrados.length > 0 ? (
                      <ul
                        id="resultados-persona"
                        className="sin-barra max-h-56 divide-y divide-border/70 overflow-y-auto rounded-[var(--radius-control)] border border-border bg-surface shadow-sm"
                      >
                        {encontrados.map((persona) => (
                          <li key={persona.id}>
                            <button
                              type="button"
                              onClick={() => {
                                setPersonaId(persona.id)
                                setPersonaNombre(persona.nombre)
                                setPersonaDetalle(persona.oficina_nombre || '')
                                setTextoPersona(persona.nombre)
                                limpiarEquipo()
                              }}
                              className="flex w-full items-center justify-between gap-2.5 px-3 py-2 text-left text-sm transition-colors hover:bg-muted"
                            >
                              <span className="flex min-w-0 flex-1 items-center gap-2.5">
                                <AvatarTecnico id={persona.id} nombre={persona.nombre} tieneFoto={Boolean((persona as { tiene_foto?: boolean }).tiene_foto)} tamano="sm" />
                                <span className="truncate font-medium text-foreground">{persona.nombre}</span>
                              </span>
                              {persona.oficina_nombre ? (
                                <span className="max-w-[40%] shrink-0 truncate text-xs text-muted-foreground" title={persona.oficina_nombre}>
                                  {persona.oficina_nombre}
                                </span>
                              ) : null}
                            </button>
                          </li>
                        ))}
                      </ul>
                    ) : consulta.isError && hayTexto ? (
                      <p role="alert" className="text-sm text-destructive-strong">
                        No pudimos buscar personas.{' '}
                        <button type="button" onClick={() => void consulta.refetch()} className="font-semibold underline">
                          Reintentar
                        </button>
                      </p>
                    ) : consulta.isFetching && hayTexto ? (
                      <p role="status" className="text-xs text-muted-foreground">Buscando trabajadores…</p>
                    ) : textoPersona.trim().length > 1 && !consulta.isLoading && encontrados.length === 0 ? (
                      <p className="rounded-[var(--radius-control)] border border-dashed border-border bg-surface-2 px-3 py-2.5 text-xs text-muted-foreground">
                        Nadie coincide con «{textoPersona.trim()}». Revisa la ortografía o verifica que el trabajador esté registrado.
                      </p>
                    ) : null}
                  </div>
                )}
              </div>

              {rutaDestinos ? (
                <>
                  {destinos.isPending ? <p role="status" className="text-xs text-muted-foreground">Cargando equipos registrados…</p> : null}
                  {destinos.isError ? <Button tamano="sm" variante="secundario" onClick={() => void destinos.refetch()}>Reintentar carga de equipos</Button> : null}
                  <EquiposRegistroTicket
                    opciones={destinos.data}
                    activo={equipoId}
                    conjunto={conjuntoId}
                    pendiente={equipoPendiente}
                    esOficina={destino === 'oficina'}
                    soloPropios={destino !== 'oficina'}
                    seleccionar={(equipo, pc, pendiente) => {
                      setEquipoId(equipo)
                      setConjuntoId(pc)
                      setEquipoPendiente(pendiente)
                    }}
                  />
                </>
              ) : null}
            </div>

            {/* ── PASO 2: DESCRIBIR ── */}
            <div hidden={paso !== 1} className="space-y-4">
              {/* Bloque A: Detalle de la incidencia */}
              <div className="registro-seccion space-y-3">
                <h3 className="registro-seccion-titulo">
                  <FileText size={14} className="text-primary" aria-hidden />
                  <span>Detalle de la incidencia</span>
                </h3>
                <Input
                  etiqueta="Asunto"
                  requerido
                  maxLength={200}
                  value={asunto}
                  onChange={(evento) => {
                    if (asunto.trim() !== evento.target.value.trim()) setDecisionIA(null)
                    setAsunto(evento.target.value)
                  }}
                  placeholder="Ej. No enciende la computadora de ventanilla / Error al abrir SIGA"
                  ayuda={asunto.length > 180 ? `${asunto.length} / 200 caracteres` : undefined}
                />

                <Textarea
                  etiqueta="Descripción detallada"
                  filas={3}
                  maxLength={4000}
                  value={descripcion}
                  onChange={(evento) => {
                    if (descripcion.trim() !== evento.target.value.trim()) setDecisionIA(null)
                    setDescripcion(evento.target.value)
                  }}
                  placeholder="Qué ocurre exactamente, desde cuándo empezó y si ya se intentó alguna solución."
                />
              </div>

              {/* Bloque B: Clasificación y prioridad */}
              <div className="registro-seccion space-y-3.5">
                <h3 className="registro-seccion-titulo">
                  <Tag size={14} className="text-ai" aria-hidden />
                  <span>Clasificación y prioridad</span>
                </h3>

                <CategoriaTicket
                  categorias={catalogos.data?.categorias ?? []}
                  valor={categoria}
                  alCambiar={setCategoria}
                  asunto={asunto}
                  descripcion={descripcion}
                  activo={paso === 1}
                  alEvaluar={setDecisionIA}
                />

                {categoriaDePc(categoria) ? (
                  <div className="space-y-1.5">
                    <Input
                      etiqueta="Programa específico afectado"
                      maxLength={120}
                      placeholder="Ej. SIGA, SIAF, SGD, Microsoft Office, Correo institucional…"
                      value={programaNombre}
                      onChange={evento => setProgramaNombre(evento.target.value)}
                    />
                    {conjuntoParaPrograma ? (
                      <p className="text-xs text-muted-foreground">
                        Al tratarse de un programa, el ticket se vinculará a la computadora completa.
                      </p>
                    ) : null}
                  </div>
                ) : null}

                {destinoListo && !equipoPendiente && !equipoValido ? (
                  <div role="status" className="flex flex-wrap items-center justify-between gap-2 rounded-[var(--radius-control)] border border-warning-borde bg-warning-soft px-3 py-2.5 text-xs text-warning-strong">
                    <span className="flex items-center gap-2 font-medium">
                      <CircleAlert size={15} className="shrink-0" aria-hidden />
                      La categoría «{categoria}» requiere seleccionar una computadora (CPU/Laptop) o marcar «Equipo por identificar».
                    </span>
                    <Button tamano="sm" variante="secundario" onClick={() => irAPaso(0)}>
                      Cambiar equipo
                    </Button>
                  </div>
                ) : null}

                <div className="space-y-2">
                  <span className="block text-sm font-semibold text-foreground">Prioridad</span>
                  <div role="group" aria-label="Prioridad del ticket" className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
                    {PRIORIDADES_DISPONIBLES.map(item => {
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
                            {item.detalle}
                          </span>
                        </button>
                      )
                    })}
                  </div>
                </div>
              </div>

              {/* Bloque C: Evidencias */}
              <div className="registro-seccion space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <h3 className="registro-seccion-titulo mb-0!">
                    <Paperclip size={14} className="text-muted-foreground" aria-hidden />
                    <span>Evidencias <span className="font-normal normal-case tracking-normal opacity-80">(opcional)</span></span>
                  </h3>
                  <span className="cifra rounded-full border border-border bg-surface px-2 py-0.5 text-[11px] font-semibold text-muted-foreground">
                    {archivos.length} / 5 archivos
                  </span>
                </div>

                <input
                  ref={campoArchivos}
                  type="file"
                  multiple
                  hidden
                  onChange={evento => {
                    const elegidos = Array.from(evento.target.files ?? [])
                    evento.target.value = ''
                    const nuevos = elegidos.filter(
                      archivo => !archivos.some(previo => previo.name === archivo.name && previo.size === archivo.size && previo.lastModified === archivo.lastModified),
                    )
                    if (archivos.length + nuevos.length > 5) {
                      setError('Puedes adjuntar hasta 5 evidencias como máximo.')
                      return
                    }
                    setArchivos([...archivos, ...nuevos])
                    setError(null)
                  }}
                />

                <button
                  type="button"
                  disabled={enviando || archivos.length >= 5}
                  onClick={() => campoArchivos.current?.click()}
                  className="flex w-full items-center gap-3 rounded-[var(--radius-control)] border border-dashed border-input bg-surface px-3.5 py-3 text-left transition-colors hover:border-primary-borde hover:bg-primary-soft/40 disabled:cursor-not-allowed disabled:opacity-50"
                >
                  <span className="grid size-9 shrink-0 place-items-center rounded-full bg-primary-soft text-primary-strong">
                    <UploadCloud size={18} aria-hidden />
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block text-sm font-semibold text-foreground">
                      {archivos.length >= 5 ? 'Límite de 5 archivos alcanzado' : 'Haz clic para adjuntar evidencias'}
                    </span>
                    <span className="block text-xs text-muted-foreground">
                      Capturas de error, fotos del equipo o documentos de respaldo
                    </span>
                  </span>
                </button>

                {archivos.length > 0 ? (
                  <ul className="space-y-1.5 pt-1">
                    {archivos.map((archivo, indice) => (
                      <li
                        key={`${archivo.name}-${indice}`}
                        className="flex items-center justify-between gap-2 rounded-[var(--radius-badge)] border border-border bg-surface px-2.5 py-1.5 text-xs"
                      >
                        <span className="flex min-w-0 items-center gap-2">
                          <Paperclip size={12} className="shrink-0 text-primary" aria-hidden />
                          <span className="truncate font-medium text-foreground">{archivo.name}</span>
                          <span className="cifra shrink-0 text-muted-foreground">({formatearTamano(archivo.size)})</span>
                        </span>
                        <button
                          type="button"
                          aria-label={`Quitar ${archivo.name}`}
                          disabled={enviando}
                          onClick={() => setArchivos(archivos.filter(item => item !== archivo))}
                          className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded text-muted-foreground transition-colors hover:bg-destructive-soft hover:text-destructive-strong"
                        >
                          <Trash2 size={13} aria-hidden />
                        </button>
                      </li>
                    ))}
                  </ul>
                ) : null}
              </div>
            </div>

            {/* ── PASO 3: ASIGNAR Y REGISTRAR ── */}
            <div hidden={paso !== 2} className="space-y-4">
              <div role="group" aria-label="Modo de asignación" className={`grid gap-2.5 ${puedeAsignar ? 'sm:grid-cols-3' : 'sm:grid-cols-2'}`}>
                <button
                  type="button"
                  aria-pressed={asignacion === 'propia'}
                  data-tono="esmeralda"
                  onClick={() => { setAsignacion('propia'); setTecnicoId('') }}
                  className="registro-opcion-card"
                >
                  <span className="registro-opcion-icono"><UserCog size={18} aria-hidden /></span>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-sm font-semibold text-foreground">Yo lo atenderé</span>
                    <span className="block truncate text-xs text-muted-foreground">Asignar a mi cuenta</span>
                  </span>
                </button>

                {puedeAsignar ? (
                  <button
                    type="button"
                    aria-pressed={asignacion === 'equipo'}
                    data-tono="azul"
                    onClick={() => { setAsignacion('equipo'); setTecnicoId('') }}
                    className="registro-opcion-card"
                  >
                    <span className="registro-opcion-icono"><Users size={18} aria-hidden /></span>
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-sm font-semibold text-foreground">Otro técnico</span>
                      <span className="block truncate text-xs text-muted-foreground">Elegir del Equipo TI</span>
                    </span>
                  </button>
                ) : null}

                <button
                  type="button"
                  aria-pressed={asignacion === 'libre'}
                  data-tono="ambar"
                  onClick={() => { setAsignacion('libre'); setTecnicoId('sin_asignar') }}
                  className="registro-opcion-card"
                >
                  <span className="registro-opcion-icono"><Inbox size={18} aria-hidden /></span>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-sm font-semibold text-foreground">Sin asignar</span>
                    <span className="block truncate text-xs text-muted-foreground">Dejar en cola general</span>
                  </span>
                </button>
              </div>

              {asignacion === 'equipo' ? (
                <SelectorTecnicoTicket
                  tecnicos={(tecnicos.data?.items ?? []).filter(tecnico => tecnico.id !== sesion.usuario?.id)}
                  valor={tecnicoId}
                  alCambiar={setTecnicoId}
                />
              ) : null}

              <p className="rounded-[var(--radius-control)] border border-border bg-surface-2 px-3 py-2 text-xs text-muted-foreground">
                Al registrar, serás redirigido a la ficha del ticket donde podrás iniciar la atención o registrar notas técnicas.
              </p>
            </div>

            {error ? (
              <p role="alert" className="mt-3 flex items-start gap-2 rounded-[var(--radius-control)] border border-destructive-borde bg-destructive-soft p-3 text-sm text-destructive-strong">
                <CircleAlert size={16} className="mt-0.5 shrink-0" aria-hidden />
                <span>{error}</span>
              </p>
            ) : null}

            <div className="mt-5 flex flex-wrap items-center justify-between gap-2 border-t border-border pt-4">
              {paso > 0 ? (
                <Button variante="secundario" icono={<ArrowLeft size={15} />} disabled={enviando} onClick={() => irAPaso(paso - 1)}>
                  Anterior
                </Button>
              ) : (
                <span className="text-xs text-muted-foreground">
                  {destinoListo ? 'Paso 1 listo para continuar.' : 'Selecciona el afectado y el equipo.'}
                </span>
              )}

              {paso < 2 ? (
                <Button
                  variante="destacado"
                  icono={<ArrowRight size={15} />}
                  disabled={paso === 0 ? !destinoListo : !descripcionLista}
                  onClick={() => irAPaso(paso + 1)}
                >
                  Continuar
                </Button>
              ) : (
                <Button
                  variante="destacado"
                  cargando={enviando}
                  disabled={!puedeEnviar}
                  icono={<TicketPlus size={16} />}
                  onClick={() => void enviar()}
                >
                  Registrar ticket
                </Button>
              )}
            </div>
          </Panel>
        </div>

        {/* ── PANEL LATERAL: RESUMEN EN VIVO ── */}
        <div className="min-w-0 lg:sticky lg:top-20">
          <Panel
            titulo={
              <span className="flex items-center gap-2">
                <ClipboardCheck size={17} className="text-primary" aria-hidden="true" />
                <span>Resumen del ticket</span>
              </span>
            }
            acciones={
              <span className="cifra inline-flex items-center gap-1 rounded-full border border-primary-borde bg-primary-soft px-2.5 py-0.5 text-[11px] font-bold text-primary-strong">
                {pasosCompletos}/3 listos
              </span>
            }
            className="shadow-sm"
          >
            <div className="flex min-w-0 flex-col gap-3.5">
              {/* Progreso segmentado de 3 pasos */}
              <div className="grid grid-cols-3 gap-1.5" aria-label={`Avance: ${pasosCompletos} de 3 pasos completados`}>
                {[
                  { idx: 0, etiqueta: 'Destino', listo: destinoListo },
                  { idx: 1, etiqueta: 'Detalle', listo: descripcionLista },
                  { idx: 2, etiqueta: 'Asignación', listo: puedeEnviar },
                ].map(item => (
                  <button
                    key={item.idx}
                    type="button"
                    onClick={() => irAPaso(item.idx)}
                    className="group flex flex-col gap-1 text-left"
                  >
                    <span
                      className={cn(
                        'h-1.5 w-full rounded-full transition-colors',
                        item.listo
                          ? 'bg-emerald-500'
                          : paso === item.idx
                            ? 'bg-primary'
                            : 'bg-muted',
                      )}
                    />
                    <span className={cn(
                      'flex items-center gap-1 text-[10px] font-semibold transition-colors',
                      item.listo
                        ? 'text-emerald-600 dark:text-emerald-400'
                        : paso === item.idx
                          ? 'text-primary-strong'
                          : 'text-muted-foreground group-hover:text-foreground',
                    )}>
                      {item.listo ? <Check size={10} strokeWidth={3} aria-hidden /> : null}
                      <span className="truncate">{item.etiqueta}</span>
                    </span>
                  </button>
                ))}
              </div>

              {/* Tarjeta destacada de la incidencia con acento de prioridad */}
              <div className="relative overflow-hidden rounded-[var(--radius-control)] border border-border bg-surface-2/70 p-3 pl-4">
                <span
                  aria-hidden
                  className={cn(
                    'absolute inset-y-0 left-0 w-1',
                    prioridad === 'critica'
                      ? 'bg-destructive-strong'
                      : prioridad === 'alta'
                        ? 'bg-warning-strong'
                        : prioridad === 'baja'
                          ? 'bg-success-strong'
                          : 'bg-primary',
                  )}
                />
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground">Incidencia</span>
                  <PrioridadBadge prioridad={prioridad} tamano="sm" />
                </div>
                {asunto.trim() ? (
                  <p className="mt-1 break-words text-sm font-bold text-foreground">{asunto.trim()}</p>
                ) : (
                  <p className="mt-1 text-xs italic text-muted-foreground">Escribe el asunto en el paso 2…</p>
                )}
                {descripcion.trim() ? (
                  <p className="mt-1 line-clamp-2 text-xs leading-relaxed text-muted-foreground">{descripcion.trim()}</p>
                ) : null}
              </div>

              {/* Ficha estructurada con iconos */}
              <dl className="flex min-w-0 flex-col gap-2 text-xs">
                <DatoResumen
                  icono={destino === 'oficina' ? <Building2 size={13} /> : <UserRound size={13} />}
                  etiqueta={destino === 'oficina' ? 'Oficina' : 'Afectado'}
                  valor={destinoElegido || ''}
                  pendiente="Por seleccionar"
                />
                {oficinaElegida && destino === 'oficina' ? (
                  <DatoResumen
                    icono={<MapPin size={13} />}
                    etiqueta="Zona"
                    valor={oficinaElegida.zona_nombre || 'Sin zona'}
                  />
                ) : null}
                <DatoResumen
                  icono={<Monitor size={13} />}
                  etiqueta="Equipo"
                  valor={equipoResumen}
                  pendiente="Por definir"
                />
                <DatoResumen
                  icono={<Tag size={13} />}
                  etiqueta="Categoría"
                  valor={categoria}
                  pendiente="Sin clasificar"
                />
                {categoriaDePc(categoria) && programaNombre.trim() ? (
                  <DatoResumen
                    icono={<FileText size={13} />}
                    etiqueta="Programa"
                    valor={programaNombre.trim()}
                  />
                ) : null}
                {archivos.length > 0 ? (
                  <DatoResumen
                    icono={<Paperclip size={13} />}
                    etiqueta="Evidencias"
                    valor={`${archivos.length} ${archivos.length === 1 ? 'archivo adjunto' : 'archivos adjuntos'}`}
                  />
                ) : null}
                <DatoResumen
                  icono={<Wrench size={13} />}
                  etiqueta="Asignación"
                  valor={asignado}
                  pendiente="Por definir"
                />
              </dl>
            </div>
          </Panel>
        </div>
      </div>
    </PantallaFormulario>
  )
}

function DatoResumen({ icono, etiqueta, valor, pendiente }: { icono: ReactNode; etiqueta: string; valor: string; pendiente?: string }) {
  const listo = Boolean(valor && valor !== 'Por elegir técnico')
  return (
    <div className="flex items-center justify-between gap-2.5 rounded-[var(--radius-control)] border border-border/60 bg-surface-2/40 px-2.5 py-2">
      <dt className="flex shrink-0 items-center gap-1.5 text-xs font-medium text-muted-foreground">
        <span className={cn('text-muted-foreground/80', listo && 'text-primary')} aria-hidden>{icono}</span>
        <span>{etiqueta}</span>
      </dt>
      <dd
        className={cn(
          'min-w-0 truncate text-right text-xs',
          listo ? 'font-semibold text-foreground' : 'italic text-muted-foreground/75',
        )}
        title={valor || pendiente}
      >
        {valor || pendiente || '—'}
      </dd>
    </div>
  )
}
