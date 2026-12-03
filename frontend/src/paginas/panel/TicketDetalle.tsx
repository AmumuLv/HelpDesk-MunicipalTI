/**
 * Detalle de ticket para el equipo TI.
 *
 * Tres bloques: la conversación (si la API dice que este ticket la tiene), las
 * notas internas (que el usuario nunca ve) y el panel de IA con su explicación.
 *
 * El AIPanel solo se monta si el backend devuelve sugerencias y la persona las
 * tiene activadas: si están desactivadas, no hay franja, no hay columna de
 * confianza y no se insinúa que falte algo.
 */

import { Activity, AppWindow, ArrowLeft, ArrowUpRight, Building2, CalendarClock, CheckCircle2, ChevronRight, CircleAlert, Download, FileText, Flag, Image as ImageIcon, Lock, MapPin, MessageSquare, Paperclip, Pause, PauseCircle, Pencil, Play, RotateCcw, Save, Send, ShieldAlert, Sparkles, Tag, ThumbsDown, ThumbsUp, Timer, UserCheck, UserMinus, Users, Wrench } from 'lucide-react'
import { useEffect, useState, type ReactNode } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { Link, useLocation, useParams } from 'react-router-dom'

import { api } from '../../api/cliente'
import { descargarDeLaApi, nombreDeArchivo } from '../../api/descarga'
import { useTiempoReal } from '../../api/tiempoReal'
import {
  useNotasTicket,
  usePreferenciaIa,
  useAjustesTicket,
  useSugerenciasTicket,
  useTecnicos,
  useTicket,
} from '../../api/hooks'
import type { CuerpoAsignarTicket, CuerpoCambiarEstado, CuerpoMensaje } from '../../api/tipos'
import { EstadoBadge, PrioridadBadge, SlaBadge } from '../../componentes/dominio/Badge'
import { EditorTicketSheet, type PayloadEdicionTicket } from '../../componentes/dominio/EditorTicketSheet'
import { IntervencionTicket, type DatosIntervencion } from '../../componentes/dominio/IntervencionTicket'
import { consultaAfectada } from '../../api/sincronizacion'
import { SelectorTecnicoTicket } from '../../componentes/dominio/SelectorTecnicoTicket'
import { AIPanel } from '../../componentes/dominio/AIPanel'
import { ChatThread } from '../../componentes/dominio/ChatThread'
import { Timeline } from '../../componentes/dominio/Timeline'
import { Button } from '../../componentes/base/Button'
import { Textarea } from '../../componentes/base/Campo'
import { ConfirmDialog, DialogModal, Sheet } from '../../componentes/base/Sobreposiciones'
import { ErrorState, PageHeader, Panel, SkeletonPanel } from '../../componentes/base/Estructura'
import { AvatarTecnico } from '../../componentes/dominio/AvatarTecnico'
import { FechasTicket } from '../../componentes/dominio/FechasTicket'
import { fechaHora } from '../../dominio/formato'
import { cn } from '../../lib/cn'
import { origenDe, TRANSICIONES_TICKET } from '../../dominio/estados'
import { useAvisos } from '../../estado/useAvisos'
import { useSesion } from '../../estado/useSesion'
import { ZonaBadge } from '../../componentes/dominio/ZonaBadge'
import { EnlaceOficina } from '../../componentes/dominio/EnlaceOficina'
import { IconoTipoEquipo } from '../../componentes/dominio/IconoTipoEquipo'
import { HistorialConjunto } from '../../componentes/dominio/HistorialConjunto'

