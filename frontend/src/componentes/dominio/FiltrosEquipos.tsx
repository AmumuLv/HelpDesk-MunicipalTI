import { useId, useState, type ReactNode } from 'react'
import {
  Building2,
  Check,
  ChevronDown,
  CircleAlert,
  Layers3,
  ListChecks,
  MapPin,
  Search,
  SlidersHorizontal,
  Sparkles,
  UserRound,
  X,
} from 'lucide-react'
import { useQuery } from '@tanstack/react-query'

import { api, consulta } from '../../api/cliente'
import { useActivos, useCatalogoEquipos, useConjuntos, useOficinas, useZonas } from '../../api/hooks'
import type { FiltrosActivos } from '../../api/tipos'
import { disponibilidadDe } from '../../dominio/estados'
import { etiquetasConjunto } from '../../dominio/identidadConjunto'
import { cn } from '../../lib/cn'
import '../../paginas/panel/Bandeja.css'
import { Button } from '../base/Button'
import { SearchInput } from '../base/Campo'
import { PopoverSimple } from '../base/Sobreposiciones'
import { AvatarTecnico } from './AvatarTecnico'
import { IconoTipoEquipo } from './IconoTipoEquipo'

type Opcion = { valor: string; etiqueta: string; detalle?: string }
type ResponsableOpcion = { id: string; nombre: string; tiene_foto?: boolean }
type Facetas = {
  responsables: ResponsableOpcion[]
  tipos: string[]
  estados: string[]
  propiedades: string[]
}

function normalizar(texto: string) {
  return texto
    .toLowerCase()
    .normalize('NFKD')
    .replace(/\p{Diacritic}/gu, '')
    .replace(/\bn\s*[.°ºo]+\s*(?=\d)/gu, 'n ')
    .replace(/\b0+(?=\d)/g, '')
    .replace(/\s+/g, ' ')
    .trim()
}

function sinRepetir(valores: string[]): Opcion[] {
  return [...new Set(valores)].filter(Boolean).map(valor => ({ valor, etiqueta: valor }))
}

function colorDotEstado(estado: string): string {
  const tono = disponibilidadDe(estado).tono
  if (tono === 'success') return '#10B981'
  if (tono === 'warning') return '#F59E0B'
  if (tono === 'destructive') return '#EF4444'
  if (tono === 'info') return '#0EA5E9'
  if (tono === 'ai') return '#8B5CF6'
  return '#64748B'
}

function etiquetaPropiedadFiltro(valor: string): string {
  return /^(institucional|propiedad de la municipalidad|municipalidad)$/i.test(valor.trim()) ? 'Propiedad MPC' : valor
}

function colorDeZona(indice?: number | null): string {
  return indice && indice >= 1 && indice <= 8 ? `var(--zona-${indice})` : 'var(--color-muted-foreground)'
}

const ALCANCE_CONJUNTO: Opcion[] = [
  { valor: 'agrupados', etiqueta: 'Solo en conjuntos' },
  { valor: 'independientes', etiqueta: 'Solo sin conjunto' },
]

