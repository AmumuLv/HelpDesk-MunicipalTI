import { useEffect, useId, useRef, useState, type ReactNode } from 'react'
import { Building2, Check, Layers3, ListFilter, MapPin, Monitor, UserRound, Activity, X } from 'lucide-react'
import { useQuery } from '@tanstack/react-query'
import { useActivos, useConjuntos, useOficinas, useCatalogoEquipos, useZonas } from '../../api/hooks'
import { api, consulta } from '../../api/cliente'
import type { FiltrosActivos } from '../../api/tipos'
import { etiquetasConjunto } from '../../dominio/identidadConjunto'
import { Button } from '../base/Button'
import { Input, SearchInput } from '../base/Campo'

const criterios = [
  { clave: 'zona_id', nombre: 'Zona', Icono: MapPin },
  { clave: 'oficina_id', nombre: 'Oficina', Icono: Building2 },
  { clave: 'responsable_id', nombre: 'Responsable', Icono: UserRound },
  { clave: 'conjunto_id', nombre: 'Conjunto', Icono: Layers3 },
  { clave: 'tipo', nombre: 'Tipo de equipo', Icono: Monitor },
  { clave: 'estado', nombre: 'Estado', Icono: Activity },
  { clave: 'solo_uso_comun', nombre: 'Asignación', Icono: Building2 },
  { clave: 'solo_faltantes', nombre: 'Datos pendientes', Icono: ListFilter },
  { clave: 'responsables_pendientes', nombre: 'Responsable del Excel', Icono: UserRound },
  { clave: 'propiedad', nombre: 'Propiedad', Icono: ListFilter },
  { clave: 'solo_opciones_avanzadas', nombre: 'Opciones avanzadas', Icono: ListFilter },
  { clave: 'activo_id', nombre: 'Equipo exacto', Icono: Monitor },
] as const
type Clave = (typeof criterios)[number]['clave']
type Opcion = { valor: string; etiqueta: string }
type Facetas = { responsables: { id: string; nombre: string }[]; tipos: string[]; estados: string[]; propiedades: string[] }

function normalizar(texto: string) {
  return texto.toLowerCase().normalize('NFKD').replace(/\p{Diacritic}/gu, '').replace(/\bn\s*[.°ºo]+\s*(?=\d)/gu, 'n ').replace(/\b0+(?=\d)/g, '').replace(/\s+/g, ' ').trim()
}
function sinRepetir(valores: string[]): Opcion[] {
  return [...new Set(valores)].filter(Boolean).map(valor => ({ valor, etiqueta: valor }))
}
const alcance: Opcion[] = [
  { valor: '', etiqueta: 'Todos los equipos' }, { valor: 'agrupados', etiqueta: 'Todos los conjuntos' },
  { valor: 'independientes', etiqueta: 'Sin conjunto' },
]