export function TicketDetalle() {
  const { id } = useParams<{ id: string }>()
  const ubicacion = useLocation()
  const regreso = (ubicacion.state as { regresoExplorador?: { url: string; posicion: number } } | null)?.regresoExplorador
  const origenExplorador = regreso && /^\/panel\/(tickets|mis-asignaciones|cerrados)(\?|$)/.test(regreso.url) ? regreso : undefined
  const sesion = useSesion()
  const avisos = useAvisos()
  const consultas = useQueryClient()

  const ticket = useTicket(id)
  const ajustes = useAjustesTicket()
  const [editando, setEditando] = useState(false)
  const [guardandoFicha, setGuardandoFicha] = useState(false)
  const [errorEdicion, setErrorEdicion] = useState('')
  useEffect(() => { setEditando(false) }, [id])
  const guardarFicha = async (payload: PayloadEdicionTicket) => {
    if (guardandoFicha) return
    setGuardandoFicha(true)
    setErrorEdicion('')
    try {
      await api.editar(`/tickets/${id}`, payload)
      await Promise.all([
        ticket.refetch(),
        consultas.invalidateQueries({ queryKey: ['tickets'] }),
        consultas.invalidateQueries({ queryKey: ['mis-tickets'] }),
        consultas.invalidateQueries({ queryKey: ['activos-tickets'] }),
        consultas.invalidateQueries({ queryKey: ['destinos-ticket'] }),
      ])
      setEditando(false)
      avisos.exito('Incidencia actualizada')
    } catch (error) {
      setErrorEdicion(error instanceof Error ? error.message : 'No pudimos guardar los cambios.')
    } finally {
      setGuardandoFicha(false)
    }
  }
  const datos = ticket.data
  const tieneChat = Boolean(datos?.tiene_chat)
  useTiempoReal('ticket', id, tieneChat)
  const aceptacion = datos?.aceptacion as Aceptacion | undefined
  const notas = useNotasTicket(id)
  const tecnicos = useTecnicos()
  const preferenciaIA = usePreferenciaIa()
  const [panelIA, setPanelIA] = useState<'similares' | 'otras' | null>(null)
  const permiteIA = preferenciaIA.data?.recomendaciones_visibles === true
  const sugerencias = useSugerenciasTicket(id, permiteIA && panelIA === 'otras')
  const similares = useQuery({
    queryKey: ['ticket', id, 'soluciones-similares'],
    enabled: Boolean(id) && permiteIA && panelIA === 'similares',
    queryFn: () => api.obtener<{ items: SolucionSimilar[] }>(`/tickets/${id}/ia/soluciones-similares`),
    retry: false,
  })

  const [mensaje, setMensaje] = useState('')
  const [nota, setNota] = useState('')
  const [tecnicoId, setTecnicoId] = useState('')
  const [pausaMotivo, setPausaMotivo] = useState('')
  const [mostrarAsignacion, setMostrarAsignacion] = useState(false)
  const [enviandoMensaje, setEnviandoMensaje] = useState(false)
  const [guardandoNota, setGuardandoNota] = useState(false)
  const [asignando, setAsignando] = useState(false)
  const [cambiandoEstado, setCambiandoEstado] = useState(false)
  const [confirmarEstado, setConfirmarEstado] = useState(false)
  const [intervencion, setIntervencion] = useState<'finalizar' | 'equipo' | 'obsolescencia' | null>(null)
  const [confirmarReapertura, setConfirmarReapertura] = useState(false)
  const [calificandoSimilares, setCalificandoSimilares] = useState(false)

  const revisionPorSimilar = new Map(
    (sugerencias.data?.soluciones_similares ?? []).map(item => [item.id, item.mi_revision]),
  )

  const calificarSimilares = async (ids: string[], util: boolean) => {
    if (!id || !ids.length) return
    setCalificandoSimilares(true)
    try {
      await Promise.all(
        ids.map(sugeridoId =>
          api.crear(`/tickets/${id}/ia/similitud/revision`, { sugerido_id: sugeridoId, util }),
        ),
      )
      await sugerencias.refetch()
      avisos.exito(
        ids.length > 1
          ? (util ? 'Todas las coincidencias marcadas como útiles' : 'Todas marcadas como no útiles')
          : (util ? 'Marcada como útil para la IA' : 'Marcada como no útil'),
      )
    } catch {
      avisos.error('No se pudo guardar la calificación para la IA.')
    } finally {
      setCalificandoSimilares(false)
    }
  }


  useEffect(() => {
    if (datos) document.title = `${datos.codigo} · Mesa de Ayuda TI`
  }, [datos])

  /*
    Refrescar todo lo que un cambio de estado deja anticuado.

    Antes solo se recargaba la ficha. Con `staleTime` de 30 s y
    `refetchOnWindowFocus: false` —que es como está configurado el cliente a
    propósito, para que la bandeja no parpadee—, la lista, el resumen y la campana
    se quedaban con lo viejo: **al cerrar un ticket, la bandeja de «Abiertos» lo
    seguía enseñando abierto** y el contador del resumen no bajaba.

    `['tickets']` es prefijo y cubre también `['tickets', 'resumen']` y las listas
    con filtros. La ficha va aparte porque su clave es `['ticket', id]`, en
    singular. Y los conteos por equipo son otra clave, `['activos-tickets']`: la
    ficha del equipo cuenta sus tickets abiertos, y con 60 s de caché también se
    quedaba diciendo que había uno abierto después de cerrarlo.
  */
  const refrescarTrasCambio = async () => {
    await Promise.all([
      ticket.refetch(),
      notas.refetch(),
      consultas.invalidateQueries({ queryKey: ['tickets'] }),
      consultas.invalidateQueries({ queryKey: ['ticket'] }),
      consultas.invalidateQueries({ queryKey: ['activos-tickets'] }),
      consultas.invalidateQueries({ queryKey: ['analitica'] }),
      consultas.invalidateQueries({ queryKey: ['campanas'] }),
      consultas.invalidateQueries({ queryKey: ['notificaciones'] }),
    ])
  }

  const enviarMensaje = async (adjuntos: string[] = []) => {
    if (!id || (!mensaje.trim() && !adjuntos.length) || enviandoMensaje) return false
    setEnviandoMensaje(true)
    try {
      const cuerpo: CuerpoMensaje = { cuerpo: mensaje.trim(), adjuntos }
      await api.crear(`/tickets/${id}/mensajes`, cuerpo)
      setMensaje('')
      await Promise.all([ticket.refetch(), notas.refetch()])
      await consultas.invalidateQueries({ queryKey: ['ticket', id, 'mensajes'] })
      return true
    } catch (fallo) {
      avisos.desdeError(fallo)
      return false
    } finally {
      setEnviandoMensaje(false)
    }
  }

  const enviarNota = async () => {
    if (!id || !nota.trim()) return
    setGuardandoNota(true)
    try {
      await api.crear(`/tickets/${id}/notas`, { cuerpo: nota.trim(), visible_usuario: false })
      setNota('')
      await notas.refetch()
      avisos.exito('Nota interna guardada', 'El usuario no la ve.')
    } catch (fallo) {
      avisos.desdeError(fallo)
    } finally {
      setGuardandoNota(false)
    }
  }

  const asignar = async () => {
    if (!id || !tecnicoId) return
    setAsignando(true)
    try {
      const cuerpo: CuerpoAsignarTicket = { tecnico_id: tecnicoId, confirmar_fuera_de_horario: true, iniciar_atencion: false }
      await api.crear(`/tickets/${id}/asignar`, cuerpo)
      await refrescarTrasCambio()
      setMostrarAsignacion(false)
      const tecnico = tecnicos.data?.items.find((item) => item.id === tecnicoId)
      avisos.exito(tecnico ? `Ticket asignado a ${tecnico.nombre}` : 'Ticket asignado')
    } catch (fallo) {
      avisos.desdeError(fallo)
    } finally {
      setAsignando(false)
    }
  }

  const cambiarEstado = async (estado: string) => {
    if (!id || cambiandoEstado || estado === 'en_espera' && !pausaMotivo.trim()) return
    setCambiandoEstado(true)
    try {
      const cuerpo: CuerpoCambiarEstado = {
        estado,
        ...(estado === 'en_espera' ? { pausa_motivo: pausaMotivo.trim() } : {}),
      }
      await api.crear(`/tickets/${id}/estado`, cuerpo)
      setConfirmarEstado(false)
      setPausaMotivo('')
      await refrescarTrasCambio()
      avisos.exito('Estado actualizado')
    } catch (fallo) {
      avisos.desdeError(fallo)
    } finally {
      setCambiandoEstado(false)
    }
  }

  const guardarIntervencion = async (datos: DatosIntervencion, cerrar: boolean, confirmarCategoriaIA?: boolean) => {
    if (!id) return
    let datosFinales = datos
    if (confirmarCategoriaIA) {
      const actualizado = await api.editar<{ actualizado_en?: string }>(`/tickets/${id}`, {
        confirmar_categoria: true,
        version_esperada: datos.version_esperada,
      })
      if (actualizado.actualizado_en) {
        datosFinales = { ...datos, version_esperada: actualizado.actualizado_en }
      }
    }
    if (cerrar) await api.crear(`/tickets/${id}/estado`, { estado: 'cerrado', nota_resolucion: datosFinales.trabajo, intervencion: datosFinales })
    else await api.crear(`/tickets/${id}/intervencion`, datosFinales)
    void consultas.invalidateQueries({ predicate: query => consultaAfectada(query, new Set(['equipos', 'tickets'])) })
    await refrescarTrasCambio()
    setIntervencion(null)
    avisos.exito(cerrar ? 'Ticket cerrado' : 'Cambios guardados')
  }

  const reabrirTicket = async () => {
    if (!id) return
    setCambiandoEstado(true)
    try {
      await api.crear(`/tickets/${id}/estado`, { estado: 'en_progreso' })
      setConfirmarReapertura(false)
      await refrescarTrasCambio()
      avisos.exito('Ticket reabierto', 'Volvió a En progreso.')
    } catch (fallo) {
      avisos.desdeError(fallo)
    } finally {
      setCambiandoEstado(false)
    }
  }

  if (ticket.isLoading) return <SkeletonPanel filas={6} />

  if (ticket.isError || !datos) {
    return (
      <ErrorState
        mensaje="No pudimos cargar el ticket."
        detalle={ticket.error instanceof Error ? ticket.error.message : undefined}
        alReintentar={() => void ticket.refetch()}
      />
    )
  }

  return (
    <>
      <PageHeader
        titulo={datos.codigo}
        descripcion={<span className="text-base font-semibold text-foreground">{datos.asunto}</span>}
        migas={[
          { texto: 'Panel', enlace: '/panel' },
          { texto: 'Tickets', enlace: '/panel/tickets' },
          { texto: datos.codigo },
        ]}
        acciones={
          <div className="flex flex-wrap items-center gap-2">
            <Button asChild variante="secundario" tamano="sm">
              <Link
                to={origenExplorador?.url ?? '/panel/tickets'}
                state={origenExplorador ? { posicionTickets: origenExplorador.posicion } : undefined}
                className="flex items-center gap-1.5"
              >
                <ArrowLeft size={15} aria-hidden="true" />
                <span>Volver</span>
              </Link>
            </Button>

            <span className="hidden h-5 w-px bg-border sm:inline-block" aria-hidden="true" />

            {datos.estado !== 'cerrado' ? (
              <>
                {(TRANSICIONES_TICKET[datos.estado] ?? []).includes('en_progreso') ? (
                  <button
                    type="button"
                    disabled={cambiandoEstado}
                    onClick={() => void cambiarEstado('en_progreso')}
                    className="inline-flex h-9 items-center gap-1.5 rounded-[var(--radius-control)] border border-primary-borde bg-primary-soft px-3.5 text-sm font-semibold text-primary-strong transition-colors hover:bg-primary hover:text-white disabled:cursor-not-allowed disabled:opacity-50"
                  >
                    <Play size={15} aria-hidden />
                    <span>{datos.estado === 'en_espera' ? 'Reanudar atención' : 'Iniciar atención'}</span>
                  </button>
                ) : null}

                {(TRANSICIONES_TICKET[datos.estado] ?? []).includes('en_espera') ? (
                  <button
                    type="button"
                    disabled={cambiandoEstado}
                    onClick={() => setConfirmarEstado(true)}
                    className="inline-flex h-9 items-center gap-1.5 rounded-[var(--radius-control)] border border-warning-borde bg-warning-soft px-3.5 text-sm font-semibold text-warning-strong transition-colors hover:bg-warning hover:text-white disabled:cursor-not-allowed disabled:opacity-50"
                  >
                    <Pause size={15} aria-hidden />
                    <span>Poner en espera</span>
                  </button>
                ) : null}

                {datos.puede_cerrar ? (
                  <button
                    type="button"
                    disabled={cambiandoEstado || asignando}
                    onClick={() => setIntervencion('finalizar')}
                    className="inline-flex h-9 items-center gap-1.5 rounded-[var(--radius-control)] border border-success bg-success px-4 text-sm font-semibold text-white shadow-xs transition-colors hover:bg-success-strong disabled:cursor-not-allowed disabled:opacity-50"
                  >
                    <CheckCircle2 size={15} aria-hidden />
                    <span>Finalizar</span>
                  </button>
                ) : null}
              </>
            ) : datos.puede_reabrir !== false ? (
              <button
                type="button"
                disabled={cambiandoEstado}
                onClick={() => setConfirmarReapertura(true)}
                className="inline-flex h-9 items-center gap-1.5 rounded-[var(--radius-control)] border border-primary-borde bg-primary-soft px-3.5 text-sm font-semibold text-primary-strong transition-colors hover:bg-primary hover:text-white disabled:cursor-not-allowed disabled:opacity-50"
              >
                <RotateCcw size={15} aria-hidden />
                <span>Reabrir ticket</span>
              </button>
            ) : null}
          </div>
        }
      />

      {/* 5 tarjetas independientes de estado del ticket (sin doble caja contenedora) */}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
        <DatoCabecera
          etiqueta="Fechas y tiempo"
          icono={<CalendarClock size={13} className="text-primary" aria-hidden />}
          acento="bg-primary"
        >
          <FechasTicket ticket={datos} />
        </DatoCabecera>

        <DatoCabecera
          etiqueta="Estado"
          icono={<Activity size={13} className={datos.estado === 'cerrado' ? 'text-slate-500' : 'text-primary'} aria-hidden />}
          acento={datos.estado === 'cerrado' ? 'bg-slate-500' : 'bg-primary'}
        >
          <EstadoBadge estado={datos.estado} />
        </DatoCabecera>

        <DatoCabecera
          etiqueta="Prioridad"
          icono={<Flag size={13} className={datos.prioridad === 'critica' ? 'text-destructive' : datos.prioridad === 'alta' ? 'text-warning' : 'text-primary'} aria-hidden />}
          acento={datos.prioridad === 'critica' ? 'bg-destructive' : datos.prioridad === 'alta' ? 'bg-warning' : 'bg-primary'}
        >
          <PrioridadBadge prioridad={datos.prioridad} />
        </DatoCabecera>

        {datos.sla ? (
          <DatoCabecera
            etiqueta={datos.sla.modo === 'responder' ? 'Plazo primera atención' : 'Plazo de resolución'}
            icono={<Timer size={13} className={datos.sla.estado === 'vencido' || datos.sla.estado === 'critico' ? 'text-destructive' : datos.sla.estado === 'atencion' ? 'text-warning' : 'text-success'} aria-hidden />}
            acento={datos.sla.estado === 'vencido' || datos.sla.estado === 'critico' ? 'bg-destructive' : datos.sla.estado === 'atencion' ? 'bg-warning' : 'bg-success'}
          >
            <SlaBadge
              estado={datos.sla.estado}
              minutos={datos.sla.minutos_restantes}
              minutosTranscurridos={datos.sla.minutos_transcurridos}
              activo={datos.sla.activo}
              modo={datos.sla.modo}
            />
          </DatoCabecera>
        ) : null}

        <DatoCabecera
          etiqueta="Origen"
          icono={<Send size={13} className="text-ai" aria-hidden />}
          acento="bg-ai"
        >
          <span className="text-sm font-semibold leading-snug text-foreground">
            {datos.reporte_para === 'oficina' ? 'Reportado para la oficina' : origenDe(datos.origen).texto}
          </span>
        </DatoCabecera>
      </div>

      <div className="grid grid-cols-1 items-start gap-5 xl:grid-cols-[minmax(0,1.8fr)_minmax(320px,1fr)]">
        <div className="flex min-w-0 flex-col gap-5">
          <Panel
            aria-label="Incidencia reportada"
            className={cn(
              'overflow-hidden border-t-[3px] shadow-sm',
              datos.estado === 'cerrado' || datos.estado === 'resuelto'
                ? 'border-t-slate-500'
                : datos.prioridad === 'critica'
                  ? 'border-t-destructive'
                  : datos.prioridad === 'alta'
                    ? 'border-t-warning'
                    : 'border-t-primary',
            )}
            titulo={
              <div className="flex items-center gap-3">
                <span
                  className={cn(
                    'flex size-10 shrink-0 items-center justify-center rounded-[var(--radius-control)] border',
                    datos.estado === 'cerrado' || datos.estado === 'resuelto'
                      ? 'border-border bg-muted text-muted-foreground'
                      : datos.prioridad === 'critica'
                        ? 'border-destructive-borde bg-destructive-soft text-destructive-strong'
                        : datos.prioridad === 'alta'
                          ? 'border-warning-borde bg-warning-soft text-warning-strong'
                          : 'border-primary-borde bg-primary-soft text-primary-strong',
                  )}
                >
                  <CircleAlert size={20} aria-hidden="true" />
                </span>
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-[11px] font-bold uppercase tracking-wider opacity-75">Incidencia reportada</span>
                    {!editando ? (
                      datos.reporte_para === 'oficina' ? (
                        <span className="inline-flex items-center gap-1 rounded-full border border-warning-borde bg-warning-soft px-2 py-0.5 text-[11px] font-semibold text-warning-strong">
                          <Building2 size={11} className="shrink-0" aria-hidden="true" />
                          Reporte de oficina
                        </span>
                      ) : datos.reporte_para === 'companero' || (datos.reportante_id && datos.afectado_id && datos.reportante_id !== datos.afectado_id) ? (
                        <span className="inline-flex items-center gap-1 rounded-full border border-primary-borde bg-primary-soft px-2 py-0.5 text-[11px] font-semibold text-primary-strong">
                          <Users size={11} className="shrink-0" aria-hidden="true" />
                          Reporte para un compañero
                        </span>
                      ) : datos.reporte_para === 'propio' ? (
                        <span className="inline-flex items-center gap-1 rounded-full border border-success-borde bg-success-soft px-2 py-0.5 text-[11px] font-semibold text-success-strong">
                          <UserCheck size={11} className="shrink-0" aria-hidden="true" />
                          Reporte personal
                        </span>
                      ) : null
                    ) : null}
                  </div>
                  <span className="mt-0.5 block break-words text-lg font-extrabold leading-snug" title={datos.asunto}>
                    {datos.asunto}
                  </span>
                </div>
              </div>
            }
            acciones={
              !editando && datos.puede_editar !== false ? (
                <Button
                  tamano="sm"
                  variante="secundario"
                  disabled={cambiandoEstado || asignando}
                  icono={<Pencil size={14} />}
                  onClick={() => {
                    setErrorEdicion('')
                    setEditando(true)
                  }}
                >
                  Editar
                </Button>
              ) : undefined
            }
          >
            <div>
            {editando ? (
              <EditorTicketSheet
                ticket={datos}
                categorias={ajustes.data?.categorias ?? []}
                puedeCambiarDestino={Boolean(
                  sesion.usuario?.rol === 'administrador' ||
                  sesion.usuario?.id === datos.tecnico_id ||
                  (!datos.tecnico_id && sesion.puede('tickets.asignar_si_mismo')),
                )}
                guardando={guardandoFicha}
                error={errorEdicion}
                alCerrar={() => setEditando(false)}
                alGuardar={guardarFicha}
              />
            ) : null}
            <section aria-label="Descripción del problema" className="min-w-0 rounded-[var(--radius-control)] border border-border/70 bg-surface-2/50 p-4">
              <h3 className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-muted-foreground">
                <MessageSquare size={13} className="text-primary" aria-hidden="true" />
                <span>Descripción del problema</span>
              </h3>
              <div className="mt-2">
                {datos.descripcion ? (
                  <p className="max-w-[72ch] whitespace-pre-wrap text-sm leading-relaxed text-foreground [overflow-wrap:anywhere] sm:text-[15px]">
                    {datos.descripcion}
                  </p>
                ) : (
                  <p className="text-sm italic text-muted-foreground">No se añadió una descripción.</p>
                )}
              </div>
            </section>

            {datos.reporte_original ? (
              <details className="group mt-3 text-xs">
                <summary className="inline-flex cursor-pointer list-none items-center gap-1 font-medium text-muted-foreground transition-colors hover:text-foreground [&::-webkit-details-marker]:hidden">
                  <ChevronRight size={13} className="shrink-0 transition-transform group-open:rotate-90" aria-hidden />
                  <span>Ver reporte original antes de editar</span>
                </summary>
                <div className="mt-1.5 ml-1.5 space-y-0.5 border-l-2 border-border/70 pl-3 text-xs text-muted-foreground">
                  <p className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                    <span className="break-words font-semibold text-foreground/85">{datos.reporte_original.asunto}</span>
                    {datos.reporte_original.categoria ? (
                      <span className="text-[11px] text-muted-foreground">· {datos.reporte_original.categoria}</span>
                    ) : null}
                  </p>
                  {datos.reporte_original.descripcion ? (
                    <p className="whitespace-pre-wrap break-words leading-relaxed">{datos.reporte_original.descripcion}</p>
                  ) : null}
                </div>
              </details>
            ) : null}

            {datos.adjuntos?.filter(adjunto => !adjunto.nota_id && !adjunto.mensaje_id).length ? (
              <div className="mt-4">
                <p className="mb-2 flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-muted-foreground">
                  <Paperclip size={12} className="text-primary" aria-hidden />
                  <span>Evidencias adjuntas</span>
                  <span className="cifra rounded-full bg-muted px-1.5 py-0.2 text-[10px] font-bold text-muted-foreground">
                    {datos.adjuntos.filter(adjunto => !adjunto.nota_id && !adjunto.mensaje_id).length}
                  </span>
                </p>
                <ul aria-label="Evidencias" className="grid gap-2 sm:grid-cols-2">
                  {datos.adjuntos.filter(adjunto => !adjunto.nota_id && !adjunto.mensaje_id).map(adjunto => {
                    const esImagen = /\.(png|jpe?g|webp|gif|bmp|heic)$/i.test(adjunto.nombre_original)
                    return (
                      <li key={adjunto.id}>
                        <button
                          type="button"
                          onClick={() => void descargarDeLaApi('/adjuntos/' + adjunto.id, nombreDeArchivo(adjunto.nombre_original, 'evidencia')).catch(fallo => avisos.desdeError(fallo))}
                          className="group flex w-full items-center gap-2.5 rounded-[var(--radius-control)] border border-border bg-surface-2/70 px-3 py-2 text-left transition-colors hover:border-primary-borde hover:bg-primary-soft/60"
                        >
                          <span className={cn(
                            'grid size-8 shrink-0 place-items-center rounded-[var(--radius-badge)]',
                            esImagen ? 'bg-ai-soft text-ai-strong' : 'bg-primary-soft text-primary-strong',
                          )}>
                            {esImagen ? <ImageIcon size={15} aria-hidden /> : <FileText size={15} aria-hidden />}
                          </span>
                          <span className="min-w-0 flex-1">
                            <span className="block truncate text-xs font-semibold text-foreground group-hover:text-primary-strong" title={adjunto.nombre_original}>
                              {adjunto.nombre_original}
                            </span>
                            <span className="block text-[11px] text-muted-foreground">
                              {esImagen ? 'Imagen adjunta · Clic para descargar' : 'Archivo adjunto · Clic para descargar'}
                            </span>
                          </span>
                          <Download size={14} className="shrink-0 text-muted-foreground transition-colors group-hover:text-primary-strong" aria-hidden />
                        </button>
                      </li>
                    )
                  })}
                </ul>
              </div>
            ) : null}
            {datos.diagnostico_causa ? (
              <section className="mt-4 rounded-[var(--radius-control)] border border-primary-borde/60 bg-primary-soft/35 p-3.5" aria-label="Diagnóstico de TI">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h3 className="text-xs font-bold uppercase tracking-wider text-primary-strong">Causa identificada por TI</h3>
                  {datos.falla_fisica_confirmada ? (
                    <span className="inline-flex items-center gap-1 rounded-[var(--radius-badge)] border border-destructive-borde bg-destructive-soft px-2 py-0.5 text-[11px] font-bold text-destructive-strong">
                      <ShieldAlert size={12} aria-hidden /> Falla física confirmada
                    </span>
                  ) : null}
                </div>
                <p className="mt-1.5 break-words text-sm text-foreground">{datos.diagnostico_causa}</p>
              </section>
            ) : null}
            </div>
          </Panel>

          {tieneChat ? (
            <ChatThread
              ticketId={id as string}
              valor={mensaje}
              alCambiar={setMensaje}
              cargando={enviandoMensaje}
              onEnviar={enviarMensaje}
              codigoTicket={datos.codigo}
              usuarioNombre={datos.afectado_nombre || datos.reportante_nombre}
            />
          ) : (
            /*
              Esto no es un aviso: es una comprobación. Salía como un bloque ancho
              con el color del tema, y en la mitad de la columna era lo más
              llamativo de la página cuando es lo menos importante. Va como una
              línea discreta, con el icono al lado y sin ocupar media pantalla.
            */
            <p className="flex items-center gap-2 rounded-[var(--radius-panel)] border border-border/70 bg-surface-2/50 px-3 py-2 text-sm text-muted-foreground">
              <MessageSquare size={15} className="shrink-0" aria-hidden="true" />
              <span>
                Sin conversación:{' '}
                {datos.afectado_id
                  ? 'la cuenta de la persona afectada no está activa o no tiene acceso al portal.'
                  : 'incidencia registrada sin una cuenta de usuario vinculada.'}{' '}
                El seguimiento queda en el estado y en las notas internas.
              </span>
            </p>
          )}

          {/*
            Cuándo se cogió el caso. Es el dato que responde a «¿cuánto
            tardarón en aceptarlo?» y no estaba en ninguna parte: el plazo de
            responder se calculaba y se guardaba, pero la fecha en que alguien se
            hizo cargo no se guardaba al asignar, solo cuando alguien movía el
            estado a mano. Ahora se guarda al aceptar, y para los casos anteriores
            se reconstruye del historial —por eso el aviso de «según el
            historial», que no es un adorno: avisa de que la cifra sale del
            registro y no de un campo nativo.
          */}
          {aceptacion?.consta ? (
            <Panel
              titulo={
                <span className="flex flex-wrap items-center gap-2">
                  <span>Tiempo de primera atención</span>
                  <span
                    className={cn(
                      'inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[11px] font-bold',
                      aceptacion.cumplio === false
                        ? 'border-warning-borde bg-warning-soft text-warning-strong'
                        : 'border-success-borde bg-success-soft text-success-strong',
                    )}
                  >
                    {aceptacion.cumplio === false ? <CircleAlert size={11} aria-hidden /> : <CheckCircle2 size={11} aria-hidden />}
                    <span>{aceptacionPlazoTexto(aceptacion)}</span>
                  </span>
                </span>
              }
              descripcion="Tiempo que tardó el equipo TI en hacerse cargo de la incidencia."
            >
              <dl className="grid gap-2.5 sm:grid-cols-3">
                <Dato
                  etiqueta="Se aceptó"
                  valor={aceptacionTexto(aceptacion)}
                  icono={<Timer size={15} className="text-primary" aria-hidden />}
                  fondoIcono="bg-primary-soft"
                />
                <Dato
                  etiqueta={`Plazo: ${aceptacion.plazo_minutos ? Math.round(aceptacion.plazo_minutos / 60) : '—'} h`}
                  valor={aceptacionPlazoTexto(aceptacion)}
                  tono={aceptacion.cumplio === false ? 'aviso' : 'exito'}
                  icono={
                    aceptacion.cumplio === false
                      ? <CircleAlert size={15} className="text-warning-strong" aria-hidden />
                      : <CheckCircle2 size={15} className="text-success-strong" aria-hidden />
                  }
                  fondoIcono={aceptacion.cumplio === false ? 'bg-warning-soft' : 'bg-success-soft'}
                />
                <Dato
                  etiqueta="Fecha y hora"
                  valor={fechaHora(aceptacion.en)}
                  icono={<CalendarClock size={15} className="text-muted-foreground" aria-hidden />}
                  fondoIcono="bg-muted"
                />
              </dl>
              {aceptacion.reconstruido ? (
                <p className="mt-3 text-xs text-muted-foreground">
                  Obtenido del historial del caso (primer movimiento de atención).
                </p>
              ) : null}
            </Panel>
          ) : null}

          {sesion.puede('tickets.notas_internas') ? (
            <Panel
              titulo={
                <span className="flex flex-wrap items-center gap-2">
                  <span>Notas internas</span>
                  <span className="inline-flex items-center gap-1 rounded-full border border-border bg-surface px-2 py-0.5 text-[11px] font-semibold text-muted-foreground">
                    <Lock size={10} aria-hidden />
                    <span>Solo TI</span>
                  </span>
                  {(notas.data?.items.length ?? 0) > 0 ? (
                    <span className="cifra rounded-full bg-primary-soft px-2 py-0.5 text-[11px] font-bold text-primary-strong">
                      {notas.data?.items.length}
                    </span>
                  ) : null}
                </span>
              }
              descripcion="Solo visibles para el equipo TI. El usuario nunca las recibe."
            >
              {(notas.data?.items.length ?? 0) > 0 ? (
                <ul className="mb-3.5 flex flex-col gap-2.5">
                  {(notas.data?.items ?? []).map((item) => (
                    <li key={item.id} className="rounded-[var(--radius-control)] border border-border border-l-[3px] border-l-slate-400 bg-surface-2/70 p-3">
                      <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                        <span className="flex items-center gap-2">
                          {item.autor_id ? <AvatarTecnico id={item.autor_id} nombre={item.autor_nombre} tieneFoto={item.autor_tiene_foto} tamano="sm" /> : null}
                          <span className="font-bold text-foreground">{item.autor_nombre}</span>
                        </span>
                        <span className="cifra text-muted-foreground">{fechaHora(item.creado_en)}</span>
                      </div>
                      <p className="mt-2 whitespace-pre-line text-sm leading-relaxed text-foreground">{item.cuerpo}</p>
                    </li>
                  ))}
                </ul>
              ) : (
                <div className="mb-3.5 flex items-center gap-3 rounded-[var(--radius-control)] border border-dashed border-border bg-surface-2/50 px-3.5 py-3">
                  <span className="grid size-8 shrink-0 place-items-center rounded-full bg-muted text-muted-foreground">
                    <Lock size={14} aria-hidden />
                  </span>
                  <div className="min-w-0">
                    <p className="text-xs font-semibold text-foreground">Sin notas internas todavía</p>
                    <p className="text-xs text-muted-foreground">Registra avances técnicos, coordinaciones o repuestos pendientes.</p>
                  </div>
                </div>
              )}

              <div className="rounded-[var(--radius-control)] border border-border bg-surface-2/60 p-3">
                <Textarea
                  etiqueta="Agregar nota interna"
                  filas={3}
                  value={nota}
                  onChange={(evento) => setNota(evento.target.value)}
                  placeholder="Ej. Llamado al proveedor, llega el repuesto el miércoles…"
                />
                <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-1.5 text-xs text-muted-foreground">
                    <Lock size={12} aria-hidden />
                    <span>Privado para el equipo TI</span>
                  </span>
                  <Button
                    tamano="sm"
                    variante="primario"
                    cargando={guardandoNota}
                    disabled={!nota.trim()}
                    onClick={() => void enviarNota()}
                    icono={<Save size={14} aria-hidden="true" />}
                  >
                    Guardar nota
                  </Button>
                </div>
              </div>
            </Panel>
          ) : null}

          {datos.nota_resolucion ? (
            <section
              aria-label={datos.resultado_cierre === 'sin_solucion' ? 'Último cierre sin solución' : 'Resultado de la atención'}
              className={cn(
                'overflow-hidden rounded-2xl border bg-surface shadow-sm',
                datos.resultado_cierre === 'sin_solucion'
                  ? 'border-amber-300/80 dark:border-amber-800/70'
                  : 'border-emerald-300/80 dark:border-emerald-800/70',
              )}
            >
              <header
                className={cn(
                  'flex flex-wrap items-center justify-between gap-2.5 border-b px-4 py-3',
                  datos.resultado_cierre === 'sin_solucion'
                    ? 'border-amber-200/80 bg-gradient-to-r from-amber-50 via-amber-50/60 to-transparent dark:border-amber-800/60 dark:from-amber-950/50 dark:via-amber-950/25'
                    : 'border-emerald-200/80 bg-gradient-to-r from-emerald-50 via-emerald-50/60 to-transparent dark:border-emerald-800/60 dark:from-emerald-950/50 dark:via-emerald-950/25',
                )}
              >
                <div className="flex min-w-0 items-center gap-2.5">
                  <span
                    className={cn(
                      'grid size-9 shrink-0 place-items-center rounded-xl',
                      datos.resultado_cierre === 'sin_solucion'
                        ? 'bg-amber-100 text-amber-700 dark:bg-amber-900/60 dark:text-amber-300'
                        : 'bg-emerald-100 text-emerald-700 dark:bg-emerald-900/60 dark:text-emerald-300',
                    )}
                    aria-hidden="true"
                  >
                    {datos.resultado_cierre === 'sin_solucion' ? <CircleAlert size={18} /> : <CheckCircle2 size={18} />}
                  </span>
                  <div className="min-w-0">
                    <h2 className="text-sm font-bold text-foreground">
                      {datos.resultado_cierre === 'sin_solucion' ? 'Último cierre sin solución' : 'Resultado de la atención'}
                    </h2>
                    <p className="text-xs text-muted-foreground">
                      {datos.resultado_cierre === 'sin_solucion'
                        ? 'Detalle registrado al cerrar el caso sin resolución definitiva.'
                        : 'Solución documentada por el equipo de soporte TI.'}
                    </p>
                  </div>
                </div>
                <span
                  className={cn(
                    'inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-[11px] font-bold',
                    datos.resultado_cierre === 'sin_solucion'
                      ? 'bg-amber-100 text-amber-800 dark:bg-amber-900/60 dark:text-amber-200'
                      : 'bg-emerald-100 text-emerald-800 dark:bg-emerald-900/60 dark:text-emerald-200',
                  )}
                >
                  {datos.resultado_cierre === 'sin_solucion' ? 'Sin solución' : 'Atención finalizada'}
                </span>
              </header>

              <div className="p-4">
                <div
                  className={cn(
                    'rounded-xl border border-border/80 border-l-4 bg-surface-2/50 p-3.5',
                    datos.resultado_cierre === 'sin_solucion' ? 'border-l-amber-500' : 'border-l-emerald-500',
                  )}
                >
                  <p className="break-words whitespace-pre-line text-sm leading-relaxed text-foreground">
                    {datos.nota_resolucion}
                  </p>
                </div>

                {(datos.tecnico_nombre || datos.resuelto_en) ? (
                  <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-1.5 text-xs text-muted-foreground">
                    {datos.tecnico_nombre ? (
                      <span className="inline-flex items-center gap-1.5">
                        <Wrench size={13} className="shrink-0 text-primary-strong" aria-hidden="true" />
                        <span>Atendido por <strong className="font-semibold text-foreground">{datos.tecnico_nombre}</strong></span>
                      </span>
                    ) : null}
                    {datos.resuelto_en ? (
                      <span className="inline-flex items-center gap-1.5">
                        <CalendarClock size={13} className="shrink-0 text-primary-strong" aria-hidden="true" />
                        <span>Cierre: <strong className="font-semibold text-foreground">{fechaHora(datos.resuelto_en)}</strong></span>
                      </span>
                    ) : null}
                  </div>
                ) : null}
              </div>
            </section>
          ) : null}

          <Timeline ticketId={id as string} />
        </div>

        {/* ══ Columna lateral: acciones e IA ══ */}
        <div className="flex min-w-0 flex-col gap-5">
          <Panel titulo="Datos del ticket" className="shadow-sm">
            <div className="space-y-3">
              {/* Clasificación y equipo en tarjetas limpias con ícono en caja */}
              <div className="grid min-w-0 gap-2.5">
                <div className="flex min-w-0 items-center gap-3 rounded-[var(--radius-control)] border border-border bg-surface-2/60 p-3">
                  <span className="grid size-9 shrink-0 place-items-center rounded-[var(--radius-control)] bg-warning-soft text-warning-strong">
                    <Tag size={17} aria-hidden="true" />
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground">Categoría</p>
                    <p className="mt-0.5 truncate text-sm font-semibold text-foreground" title={datos.categoria ?? undefined}>
                      {datos.categoria || 'Sin clasificar'}
                    </p>
                  </div>
                </div>

                <div className="flex min-w-0 items-center gap-3 rounded-[var(--radius-control)] border border-border bg-surface-2/60 p-3">
                  <span className="grid size-9 shrink-0 place-items-center rounded-[var(--radius-control)] bg-primary-soft text-primary-strong">
                    <IconoTipoEquipo tipo={datos.activo_tipo} tamano={19} />
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground">
                      {datos.conjunto_id && !datos.activo_id ? 'Computadora afectada' : 'Equipo afectado'}
                    </p>
                    {datos.activo_id ? (
                      <Link
                        to={`/panel/equipos/${datos.activo_id}`}
                        className="mt-0.5 inline-flex max-w-full items-center gap-1 text-sm font-semibold text-primary-strong hover:underline"
                        title={datos.activo_nombre ?? undefined}
                      >
                        <span className="truncate">{datos.activo_nombre || datos.activo_tipo || 'Ver ficha del equipo'}</span>
                        <ArrowUpRight size={14} className="shrink-0" aria-hidden />
                      </Link>
                    ) : (
                      <p className="mt-0.5 truncate text-sm font-semibold text-foreground" title={datos.conjunto_nombre ?? undefined}>
                        {datos.conjunto_id
                          ? datos.conjunto_nombre || 'Conjunto completo'
                          : datos.activo_nombre
                            ? `${datos.activo_nombre} · por identificar`
                            : ['programa', 'servicio'].includes(datos.alcance_incidencia ?? '')
                              ? 'Sin equipo: programa o servicio'
                              : 'Equipo por identificar'}
                      </p>
                    )}
                    {datos.sistema_afectado ? (
                      <p className="mt-1 inline-flex items-center gap-1 rounded-[var(--radius-badge)] bg-ai-soft px-1.5 py-0.5 text-[11px] font-semibold text-ai-strong" title={datos.sistema_afectado}>
                        <AppWindow size={11} className="shrink-0" aria-hidden />
                        <span className="truncate">{datos.sistema_afectado}</span>
                      </p>
                    ) : null}
                  </div>
                </div>
              </div>

              {datos.conjunto_id ? <HistorialConjunto id={datos.conjunto_id} /> : null}

              {/* Personas y ubicación en 4 mini-tarjetas ordenadas */}
              <dl className="grid grid-cols-1 gap-2.5 border-t border-border pt-3 sm:grid-cols-2">
                <Campo
                  etiqueta="Reportó"
                  valor={datos.reportante_nombre}
                  avatar={datos.reportante_id ? <AvatarTecnico id={datos.reportante_id} nombre={datos.reportante_nombre} tieneFoto={datos.reportante_tiene_foto} tamano="sm" /> : null}
                  enlace={sesion.puede('usuarios.ver') && datos.reportante_id ? `/panel/usuarios/${datos.reportante_id}` : undefined}
                />
                {datos.reporte_para === 'oficina' ? (
                  <Campo
                    etiqueta="Afecta a"
                    valor={datos.oficina_nombre ?? 'La oficina'}
                    avatar={<Building2 size={14} className="shrink-0 text-ai" aria-hidden />}
                  />
                ) : datos.reportante_id && datos.reportante_id === datos.afectado_id ? (
                  <Campo
                    etiqueta="Solicitud"
                    valor="Para sí mismo"
                    avatar={<UserCheck size={14} className="shrink-0 text-success" aria-hidden />}
                  />
                ) : (
                  <Campo
                    etiqueta="Afecta a"
                    valor={datos.afectado_nombre}
                    avatar={datos.afectado_id ? <AvatarTecnico id={datos.afectado_id} nombre={datos.afectado_nombre} tieneFoto={datos.afectado_tiene_foto} tamano="sm" /> : null}
                    enlace={sesion.puede('usuarios.ver') && datos.afectado_id ? `/panel/usuarios/${datos.afectado_id}` : undefined}
                  />
                )}
                <Campo
                  etiqueta="Zona"
                  avatar={!datos.zona_nombre ? <MapPin size={14} className="shrink-0 text-muted-foreground" aria-hidden /> : undefined}
                >
                  {datos.zona_nombre ? (
                    <ZonaBadge id={datos.zona_id} nombre={datos.zona_nombre} />
                  ) : (
                    <span className="text-xs font-medium italic text-muted-foreground">Sin zona</span>
                  )}
                </Campo>
                <Campo
                  etiqueta="Oficina"
                  avatar={!datos.oficina_nombre ? <Building2 size={14} className="shrink-0 text-muted-foreground" aria-hidden /> : undefined}
                >
                  {datos.oficina_nombre ? (
                    <EnlaceOficina id={datos.oficina_id} nombre={datos.oficina_nombre} zonaId={datos.zona_id} />
                  ) : (
                    <span className="text-xs font-medium italic text-muted-foreground">Sin oficina</span>
                  )}
                </Campo>
              </dl>
            </div>
          </Panel>
          <Panel titulo="Atención" className="shadow-sm">
            <div className="flex flex-col gap-3">
              {datos.tecnico_nombre ? (
                <div className="flex items-center gap-3 rounded-[var(--radius-control)] border border-border bg-surface-2/60 p-3">
                  {datos.tecnico_id ? (
                    <AvatarTecnico id={datos.tecnico_id} nombre={datos.tecnico_nombre} tieneFoto={datos.tecnico_tiene_foto} tamano="sm" />
                  ) : null}
                  <div className="min-w-0 flex-1">
                    <p className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground">Técnico asignado</p>
                    {datos.tecnico_id && sesion.puede('horarios.ver') ? (
                      <Link to={`/panel/equipo-ti/${datos.tecnico_id}`} className="mt-0.5 inline-flex max-w-full items-center gap-1.5 text-sm font-semibold text-primary-strong hover:underline">
                        <Wrench size={13} className="shrink-0" aria-hidden />
                        <span className="truncate">{datos.tecnico_nombre}</span>
                      </Link>
                    ) : (
                      <span className="mt-0.5 inline-flex max-w-full items-center gap-1.5 text-sm font-semibold text-foreground">
                        <Wrench size={13} className="shrink-0 text-primary" aria-hidden />
                        <span className="truncate">{datos.tecnico_nombre}</span>
                      </span>
                    )}
                  </div>
                </div>
              ) : (
                <div className="flex items-center justify-between gap-2 rounded-[var(--radius-control)] border border-dashed border-warning-borde bg-warning-soft/50 px-3 py-2.5">
                  <span className="inline-flex items-center gap-1.5 rounded-full border border-warning-borde bg-warning-soft px-2.5 py-0.5 text-xs font-semibold text-warning-strong">
                    <UserMinus size={12} className="shrink-0" aria-hidden />
                    <span>Sin técnico asignado</span>
                  </span>
                  <span className="text-[11px] text-warning-strong/80">En cola</span>
                </div>
              )}

              {datos.estado === 'en_espera' && datos.pausa_motivo ? (
                <div className="rounded-[var(--radius-control)] border border-warning-borde bg-warning-soft px-3 py-2.5 text-xs text-warning-strong">
                  <p className="font-bold uppercase tracking-wider">Motivo de espera</p>
                  <p className="mt-0.5 text-sm font-medium">{datos.pausa_motivo}</p>
                </div>
              ) : null}

              {datos.estado !== 'cerrado' ? (
                <button
                  type="button"
                  onClick={() => {
                    setTecnicoId(datos.tecnico_id ?? '')
                    setMostrarAsignacion(true)
                  }}
                  className={cn(
                    'inline-flex h-10 w-full items-center justify-center gap-2 rounded-[var(--radius-control)] border px-3.5 text-sm font-semibold transition-colors',
                    datos.tecnico_id
                      ? 'border-border bg-surface-2 text-foreground hover:border-primary-borde hover:bg-primary-soft hover:text-primary-strong'
                      : 'border-primary-borde bg-primary-soft text-primary-strong hover:bg-primary hover:text-white',
                  )}
                >
                  <UserCheck size={15} aria-hidden />
                  <span>{datos.tecnico_id ? 'Reasignar técnico' : 'Asignar técnico'}</span>
                </button>
              ) : (
                <div className="flex items-center gap-2 rounded-[var(--radius-control)] border border-success-borde bg-success-soft px-3 py-2 text-xs font-semibold text-success-strong">
                  <CheckCircle2 size={14} className="shrink-0" aria-hidden />
                  <span>Ticket finalizado</span>
                </div>
              )}
            </div>
          </Panel>

          {(permiteIA || (datos.estado !== 'cerrado' && datos.activo_id && sesion.puede('equipos.editar') && (sesion.usuario?.rol === 'administrador' || sesion.usuario?.id === datos.tecnico_id || (!datos.tecnico_id && sesion.puede('tickets.asignar_si_mismo'))))) ? (
            <Panel titulo="Herramientas y asistencia" className="shadow-sm">
              <div className="flex flex-col gap-2">
                {permiteIA ? (
                  <>
                    <button
                      type="button"
                      onClick={() => setPanelIA('similares')}
                      className="group flex w-full items-center gap-3 rounded-[var(--radius-control)] border border-border bg-surface-2/60 p-2.5 text-left transition-colors hover:border-ai-borde hover:bg-ai-soft/50"
                    >
                      <span className="grid size-8 shrink-0 place-items-center rounded-[var(--radius-badge)] bg-ai-soft text-ai-strong">
                        <Sparkles size={15} aria-hidden />
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-xs font-bold text-foreground group-hover:text-ai-strong">
                          Soluciones similares (IA)
                        </span>
                        <span className="block truncate text-[11px] text-muted-foreground">
                          Casos cerrados con problemas parecidos
                        </span>
                      </span>
                      <ChevronRight size={14} className="shrink-0 text-muted-foreground transition-transform group-hover:translate-x-0.5 group-hover:text-ai-strong" aria-hidden />
                    </button>

                    <button
                      type="button"
                      onClick={() => setPanelIA('otras')}
                      className="group flex w-full items-center gap-3 rounded-[var(--radius-control)] border border-border bg-surface-2/60 p-2.5 text-left transition-colors hover:border-primary-borde hover:bg-primary-soft/50"
                    >
                      <span className="grid size-8 shrink-0 place-items-center rounded-[var(--radius-badge)] bg-primary-soft text-primary-strong">
                        <Sparkles size={15} aria-hidden />
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-xs font-bold text-foreground group-hover:text-primary-strong">
                          Otras ayudas de IA
                        </span>
                        <span className="block truncate text-[11px] text-muted-foreground">
                          Sugerencias y diagnósticos asistidos
                        </span>
                      </span>
                      <ChevronRight size={14} className="shrink-0 text-muted-foreground transition-transform group-hover:translate-x-0.5 group-hover:text-primary-strong" aria-hidden />
                    </button>
                  </>
                ) : null}
                {datos.estado !== 'cerrado' && datos.activo_id && sesion.puede('equipos.editar') && (sesion.usuario?.rol === 'administrador' || sesion.usuario?.id === datos.tecnico_id || (!datos.tecnico_id && sesion.puede('tickets.asignar_si_mismo'))) ? (
                  <>
                    <button
                      type="button"
                      onClick={() => setIntervencion('equipo')}
                      className="group flex w-full items-center gap-3 rounded-[var(--radius-control)] border border-border bg-surface-2/60 p-2.5 text-left transition-colors hover:border-primary-borde hover:bg-primary-soft/50"
                    >
                      <span className="grid size-8 shrink-0 place-items-center rounded-[var(--radius-badge)] bg-muted text-foreground">
                        <Wrench size={15} aria-hidden />
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-xs font-bold text-foreground group-hover:text-primary-strong">
                          Actualizar estado del equipo
                        </span>
                        <span className="block truncate text-[11px] text-muted-foreground">
                          Cambiar disponibilidad o datos técnicos
                        </span>
                      </span>
                      <ChevronRight size={14} className="shrink-0 text-muted-foreground transition-transform group-hover:translate-x-0.5 group-hover:text-primary-strong" aria-hidden />
                    </button>

                    <button
                      type="button"
                      onClick={() => setIntervencion('obsolescencia')}
                      className="group flex w-full items-center gap-3 rounded-[var(--radius-control)] border border-border bg-surface-2/60 p-2.5 text-left transition-colors hover:border-warning-borde hover:bg-warning-soft/50"
                    >
                      <span className="grid size-8 shrink-0 place-items-center rounded-[var(--radius-badge)] bg-warning-soft text-warning-strong">
                        <ShieldAlert size={15} aria-hidden />
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-xs font-bold text-foreground group-hover:text-warning-strong">
                          Recomendar dar de baja
                        </span>
                        <span className="block truncate text-[11px] text-muted-foreground">
                          Registrar sustento técnico para baja del equipo
                        </span>
                      </span>
                      <ChevronRight size={14} className="shrink-0 text-muted-foreground transition-transform group-hover:translate-x-0.5 group-hover:text-warning-strong" aria-hidden />
                    </button>
                  </>
                ) : null}
              </div>
            </Panel>
          ) : null}

          {/* Cajón amplio para asignar/reasignar técnico sin apretar las tarjetas */}
          <Sheet
            abierto={mostrarAsignacion}
            alCerrar={() => { if (!asignando) setMostrarAsignacion(false) }}
            titulo={datos.tecnico_id ? 'Reasignar técnico' : 'Asignar técnico'}
            descripcion={`${datos.codigo} · ${datos.asunto}`}
            ancho="lg"
            className="right-0"
            pie={
              <div className="flex flex-wrap items-center justify-end gap-2">
                <Button variante="secundario" onClick={() => setMostrarAsignacion(false)} disabled={asignando}>
                  Cancelar
                </Button>
                <Button
                  variante="primario"
                  cargando={asignando}
                  disabled={!tecnicoId || tecnicoId === datos.tecnico_id}
                  icono={<UserCheck size={15} aria-hidden />}
                  onClick={() => void asignar()}
                >
                  Confirmar asignación
                </Button>
              </div>
            }
          >
            <SelectorTecnicoTicket
              tecnicos={(tecnicos.data?.items ?? []).filter(tecnico => sesion.puede('tickets.reasignar') || tecnico.id === sesion.usuario?.id)}
              valor={tecnicoId}
              alCambiar={setTecnicoId}
            />
          </Sheet>
        </div>
      </div>
      <Sheet abierto={permiteIA && panelIA !== null} alCerrar={() => setPanelIA(null)}
        titulo={panelIA === 'similares' ? 'Soluciones similares (IA)' : 'Asistente inteligente de TI'}
        descripcion={panelIA === 'similares' ? 'Historial de resoluciones detectadas por similitud' : 'Recomendaciones y análisis contextual en tiempo real'}
        ancho="lg" className="right-0">
        {panelIA === 'similares' ? (
          similares.isFetching ? (
            <SkeletonPanel filas={3} />
          ) : similares.data?.items.length ? (
            <div className="space-y-4">
              {/* Banner futurista IA */}
              <div className="relative overflow-hidden rounded-[var(--radius-panel)] border border-cyan-400/30 bg-gradient-to-br from-[#0B1530] via-[#13224A] to-[#1C194D] p-4 text-white shadow-sm">
                <div className="pointer-events-none absolute -top-10 -right-10 size-36 rounded-full bg-cyan-400/20 blur-2xl" aria-hidden />
                <div className="pointer-events-none absolute -bottom-10 left-8 size-32 rounded-full bg-violet-500/20 blur-2xl" aria-hidden />
                <div className="relative flex flex-wrap items-center justify-between gap-3">
                  <div className="flex items-center gap-3">
                    <span className="grid size-10 shrink-0 place-items-center rounded-xl border border-cyan-400/35 bg-cyan-400/15 text-cyan-300 shadow-[0_0_18px_rgba(34,211,238,0.22)]">
                      <Sparkles size={19} aria-hidden />
                    </span>
                    <div>
                      <div className="flex items-center gap-2">
                        <span className="inline-flex items-center gap-1.5 rounded-full border border-cyan-400/35 bg-cyan-400/15 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider text-cyan-200">
                          <span className="size-1.5 animate-pulse rounded-full bg-cyan-300" aria-hidden />
                          Motor de similitud IA
                        </span>
                        <span className="cifra rounded-full bg-white/10 px-2 py-0.5 text-[11px] font-bold text-white/90">
                          {similares.data.items.length} {similares.data.items.length === 1 ? 'coincidencia' : 'coincidencias'}
                        </span>
                      </div>
                      <p className="mt-1 text-xs text-slate-300">
                        Casos resueltos con síntomas parecidos. Verifica el contexto antes de aplicar una solución.
                      </p>
                    </div>
                  </div>
                  <div className="flex flex-wrap items-center gap-1.5">
                    <button
                      type="button"
                      disabled={calificandoSimilares}
                      onClick={() => void calificarSimilares(similares.data.items.map(s => s.id), true)}
                      className="inline-flex items-center gap-1.5 rounded-full border border-emerald-400/40 bg-emerald-400/15 px-3 py-1 text-[11px] font-semibold text-emerald-200 transition-colors hover:bg-emerald-400/25 disabled:opacity-50"
                    >
                      <ThumbsUp size={12} aria-hidden />
                      <span>Todas útiles</span>
                    </button>
                    <button
                      type="button"
                      disabled={calificandoSimilares}
                      onClick={() => void calificarSimilares(similares.data.items.map(s => s.id), false)}
                      className="inline-flex items-center gap-1.5 rounded-full border border-white/20 bg-white/10 px-3 py-1 text-[11px] font-semibold text-slate-200 transition-colors hover:border-rose-400/40 hover:bg-rose-500/20 hover:text-rose-200 disabled:opacity-50"
                    >
                      <ThumbsDown size={12} aria-hidden />
                      <span>Ninguna sirve</span>
                    </button>
                  </div>
                </div>
              </div>

              <ul className="space-y-3">
                {similares.data.items.map((solucion, idx) => {
                  const miRevision = revisionPorSimilar.get(solucion.id)
                  return (
                  <li
                    key={solucion.id}
                    className="group relative overflow-hidden rounded-[var(--radius-panel)] border border-border bg-surface p-4 shadow-xs transition-all hover:border-cyan-500/50 hover:shadow-md dark:border-cyan-400/25 dark:bg-[#111D35] dark:shadow-[0_4px_20px_rgba(0,0,0,0.35)] dark:hover:border-cyan-400/55"
                  >
                    <span
                      className="absolute inset-y-0 left-0 w-1 bg-gradient-to-b from-cyan-400 via-blue-500 to-violet-500"
                      aria-hidden
                    />
                    <div className="flex flex-wrap items-center justify-between gap-2 pl-2">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="cifra inline-flex items-center rounded-full border border-cyan-500/30 bg-cyan-500/10 px-2 py-0.5 text-[11px] font-bold text-cyan-700 dark:border-cyan-400/35 dark:bg-cyan-400/15 dark:text-cyan-200">
                          #{idx + 1}
                        </span>
                        <Link
                          to={'/panel/tickets/' + solucion.id}
                          onClick={() => setPanelIA(null)}
                          className="cifra inline-flex items-center gap-1 rounded-[var(--radius-badge)] bg-primary-soft px-2 py-0.5 text-xs font-bold text-primary-strong transition-colors hover:bg-primary hover:text-white dark:bg-blue-500/20 dark:text-blue-200 dark:hover:bg-blue-500 dark:hover:text-white"
                        >
                          <span>{solucion.codigo}</span>
                          <ArrowUpRight size={13} aria-hidden />
                        </Link>
                        {solucion.categoria ? (
                          <span className="inline-flex items-center gap-1 rounded-full border border-border bg-surface-2 px-2.5 py-0.5 text-[11px] font-medium text-muted-foreground dark:border-slate-600/60 dark:bg-[#172542] dark:text-slate-300">
                            <Tag size={11} aria-hidden />
                            {solucion.categoria}
                          </span>
                        ) : null}
                      </div>

                      <div className="flex shrink-0 items-center gap-1.5">
                        <button
                          type="button"
                          aria-pressed={miRevision === true}
                          disabled={calificandoSimilares}
                          onClick={() => void calificarSimilares([solucion.id], true)}
                          className={cn(
                            'inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-[11px] font-semibold transition-colors disabled:opacity-50',
                            miRevision === true
                              ? 'border-emerald-500/50 bg-emerald-500/15 text-emerald-700 dark:border-emerald-400/55 dark:bg-emerald-400/20 dark:text-emerald-200'
                              : 'border-border bg-surface-2 text-muted-foreground hover:border-emerald-500/40 hover:text-emerald-700 dark:border-slate-600/60 dark:bg-[#172542] dark:text-slate-300 dark:hover:border-emerald-400/50 dark:hover:text-emerald-200',
                          )}
                        >
                          <ThumbsUp size={11} aria-hidden />
                          <span>Útil</span>
                        </button>
                        <button
                          type="button"
                          aria-pressed={miRevision === false}
                          disabled={calificandoSimilares}
                          onClick={() => void calificarSimilares([solucion.id], false)}
                          className={cn(
                            'inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-[11px] font-semibold transition-colors disabled:opacity-50',
                            miRevision === false
                              ? 'border-destructive-borde bg-destructive-soft text-destructive-strong dark:border-rose-400/55 dark:bg-rose-500/20 dark:text-rose-200'
                              : 'border-border bg-surface-2 text-muted-foreground hover:border-destructive-borde hover:text-destructive-strong dark:border-slate-600/60 dark:bg-[#172542] dark:text-slate-300 dark:hover:border-rose-400/50 dark:hover:text-rose-200',
                          )}
                        >
                          <ThumbsDown size={11} aria-hidden />
                          <span>No útil</span>
                        </button>
                      </div>
                    </div>

                    <p className="mt-2 break-words pl-2 text-sm font-bold text-foreground dark:text-white">
                      {solucion.asunto}
                    </p>

                    {solucion.solucion ? (
                      <div className="mt-2.5 ml-2 rounded-[var(--radius-control)] border border-emerald-500/25 bg-emerald-500/8 px-3 py-2.5 dark:border-emerald-400/30 dark:bg-emerald-950/45">
                        <p className="mb-1 flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-emerald-700 dark:text-emerald-300">
                          <CheckCircle2 size={12} aria-hidden />
                          <span>Solución aplicada</span>
                        </p>
                        <p className="whitespace-pre-wrap break-words text-xs leading-relaxed text-foreground dark:text-slate-200">
                          {solucion.solucion}
                        </p>
                      </div>
                    ) : null}
                  </li>
                  )
                })}
              </ul>
            </div>
          ) : (
            <div className="flex flex-col items-center justify-center rounded-[var(--radius-panel)] border border-dashed border-cyan-500/30 bg-surface-2/60 px-6 py-10 text-center">
              <span className="grid size-11 place-items-center rounded-xl bg-cyan-500/12 text-cyan-600 dark:text-cyan-300">
                <Sparkles size={20} aria-hidden />
              </span>
              <p role="status" className="mt-3 text-sm font-semibold text-foreground">
                {similares.isError ? 'No pudimos consultar coincidencias.' : 'Sin coincidencias históricas suficientes'}
              </p>
              <p className="mt-1 max-w-sm text-xs text-muted-foreground">
                A medida que el equipo TI cierre más tickets con soluciones detalladas, el motor de IA detectará casos similares automáticamente.
              </p>
            </div>
          )
        ) : (
          <AIPanel ticketId={id as string} consulta={sugerencias} alAplicar={() => { void ticket.refetch(); void sugerencias.refetch() }} />
        )}
      </Sheet>

      <DialogModal
        abierto={confirmarEstado}
        alCerrar={() => { if (!cambiandoEstado) setConfirmarEstado(false) }}
        titulo="Poner ticket en espera"
        descripcion={`${datos.codigo} · ${datos.asunto}`}
        tamano="md"
        pie={
          <>
            <Button tamano="sm" variante="secundario" disabled={cambiandoEstado} onClick={() => setConfirmarEstado(false)}>
              Cancelar
            </Button>
            <Button
              tamano="sm"
              variante="primario"
              cargando={cambiandoEstado}
              disabled={!pausaMotivo.trim()}
              icono={<PauseCircle size={15} aria-hidden />}
              className="!border-warning-borde !bg-warning-strong !text-white hover:opacity-90"
              onClick={() => void cambiarEstado('en_espera')}
            >
              Poner en espera
            </Button>
          </>
        }
      >
        <div className="space-y-4">
          <div className="flex items-start gap-2.5 rounded-[var(--radius-control)] border border-warning-borde bg-warning-soft/70 px-3.5 py-2.5 text-xs text-warning-strong">
            <PauseCircle size={16} className="mt-0.5 shrink-0" aria-hidden />
            <p>
              El ticket pasará a <strong>En espera</strong> y el reloj de atención quedará pausado hasta que el equipo TI retome el trabajo.
            </p>
          </div>

          <div className="space-y-2">
            <span className="block text-[11px] font-bold uppercase tracking-wider text-muted-foreground">
              Motivos frecuentes
            </span>
            <div className="flex flex-wrap gap-1.5">
              {[
                'Esperando respuesta del usuario',
                'Esperando repuesto o componente',
                'Pendiente de autorización',
                'Esperando proveedor externo',
                'Usuario no disponible en oficina',
              ].map(preset => {
                const activo = pausaMotivo.trim() === preset
                return (
                  <button
                    key={preset}
                    type="button"
                    onClick={() => setPausaMotivo(preset)}
                    className={`rounded-full border px-3 py-1 text-xs font-medium transition-colors ${
                      activo
                        ? 'border-warning-borde bg-warning-soft font-semibold text-warning-strong'
                        : 'border-border bg-surface-2 text-foreground hover:border-warning-borde hover:bg-warning-soft/40'
                    }`}
                  >
                    {preset}
                  </button>
                )
              })}
            </div>
          </div>

          <div className="space-y-1">
            <Textarea
              etiqueta="Motivo de espera"
              requerido
              filas={3}
              maxLength={500}
              value={pausaMotivo}
              onChange={evento => setPausaMotivo(evento.target.value)}
              placeholder="Detalla qué está pendiente para continuar con la atención…"
            />
            <p className="text-right text-[11px] tabular-nums text-muted-foreground">{pausaMotivo.length}/500</p>
          </div>
        </div>
      </DialogModal>
      {intervencion ? <IntervencionTicket ticket={datos} modo={intervencion} puedeEditarEquipo={sesion.puede('equipos.editar')} puedeBaja={sesion.puede('equipos.eliminar')}
        alCerrar={() => setIntervencion(null)} alGuardar={guardarIntervencion} /> : null}
      <ConfirmDialog
        abierto={confirmarReapertura}
        alCerrar={() => setConfirmarReapertura(false)}
        alConfirmar={() => void reabrirTicket()}
        titulo="Reabrir ticket"
        mensaje={<>Vas a reabrir el ticket <strong>{datos.codigo}</strong>. Volverá a <strong>En progreso</strong>.</>}
        textoConfirmar="Reabrir ticket"
        cargando={cambiandoEstado}
      />
    </>
  )
}

