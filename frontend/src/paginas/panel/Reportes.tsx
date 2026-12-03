import { LimpiarRegistros } from '../../componentes/dominio/LimpiarRegistros'
import { IconoTipoEquipo } from '../../componentes/dominio/IconoTipoEquipo'
import { SelectorCategoriaRico } from '../../componentes/dominio/SelectorCategoriaUnificado'
import {
  BuscadorMini,
  FiltroRicoPopover,
  OpcionFila,
  SelectorEstadoEquipoRico,
  SelectorEstadoTicketRico,
  SelectorOficinaRico,
  SelectorPeriodoRico,
  SelectorPrioridadRico,
  SelectorResponsableRico,
  SelectorTecnicoRico,
  SelectorZonaRico,
} from '../../componentes/dominio/FiltrosRicos'
import {
  Activity,
  AlertTriangle,
  BarChart3,
  Boxes,
  Building2,
  Calendar,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Clock3,
  Cpu,
  Download,
  FileSpreadsheet,
  FileText,
  Filter,
  Globe,
  Inbox,
  ListChecks,
  MapPin,
  Monitor,
  RefreshCw,
  ShieldCheck,
  SlidersHorizontal,
  Star,
  Table2,
  Tag,
  Ticket,
  User,
  UserX,
  Wrench,
  X,
} from 'lucide-react'
import { useQuery } from '@tanstack/react-query'
import type { LucideIcon } from 'lucide-react'
import { useEffect, useMemo, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { api, consulta } from '../../api/cliente'
import { descargarDeLaApi, nombreDeArchivo } from '../../api/descarga'
import type { Conjunto } from '../../api/tipos'
import { useActivos, useCatalogoEquipos, useCategoriasTicket, useConjuntos, useExportaciones, useOficinas, useTecnicos, useUsuarios, useZonas } from '../../api/hooks'
import { Button } from '../../componentes/base/Button'
import { Input } from '../../componentes/base/Campo'
import { EmptyState, ErrorState, NoPermission, Nota, PageHeader, Panel, SkeletonPanel } from '../../componentes/base/Estructura'
import {
  CAMPOS_PRESENCIA_INVENTARIO,
  equipoSoportaRed,
  PanelFiltrosAvanzadosInventario,
  type ValorAlcanceConjunto,
  type ValorCalidadDatos,
  type ValorPresencia,
} from '../../componentes/dominio/FiltrosAvanzadosInventario'
import { ESTADOS, normalizarListaEstadosEquipo, PRIORIDADES } from '../../dominio/estados'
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
  tono: 'azul' | 'indigo' | 'teal' | 'violeta' | 'ambar' | 'rosa'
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
    detalle: 'Muestra los equipos registrados al día de hoy, su ubicación, calidad de datos y quién los tiene a cargo. No requiere seleccionar fechas.',
    incluye: ['Equipos, marcas, modelos y código patrimonial', 'Filtros por datos completos/incompletos y campos Con/Sin', 'Excel en hojas por zona · PDF ordenado por zona'],
    Icono: Monitor,
    tono: 'violeta',
  },
  {
    valor: 'pendientes_calidad',
    etiqueta: 'Datos pendientes de inventario',
    resumenCorto: 'Equipos con campos faltantes por completar',
    detalle: 'Lista solo los equipos a los que les falta código patrimonial, MAC, IP, marca, modelo o responsable. Ideal para verificación en campo.',
    incluye: ['Detalle exacto de los campos faltantes por equipo', 'Filtro por dato faltante específico (patrimonial, MAC, IP…)', 'Porcentaje de completitud listo para Excel, CSV o PDF'],
    Icono: AlertTriangle,
    tono: 'rosa',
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
  rosa: {
    activo: 'border-rose-500 bg-rose-50/70 ring-2 ring-rose-500/20 dark:border-rose-400 dark:bg-rose-950/35',
    icono: 'bg-rose-100 text-rose-700 dark:bg-rose-900/50 dark:text-rose-300',
    check: 'bg-rose-600 text-white',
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
  nombreUsuario,
  disabled,
  alCambiar,
}: {
  valor: string
  conjuntos: Conjunto[]
  nombreUsuario?: string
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
            <span className="truncate">
              {nombreUsuario ? `Solo equipos de ${nombreUsuario}` : 'Todos los conjuntos'}
            </span>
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
                <span>{nombreUsuario ? `Todos los conjuntos de ${nombreUsuario}` : 'Todos los conjuntos'}</span>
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
            {grupos.length === 0 ? (
              <p className="px-2.5 py-2 text-xs text-muted-foreground">
                {nombreUsuario && !buscar
                  ? `${nombreUsuario} no tiene conjuntos asignados.`
                  : 'Sin coincidencias.'}
              </p>
            ) : null}
          </div>
        </div>
      </FiltroRicoPopover>
    </div>
  )
}