export function FiltrosEquipos({ filtros, texto, alTexto, aplicar, limpiar, agrupamiento }: {
  filtros: FiltrosActivos
  texto: string
  alTexto: (texto: string) => void
  aplicar: (cambios: Record<string, string>) => void
  limpiar: () => void
  agrupamiento: ReactNode
}) {
  const [editor, setEditor] = useState<Clave | 'menu' | null>(null)
  const [buscar, setBuscar] = useState('')
  const [sugerir, setSugerir] = useState(false)
  const idPanel = useId()
  const entrada = useRef<HTMLInputElement>(null)
  const ayuda = useRef<HTMLButtonElement>(null)
  const origen = useRef<HTMLButtonElement | null>(null)

  useEffect(() => {
    if (editor) entrada.current?.focus()
  }, [editor])
  const ubicacion = { zona_id: filtros.zona_id || undefined, oficina_id: filtros.oficina_id || undefined }
  const zonas = useZonas()
  const oficinas = useOficinas()
  const catalogo = useCatalogoEquipos()
  const facetas = useQuery({
    queryKey: ['activos-opciones-filtros', ubicacion],
    queryFn: () => api.obtener<Facetas>(`/activos/opciones-filtros${consulta(ubicacion)}`),
    enabled: Boolean(editor && editor !== 'menu' || filtros.responsable_id),
    retry: false,
  })
  const conjuntos = useConjuntos({ resumen: true }, Boolean(editor === 'conjunto_id' || filtros.conjunto_id || (sugerir && filtros.texto)))
  const conjuntosCompatibles = useConjuntos({ resumen: true, ...ubicacion, responsable_id: filtros.responsable_id || undefined },
    Boolean((editor === 'conjunto_id' || filtros.conjunto_id || (sugerir && filtros.texto)) && (ubicacion.zona_id || ubicacion.oficina_id || filtros.responsable_id)))
  const hayContexto = Boolean(ubicacion.zona_id || ubicacion.oficina_id || filtros.responsable_id)
  const fuenteConjuntos = hayContexto ? conjuntosCompatibles : conjuntos
  const etiquetas = etiquetasConjunto(conjuntos.data?.items ?? fuenteConjuntos.data?.items ?? [])
  const idsCompatibles = new Set((fuenteConjuntos.data?.items ?? []).map(item => item.id))
  const listaConjuntos = etiquetas.filter(item => idsCompatibles.has(item.valor))
  const textoConsulta = filtros.texto ?? ''
  const mostrarSugerencias = sugerir && textoConsulta.length > 2 && texto.trim() === textoConsulta
  const sugerencias = useActivos({ ...filtros, pagina: 1, por_pagina: 6 }, mostrarSugerencias, false)
  const exacto = useActivos({ activo_id: filtros.activo_id, por_pagina: 1 }, Boolean(filtros.activo_id), false)
  const oficinaActiva = oficinas.data?.items.find(o => o.id === filtros.oficina_id)
  const opciones: Record<Clave, Opcion[]> = {
    zona_id: (zonas.data?.items ?? []).map(zona => ({ valor: zona.id, etiqueta: zona.nombre })),
    oficina_id: (oficinas.data?.items ?? []).filter(o => !filtros.zona_id || o.zona_id === filtros.zona_id)
      .map(o => ({ valor: o.id, etiqueta: [o.nombre, o.zona_nombre].filter(Boolean).join(' · ') })),
    responsable_id: (facetas.data?.responsables ?? []).map(p => ({ valor: p.id, etiqueta: p.nombre })),
    conjunto_id: listaConjuntos,
    tipo: sinRepetir([...(catalogo.data?.tipos_dispositivo ?? []).map(t => t.valor), ...(facetas.data?.tipos ?? [])]),
    estado: sinRepetir([...(catalogo.data?.estados_activo ?? []).map(e => e.valor), ...(facetas.data?.estados ?? [])]),
    propiedad: sinRepetir(facetas.data?.propiedades ?? []),
    solo_uso_comun: [{ valor: '1', etiqueta: 'Compartidos de la oficina' }],
    responsables_pendientes: [{ valor: '1', etiqueta: 'Sin cuenta vinculada' }],
    solo_faltantes: [{ valor: '1', etiqueta: 'Con datos incompletos' }],
    solo_opciones_avanzadas: [{ valor: '1', etiqueta: 'Con opciones avanzadas' }],
    activo_id: [],
  }
  const activo = exacto.data?.items[0]
  const activos = criterios.flatMap(criterio => {
    const { clave } = criterio
    const valor = clave === 'conjunto_id' ? filtros.conjunto_id || filtros.alcance_conjunto : filtros[clave]
    if (!valor) return []
    const etiqueta = clave === 'conjunto_id' ? [...etiquetas, ...alcance].find(o => o.valor === valor)?.etiqueta
      : clave === 'oficina_id' ? oficinaActiva?.nombre
        : clave === 'activo_id' ? activo?.nombre_equipo || activo?.codigo_patrimonial
        : opciones[clave].find(o => o.valor === (typeof valor === 'boolean' || valor === 'true' ? '1' : valor))?.etiqueta
    return [{ ...criterio, valor, etiqueta: etiqueta ?? String(valor) }]
  })
  const oficinaIncompatible = filtros.oficina_id && filtros.zona_id && oficinas.isSuccess && !opciones.oficina_id.some(o => o.valor === filtros.oficina_id)
  const conjuntoIncompatible = filtros.conjunto_id && fuenteConjuntos.isSuccess && !idsCompatibles.has(filtros.conjunto_id)
  const responsableIncompatible = filtros.responsable_id && facetas.isSuccess && !opciones.responsable_id.some(o => o.valor === filtros.responsable_id)
  const asignacionIncompatible = filtros.solo_uso_comun && (filtros.responsable_id || filtros.responsables_pendientes)
  const problemas = [
    oficinaIncompatible ? 'La oficina no corresponde a la zona elegida.' : '',
    conjuntoIncompatible ? 'El conjunto no coincide con la ubicación o el responsable elegidos.' : '',
    responsableIncompatible ? 'El responsable no tiene equipos en esta ubicación.' : '',
    asignacionIncompatible ? 'El uso compartido es incompatible con un responsable asignado o pendiente de vincular.' : '',
  ].filter(Boolean)

  function cerrar() {
    setEditor(null)
    const boton = origen.current?.isConnected ? origen.current : ayuda.current
    boton?.focus()
  }
  function abrir(clave: Clave | 'menu', boton?: HTMLButtonElement) {
    if (boton) origen.current = boton
    setBuscar('')
    setSugerir(false)
    setEditor(clave)
  }
  function seleccionar(clave: Clave, valor: string) {
    const cambios = clave === 'conjunto_id'
      ? { conjunto_id: alcance.some(o => o.valor === valor) ? '' : valor, alcance_conjunto: alcance.some(o => o.valor === valor) ? valor : '' }
      : { [clave]: valor }
    aplicar(cambios)
    if (editor) cerrar()
  }
  const editar = editor && editor !== 'menu' ? criterios.find(c => c.clave === editor) : null
  const coincide = (etiqueta: string) => normalizar(etiqueta).includes(normalizar(buscar))
  function botonOpcion(clave: Clave, opcion: Opcion) {
    const valorActual = activos.find(criterio => criterio.clave === clave)?.valor
    const seleccionado = opcion.valor === (valorActual === true || valorActual === 'true' ? '1' : valorActual || '')
    const [nombre, ...contexto] = clave === 'conjunto_id' ? opcion.etiqueta.split(' · ') : [opcion.etiqueta]
    return <Button key={opcion.valor} asChild variante="fantasma"
      className={`h-auto min-h-9 w-full justify-between py-1.5 whitespace-normal text-left ${seleccionado ? 'bg-info-soft text-info-strong' : ''}`}>
      <button type="button" aria-pressed={seleccionado} aria-label={opcion.etiqueta} onClick={() => seleccionar(clave, opcion.valor)}>
        <span className="min-w-0 [overflow-wrap:anywhere]">{nombre}{contexto.length ? <span className="block text-xs font-normal text-muted-foreground">{contexto.join(' · ')}</span> : null}</span>
        {seleccionado ? <Check size={16} className="shrink-0" aria-hidden /> : null}
      </button>
    </Button>
  }
  const gruposTexto = listaConjuntos.filter(o => normalizar(o.etiqueta).includes(normalizar(textoConsulta))).slice(0, 6)
  return <section aria-label="Búsqueda y filtros de equipos" className="space-y-2">
    <div className="flex flex-wrap items-end gap-2">
      <div className="relative min-w-56 flex-1" onFocus={() => setSugerir(true)} onBlur={evento => {
        if (!evento.currentTarget.contains(evento.relatedTarget)) setSugerir(false)
      }} onKeyDown={evento => { if (evento.key === 'Escape') { evento.stopPropagation(); setSugerir(false) } }}>
        <SearchInput etiqueta="Buscar equipos" valor={texto} alCambiar={valor => { setSugerir(true); alTexto(valor) }}
          placeholder="Código, nombre, conjunto, marca, IP, MAC o responsable…" />
        {mostrarSugerencias ? <div aria-label="Coincidencias de equipos" className="absolute inset-x-0 z-30 mt-1 max-h-64 overflow-y-auto rounded-lg border border-border bg-surface p-2 shadow-popover">
          {gruposTexto.map(o => <Button key={o.valor} variante="fantasma" className="h-auto min-h-9 w-full justify-start whitespace-normal text-left"
            onClick={() => { aplicar({ conjunto_id: o.valor, alcance_conjunto: '', texto: '', activo_id: '' }); setSugerir(false) }}>Conjunto · {o.etiqueta}</Button>)}
          {(sugerencias.data?.items ?? []).map(e => <Button key={e.id} variante="fantasma" className="h-auto min-h-9 w-full justify-start whitespace-normal text-left"
            onClick={() => { aplicar({ activo_id: e.id, texto: '' }); setSugerir(false) }}>Equipo · {[e.nombre_equipo || e.tipo, e.oficina_nombre, e.zona_nombre, e.responsable_nombre, e.codigo_patrimonial || e.id].filter(Boolean).join(' · ')}</Button>)}
          {sugerencias.isFetching ? <p className="px-2 py-1 text-sm text-muted-foreground">Buscando…</p> : null}
          {sugerencias.isError ? <p role="alert" className="px-2 py-1 text-sm text-muted-foreground">No se pudieron cargar las sugerencias.</p> : null}
          {sugerencias.isSuccess && !sugerencias.data.items.length && !gruposTexto.length ? <p className="px-2 py-1 text-sm text-muted-foreground">Sin sugerencias.</p> : null}
        </div> : null}
      </div>
      <Button ref={ayuda} aria-expanded={editor === 'menu'} aria-controls={editor ? idPanel : undefined} icono={<ListFilter size={16} aria-hidden />}
        className={editor === 'menu' ? 'border-accion bg-info-soft text-info-strong' : undefined}
        onClick={evento => editor === 'menu' ? cerrar() : abrir('menu', evento.currentTarget)}>Añadir filtro</Button>
      {agrupamiento}
    </div>
    <div className="flex flex-wrap items-center gap-1.5">
      {criterios.slice(0, 6).map(c => <Button key={c.clave} tamano="sm" variante="secundario" aria-expanded={editor === c.clave}
        aria-controls={editor === c.clave ? idPanel : undefined} className={editor === c.clave ? 'border-accion bg-info-soft text-info-strong' : undefined}
        icono={<c.Icono size={14} aria-hidden />} onClick={evento => editor === c.clave ? cerrar() : abrir(c.clave, evento.currentTarget)}>{c.nombre}</Button>)}
    </div>
    {editor ? <section id={idPanel} aria-label="Opciones de filtro" className="max-w-3xl rounded-lg border border-border bg-surface-2/50 px-3 py-2.5"
      onKeyDown={evento => { if (evento.key === 'Escape') { evento.preventDefault(); cerrar() } }}>
        <div className="mb-2 flex flex-wrap items-center justify-between gap-1">
          <h3 className="text-sm font-bold">{editar?.nombre ?? 'Añadir filtro'}</h3>
          <div className="flex gap-1">
            {editar ? <Button tamano="sm" variante="fantasma" onClick={() => abrir('menu')}>Otros filtros</Button> : null}
            <Button tamano="sm" variante="fantasma" soloIcono aria-label="Cerrar opciones" onClick={cerrar}><X size={16} aria-hidden /></Button>
          </div>
        </div>
        <Input key={editor} ref={entrada} etiqueta={editar ? `Buscar ${editar.nombre.toLowerCase()}` : 'Buscar criterio'} value={buscar} onChange={e => setBuscar(e.target.value)} />
        <div className="mt-2 max-h-[min(18rem,45vh)] overflow-y-auto">
          {editor === 'menu' ? criterios.filter(c => c.clave !== 'activo_id' && coincide(c.nombre)).map(c =>
            <Button key={c.clave} variante="fantasma" className="w-full justify-start" icono={<c.Icono size={16} aria-hidden />} onClick={() => abrir(c.clave)}>{c.nombre}</Button>) : null}
          {editar ? <>
            {editar.clave === 'conjunto_id' ? alcance.filter(o => coincide(o.etiqueta)).map(o => botonOpcion(editar.clave, o))
              : !buscar && editar.clave !== 'activo_id' ? botonOpcion(editar.clave, { valor: '', etiqueta: 'Sin restricción' }) : null}
            {editar.clave === 'activo_id' ? botonOpcion('activo_id', { valor: '', etiqueta: 'Quitar para buscar otro equipo' }) : null}
            {opciones[editar.clave].filter(o => coincide(o.etiqueta)).map(o => botonOpcion(editar.clave, o))}
            {editar.clave !== 'activo_id' && !opciones[editar.clave].some(o => coincide(o.etiqueta)) ?
              <p className="px-2 py-1 text-sm text-muted-foreground">{editar.clave === 'conjunto_id' && fuenteConjuntos.isError || facetas.isError ? 'No se pudieron cargar las opciones.' : editar.clave === 'conjunto_id' && fuenteConjuntos.isFetching || facetas.isFetching ? 'Cargando opciones…' : 'Sin coincidencias para este criterio.'}</p> : null}
          </> : null}
        </div>
    </section> : null}
    {activos.length || texto.trim() ? <div aria-label="Filtros activos" className="flex flex-wrap items-center gap-2">
      {texto.trim() ? <span className="inline-flex max-w-full items-center rounded-md bg-info-soft pl-2 text-sm text-info-strong"><span className="break-all">Texto · {texto.trim()}</span><Button tamano="sm" variante="fantasma" soloIcono aria-label="Quitar texto" onClick={() => alTexto('')}><X size={14} aria-hidden /></Button></span> : null}
      {activos.map(c => <span key={c.clave} className="inline-flex min-w-0 max-w-full items-center rounded-md bg-info-soft text-info-strong">
        <Button tamano="sm" variante="fantasma" className="h-auto min-h-8 whitespace-normal text-left" aria-label={`Editar filtro ${c.nombre}: ${c.etiqueta}`} onClick={evento => abrir(c.clave, evento.currentTarget)}>{c.nombre} · {c.etiqueta}</Button>
        <Button tamano="sm" variante="fantasma" soloIcono aria-label={`Quitar filtro ${c.nombre}`} onClick={() => seleccionar(c.clave, '')}><X size={14} aria-hidden /></Button>
      </span>)}
      <Button tamano="sm" variante="fantasma" onClick={() => { setEditor(null); setSugerir(false); limpiar(); ayuda.current?.focus() }}>Limpiar filtros</Button>
    </div> : null}
    {problemas.length ? <p role="status" className="text-sm text-warning-strong">{problemas.join(' ')} Edita o quita el filtro para ajustar la consulta.</p> : null}
  </section>
}
