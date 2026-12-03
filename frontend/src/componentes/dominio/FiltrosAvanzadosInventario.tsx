import {
  AlertTriangle,
  Barcode,
  Box,
  Boxes,
  Building2,
  Check,
  CheckCircle2,
  Cpu,
  Globe,
  Layers3,
  ListChecks,
  Tag,
  Ticket,
  UserCheck,
  UserRound,
  Users,
  type LucideIcon,
} from 'lucide-react'
import type { ReactNode } from 'react'
import { cn } from '../../lib/cn'

export type ValorPresencia = '' | 'con' | 'sin'
export type ValorCalidadDatos = '' | 'completos' | 'incompletos'
export type ValorAlcanceConjunto = '' | 'agrupados' | 'independientes'

export interface ValoresAvanzadosInventario {
  alcance_conjunto?: ValorAlcanceConjunto
  tiene_responsable?: ValorPresencia
  solo_uso_comun?: boolean
  responsables_pendientes?: boolean
  propiedad?: string
  calidad_datos?: ValorCalidadDatos
  solo_faltantes?: boolean
  solo_con_tickets_abiertos?: boolean
  tiene_patrimonial?: ValorPresencia
  tiene_mac?: ValorPresencia
  tiene_ip?: ValorPresencia
  tiene_marca_modelo?: ValorPresencia
  tiene_tickets?: ValorPresencia
}

// eslint-disable-next-line react-refresh/only-export-components
export function equipoSoportaRed(tipo?: string): boolean {
  const t = (tipo ?? '').trim().toLowerCase()
  if (!t) return true
  if (/(monitor|pantalla|teclado|mouse|rat[oó]n|estabilizador|ups|parlante|altavoz|supresor|webcam|proyector|aud[ií]fono|micr[oó]fono|regleta)/.test(t)) {
    return false
  }
  return true
}

// eslint-disable-next-line react-refresh/only-export-components
export const CAMPOS_PRESENCIA_INVENTARIO: {
  clave: 'tiene_patrimonial' | 'tiene_mac' | 'tiene_ip' | 'tiene_marca_modelo'
  etiqueta: string
  campoBackend: string
  requiereRed?: boolean
  Icono: LucideIcon
  tonoIcono: string
}[] = [
  { clave: 'tiene_patrimonial', etiqueta: 'Código patrimonial', campoBackend: 'codigo_patrimonial', Icono: Barcode, tonoIcono: 'text-violet-600 dark:text-violet-400' },
  { clave: 'tiene_marca_modelo', etiqueta: 'Marca y modelo', campoBackend: 'marca_modelo', Icono: Tag, tonoIcono: 'text-amber-600 dark:text-amber-400' },
  { clave: 'tiene_mac', etiqueta: 'Dirección MAC', campoBackend: 'direccion_mac', requiereRed: true, Icono: Cpu, tonoIcono: 'text-cyan-600 dark:text-cyan-400' },
  { clave: 'tiene_ip', etiqueta: 'Dirección IP', campoBackend: 'direccion_ip', requiereRed: true, Icono: Globe, tonoIcono: 'text-blue-600 dark:text-blue-400' },
]

function etiquetaPropiedad(valor: string): string {
  const limpio = valor.trim()
  if (/^mpc$/i.test(limpio)) return 'Propiedad MPC'
  return limpio
}

function TarjetaToggle({
  activo,
  icono,
  titulo,
  descripcion,
  alAlternar,
  disabled,
}: {
  activo: boolean
  icono: ReactNode
  titulo: string
  descripcion: string
  alAlternar: () => void
  disabled?: boolean
}) {
  return (
    <button
      type="button"
      aria-pressed={activo}
      disabled={disabled}
      onClick={alAlternar}
      className={cn(
        'flex w-full items-start gap-2.5 rounded-[var(--radius-control)] border px-3 py-2.5 text-left transition-all disabled:opacity-50',
        activo
          ? 'border-primary/50 bg-primary-soft/75 shadow-2xs dark:border-primary/60 dark:bg-primary/15'
          : 'border-border bg-surface-2/40 hover:border-primary/35 hover:bg-surface-2/80 dark:border-slate-700/70 dark:bg-[#0D1424]/70',
      )}
    >
      <span
        className={cn(
          'mt-0.5 flex size-7 shrink-0 items-center justify-center rounded-lg transition-colors',
          activo
            ? 'bg-primary text-primary-foreground'
            : 'bg-surface text-muted-foreground dark:bg-slate-800',
        )}
      >
        {activo ? <Check size={14} aria-hidden /> : icono}
      </span>
      <span className="min-w-0 flex-1">
        <span className="block text-xs font-bold text-foreground">{titulo}</span>
        <span className="mt-0.5 block text-[11px] leading-snug text-muted-foreground">{descripcion}</span>
      </span>
    </button>
  )
}