export function FiltrosEquipos({
  filtros,
  texto,
  alTexto,
  aplicar,
  limpiar,
  agrupamiento,
}: {
  filtros: FiltrosActivos
  texto: string
  alTexto: (texto: string) => void
  aplicar: (cambios: Record<string, string>) => void
  limpiar: () => void
  agrupamiento: ReactNode
}) {
  const [masFiltrosAbierto, setMasFiltrosAbierto] = useState(false)
  const [sugerir, setSugerir] = useState(false)

  const [abiertoEstado, setAbiertoEstado] = useState(false)
  const [abiertoTipo, setAbiertoTipo] = useState(false)
  const [buscarTipo, setBuscarTipo] = useState('')
  const [abiertoZona, setAbiertoZona] = useState(false)
  const [buscarZona, setBuscarZona] = useState('')
  const [abiertoOfi, setAbiertoOfi] = useState(false)
  const [buscarOfi, setBuscarOfi] = useState('')
  const [abiertoResp, setAbiertoResp] = useState(false)
  const [buscarResp, setBuscarResp] = useState('')
  const [abiertoConj, setAbiertoConj] = useState(false)
  const [buscarConj, setBuscarConj] = useState('')
  const idPanel = useId()

  const ubicacion = {
    zona_id: filtros.zona_id || undefined,
    oficina_id: filtros.oficina_id || undefined,
  }
  const zonas = useZonas()
  const oficinas = useOficinas()
  const catalogo = useCatalogoEquipos()

  const facetas = useQuery({
    queryKey: ['activos-opciones-filtros', ubicacion],
    queryFn: () => api.obtener<Facetas>(`/activos/opciones-filtros${consulta(ubicacion)}`),
    retry: false,
  })

  const conjuntos = useConjuntos({ resumen: true }, true)
  const hayContexto = Boolean(ubicacion.zona_id || ubicacion.oficina_id || filtros.responsable_id)
  const conjuntosCompatibles = useConjuntos(
    { resumen: true, ...ubicacion, responsable_id: filtros.responsable_id || undefined },
    hayContexto,
  )
  const fuenteConjuntos = hayContexto ? conjuntosCompatibles : conjuntos
  const etiquetas = etiquetasConjunto(conjuntos.data?.items ?? fuenteConjuntos.data?.items ?? [])
  const idsCompatibles = new Set((fuenteConjuntos.data?.items ?? []).map(item => item.id))
  const listaConjuntos = etiquetas.filter(item => idsCompatibles.has(item.valor))

  const textoConsulta = filtros.texto ?? ''
  const mostrarSugerencias = sugerir && textoConsulta.length > 2 && texto.trim() === textoConsulta
  const sugerencias = useActivos({ ...filtros, pagina: 1, por_pagina: 6 }, mostrarSugerencias, false)
  const exacto = useActivos({ activo_id: filtros.activo_id, por_pagina: 1 }, Boolean(filtros.activo_id), false)

  const opcionesZona = (zonas.data?.items ?? []).map(z => ({ valor: z.id, etiqueta: z.nombre, colorIndice: z.color_indice }))
  const colorPorZonaId = new Map((zonas.data?.items ?? []).map(z => [z.id, z.color_indice]))
  const opcionesOficina = (oficinas.data?.items ?? [])
    .filter(o => !filtros.zona_id || o.zona_id === filtros.zona_id)
    .map(o => ({
      valor: o.id,
      etiqueta: o.nombre,
      detalle: !filtros.zona_id ? (o.zona_nombre || undefined) : undefined,
      zonaColor: o.zona_id ? colorPorZonaId.get(o.zona_id) : undefined,
    }))
  const responsablesLista: ResponsableOpcion[] = facetas.data?.responsables ?? []
  const opcionesResponsable: Opcion[] = responsablesLista.map(p => ({ valor: p.id, etiqueta: p.nombre }))
  const opcionesTipo: Opcion[] = sinRepetir([
    ...(catalogo.data?.tipos_dispositivo ?? []).map(t => t.valor),
    ...(facetas.data?.tipos ?? []),
  ])
  const opcionesEstado: Opcion[] = sinRepetir([
    ...(catalogo.data?.estados_activo ?? []).map(e => e.valor),
    ...(facetas.data?.estados ?? []),
  ])
  const opcionesPropiedad: Opcion[] = sinRepetir(facetas.data?.propiedades ?? [])
  const opcionesConjunto: Opcion[] = [...ALCANCE_CONJUNTO, ...listaConjuntos]

  const valorConjuntoActual = filtros.conjunto_id || filtros.alcance_conjunto || ''
  const oficinaActiva = oficinas.data?.items.find(o => o.id === filtros.oficina_id)
  const zonaActiva = zonas.data?.items.find(z => z.id === filtros.zona_id)
  const responsableSeleccionado = responsablesLista.find(p => p.id === filtros.responsable_id)

  const conjuntosDetalle = (fuenteConjuntos.data?.items ?? []).map(c => ({
    id: c.id,
    nombre: c.nombre,
    usuario: c.responsable_nombre || '',
    oficina: c.oficina_nombre || 'Sin oficina',
  }))
  const conjuntoSeleccionado = conjuntosDetalle.find(c => c.id === filtros.conjunto_id)

  const tiposFiltrados = buscarTipo.trim()
    ? opcionesTipo.filter(o => normalizar(o.etiqueta).includes(normalizar(buscarTipo)))
    : opcionesTipo
  const zonasFiltradas = buscarZona.trim()
    ? opcionesZona.filter(o => normalizar(o.etiqueta).includes(normalizar(buscarZona)))
    : opcionesZona
  const oficinasFiltradas = buscarOfi.trim()
    ? opcionesOficina.filter(o => normalizar(`${o.etiqueta} ${o.detalle ?? ''}`).includes(normalizar(buscarOfi)))
    : opcionesOficina
  const responsablesFiltrados = buscarResp.trim()
    ? responsablesLista.filter(p => normalizar(p.nombre).includes(normalizar(buscarResp)))
    : responsablesLista
  const conjuntosFiltrados = buscarConj.trim()
    ? conjuntosDetalle.filter(c => normalizar(`${c.usuario} ${c.oficina} ${c.nombre}`).includes(normalizar(buscarConj)))
    : conjuntosDetalle

  const activosAvanzados = [
    Boolean(filtros.solo_uso_comun),
    Boolean(filtros.responsables_pendientes),
    Boolean(filtros.solo_faltantes),
    Boolean(filtros.solo_opciones_avanzadas),
    Boolean(filtros.propiedad),
  ].filter(Boolean).length

  const equipoExacto = exacto.data?.items[0]

  const chips: Array<{ clave: string; etiqueta: string; valor: string; limpiarCambio: Record<string, string> }> = []
  if (texto.trim()) chips.push({ clave: 'texto', etiqueta: 'Búsqueda', valor: texto.trim(), limpiarCambio: { texto: '' } })
  if (filtros.activo_id) {
    chips.push({
      clave: 'activo_id',
      etiqueta: 'Equipo exacto',
      valor: equipoExacto?.nombre_equipo || equipoExacto?.codigo_patrimonial || filtros.activo_id,
      limpiarCambio: { activo_id: '' },
    })
  }
  if (filtros.estado) chips.push({ clave: 'estado', etiqueta: 'Estado', valor: filtros.estado, limpiarCambio: { estado: '' } })
  if (filtros.tipo) chips.push({ clave: 'tipo', etiqueta: 'Tipo', valor: filtros.tipo, limpiarCambio: { tipo: '' } })
  if (filtros.zona_id) chips.push({ clave: 'zona_id', etiqueta: 'Zona', valor: zonaActiva?.nombre || filtros.zona_id, limpiarCambio: { zona_id: '' } })
  if (filtros.oficina_id) chips.push({ clave: 'oficina_id', etiqueta: 'Oficina', valor: oficinaActiva?.nombre || filtros.oficina_id, limpiarCambio: { oficina_id: '' } })
  if (filtros.responsable_id) {
    chips.push({
      clave: 'responsable_id',
      etiqueta: 'Responsable',
      valor: responsableSeleccionado?.nombre || filtros.responsable_id,
      limpiarCambio: { responsable_id: '' },
    })
  }
  if (valorConjuntoActual) {
    const etConjunto = opcionesConjunto.find(c => c.valor === valorConjuntoActual)?.etiqueta.split(' · ')[0] ?? valorConjuntoActual
    chips.push({ clave: 'conjunto', etiqueta: 'Conjunto', valor: etConjunto, limpiarCambio: { conjunto_id: '', alcance_conjunto: '' } })
  }
  if (filtros.solo_uso_comun) chips.push({ clave: 'solo_uso_comun', etiqueta: 'Asignación', valor: 'Compartidos de oficina', limpiarCambio: { solo_uso_comun: '' } })
  if (filtros.responsables_pendientes) chips.push({ clave: 'responsables_pendientes', etiqueta: 'Responsable Excel', valor: 'Sin cuenta vinculada', limpiarCambio: { responsables_pendientes: '' } })
  if (filtros.propiedad) chips.push({ clave: 'propiedad', etiqueta: 'Propiedad', valor: etiquetaPropiedadFiltro(filtros.propiedad), limpiarCambio: { propiedad: '' } })
  if (filtros.solo_faltantes) chips.push({ clave: 'solo_faltantes', etiqueta: 'Datos', valor: 'Incompletos', limpiarCambio: { solo_faltantes: '' } })
  if (filtros.solo_opciones_avanzadas) chips.push({ clave: 'solo_opciones_avanzadas', etiqueta: 'Opciones', valor: 'Avanzadas', limpiarCambio: { solo_opciones_avanzadas: '' } })

  const oficinaIncompatible = Boolean(filtros.oficina_id && filtros.zona_id && oficinas.isSuccess && !opcionesOficina.some(o => o.valor === filtros.oficina_id))
  const conjuntoIncompatible = Boolean(filtros.conjunto_id && fuenteConjuntos.isSuccess && !idsCompatibles.has(filtros.conjunto_id))
  const responsableIncompatible = Boolean(filtros.responsable_id && facetas.isSuccess && !opcionesResponsable.some(o => o.valor === filtros.responsable_id))
  const asignacionIncompatible = Boolean(filtros.solo_uso_comun && (filtros.responsable_id || filtros.responsables_pendientes))
  const problemas = [
    oficinaIncompatible ? 'La oficina no corresponde a la zona elegida.' : '',
    conjuntoIncompatible ? 'El conjunto no coincide con la ubicación o el responsable elegidos.' : '',
    responsableIncompatible ? 'El responsable no tiene equipos en esta ubicación.' : '',
    asignacionIncompatible ? 'El uso compartido es incompatible con un responsable asignado o pendiente de vincular.' : '',
  ].filter(Boolean)

  const gruposTexto = listaConjuntos
    .filter(o => normalizar(o.etiqueta).includes(normalizar(textoConsulta)))
    .slice(0, 6)

  function cambiarZona(nuevaZona: string) {
    const oficinaSigueValida = !nuevaZona || !filtros.oficina_id || oficinas.data?.items.some(o => o.id === filtros.oficina_id && o.zona_id === nuevaZona)
    aplicar({
      zona_id: nuevaZona,
      ...(oficinaSigueValida ? {} : { oficina_id: '' }),
    })
  }

  function cambiarConjunto(valor: string) {
    if (!valor) aplicar({ conjunto_id: '', alcance_conjunto: '' })
    else if (ALCANCE_CONJUNTO.some(o => o.valor === valor)) aplicar({ conjunto_id: '', alcance_conjunto: valor })
    else aplicar({ conjunto_id: valor, alcance_conjunto: '' })
  }

  return (
    <section
      aria-label="Búsqueda y filtros de equipos"
      className="space-y-3 rounded-[var(--radius-panel)] border border-border bg-surface p-3.5 shadow-xs dark:border-slate-700/80 dark:bg-[#0F172A]"
    >
      {/* ══ FILA 1: BUSCADOR + MÁS FILTROS + AGRUPAR POR ══ */}
      <div className="flex flex-wrap items-end gap-2.5">
        <div
          className="relative min-w-56 flex-1"
          onFocus={() => setSugerir(true)}
          onBlur={evento => {
            if (!evento.currentTarget.contains(evento.relatedTarget)) setSugerir(false)
          }}
          onKeyDown={evento => {
            if (evento.key === 'Escape') {
              evento.stopPropagation()
              setSugerir(false)
            }
          }}
        >
          <SearchInput
            etiqueta="Buscar equipos"
            valor={texto}
            alCambiar={valor => {
              setSugerir(true)
              alTexto(valor)
            }}
            placeholder="Código, nombre, conjunto, marca, IP, MAC o responsable…"
          />
          {mostrarSugerencias ? (
            <div
              aria-label="Coincidencias de equipos"
              className="absolute inset-x-0 z-30 mt-1 max-h-72 space-y-0.5 overflow-y-auto rounded-[var(--radius-panel)] border border-border bg-surface p-1.5 shadow-popover"
            >
              {gruposTexto.map(o => (
                <button
                  key={o.valor}
                  type="button"
                  onClick={() => {
                    aplicar({ conjunto_id: o.valor, alcance_conjunto: '', texto: '', activo_id: '' })
                    setSugerir(false)
                  }}
                  className="flex w-full items-center gap-2.5 rounded-[var(--radius-control)] px-2.5 py-2 text-left text-xs transition-colors hover:bg-primary-soft/60"
                >
                  <span className="grid size-7 shrink-0 place-items-center rounded-lg bg-primary-soft text-primary-strong">
                    <Layers3 size={14} aria-hidden />
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate font-semibold text-foreground">{o.etiqueta}</span>
                    <span className="text-[11px] text-muted-foreground">Conjunto de equipos</span>
                  </span>
                </button>
              ))}
              {(sugerencias.data?.items ?? []).map(e => (
                <button
                  key={e.id}
                  type="button"
                  onClick={() => {
                    aplicar({ activo_id: e.id, texto: '' })
                    setSugerir(false)
                  }}
                  className="flex w-full items-center gap-2.5 rounded-[var(--radius-control)] px-2.5 py-2 text-left text-xs transition-colors hover:bg-primary-soft/60"
                >
                  <IconoTipoEquipo tipo={e.tipo} tamano={16} conFondo />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate font-semibold text-foreground">
                      {e.nombre_equipo || e.tipo || 'Equipo'}
                    </span>
                    <span className="block truncate text-[11px] text-muted-foreground">
                      {[e.oficina_nombre, e.zona_nombre, e.responsable_nombre, e.codigo_patrimonial || e.id.slice(-6)]
                        .filter(Boolean)
                        .join(' · ')}
                    </span>
                  </span>
                </button>
              ))}
              {sugerencias.isFetching ? <p className="px-2.5 py-1.5 text-xs text-muted-foreground">Buscando equipos…</p> : null}
              {sugerencias.isError ? <p role="alert" className="px-2.5 py-1.5 text-xs text-destructive-strong">No se pudieron cargar las sugerencias.</p> : null}
              {sugerencias.isSuccess && !sugerencias.data.items.length && !gruposTexto.length ? (
                <p className="px-2.5 py-1.5 text-xs text-muted-foreground">Sin coincidencias rápidas.</p>
              ) : null}
            </div>
          ) : null}
        </div>

        <Button
          variante={masFiltrosAbierto || activosAvanzados > 0 ? 'primario' : 'secundario'}
          aria-expanded={masFiltrosAbierto}
          aria-controls={idPanel}
          icono={<SlidersHorizontal size={15} aria-hidden />}
          onClick={() => setMasFiltrosAbierto(prev => !prev)}
        >
          <span>Más filtros</span>
          {activosAvanzados > 0 ? (
            <span className="cifra ml-1 inline-flex size-5 items-center justify-center rounded-full bg-white/20 text-[11px] font-bold">
              {activosAvanzados}
            </span>
          ) : null}
        </Button>

        <div className="min-w-[10.5rem]">{agrupamiento}</div>
      </div>

      {/* ══ FILA 2: 6 POPOVERS COHERENTES CON ICONOS, COLORES Y BUSCADOR ══ */}
      <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3 xl:grid-cols-6">
        {/* 1. Estado */}
        <FiltroPopover
          etiqueta="Estado"
          abierto={abiertoEstado}
          alCambiar={setAbiertoEstado}
          ancho="w-60"
          activo={Boolean(filtros.estado)}
          contenidoDisparador={
            filtros.estado ? (
              <span className="flex min-w-0 items-center gap-2">
                <span className="size-2 shrink-0 rounded-full" style={{ backgroundColor: colorDotEstado(filtros.estado) }} aria-hidden />
                <span className="truncate font-medium text-foreground">{filtros.estado}</span>
              </span>
            ) : (
              <span className="truncate">Todos</span>
            )
          }
        >
          <div className="sin-barra max-h-64 space-y-0.5 overflow-y-auto">
            <OpcionFila
              elegido={!filtros.estado}
              alElegir={() => { aplicar({ estado: '' }); setAbiertoEstado(false) }}
            >
              <span>Todos los estados</span>
            </OpcionFila>
            {opcionesEstado.map(op => (
              <OpcionFila
                key={op.valor}
                elegido={filtros.estado === op.valor}
                alElegir={() => { aplicar({ estado: op.valor }); setAbiertoEstado(false) }}
              >
                <span className="flex min-w-0 items-center gap-2">
                  <span className="size-2.5 shrink-0 rounded-full" style={{ backgroundColor: colorDotEstado(op.valor) }} aria-hidden />
                  <span className="truncate">{op.etiqueta}</span>
                </span>
              </OpcionFila>
            ))}
          </div>
        </FiltroPopover>

        {/* 2. Tipo de equipo */}
        <FiltroPopover
          etiqueta="Tipo de equipo"
          abierto={abiertoTipo}
          alCambiar={e => { setAbiertoTipo(e); if (!e) setBuscarTipo('') }}
          ancho="w-64"
          activo={Boolean(filtros.tipo)}
          contenidoDisparador={
            filtros.tipo ? (
              <span className="flex min-w-0 items-center gap-2">
                <IconoTipoEquipo tipo={filtros.tipo} tamano={15} />
                <span className="truncate font-medium text-foreground">{filtros.tipo}</span>
              </span>
            ) : (
              <span className="truncate">Todos</span>
            )
          }
        >
          <div className="space-y-2">
            <BuscadorMini valor={buscarTipo} alCambiar={setBuscarTipo} placeholder="Buscar tipo…" />
            <div className="sin-barra max-h-60 space-y-0.5 overflow-y-auto">
              {!buscarTipo ? (
                <OpcionFila elegido={!filtros.tipo} alElegir={() => { aplicar({ tipo: '' }); setAbiertoTipo(false) }}>
                  <span>Todos los tipos</span>
                </OpcionFila>
              ) : null}
              {tiposFiltrados.map(op => (
                <OpcionFila
                  key={op.valor}
                  elegido={filtros.tipo === op.valor}
                  alElegir={() => { aplicar({ tipo: op.valor }); setAbiertoTipo(false) }}
                >
                  <span className="flex min-w-0 items-center gap-2">
                    <IconoTipoEquipo tipo={op.valor} tamano={15} />
                    <span className="truncate">{op.etiqueta}</span>
                  </span>
                </OpcionFila>
              ))}
              {tiposFiltrados.length === 0 ? <p className="px-2.5 py-2 text-xs text-muted-foreground">Sin coincidencias.</p> : null}
            </div>
          </div>
        </FiltroPopover>

        {/* 3. Zona (con color propio por zona) */}
        <FiltroPopover
          etiqueta="Zona"
          abierto={abiertoZona}
          alCambiar={e => { setAbiertoZona(e); if (!e) setBuscarZona('') }}
          ancho="w-64"
          activo={Boolean(filtros.zona_id)}
          contenidoDisparador={
            zonaActiva ? (
              <span className="flex min-w-0 items-center gap-2">
                <span
                  className="size-2.5 shrink-0 rounded-full"
                  style={{ backgroundColor: colorDeZona(zonaActiva.color_indice) }}
                  aria-hidden
                />
                <span className="truncate font-medium text-foreground">{zonaActiva.nombre}</span>
              </span>
            ) : (
              <span className="truncate">Todas</span>
            )
          }
        >
          <div className="space-y-2">
            <BuscadorMini valor={buscarZona} alCambiar={setBuscarZona} placeholder="Buscar zona…" />
            <div className="sin-barra max-h-60 space-y-0.5 overflow-y-auto">
              {!buscarZona ? (
                <OpcionFila elegido={!filtros.zona_id} alElegir={() => { cambiarZona(''); setAbiertoZona(false) }}>
                  <span>Todas las zonas</span>
                </OpcionFila>
              ) : null}
              {zonasFiltradas.map(op => {
                const color = colorDeZona(op.colorIndice)
                return (
                  <OpcionFila
                    key={op.valor}
                    elegido={filtros.zona_id === op.valor}
                    alElegir={() => { cambiarZona(op.valor); setAbiertoZona(false) }}
                  >
                    <span className="flex min-w-0 items-center gap-2">
                      <span
                        className="grid size-5 shrink-0 place-items-center rounded-full"
                        style={{ backgroundColor: `color-mix(in srgb, ${color} 22%, transparent)`, color }}
                        aria-hidden
                      >
                        <MapPin size={11} />
                      </span>
                      <span className="truncate">{op.etiqueta}</span>
                    </span>
                  </OpcionFila>
                )
              })}
              {zonasFiltradas.length === 0 ? <p className="px-2.5 py-2 text-xs text-muted-foreground">Sin coincidencias.</p> : null}
            </div>
          </div>
        </FiltroPopover>

        {/* 4. Oficina */}
        <FiltroPopover
          etiqueta="Oficina"
          abierto={abiertoOfi}
          alCambiar={e => { setAbiertoOfi(e); if (!e) setBuscarOfi('') }}
          ancho="w-72"
          activo={Boolean(filtros.oficina_id)}
          contenidoDisparador={
            oficinaActiva ? (
              <span className="flex min-w-0 items-center gap-1.5">
                <Building2 size={14} className="shrink-0 text-primary" aria-hidden />
                <span className="truncate font-medium text-foreground">{oficinaActiva.nombre}</span>
              </span>
            ) : (
              <span className="truncate">Todas</span>
            )
          }
        >
          <div className="space-y-2">
            <BuscadorMini valor={buscarOfi} alCambiar={setBuscarOfi} placeholder="Buscar oficina o zona…" />
            <div className="sin-barra max-h-60 space-y-0.5 overflow-y-auto">
              {!buscarOfi ? (
                <OpcionFila elegido={!filtros.oficina_id} alElegir={() => { aplicar({ oficina_id: '' }); setAbiertoOfi(false) }}>
                  <span>Todas las oficinas</span>
                </OpcionFila>
              ) : null}
              {oficinasFiltradas.map(op => {
                const colorZ = colorDeZona(op.zonaColor)
                return (
                  <OpcionFila
                    key={op.valor}
                    elegido={filtros.oficina_id === op.valor}
                    alElegir={() => { aplicar({ oficina_id: op.valor }); setAbiertoOfi(false) }}
                  >
                    <span className="flex min-w-0 items-start gap-2">
                      <Building2 size={13} className="mt-0.5 shrink-0 text-primary/80" aria-hidden />
                      <span className="min-w-0 flex-1">
                        <span className="block truncate font-semibold text-foreground">{op.etiqueta}</span>
                        {op.detalle ? (
                          <span
                            className="mt-0.5 inline-flex max-w-full items-center gap-1.5 rounded-full px-1.5 py-px text-[10px] font-semibold"
                            style={{
                              backgroundColor: `color-mix(in srgb, ${colorZ} 16%, transparent)`,
                              color: `color-mix(in srgb, ${colorZ} 55%, var(--color-foreground))`,
                            }}
                          >
                            <span className="size-1.5 shrink-0 rounded-full" style={{ backgroundColor: colorZ }} aria-hidden />
                            <span className="truncate">{op.detalle}</span>
                          </span>
                        ) : null}
                      </span>
                    </span>
                  </OpcionFila>
                )
              })}
              {oficinasFiltradas.length === 0 ? <p className="px-2.5 py-2 text-xs text-muted-foreground">Sin coincidencias.</p> : null}
            </div>
          </div>
        </FiltroPopover>

        {/* 5. Responsable (con foto de perfil) */}
        <FiltroPopover
          etiqueta="Responsable"
          abierto={abiertoResp}
          alCambiar={e => { setAbiertoResp(e); if (!e) setBuscarResp('') }}
          ancho="w-72"
          activo={Boolean(responsableSeleccionado)}
          contenidoDisparador={
            responsableSeleccionado ? (
              <span className="flex min-w-0 items-center gap-2">
                <AvatarTecnico id={responsableSeleccionado.id} nombre={responsableSeleccionado.nombre} tieneFoto={responsableSeleccionado.tiene_foto} tamano="sm" />
                <span className="truncate font-medium text-foreground">{responsableSeleccionado.nombre}</span>
              </span>
            ) : (
              <span className="truncate">Todos</span>
            )
          }
        >
          <div className="space-y-2">
            <BuscadorMini valor={buscarResp} alCambiar={setBuscarResp} placeholder="Buscar responsable…" />
            <div className="sin-barra max-h-60 space-y-0.5 overflow-y-auto">
              {!buscarResp ? (
                <OpcionFila elegido={!filtros.responsable_id} alElegir={() => { aplicar({ responsable_id: '' }); setAbiertoResp(false) }}>
                  <span>Todos los responsables</span>
                </OpcionFila>
              ) : null}
              {responsablesFiltrados.map(persona => (
                <OpcionFila
                  key={persona.id}
                  elegido={filtros.responsable_id === persona.id}
                  alElegir={() => { aplicar({ responsable_id: persona.id }); setAbiertoResp(false) }}
                >
                  <span className="flex min-w-0 items-center gap-2">
                    <AvatarTecnico id={persona.id} nombre={persona.nombre} tieneFoto={persona.tiene_foto} tamano="sm" />
                    <span className="truncate">{persona.nombre}</span>
                  </span>
                </OpcionFila>
              ))}
              {responsablesFiltrados.length === 0 ? <p className="px-2.5 py-2 text-xs text-muted-foreground">Sin coincidencias.</p> : null}
            </div>
          </div>
        </FiltroPopover>

        {/* 6. Conjunto (primero usuario, luego oficina, con iconos) */}
        <FiltroPopover
          etiqueta="Conjunto"
          abierto={abiertoConj}
          alCambiar={e => { setAbiertoConj(e); if (!e) setBuscarConj('') }}
          ancho="w-80"
          alineacion="fin"
          activo={Boolean(valorConjuntoActual)}
          contenidoDisparador={
            valorConjuntoActual ? (
              <span className="flex min-w-0 items-center gap-1.5">
                <Layers3 size={14} className="shrink-0 text-primary" aria-hidden />
                <span className="truncate font-medium text-foreground">
                  {conjuntoSeleccionado
                    ? (conjuntoSeleccionado.usuario || conjuntoSeleccionado.nombre)
                    : (ALCANCE_CONJUNTO.find(c => c.valor === valorConjuntoActual)?.etiqueta ?? valorConjuntoActual)}
                </span>
              </span>
            ) : (
              <span className="truncate">Todos</span>
            )
          }
        >
          <div className="space-y-2.5">
            <div className="flex flex-wrap gap-1">
              {[{ valor: '', etiqueta: 'Todos' }, ...ALCANCE_CONJUNTO].map(item => {
                const activo = valorConjuntoActual === item.valor
                return (
                  <button
                    key={item.valor || 'todos'}
                    type="button"
                    onClick={() => { cambiarConjunto(item.valor); setAbiertoConj(false) }}
                    className={cn(
                      'rounded-full border px-2.5 py-0.5 text-[11px] font-semibold transition-colors',
                      activo
                        ? 'border-primary bg-primary-soft text-primary-strong'
                        : 'border-border bg-surface-2 text-muted-foreground hover:border-primary-borde hover:text-foreground',
                    )}
                  >
                    {item.etiqueta}
                  </button>
                )
              })}
            </div>
            <BuscadorMini valor={buscarConj} alCambiar={setBuscarConj} placeholder="Buscar usuario, oficina o conjunto…" />
            <div className="sin-barra max-h-56 space-y-0.5 overflow-y-auto">
              {conjuntosFiltrados.map(item => (
                <OpcionFila
                  key={item.id}
                  elegido={filtros.conjunto_id === item.id}
                  alElegir={() => { cambiarConjunto(item.id); setAbiertoConj(false) }}
                >
                  <span className="flex min-w-0 flex-col gap-0.5">
                    <span className="flex min-w-0 items-center justify-between gap-2">
                      <span className="flex min-w-0 items-center gap-1.5">
                        {item.usuario ? (
                          <UserRound size={12} className="shrink-0 text-primary" aria-hidden />
                        ) : (
                          <Layers3 size={12} className="shrink-0 text-cyan-600 dark:text-cyan-400" aria-hidden />
                        )}
                        <span className="truncate font-semibold text-foreground">
                          {item.usuario || 'Uso común'}
                        </span>
                      </span>
                      <span className="shrink-0 rounded-full bg-muted px-1.5 py-0.2 text-[10px] font-medium text-muted-foreground">
                        {item.nombre}
                      </span>
                    </span>
                    <span className="flex min-w-0 items-center gap-1.5 text-[11px] text-muted-foreground">
                      <Building2 size={11} className="shrink-0 opacity-75" aria-hidden />
                      <span className="truncate">{item.oficina}</span>
                    </span>
                  </span>
                </OpcionFila>
              ))}
              {conjuntosFiltrados.length === 0 ? <p className="px-2.5 py-2 text-xs text-muted-foreground">Sin conjuntos coincidentes.</p> : null}
            </div>
          </div>
        </FiltroPopover>
      </div>

      {/* ══ PANEL DESPLEGABLE DE MÁS FILTROS ══ */}
      {masFiltrosAbierto ? (
        <div
          id={idPanel}
          aria-label="Filtros avanzados de equipos"
          className="rounded-[var(--radius-panel)] border border-border bg-surface-2/80 p-3.5 dark:border-slate-700/80 dark:bg-[#0D1424]"
        >
          <div className="mb-3 flex items-center justify-between gap-2">
            <p className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-muted-foreground">
              <SlidersHorizontal size={13} className="text-primary" aria-hidden />
              <span>Filtros avanzados del inventario</span>
            </p>
            <button
              type="button"
              onClick={() => setMasFiltrosAbierto(false)}
              className="inline-flex size-7 items-center justify-center rounded-lg text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
              aria-label="Cerrar filtros avanzados"
            >
              <X size={15} aria-hidden />
            </button>
          </div>

          <div className="grid gap-3 md:grid-cols-2">
            <div className="space-y-2.5 rounded-[var(--radius-control)] border border-border bg-surface p-3 dark:border-slate-700/70 dark:bg-[#141F33]">
              <h3 className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-muted-foreground">
                <UserRound size={13} className="text-primary" aria-hidden />
                <span>Asignación y propiedad</span>
              </h3>
              <div className="space-y-2">
                <TarjetaFiltroAvanzado
                  activo={Boolean(filtros.solo_uso_comun)}
                  icono={<Building2 size={14} aria-hidden />}
                  titulo="Equipos compartidos de oficina"
                  descripcion="Sin un único responsable; los usa toda el área (impresoras, routers, PCs comunes)."
                  alAlternar={() => aplicar({ solo_uso_comun: filtros.solo_uso_comun ? '' : '1' })}
                />
                <TarjetaFiltroAvanzado
                  activo={Boolean(filtros.responsables_pendientes)}
                  icono={<UserRound size={14} aria-hidden />}
                  titulo="Responsable solo en Excel"
                  descripcion="Tienen nombre importado del Excel, pero aún no están enlazados a una cuenta."
                  alAlternar={() => aplicar({ responsables_pendientes: filtros.responsables_pendientes ? '' : '1' })}
                />
              </div>
              {opcionesPropiedad.length > 0 ? (
                <div className="space-y-1.5 border-t border-border/70 pt-2.5">
                  <span className="block text-[11px] font-semibold text-muted-foreground">Propiedad del equipo</span>
                  <div className="flex flex-wrap gap-1.5">
                    {opcionesPropiedad.map(prop => (
                      <PillFiltro
                        key={prop.valor}
                        activo={filtros.propiedad === prop.valor}
                        icono={prop.etiqueta.toLowerCase().includes('personal') ? <UserRound size={12} aria-hidden /> : <Building2 size={12} aria-hidden />}
                        etiqueta={etiquetaPropiedadFiltro(prop.etiqueta)}
                        alAlternar={() => aplicar({ propiedad: filtros.propiedad === prop.valor ? '' : prop.valor })}
                      />
                    ))}
                  </div>
                </div>
              ) : null}
            </div>

            <div className="space-y-2.5 rounded-[var(--radius-control)] border border-border bg-surface p-3 dark:border-slate-700/70 dark:bg-[#141F33]">
              <h3 className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-muted-foreground">
                <ListChecks size={13} className="text-cyan-600 dark:text-cyan-400" aria-hidden />
                <span>Calidad de registro y datos técnicos</span>
              </h3>
              <div className="space-y-2">
                <TarjetaFiltroAvanzado
                  activo={Boolean(filtros.solo_faltantes)}
                  icono={<ListChecks size={14} aria-hidden />}
                  titulo="Con datos incompletos"
                  descripcion="Les falta código patrimonial, marca, modelo u otro dato clave para el inventario."
                  alAlternar={() => aplicar({ solo_faltantes: filtros.solo_faltantes ? '' : '1' })}
                />
                <TarjetaFiltroAvanzado
                  activo={Boolean(filtros.solo_opciones_avanzadas)}
                  icono={<Sparkles size={14} aria-hidden />}
                  titulo="Con ficha técnica avanzada"
                  descripcion="Equipos que tienen registrados campos técnicos extra (IP, MAC o especificaciones)."
                  alAlternar={() => aplicar({ solo_opciones_avanzadas: filtros.solo_opciones_avanzadas ? '' : '1' })}
                />
              </div>
            </div>
          </div>
        </div>
      ) : null}

      {/* ══ FILA 3: CHIPS DE FILTROS ACTIVOS + LIMPIAR ══ */}
      {chips.length > 0 ? (
        <div aria-label="Filtros activos" className="flex flex-wrap items-center gap-1.5 border-t border-border/70 pt-2.5">
          <span className="text-[11px] font-semibold text-muted-foreground">Activos:</span>
          {chips.map(chip => (
            <span
              key={chip.clave}
              className="inline-flex max-w-full items-center gap-1 rounded-full border border-primary-borde bg-primary-soft py-0.5 pr-1 pl-2.5 text-xs font-semibold text-primary-strong"
            >
              <span className="font-medium text-muted-foreground">{chip.etiqueta}:</span>
              <span className="truncate">{chip.valor}</span>
              <button
                type="button"
                aria-label={`Quitar filtro ${chip.etiqueta}`}
                onClick={() => (chip.clave === 'texto' ? alTexto('') : aplicar(chip.limpiarCambio))}
                className="inline-flex size-4 shrink-0 items-center justify-center rounded-full text-primary-strong transition-colors hover:bg-primary hover:text-white"
              >
                <X size={11} aria-hidden />
              </button>
            </span>
          ))}
          <button
            type="button"
            onClick={() => {
              setMasFiltrosAbierto(false)
              setSugerir(false)
              limpiar()
            }}
            className="ml-auto text-xs font-semibold text-primary-strong hover:underline"
          >
            Limpiar filtros
          </button>
        </div>
      ) : null}

      {problemas.length > 0 ? (
        <p
          role="status"
          className="flex items-start gap-2 rounded-[var(--radius-control)] border border-warning-borde bg-warning-soft px-3 py-2 text-xs font-medium text-warning-strong"
        >
          <CircleAlert size={15} className="mt-0.5 shrink-0" aria-hidden />
          <span>{problemas.join(' ')} Ajusta o quita alguno de los filtros para ver resultados.</span>
        </p>
      ) : null}
    </section>
  )
}

