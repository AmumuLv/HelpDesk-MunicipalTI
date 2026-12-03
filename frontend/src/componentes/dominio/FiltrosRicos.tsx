import { normalizarFiltro as normalizar } from '../../dominio/texto-filtro'
import { useState, type ReactNode } from 'react'
import {
  AlertTriangle,
  Building2,
  Calendar,
  Check,
  CheckCircle2,
  ChevronDown,
  Clock,
  Flame,
  Inbox,
  Info,
  List,
  MapPin,
  Pause,
  Play,
  Search,
  UserMinus,
  X,
} from 'lucide-react'

import { cn } from '../../lib/cn'
import { disponibilidadDe, normalizarEstadoEquipo, normalizarListaEstadosEquipo } from '../../dominio/estados'
import { etiquetaPropiedad } from '../../dominio/propiedad'
import { PopoverSimple } from '../base/Sobreposiciones'
import { AvatarTecnico } from './AvatarTecnico'
import { IconoTipoEquipo } from './IconoTipoEquipo'

// eslint-disable-next-line react-refresh/only-export-components
export function colorDeZona(indice?: number | null): string {
  return indice && indice >= 1 && indice <= 8 ? `var(--zona-${indice})` : 'var(--color-muted-foreground)'
}

/* ══ PRIMITIVAS REUTILIZABLES ═════════════════════════════════ */