/**
 * Bloque de la cabecera: la etiqueta pequeña y el valor debajo.
 *
 * Las cuatro cosas que se muestran —estado, prioridad, tiempo acordado y
 * origen— son de la misma categoría y se leen de izquierda a derecha. Con la
 * etiqueta encima, no hay que adivinar a qué corresponde cada cápsula.
 */
function DatoCabecera({
  etiqueta,
  icono,
  acento = 'bg-primary',
  children,
}: {
  etiqueta: string
  icono?: ReactNode
  acento?: string
  children: ReactNode
}) {
  return (
    <div className="relative flex min-w-0 flex-col gap-2 overflow-hidden rounded-[var(--radius-panel)] border border-border bg-surface py-3 pr-3.5 pl-4 shadow-tarjeta">
      <span className={cn('pointer-events-none absolute inset-y-0 left-0 w-1', acento)} aria-hidden="true" />
      <span className="flex items-center gap-1.5 text-[11px] font-bold tracking-wider text-muted-foreground uppercase">
        {icono}
        <span className="truncate">{etiqueta}</span>
      </span>
      <div className="flex min-w-0 flex-1 items-center">{children}</div>
    </div>
  )
}

/** Lo que la API devuelve sobre cuándo se tomó el caso. */
type SolucionSimilar = { id: string; codigo: string; asunto: string; categoria?: string; solucion?: string }