function FiltroPopover({
  etiqueta,
  abierto,
  alCambiar,
  ancho,
  alineacion,
  activo,
  contenidoDisparador,
  children,
}: {
  etiqueta: string
  abierto: boolean
  alCambiar: (abierto: boolean) => void
  ancho: string
  alineacion?: 'inicio' | 'centro' | 'fin'
  activo: boolean
  contenidoDisparador: ReactNode
  children: ReactNode
}) {
  return (
    <div className="flex min-w-0 flex-col gap-1.5">
      <span className="text-sm font-semibold text-foreground">{etiqueta}</span>
      <PopoverSimple
        abierto={abierto}
        alCambiar={alCambiar}
        ancho={ancho}
        alineado={alineacion === 'fin' ? 'end' : alineacion === 'centro' ? 'center' : 'start'}
        disparador={
          <button
            type="button"
            className={cn(
              'flex h-[var(--spacing-control)] w-full min-w-0 items-center justify-between gap-2 rounded-[var(--radius-control)] border bg-surface px-2.5 text-left text-sm transition-colors hover:border-primary-borde focus:border-primary focus:outline-none',
              activo ? 'border-primary/60 text-foreground' : 'border-input text-muted-foreground',
            )}
          >
            <span className="min-w-0 flex-1 truncate">{contenidoDisparador}</span>
            <ChevronDown size={15} className="shrink-0 text-muted-foreground" aria-hidden />
          </button>
        }
        contenido={children}
      />
    </div>
  )
}