export function FiltroRicoPopover({
  etiqueta,
  abierto,
  alCambiar,
  ancho = 'w-64',
  alineacion,
  activo,
  contenidoDisparador,
  children,
}: {
  etiqueta: string
  abierto: boolean
  alCambiar: (abierto: boolean) => void
  ancho?: string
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

export function BuscadorMini({ valor, alCambiar, placeholder }: { valor: string; alCambiar: (v: string) => void; placeholder: string }) {
  return (
    <div className="relative">
      <Search size={14} className="pointer-events-none absolute top-1/2 left-2.5 -translate-y-1/2 text-muted-foreground" aria-hidden />
      <input
        type="text"
        name="filtro-busqueda"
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

export function OpcionFila({ elegido, alElegir, children }: { elegido: boolean; alElegir: () => void; children: ReactNode }) {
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

/* ══ 1. SELECTOR DE ZONA CON COLOR PROPIO ═════════════════════ */

export type ItemZonaRico = { id: string; nombre: string; color_indice?: number | null }

export function SelectorZonaRico({
  etiqueta = 'Zona',
  valor,
  zonas,
  placeholder = 'Todas las zonas',
  alCambiar,
  alineacion,
}: {
  etiqueta?: string
  valor: string
  zonas: ItemZonaRico[]
  placeholder?: string
  alCambiar: (zonaId: string) => void
  alineacion?: 'inicio' | 'centro' | 'fin'
}) {
  const [abierto, setAbierto] = useState(false)
  const [buscar, setBuscar] = useState('')
  const activa = zonas.find(z => z.id === valor)
  const filtradas = buscar.trim()
    ? zonas.filter(z => normalizar(z.nombre).includes(normalizar(buscar)))
    : zonas

  return (
    <FiltroRicoPopover
      etiqueta={etiqueta}
      abierto={abierto}
      alCambiar={e => { setAbierto(e); if (!e) setBuscar('') }}
      ancho="w-64"
      alineacion={alineacion}
      activo={Boolean(valor)}
      contenidoDisparador={
        activa ? (
          <span className="flex min-w-0 items-center gap-2">
            <span className="size-2.5 shrink-0 rounded-full" style={{ backgroundColor: colorDeZona(activa.color_indice) }} aria-hidden />
            <span className="truncate font-medium text-foreground">{activa.nombre}</span>
          </span>
        ) : (
          <span className="truncate">{placeholder}</span>
        )
      }
    >
      <div className="space-y-2">
        {zonas.length > 5 ? <BuscadorMini valor={buscar} alCambiar={setBuscar} placeholder="Buscar zona…" /> : null}
        <div className="sin-barra max-h-60 space-y-0.5 overflow-y-auto">
          {!buscar ? (
            <OpcionFila elegido={!valor} alElegir={() => { alCambiar(''); setAbierto(false) }}>
              <span>{placeholder}</span>
            </OpcionFila>
          ) : null}
          {filtradas.map(z => {
            const color = colorDeZona(z.color_indice)
            return (
              <OpcionFila key={z.id} elegido={valor === z.id} alElegir={() => { alCambiar(z.id); setAbierto(false) }}>
                <span className="flex min-w-0 items-center gap-2">
                  <span
                    className="grid size-5 shrink-0 place-items-center rounded-full"
                    style={{ backgroundColor: `color-mix(in srgb, ${color} 22%, transparent)`, color }}
                    aria-hidden
                  >
                    <MapPin size={11} />
                  </span>
                  <span className="truncate">{z.nombre}</span>
                </span>
              </OpcionFila>
            )
          })}
          {filtradas.length === 0 ? <p className="px-2.5 py-2 text-xs text-muted-foreground">Sin coincidencias.</p> : null}
        </div>
      </div>
    </FiltroRicoPopover>
  )
}

/* ══ 2. SELECTOR DE OFICINA EN 2 LÍNEAS SIN DESBORDE ══════════ */

export type ItemOficinaRico = { id: string; nombre: string; zona_id?: string | null; zona_nombre?: string | null }

export function SelectorOficinaRico({
  etiqueta = 'Oficina',
  valor,
  oficinas,
  zonas = [],
  placeholder = 'Todas las oficinas',
  mostrarZona = true,
  alCambiar,
  alineacion,
}: {
  etiqueta?: string
  valor: string
  oficinas: ItemOficinaRico[]
  zonas?: ItemZonaRico[]
  placeholder?: string
  mostrarZona?: boolean
  alCambiar: (oficinaId: string) => void
  alineacion?: 'inicio' | 'centro' | 'fin'
}) {
  const [abierto, setAbierto] = useState(false)
  const [buscar, setBuscar] = useState('')
  const activa = oficinas.find(o => o.id === valor)
  const colorPorZonaId = new Map(zonas.map(z => [z.id, z.color_indice]))
  const colorPorZonaNombre = new Map(zonas.map(z => [normalizar(z.nombre), z.color_indice]))
  const filtradas = buscar.trim()
    ? oficinas.filter(o => normalizar(`${o.nombre} ${o.zona_nombre ?? ''}`).includes(normalizar(buscar)))
    : oficinas

  return (
    <FiltroRicoPopover
      etiqueta={etiqueta}
      abierto={abierto}
      alCambiar={e => { setAbierto(e); if (!e) setBuscar('') }}
      ancho="w-72"
      alineacion={alineacion}
      activo={Boolean(valor)}
      contenidoDisparador={
        activa ? (
          <span className="flex min-w-0 items-center gap-1.5">
            <Building2 size={14} className="shrink-0 text-primary" aria-hidden />
            <span className="truncate font-medium text-foreground">{activa.nombre}</span>
          </span>
        ) : (
          <span className="truncate">{placeholder}</span>
        )
      }
    >
      <div className="space-y-2">
        {oficinas.length > 5 ? <BuscadorMini valor={buscar} alCambiar={setBuscar} placeholder="Buscar oficina…" /> : null}
        <div className="sin-barra max-h-60 space-y-0.5 overflow-y-auto">
          {!buscar ? (
            <OpcionFila elegido={!valor} alElegir={() => { alCambiar(''); setAbierto(false) }}>
              <span>{placeholder}</span>
            </OpcionFila>
          ) : null}
          {filtradas.map(o => {
            const indice = (o.zona_id ? colorPorZonaId.get(o.zona_id) : undefined)
              ?? (o.zona_nombre ? colorPorZonaNombre.get(normalizar(o.zona_nombre)) : undefined)
            const colorZ = colorDeZona(indice)
            return (
              <OpcionFila key={o.id} elegido={valor === o.id} alElegir={() => { alCambiar(o.id); setAbierto(false) }}>
                <span className="flex min-w-0 items-start gap-2">
                  <Building2 size={13} className="mt-0.5 shrink-0 text-primary/80" aria-hidden />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate font-semibold text-foreground">{o.nombre}</span>
                    {mostrarZona && o.zona_nombre ? (
                      <span
                        className="mt-0.5 inline-flex max-w-full items-center gap-1.5 rounded-full px-1.5 py-px text-[10px] font-semibold"
                        style={{
                          backgroundColor: `color-mix(in srgb, ${colorZ} 16%, transparent)`,
                          color: `color-mix(in srgb, ${colorZ} 55%, var(--color-foreground))`,
                        }}
                      >
                        <span className="size-1.5 shrink-0 rounded-full" style={{ backgroundColor: colorZ }} aria-hidden />
                        <span className="truncate">{o.zona_nombre}</span>
                      </span>
                    ) : null}
                  </span>
                </span>
              </OpcionFila>
            )
          })}
          {filtradas.length === 0 ? <p className="px-2.5 py-2 text-xs text-muted-foreground">Sin coincidencias.</p> : null}
        </div>
      </div>
    </FiltroRicoPopover>
  )
}

/* ══ 3. SELECTOR DE ESTADO DE TICKET CON COLORES E ICONOS ═════ */

const ESTADOS_TICKET = [
  { valor: 'nuevo', etiqueta: 'Nuevo', color: '#2563EB', Icono: Inbox },
  { valor: 'en_progreso', etiqueta: 'En progreso', color: '#0284C7', Icono: Play },
  { valor: 'en_espera', etiqueta: 'En espera', color: '#D97706', Icono: Pause },
  { valor: 'cerrado', etiqueta: 'Cerrado', color: '#64748B', Icono: CheckCircle2 },
] as const

export function SelectorEstadoTicketRico({
  valor,
  alCambiar,
}: {
  valor: string
  alCambiar: (estado: string) => void
}) {
  const [abierto, setAbierto] = useState(false)
  const activo = ESTADOS_TICKET.find(e => e.valor === valor)

  return (
    <FiltroRicoPopover
      etiqueta="Estado"
      abierto={abierto}
      alCambiar={setAbierto}
      ancho="w-56"
      activo={Boolean(valor)}
      contenidoDisparador={
        activo ? (
          <span className="flex min-w-0 items-center gap-2">
            <span className="size-2.5 shrink-0 rounded-full" style={{ backgroundColor: activo.color }} aria-hidden />
            <span className="truncate font-medium text-foreground">{activo.etiqueta}</span>
          </span>
        ) : (
          <span className="truncate">Todos los estados</span>
        )
      }
    >
      <div className="space-y-0.5">
        <OpcionFila elegido={!valor} alElegir={() => { alCambiar(''); setAbierto(false) }}>
          <span>Todos los estados</span>
        </OpcionFila>
        {ESTADOS_TICKET.map(({ valor: v, etiqueta, color, Icono }) => (
          <OpcionFila key={v} elegido={valor === v} alElegir={() => { alCambiar(v); setAbierto(false) }}>
            <span className="flex items-center gap-2">
              <span
                className="grid size-5 shrink-0 place-items-center rounded-full"
                style={{ backgroundColor: `color-mix(in srgb, ${color} 18%, transparent)`, color }}
                aria-hidden
              >
                <Icono size={11} />
              </span>
              <span>{etiqueta}</span>
            </span>
          </OpcionFila>
        ))}
      </div>
    </FiltroRicoPopover>
  )
}

/* ══ 4. SELECTOR DE PRIORIDAD CON COLORES SEMÁNTICOS ══════════ */

const PRIORIDADES_TICKET = [
  { valor: 'critica', etiqueta: 'Crítica', color: '#DC2626', Icono: Flame },
  { valor: 'alta', etiqueta: 'Alta', color: '#D97706', Icono: AlertTriangle },
  { valor: 'media', etiqueta: 'Media', color: '#2563EB', Icono: Info },
  { valor: 'baja', etiqueta: 'Baja', color: '#059669', Icono: Clock },
] as const

export function SelectorPrioridadRico({
  valor,
  alCambiar,
}: {
  valor: string
  alCambiar: (prioridad: string) => void
}) {
  const [abierto, setAbierto] = useState(false)
  const activa = PRIORIDADES_TICKET.find(p => p.valor === valor)

  return (
    <FiltroRicoPopover
      etiqueta="Prioridad"
      abierto={abierto}
      alCambiar={setAbierto}
      ancho="w-52"
      activo={Boolean(valor)}
      contenidoDisparador={
        activa ? (
          <span className="flex min-w-0 items-center gap-2">
            <activa.Icono size={14} className="shrink-0" style={{ color: activa.color }} aria-hidden />
            <span className="truncate font-medium text-foreground">{activa.etiqueta}</span>
          </span>
        ) : (
          <span className="truncate">Todas</span>
        )
      }
    >
      <div className="space-y-0.5">
        <OpcionFila elegido={!valor} alElegir={() => { alCambiar(''); setAbierto(false) }}>
          <span>Todas las prioridades</span>
        </OpcionFila>
        {PRIORIDADES_TICKET.map(({ valor: v, etiqueta, color, Icono }) => (
          <OpcionFila key={v} elegido={valor === v} alElegir={() => { alCambiar(v); setAbierto(false) }}>
            <span className="flex items-center gap-2">
              <span
                className="grid size-5 shrink-0 place-items-center rounded-full"
                style={{ backgroundColor: `color-mix(in srgb, ${color} 18%, transparent)`, color }}
                aria-hidden
              >
                <Icono size={11} />
              </span>
              <span>{etiqueta}</span>
            </span>
          </OpcionFila>
        ))}
      </div>
    </FiltroRicoPopover>
  )
}

/* ══ 5. SELECTOR DE TÉCNICO CON AVATAR Y SIN ASIGNAR ══════════ */

export type ItemTecnicoRico = { id: string; nombre: string; tiene_foto?: boolean }

export function SelectorTecnicoRico({
  valor,
  tecnicos,
  alCambiar,
}: {
  valor: string
  tecnicos: ItemTecnicoRico[]
  alCambiar: (tecnicoId: string) => void
}) {
  const [abierto, setAbierto] = useState(false)
  const [buscar, setBuscar] = useState('')
  const activo = tecnicos.find(t => t.id === valor)
  const filtrados = buscar.trim()
    ? tecnicos.filter(t => normalizar(t.nombre).includes(normalizar(buscar)))
    : tecnicos

  return (
    <FiltroRicoPopover
      etiqueta="Técnico"
      abierto={abierto}
      alCambiar={e => { setAbierto(e); if (!e) setBuscar('') }}
      ancho="w-72"
      activo={Boolean(valor)}
      contenidoDisparador={
        valor === '__sin_asignar__' ? (
          <span className="flex min-w-0 items-center gap-1.5 text-warning-strong">
            <UserMinus size={14} className="shrink-0" aria-hidden />
            <span className="truncate font-medium">Sin asignar</span>
          </span>
        ) : activo ? (
          <span className="flex min-w-0 items-center gap-2">
            <AvatarTecnico id={activo.id} nombre={activo.nombre} tieneFoto={activo.tiene_foto} tamano="sm" />
            <span className="truncate font-medium text-foreground">{activo.nombre}</span>
          </span>
        ) : (
          <span className="truncate">Todos los técnicos</span>
        )
      }
    >
      <div className="space-y-2">
        {tecnicos.length > 5 ? <BuscadorMini valor={buscar} alCambiar={setBuscar} placeholder="Buscar técnico…" /> : null}
        <div className="sin-barra max-h-60 space-y-0.5 overflow-y-auto">
          {!buscar ? (
            <>
              <OpcionFila elegido={!valor} alElegir={() => { alCambiar(''); setAbierto(false) }}>
                <span>Todos los técnicos</span>
              </OpcionFila>
              <OpcionFila elegido={valor === '__sin_asignar__'} alElegir={() => { alCambiar('__sin_asignar__'); setAbierto(false) }}>
                <span className="flex items-center gap-2 text-warning-strong">
                  <span className="grid size-6 shrink-0 place-items-center rounded-full bg-warning-soft">
                    <UserMinus size={12} aria-hidden />
                  </span>
                  <span className="font-semibold">Sin asignar</span>
                </span>
              </OpcionFila>
            </>
          ) : null}
          {filtrados.map(t => (
            <OpcionFila key={t.id} elegido={valor === t.id} alElegir={() => { alCambiar(t.id); setAbierto(false) }}>
              <span className="flex min-w-0 items-center gap-2">
                <AvatarTecnico id={t.id} nombre={t.nombre} tieneFoto={t.tiene_foto} tamano="sm" />
                <span className="truncate">{t.nombre}</span>
              </span>
            </OpcionFila>
          ))}
          {filtrados.length === 0 ? <p className="px-2.5 py-2 text-xs text-muted-foreground">Sin coincidencias.</p> : null}
        </div>
      </div>
    </FiltroRicoPopover>
  )
}

/* ══ 6. SELECTOR DE PERIODO / FECHA CON ICONO ═════════════════ */

export function SelectorPeriodoRico({
  etiqueta = 'Periodo',
  valor,
  opciones,
  placeholder,
  alCambiar,
  alineacion,
}: {
  etiqueta?: string
  valor: string
  opciones: ReadonlyArray<{ valor: string; etiqueta: string }>
  placeholder?: string
  alCambiar: (valor: string) => void
  alineacion?: 'inicio' | 'centro' | 'fin'
}) {
  const [abierto, setAbierto] = useState(false)
  const activa = opciones.find(o => o.valor === valor)

  return (
    <FiltroRicoPopover
      etiqueta={etiqueta}
      abierto={abierto}
      alCambiar={setAbierto}
      ancho="w-56"
      alineacion={alineacion}
      activo={Boolean(valor)}
      contenidoDisparador={
        <span className="flex min-w-0 items-center gap-1.5">
          <Calendar size={14} className={cn('shrink-0', activa ? 'text-primary' : 'text-muted-foreground')} aria-hidden />
          <span className={cn('truncate', activa ? 'font-medium text-foreground' : 'text-muted-foreground')}>
            {activa?.etiqueta ?? placeholder ?? 'Todos'}
          </span>
        </span>
      }
    >
      <div className="space-y-0.5">
        {placeholder ? (
          <OpcionFila elegido={!valor} alElegir={() => { alCambiar(''); setAbierto(false) }}>
            <span>{placeholder}</span>
          </OpcionFila>
        ) : null}
        {opciones.map(op => (
          <OpcionFila key={op.valor} elegido={valor === op.valor} alElegir={() => { alCambiar(op.valor); setAbierto(false) }}>
            <span className="flex items-center gap-2">
              <Calendar size={12} className="shrink-0 text-muted-foreground" aria-hidden />
              <span>{op.etiqueta}</span>
            </span>
          </OpcionFila>
        ))}
      </div>
    </FiltroRicoPopover>
  )
}

/* ══ 7. SELECTOR AGRUPAR POR (EQUIPOS) ════════════════════════ */

const OPCIONES_AGRUPAR = [
  { valor: 'oficina', etiqueta: 'Por oficina', Icono: Building2 },
  { valor: 'zona', etiqueta: 'Por zona', Icono: MapPin },
  { valor: 'ninguno', etiqueta: 'Sin agrupar', Icono: List },
] as const

export function SelectorAgruparRico({
  valor,
  alCambiar,
}: {
  valor: string
  alCambiar: (valor: string) => void
}) {
  const [abierto, setAbierto] = useState(false)
  const activa = OPCIONES_AGRUPAR.find(o => o.valor === valor) ?? OPCIONES_AGRUPAR[0]
  const IconoActivo = activa.Icono

  return (
    <FiltroRicoPopover
      etiqueta="Agrupar por"
      abierto={abierto}
      alCambiar={setAbierto}
      ancho="w-48"
      alineacion="fin"
      activo={valor !== 'oficina'}
      contenidoDisparador={
        <span className="flex min-w-0 items-center gap-1.5">
          <IconoActivo size={14} className="shrink-0 text-primary" aria-hidden />
          <span className="truncate font-medium text-foreground">{activa.etiqueta}</span>
        </span>
      }
    >
      <div className="space-y-0.5">
        {OPCIONES_AGRUPAR.map(({ valor: v, etiqueta, Icono }) => (
          <OpcionFila key={v} elegido={valor === v} alElegir={() => { alCambiar(v); setAbierto(false) }}>
            <span className="flex items-center gap-2">
              <Icono size={13} className="shrink-0 text-muted-foreground" aria-hidden />
              <span>{etiqueta}</span>
            </span>
          </OpcionFila>
        ))}
      </div>
    </FiltroRicoPopover>
  )
}

/* ══ 8. SELECTOR DE TIPO DE EQUIPO CON ICONO A COLOR ══════════ */

export function SelectorTipoEquipoRico({
  etiqueta = 'Tipo de equipo',
  valor,
  opciones,
  disabled,
  alCambiar,
}: {
  etiqueta?: string
  valor: string
  opciones: ReadonlyArray<{ valor: string; etiqueta: string }>
  disabled?: boolean
  alCambiar: (valor: string) => void
}) {
  const [abierto, setAbierto] = useState(false)
  const [buscar, setBuscar] = useState('')
  const filtradas = buscar.trim()
    ? opciones.filter(o => normalizar(o.etiqueta).includes(normalizar(buscar)))
    : opciones

  return (
    <div className={disabled ? 'pointer-events-none opacity-60' : undefined}>
      <FiltroRicoPopover
        etiqueta={etiqueta}
        abierto={abierto}
        alCambiar={e => { setAbierto(e); if (!e) setBuscar('') }}
        ancho="w-64"
        activo={Boolean(valor)}
        contenidoDisparador={
          valor ? (
            <span className="flex min-w-0 items-center gap-2">
              <IconoTipoEquipo tipo={valor} tamano={15} />
              <span className="truncate font-medium text-foreground">{valor}</span>
            </span>
          ) : (
            <span className="truncate">Seleccionar tipo</span>
          )
        }
      >
        <div className="space-y-2">
          <BuscadorMini valor={buscar} alCambiar={setBuscar} placeholder="Buscar tipo…" />
          <div className="sin-barra max-h-60 space-y-0.5 overflow-y-auto">
            {filtradas.map(op => (
              <OpcionFila key={op.valor} elegido={valor === op.valor} alElegir={() => { alCambiar(op.valor); setAbierto(false) }}>
                <span className="flex min-w-0 items-center gap-2">
                  <IconoTipoEquipo tipo={op.valor} tamano={15} />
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

/* ══ 9. SELECTOR DE ESTADO DE EQUIPO CON PUNTO DE COLOR ═══════ */

function colorDotEquipo(estado: string): string {
  const tono = disponibilidadDe(estado).tono
  if (tono === 'success') return '#10B981'
  if (tono === 'warning') return '#F59E0B'
  if (tono === 'destructive') return '#EF4444'
  if (tono === 'info') return '#0EA5E9'
  if (tono === 'ai') return '#8B5CF6'
  return '#64748B'
}

export function SelectorEstadoEquipoRico({
  etiqueta = 'Estado del equipo',
  valor,
  opciones,
  placeholder = 'Sin definir',
  disabled,
  alCambiar,
}: {
  etiqueta?: string
  valor: string
  opciones: ReadonlyArray<{ valor: string; etiqueta: string }>
  placeholder?: string
  disabled?: boolean
  alCambiar: (valor: string) => void
}) {
  const [abierto, setAbierto] = useState(false)
  const valorCanon = normalizarEstadoEquipo(valor)
  const opcionesLimpias = normalizarListaEstadosEquipo(
    valorCanon ? [...opciones, { valor: valorCanon, etiqueta: valorCanon }] : opciones,
  )

  return (
    <div className={disabled ? 'pointer-events-none opacity-60' : undefined}>
      <FiltroRicoPopover
        etiqueta={etiqueta}
        abierto={abierto}
        alCambiar={setAbierto}
        ancho="w-60"
        activo={Boolean(valorCanon)}
        contenidoDisparador={
          valorCanon ? (
            <span className="flex min-w-0 items-center gap-2">
              <span className="size-2.5 shrink-0 rounded-full" style={{ backgroundColor: colorDotEquipo(valorCanon) }} aria-hidden />
              <span className="truncate font-medium text-foreground">{valorCanon}</span>
            </span>
          ) : (
            <span className="truncate">{placeholder}</span>
          )
        }
      >
        <div className="space-y-0.5">
          <OpcionFila elegido={!valorCanon} alElegir={() => { alCambiar(''); setAbierto(false) }}>
            <span>{placeholder}</span>
          </OpcionFila>
          {opcionesLimpias.map(op => (
            <OpcionFila key={op.valor} elegido={valorCanon === op.valor} alElegir={() => { alCambiar(op.valor); setAbierto(false) }}>
              <span className="flex min-w-0 items-center gap-2">
                <span className="size-2.5 shrink-0 rounded-full" style={{ backgroundColor: colorDotEquipo(op.valor) }} aria-hidden />
                <span className="truncate">{op.etiqueta}</span>
              </span>
            </OpcionFila>
          ))}
        </div>
      </FiltroRicoPopover>
    </div>
  )
}

/* ══ 10. SELECTOR DE PROPIEDAD DEL EQUIPO ═════════════════════ */

export function SelectorPropiedadRico({
  etiqueta = 'Propiedad',
  valor,
  opciones,
  placeholder = 'Sin definir',
  disabled,
  alCambiar,
}: {
  etiqueta?: string
  valor: string
  opciones: ReadonlyArray<{ valor: string; etiqueta: string }>
  placeholder?: string
  disabled?: boolean
  alCambiar: (valor: string) => void
}) {
  const [abierto, setAbierto] = useState(false)

  return (
    <div className={disabled ? 'pointer-events-none opacity-60' : undefined}>
      <FiltroRicoPopover
        etiqueta={etiqueta}
        abierto={abierto}
        alCambiar={setAbierto}
        ancho="w-60"
        activo={Boolean(valor)}
        contenidoDisparador={
          valor ? (
            <span className="flex min-w-0 items-center gap-1.5">
              <Building2 size={14} className="shrink-0 text-primary" aria-hidden />
              <span className="truncate font-medium text-foreground">{etiquetaPropiedad(valor)}</span>
            </span>
          ) : (
            <span className="truncate">{placeholder}</span>
          )
        }
      >
        <div className="space-y-0.5">
          <OpcionFila elegido={!valor} alElegir={() => { alCambiar(''); setAbierto(false) }}>
            <span>{placeholder}</span>
          </OpcionFila>
          {opciones.map(op => (
            <OpcionFila key={op.valor} elegido={valor === op.valor} alElegir={() => { alCambiar(op.valor); setAbierto(false) }}>
              <span className="flex min-w-0 items-center gap-2">
                <Building2 size={13} className="shrink-0 text-muted-foreground" aria-hidden />
                <span className="truncate">{etiquetaPropiedad(op.etiqueta)}</span>
              </span>
            </OpcionFila>
          ))}
        </div>
      </FiltroRicoPopover>
    </div>
  )
}

/* ══ 11. SELECTOR DE RESPONSABLE CON AVATAR ═══════════════════ */

export function SelectorResponsableRico({
  etiqueta = 'Responsable',
  valor,
  personas,
  placeholder = 'Sin responsable',
  disabled,
  alCambiar,
}: {
  etiqueta?: string
  valor: string
  personas: ItemTecnicoRico[]
  placeholder?: string
  disabled?: boolean
  alCambiar: (id: string) => void
}) {
  const [abierto, setAbierto] = useState(false)
  const [buscar, setBuscar] = useState('')
  const activa = personas.find(p => p.id === valor)
  const filtradas = buscar.trim()
    ? personas.filter(p => normalizar(p.nombre).includes(normalizar(buscar)))
    : personas

  return (
    <div className={disabled ? 'pointer-events-none opacity-60' : undefined}>
      <FiltroRicoPopover
        etiqueta={etiqueta}
        abierto={abierto}
        alCambiar={e => { setAbierto(e); if (!e) setBuscar('') }}
        ancho="w-72"
        activo={Boolean(activa)}
        contenidoDisparador={
          activa ? (
            <span className="flex min-w-0 items-center gap-2">
              <AvatarTecnico id={activa.id} nombre={activa.nombre} tieneFoto={activa.tiene_foto} tamano="sm" />
              <span className="truncate font-medium text-foreground">{activa.nombre}</span>
            </span>
          ) : (
            <span className="truncate">{placeholder}</span>
          )
        }
      >
        <div className="space-y-2">
          {personas.length > 5 ? <BuscadorMini valor={buscar} alCambiar={setBuscar} placeholder="Buscar persona…" /> : null}
          <div className="sin-barra max-h-60 space-y-0.5 overflow-y-auto">
            {!buscar ? (
              <OpcionFila elegido={!valor} alElegir={() => { alCambiar(''); setAbierto(false) }}>
                <span>{placeholder}</span>
              </OpcionFila>
            ) : null}
            {filtradas.map(p => (
              <OpcionFila key={p.id} elegido={valor === p.id} alElegir={() => { alCambiar(p.id); setAbierto(false) }}>
                <span className="flex min-w-0 items-center gap-2">
                  <AvatarTecnico id={p.id} nombre={p.nombre} tieneFoto={p.tiene_foto} tamano="sm" />
                  <span className="truncate">{p.nombre}</span>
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