function SelectorEquipoRico({
  valor,
  zonaId,
  oficinaId,
  usuarioId,
  tipoEquipo,
  nombreUsuario,
  disabled,
  alCambiar,
}: {
  valor: string
  zonaId?: string
  oficinaId?: string
  usuarioId?: string
  tipoEquipo?: string
  nombreUsuario?: string
  disabled?: boolean
  alCambiar: (valor: string, resumen?: { nombre_equipo?: string | null; tipo: string; codigo_patrimonial?: string | null }) => void
}) {
  const [abierto, setAbierto] = useState(false)
  const [buscar, setBuscar] = useState('')
  const consulta = useActivos(
    {
      zona_id: zonaId || undefined,
      oficina_id: oficinaId || undefined,
      responsable_id: usuarioId || undefined,
      tipo: tipoEquipo || undefined,
      texto: buscar.trim() || undefined,
      por_pagina: 40,
      pagina: 1,
    },
    abierto || Boolean(valor),
  )
  const items = useMemo(() => consulta.data?.items ?? [], [consulta.data?.items])
  const activo = items.find((a) => a.id === valor)

  return (
    <div className={disabled ? 'pointer-events-none opacity-60' : undefined}>
      <FiltroRicoPopover
        etiqueta="Equipo específico"
        abierto={abierto}
        alCambiar={(e) => { setAbierto(e); if (!e) setBuscar('') }}
        ancho="w-80"
        activo={Boolean(valor)}
        contenidoDisparador={
          activo ? (
            <span className="flex min-w-0 items-center gap-2">
              <IconoTipoEquipo tipo={activo.tipo} tamano={14} />
              <span className="truncate font-medium text-foreground">
                {activo.nombre_equipo || activo.tipo}{activo.codigo_patrimonial ? ` · ${activo.codigo_patrimonial}` : ''}
              </span>
            </span>
          ) : valor ? (
            <span className="flex min-w-0 items-center gap-2">
              <Monitor size={14} className="shrink-0 text-primary" aria-hidden />
              <span className="truncate font-medium text-foreground">Equipo seleccionado</span>
            </span>
          ) : (
            <span className="truncate">
              {nombreUsuario ? `Todos los equipos de ${nombreUsuario}` : 'Todos los equipos'}
            </span>
          )
        }
      >
        <div className="space-y-2">
          <BuscadorMini valor={buscar} alCambiar={setBuscar} placeholder="Buscar por nombre, patrimonio, marca…" />
          <div className="sin-barra max-h-72 space-y-0.5 overflow-y-auto pr-0.5">
            {!buscar ? (
              <OpcionFila elegido={!valor} alElegir={() => { alCambiar(''); setAbierto(false) }}>
                <span>{nombreUsuario ? `Todos los equipos de ${nombreUsuario}` : 'Todos los equipos'}</span>
              </OpcionFila>
            ) : null}
            {consulta.isLoading ? (
              <p className="px-2.5 py-2 text-xs text-muted-foreground">Cargando equipos…</p>
            ) : items.length === 0 ? (
              <p className="px-2.5 py-2 text-xs text-muted-foreground">
                {buscar
                  ? 'Sin coincidencias. Puedes dejar «Todos los equipos».'
                  : 'No hay equipos registrados para este filtro (se incluirán todos).'}
              </p>
            ) : (
              items.map((a) => (
                <OpcionFila
                  key={a.id}
                  elegido={valor === a.id}
                  alElegir={() => { alCambiar(a.id, a); setAbierto(false) }}
                >
                  <span className="flex min-w-0 items-start gap-2 py-0.5">
                    <span className="mt-0.5 shrink-0"><IconoTipoEquipo tipo={a.tipo} tamano={14} /></span>
                    <span className="min-w-0 flex-1">
                      <span className="block truncate font-semibold text-foreground">
                        {a.nombre_equipo || a.tipo}
                      </span>
                      <span className="block truncate text-[11px] text-muted-foreground">
                        {[a.tipo, a.codigo_patrimonial ? `Pat. ${a.codigo_patrimonial}` : null, a.oficina_nombre].filter(Boolean).join(' · ')}
                      </span>
                    </span>
                  </span>
                </OpcionFila>
              ))
            )}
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
  const [activoId, setActivoId] = useState(parametros.get('activo_id') ?? '')
  const [activoEtiqueta, setActivoEtiqueta] = useState('')
  const [tecnicoId, setTecnicoId] = useState(
    parametros.get('tecnico_id') === 'sin_asignar' ? '__sin_asignar__' : (parametros.get('tecnico_id') ?? ''),
  )
  const [estado, setEstado] = useState(parametros.get('estado') ?? '')
  const [tipoActivo, setTipoActivo] = useState(parametros.get('tipo_activo') ?? '')
  const [propiedadEquipo, setPropiedadEquipo] = useState(parametros.get('propiedad') ?? '')
  const [alcanceConjunto, setAlcanceConjunto] = useState<ValorAlcanceConjunto>(
    parametros.get('alcance_conjunto') === 'agrupados' || parametros.get('alcance_conjunto') === 'independientes'
      ? (parametros.get('alcance_conjunto') as ValorAlcanceConjunto)
      : '',
  )
  const [calidadDatos, setCalidadDatos] = useState<ValorCalidadDatos>(
    parametros.get('calidad_datos') === 'completos' || parametros.get('calidad_datos') === 'incompletos'
      ? (parametros.get('calidad_datos') as ValorCalidadDatos)
      : '',
  )
  const [soloUsoComun, setSoloUsoComun] = useState(parametros.get('solo_uso_comun') === '1')
  const leerPres = (k: string): ValorPresencia =>
    parametros.get(k) === 'con' || parametros.get(k) === 'sin' ? (parametros.get(k) as ValorPresencia) : ''
  const [tieneResponsable, setTieneResponsable] = useState<ValorPresencia>(leerPres('tiene_responsable'))
  const [tienePatrimonial, setTienePatrimonial] = useState<ValorPresencia>(leerPres('tiene_patrimonial'))
  const [tieneMac, setTieneMac] = useState<ValorPresencia>(leerPres('tiene_mac'))
  const [tieneIp, setTieneIp] = useState<ValorPresencia>(leerPres('tiene_ip'))
  const [tieneMarcaModelo, setTieneMarcaModelo] = useState<ValorPresencia>(leerPres('tiene_marca_modelo'))
  const [tieneTickets, setTieneTickets] = useState<ValorPresencia>(leerPres('tiene_tickets'))
  const [soloConTicketsAbiertos, setSoloConTicketsAbiertos] = useState(parametros.get('solo_con_tickets_abiertos') === '1')
  const [campoFaltante, setCampoFaltante] = useState(parametros.get('campo_faltante') ?? '')
  const [slaFiltro, setSlaFiltro] = useState(
    ['vencido', 'riesgo', 'en_tiempo', 'incumplido'].includes(parametros.get('sla') ?? '') ? (parametros.get('sla') ?? '') : '',
  )
  const [soloFallaFisica, setSoloFallaFisica] = useState(['1', 'true'].includes(parametros.get('falla_fisica_confirmada') ?? ''))
  const [alcanceTicket, setAlcanceTicket] = useState(
    ['equipo', 'conjunto', 'programa', 'servicio'].includes(parametros.get('alcance') ?? '') ? (parametros.get('alcance') ?? '') : '',
  )
  const [sistemaAfectado, setSistemaAfectado] = useState(parametros.get('sistema_afectado') ?? '')
  const [origenTicket, setOrigenTicket] = useState(
    ['usuario', 'usuario_por_companero', 'tecnico', 'administrador'].includes(parametros.get('origen') ?? '') ? (parametros.get('origen') ?? '') : '',
  )
  const [diagnosticoTicket, setDiagnosticoTicket] = useState(
    parametros.get('diagnostico') === 'con' || parametros.get('diagnostico') === 'sin' ? (parametros.get('diagnostico') ?? '') : '',
  )
  const [soloValorados, setSoloValorados] = useState(['1', 'true'].includes(parametros.get('con_valoracion') ?? ''))
  const [fechaPor, setFechaPor] = useState(parametros.get('fecha_por') === 'cierre' ? 'cierre' : 'creacion')
  const [conNotas, setConNotas] = useState(false)
  const [avanzadosAbiertos, setAvanzadosAbiertos] = useState(
    Boolean(
      parametros.get('categoria')
      || parametros.get('prioridad')
      || parametros.get('conjunto_id')
      || parametros.get('activo_id')
      || parametros.get('tecnico_id')
      || parametros.get('usuario_id')
      || parametros.get('sla')
      || parametros.get('falla_fisica_confirmada')
      || parametros.get('alcance')
      || parametros.get('sistema_afectado')
      || parametros.get('origen')
      || parametros.get('diagnostico')
      || parametros.get('con_valoracion')
      || parametros.get('fecha_por') === 'cierre'
      || parametros.get('tipo_activo')
      || parametros.get('propiedad')
      || parametros.get('alcance_conjunto')
      || parametros.get('calidad_datos')
      || parametros.get('solo_uso_comun')
      || parametros.get('tiene_responsable')
      || parametros.get('tiene_patrimonial')
      || parametros.get('tiene_mac')
      || parametros.get('tiene_ip')
      || parametros.get('tiene_marca_modelo')
      || parametros.get('tiene_nombre_equipo')
      || parametros.get('campo_faltante'),
    ),
  )
  const [pidiendo, setPidiendo] = useState(false)
  const [descargando, setDescargando] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)

  const filtraTickets = tipo === 'tickets' || tipo === 'analitica'
  const esInventario = tipo === 'inventario'
  const esPendientes = tipo === 'pendientes_calidad'
  const esFotoInventario = esInventario || esPendientes
  const esAuditoria = tipo === 'auditoria'
  const soportaUsuario = (tipo === 'tickets' || esInventario || esAuditoria) && sesion.puede('usuarios.ver')

  const categorias = useCategoriasTicket(filtraTickets)
  const catalogoEquipos = useCatalogoEquipos()
  const facetasEquipos = useQuery({
    queryKey: ['activos-opciones-filtros', { zona_id: zonaId || undefined, oficina_id: oficinaId || undefined }],
    queryFn: () =>
      api.obtener<{ tipos: string[]; estados: string[]; propiedades: string[] }>(
        '/activos/opciones-filtros' + consulta({ zona_id: zonaId, oficina_id: oficinaId }),
      ),
    enabled: esFotoInventario || tipo === 'tickets',
    retry: false,
  })
  const conjuntos = useConjuntos(
    {
      resumen: true,
      incluir_inactivos: true,
      zona_id: zonaId || undefined,
      oficina_id: oficinaId || undefined,
      responsable_id: (tipo === 'tickets' || esInventario) && usuarioId ? usuarioId : undefined,
    },
    filtraTickets || esInventario,
  )
  const tecnicos = useTecnicos()
  const zonas = useZonas()
  const oficinas = useOficinas(zonaId ? { zona_id: zonaId } : {})
  const usuarios = useUsuarios({ por_pagina: 100 }, soportaUsuario)

  const listaZonas = useMemo(() => zonas.data?.items ?? [], [zonas.data?.items])
  const listaOficinas = useMemo(() => oficinas.data?.items ?? [], [oficinas.data?.items])
  const listaTecnicos = useMemo(() => tecnicos.data?.items ?? [], [tecnicos.data?.items])
  const listaUsuarios = useMemo(() => usuarios.data?.items ?? [], [usuarios.data?.items])
  const usuarioSeleccionadoNombre = useMemo(
    () => (usuarioId ? listaUsuarios.find((u) => u.id === usuarioId)?.nombre : undefined),
    [usuarioId, listaUsuarios],
  )
  const cambiarUsuario = (nuevoId: string) => {
    setUsuarioId(nuevoId)
    setConjuntoId('')
    setActivoId('')
    setActivoEtiqueta('')
    if (esInventario && nuevoId) {
      setTieneResponsable('')
      setSoloUsoComun(false)
    }
  }
  const opcionesTipoEquipo = useMemo(() => {
    const vistos = new Set<string>()
    const lista: { valor: string; etiqueta: string }[] = []
    for (const v of [
      ...(catalogoEquipos.data?.tipos_dispositivo ?? []).map((t) => t.valor),
      ...(facetasEquipos.data?.tipos ?? []),
    ]) {
      const k = v.trim().toLowerCase()
      if (!k || vistos.has(k)) continue
      vistos.add(k)
      lista.push({ valor: v, etiqueta: v })
    }
    return lista
  }, [catalogoEquipos.data?.tipos_dispositivo, facetasEquipos.data?.tipos])
  const opcionesEstadoEquipo = useMemo(
    () =>
      normalizarListaEstadosEquipo([
        ...(catalogoEquipos.data?.estados_activo ?? []).map((e) => e.valor),
        ...(facetasEquipos.data?.estados ?? []),
      ]),
    [catalogoEquipos.data?.estados_activo, facetasEquipos.data?.estados],
  )
  const opcionesPropiedadEquipo = useMemo(
    () => (facetasEquipos.data?.propiedades ?? []).map((valor) => ({ valor, etiqueta: valor })),
    [facetasEquipos.data?.propiedades],
  )
  const listaCategorias = useMemo(() => categorias.data?.items ?? [], [categorias.data?.items])
  const listaConjuntos = useMemo(() => conjuntos.data?.items ?? [], [conjuntos.data?.items])

  const elegido = REPORTES.find(r => r.valor === tipo) || REPORTES[0]
  const formatoElegido = FORMATOS.find(f => f.valor === formato) || FORMATOS[0]
  const fechasInvalidas = !esFotoInventario && (!desde || !hasta || hasta < desde)
  const opciones = REPORTES
    .filter(r => r.valor !== 'analitica' || sesion.puede('analitica.ver'))
    .filter(r => r.valor !== 'auditoria' || sesion.esAdmin)

  useEffect(() => { document.title = 'Reportes · Mesa de Ayuda TI' }, [])

  const soportaTipoEquipoTicket = tipo === 'tickets' && (alcanceTicket === '' || alcanceTicket === 'equipo')
  const soportaConjuntoTicket = tipo === 'tickets' ? (alcanceTicket === '' || alcanceTicket === 'conjunto') : filtraTickets
  const soportaFallaFisicaTicket = tipo === 'tickets' && (alcanceTicket === '' || alcanceTicket === 'equipo')
  const soportaSistemaAfectadoTicket = tipo === 'tickets' && alcanceTicket === 'programa'
  const esEstadoAbiertoTicket = tipo === 'tickets' && ['abiertos', 'nuevo', 'en_progreso', 'en_espera'].includes(estado)
  const esEstadoCerradoTicket = tipo === 'tickets' && estado === 'cerrado'
  const esEstadoEnEsperaTicket = tipo === 'tickets' && estado === 'en_espera'
  const soportaFechaCierre = !esEstadoAbiertoTicket
  const soportaValoracion = !esEstadoAbiertoTicket
  const soportaSlaActivo = !esEstadoCerradoTicket && !esEstadoEnEsperaTicket

  const cambiarTipoReporte = (nuevoTipo: string) => {
    if (nuevoTipo === tipo) return
    const esInvActual = tipo === 'inventario' || tipo === 'pendientes_calidad'
    const esInvNuevo = nuevoTipo === 'inventario' || nuevoTipo === 'pendientes_calidad'
    const esTicketActual = tipo === 'tickets' || tipo === 'analitica'
    const esTicketNuevo = nuevoTipo === 'tickets' || nuevoTipo === 'analitica'
    if (esInvActual !== esInvNuevo || esTicketActual !== esTicketNuevo) {
      setEstado('')
    }
    if (!esInvNuevo && nuevoTipo !== 'tickets') {
      setTipoActivo('')
      setConjuntoId('')
      setActivoId('')
      setActivoEtiqueta('')
    }
    if (nuevoTipo !== 'pendientes_calidad') {
      setCampoFaltante('')
    }
    setTipo(nuevoTipo)
    setConNotas(false)
    setError(null)
  }

  const cambiarEstadoTicket = (nuevoEstado: string) => {
    setEstado(nuevoEstado)
    const esAbierto = ['abiertos', 'nuevo', 'en_progreso', 'en_espera'].includes(nuevoEstado)
    if (esAbierto) {
      setFechaPor('creacion')
      setSoloValorados(false)
    }
    if ((nuevoEstado === 'cerrado' || nuevoEstado === 'en_espera') && ['vencido', 'riesgo', 'en_tiempo'].includes(slaFiltro)) {
      setSlaFiltro('')
    }
  }

  const cambiarAlcanceTicket = (nuevo: string) => {
    setAlcanceTicket(nuevo)
    if (nuevo === 'equipo') {
      setConjuntoId('')
      setSistemaAfectado('')
    } else if (nuevo === 'conjunto') {
      setTipoActivo('')
      setActivoId('')
      setActivoEtiqueta('')
      setSoloFallaFisica(false)
      setSistemaAfectado('')
    } else if (nuevo === 'programa') {
      setTipoActivo('')
      setActivoId('')
      setActivoEtiqueta('')
      setConjuntoId('')
      setSoloFallaFisica(false)
    } else if (nuevo === 'servicio') {
      setTipoActivo('')
      setActivoId('')
      setActivoEtiqueta('')
      setConjuntoId('')
      setSoloFallaFisica(false)
      setSistemaAfectado('')
    } else {
      setSistemaAfectado('')
    }
  }

  const filtrosAvanzadosActivos = useMemo(() => {
    if (!filtraTickets) return 0
    let n = 0
    if (categoria) n++
    if (prioridad) n++
    if (tecnicoId) n++
    if (conjuntoId) n++
    if (tipo === 'tickets' && activoId) n++
    if (tipo === 'tickets' && usuarioId) n++
    if (tipo === 'analitica' && estado) n++
    if (tipo === 'tickets' && fechaPor === 'cierre') n++
    if (tipo === 'tickets' && conNotas) n++
    if (tipo === 'tickets' && slaFiltro) n++
    if (tipo === 'tickets' && soloFallaFisica) n++
    if (tipo === 'tickets' && alcanceTicket) n++
    if (tipo === 'tickets' && tipoActivo) n++
    if (tipo === 'tickets' && sistemaAfectado.trim()) n++
    if (tipo === 'tickets' && origenTicket) n++
    if (tipo === 'tickets' && diagnosticoTicket) n++
    if (tipo === 'tickets' && soloValorados) n++
    return n
  }, [filtraTickets, categoria, prioridad, tecnicoId, conjuntoId, activoId, tipo, usuarioId, estado, fechaPor, conNotas, slaFiltro, soloFallaFisica, alcanceTicket, tipoActivo, sistemaAfectado, origenTicket, diagnosticoTicket, soloValorados])

  const limpiarAvanzados = () => {
    setCategoria('')
    setPrioridad('')
    setTecnicoId('')
    setConjuntoId('')
    setActivoId('')
    setActivoEtiqueta('')
    if (tipo === 'tickets') {
      setUsuarioId('')
      setTipoActivo('')
      setAlcanceTicket('')
      setSistemaAfectado('')
      setOrigenTicket('')
      setDiagnosticoTicket('')
      setSoloValorados(false)
    }
    if (tipo === 'analitica') setEstado('')
    setSlaFiltro('')
    setSoloFallaFisica(false)
    setFechaPor('creacion')
    setConNotas(false)
  }

  const cambiarTipoActivo = (nuevoTipo: string) => {
    setTipoActivo(nuevoTipo)
    if (!equipoSoportaRed(nuevoTipo)) {
      setTieneMac('')
      setTieneIp('')
      if (campoFaltante === 'direccion_mac' || campoFaltante === 'direccion_ip') {
        setCampoFaltante('')
      }
    }
  }

  const aplicarAvanzadoInventario = (cambios: Record<string, string>) => {
    if ('alcance_conjunto' in cambios) setAlcanceConjunto((cambios.alcance_conjunto as ValorAlcanceConjunto) || '')
    if ('tiene_responsable' in cambios) {
      const v = (cambios.tiene_responsable as ValorPresencia) || ''
      setTieneResponsable(v)
      if (v === 'sin') setUsuarioId('')
    }
    if ('solo_uso_comun' in cambios) {
      const activo = cambios.solo_uso_comun === '1'
      setSoloUsoComun(activo)
      if (activo) setUsuarioId('')
    }
    if ('propiedad' in cambios) setPropiedadEquipo(cambios.propiedad || '')
    if ('calidad_datos' in cambios) setCalidadDatos((cambios.calidad_datos as ValorCalidadDatos) || '')
    if ('tiene_patrimonial' in cambios) setTienePatrimonial((cambios.tiene_patrimonial as ValorPresencia) || '')
    if ('tiene_mac' in cambios) setTieneMac((cambios.tiene_mac as ValorPresencia) || '')
    if ('tiene_ip' in cambios) setTieneIp((cambios.tiene_ip as ValorPresencia) || '')
    if ('tiene_marca_modelo' in cambios) setTieneMarcaModelo((cambios.tiene_marca_modelo as ValorPresencia) || '')
    if ('tiene_tickets' in cambios) setTieneTickets((cambios.tiene_tickets as ValorPresencia) || '')
    if ('solo_con_tickets_abiertos' in cambios) setSoloConTicketsAbiertos(cambios.solo_con_tickets_abiertos === '1')
  }

  const filtrosInventarioActivos = useMemo(() => {
    if (!esFotoInventario) return 0
    return [
      Boolean(tipoActivo),
      Boolean(estado),
      Boolean(propiedadEquipo),
      Boolean(alcanceConjunto),
      Boolean(esInventario && calidadDatos),
      Boolean(esInventario && soloUsoComun),
      Boolean(esInventario && tieneResponsable),
      Boolean(esInventario && tienePatrimonial),
      Boolean(esInventario && tieneMac),
      Boolean(esInventario && tieneIp),
      Boolean(esInventario && tieneMarcaModelo),
      Boolean(esInventario && tieneTickets),
      Boolean(esInventario && soloConTicketsAbiertos),
      Boolean(esInventario && conjuntoId),
      Boolean(esPendientes && campoFaltante),
    ].filter(Boolean).length
  }, [esFotoInventario, esInventario, esPendientes, tipoActivo, estado, propiedadEquipo, alcanceConjunto, calidadDatos, soloUsoComun, tieneResponsable, tienePatrimonial, tieneMac, tieneIp, tieneMarcaModelo, tieneTickets, soloConTicketsAbiertos, conjuntoId, campoFaltante])

  const limpiarFiltrosInventario = () => {
    setTipoActivo('')
    setEstado('')
    setPropiedadEquipo('')
    setAlcanceConjunto('')
    setCalidadDatos('')
    setSoloUsoComun(false)
    setTieneResponsable('')
    setTienePatrimonial('')
    setTieneMac('')
    setTieneIp('')
    setTieneMarcaModelo('')
    setTieneTickets('')
    setSoloConTicketsAbiertos(false)
    setConjuntoId('')
    setCampoFaltante('')
  }

  const chipsAlcance = useMemo(() => {
    const chips: { texto: string; Icono: LucideIcon }[] = []
    if (esFotoInventario) {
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
    if (esFotoInventario && tipoActivo) chips.push({ texto: `Tipo: ${tipoActivo}`, Icono: Monitor })
    if (esFotoInventario && estado) chips.push({ texto: `Estado: ${estado}`, Icono: SlidersHorizontal })
    if (esFotoInventario && propiedadEquipo) chips.push({ texto: `Propiedad: ${propiedadEquipo}`, Icono: Building2 })
    if (esFotoInventario && alcanceConjunto) chips.push({ texto: alcanceConjunto === 'agrupados' ? 'Solo en conjunto (PC)' : 'Solo independientes', Icono: Boxes })
    if (esInventario && calidadDatos) chips.push({ texto: calidadDatos === 'completos' ? 'Datos completos' : 'Datos incompletos', Icono: ListChecks })
    if (esInventario && (soloUsoComun || tieneResponsable === 'sin')) chips.push({ texto: 'Uso compartido (oficina)', Icono: Building2 })
    else if (esInventario && tieneResponsable === 'con') chips.push({ texto: 'Asignado a persona', Icono: User })
    if (esInventario) {
      const presencias: Record<string, ValorPresencia> = {
        tiene_patrimonial: tienePatrimonial,
        tiene_mac: tieneMac,
        tiene_ip: tieneIp,
        tiene_marca_modelo: tieneMarcaModelo,
      }
      for (const c of CAMPOS_PRESENCIA_INVENTARIO) {
        const v = presencias[c.clave]
        if (v) chips.push({ texto: `${v === 'con' ? 'Con' : 'Sin'} ${c.etiqueta.toLowerCase()}`, Icono: c.Icono })
      }
      if (tieneTickets) chips.push({ texto: tieneTickets === 'con' ? 'Con historial de tickets' : 'Sin historial de tickets', Icono: Ticket })
      if (soloConTicketsAbiertos) chips.push({ texto: 'Con tickets abiertos', Icono: Ticket })
    }
    if (esPendientes && campoFaltante) {
      const infoCampo = CAMPOS_PRESENCIA_INVENTARIO.find(c => c.campoBackend === campoFaltante)
      chips.push({
        texto: campoFaltante === 'responsable_nombre' ? 'Sin responsable' : `Sin ${infoCampo?.etiqueta.toLowerCase() ?? campoFaltante}`,
        Icono: infoCampo?.Icono ?? AlertTriangle,
      })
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
    if ((filtraTickets || esInventario) && conjuntoId) {
      const c = listaConjuntos.find(item => item.id === conjuntoId)
      if (c) chips.push({ texto: `PC: ${c.nombre} · ${c.oficina_nombre || 'Sin oficina'}`, Icono: Monitor })
    }
    if (filtraTickets && tecnicoId) {
      const tNombre = tecnicoId === '__sin_asignar__' ? 'Sin asignar' : listaTecnicos.find(t => t.id === tecnicoId)?.nombre
      if (tNombre) chips.push({ texto: `TI: ${tNombre}`, Icono: Wrench })
    }
    if (tipo === 'tickets' && alcanceTicket) {
      const etAlc: Record<string, string> = { equipo: 'Equipo específico', conjunto: 'Conjunto / PC', programa: 'Programa / sistema', servicio: 'Servicio general' }
      chips.push({ texto: `Alcance: ${etAlc[alcanceTicket] || alcanceTicket}`, Icono: Globe })
    }
    if (tipo === 'tickets' && tipoActivo && soportaTipoEquipoTicket) {
      chips.push({ texto: `Tipo: ${tipoActivo}`, Icono: Monitor })
    }
    if (tipo === 'tickets' && activoId && soportaTipoEquipoTicket) {
      chips.push({ texto: `Equipo: ${activoEtiqueta || 'Seleccionado'}`, Icono: Monitor })
    }
    if (tipo === 'tickets' && sistemaAfectado.trim() && soportaSistemaAfectadoTicket) {
      chips.push({ texto: `Sistema: ${sistemaAfectado.trim()}`, Icono: Globe })
    }
    if (tipo === 'tickets' && origenTicket) {
      const etOr: Record<string, string> = { usuario: 'Usuario', usuario_por_companero: 'Por compañero', tecnico: 'Técnico TI', administrador: 'Administrador TI' }
      chips.push({ texto: `Origen: ${etOr[origenTicket] || origenTicket}`, Icono: Inbox })
    }
    if (tipo === 'tickets' && diagnosticoTicket) {
      chips.push({ texto: diagnosticoTicket === 'con' ? 'Con diagnóstico' : 'Sin diagnóstico', Icono: Activity })
    }
    if (tipo === 'tickets' && slaFiltro) {
      const etSla: Record<string, string> = { vencido: 'SLA vencido', riesgo: 'SLA por vencer', en_tiempo: 'SLA en plazo', incumplido: 'Incumplió SLA' }
      chips.push({ texto: etSla[slaFiltro] || slaFiltro, Icono: Clock3 })
    }
    if (tipo === 'tickets' && soloFallaFisica) chips.push({ texto: 'Solo falla física confirmada', Icono: Cpu })
    if (tipo === 'tickets' && soloValorados) chips.push({ texto: 'Solo con valoración', Icono: Star })
    if (tipo === 'tickets' && fechaPor === 'cierre') chips.push({ texto: 'Por fecha de cierre', Icono: Calendar })
    if (tipo === 'tickets' && conNotas) chips.push({ texto: 'Con notas internas', Icono: FileText })
    if (esAuditoria && parametros.get('accion')) chips.push({ texto: `Acción: ${parametros.get('accion')}`, Icono: ShieldCheck })
    return chips
  }, [esFotoInventario, esInventario, esPendientes, desde, hasta, esAuditoria, listaZonas, zonaId, listaOficinas, oficinaId, tipoActivo, activoId, activoEtiqueta, estado, propiedadEquipo, alcanceConjunto, calidadDatos, soloUsoComun, tieneResponsable, tienePatrimonial, tieneMac, tieneIp, tieneMarcaModelo, tieneTickets, soloConTicketsAbiertos, campoFaltante, soportaUsuario, usuarioId, listaUsuarios, filtraTickets, prioridad, categoria, conjuntoId, listaConjuntos, tecnicoId, listaTecnicos, tipo, alcanceTicket, soportaTipoEquipoTicket, soportaSistemaAfectadoTicket, sistemaAfectado, origenTicket, diagnosticoTicket, slaFiltro, soloFallaFisica, soloValorados, fechaPor, conNotas, parametros])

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
          ...(!esFotoInventario ? { fecha_desde: desde, fecha_hasta: hasta } : {}),
          ...(!esAuditoria && zonaId ? { zona_id: zonaId } : {}),
          ...(!esAuditoria && oficinaId ? { oficina_id: oficinaId } : {}),
          ...(esAuditoria && parametros.get('accion') ? { accion: parametros.get('accion') } : {}),
          ...(esAuditoria && usuarioId ? { usuario_id: usuarioId } : {}),
          ...(esInventario && usuarioId ? { responsable_id: usuarioId } : {}),
          ...(esFotoInventario && tipoActivo ? { tipo: tipoActivo } : {}),
          ...(esFotoInventario && estado ? { estado } : {}),
          ...(esFotoInventario && propiedadEquipo ? { propiedad: propiedadEquipo } : {}),
          ...(esFotoInventario && alcanceConjunto ? { alcance_conjunto: alcanceConjunto } : {}),
          ...(esInventario && conjuntoId ? { conjunto_id: conjuntoId } : {}),
          ...(esInventario && calidadDatos ? { calidad_datos: calidadDatos } : {}),
          ...(esInventario && calidadDatos === 'incompletos' ? { solo_faltantes: true } : {}),
          ...(esInventario && soloUsoComun ? { solo_uso_comun: true } : {}),
          ...(esInventario && tieneResponsable ? { tiene_responsable: tieneResponsable } : {}),
          ...(esInventario && tienePatrimonial ? { tiene_patrimonial: tienePatrimonial } : {}),
          ...(esInventario && tieneMac ? { tiene_mac: tieneMac } : {}),
          ...(esInventario && tieneIp ? { tiene_ip: tieneIp } : {}),
          ...(esInventario && tieneMarcaModelo ? { tiene_marca_modelo: tieneMarcaModelo } : {}),
          ...(esInventario && tieneTickets ? { tiene_tickets: tieneTickets } : {}),
          ...(esInventario && soloConTicketsAbiertos ? { solo_con_tickets_abiertos: true } : {}),
          ...(esPendientes && campoFaltante ? { campo_faltante: campoFaltante } : {}),
          ...(tipo === 'tickets' && usuarioId ? { usuario_id: usuarioId } : {}),
          ...(filtraTickets && categoria ? { categoria } : {}),
          ...(filtraTickets && prioridad ? { prioridad } : {}),
          ...(filtraTickets && conjuntoId && soportaConjuntoTicket ? { conjunto_id: conjuntoId } : {}),
          ...(filtraTickets && tecnicoId ? (tecnicoId === '__sin_asignar__' ? { sin_asignar: true } : { tecnico_id: tecnicoId }) : {}),
          ...(filtraTickets && estado === 'abiertos' ? { solo_abiertos: true } : {}),
          ...(filtraTickets && estado && estado !== 'abiertos' ? { estado } : {}),
          ...(tipo === 'tickets' && alcanceTicket ? { alcance: alcanceTicket } : {}),
          ...(tipo === 'tickets' && tipoActivo && soportaTipoEquipoTicket ? { tipo_activo: tipoActivo } : {}),
          ...(tipo === 'tickets' && activoId && soportaTipoEquipoTicket ? { activo_id: activoId } : {}),
          ...(tipo === 'tickets' && sistemaAfectado.trim() && soportaSistemaAfectadoTicket ? { sistema_afectado: sistemaAfectado.trim() } : {}),
          ...(tipo === 'tickets' && origenTicket ? { origen: origenTicket } : {}),
          ...(tipo === 'tickets' && diagnosticoTicket ? { diagnostico: diagnosticoTicket } : {}),
          ...(tipo === 'tickets' && slaFiltro && (soportaSlaActivo || slaFiltro === 'incumplido') ? { sla: slaFiltro } : {}),
          ...(tipo === 'tickets' && soloFallaFisica && soportaFallaFisicaTicket ? { falla_fisica_confirmada: true } : {}),
          ...(tipo === 'tickets' && soloValorados && soportaValoracion ? { con_valoracion: true } : {}),
          ...(tipo === 'tickets' && fechaPor === 'cierre' && soportaFechaCierre ? { fecha_por: 'cierre' } : {}),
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
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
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
                onClick={() => cambiarTipoReporte(opcion.valor)}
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

            {/* Periodo (solo si no es foto de inventario) */}
            {!esFotoInventario ? (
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
              <div className="space-y-3">
                <div className="flex items-center gap-3 rounded-xl border border-violet-200 bg-violet-50/70 px-3.5 py-3 text-xs text-violet-900 dark:border-violet-800/60 dark:bg-violet-950/30 dark:text-violet-200">
                  <Clock3 size={16} className="shrink-0 text-violet-600 dark:text-violet-300" aria-hidden="true" />
                  <span>
                    <strong>Foto actual del inventario ({fechaNumerica(hoy())}):</strong> los filtros y columnas del reporte se adaptan automáticamente al tipo de equipo que elijas.
                  </span>
                </div>

                {/* Primera línea: ¿Todos los equipos o un tipo en específico? */}
                <div className="rounded-xl border border-primary/25 bg-surface-2/40 p-3.5">
                  <div className="mb-2.5 flex flex-wrap items-center justify-between gap-2">
                    <span className="inline-flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-muted-foreground">
                      <Monitor size={13} className="text-primary-strong" aria-hidden="true" />
                      Tipo de equipo del reporte
                    </span>
                    {tipoActivo ? (
                      <button
                        type="button"
                        onClick={() => cambiarTipoActivo('')}
                        className="text-xs font-semibold text-primary-strong hover:underline"
                      >
                        Volver a todos los equipos
                      </button>
                    ) : null}
                  </div>
                  <div className="grid items-end gap-3 sm:grid-cols-2">
                    <SelectorListaRico
                      etiqueta="¿Qué equipos incluir?"
                      valor={tipoActivo}
                      opciones={opcionesTipoEquipo}
                      placeholder="Todos los tipos de equipo"
                      placeholderBusqueda="Buscar tipo (CPU, Laptop, Monitor, Impresora…)"
                      Icono={Monitor}
                      disabled={pidiendo || catalogoEquipos.isPending}
                      alCambiar={cambiarTipoActivo}
                    />
                    <SelectorEstadoEquipoRico
                      etiqueta="Estado del equipo"
                      valor={estado}
                      opciones={opcionesEstadoEquipo}
                      placeholder="Todos los estados"
                      disabled={pidiendo || catalogoEquipos.isPending}
                      alCambiar={setEstado}
                    />
                  </div>
                  {tipoActivo ? (
                    <p className="mt-2 text-[11px] text-muted-foreground">
                      {equipoSoportaRed(tipoActivo)
                        ? `Reporte personalizado para ${tipoActivo}: incluye sus campos técnicos y de red correspondientes.`
                        : `Reporte personalizado para ${tipoActivo}: solo muestra sus atributos propios (sin columnas de IP, MAC, CPU ni RAM).`}
                    </p>
                  ) : null}
                </div>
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
                        onClick={() => cambiarEstadoTicket(item.valor)}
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
                      onClick={() => { setZonaId(''); setOficinaId(''); setConjuntoId(''); setActivoId(''); setActivoEtiqueta('') }}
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
                    alCambiar={(id) => { setZonaId(id); setOficinaId(''); setConjuntoId(''); setActivoId(''); setActivoEtiqueta('') }}
                  />
                  <SelectorOficinaRico
                    valor={oficinaId}
                    oficinas={listaOficinas}
                    zonas={listaZonas}
                    alCambiar={(id) => { setOficinaId(id); setConjuntoId(''); setActivoId(''); setActivoEtiqueta('') }}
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
                  alCambiar={cambiarUsuario}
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

            {/* Filtros de Inventario y Datos pendientes (mismos controles e iconos que Equipos) */}
            {esFotoInventario ? (
              <div className="space-y-3.5 rounded-xl border border-border bg-surface-2/35 p-3.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-muted-foreground">
                    <SlidersHorizontal size={13} className="text-primary-strong" aria-hidden="true" />
                    <span>Filtros de equipos</span>
                    {filtrosInventarioActivos > 0 ? (
                      <span className="rounded-full bg-primary-soft px-2 py-0.5 text-[11px] font-bold text-primary-strong">
                        {filtrosInventarioActivos} activo{filtrosInventarioActivos === 1 ? '' : 's'}
                      </span>
                    ) : null}
                  </span>
                  {filtrosInventarioActivos > 0 ? (
                    <button
                      type="button"
                      onClick={limpiarFiltrosInventario}
                      className="text-xs font-semibold text-primary-strong hover:underline"
                    >
                      Limpiar filtros
                    </button>
                  ) : null}
                </div>

                {/* Conjunto específico (en Inventario) */}
                {esInventario ? (
                  <SelectorConjuntoRico
                    valor={conjuntoId}
                    conjuntos={listaConjuntos}
                    nombreUsuario={usuarioSeleccionadoNombre}
                    disabled={pidiendo || conjuntos.isPending}
                    alCambiar={setConjuntoId}
                  />
                ) : null}

                {/* Bloque compartido de filtros avanzados (adaptado al tipo de equipo) */}
                {esInventario ? (
                  <PanelFiltrosAvanzadosInventario
                    unaColumna
                    tipoEquipo={tipoActivo}
                    tieneUsuarioElegido={Boolean(usuarioId)}
                    valores={{
                      alcance_conjunto: alcanceConjunto,
                      tiene_responsable: tieneResponsable,
                      solo_uso_comun: soloUsoComun,
                      propiedad: propiedadEquipo,
                      calidad_datos: calidadDatos,
                      solo_con_tickets_abiertos: soloConTicketsAbiertos,
                      tiene_patrimonial: tienePatrimonial,
                      tiene_mac: tieneMac,
                      tiene_ip: tieneIp,
                      tiene_marca_modelo: tieneMarcaModelo,
                      tiene_tickets: tieneTickets,
                    }}
                    opcionesPropiedad={opcionesPropiedadEquipo}
                    mostrarSoloExcel={false}
                    disabled={pidiendo}
                    alCambiar={aplicarAvanzadoInventario}
                  />
                ) : (
                  /* Selector de dato faltante específico para Datos pendientes de inventario */
                  <div className="space-y-3 rounded-[var(--radius-control)] border border-border bg-surface p-3.5 dark:border-slate-700/70 dark:bg-[#141F33]">
                    <div>
                      <p className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-muted-foreground">
                        <AlertTriangle size={13} className="text-rose-500" aria-hidden="true" />
                        <span>Dato faltante específico</span>
                      </p>
                      <p className="mt-0.5 text-[11px] text-muted-foreground">
                        Deja «Cualquier dato faltante» para traer todos los incompletos, o elige un campo aplicable{tipoActivo ? ` a ${tipoActivo}` : ''}.
                      </p>
                    </div>
                    <div className="flex flex-wrap gap-1.5">
                      <button
                        type="button"
                        disabled={pidiendo}
                        aria-pressed={!campoFaltante}
                        onClick={() => setCampoFaltante('')}
                        className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-semibold transition-all ${
                          !campoFaltante
                            ? 'border-primary bg-primary text-primary-foreground shadow-2xs'
                            : 'border-border bg-surface-2/60 text-foreground hover:border-primary/40'
                        }`}
                      >
                        <ListChecks size={13} aria-hidden="true" />
                        <span>Cualquier dato faltante</span>
                      </button>
                      {CAMPOS_PRESENCIA_INVENTARIO.filter((c) => !c.requiereRed || equipoSoportaRed(tipoActivo)).map(({ campoBackend, etiqueta, Icono, tonoIcono }) => {
                        const activo = campoFaltante === campoBackend
                        return (
                          <button
                            key={campoBackend}
                            type="button"
                            disabled={pidiendo}
                            aria-pressed={activo}
                            onClick={() => setCampoFaltante(activo ? '' : campoBackend)}
                            className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-semibold transition-all ${
                              activo
                                ? 'border-rose-500 bg-rose-600 text-white shadow-2xs'
                                : 'border-border bg-surface-2/60 text-foreground hover:border-rose-400/50'
                            }`}
                          >
                            <Icono size={13} className={activo ? 'text-white' : tonoIcono} aria-hidden="true" />
                            <span>Sin {etiqueta.toLowerCase()}</span>
                          </button>
                        )
                      })}
                      <button
                        type="button"
                        disabled={pidiendo}
                        aria-pressed={campoFaltante === 'responsable_nombre'}
                        onClick={() =>
                          setCampoFaltante(campoFaltante === 'responsable_nombre' ? '' : 'responsable_nombre')
                        }
                        className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-semibold transition-all ${
                          campoFaltante === 'responsable_nombre'
                            ? 'border-rose-500 bg-rose-600 text-white shadow-2xs'
                            : 'border-border bg-surface-2/60 text-foreground hover:border-rose-400/50'
                        }`}
                      >
                        <UserX size={13} className={campoFaltante === 'responsable_nombre' ? 'text-white' : 'text-amber-600 dark:text-amber-400'} aria-hidden="true" />
                        <span>Sin responsable</span>
                      </button>
                    </div>
                  </div>
                )}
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
                    {tipo === 'tickets' ? (
                      <div className="space-y-2 rounded-lg border border-border/80 bg-surface-2/40 p-3">
                        <p className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-muted-foreground">
                          <Globe size={12} className="text-primary-strong" aria-hidden="true" />
                          <span>Enfoque del reporte (general o por tipo de incidencia)</span>
                        </p>
                        <div className="flex flex-wrap gap-1.5">
                          {[
                            { valor: '', etiqueta: 'Todos los tickets' },
                            { valor: 'equipo', etiqueta: 'Equipo específico' },
                            { valor: 'conjunto', etiqueta: 'Conjunto / PC' },
                            { valor: 'programa', etiqueta: 'Programa / sistema' },
                            { valor: 'servicio', etiqueta: 'Servicio general' },
                          ].map((op) => {
                            const activo = alcanceTicket === op.valor
                            return (
                              <button
                                key={op.etiqueta}
                                type="button"
                                disabled={pidiendo}
                                aria-pressed={activo}
                                onClick={() => cambiarAlcanceTicket(op.valor)}
                                className={`rounded-full border px-3 py-1 text-xs font-semibold transition-all ${
                                  activo
                                    ? 'border-primary bg-primary text-primary-foreground shadow-2xs'
                                    : 'border-border bg-surface text-foreground hover:border-primary/40'
                                }`}
                              >
                                {op.etiqueta}
                              </button>
                            )
                          })}
                        </div>
                        <p className="text-[11px] text-muted-foreground">
                          {alcanceTicket === 'equipo'
                            ? 'Solo incidencias de un equipo o componente individual: aplica tipo de equipo y fallas físicas.'
                            : alcanceTicket === 'conjunto'
                              ? 'Solo incidencias de una estación completa (Conjunto / PC): se ocultan tipo de equipo individual y falla física de componente.'
                              : alcanceTicket === 'programa'
                                ? 'Solo incidencias de programas o sistemas (SIAF, SIGA, Correo, etc.): se ocultan los filtros de hardware.'
                                : alcanceTicket === 'servicio'
                                  ? 'Solo incidencias de servicios generales (red, internet, energía, accesos): se ocultan los filtros de hardware y programas.'
                                  : 'Reporte general completo: incluye tickets de equipos, conjuntos, programas y servicios.'}
                        </p>
                      </div>
                    ) : null}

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
                          alCambiar={cambiarUsuario}
                        />
                      ) : null}
                      <SelectorCategoriaRico
                        etiqueta="Categoría"
                        valor={categoria}
                        categorias={listaCategorias}
                        placeholder="Todas las categorías"
                        incluirTodos
                        incluirSinClasificar
                        disabled={pidiendo || categorias.isPending}
                        alCambiar={setCategoria}
                      />
                      {soportaTipoEquipoTicket ? (
                        <>
                          <SelectorListaRico
                            etiqueta="Tipo de equipo"
                            valor={tipoActivo}
                            opciones={opcionesTipoEquipo}
                            placeholder="Todos los tipos"
                            placeholderBusqueda="Buscar tipo de equipo…"
                            Icono={Monitor}
                            disabled={pidiendo}
                            alCambiar={(v) => { setTipoActivo(v); setActivoId(''); setActivoEtiqueta('') }}
                          />
                          <SelectorEquipoRico
                            valor={activoId}
                            zonaId={zonaId}
                            oficinaId={oficinaId}
                            usuarioId={usuarioId}
                            tipoEquipo={tipoActivo}
                            nombreUsuario={usuarioSeleccionadoNombre}
                            disabled={pidiendo}
                            alCambiar={(id, item) => {
                              setActivoId(id)
                              setActivoEtiqueta(item ? `${item.nombre_equipo || item.tipo}${item.codigo_patrimonial ? ` · ${item.codigo_patrimonial}` : ''}` : '')
                            }}
                          />
                        </>
                      ) : null}
                      {soportaConjuntoTicket ? (
                        <SelectorConjuntoRico
                          valor={conjuntoId}
                          conjuntos={listaConjuntos}
                          nombreUsuario={tipo === 'tickets' ? usuarioSeleccionadoNombre : undefined}
                          disabled={pidiendo || conjuntos.isPending}
                          alCambiar={setConjuntoId}
                        />
                      ) : null}
                      {soportaSistemaAfectadoTicket ? (
                        <div className="flex flex-col gap-1">
                          <label htmlFor="reporte-sistema-afectado" className="text-xs font-semibold text-muted-foreground">
                            Programa o sistema afectado
                          </label>
                          <input
                            id="reporte-sistema-afectado"
                            type="text"
                            value={sistemaAfectado}
                            disabled={pidiendo}
                            onChange={(e) => setSistemaAfectado(e.target.value)}
                            placeholder="Ej. SIAF, SIGA, Correo, VPN…"
                            className="h-9 rounded-[var(--radius-control)] border border-border bg-surface px-3 text-sm text-foreground outline-none transition-colors focus:border-primary"
                          />
                        </div>
                      ) : null}
                      {tipo === 'tickets' ? (
                        <>
                          <SelectorListaRico
                            etiqueta="Origen del reporte"
                            valor={origenTicket}
                            opciones={[
                              { valor: 'usuario', etiqueta: 'Reportado por usuario' },
                              { valor: 'usuario_por_companero', etiqueta: 'Reportado por compañero' },
                              { valor: 'tecnico', etiqueta: 'Registrado por técnico TI' },
                              { valor: 'administrador', etiqueta: 'Registrado por admin TI' },
                            ]}
                            placeholder="Todos los orígenes"
                            placeholderBusqueda="Buscar origen…"
                            Icono={Inbox}
                            disabled={pidiendo}
                            alCambiar={setOrigenTicket}
                          />
                          <SelectorListaRico
                            etiqueta="Diagnóstico técnico"
                            valor={diagnosticoTicket}
                            opciones={[
                              { valor: 'con', etiqueta: 'Con diagnóstico registrado' },
                              { valor: 'sin', etiqueta: 'Sin diagnóstico registrado' },
                            ]}
                            placeholder="Todos"
                            placeholderBusqueda="Buscar…"
                            Icono={Activity}
                            disabled={pidiendo}
                            alCambiar={setDiagnosticoTicket}
                          />
                          {soportaFechaCierre ? (
                            <SelectorPeriodoRico
                              etiqueta="Filtrar fecha por"
                              valor={fechaPor}
                              opciones={OPCIONES_FECHA_TICKET}
                              alCambiar={(v) => setFechaPor(v === 'cierre' ? 'cierre' : 'creacion')}
                            />
                          ) : null}
                        </>
                      ) : (
                        <SelectorEstadoTicketRico
                          valor={estado}
                          alCambiar={setEstado}
                        />
                      )}
                    </div>

                    {tipo === 'tickets' ? (
                      <div className="space-y-3 border-t border-border/70 pt-3">
                        <div>
                          <p className="mb-1.5 flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-muted-foreground">
                            <Clock3 size={12} className="text-primary-strong" aria-hidden="true" />
                            <span>Estado de SLA</span>
                          </p>
                          <div className="flex flex-wrap gap-1.5">
                            {[
                              { valor: '', etiqueta: 'Todos', tono: '', soloActivo: false },
                              { valor: 'vencido', etiqueta: 'Vencido', tono: 'border-rose-500 bg-rose-600 text-white shadow-2xs', soloActivo: true },
                              { valor: 'riesgo', etiqueta: 'Por vencer (< 8h)', tono: 'border-amber-500 bg-amber-600 text-white shadow-2xs', soloActivo: true },
                              { valor: 'en_tiempo', etiqueta: 'En plazo', tono: 'border-emerald-500 bg-emerald-600 text-white shadow-2xs', soloActivo: true },
                              { valor: 'incumplido', etiqueta: 'Incumplió SLA', tono: 'border-rose-600 bg-rose-700 text-white shadow-2xs', soloActivo: false },
                            ]
                              .filter((op) => !op.soloActivo || soportaSlaActivo)
                              .map((op) => {
                                const activo = slaFiltro === op.valor
                                return (
                                  <button
                                    key={op.etiqueta}
                                    type="button"
                                    disabled={pidiendo}
                                    aria-pressed={activo}
                                    onClick={() => setSlaFiltro(op.valor)}
                                    className={`rounded-full border px-3 py-1 text-xs font-semibold transition-all ${
                                      activo
                                        ? op.tono || 'border-primary bg-primary text-primary-foreground shadow-2xs'
                                        : 'border-border bg-surface-2/60 text-foreground hover:border-primary/40'
                                    }`}
                                  >
                                    {op.etiqueta}
                                  </button>
                                )
                              })}
                          </div>
                          {!soportaSlaActivo ? (
                            <p className="mt-1.5 text-[11px] text-muted-foreground">
                              {esEstadoCerradoTicket
                                ? 'En tickets cerrados el reloj ya finalizó: solo aplica filtrar si incumplieron el SLA.'
                                : 'En tickets en espera el reloj de SLA está pausado.'}
                            </p>
                          ) : null}
                        </div>

                        <div className="grid gap-2.5 sm:grid-cols-2">
                          {soportaFallaFisicaTicket ? (
                            <label className="flex cursor-pointer items-start gap-2.5 rounded-lg border border-border/80 bg-surface-2/50 p-2.5 text-sm">
                              <input
                                type="checkbox"
                                checked={soloFallaFisica}
                                disabled={pidiendo}
                                onChange={(e) => setSoloFallaFisica(e.target.checked)}
                                className="mt-0.5 size-4 accent-primary"
                              />
                              <span>
                                <span className="flex items-center gap-1.5 font-medium">
                                  <Cpu size={13} className="text-cyan-600 dark:text-cyan-400" aria-hidden="true" />
                                  Solo fallas físicas confirmadas
                                </span>
                                <span className="block text-xs text-muted-foreground">Ideal para sustentar compra de repuestos o bajas.</span>
                              </span>
                            </label>
                          ) : null}

                          {soportaValoracion ? (
                            <label className="flex cursor-pointer items-start gap-2.5 rounded-lg border border-border/80 bg-surface-2/50 p-2.5 text-sm">
                              <input
                                type="checkbox"
                                checked={soloValorados}
                                disabled={pidiendo}
                                onChange={(e) => setSoloValorados(e.target.checked)}
                                className="mt-0.5 size-4 accent-primary"
                              />
                              <span>
                                <span className="flex items-center gap-1.5 font-medium">
                                  <Star size={13} className="text-amber-500" aria-hidden="true" />
                                  Solo tickets con valoración
                                </span>
                                <span className="block text-xs text-muted-foreground">Casos que ya tienen calificación de satisfacción del usuario.</span>
                              </span>
                            </label>
                          ) : null}

                          <label className="flex cursor-pointer items-start gap-2.5 rounded-lg border border-border/80 bg-surface-2/50 p-2.5 text-sm sm:col-span-2">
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
                        </div>
                      </div>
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