function SegmentoTriple<T extends string>({
  valor,
  opciones,
  alCambiar,
  disabled,
  compacto = false,
}: {
  valor: T
  opciones: { valor: T; etiqueta: string; Icono?: LucideIcon; tonoActivo?: string }[]
  alCambiar: (nuevo: T) => void
  disabled?: boolean
  compacto?: boolean
}) {
  return (
    <div className="inline-flex flex-wrap items-center gap-1 rounded-lg border border-border bg-surface-2/70 p-0.5 dark:border-slate-700/80 dark:bg-[#0D1424]">
      {opciones.map((op) => {
        const activo = valor === op.valor
        const Icono = op.Icono
        return (
          <button
            key={op.etiqueta}
            type="button"
            disabled={disabled}
            aria-pressed={activo}
            onClick={() => alCambiar(op.valor)}
            className={cn(
              'inline-flex items-center gap-1 rounded-md font-semibold transition-all disabled:opacity-50',
              compacto ? 'px-2 py-1 text-[11px]' : 'px-2.5 py-1.5 text-xs',
              activo
                ? op.tonoActivo || 'bg-primary text-primary-foreground shadow-2xs'
                : 'text-muted-foreground hover:bg-surface hover:text-foreground dark:hover:bg-slate-800/80',
            )}
          >
            {Icono ? <Icono size={compacto ? 11 : 13} className="shrink-0" aria-hidden /> : null}
            <span>{op.etiqueta}</span>
          </button>
        )
      })}
    </div>
  )
}

interface PropsPanelAvanzado {
  valores: ValoresAvanzadosInventario
  alCambiar: (cambios: Record<string, string>) => void
  opcionesPropiedad?: { valor: string; etiqueta: string }[]
  tipoEquipo?: string
  tieneUsuarioElegido?: boolean
  mostrarSoloExcel?: boolean
  mostrarTicketsAbiertos?: boolean
  mostrarCalidadGeneral?: boolean
  unaColumna?: boolean
  disabled?: boolean
}