function BuscadorMini({ valor, alCambiar, placeholder }: { valor: string; alCambiar: (v: string) => void; placeholder: string }) {
  return (
    <div className="relative">
      <Search size={14} className="pointer-events-none absolute top-1/2 left-2.5 -translate-y-1/2 text-muted-foreground" aria-hidden />
      <input
        type="text"
        value={valor}
        onChange={e => alCambiar(e.target.value)}
        placeholder={placeholder}
        className="h-8 w-full rounded-[var(--radius-control)] border border-input bg-surface-2 pr-7 pl-8 text-xs text-foreground placeholder:text-muted-foreground focus:border-primary focus:outline-none"
      />
      {valor ? (
        <button
          type="button"
          onClick={() => alCambiar('')}
          aria-label="Limpiar búsqueda"
          className="absolute top-1/2 right-1.5 -translate-y-1/2 rounded p-0.5 text-muted-foreground hover:bg-muted"
        >
          <X size={12} aria-hidden />
        </button>
      ) : null}
    </div>
  )
}

function OpcionFila({ elegido, alElegir, children }: { elegido: boolean; alElegir: () => void; children: ReactNode }) {
  return (
    <button
      type="button"
      onClick={alElegir}
      className={cn(
        'flex w-full items-center justify-between gap-2 rounded-[var(--radius-control)] px-2.5 py-1.5 text-left text-xs transition-colors',
        elegido ? 'bg-primary-soft font-semibold text-primary-strong' : 'text-foreground hover:bg-muted',
      )}
    >
      <span className="min-w-0 flex-1">{children}</span>
      {elegido ? <Check size={13} className="shrink-0" aria-hidden /> : null}
    </button>
  )
}

