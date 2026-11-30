import { LimpiarRegistros } from '../../componentes/dominio/LimpiarRegistros'
import {
  BuscadorMini,
  FiltroRicoPopover,
  OpcionFila,
  SelectorEstadoTicketRico,
  SelectorOficinaRico,
  SelectorPeriodoRico,
  SelectorPrioridadRico,
  SelectorResponsableRico,
  SelectorTecnicoRico,
  SelectorZonaRico,
} from '../../componentes/dominio/FiltrosRicos'
import {
  BarChart3,
  Building2,
  Calendar,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Clock3,
  Download,
  FileSpreadsheet,
  FileText,
  Filter,
  MapPin,
  Monitor,
  RefreshCw,
  ShieldCheck,
  SlidersHorizontal,
  Table2,
  Tag,
  Ticket,
  User,
  Wrench,
  X,
} from 'lucide-react'
import type { LucideIcon } from 'lucide-react'
import { useEffect, useMemo, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { api } from '../../api/cliente'
import { descargarDeLaApi, nombreDeArchivo } from '../../api/descarga'
import type { Conjunto } from '../../api/tipos'
import { useCategoriasTicket, useConjuntos, useExportaciones, useOficinas, useTecnicos, useUsuarios, useZonas } from '../../api/hooks'
import { Button } from '../../componentes/base/Button'
import { Input } from '../../componentes/base/Campo'
import { EmptyState, ErrorState, NoPermission, Nota, PageHeader, Panel, SkeletonPanel } from '../../componentes/base/Estructura'
import { ESTADOS, PRIORIDADES } from '../../dominio/estados'
import { fechaHora, fechaNumerica, hoy, sumarDias, tamano } from '../../dominio/formato'
import { useAvisos } from '../../estado/useAvisos'
import { useSesion } from '../../estado/useSesion'

type ConfigReporte = {
  valor: string
  etiqueta: string
  resumenCorto: string
  detalle: string
  incluye: string[]
  Icono: LucideIcon
  tono: 'azul' | 'indigo' | 'teal' | 'violeta' | 'ambar'
}

const REPORTES: ConfigReporte[] = [
  {
    valor: 'tickets',
    etiqueta: 'Tickets del periodo',
    resumenCorto: 'Listado de casos, estados y tiempos',
    detalle: 'Revisa qué se reportó, quién atendió cada ticket y cuánto tardó su resolución en las fechas elegidas.',
    incluye: ['Casos abiertos y finalizados con prioridad y SLA', 'Persona, equipo afectado y ubicación', 'Técnico asignado, fechas y tiempo de resolución'],
    Icono: Ticket,
    tono: 'azul',
  },
  {
    valor: 'analitica',
    etiqueta: 'Resumen de atención',
    resumenCorto: 'Indicadores, SLA, causas y satisfacción',
    detalle: 'Ideal para presentar resultados de gestión: volumen, tiempos promedio, cumplimiento de plazos y comparación con el periodo anterior.',
    incluye: ['Cuatro indicadores ejecutivos principales', 'Ranking de oficinas, zonas y causas frecuentes', 'Desempeño del equipo TI y cumplimiento de plazos'],
    Icono: BarChart3,
    tono: 'indigo',
  },
  {
    valor: 'carga_equipo',
    etiqueta: 'Carga del equipo TI',
    resumenCorto: 'Casos por técnico y disponibilidad',
    detalle: 'Agrupa los casos creados en el periodo por el técnico asignado actualmente junto con sus pendientes reales de todo el historial.',
    incluye: ['Casos asignados y finalizados por técnico', 'Carga pendiente actual acumulada', 'Disponibilidad y velocidad de cierre'],
    Icono: Wrench,
    tono: 'teal',
  },
  {
    valor: 'inventario',
    etiqueta: 'Inventario por zona',
    resumenCorto: 'Foto actual de equipos y responsables',
    detalle: 'Muestra los equipos registrados al día de hoy, su ubicación y quién los tiene a cargo. No requiere seleccionar fechas.',
    incluye: ['Equipos, marcas, modelos y código patrimonial', 'Responsable asignado o uso compartido', 'Excel en hojas por zona · PDF ordenado por zona'],
    Icono: Monitor,
    tono: 'violeta',
  },
  {
    valor: 'auditoria',
    etiqueta: 'Movimientos importantes',
    resumenCorto: 'Auditoría de cambios y seguridad',
    detalle: 'Registro cronológico de quién realizó cada cambio en cuentas, permisos, inventario, tickets y alertas de seguridad.',
    incluye: ['Fecha exacta, usuario responsable y rol', 'Acción ejecutada y registro afectado', 'Resultado y descripción legible del cambio'],
    Icono: ShieldCheck,
    tono: 'ambar',
  },
]

const FORMATOS = [
  { valor: 'excel', etiqueta: 'Excel (.xlsx)', subtitulo: 'Para filtrar y analizar datos', badge: 'XLSX', Icono: FileSpreadsheet, tono: 'verde' as const },
  { valor: 'pdf', etiqueta: 'Informe PDF', subtitulo: 'Listo para imprimir o presentar', badge: 'PDF', Icono: FileText, tono: 'rojo' as const },
  { valor: 'csv', etiqueta: 'Tabla CSV', subtitulo: 'Compatible con otros sistemas', badge: 'CSV', Icono: Table2, tono: 'azul' as const },
]

const ESTADOS_RAPIDOS = [
  { valor: '', etiqueta: 'Todos' },
  { valor: 'abiertos', etiqueta: 'Solo abiertos' },
  { valor: 'nuevo', etiqueta: 'Nuevos' },
  { valor: 'en_progreso', etiqueta: 'En progreso' },
  { valor: 'en_espera', etiqueta: 'En espera' },
  { valor: 'cerrado', etiqueta: 'Cerrados' },
]

const OPCIONES_FECHA_TICKET = [
  { valor: 'creacion', etiqueta: 'Fecha de creación' },
  { valor: 'cierre', etiqueta: 'Fecha de cierre' },
] as const

const NOMBRES_ADICIONALES: Record<string, string> = {
  ticket_individual: 'Ficha de ticket',
  equipo: 'Ficha de equipo',
  pendientes_calidad: 'Datos pendientes de inventario',
  campana: 'Verificación de inventario',
}

const TONO_CARD: Record<ConfigReporte['tono'], { activo: string; icono: string; check: string }> = {
  azul: {
    activo: 'border-blue-500 bg-blue-50/70 ring-2 ring-blue-500/20 dark:border-blue-400 dark:bg-blue-950/35',
    icono: 'bg-blue-100 text-blue-700 dark:bg-blue-900/50 dark:text-blue-300',
    check: 'bg-blue-600 text-white',
  },
  indigo: {
    activo: 'border-indigo-500 bg-indigo-50/70 ring-2 ring-indigo-500/20 dark:border-indigo-400 dark:bg-indigo-950/35',
    icono: 'bg-indigo-100 text-indigo-700 dark:bg-indigo-900/50 dark:text-indigo-300',
    check: 'bg-indigo-600 text-white',
  },
  teal: {
    activo: 'border-teal-500 bg-teal-50/70 ring-2 ring-teal-500/20 dark:border-teal-400 dark:bg-teal-950/35',
    icono: 'bg-teal-100 text-teal-700 dark:bg-teal-900/50 dark:text-teal-300',
    check: 'bg-teal-600 text-white',
  },
  violeta: {
    activo: 'border-violet-500 bg-violet-50/70 ring-2 ring-violet-500/20 dark:border-violet-400 dark:bg-violet-950/35',
    icono: 'bg-violet-100 text-violet-700 dark:bg-violet-900/50 dark:text-violet-300',
    check: 'bg-violet-600 text-white',
  },
  ambar: {
    activo: 'border-amber-500 bg-amber-50/70 ring-2 ring-amber-500/20 dark:border-amber-400 dark:bg-amber-950/35',
    icono: 'bg-amber-100 text-amber-700 dark:bg-amber-900/50 dark:text-amber-300',
    check: 'bg-amber-600 text-white',
  },
}

const TONO_FORMATO = {
  verde: {
    activo: 'border-emerald-500 bg-emerald-50/80 ring-2 ring-emerald-500/20 dark:border-emerald-400 dark:bg-emerald-950/35',
    icono: 'bg-emerald-100 text-emerald-700 dark:bg-emerald-900/50 dark:text-emerald-300',
    badge: 'bg-emerald-100 text-emerald-800 dark:bg-emerald-900/50 dark:text-emerald-300',
  },
  rojo: {
    activo: 'border-rose-500 bg-rose-50/80 ring-2 ring-rose-500/20 dark:border-rose-400 dark:bg-rose-950/35',
    icono: 'bg-rose-100 text-rose-700 dark:bg-rose-900/50 dark:text-rose-300',
    badge: 'bg-rose-100 text-rose-800 dark:bg-rose-900/50 dark:text-rose-300',
  },
  azul: {
    activo: 'border-sky-500 bg-sky-50/80 ring-2 ring-sky-500/20 dark:border-sky-400 dark:bg-sky-950/35',
    icono: 'bg-sky-100 text-sky-700 dark:bg-sky-900/50 dark:text-sky-300',
    badge: 'bg-sky-100 text-sky-800 dark:bg-sky-900/50 dark:text-sky-300',
  },
}

function SelectorListaRico({
  etiqueta,
  valor,
  opciones,
  placeholder,
  placeholderBusqueda,
  Icono,
  disabled,
  alCambiar,
}: {
  etiqueta: string
  valor: string
  opciones: ReadonlyArray<{ valor: string; etiqueta: string }>
  placeholder: string
  placeholderBusqueda: string
  Icono: LucideIcon
  disabled?: boolean
  alCambiar: (valor: string) => void
}) {
  const [abierto, setAbierto] = useState(false)
  const [buscar, setBuscar] = useState('')
  const activa = opciones.find(o => o.valor === valor)
  const filtradas = buscar.trim()
    ? opciones.filter(o => o.etiqueta.toLowerCase().includes(buscar.trim().toLowerCase()))
    : opciones

  return (
    <div className={disabled ? 'pointer-events-none opacity-60' : undefined}>
      <FiltroRicoPopover
        etiqueta={etiqueta}
        abierto={abierto}
        alCambiar={e => { setAbierto(e); if (!e) setBuscar('') }}
        ancho="w-72"
        activo={Boolean(valor)}
        contenidoDisparador={
          activa ? (
            <span className="flex min-w-0 items-center gap-2">
              <Icono size={14} className="shrink-0 text-primary" aria-hidden />
              <span className="truncate font-medium text-foreground">{activa.etiqueta}</span>
            </span>
          ) : (
            <span className="truncate">{placeholder}</span>
          )
        }
      >
        <div className="space-y-2">
          {opciones.length > 5 ? <BuscadorMini valor={buscar} alCambiar={setBuscar} placeholder={placeholderBusqueda} /> : null}
          <div className="sin-barra max-h-60 space-y-0.5 overflow-y-auto">
            {!buscar ? (
              <OpcionFila elegido={!valor} alElegir={() => { alCambiar(''); setAbierto(false) }}>
                <span>{placeholder}</span>
              </OpcionFila>
            ) : null}
            {filtradas.map(op => (
              <OpcionFila key={op.valor} elegido={valor === op.valor} alElegir={() => { alCambiar(op.valor); setAbierto(false) }}>
                <span className="flex min-w-0 items-center gap-2">
                  <Icono size={13} className="shrink-0 text-muted-foreground" aria-hidden />
                  <span className="truncate">{op.etiqueta}</span>
                </span>
              </OpcionFila>
            ))}
            {filtradas.length === 0 ? <p className="px-2.5 py-2 text-xs text-muted-foreground">Sin coincidencias.</p> : null}
          </div>
        </div>
      </FiltroRicoPopover>
    </div>
  )
}

function SelectorConjuntoRico({
  valor,
  conjuntos,
  disabled,
  alCambiar,
}: {
  valor: string
  conjuntos: Conjunto[]
  disabled?: boolean
  alCambiar: (valor: string) => void
}) {
  const [abierto, setAbierto] = useState(false)
  const [buscar, setBuscar] = useState('')
  const activo = conjuntos.find(c => c.id === valor)

  const grupos = useMemo(() => {
    const q = buscar.trim().toLowerCase()
    const filtrados = q
      ? conjuntos.filter(c =>
        `${c.nombre} ${c.responsable_nombre || 'Uso compartido'} ${c.oficina_nombre || 'Sin oficina'}`
          .toLowerCase()
          .includes(q),
      )
      : conjuntos
    const mapa = new Map<string, Conjunto[]>()
    for (const item of filtrados) {
      const oficina = item.oficina_nombre || 'Sin oficina'
      const lista = mapa.get(oficina)
      if (lista) lista.push(item)
      else mapa.set(oficina, [item])
    }
    return Array.from(mapa.entries()).sort((a, b) => a[0].localeCompare(b[0], 'es'))
  }, [conjuntos, buscar])

  return (
    <div className={disabled ? 'pointer-events-none opacity-60' : undefined}>
      <FiltroRicoPopover
        etiqueta="Conjunto / PC"
        abierto={abierto}
        alCambiar={e => { setAbierto(e); if (!e) setBuscar('') }}
        ancho="w-80"
        activo={Boolean(valor)}
        contenidoDisparador={
          activo ? (
            <span className="flex min-w-0 items-center gap-2">
              <Monitor size={14} className="shrink-0 text-primary" aria-hidden />
              <span className="truncate font-medium text-foreground">
                {activo.nombre} · {activo.responsable_nombre || 'Uso compartido'}
              </span>
            </span>
          ) : (
            <span className="truncate">Todos los conjuntos</span>
          )
        }
      >
        <div className="space-y-2">
          {conjuntos.length > 4 ? (
            <BuscadorMini valor={buscar} alCambiar={setBuscar} placeholder="Buscar por PC, usuario u oficina…" />
          ) : null}
          <div className="sin-barra max-h-72 space-y-2 overflow-y-auto pr-0.5">
            {!buscar ? (
              <OpcionFila elegido={!valor} alElegir={() => { alCambiar(''); setAbierto(false) }}>
                <span>Todos los conjuntos</span>
              </OpcionFila>
            ) : null}
            {grupos.map(([oficina, items]) => (
              <div key={oficina} className="space-y-0.5">
                <div className="flex items-center justify-between gap-2 rounded-md bg-surface-2/80 px-2 py-1 text-[10.5px] font-bold uppercase tracking-wide text-muted-foreground">
                  <span className="flex min-w-0 items-center gap-1.5">
                    <Building2 size={11} className="shrink-0 text-primary" aria-hidden />
                    <span className="truncate">{oficina}</span>
                  </span>
                  <span className="shrink-0 rounded-full bg-surface px-1.5 py-0.2 text-[10px] font-bold text-foreground">
                    {items.length}
                  </span>
                </div>
                {items.map(c => (
                  <OpcionFila key={c.id} elegido={valor === c.id} alElegir={() => { alCambiar(c.id); setAbierto(false) }}>
                    <span className="flex min-w-0 items-start gap-2 py-0.5">
                      <Monitor size={14} className="mt-0.5 shrink-0 text-primary" aria-hidden />
                      <span className="min-w-0 flex-1">
                        <span className="flex items-center gap-1.5">
                          <span className="truncate font-semibold text-foreground">{c.nombre}</span>
                          {c.activo === false ? (
                            <span className="rounded bg-surface-2 px-1.5 py-0.2 text-[10px] font-medium text-muted-foreground">
                              Archivado
                            </span>
                          ) : null}
                        </span>
                        <span className="mt-0.5 flex items-center gap-1 text-[11px] text-muted-foreground">
                          <User size={11} className="shrink-0" aria-hidden />
                          <span className="truncate">{c.responsable_nombre || 'Uso compartido'}</span>
                        </span>
                      </span>
                    </span>
                  </OpcionFila>
                ))}
              </div>
            ))}
            {grupos.length === 0 ? <p className="px-2.5 py-2 text-xs text-muted-foreground">Sin coincidencias.</p> : null}
          </div>
        </div>
      </FiltroRicoPopover>
    </div>
  )
}

function rangoMes(mesAnterior = false): { desde: string; hasta: string } {
  const actual = hoy()
  const [anioStr, mesStr] = actual.split('-')
  const anio = Number(anioStr)
  const mes = Number(mesStr)
  if (!mesAnterior) {
    return { desde: `${anioStr}-${mesStr}-01`, hasta: actual }
  }
  const ultimoDiaPrev = new Date(anio, mes - 1, 0)
  const y = ultimoDiaPrev.getFullYear()
  const m = String(ultimoDiaPrev.getMonth() + 1).padStart(2, '0')
  const d = String(ultimoDiaPrev.getDate()).padStart(2, '0')
  return { desde: `${y}-${m}-01`, hasta: `${y}-${m}-${d}` }
}

export function Reportes() {
  const avisos = useAvisos()
  const sesion = useSesion()
  const [parametros, setParametros] = useSearchParams()
  const exportaciones = useExportaciones(sesion.puede('exportar'))
  const tipoInicial = parametros.get('tipo')
  const [tipo, setTipo] = useState(
    REPORTES.some(r => r.valor === tipoInicial && (r.valor !== 'auditoria' || sesion.esAdmin)) ? tipoInicial! : 'tickets',
  )
  const [formato, setFormato] = useState('excel')
  const [desde, setDesde] = useState(parametros.get('desde') || sumarDias(hoy(), -29))
  const [hasta, setHasta] = useState(parametros.get('hasta') || hoy())
  const [zonaId, setZonaId] = useState(parametros.get('zona_id') ?? '')
  const [oficinaId, setOficinaId] = useState(parametros.get('oficina_id') ?? '')
  const [usuarioId, setUsuarioId] = useState(parametros.get('usuario_id') ?? '')
  const [categoria, setCategoria] = useState(parametros.get('categoria') ?? '')
  const [prioridad, setPrioridad] = useState(parametros.get('prioridad') ?? '')
  const [conjuntoId, setConjuntoId] = useState(parametros.get('conjunto_id') ?? '')
  const [tecnicoId, setTecnicoId] = useState(
    parametros.get('tecnico_id') === 'sin_asignar' ? '__sin_asignar__' : (parametros.get('tecnico_id') ?? ''),
  )
  const [estado, setEstado] = useState(parametros.get('estado') ?? '')
  const [fechaPor, setFechaPor] = useState(parametros.get('fecha_por') === 'cierre' ? 'cierre' : 'creacion')
  const [conNotas, setConNotas] = useState(false)
  const [avanzadosAbiertos, setAvanzadosAbiertos] = useState(
    Boolean(
      parametros.get('categoria')
      || parametros.get('prioridad')
      || parametros.get('conjunto_id')
      || parametros.get('tecnico_id')
      || parametros.get('usuario_id')
      || parametros.get('fecha_por') === 'cierre',
    ),
  )
  const [pidiendo, setPidiendo] = useState(false)
  const [descargando, setDescargando] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)

  const filtraTickets = tipo === 'tickets' || tipo === 'analitica'
  const esInventario = tipo === 'inventario'
  const esAuditoria = tipo === 'auditoria'
  const soportaUsuario = (tipo === 'tickets' || esInventario || esAuditoria) && sesion.puede('usuarios.ver')

  const categorias = useCategoriasTicket(filtraTickets)
  const conjuntos = useConjuntos({ resumen: true, incluir_inactivos: true, zona_id: zonaId || undefined, oficina_id: oficinaId || undefined }, filtraTickets)
  const tecnicos = useTecnicos()
  const zonas = useZonas()
  const oficinas = useOficinas(zonaId ? { zona_id: zonaId } : {})
  const usuarios = useUsuarios({ por_pagina: 100 }, soportaUsuario)

  const listaZonas = useMemo(() => zonas.data?.items ?? [], [zonas.data?.items])
  const listaOficinas = useMemo(() => oficinas.data?.items ?? [], [oficinas.data?.items])
  const listaTecnicos = useMemo(() => tecnicos.data?.items ?? [], [tecnicos.data?.items])
  const listaUsuarios = useMemo(() => usuarios.data?.items ?? [], [usuarios.data?.items])
  const opcionesCategorias = useMemo(
    () => [
      ...(categorias.data?.items ?? []).map(valor => ({ valor, etiqueta: valor })),
      { valor: '__sin_categoria__', etiqueta: 'Sin clasificar' },
    ],
    [categorias.data?.items],
  )
  const listaConjuntos = useMemo(() => conjuntos.data?.items ?? [], [conjuntos.data?.items])

  const elegido = REPORTES.find(r => r.valor === tipo) || REPORTES[0]
  const formatoElegido = FORMATOS.find(f => f.valor === formato) || FORMATOS[0]
  const fechasInvalidas = !esInventario && (!desde || !hasta || hasta < desde)
  const opciones = REPORTES
    .filter(r => r.valor !== 'analitica' || sesion.puede('analitica.ver'))
    .filter(r => r.valor !== 'auditoria' || sesion.esAdmin)

  useEffect(() => { document.title = 'Reportes · Mesa de Ayuda TI' }, [])

  const filtrosAvanzadosActivos = useMemo(() => {
    if (!filtraTickets) return 0
    let n = 0
    if (categoria) n++
    if (prioridad) n++
    if (tecnicoId) n++
    if (conjuntoId) n++
    if (tipo === 'tickets' && usuarioId) n++
    if (tipo === 'analitica' && estado) n++
    if (tipo === 'tickets' && fechaPor === 'cierre') n++
    if (tipo === 'tickets' && conNotas) n++
    return n
  }, [filtraTickets, categoria, prioridad, tecnicoId, conjuntoId, tipo, usuarioId, estado, fechaPor, conNotas])

  const limpiarAvanzados = () => {
    setCategoria('')
    setPrioridad('')
    setTecnicoId('')
    setConjuntoId('')
    if (tipo === 'tickets') setUsuarioId('')
    if (tipo === 'analitica') setEstado('')
    setFechaPor('creacion')
    setConNotas(false)
  }

  const chipsAlcance = useMemo(() => {
    const chips: { texto: string; Icono: LucideIcon }[] = []
    if (esInventario) {
      chips.push({ texto: `Foto al ${fechaNumerica(hoy())}`, Icono: Clock3 })
    } else {
      chips.push({ texto: `${fechaNumerica(desde)} → ${fechaNumerica(hasta)}`, Icono: Calendar })
    }
    if (!esAuditoria) {
      const zNombre = listaZonas.find(z => z.id === zonaId)?.nombre
      const oNombre = listaOficinas.find(o => o.id === oficinaId)?.nombre
      if (oNombre) chips.push({ texto: `Oficina: ${oNombre}`, Icono: MapPin })
      else if (zNombre) chips.push({ texto: `Zona: ${zNombre}`, Icono: MapPin })
      else chips.push({ texto: 'Todas las ubicaciones', Icono: MapPin })
    }
    if (soportaUsuario && usuarioId) {
      const uNombre = listaUsuarios.find(u => u.id === usuarioId)?.nombre
      if (uNombre) chips.push({ texto: `Usuario: ${uNombre}`, Icono: User })
    }
    if (filtraTickets && estado) {
      const est = estado === 'abiertos' ? 'Solo abiertos' : ESTADOS[estado as keyof typeof ESTADOS]?.texto || estado
      chips.push({ texto: `Estado: ${est}`, Icono: Ticket })
    }
    if (filtraTickets && prioridad) {
      const pri = PRIORIDADES[prioridad as keyof typeof PRIORIDADES]?.texto || prioridad
      chips.push({ texto: `Prioridad: ${pri}`, Icono: SlidersHorizontal })
    }
    if (filtraTickets && categoria) {
      chips.push({ texto: `Categoría: ${categoria === '__sin_categoria__' ? 'Sin clasificar' : categoria}`, Icono: Tag })
    }
    if (filtraTickets && conjuntoId) {
      const c = listaConjuntos.find(item => item.id === conjuntoId)
      if (c) chips.push({ texto: `PC: ${c.nombre} · ${c.oficina_nombre || 'Sin oficina'}`, Icono: Monitor })
    }
    if (filtraTickets && tecnicoId) {
      const tNombre = tecnicoId === '__sin_asignar__' ? 'Sin asignar' : listaTecnicos.find(t => t.id === tecnicoId)?.nombre
      if (tNombre) chips.push({ texto: `TI: ${tNombre}`, Icono: Wrench })
    }
    if (tipo === 'tickets' && fechaPor === 'cierre') chips.push({ texto: 'Por fecha de cierre', Icono: Calendar })
    if (tipo === 'tickets' && conNotas) chips.push({ texto: 'Con notas internas', Icono: FileText })
    if (esAuditoria && parametros.get('accion')) chips.push({ texto: `Acción: ${parametros.get('accion')}`, Icono: ShieldCheck })
    return chips
  }, [esInventario, desde, hasta, esAuditoria, listaZonas, zonaId, listaOficinas, oficinaId, soportaUsuario, usuarioId, listaUsuarios, filtraTickets, estado, prioridad, categoria, conjuntoId, listaConjuntos, tecnicoId, listaTecnicos, tipo, fechaPor, conNotas, parametros])

  const presetsPeriodo = useMemo(() => {
    const h = hoy()
    const esteMes = rangoMes(false)
    const mesPasado = rangoMes(true)
    return [
      { etiqueta: 'Hoy', d: h, h },
      { etiqueta: '7 días', d: sumarDias(h, -6), h },
      { etiqueta: '30 días', d: sumarDias(h, -29), h },
      { etiqueta: 'Este mes', d: esteMes.desde, h: esteMes.hasta },
      { etiqueta: 'Mes pasado', d: mesPasado.desde, h: mesPasado.hasta },
    ]
  }, [])

  const pedir = async (evento: React.FormEvent) => {
    evento.preventDefault()
    if (pidiendo || fechasInvalidas) return
    setPidiendo(true); setError(null)
    try {
      await api.crear('/exportaciones', {
        tipo,
        formato,
        filtros: {
          ...(!esInventario ? { fecha_desde: desde, fecha_hasta: hasta } : {}),
          ...(!esAuditoria && zonaId ? { zona_id: zonaId } : {}),
          ...(!esAuditoria && oficinaId ? { oficina_id: oficinaId } : {}),
          ...(esAuditoria && parametros.get('accion') ? { accion: parametros.get('accion') } : {}),
          ...(esAuditoria && usuarioId ? { usuario_id: usuarioId } : {}),
          ...(esInventario && usuarioId ? { responsable_id: usuarioId } : {}),
          ...(tipo === 'tickets' && usuarioId ? { usuario_id: usuarioId } : {}),
          ...(filtraTickets && categoria ? { categoria } : {}),
          ...(filtraTickets && prioridad ? { prioridad } : {}),
          ...(filtraTickets && conjuntoId ? { conjunto_id: conjuntoId } : {}),
          ...(filtraTickets && tecnicoId ? (tecnicoId === '__sin_asignar__' ? { sin_asignar: true } : { tecnico_id: tecnicoId }) : {}),
          ...(filtraTickets && estado === 'abiertos' ? { solo_abiertos: true } : {}),
          ...(filtraTickets && estado && estado !== 'abiertos' ? { estado } : {}),
          ...(tipo === 'tickets' && fechaPor === 'cierre' ? { fecha_por: 'cierre' } : {}),
        },
        incluir_notas_internas: tipo === 'tickets' && conNotas,
      })
      await exportaciones.refetch()
      avisos.exito('Archivo listo', 'Ya puedes descargarlo desde la lista de archivos generados.')
    } catch (fallo) {
      setError(fallo instanceof Error ? fallo.message : 'No pudimos generar el archivo. Revisa los filtros e inténtalo de nuevo.')
    } finally {
      setPidiendo(false)
    }
  }

  const bajar = async (item: { id: string; nombre_archivo: string }) => {
    if (descargando) return
    setDescargando(item.id)
    try {
      await descargarDeLaApi(`/exportaciones/${item.id}/descargar`, nombreDeArchivo(item.nombre_archivo, 'reporte'))
    } catch (fallo) {
      avisos.desdeError(fallo)
    } finally {
      setDescargando(null)
    }
  }

  if (!sesion.puede('exportar')) return <NoPermission queIntentas="la generación y descarga de reportes" permiso="exportar" />

  const archivos = exportaciones.data?.items ?? []

  return (
    <>
      <PageHeader
        titulo="Reportes"
        descripcion="Selecciona el informe que necesitas; solo verás los filtros relevantes para ese reporte."
      />

      {/* ── Paso 1: Selector visual de reporte ── */}
      <section aria-label="Tipo de reporte" className="mb-5">
        <div className="mb-2 flex items-center justify-between">
          <p className="text-xs font-bold uppercase tracking-wider text-muted-foreground">1. ¿Qué reporte necesitas?</p>
          <span className="text-xs text-muted-foreground">{opciones.length} informes disponibles</span>
        </div>
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-5">
          {opciones.map((opcion) => {
            const activo = opcion.valor === tipo
            const estilos = TONO_CARD[opcion.tono]
            const IconoOpcion = opcion.Icono
            return (
              <button
                key={opcion.valor}
                type="button"
                disabled={pidiendo}
                aria-pressed={activo}
                onClick={() => {
                  setTipo(opcion.valor)
                  setConNotas(false)
                  setError(null)
                }}
                className={`group relative flex flex-col items-start gap-2.5 rounded-2xl border p-3.5 text-left transition-all ${
                  activo
                    ? estilos.activo
                    : 'border-border bg-surface hover:border-primary/40 hover:bg-surface-2/60'
                }`}
              >
                <div className="flex w-full items-center justify-between gap-2">
                  <span className={`flex size-9 items-center justify-center rounded-xl ${estilos.icono}`}>
                    <IconoOpcion size={18} aria-hidden="true" />
                  </span>
                  {activo ? (
                    <span className={`flex size-5 items-center justify-center rounded-full ${estilos.check}`}>
                      <Check size={12} strokeWidth={3} aria-hidden="true" />
                    </span>
                  ) : null}
                </div>
                <div className="min-w-0">
                  <p className="text-sm font-bold leading-snug text-foreground">{opcion.etiqueta}</p>
                  <p className="mt-0.5 text-xs leading-relaxed text-muted-foreground">{opcion.resumenCorto}</p>
                </div>
              </button>
            )
          })}
        </div>
      </section>

      {/* ── Paso 2 y 3: Configuración contextual + Archivos generados ── */}
      <div className="grid min-w-0 gap-5 xl:grid-cols-[minmax(0,1.2fr)_minmax(0,0.95fr)]">
        <Panel
          titulo={`Configurar · ${elegido.etiqueta}`}
          descripcion={elegido.detalle}
        >
          <form onSubmit={pedir} className="flex flex-col gap-5">
            {/* Formato visual */}
            <div>
              <p className="mb-2 text-xs font-bold uppercase tracking-wider text-muted-foreground">Formato del archivo</p>
              <div className="grid gap-2.5 sm:grid-cols-3" role="radiogroup" aria-label="Formato del archivo">
                {FORMATOS.map((f) => {
                  const activo = formato === f.valor
                  const t = TONO_FORMATO[f.tono]
                  const IconoFmt = f.Icono
                  return (
                    <button
                      key={f.valor}
                      type="button"
                      role="radio"
                      aria-checked={activo}
                      disabled={pidiendo}
                      onClick={() => setFormato(f.valor)}
                      className={`flex items-start gap-2.5 rounded-xl border p-3 text-left transition-all ${
                        activo ? t.activo : 'border-border bg-surface hover:border-primary/35 hover:bg-surface-2/50'
                      }`}
                    >
                      <span className={`flex size-8 shrink-0 items-center justify-center rounded-lg ${t.icono}`}>
                        <IconoFmt size={16} aria-hidden="true" />
                      </span>
                      <span className="min-w-0">
                        <span className="block text-sm font-semibold text-foreground">{f.etiqueta}</span>
                        <span className="mt-0.5 block text-[11px] leading-snug text-muted-foreground">{f.subtitulo}</span>
                      </span>
                    </button>
                  )
                })}
              </div>
            </div>

            {/* Periodo (solo si no es Inventario) */}
            {!esInventario ? (
              <div className="rounded-xl border border-border bg-surface-2/40 p-3.5">
                <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-muted-foreground">
                    <Calendar size={13} aria-hidden="true" /> Periodo
                  </span>
                  <div className="flex flex-wrap gap-1.5">
                    {presetsPeriodo.map((p) => {
                      const coincide = desde === p.d && hasta === p.h
                      return (
                        <button
                          key={p.etiqueta}
                          type="button"
                          disabled={pidiendo}
                          onClick={() => { setDesde(p.d); setHasta(p.h) }}
                          className={`rounded-full px-2.5 py-1 text-xs font-semibold transition-colors ${
                            coincide
                              ? 'bg-primary text-primary-foreground shadow-xs'
                              : 'border border-border bg-surface text-muted-foreground hover:border-primary/40 hover:text-foreground'
                          }`}
                        >
                          {p.etiqueta}
                        </button>
                      )
                    })}
                  </div>
                </div>
                <div className="grid items-start gap-3 sm:grid-cols-2">
                  <Input etiqueta="Desde" type="date" requerido value={desde} disabled={pidiendo} onChange={(e) => setDesde(e.target.value)} />
                  <Input
                    etiqueta="Hasta"
                    type="date"
                    requerido
                    min={desde}
                    value={hasta}
                    disabled={pidiendo}
                    error={hasta < desde ? 'La fecha final debe ser igual o posterior al inicio.' : undefined}
                    onChange={(e) => setHasta(e.target.value)}
                  />
                </div>
              </div>
            ) : (
              <div className="flex items-center gap-3 rounded-xl border border-violet-200 bg-violet-50/70 px-3.5 py-3 text-xs text-violet-900 dark:border-violet-800/60 dark:bg-violet-950/30 dark:text-violet-200">
                <Clock3 size={16} className="shrink-0 text-violet-600 dark:text-violet-300" aria-hidden="true" />
                <span>
                  <strong>Foto actual del inventario ({fechaNumerica(hoy())}):</strong> este informe refleja el estado de hoy y no requiere seleccionar un rango de fechas.
                </span>
              </div>
            )}

            {/* Estado rápido (solo para Tickets del periodo) */}
            {tipo === 'tickets' ? (
              <div>
                <p className="mb-2 text-xs font-bold uppercase tracking-wider text-muted-foreground">Estado de los tickets</p>
                <div className="flex flex-wrap gap-2" role="group" aria-label="Estado de los tickets">
                  {ESTADOS_RAPIDOS.map((item) => {
                    const activo = estado === item.valor
                    return (
                      <button
                        key={item.etiqueta}
                        type="button"
                        disabled={pidiendo}
                        aria-pressed={activo}
                        onClick={() => setEstado(item.valor)}
                        className={`rounded-full px-3 py-1.5 text-xs font-semibold transition-all ${
                          activo
                            ? 'bg-primary text-primary-foreground shadow-xs'
                            : 'border border-border bg-surface text-muted-foreground hover:border-primary/40 hover:text-foreground'
                        }`}
                      >
                        {item.etiqueta}
                      </button>
                    )
                  })}
                </div>
              </div>
            ) : null}

            {/* Ubicación con selectores ricos (todos excepto Auditoría) */}
            {!esAuditoria ? (
              <div className="rounded-xl border border-border bg-surface-2/40 p-3.5">
                <div className="mb-3 flex items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-muted-foreground">
                    <MapPin size={13} aria-hidden="true" /> Ubicación
                  </span>
                  {(zonaId || oficinaId) ? (
                    <button
                      type="button"
                      onClick={() => { setZonaId(''); setOficinaId(''); setConjuntoId('') }}
                      className="text-xs font-semibold text-primary-strong hover:underline"
                    >
                      Limpiar ubicación
                    </button>
                  ) : null}
                </div>
                <div className="grid items-end gap-3 sm:grid-cols-2">
                  <SelectorZonaRico
                    valor={zonaId}
                    zonas={listaZonas}
                    alCambiar={(id) => { setZonaId(id); setOficinaId(''); setConjuntoId('') }}
                  />
                  <SelectorOficinaRico
                    valor={oficinaId}
                    oficinas={listaOficinas}
                    zonas={listaZonas}
                    alCambiar={(id) => { setOficinaId(id); setConjuntoId('') }}
                  />
                </div>
              </div>
            ) : null}

            {/* Usuario directo para Inventario (responsable) y Auditoría (autor del cambio) */}
            {(esInventario || esAuditoria) && soportaUsuario ? (
              <div className="rounded-xl border border-border bg-surface-2/40 p-3.5">
                <div className="mb-3 flex items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-muted-foreground">
                    <User size={13} aria-hidden="true" /> {esInventario ? 'Responsable del equipo' : 'Usuario'}
                  </span>
                  {usuarioId ? (
                    <button
                      type="button"
                      onClick={() => setUsuarioId('')}
                      className="text-xs font-semibold text-primary-strong hover:underline"
                    >
                      Quitar usuario
                    </button>
                  ) : null}
                </div>
                <SelectorResponsableRico
                  etiqueta={esInventario ? 'Persona a cargo' : 'Persona que realizó el cambio'}
                  valor={usuarioId}
                  personas={listaUsuarios}
                  placeholder="Todos los usuarios"
                  disabled={pidiendo || usuarios.isPending}
                  alCambiar={setUsuarioId}
                />
              </div>
            ) : null}

            {/* Filtro de acción en auditoría (si viene por URL) */}
            {esAuditoria && parametros.get('accion') ? (
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-amber-200 bg-amber-50/70 px-3.5 py-2.5 text-xs dark:border-amber-800/60 dark:bg-amber-950/30">
                <span className="font-semibold text-amber-900 dark:text-amber-200">
                  Acción filtrada: {parametros.get('accion')}
                </span>
                <Button
                  tamano="sm"
                  variante="fantasma"
                  icono={<X size={13} />}
                  onClick={() => {
                    const siguientes = new URLSearchParams(parametros)
                    siguientes.delete('accion')
                    setParametros(siguientes)
                  }}
                >
                  Quitar filtro
                </Button>
              </div>
            ) : null}

            {/* Filtros opcionales colapsables — 100% selectores ricos nivelados */}
            {filtraTickets ? (
              <div className="rounded-xl border border-border bg-surface">
                <div className="flex items-center justify-between gap-2 px-3.5 py-2.5">
                  <button
                    type="button"
                    aria-expanded={avanzadosAbiertos}
                    onClick={() => setAvanzadosAbiertos((v) => !v)}
                    className="flex flex-1 items-center gap-2 text-left text-xs font-bold text-foreground"
                  >
                    <SlidersHorizontal size={14} className="text-primary-strong" aria-hidden="true" />
                    <span>Filtros opcionales</span>
                    {filtrosAvanzadosActivos > 0 ? (
                      <span className="rounded-full bg-primary-soft px-2 py-0.5 text-[11px] font-bold text-primary-strong">
                        {filtrosAvanzadosActivos} activo{filtrosAvanzadosActivos === 1 ? '' : 's'}
                      </span>
                    ) : (
                      <span className="font-normal text-muted-foreground">(técnico, prioridad, usuario, categoría…)</span>
                    )}
                    <span className="ml-auto text-muted-foreground">
                      {avanzadosAbiertos ? <ChevronUp size={15} /> : <ChevronDown size={15} />}
                    </span>
                  </button>
                  {filtrosAvanzadosActivos > 0 ? (
                    <button
                      type="button"
                      onClick={limpiarAvanzados}
                      className="text-xs font-semibold text-primary-strong hover:underline"
                    >
                      Limpiar
                    </button>
                  ) : null}
                </div>

                {avanzadosAbiertos ? (
                  <div className="flex flex-col gap-3.5 border-t border-border p-3.5">
                    <div className="grid items-end gap-3 sm:grid-cols-2">
                      <SelectorTecnicoRico
                        valor={tecnicoId}
                        tecnicos={listaTecnicos}
                        alCambiar={setTecnicoId}
                      />
                      <SelectorPrioridadRico
                        valor={prioridad}
                        alCambiar={setPrioridad}
                      />
                      {tipo === 'tickets' && soportaUsuario ? (
                        <SelectorResponsableRico
                          etiqueta="Usuario"
                          valor={usuarioId}
                          personas={listaUsuarios}
                          placeholder="Todos los usuarios"
                          disabled={pidiendo || usuarios.isPending}
                          alCambiar={setUsuarioId}
                        />
                      ) : null}
                      <SelectorListaRico
                        etiqueta="Categoría"
                        valor={categoria}
                        opciones={opcionesCategorias}
                        placeholder="Todas las categorías"
                        placeholderBusqueda="Buscar categoría…"
                        Icono={Tag}
                        disabled={pidiendo || categorias.isPending}
                        alCambiar={setCategoria}
                      />
                      <SelectorConjuntoRico
                        valor={conjuntoId}
                        conjuntos={listaConjuntos}
                        disabled={pidiendo || conjuntos.isPending}
                        alCambiar={setConjuntoId}
                      />
                      {tipo === 'tickets' ? (
                        <SelectorPeriodoRico
                          etiqueta="Filtrar fecha por"
                          valor={fechaPor}
                          opciones={OPCIONES_FECHA_TICKET}
                          alCambiar={(v) => setFechaPor(v === 'cierre' ? 'cierre' : 'creacion')}
                        />
                      ) : (
                        <SelectorEstadoTicketRico
                          valor={estado}
                          alCambiar={setEstado}
                        />
                      )}
                    </div>

                    {tipo === 'tickets' ? (
                      <label className="flex cursor-pointer items-start gap-2.5 rounded-lg border border-border/80 bg-surface-2/50 p-2.5 text-sm">
                        <input
                          type="checkbox"
                          checked={conNotas}
                          disabled={pidiendo}
                          onChange={(e) => setConNotas(e.target.checked)}
                          className="mt-0.5 size-4 accent-primary"
                        />
                        <span>
                          <span className="font-medium">Incluir notas internas del equipo TI</span>
                          <span className="block text-xs text-muted-foreground">Recomendado solo para documentos de trabajo interno.</span>
                        </span>
                      </label>
                    ) : null}
                  </div>
                ) : null}
              </div>
            ) : null}

            {/* Resumen previo antes de generar */}
            <div
              className="overflow-hidden rounded-2xl border border-primary/25 bg-surface shadow-xs"
              aria-live="polite"
            >
              {/* Cabecera del resumen */}
              <div className="flex flex-wrap items-center justify-between gap-3 border-b border-primary/15 bg-gradient-to-r from-primary-soft/55 via-primary-soft/25 to-transparent px-4 py-3">
                <div className="flex min-w-0 items-center gap-2.5">
                  <span className={`flex size-9 shrink-0 items-center justify-center rounded-xl ${TONO_CARD[elegido.tono].icono}`}>
                    <elegido.Icono size={18} aria-hidden="true" />
                  </span>
                  <div className="min-w-0">
                    <p className="inline-flex items-center gap-1 text-[10.5px] font-bold uppercase tracking-wider text-primary-strong">
                      <Filter size={11} aria-hidden="true" /> Vista previa del archivo
                    </p>
                    <p className="truncate text-sm font-bold text-foreground">{elegido.etiqueta}</p>
                  </div>
                </div>
                <span className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-bold ${TONO_FORMATO[formatoElegido.tono].badge}`}>
                  <formatoElegido.Icono size={13} aria-hidden="true" />
                  {formatoElegido.etiqueta}
                </span>
              </div>

              <div className="flex flex-col gap-3.5 p-4">
                {/* Alcance activo */}
                <div>
                  <p className="mb-1.5 text-[10.5px] font-bold uppercase tracking-wider text-muted-foreground">Alcance aplicado</p>
                  <div className="flex flex-wrap gap-1.5">
                    {chipsAlcance.map((chip) => {
                      const IconoChip = chip.Icono
                      return (
                        <span
                          key={chip.texto}
                          className="inline-flex items-center gap-1.5 rounded-lg border border-primary/20 bg-primary-soft/30 px-2.5 py-1 text-xs font-semibold text-foreground"
                        >
                          <IconoChip size={12} className="shrink-0 text-primary-strong" aria-hidden="true" />
                          <span>{chip.texto}</span>
                        </span>
                      )
                    })}
                  </div>
                </div>

                {/* Qué incluye en 3 tarjetas compactas */}
                <div>
                  <p className="mb-1.5 text-[10.5px] font-bold uppercase tracking-wider text-muted-foreground">Contenido incluido</p>
                  <ul className="grid gap-2 sm:grid-cols-3">
                    {elegido.incluye.map((contenido) => (
                      <li
                        key={contenido}
                        className="flex items-start gap-2 rounded-xl border border-border/80 bg-surface-2/50 p-2.5 text-xs leading-snug text-foreground"
                      >
                        <CheckCircle2 size={14} className="mt-0.5 shrink-0 text-emerald-600 dark:text-emerald-400" aria-hidden="true" />
                        <span>{contenido}</span>
                      </li>
                    ))}
                  </ul>
                </div>

                {tipo === 'carga_equipo' ? (
                  <p className="rounded-lg border border-teal-200/70 bg-teal-50/50 px-3 py-2 text-[11.5px] text-teal-900 dark:border-teal-800/50 dark:bg-teal-950/30 dark:text-teal-200">
                    La carga pendiente actual incluye todo el historial del técnico, aunque filtres el periodo por oficina.
                  </p>
                ) : null}
              </div>
            </div>

            {error ? <Nota tono="peligro" titulo="No se pudo generar el reporte">{error}</Nota> : null}

            {!esAuditoria && (zonas.isError || oficinas.isError) ? (
              <ErrorState
                compacto
                mensaje="No pudimos cargar las ubicaciones."
                alReintentar={() => { void zonas.refetch(); void oficinas.refetch() }}
              />
            ) : null}

            <div className="flex items-center justify-between gap-3 border-t border-border pt-3">
              <p className="text-xs text-muted-foreground">
                {formato === 'pdf'
                  ? 'PDF A4 horizontal con encabezados y páginas numeradas.'
                  : formato === 'excel'
                    ? 'Excel con filtros por columna y encabezado fijo.'
                    : 'Archivo CSV separado por punto y coma.'}
              </p>
              <Button
                type="submit"
                variante="primario"
                cargando={pidiendo}
                disabled={Boolean(fechasInvalidas) || (!esAuditoria && (zonas.isError || oficinas.isError))}
                icono={<formatoElegido.Icono size={16} />}
              >
                {pidiendo ? 'Generando archivo…' : 'Generar archivo'}
              </Button>
            </div>
          </form>
        </Panel>

        {/* ── Panel derecho: Archivos generados ── */}
        <Panel
          titulo="Archivos generados"
          descripcion={
            archivos.length
              ? `${archivos.length} archivo${archivos.length === 1 ? '' : 's'} disponible${archivos.length === 1 ? '' : 's'} · Se conservan durante 7 días.`
              : 'Últimos 25 archivos disponibles. Se conservan durante siete días.'
          }
          acciones={
            <div className="flex flex-wrap gap-2">
              <LimpiarRegistros
                ruta="/exportaciones"
                titulo="Limpiar reportes"
                descripcion="Se eliminarán los archivos generados y su historial. No se eliminan tickets ni equipos. Las tareas en curso se conservarán."
                alLimpiar={() => exportaciones.refetch()}
              />
              <Button
                tamano="sm"
                disabled={exportaciones.isFetching}
                icono={<RefreshCw size={14} />}
                onClick={() => void exportaciones.refetch()}
              >
                Actualizar lista
              </Button>
            </div>
          }
        >
          {exportaciones.isPending ? (
            <SkeletonPanel filas={3} />
          ) : exportaciones.isError ? (
            <ErrorState compacto mensaje="No pudimos cargar los archivos." alReintentar={() => void exportaciones.refetch()} />
          ) : !archivos.length ? (
            <EmptyState
              compacto
              icono={<FileSpreadsheet size={22} />}
              titulo="Todavía no has generado archivos"
              descripcion="Elige un reporte a la izquierda y pulsa «Generar archivo» para verlo aquí."
            />
          ) : (
            <ul className="flex max-h-[680px] flex-col gap-2.5 overflow-y-auto pr-0.5">
              {archivos.map((item) => {
                const esPdf = item.formato === 'pdf'
                const esCsv = item.formato === 'csv'
                const estiloFmt = esPdf ? TONO_FORMATO.rojo : esCsv ? TONO_FORMATO.azul : TONO_FORMATO.verde
                const IconoArch = esPdf ? FileText : esCsv ? Table2 : FileSpreadsheet
                const nombreRep = REPORTES.find(r => r.valor === item.tipo)?.etiqueta || NOMBRES_ADICIONALES[item.tipo] || 'Reporte'
                const partesAlcance = (item.alcance || '').split(' · ').filter(Boolean)
                return (
                  <li
                    key={item.id}
                    className="flex flex-col gap-2.5 rounded-xl border border-border bg-surface p-3.5 transition-colors hover:border-primary/35 hover:bg-surface-2/40"
                  >
                    <div className="flex items-start gap-3">
                      <span className={`flex size-10 shrink-0 items-center justify-center rounded-xl ${estiloFmt.icono}`}>
                        <IconoArch size={19} aria-hidden="true" />
                      </span>
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <p className="text-sm font-bold text-foreground">{nombreRep}</p>
                          <span className={`rounded-full px-2 py-0.5 text-[10px] font-bold uppercase ${estiloFmt.badge}`}>
                            {item.formato === 'excel' ? 'XLSX' : item.formato.toUpperCase()}
                          </span>
                        </div>
                        <p className="mt-0.5 text-xs text-muted-foreground">
                          {fechaHora(item.creado_en)} · {tamano(item.tamanio)} · {item.usuario_nombre}
                        </p>
                      </div>
                      {item.estado === 'listo' ? (
                        <Button
                          tamano="sm"
                          variante="secundario"
                          icono={<Download size={14} />}
                          disabled={Boolean(descargando)}
                          onClick={() => void bajar(item)}
                        >
                          {descargando === item.id ? 'Descargando…' : 'Descargar'}
                        </Button>
                      ) : (
                        <span className="rounded-full bg-surface-2 px-2.5 py-1 text-xs font-semibold text-muted-foreground">
                          {item.estado === 'en_proceso' ? 'Generando…' : 'No disponible'}
                        </span>
                      )}
                    </div>

                    {partesAlcance.length ? (
                      <div className="flex flex-wrap gap-1.5 pl-[52px]" title={item.nombre_archivo}>
                        {partesAlcance.map((parte, idx) => (
                          <span
                            key={idx}
                            className="rounded-md bg-surface-2 px-2 py-0.5 text-[11px] text-muted-foreground"
                          >
                            {parte}
                          </span>
                        ))}
                      </div>
                    ) : (
                      <p className="pl-[52px] text-xs text-muted-foreground" title={item.nombre_archivo}>
                        {item.nombre_archivo}
                      </p>
                    )}

                    {item.error ? (
                      <p className="pl-[52px] break-words text-xs text-destructive-strong">
                        No se completó: {item.error}
                      </p>
                    ) : null}
                  </li>
                )
              })}
            </ul>
          )}
        </Panel>
      </div>
    </>
  )
}
