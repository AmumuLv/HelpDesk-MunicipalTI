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

import { ArrowLeft, Building2, CircleAlert, FolderOpen, Lock, MessageSquare, Pause, Pencil, Play, Save, Sparkles, UserCheck, Users } from 'lucide-react'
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
import { CorregirDestinoTicket, type DestinoCorregido } from '../../componentes/dominio/CorregirDestinoTicket'
import { CategoriaTicket, type DecisionCategoriaIA } from '../../componentes/dominio/CategoriaTicket'
import { IntervencionTicket, type DatosIntervencion } from '../../componentes/dominio/IntervencionTicket'
import { consultaAfectada } from '../../api/sincronizacion'
import { SelectorTecnicoTicket } from '../../componentes/dominio/SelectorTecnicoTicket'
import { AIPanel } from '../../componentes/dominio/AIPanel'
import { ChatThread } from '../../componentes/dominio/ChatThread'
import { Timeline } from '../../componentes/dominio/Timeline'
import { Button } from '../../componentes/base/Button'
import { Input, Select, Textarea } from '../../componentes/base/Campo'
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
import { EditorVinculoTicket, type VinculoTicket } from '../../componentes/dominio/VinculoTicket'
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
  const [edicion, setEdicion] = useState<({ asunto: string; descripcion: string; prioridad: string; categoria: string; version_esperada?: string; confirmar_categoria?: boolean; diagnostico_causa: string; falla_fisica_confirmada: boolean } & VinculoTicket) | null>(null)
  const [destinoCorregido, setDestinoCorregido] = useState<DestinoCorregido | null>(null)
  const [decisionIA, setDecisionIA] = useState<DecisionCategoriaIA | null>(null)
  const [guardandoFicha, setGuardandoFicha] = useState(false)
  const [errorEdicion, setErrorEdicion] = useState('')
  useEffect(() => { setEdicion(null) }, [id])
  const guardarFicha = async () => {
    if (!edicion || guardandoFicha || edicion.asunto.trim().length < 4) return
    setGuardandoFicha(true)
    setErrorEdicion('')
    try {
      const { destino, activo_id, conjunto_id, ...campos } = edicion
      const vinculo = activo_id || conjunto_id || ticket.data?.activo_id || ticket.data?.conjunto_id
        ? { activo_id: destino === 'equipo' ? activo_id || null : null, conjunto_id: destino === 'conjunto' ? conjunto_id || null : null }
        : {}
      await api.editar(`/tickets/${id}`, { ...campos, ...vinculo, ...(destinoCorregido ?? {}), ...(decisionIA ? { decision_categoria_ia: decisionIA } : {}) })
      await Promise.all([ticket.refetch(), consultas.invalidateQueries({ queryKey: ['tickets'] }), consultas.invalidateQueries({ queryKey: ['mis-tickets'] }), consultas.invalidateQueries({ queryKey: ['activos-tickets'] }), consultas.invalidateQueries({ queryKey: ['destinos-ticket'] })])
      setEdicion(null)
      avisos.exito('Incidencia actualizada')
    } catch (error) { setErrorEdicion(error instanceof Error ? error.message : 'No pudimos guardar los cambios.') }
    finally { setGuardandoFicha(false) }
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
  const [intervencion, setIntervencion] = useState<'finalizar' | 'avance' | 'equipo' | 'obsolescencia' | null>(null)
  const [confirmarReapertura, setConfirmarReapertura] = useState(false)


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

  const guardarIntervencion = async (datos: DatosIntervencion, cerrar: boolean) => {
    if (!id) return
    try {
      if (cerrar) await api.crear(`/tickets/${id}/estado`, { estado: 'cerrado', nota_resolucion: datos.trabajo, intervencion: datos })
      else await api.crear(`/tickets/${id}/intervencion`, datos)
      setIntervencion(null)
      void consultas.invalidateQueries({ predicate: query => consultaAfectada(query, new Set(['equipos', 'tickets'])) })
      await refrescarTrasCambio()
      avisos.exito(cerrar ? 'Ticket cerrado' : 'Intervención guardada')
    } catch (fallo) { avisos.desdeError(fallo) }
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
        acciones={<>
          <Button asChild variante="secundario">
            <Link to={origenExplorador?.url ?? '/panel/tickets'}
              state={origenExplorador ? { posicionTickets: origenExplorador.posicion } : undefined} className="flex items-center gap-2">
              <ArrowLeft size={16} aria-hidden="true" />
              Volver a la bandeja
            </Link>
          </Button>
          {datos.estado !== 'cerrado' ? <>
            {(TRANSICIONES_TICKET[datos.estado] ?? []).includes('en_progreso') ? <Button icono={<Play size={16} aria-hidden />} cargando={cambiandoEstado} onClick={() => void cambiarEstado('en_progreso')}>{datos.estado === 'en_espera' ? 'Reanudar' : 'Iniciar atención'}</Button> : null}
                  {(TRANSICIONES_TICKET[datos.estado] ?? []).includes('en_espera') ? <Button icono={<Pause size={16} aria-hidden />} disabled={cambiandoEstado} onClick={() => setConfirmarEstado(true)}>Poner en espera</Button> : null}
            {datos.puede_cerrar ? <Button variante="primario" disabled={cambiandoEstado || asignando} onClick={() => setIntervencion('finalizar')}>Finalizar</Button> : null}
          </> : datos.puede_reabrir !== false ? <Button onClick={() => setConfirmarReapertura(true)}>Reabrir ticket</Button> : null}
        </>}
      />

      {/*
        Las insignias de cabecera, en fila y con su etiqueta.

        Antes iban sueltas, pegadas unas a otras, cada una con su altura: dos
        cápsulas, un icono con su línea de tiempo debajo y un texto suelto al
        final. Se leía como una frase rota. Ahora cada bloque dice **qué es**
        —estado, prioridad, tiempo acordado, origen— y lleva su valor debajo,
        con separadores, para que se escanee de izquierda a derecha sin adivinar
        a qué corresponde cada trozo.
      */}
      <div className="grid grid-cols-2 gap-4 rounded-[var(--radius-panel)] border border-border bg-surface p-4 shadow-sm lg:grid-cols-5">
        <DatoCabecera etiqueta="Fechas y tiempo"><FechasTicket ticket={datos} /></DatoCabecera>
        <DatoCabecera etiqueta="Estado"><EstadoBadge estado={datos.estado} /></DatoCabecera>
        <DatoCabecera etiqueta="Prioridad"><PrioridadBadge prioridad={datos.prioridad} /></DatoCabecera>
        {datos.sla ? (
          <DatoCabecera
            etiqueta={datos.sla.modo === 'responder' ? 'Plazo de primera atención' : 'Plazo de resolución'}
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
        <DatoCabecera etiqueta="Origen">
          <span className="text-sm font-medium text-foreground">{datos.reporte_para === 'oficina' ? 'Reportado para la oficina' : origenDe(datos.origen).texto}</span>
        </DatoCabecera>
      </div>

      <div className="grid grid-cols-1 items-start gap-5 xl:grid-cols-[minmax(0,1.8fr)_minmax(300px,1fr)]">
        <div className="flex min-w-0 flex-col gap-5">
          {/*
            Este panel lleva un borde de color en el canto izquierdo para que se
            reconozca de un vistazo cuál es: es el texto del caso, lo primero que
            hay que leer al abrir un ticket, y hasta ahora era un recuadro más
            entre los de al lado.
          */}
          <Panel aria-label="Incidencia reportada" className="overflow-hidden border-t-[3px] border-t-warning shadow-sm" cuerpoClassName="p-0">
            <div className="flex items-start gap-3 border-b border-border bg-warning-soft/40 p-4 sm:p-5">
              <span className="flex size-10 shrink-0 items-center justify-center rounded-xl border border-warning/30 bg-warning-soft text-warning-strong"><CircleAlert size={22} aria-hidden="true" /></span>
              <div className="min-w-0 flex-1">
                <h2 className="text-lg font-bold">Incidencia reportada</h2>
              </div>
              {!edicion && datos.puede_editar !== false ? <Button tamano="sm" variante="fantasma" disabled={cambiandoEstado || asignando} icono={<Pencil size={15} />} onClick={() => { setErrorEdicion(''); setDestinoCorregido(null); setDecisionIA(null); setEdicion({ version_esperada: datos.actualizado_en, asunto: datos.asunto, descripcion: datos.descripcion ?? '', prioridad: datos.prioridad, categoria: datos.categoria ?? '', alcance_incidencia: datos.alcance_incidencia ?? (datos.activo_id ? 'equipo' : datos.conjunto_id ? 'conjunto' : 'pendiente'), sistema_afectado: datos.sistema_afectado ?? '', diagnostico_causa: datos.diagnostico_causa ?? '', falla_fisica_confirmada: datos.falla_fisica_confirmada ?? false, activo_id: datos.activo_id ?? '', conjunto_id: datos.conjunto_id ?? '', destino: datos.activo_id ? 'equipo' : datos.conjunto_id ? 'conjunto' : 'ninguna' }) }}>Editar</Button> : null}
            </div>
            <div className="p-4 sm:p-5">
            {edicion ? <Sheet abierto alCerrar={() => { if (!guardandoFicha) setEdicion(null) }} titulo="Editar ticket" ancho="lg" className="right-0" cerrarFuera={false}><div className="flex flex-col gap-4">
              <Input etiqueta="Título de la incidencia" value={edicion.asunto} minLength={4} maxLength={200} onChange={evento => { setDecisionIA(null); setEdicion({ ...edicion, asunto: evento.target.value }) }} />
              <Textarea etiqueta="Descripción" maxLength={4000} filas={4} value={edicion.descripcion} onChange={evento => { setDecisionIA(null); setEdicion({ ...edicion, descripcion: evento.target.value }) }} />
              <CategoriaTicket categorias={ajustes.data?.categorias ?? []} valor={edicion.categoria}
                asunto={edicion.asunto} descripcion={edicion.descripcion} edicion activo={edicion.asunto.trim() !== datos.asunto.trim() || edicion.descripcion.trim() !== (datos.descripcion ?? '').trim()}
                alEvaluar={setDecisionIA} alCambiar={categoria => setEdicion({ ...edicion, categoria, confirmar_categoria: false })} />
              <Select etiqueta="Prioridad" value={edicion.prioridad} opciones={[{ valor: 'baja', etiqueta: 'Baja' }, { valor: 'media', etiqueta: 'Media' }, { valor: 'alta', etiqueta: 'Alta' }, { valor: 'critica', etiqueta: 'Crítica' }]}
                onChange={evento => setEdicion({ ...edicion, prioridad: evento.target.value })} />
              {edicion.categoria ? <label className="flex items-center gap-2 text-sm">
                <input type="checkbox" checked={edicion.confirmar_categoria ?? false}
                  onChange={evento => setEdicion({ ...edicion, confirmar_categoria: evento.target.checked })} />
                Confirmar esta categoría para el aprendizaje local
              </label> : null}
              {sesion.usuario?.rol === 'administrador' || sesion.usuario?.id === datos.tecnico_id || !datos.tecnico_id && sesion.puede('tickets.asignar_si_mismo') ? <CorregirDestinoTicket alCambiar={destino => {
                setDestinoCorregido(destino)
                setEdicion(anterior => anterior ? { ...anterior, activo_id: destino ? '' : datos.activo_id ?? '', conjunto_id: destino ? '' : datos.conjunto_id ?? '',
                  destino: destino ? 'ninguna' : datos.activo_id ? 'equipo' : datos.conjunto_id ? 'conjunto' : 'ninguna', falla_fisica_confirmada: destino ? false : Boolean(datos.falla_fisica_confirmada) } : anterior)
              }} /> : null}
              {!destinoCorregido || destinoCorregido.afectado_id || destinoCorregido.oficina_id ? <EditorVinculoTicket categoria={edicion.categoria} ticket={destinoCorregido ? { ...datos, activo_id: '', conjunto_id: '', reporte_para: destinoCorregido.oficina_id ? 'oficina' : 'propio' } : datos}
                ruta={destinoCorregido?.oficina_id ? `/oficinas/${destinoCorregido.oficina_id}/destinos-ticket` : destinoCorregido?.afectado_id ? `/usuarios/${destinoCorregido.afectado_id}/destinos-ticket` : undefined}
                valor={edicion} alCambiar={valor => setEdicion({
                ...edicion, ...valor, falla_fisica_confirmada: edicion.falla_fisica_confirmada && valor.activo_id === edicion.activo_id,
              })} /> : null}
              <Textarea etiqueta="Causa identificada por TI" filas={3} maxLength={2000} value={edicion.diagnostico_causa}
                onChange={evento => setEdicion({ ...edicion, diagnostico_causa: evento.target.value })} />
              {edicion.activo_id ? <label className="flex items-center gap-2 text-sm">
                <input type="checkbox" checked={edicion.falla_fisica_confirmada} onChange={evento => setEdicion({ ...edicion, falla_fisica_confirmada: evento.target.checked })} />
                Falla física confirmada en este equipo
              </label> : null}
              {errorEdicion ? <p role="alert" className="rounded-lg bg-destructive-soft px-3 py-2 text-sm text-destructive-strong">{errorEdicion}</p> : null}
              <div className="flex justify-end gap-2"><Button tamano="sm" disabled={guardandoFicha} onClick={() => setEdicion(null)}>Cancelar</Button><Button tamano="sm" variante="primario" cargando={guardandoFicha}
                disabled={edicion.asunto.trim().length < 4 || (!destinoCorregido && Boolean(datos.activo_id || datos.conjunto_id) && !edicion.activo_id && !edicion.conjunto_id) || Boolean(destinoCorregido && !destinoCorregido.afectado_id && !destinoCorregido.oficina_id) || (edicion.falla_fisica_confirmada && !edicion.diagnostico_causa.trim())}
                onClick={() => void guardarFicha()}>Guardar cambios</Button></div>
            </div></Sheet> : null}
            <section aria-label="Descripción del problema" className="min-w-0 rounded-xl bg-surface-2/50 p-4 sm:p-5">
              <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
                <h3 className="flex items-center gap-2.5 text-sm font-semibold"><span className="rounded-lg bg-primary-soft p-2 text-info-strong"><MessageSquare size={17} aria-hidden="true" /></span>Descripción del problema</h3>
                {!edicion ? <>{datos.reporte_para === 'oficina' ? <span className="inline-flex max-w-full items-center gap-1.5 rounded-full bg-warning-soft px-3 py-1 text-xs font-medium text-warning-strong"><Building2 size={14} className="shrink-0" aria-hidden="true" />Reporte de oficina</span> : datos.reporte_para === 'companero' || (datos.reportante_id && datos.afectado_id && datos.reportante_id !== datos.afectado_id) ? <span className="inline-flex max-w-full items-center gap-1.5 rounded-full bg-primary-soft px-3 py-1 text-xs font-medium text-info-strong"><Users size={14} className="shrink-0" aria-hidden="true" />Reporte para un compañero</span> : datos.reporte_para === 'propio' ? <span className="inline-flex max-w-full items-center gap-1.5 rounded-full bg-muted px-3 py-1 text-xs font-medium text-muted-foreground"><UserCheck size={14} className="shrink-0" aria-hidden="true" />Reporte personal</span> : null}</> : null}
              </div>
              <div className="border-l-2 border-accion/40 pl-4">
                {datos.descripcion ? <p className="max-w-[72ch] whitespace-pre-wrap text-sm leading-7 [overflow-wrap:anywhere] sm:text-base">{datos.descripcion}</p> : <p className="text-sm text-muted-foreground">No se añadió una descripción.</p>}
              </div>
            </section>

            {datos.reporte_original ? <details className="mt-3 rounded-lg border border-border px-3 py-2 text-sm">
              <summary className="cursor-pointer font-semibold">Reporte original</summary>
              <p className="mt-2 break-words font-medium">{datos.reporte_original.asunto}</p>
              {datos.reporte_original.descripcion ? <p className="whitespace-pre-wrap break-words">{datos.reporte_original.descripcion}</p> : null}
              {datos.reporte_original.categoria ? <p className="mt-1 text-muted-foreground">{datos.reporte_original.categoria}</p> : null}
            </details> : null}

            {datos.adjuntos?.length ? <ul aria-label="Evidencias" className="mt-3 space-y-1">
              {datos.adjuntos.filter(adjunto => !adjunto.nota_id && !adjunto.mensaje_id).map(adjunto => <li key={adjunto.id}>
                <Button tamano="sm" variante="fantasma" onClick={() => void descargarDeLaApi('/adjuntos/' + adjunto.id, nombreDeArchivo(adjunto.nombre_original, 'evidencia')).catch(fallo => avisos.desdeError(fallo))}>
                  {adjunto.nombre_original}
                </Button>
              </li>)}
            </ul> : null}
            {datos.diagnostico_causa ? <section className="mt-4 border-t border-border pt-3" aria-label="Diagnóstico de TI">
              <h3 className="text-sm font-semibold">Causa identificada por TI</h3>
              <p className="mt-1 break-words text-sm">{datos.diagnostico_causa}</p>
              {datos.falla_fisica_confirmada ? <p className="mt-1 text-xs font-semibold text-warning-strong">Falla física confirmada</p> : null}
            </section> : null}
            </div>
          </Panel>

          {tieneChat ? (
            <ChatThread
              ticketId={id as string}
              valor={mensaje}
              alCambiar={setMensaje}
              cargando={enviandoMensaje}
              onEnviar={enviarMensaje}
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
                Sin conversación: lo registró el equipo TI. El seguimiento queda en el
                estado y en las notas internas.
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
              titulo="Cuándo se cogió"
              descripcion="Tiempo que tardó el equipo TI en hacerse cargo de la incidencia"
            >
              <dl className="grid gap-3 sm:grid-cols-3">
                <Dato valor={aceptacionTexto(aceptacion)} etiqueta="Se aceptó" />
                {/*
                  La etiqueta decía «Dentro del plazo de 4 h» **siempre**, y el
                  valor de debajo ponía «50 min tarde». Las dos cosas a la vez, en
                  la misma casilla: la tarjeta afirmaba que se cumplió el plazo
                  mientras el número decía que no.

                  Ahora la etiqueta dice qué se midió —el plazo, que es fijo— y el
                  veredicto lo lleva el valor, que es lo que cambia. El color ya
                  distinguía los dos casos.
                */}
                <Dato
                  valor={aceptacionPlazoTexto(aceptacion)}
                  etiqueta={`Plazo de respuesta: ${aceptacion.plazo_minutos ? Math.round(aceptacion.plazo_minutos / 60) : '—'} h`}
                  tono={aceptacion.cumplio === false ? 'aviso' : 'exito'}
                />
                <Dato valor={fechaHora(aceptacion.en)} etiqueta="El día" />
              </dl>
              {aceptacion.reconstruido ? (
                <p className="mt-3 text-2xs text-muted-foreground">
                  Sacado del historial del caso: es la fecha del primer movimiento que lo cogió.
                </p>
              ) : null}
            </Panel>
          ) : null}

          {sesion.puede('tickets.notas_internas') ? (
            <Panel
              titulo="Notas internas"
              descripcion="Solo las ve el equipo TI. El usuario nunca las recibe."
            >
              <ul className="mb-3 flex flex-col gap-2">
                {(notas.data?.items ?? []).map((item) => (
                  <li key={item.id} className="rounded-[var(--radius-panel)] border border-border bg-muted/40 p-3">
                    <p className="flex flex-wrap items-center gap-2 text-sm">
                      {item.autor_id ? <AvatarTecnico id={item.autor_id} nombre={item.autor_nombre} tieneFoto={item.autor_tiene_foto} tamano="sm" /> : null}
                      <span className="font-semibold">{item.autor_nombre}</span>
                      <span className="flex items-center gap-1 text-muted-foreground">
                        <Lock size={12} aria-hidden="true" />
                        solo equipo TI
                      </span>
                      <span className="text-muted-foreground">{fechaHora(item.creado_en)}</span>
                    </p>
                    <p className="mt-1 whitespace-pre-line">{item.cuerpo}</p>
                  </li>
                ))}
                {(notas.data?.items.length ?? 0) === 0 ? (
                  <li className="py-3 text-center text-sm text-muted-foreground">
                    Todavía no hay notas internas en este ticket.
                  </li>
                ) : null}
              </ul>
              <Textarea
                etiqueta="Nueva nota interna"
                filas={3}
                value={nota}
                onChange={(evento) => setNota(evento.target.value)}
                placeholder="Ejemplo: llamado al proveedor, llega el repuesto el miércoles."
              />
              <div className="mt-2 flex justify-end">
                <Button
                  variante="primario"
                  cargando={guardandoNota}
                  disabled={!nota.trim()}
                  onClick={() => void enviarNota()}
                  icono={<Save size={16} aria-hidden="true" />}
                >
                  Guardar nota
                </Button>
              </div>
            </Panel>
          ) : null}

          {datos.nota_resolucion ? (
            <Panel titulo="Resultado de la atención" className="portal-resultado border-success-borde shadow-md">
              <p className="whitespace-pre-line">{datos.nota_resolucion}</p>
            </Panel>
          ) : null}

          {intervencion === 'avance' ? <IntervencionTicket ticket={datos} modo={intervencion} puedeEditarEquipo={sesion.puede('equipos.editar')}
            alCerrar={() => setIntervencion(null)} alGuardar={guardarIntervencion} /> : null}
          <Timeline ticketId={id as string} />
        </div>

        {/* ══ Columna lateral: acciones e IA ══ */}
        <div className="flex min-w-0 flex-col gap-5">
          <Panel titulo="Datos del ticket" className="shadow-sm">
            <div className="grid min-w-0 gap-2">
              <div className="flex min-w-0 items-center gap-3 rounded-xl border border-border bg-surface-2/50 p-3">
                <FolderOpen size={22} className="shrink-0 text-primary" aria-hidden="true" />
                <div className="min-w-0"><p className="text-2xs text-muted-foreground">Categoría</p><p className="truncate text-sm font-semibold" title={datos.categoria ?? undefined}>{datos.categoria || 'Sin categoría registrada'}</p></div>
              </div>
              <div className="flex min-w-0 items-center gap-3 rounded-xl border border-border bg-surface-2/50 p-3">
                <span className="shrink-0"><IconoTipoEquipo tipo={datos.activo_tipo} tamano={24} /></span>
                <div className="min-w-0"><p className="text-2xs text-muted-foreground">{datos.conjunto_id && !datos.activo_id ? 'Computadora afectada' : 'Equipo afectado'}</p>
                  {datos.activo_id ? <Link to={`/panel/equipos/${datos.activo_id}`} className="block truncate text-sm font-semibold text-primary-strong hover:underline" title={datos.activo_nombre ?? undefined}>{datos.activo_nombre || datos.activo_tipo || 'Ver ficha del equipo'}</Link> : <p className="truncate text-sm font-semibold" title={datos.conjunto_nombre ?? undefined}>{datos.conjunto_id ? datos.conjunto_nombre || 'Conjunto completo' : datos.activo_nombre ? `${datos.activo_nombre} · por identificar` : ['programa', 'servicio'].includes(datos.alcance_incidencia ?? '') ? 'Sin equipo: programa o servicio general' : 'Equipo por identificar'}</p>}
                  {datos.sistema_afectado ? <p className="truncate text-xs text-muted-foreground" title={datos.sistema_afectado}>{datos.sistema_afectado}</p> : null}
                </div>
              </div>
            </div>
            <div className="mt-2"><HistorialConjunto id={datos.conjunto_id} /></div>
            <dl className="mt-3 grid grid-cols-2 gap-x-4 gap-y-4 border-t border-border pt-4 text-sm">
              <Campo
                etiqueta="Reportó"
                valor={datos.reportante_nombre}
                avatar={datos.reportante_id ? <AvatarTecnico id={datos.reportante_id} nombre={datos.reportante_nombre} tieneFoto={datos.reportante_tiene_foto} tamano="sm" /> : null}
                enlace={sesion.puede('usuarios.ver') && datos.reportante_id ? `/panel/usuarios/${datos.reportante_id}` : undefined}
              />
              {datos.reporte_para === 'oficina' ? <Campo etiqueta="Afecta a" valor={datos.oficina_nombre ?? 'La oficina'} /> : datos.reportante_id && datos.reportante_id === datos.afectado_id ? <Campo etiqueta="Solicitud" valor="Para sí mismo" /> : <Campo
                etiqueta="Afecta a"
                valor={datos.afectado_nombre}
                avatar={datos.afectado_id ? <AvatarTecnico id={datos.afectado_id} nombre={datos.afectado_nombre} tieneFoto={datos.afectado_tiene_foto} tamano="sm" /> : null}
                enlace={sesion.puede('usuarios.ver') && datos.afectado_id ? `/panel/usuarios/${datos.afectado_id}` : undefined}
              />}
              <Campo etiqueta="Zona">
                <ZonaBadge id={datos.zona_id} nombre={datos.zona_nombre} />
              </Campo>
              <Campo etiqueta="Oficina">
                <EnlaceOficina id={datos.oficina_id} nombre={datos.oficina_nombre} zonaId={datos.zona_id} />
              </Campo>
            </dl>

          </Panel>
          <Panel titulo="Atención" className="shadow-sm">
            <div className="flex flex-col gap-4">
              {datos.tecnico_nombre ? (
                <dl className="text-sm">
                  <div>
                    <dt className="text-2xs text-muted-foreground uppercase">Técnico asignado</dt>
                    <dd className="mt-1">
                      {datos.tecnico_id && sesion.puede('horarios.ver') ? (
                        <Link to={`/panel/equipo-ti/${datos.tecnico_id}`} className="inline-flex items-center gap-2 font-medium text-primary-strong hover:underline">
                          {datos.tecnico_id ? <AvatarTecnico id={datos.tecnico_id} nombre={datos.tecnico_nombre} tieneFoto={datos.tecnico_tiene_foto} tamano="sm" /> : null}
                          {datos.tecnico_nombre}
                        </Link>
                      ) : (
                        <span className="inline-flex items-center gap-2 font-medium">
                          {datos.tecnico_id ? <AvatarTecnico id={datos.tecnico_id} nombre={datos.tecnico_nombre} tieneFoto={datos.tecnico_tiene_foto} tamano="sm" /> : null}
                          {datos.tecnico_nombre}
                        </span>
                      )}
                    </dd>
                  </div>
                </dl>
              ) : null}
              {datos.estado !== 'cerrado' ? <>
                {!mostrarAsignacion ? <Button icono={<UserCheck size={16} aria-hidden />} onClick={() => setMostrarAsignacion(true)}>{datos.tecnico_id ? 'Reasignar' : 'Asignar técnico'}</Button> : <>
                  <SelectorTecnicoTicket tecnicos={(tecnicos.data?.items ?? []).filter(tecnico =>
                    sesion.puede('tickets.reasignar') || tecnico.id === sesion.usuario?.id)}
                    valor={tecnicoId} alCambiar={setTecnicoId} />
                  <div className="flex flex-wrap gap-2">
                    <Button onClick={() => setMostrarAsignacion(false)} disabled={asignando}>Cancelar</Button>
                    <Button variante="primario" cargando={asignando} disabled={!tecnicoId || tecnicoId === datos.tecnico_id} onClick={() => void asignar()}>Asignar</Button>
                  </div>
                </>}
              </> : null}
            </div>
          </Panel>
          {datos.estado === 'en_espera' && datos.pausa_motivo ? <p className="rounded-lg border border-border px-3 py-2 text-sm"><strong>En espera</strong> · {datos.pausa_motivo}</p> : null}
          {datos.estado !== 'cerrado' && (sesion.usuario?.rol === 'administrador' || sesion.usuario?.id === datos.tecnico_id || !datos.tecnico_id && sesion.puede('tickets.asignar_si_mismo')) ? <div className="flex flex-wrap gap-2">
            <Button tamano="sm" onClick={() => setIntervencion('avance')}>Registrar avance</Button>
            {datos.activo_id && sesion.puede('equipos.editar') ? <details>
              <summary className="cursor-pointer px-2 py-1.5 text-sm font-semibold">Más acciones</summary>
              <div className="mt-1 flex flex-wrap gap-1">
                <Button tamano="sm" variante="fantasma" onClick={() => setIntervencion('equipo')}>Actualizar equipo</Button>
                <Button tamano="sm" variante="fantasma" onClick={() => setIntervencion('obsolescencia')}>Recomendar evaluación de obsolescencia</Button>
              </div>
            </details> : null}
          </div> : null}

          {permiteIA ? <div className="flex flex-wrap gap-2">
            <Button tamano="sm" variante="fantasma" icono={<Sparkles size={16} aria-hidden />} onClick={() => setPanelIA('similares')}>Consultar soluciones similares</Button>
            <Button tamano="sm" variante="fantasma" onClick={() => setPanelIA('otras')}>Otras ayudas de IA</Button>
          </div> : null}
        </div>
      </div>
      <Sheet abierto={permiteIA && panelIA !== null} alCerrar={() => setPanelIA(null)}
        titulo={panelIA === 'similares' ? 'Soluciones similares' : 'Ayudas de IA'} ancho="lg" className="right-0">
        {panelIA === 'similares' ? (similares.isFetching ? <SkeletonPanel filas={3} /> : similares.data?.items.length ? <>
          <p className="mb-3 text-sm text-muted-foreground">Revisa el contexto antes de aplicar una solución.</p>
          <ul className="divide-y divide-border">{similares.data.items.map(solucion => <li key={solucion.id} className="space-y-1 py-3">
            <Link to={'/panel/tickets/' + solucion.id} onClick={() => setPanelIA(null)} className="font-semibold text-primary-strong underline">{solucion.codigo}</Link>
            <p className="break-words font-medium">{solucion.asunto}</p>
            {solucion.categoria ? <p className="text-xs text-muted-foreground">{solucion.categoria}</p> : null}
            {solucion.solucion ? <p className="whitespace-pre-wrap break-words text-sm">{solucion.solucion}</p> : null}
          </li>)}</ul>
        </> : <p role="status" className="text-sm text-muted-foreground">{similares.isError ? 'No pudimos consultar coincidencias.' : 'No hay soluciones registradas suficientemente similares.'}</p>) : (
          <AIPanel ticketId={id as string} consulta={sugerencias} alAplicar={() => { void ticket.refetch(); void sugerencias.refetch() }} />
        )}
      </Sheet>

      <DialogModal abierto={confirmarEstado} alCerrar={() => { if (!cambiandoEstado) setConfirmarEstado(false) }} titulo="Poner en espera" pie={<>
        <Button disabled={cambiandoEstado} onClick={() => setConfirmarEstado(false)}>Cancelar</Button>
        <Button variante="primario" cargando={cambiandoEstado} disabled={!pausaMotivo.trim()} onClick={() => void cambiarEstado('en_espera')}>Guardar motivo</Button>
      </>}>
        <Textarea etiqueta="Motivo de espera" filas={3} maxLength={500} value={pausaMotivo} onChange={evento => setPausaMotivo(evento.target.value)}
          placeholder="Repuesto, autorización o respuesta pendiente" />
      </DialogModal>
      {intervencion && intervencion !== 'avance' ? <IntervencionTicket ticket={datos} modo={intervencion} puedeEditarEquipo={sesion.puede('equipos.editar')}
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
function DatoCabecera({ etiqueta, children }: { etiqueta: string; children: ReactNode }) {
  return (
    <div className="flex min-w-0 flex-col items-start gap-1 border-l-2 border-border pl-3 first:border-l-0 first:pl-0">
      <span className="text-2xs font-semibold tracking-wide text-muted-foreground uppercase">{etiqueta}</span>
      {children}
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
function Dato({ etiqueta, valor, tono }: { etiqueta: string; valor: string; tono?: 'exito' | 'aviso' }) {
  return (
    <div className="min-w-0">
      <dt className="text-2xs font-semibold tracking-wide text-muted-foreground uppercase">{etiqueta}</dt>
      <dd
        className={cn(
          'mt-1 font-semibold',
          tono === 'exito' && 'text-success-strong',
          tono === 'aviso' && 'text-warning-strong',
          !tono && 'text-foreground',
        )}
      >
        {valor}
      </dd>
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
    <div className="min-w-0">
      <dt className="text-2xs font-semibold tracking-wide text-muted-foreground uppercase">{etiqueta}</dt>
      <dd className="mt-1 flex min-w-0 items-center gap-2 font-medium" title={valor}>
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