function TarjetaFiltroAvanzado({
  activo,
  icono,
  titulo,
  descripcion,
  alAlternar,
}: {
  activo: boolean
  icono: ReactNode
  titulo: string
  descripcion: string
  alAlternar: () => void
}) {
  return (
    <button
      type="button"
      aria-pressed={activo}
      onClick={alAlternar}
      className={cn(
        'flex w-full items-start gap-2.5 rounded-[var(--radius-control)] border p-2.5 text-left transition-all',
        activo
          ? 'border-primary bg-primary-soft ring-1 ring-primary/40'
          : 'border-border bg-surface-2/50 hover:border-primary-borde hover:bg-primary-soft/35 dark:border-slate-700/70 dark:bg-[#1A2842]/70',
      )}
    >
      <span
        className={cn(
          'grid size-7 shrink-0 place-items-center rounded-lg transition-colors',
          activo ? 'bg-primary text-white' : 'bg-muted text-muted-foreground',
        )}
      >
        {activo ? <Check size={14} strokeWidth={2.8} aria-hidden /> : icono}
      </span>
      <span className="min-w-0 flex-1">
        <span className={cn('block text-xs font-bold', activo ? 'text-primary-strong' : 'text-foreground')}>{titulo}</span>
        <span className="mt-0.5 block text-[11px] leading-snug text-muted-foreground">{descripcion}</span>
      </span>
    </button>
  )
}

function PillFiltro({
  activo,
  icono,
  etiqueta,
  alAlternar,
}: {
  activo: boolean
  icono?: ReactNode
  etiqueta: string
  alAlternar: () => void
}) {
  return (
    <button
      type="button"
      aria-pressed={activo}
      onClick={alAlternar}
      className={cn(
        'inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-semibold transition-colors',
        activo
          ? 'border-primary bg-primary-soft text-primary-strong ring-1 ring-primary/40'
          : 'border-border bg-surface-2/60 text-foreground hover:border-primary-borde hover:bg-primary-soft/40 dark:border-slate-600/60 dark:bg-[#1A2842]',
      )}
    >
      {activo ? <Check size={12} strokeWidth={2.8} aria-hidden /> : icono}
      <span>{etiqueta}</span>
    </button>
  )
}
