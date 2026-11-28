import { categoriaDePc } from '../../dominio/categoriaDePc'
/**
 * Registrar ticket manual: el técnico atiende un caso que no viene del portal.
 *
 * A diferencia del reporte del usuario, aquí el técnico decide la prioridad y
 * puede asignarlo en el mismo momento, porque ya conoce el caso.
 *
 * Se busca a la persona con el buscador real del backend (`/usuarios/buscar`):
 * escribir un nombre a mano crearía una persona que no existe en el padrón.
 */

import { ArrowLeft, ArrowRight, Building2, Check, CircleAlert, ClipboardCheck, Paperclip, Search, TicketPlus, Trash2, UserCheck, UserRound } from 'lucide-react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { useEffect, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'

import { api } from '../../api/cliente'
import { useAjustesTicket, useBuscarUsuarios, useOficinas, useTecnicos, useZonas } from '../../api/hooks'
import type { CuerpoTicketManual, TicketCreado } from '../../api/tipos'
import { Button } from '../../componentes/base/Button'
import { EquiposRegistroTicket } from '../../componentes/dominio/EquiposRegistroTicket'
import type { OpcionesDestino } from '../../componentes/dominio/DestinoIncidencia'
import { claveSolicitud } from '../../api/solicitudes'
import { Input, Select, Textarea } from '../../componentes/base/Campo'
import { PageHeader, Panel, PantallaFormulario } from '../../componentes/base/Estructura'
import { useSesion } from '../../estado/useSesion'
import { PrioridadBadge } from '../../componentes/dominio/Badge'
import { CategoriaTicket, type DecisionCategoriaIA } from '../../componentes/dominio/CategoriaTicket'
import { SelectorTecnicoTicket } from '../../componentes/dominio/SelectorTecnicoTicket'