type Aceptacion = {
  consta?: boolean
  en?: string | null
  minutos?: number | null
  plazo_minutos?: number | null
  cumplio?: boolean | null
  /** `true` cuando la fecha sale del historial y no de un campo del documento. */
  reconstruido?: boolean
}

/** Un dato suelto del bloque «Cuándo se cogió», con su color si va bien o mal. */
function Dato({
  etiqueta,
  valor,
  tono,
  icono,
  fondoIcono = 'bg-muted',
}: {
  etiqueta: string
  valor: string
  tono?: 'exito' | 'aviso'
  icono?: ReactNode
  fondoIcono?: string
}) {
  return (
    <div className="flex min-w-0 items-center gap-2.5 rounded-[var(--radius-control)] border border-border/70 bg-surface-2/60 px-3 py-2.5">
      {icono ? (
        <span className={cn('grid size-8 shrink-0 place-items-center rounded-[var(--radius-control)]', fondoIcono)}>
          {icono}
        </span>
      ) : null}
      <div className="min-w-0 flex-1">
        <dt className="text-[11px] font-bold tracking-wider text-muted-foreground uppercase">{etiqueta}</dt>
        <dd
          className={cn(
            'cifra mt-0.5 truncate text-sm font-bold',
            tono === 'exito' && 'text-success-strong',
            tono === 'aviso' && 'text-warning-strong',
            !tono && 'text-foreground',
          )}
          title={valor}
        >
          {valor}
        </dd>
      </div>
    </div>
  )
}