export function PanelFiltrosAvanzadosInventario({
  valores,
  alCambiar,
  opcionesPropiedad = [],
  tipoEquipo,
  tieneUsuarioElegido = false,
  mostrarSoloExcel = true,
  mostrarTicketsAbiertos = true,
  mostrarCalidadGeneral = true,
  unaColumna = false,
  disabled = false,
}: PropsPanelAvanzado) {
  const calidadActual: ValorCalidadDatos =
    valores.calidad_datos || (valores.solo_faltantes ? 'incompletos' : '')
  const soportaRed = equipoSoportaRed(tipoEquipo)
  const camposVisibles = CAMPOS_PRESENCIA_INVENTARIO.filter((c) => !c.requiereRed || soportaRed)

  return (
    <div className={cn('grid gap-3', unaColumna ? 'grid-cols-1' : 'md:grid-cols-2')}>
      {/* ══ COLUMNA 1: ASIGNACIÓN, AGRUPACIÓN Y PROPIEDAD ══ */}
      <div className="space-y-3 rounded-[var(--radius-control)] border border-border bg-surface p-3.5 dark:border-slate-700/70 dark:bg-[#141F33]">
        <h3 className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-muted-foreground">
          <UserRound size={13} className="text-primary" aria-hidden />
          <span>Asignación, agrupación y propiedad</span>
        </h3>

        {/* Agrupación física */}
        <div className="space-y-1.5">
          <span className="flex items-center gap-1.5 text-[11px] font-semibold text-muted-foreground">
            <Boxes size={12} className="text-indigo-600 dark:text-indigo-400" aria-hidden />
            Agrupación física
          </span>
          <SegmentoTriple<ValorAlcanceConjunto>
            valor={valores.alcance_conjunto ?? ''}
            disabled={disabled}
            opciones={[
              { valor: '', etiqueta: 'Todos', Icono: Layers3 },
              { valor: 'agrupados', etiqueta: 'En conjunto (PC)', Icono: Boxes },
              { valor: 'independientes', etiqueta: 'Independientes', Icono: Box },
            ]}
            alCambiar={(nuevo) => alCambiar({ alcance_conjunto: nuevo })}
          />
          <p className="text-[10.5px] leading-snug text-muted-foreground">
            Independientes: equipos fuera de un conjunto (laptops, impresoras, routers), tengan o no responsable.
          </p>
        </div>

        {/* Asignación / Uso (se oculta si ya eligió una persona específica) */}
        {!tieneUsuarioElegido ? (
          <>
            <div className="space-y-1.5">
              <span className="flex items-center gap-1.5 text-[11px] font-semibold text-muted-foreground">
                <Users size={12} className="text-blue-600 dark:text-blue-400" aria-hidden />
                Asignación / Uso
              </span>
              <SegmentoTriple<ValorPresencia>
                valor={valores.tiene_responsable || (valores.solo_uso_comun ? 'sin' : '')}
                disabled={disabled}
                opciones={[
                  { valor: '', etiqueta: 'Todos', Icono: Users },
                  {
                    valor: 'con',
                    etiqueta: 'Asignado a persona',
                    Icono: UserCheck,
                    tonoActivo: 'bg-emerald-600 text-white shadow-2xs',
                  },
                  {
                    valor: 'sin',
                    etiqueta: 'Uso compartido (oficina)',
                    Icono: Building2,
                    tonoActivo: 'bg-amber-600 text-white shadow-2xs',
                  },
                ]}
                alCambiar={(nuevo) =>
                  alCambiar({
                    tiene_responsable: nuevo,
                    solo_uso_comun: '',
                  })
                }
              />
            </div>

            {mostrarSoloExcel ? (
              <div className="space-y-2 border-t border-border/70 pt-2.5">
                <TarjetaToggle
                  activo={Boolean(valores.responsables_pendientes)}
                  disabled={disabled}
                  icono={<UserRound size={14} aria-hidden />}
                  titulo="Responsable solo en Excel"
                  descripcion="Tienen nombre importado del Excel, pero aún no están enlazados a una cuenta."
                  alAlternar={() =>
                    alCambiar({ responsables_pendientes: valores.responsables_pendientes ? '' : '1' })
                  }
                />
              </div>
            ) : null}
          </>
        ) : null}

        {opcionesPropiedad.length > 0 ? (
          <div className="space-y-1.5 border-t border-border/70 pt-2.5">
            <span className="block text-[11px] font-semibold text-muted-foreground">Propiedad del equipo</span>
            <div className="flex flex-wrap gap-1.5">
              {opcionesPropiedad.map((prop) => {
                const activo = valores.propiedad === prop.valor
                return (
                  <button
                    key={prop.valor}
                    type="button"
                    disabled={disabled}
                    aria-pressed={activo}
                    onClick={() => alCambiar({ propiedad: activo ? '' : prop.valor })}
                    className={cn(
                      'inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs font-semibold transition-all disabled:opacity-50',
                      activo
                        ? 'border-primary bg-primary text-primary-foreground shadow-2xs'
                        : 'border-border bg-surface-2/60 text-foreground hover:border-primary/40 hover:bg-primary-soft/50 dark:border-slate-700',
                    )}
                  >
                    {prop.etiqueta.toLowerCase().includes('personal') ? (
                      <UserRound size={12} aria-hidden />
                    ) : (
                      <Building2 size={12} aria-hidden />
                    )}
                    <span>{etiquetaPropiedad(prop.etiqueta)}</span>
                  </button>
                )
              })}
            </div>
          </div>
        ) : null}
      </div>

      {/* ══ COLUMNA 2: CALIDAD DE REGISTRO Y CAMPOS CLAVE ══ */}
      <div className="space-y-3 rounded-[var(--radius-control)] border border-border bg-surface p-3.5 dark:border-slate-700/70 dark:bg-[#141F33]">
        <h3 className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-muted-foreground">
          <ListChecks size={13} className="text-cyan-600 dark:text-cyan-400" aria-hidden />
          <span>Calidad de registro y campos clave</span>
        </h3>

        {/* Estado general: Todos / Datos completos / Datos incompletos */}
        {mostrarCalidadGeneral ? (
          <div className="space-y-1.5">
            <span className="block text-[11px] font-semibold text-muted-foreground">Estado del registro</span>
            <SegmentoTriple<ValorCalidadDatos>
              valor={calidadActual}
              disabled={disabled}
              opciones={[
                { valor: '', etiqueta: 'Todos' },
                {
                  valor: 'completos',
                  etiqueta: 'Datos completos',
                  Icono: CheckCircle2,
                  tonoActivo: 'bg-emerald-600 text-white shadow-2xs',
                },
                {
                  valor: 'incompletos',
                  etiqueta: 'Datos incompletos',
                  Icono: AlertTriangle,
                  tonoActivo: 'bg-amber-600 text-white shadow-2xs',
                },
              ]}
              alCambiar={(nuevo) =>
                alCambiar({
                  calidad_datos: nuevo,
                  solo_faltantes: nuevo === 'incompletos' ? '1' : '',
                })
              }
            />
          </div>
        ) : null}

        {/* Campos específicos Con / Sin (adaptados al tipo de equipo elegido) */}
        <div className={cn('space-y-1.5', mostrarCalidadGeneral && 'border-t border-border/70 pt-2.5')}>
          <div className="flex flex-wrap items-center justify-between gap-1">
            <span className="block text-[11px] font-semibold text-muted-foreground">
              Filtrar por dato específico (Con / Sin)
            </span>
            {tipoEquipo && !soportaRed ? (
              <span className="text-[10.5px] font-medium text-muted-foreground">
                Adaptado a {tipoEquipo}
              </span>
            ) : null}
          </div>
          <div className="divide-y divide-border/60 rounded-xl border border-border/80 bg-surface-2/35 dark:border-slate-700/70 dark:bg-[#0D1424]/60">
            {camposVisibles.map(({ clave, etiqueta, Icono, tonoIcono }) => {
              const actual = valores[clave] ?? ''
              return (
                <div
                  key={clave}
                  className="flex flex-wrap items-center justify-between gap-2 px-2.5 py-2"
                >
                  <span className="flex min-w-0 items-center gap-2 text-xs font-semibold text-foreground">
                    <Icono size={14} className={cn('shrink-0', tonoIcono)} aria-hidden />
                    <span className="truncate">{etiqueta}</span>
                  </span>
                  <SegmentoTriple<ValorPresencia>
                    compacto
                    valor={actual}
                    disabled={disabled}
                    opciones={[
                      { valor: '', etiqueta: 'Todos' },
                      { valor: 'con', etiqueta: 'Con', tonoActivo: 'bg-emerald-600 text-white shadow-2xs' },
                      { valor: 'sin', etiqueta: 'Sin', tonoActivo: 'bg-rose-600 text-white shadow-2xs' },
                    ]}
                    alCambiar={(nuevo) => alCambiar({ [clave]: nuevo })}
                  />
                </div>
              )
            })}
            {/* Historial de tickets (histórico: abiertos o cerrados) */}
            <div className="flex flex-wrap items-center justify-between gap-2 px-2.5 py-2">
              <span className="flex min-w-0 items-center gap-2 text-xs font-semibold text-foreground">
                <Ticket size={14} className="shrink-0 text-indigo-600 dark:text-indigo-400" aria-hidden />
                <span className="truncate">Historial de tickets</span>
              </span>
              <SegmentoTriple<ValorPresencia>
                compacto
                valor={valores.tiene_tickets ?? ''}
                disabled={disabled}
                opciones={[
                  { valor: '', etiqueta: 'Todos' },
                  { valor: 'con', etiqueta: 'Con', tonoActivo: 'bg-emerald-600 text-white shadow-2xs' },
                  { valor: 'sin', etiqueta: 'Sin', tonoActivo: 'bg-rose-600 text-white shadow-2xs' },
                ]}
                alCambiar={(nuevo) =>
                  alCambiar({
                    tiene_tickets: nuevo,
                    ...(nuevo === 'sin' ? { solo_con_tickets_abiertos: '' } : {}),
                  })
                }
              />
            </div>
          </div>
        </div>

        {mostrarTicketsAbiertos ? (
          <div className="border-t border-border/70 pt-2.5">
            <TarjetaToggle
              activo={Boolean(valores.solo_con_tickets_abiertos)}
              disabled={disabled}
              icono={<Ticket size={14} aria-hidden />}
              titulo="Con tickets abiertos ahora"
              descripcion="Equipos que tienen al menos un reporte técnico pendiente de atención en este momento."
              alAlternar={() =>
                alCambiar({ solo_con_tickets_abiertos: valores.solo_con_tickets_abiertos ? '' : '1' })
              }
            />
          </div>
        ) : null}
      </div>
    </div>
  )
}