type DestinoReporte = 'persona' | 'oficina' | 'propio'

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
  const asignado = tecnicoId === 'sin_asignar' ? 'Sin asignar'
    : tecnicos.data?.items.find(tecnico => tecnico.id === tecnicoId)?.nombre || sesion.usuario?.nombre || 'Mi cuenta'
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
  const destinos = useQuery({ queryKey: ['destinos-ticket', rutaDestinos], queryFn: () => api.obtener<OpcionesDestino>(rutaDestinos!), enabled: Boolean(rutaDestinos) })
  const equipoElegido = destinos.data?.equipos.find(e => e.id === equipoId)
  const computadoraElegida = destinos.data?.conjuntos.find(c => c.id === conjuntoId)


  useEffect(() => {
    document.title = 'Registrar ticket · Mesa de Ayuda TI'
  }, [])

  /*
    Este campo es un `<input>` escrito a mano, no el `SearchInput` común, así que
    también necesita la protección del navegador: se vacía al montar y al volver de
    la caché, con el setter nativo porque si se asigna `elemento.value` se pasa por el
    rastreador de React y este cree que nada ha cambiado. Medido: el navegador guarda
    los valores de los campos y los reaplica al recargar.
  */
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

  /*
    El buscador solo pregunta cuando hay algo escrito: no se carga el padrón entero.

    Y **no pregunta con una persona ya elegida**. Al elegir a alguien se escribía su
    nombre en el campo —que es lo normal en un selector— y eso disparaba una búsqueda
    nueva con su nombre dentro: `/usuarios/buscar?texto=DEYSI LEYVA MINAYA`, con la
    lista de sugerencias quedando abierta mostrando solo a esa misma persona. Si a
    quien se busca se le busca por correo y no tiene cuenta, el campo se quedaba con el
    correo y la lista filtrada por él: «al elegir a alguien, el buscador busca solo».

    La lista se muestra solo si la consulta está **encendida**. Sin esta condición, al
    vaciar el campo la consulta se desactiva pero React Query conserva el último
    resultado, y la última persona encontrada se quedaba colgando bajo un campo vacío.
  */
  const hayTexto = textoPersona.trim().length > 1
  const consulta = useBuscarUsuarios(textoPersona.trim(), destino === 'persona' && !personaId && hayTexto)
  const encontrados = !personaId && hayTexto ? (consulta.data?.items ?? []) : []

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
        // El reportante es la cuenta de TI y el destino puede ser una oficina.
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
        // Solo se guardan referencias al patrimonio real de la persona.
        ...(equipoId && !conjuntoParaPrograma ? { activo_id: equipoId } : {}),
        ...(conjuntoParaPrograma || conjuntoId ? { conjunto_id: conjuntoParaPrograma || conjuntoId } : {}),
        ...(categoriaDePc(categoria) && programaNombre ? { sistema_afectado: programaNombre } : {}),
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

  const computadoraIndividual = Boolean(equipoElegido && !equipoElegido.conjunto_id && /^(cpu|laptop|port[aá]til|computadora|pc)$/i.test(equipoElegido.tipo || ''))
  const destinoElegido = destino === 'oficina' ? oficinaElegida?.nombre : destino === 'propio' ? sesion.usuario?.nombre : personaNombre
  const conjuntoParaPrograma = categoriaDePc(categoria) ? equipoElegido?.conjunto_id || '' : ''
  const equipoValido = categoriaDePc(categoria) ? conjuntoId || conjuntoParaPrograma || computadoraIndividual
    : categoria.toLowerCase().includes('formate') ? equipoElegido && /^(cpu|laptop|computadora|pc)$/i.test(equipoElegido.tipo ?? '') : equipoId || conjuntoId
  const destinoListo = Boolean(destinoElegido && (equipoPendiente || (destinos.isSuccess && (equipoId || conjuntoId))))
  const descripcionLista = asunto.trim().length >= 4 && (equipoPendiente || Boolean(equipoValido))
  const puedeEnviar = destinoListo && descripcionLista && (asignacion !== 'equipo' || Boolean(tecnicoId))
  const puedeAsignar = sesion.puede('tickets.reasignar')
  const pasos = ['Identificar', 'Describir', 'Registrar']

  return (
    <PantallaFormulario>
      <PageHeader
        titulo="Registrar ticket"
        descripcion="Registra la incidencia y prepara su atención."
        acciones={
          <Button variante="secundario" icono={<ArrowLeft size={16} aria-hidden="true" />} onClick={() => navegar('/panel/tickets')}>
            Volver a la bandeja
          </Button>
        }
      />

      <ol aria-label="Progreso del registro" className="grid grid-cols-3 gap-2 rounded-xl border border-border bg-surface p-2 sm:gap-3">
        {pasos.map((nombre, indice) => <li key={nombre} aria-current={indice === paso ? 'step' : undefined}
          className={`flex min-h-10 items-center gap-1.5 rounded-lg px-2 text-xs font-semibold sm:gap-2 sm:text-sm ${indice === paso ? 'border border-warning bg-warning-soft text-warning-strong' : 'text-muted-foreground'}`}>
          <span className="grid size-6 shrink-0 place-items-center rounded-full border border-current" aria-hidden>{indice < paso ? <Check size={13} /> : indice + 1}</span>{nombre}
        </li>)}
      </ol>
      <div className="mt-4 grid min-w-0 grid-cols-1 items-start gap-4 lg:grid-cols-[minmax(0,2fr)_minmax(240px,1fr)]">
        <div className="flex min-w-0 flex-col gap-5">
          <Panel titulo={<span ref={focoPaso} tabIndex={-1}>{['¿A quién afecta?', 'Describe la incidencia', 'Asignar y registrar'][paso]}</span>} className="border-t-2 border-t-warning shadow-sm">
            <div hidden={paso !== 0} className="space-y-4">
            <div className="flex flex-col gap-3">
              <div role="group" aria-label="Destino del reporte" className="grid gap-2 sm:grid-cols-3">
                {([{ valor: 'persona', nombre: 'Un trabajador', Icono: UserRound }, { valor: 'oficina', nombre: 'Una oficina', Icono: Building2 }, { valor: 'propio', nombre: 'Mis propias incidencias', Icono: UserCheck }] as const).map(({ valor, nombre, Icono }) =>
                  <button key={valor} type="button" aria-pressed={destino === valor} onClick={() => destino !== valor && cambiarDestino(valor)}
                    className={`flex min-h-11 items-center gap-2 rounded-lg border px-3 py-2 text-left text-sm font-semibold ${destino === valor ? 'border-accion bg-primary-soft text-primary-strong' : 'border-border hover:bg-muted'}`}>
                    <Icono size={18} className="shrink-0" aria-hidden />{nombre}
                  </button>)}
              </div>
              {destino === 'oficina' ? <>
                <Select etiqueta="Zona de la oficina" value={zonaId} placeholder="Todas las zonas"
                  opciones={(zonas.data?.items ?? []).map(zona => ({ valor: zona.id, etiqueta: zona.nombre }))}
                  onChange={evento => { setZonaId(evento.target.value); setOficinaId(''); limpiarEquipo() }} />
                <Select etiqueta="Oficina afectada" value={oficinaId} placeholder="Selecciona una oficina"
                onChange={evento => { setOficinaId(evento.target.value); limpiarEquipo() }}
                opciones={(oficinas.data?.items ?? []).map(oficina => ({ valor: oficina.id, etiqueta: oficina.zona_nombre ? `${oficina.nombre} · ${oficina.zona_nombre}` : oficina.nombre }))} />
              </> : destino === 'propio' ? <div className="text-sm">
                <p className="font-medium">{sesion.usuario?.nombre}</p>
                <p className="text-muted-foreground">{[sesion.usuario?.oficina_nombre, sesion.usuario?.zona_nombre].filter(Boolean).join(' · ')}</p>
              </div> : <>
              <label htmlFor="buscar-persona" className="text-sm font-semibold">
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
                    // Empezar a escribir de nuevo deshace la elección: si no, el texto
                    // de la persona elegida se quedaba y el filtro ya no era el que
                    // parecía.
                    setPersonaId(null)
                    setPersonaNombre('')
                    limpiarEquipo()
                  }}
                  // Sin «correo» ni «email»: esa palabra es la que hace que el
                  // navegador ofrezca rellenarlo solo. Es el mismo motivo por el que
                  // `SearchInput` ya no lo dice.
                  placeholder="Escribe para buscar…"
                  className="h-[var(--spacing-control)] w-full rounded-[var(--radius-control)] border border-input bg-surface pr-3 pl-9"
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
                  // Si el campo llega con algo puesto, la siguiente tecla lo sustituye.
                  onClick={(evento) => {
                    if (evento.currentTarget.value) evento.currentTarget.select()
                  }}
                />
              </div>

              {encontrados.length > 0 ? (
                <ul
                  id="resultados-persona"
                  className="sin-barra max-h-56 overflow-y-auto rounded-[var(--radius-control)] border border-border"
                >
                  {encontrados.map((persona) => (
                    <li key={persona.id}>
                      <button
                        type="button"
                        onClick={() => {
                          setPersonaId(persona.id)
                          setPersonaNombre(persona.nombre)
                          setTextoPersona(persona.nombre)
                          limpiarEquipo()
                        }}
                        className="flex w-full items-center gap-2 px-3 py-2 text-left text-sm hover:bg-muted"
                      >
                        <span className="min-w-0 flex-1 truncate font-medium">{persona.nombre}</span>
                        {persona.oficina_nombre ? (
                          <span className="max-w-[45%] truncate text-2xs text-muted-foreground" title={persona.oficina_nombre}>{persona.oficina_nombre}</span>
                        ) : null}
                      </button>
                    </li>
                  ))}
                </ul>
              ) : null}

              {personaId ? (
                <p className="flex min-w-0 items-center gap-2 rounded-xl border border-success/25 bg-success-soft p-3 text-sm font-semibold text-success-strong">
                  <UserCheck size={18} className="shrink-0" aria-hidden="true" />
                  <span className="truncate" title={personaNombre}>{personaNombre}</span>
                </p>
              ) : consulta.isError && hayTexto ? (
                <p role="alert" className="text-sm text-destructive-strong">No pudimos buscar personas. <button type="button" onClick={() => void consulta.refetch()} className="font-semibold underline">Reintentar</button></p>
              ) : consulta.isFetching && hayTexto ? (
                <p role="status" className="text-sm text-muted-foreground">Buscando personas…</p>
              ) : textoPersona.trim().length > 1 && !consulta.isLoading && encontrados.length === 0 ? (
                <p className="break-words text-sm text-muted-foreground">
                  Nadie coincide con «{textoPersona.trim()}». Revisa la ortografía o pídele al administrador que registre a
                  la persona.
                </p>
              ) : null}
              </>}
            </div>
              {rutaDestinos ? <>
                {destinos.isPending ? <p role="status" className="text-sm text-muted-foreground">Cargando equipos registrados…</p> : null}
                {destinos.isError ? <Button onClick={() => void destinos.refetch()}>Reintentar carga de equipos</Button> : null}
                <EquiposRegistroTicket opciones={destinos.data} activo={equipoId} conjunto={conjuntoId} pendiente={equipoPendiente}
                  esOficina={destino === 'oficina'} soloPropios={destino === 'propio'}
                  seleccionar={(equipo, pc, pendiente) => { setEquipoId(equipo); setConjuntoId(pc); setEquipoPendiente(pendiente) }} />
              </> : null}
            </div>
            <div hidden={paso !== 1} className="space-y-3">
              <Input
                etiqueta="Asunto"
                requerido
                maxLength={200}
                value={asunto}
                onChange={(evento) => { if (asunto.trim() !== evento.target.value.trim()) setDecisionIA(null); setAsunto(evento.target.value) }}
                placeholder="Por ejemplo: no enciende el equipo de la ventanilla"
                ayuda={asunto.length > 180 ? `${asunto.length} / 200 caracteres` : undefined}
              />
              <Textarea
                etiqueta="Descripción"
                filas={3}
                maxLength={4000}
                value={descripcion}
                onChange={(evento) => { if (descripcion.trim() !== evento.target.value.trim()) setDecisionIA(null); setDescripcion(evento.target.value) }}
                placeholder="Qué le pasa, desde cuándo, y qué se intentó."
              />
              <CategoriaTicket categorias={catalogos.data?.categorias ?? []} valor={categoria} alCambiar={setCategoria}
                asunto={asunto} descripcion={descripcion} activo={paso === 1} alEvaluar={setDecisionIA} />
              {categoriaDePc(categoria) ? <Input etiqueta="Programa, sistema o correo" maxLength={120}
                value={programaNombre} onChange={evento => setProgramaNombre(evento.target.value)} /> : null}
              {conjuntoParaPrograma ? <p className="text-sm text-muted-foreground">El problema de programa quedará vinculado a la computadora completa.</p> : null}
              {destinoListo && !equipoPendiente && !equipoValido ? <p role="status" className="text-sm text-warning-strong">Revisa el equipo del paso Identificar para esta categoría.</p> : null}
              <div className="grid gap-3 sm:grid-cols-[minmax(9rem,.65fr)_minmax(0,1fr)]">
                <Select
                  etiqueta="Prioridad"
                  value={prioridad}
                  onChange={(evento) => setPrioridad(evento.target.value)}
                  opciones={PRIORIDADES_DISPONIBLES}
                />
                <div className="min-w-0 space-y-1.5">
                  <p className="text-sm font-semibold">Evidencias <span className="font-normal text-muted-foreground">(opcional)</span></p>
                  <input ref={campoArchivos} type="file" multiple hidden onChange={evento => {
                    const elegidos = Array.from(evento.target.files ?? [])
                    evento.target.value = ''
                    const nuevos = elegidos.filter(archivo => !archivos.some(previo => previo.name === archivo.name && previo.size === archivo.size && previo.lastModified === archivo.lastModified))
                    if (archivos.length + nuevos.length > 5) { setError('Elige hasta cinco evidencias.'); return }
                    setArchivos([...archivos, ...nuevos]); setError(null)
                  }} />
                  <Button icono={<Paperclip size={18} aria-hidden />} disabled={enviando} onClick={() => campoArchivos.current?.click()}>Adjuntar archivos</Button>
                  {archivos.length ? <ul className="space-y-1">{archivos.map((archivo, indice) => <li key={indice} className="flex items-center justify-between gap-2 rounded-md bg-surface-2 px-2 text-xs">
                    <span className="min-w-0 break-all">{archivo.name}</span>
                    <Button soloIcono tamano="sm" variante="fantasma" icono={<Trash2 size={15} aria-hidden />} aria-label={'Quitar ' + archivo.name}
                      disabled={enviando} onClick={() => setArchivos(archivos.filter(item => item !== archivo))} />
                  </li>)}</ul> : null}
                </div>
              </div>
            </div>
            <div hidden={paso !== 2} className="space-y-4">
              <Select etiqueta="Asignar a" value={asignacion} opciones={[
                { valor: 'propia', etiqueta: 'Yo atenderé el ticket' },
                ...(puedeAsignar ? [{ valor: 'equipo', etiqueta: 'Asignar a otro integrante del Equipo TI' }] : []),
                { valor: 'libre', etiqueta: 'Dejar sin asignar' },
              ]} onChange={evento => {
                const opcion = evento.target.value as typeof asignacion
                setAsignacion(opcion); setTecnicoId(opcion === 'libre' ? 'sin_asignar' : '')
              }} />
              {asignacion === 'equipo' ? <SelectorTecnicoTicket tecnicos={(tecnicos.data?.items ?? []).filter(tecnico => tecnico.id !== sesion.usuario?.id)}
                valor={tecnicoId} alCambiar={setTecnicoId} /> : null}
              <p className="text-sm text-muted-foreground">Podrás iniciar la atención desde la ficha del ticket.</p>
            </div>
            {error ? <p role="alert" className="mt-3 flex items-start gap-2 rounded-lg bg-destructive-soft p-3 text-sm text-destructive-strong"><CircleAlert size={16} className="shrink-0" aria-hidden />{error}</p> : null}
            <div className="mt-4 flex flex-wrap justify-between gap-2 border-t border-border pt-4">
              {paso > 0 ? <Button icono={<ArrowLeft size={16} />} disabled={enviando} onClick={() => irAPaso(paso - 1)}>Anterior</Button> : <span />}
              {paso < 2 ? <Button variante="destacado" icono={<ArrowRight size={16} />} disabled={paso === 0 ? !destinoListo : !descripcionLista} onClick={() => irAPaso(paso + 1)}>Continuar</Button>
                : <Button variante="destacado" cargando={enviando} disabled={!puedeEnviar} icono={<TicketPlus size={17} />} onClick={() => void enviar()}>Registrar ticket</Button>}
            </div>
          </Panel>

        </div>

        <div className="min-w-0 xl:sticky xl:top-24">
          <Panel titulo={<span className="flex items-center gap-2"><ClipboardCheck size={20} className="text-primary" aria-hidden="true" />Resumen del ticket</span>} descripcion="Revisa los datos antes de registrar." className="shadow-sm">
          <div className="flex min-w-0 flex-col gap-3">
            <div className="rounded-xl border border-warning/30 bg-warning-soft/40 p-3">
              <p className="mb-1 text-2xs font-semibold text-muted-foreground uppercase">Incidencia</p>
              <p className="break-words font-semibold">{asunto.trim() || 'Escribe qué problema ocurre'}</p>
            </div>
            <dl className="grid min-w-0 gap-3 text-sm">
              <DatoResumen etiqueta={destino === 'oficina' ? 'Oficina' : 'Persona'} valor={destinoElegido || 'Pendiente de seleccionar'} />
              {oficinaElegida && destino === 'oficina' ? <DatoResumen etiqueta="Zona" valor={oficinaElegida.zona_nombre || 'Sin zona registrada'} /> : null}
              <DatoResumen etiqueta="Equipo" valor={equipoPendiente ? destino === 'oficina' ? 'Incidencia general' : 'Por identificar' : destinos.data?.conjuntos.find(pc => pc.id === conjuntoParaPrograma)?.nombre || equipoElegido?.nombre || computadoraElegida?.nombre || 'Pendiente de seleccionar'} />
              <DatoResumen etiqueta="Categoría" valor={categoria || 'Sin categoría'} />
              <DatoResumen etiqueta="Asignación" valor={asignado} />
              <div className="flex items-center justify-between gap-3"><dt className="text-muted-foreground">Prioridad</dt><dd><PrioridadBadge prioridad={prioridad} /></dd></div>
            </dl>



          </div>
          </Panel>
        </div>
      </div>
    </PantallaFormulario>
  )
}

function DatoResumen({ etiqueta, valor }: { etiqueta: string; valor: string }) {
  return <div className="flex min-w-0 items-start justify-between gap-3"><dt className="shrink-0 text-muted-foreground">{etiqueta}</dt><dd className="min-w-0 truncate text-right font-medium" title={valor}>{valor}</dd></div>
}

/** Prioridades que el backend acepta al crear un ticket manual. */
const PRIORIDADES_DISPONIBLES = [
  { valor: 'baja', etiqueta: 'Baja' },
  { valor: 'media', etiqueta: 'Media' },
  { valor: 'alta', etiqueta: 'Alta' },
  { valor: 'critica', etiqueta: 'Crítica' },
]