/** «Se aceptó en 2 h 17 min», en la misma forma que el resto de tiempos del SLA. */
function aceptacionTexto(aceptacion: { minutos?: number | null }): string {
  const minutos = aceptacion.minutos ?? 0
  if (minutos < 60) return `En ${minutos} min`
  const horas = Math.floor(minutos / 60)
  const dias = Math.floor(horas / 24)
  if (dias > 0) return `En ${dias} ${dias === 1 ? 'día' : 'días'}`
  const resto = minutos % 60
  return resto ? `En ${horas} h ${resto} min` : `En ${horas} ${horas === 1 ? 'hora' : 'horas'}`
}

function aceptacionPlazoTexto(aceptacion: { minutos?: number | null; plazo_minutos?: number | null }): string {
  const plazo = aceptacion.plazo_minutos
  if (!plazo) return 'Sin plazo'
  if ((aceptacion.minutos ?? 0) <= plazo) return 'Cumplido'
  const tarde = (aceptacion.minutos ?? 0) - plazo
  const horas = Math.floor(tarde / 60)
  return horas > 0 ? `${horas} h tarde` : `${tarde} min tarde`
}

/**
 * Un dato de la ficha: la etiqueta pequeña encima y el valor debajo.
 *
 * Acepta un contenido propio además de un texto, porque no todos los valores son
 * texto: la zona es una pastilla con su color y la oficina lleva su raya. Antes
 * esos dos se montaban aparte y el resultado era una rejilla con tres rótulos en
 * mayúsculas y tres sin ellas.
 */
function Campo({
  etiqueta,
  valor,
  enlace,
  avatar,
  children,
}: {
  etiqueta: string
  valor?: string
  enlace?: string
  avatar?: ReactNode
  children?: ReactNode
}) {
  return (
    <div className="min-w-0 rounded-[var(--radius-control)] border border-border/60 bg-surface-2/40 px-3 py-2">
      <dt className="text-[11px] font-bold tracking-wider text-muted-foreground uppercase">{etiqueta}</dt>
      <dd className="mt-1.5 flex min-w-0 items-center gap-2 text-sm font-semibold text-foreground" title={valor}>
        {avatar}
        {children ?? <span className="min-w-0 truncate">
          {enlace ? (
            <Link to={enlace} className="text-primary-strong hover:underline">
              {valor}
            </Link>
          ) : (
            valor
          )}</span>}
      </dd>
    </div>
  )
}
