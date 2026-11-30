/**
 * Gráficos corporativos (estilo Stripe / Power BI ejecutivo).
 *
 * Reglas:
 * - Paleta diferenciada: azul institucional (#1D4ED8), cian petróleo (#0E7490),
 *   índigo sobrio (#4338CA), esmeralda (#059669), ámbar (#D97706) y rojo (#DC2626).
 * - Encabezado estructurado con título en negrita, subtítulo breve y borde
 *   inferior nítido que separa cabecera del área del gráfico.
 * - Alternativa accesible en tabla siempre presente.
 */

import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Legend,
  Line,
  LineChart,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts'
import { ChevronRight, CircleAlert, LineChart as IconoLinea, Sparkles, Table2 } from 'lucide-react'
import type { ReactNode } from 'react'

import { cn } from '../../lib/cn'
import { fechaNumerica, numero, porcentaje } from '../../dominio/formato'
import { EmptyState } from '../base/Estructura'

/* ══ Tarjeta de gráfico ═══════════════════════════════════════ */

export function ChartCard({
  titulo,
  descripcion,
  icono,
  etiquetaIa,
  columnaEtiqueta = 'Categoría',
  acciones,
  children,
  tabla,
  sufijo,
  className,
}: {
  titulo: string
  descripcion?: string
  icono?: ReactNode
  /** Etiqueta discreta para indicar qué algoritmo de IA se vincula con este panel. */
  etiquetaIa?: string
  columnaEtiqueta?: string
  acciones?: ReactNode
  children: ReactNode
  /** Tabla de datos: la alternativa accesible, siempre presente. */
  tabla: { etiqueta: string; valor: number | string }[]
  sufijo?: string
  className?: string
}) {
  return (
    <section
      className={cn(
        'chart-card flex min-w-0 flex-col overflow-hidden rounded-2xl border border-border bg-surface shadow-tarjeta',
        className,
      )}
    >
      <header className="flex flex-wrap items-start justify-between gap-2.5 border-b border-border px-4 py-3.5">
        <div className="flex min-w-0 flex-1 items-start gap-2.5">
          {icono ? (
            <span className="mt-0.5 flex size-8 shrink-0 items-center justify-center rounded-xl bg-surface text-primary-strong shadow-2xs ring-1 ring-border/70">
              {icono}
            </span>
          ) : null}
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-2">
              <h3 className="text-[15px] leading-snug font-bold text-foreground">{titulo}</h3>
              {etiquetaIa ? (
                <span className="inline-flex items-center gap-1 rounded-full border border-blue-600/25 bg-blue-600/10 px-2.5 py-0.5 text-[10px] font-bold text-blue-700 dark:border-blue-400/35 dark:bg-blue-500/20 dark:text-blue-200">
                  <Sparkles size={10} aria-hidden="true" />
                  {etiquetaIa}
                </span>
              ) : null}
            </div>
            {descripcion ? <p className="mt-0.5 text-xs text-muted-foreground">{descripcion}</p> : null}
          </div>
        </div>
        {acciones ? <div className="flex shrink-0 items-center gap-1.5">{acciones}</div> : null}
      </header>

      <div className="p-4">
        {children}
        {tabla.length > 0 ? (
          <details className="group/tabla mt-3.5 border-t border-border/70 pt-3">
            <summary className="inline-flex cursor-pointer list-none items-center gap-1.5 rounded-full border border-border bg-surface-2/70 px-3 py-1 text-xs font-semibold text-foreground transition-colors hover:border-primary/40 hover:bg-primary/8 hover:text-primary-strong">
              <Table2 size={13} className="text-primary-strong" aria-hidden="true" />
              <span>Ver datos en tabla</span>
              <span className="rounded-full bg-surface px-1.5 py-0.5 text-[10px] font-bold tabular-nums text-muted-foreground">
                {numero(tabla.length)}
              </span>
            </summary>
            <div className="sin-barra mt-2.5 max-h-64 overflow-y-auto rounded-xl border border-border bg-surface shadow-2xs">
              <table className="w-full border-collapse text-xs">
                <thead className="sticky top-0 z-10 border-b border-blue-700/40 bg-blue-600 text-white dark:border-blue-500/35 dark:bg-blue-950/90 dark:text-blue-100">
                  <tr>
                    <th scope="col" className="px-3.5 py-2 text-left font-bold tracking-wide uppercase">
                      {columnaEtiqueta}
                    </th>
                    <th scope="col" className="px-3.5 py-2 text-right font-bold tracking-wide uppercase">
                      Valor{sufijo ? ` (${sufijo})` : ''}
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border/70">
                  {tabla.map((fila, indice) => (
                    <tr key={`${fila.etiqueta}-${indice}`} className="transition-colors hover:bg-surface-2/60">
                      <td className="px-3.5 py-2 font-medium text-foreground">
                        {/^\d{4}-\d{2}-\d{2}$/.test(fila.etiqueta) ? fechaNumerica(fila.etiqueta) : fila.etiqueta}
                      </td>
                      <td className="cifra px-3.5 py-2 text-right font-bold text-foreground">
                        {typeof fila.valor === 'number' ? numero(fila.valor) : fila.valor}
                        {sufijo ? ` ${sufijo}` : ''}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </details>
        ) : null}
      </div>
    </section>
  )
}

/* ══ Estado vacío honesto ═════════════════════════════════════ */

export function SinDatos({
  titulo = 'Datos insuficientes para el gráfico',
  descripcion,
}: {
  titulo?: string
  descripcion?: string
}) {
  return (
    <EmptyState
      compacto
      icono={<IconoLinea size={20} aria-hidden="true" />}
      titulo={titulo}
      descripcion={descripcion ?? 'La API no devolvió suficientes registros en este periodo para dibujar una tendencia.'}
    />
  )
}

/* ══ Barras horizontales: barras Campos ══════════════════════ */

export type FilaBarra = {
  etiqueta: string
  valor: number
  detalle?: string
  id?: string
  icono?: ReactNode
}

export type TonoBarra = 'real' | 'ai' | 'ok' | 'warn' | 'critical' | 'indigo'

const COLOR_BARRA: Record<TonoBarra, string> = {
  real: 'var(--color-chart-real)',
  ai: 'var(--color-chart-ai)',
  ok: 'var(--color-chart-ok)',
  warn: 'var(--color-chart-warn)',
  critical: 'var(--color-chart-critical)',
  indigo: 'var(--color-chart-purple)',
}

const BADGE_BARRA: Record<TonoBarra, string> = {
  real: 'bg-blue-500/12 text-blue-800 dark:bg-blue-500/20 dark:text-blue-200',
  ai: 'bg-cyan-500/12 text-cyan-800 dark:bg-cyan-500/20 dark:text-cyan-200',
  ok: 'bg-emerald-500/12 text-emerald-800 dark:bg-emerald-500/20 dark:text-emerald-200',
  warn: 'bg-amber-500/15 text-amber-800 dark:bg-amber-500/20 dark:text-amber-200',
  critical: 'bg-rose-500/12 text-rose-700 dark:bg-rose-500/20 dark:text-rose-200',
  indigo: 'bg-indigo-500/12 text-indigo-800 dark:bg-indigo-500/20 dark:text-indigo-200',
}

export function BarrasCampos({
  datos,
  unidad,
  sufijo,
  maximo,
  className,
  nombreLista = 'barras',
  alSeleccionar,
  pie,
  anchoEtiqueta = 'w-2/5',
  descripcionSeleccion = 'Abrir inventario filtrado.',
  tono = 'real',
  iconoPorDefecto,
}: {
  datos: FilaBarra[]
  unidad?: string
  sufijo?: string
  maximo?: number
  className?: string
  nombreLista?: string
  alSeleccionar?: (fila: FilaBarra) => void
  pie?: string
  anchoEtiqueta?: string
  descripcionSeleccion?: string
  tono?: TonoBarra
  iconoPorDefecto?: ReactNode
}) {
  if (datos.length === 0) return <SinDatos titulo="Sin datos que graficar" />

  const techo = maximo ?? Math.max(...datos.map((fila) => fila.valor), 1)
  const total = datos.reduce((suma, fila) => suma + fila.valor, 0)
  const colorBase = COLOR_BARRA[tono]
  const claseBadge = BADGE_BARRA[tono]

  const etiquetaValor = (valor: number) => {
    if (sufijo) return porcentaje(valor, 0)
    const u =
      unidad === 'casos' && valor === 1
        ? 'caso'
        : unidad === 'tickets' && valor === 1
          ? 'ticket'
          : unidad ?? ''
    return u ? `${numero(valor)} ${u}` : numero(valor)
  }

  return (
    <div className={cn('flex flex-col gap-2', className)}>
      {datos.map((fila, indice) => {
        const iconoFila = fila.icono ?? iconoPorDefecto
        const contenido = (
          <>
            <div className={cn('flex min-w-0 shrink-0 items-center gap-2', anchoEtiqueta)}>
              {iconoFila ? (
                <span className={cn('flex size-7 shrink-0 items-center justify-center rounded-lg', claseBadge)}>
                  {iconoFila}
                </span>
              ) : null}
              <div className="min-w-0 flex-1" title={fila.detalle ? `${fila.etiqueta}: ${fila.detalle}` : fila.etiqueta}>
                <p className="truncate text-[13px] font-semibold text-foreground">{fila.etiqueta}</p>
                {fila.detalle ? (
                  <p className="truncate text-[11px] font-normal text-muted-foreground">{fila.detalle}</p>
                ) : null}
              </div>
            </div>
            <div className="h-2.5 min-w-0 flex-1 overflow-hidden rounded-full bg-surface-2">
              {fila.valor > 0 ? (
                <div
                  className="h-full rounded-full transition-all duration-300"
                  style={{
                    width: `${Math.max(4, Math.min(100, (fila.valor / techo) * 100))}%`,
                    backgroundColor: colorBase,
                  }}
                />
              ) : null}
            </div>
            <span
              className={cn(
                'cifra inline-flex min-w-[78px] shrink-0 items-center justify-center rounded-full px-2.5 py-0.5 text-center text-xs font-bold whitespace-nowrap',
                claseBadge,
              )}
            >
              {etiquetaValor(fila.valor)}
            </span>
          </>
        )
        const clave = `${nombreLista}-${fila.etiqueta}-${indice}`
        return alSeleccionar && fila.id ? (
          <button
            key={clave}
            type="button"
            className={cn(
              'group flex min-h-10 w-full cursor-pointer items-center gap-3 rounded-xl border border-transparent bg-surface-2/30 px-2.5 py-1.5 text-left',
              'transition-all duration-[var(--transition-ui)] hover:border-primary/35 hover:bg-primary/6 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring',
            )}
            aria-label={`${fila.etiqueta}: ${fila.detalle ?? etiquetaValor(fila.valor)}. ${descripcionSeleccion}`}
            onClick={() => alSeleccionar(fila)}
          >
            {contenido}
            <ChevronRight
              size={14}
              aria-hidden="true"
              className="shrink-0 text-muted-foreground transition-transform group-hover:translate-x-0.5 group-hover:text-primary-strong"
            />
          </button>
        ) : (
          <div key={clave} className="flex min-h-10 items-center gap-3 rounded-xl border border-transparent bg-surface-2/30 px-2.5 py-1.5">
            {contenido}
            {alSeleccionar ? <span className="w-[14px] shrink-0" aria-hidden="true" /> : null}
          </div>
        )
      })}
      <p className="mt-1 text-[11px] font-medium text-muted-foreground">
        {pie ??
          (sufijo
            ? 'Porcentaje calculado sobre los equipos de cada familia.'
            : `Total en vista: ${numero(total)} ${unidad ?? ''}.`)}
      </p>
    </div>
  )
}

/* ══ Línea de tiempo ══════════════════════════════════════════ */

export type PuntoSerie = {
  etiqueta: string
  valor: number
  /** Si viene, la serie es de predicción y se dibuja en cian petróleo discontinua. */
  previsto?: boolean
}

const TOOLTIP_STYLE = {
  backgroundColor: 'var(--color-surface)',
  border: '1px solid var(--color-border-fuerte)',
  borderRadius: 'var(--radius-control)',
  boxShadow: 'var(--shadow-popover)',
  fontSize: '0.8125rem',
  color: 'var(--color-foreground)',
}

export function GraficoLinea({
  datos,
  titulo,
  descripcion,
  icono,
  etiquetaIa,
  columnaEtiqueta = 'Fecha',
  unidad,
  acciones,
  altura = 260,
}: {
  datos: PuntoSerie[]
  titulo: string
  descripcion?: string
  icono?: ReactNode
  etiquetaIa?: string
  columnaEtiqueta?: string
  unidad?: string
  acciones?: ReactNode
  altura?: number
}) {
  if (datos.length < 2) {
    return (
      <ChartCard titulo={titulo} descripcion={descripcion} icono={icono} etiquetaIa={etiquetaIa} tabla={[]} acciones={acciones}>
        <SinDatos />
      </ChartCard>
    )
  }

  return (
    <ChartCard
      titulo={titulo}
      descripcion={descripcion}
      icono={icono}
      etiquetaIa={etiquetaIa}
      columnaEtiqueta={columnaEtiqueta}
      acciones={acciones}
      sufijo={unidad}
      tabla={datos.map((punto) => ({ etiqueta: punto.etiqueta, valor: punto.valor }))}
    >
      <ResponsiveContainer width="100%" height={altura}>
        <LineChart data={datos} margin={{ top: 10, right: 12, bottom: 4, left: -12 }}>
          <CartesianGrid stroke="var(--color-chart-grid)" strokeDasharray="3 3" vertical={false} />
          <XAxis
            dataKey="etiqueta"
            minTickGap={22}
            tickFormatter={(valor: string) =>
              /^\d{4}-\d{2}-\d{2}$/.test(valor) ? `${valor.slice(8, 10)}/${valor.slice(5, 7)}` : valor
            }
            tick={{ fontSize: 12, fontWeight: 500, fill: 'var(--color-muted-foreground)' }}
            axisLine={{ stroke: 'var(--color-chart-grid)' }}
            tickLine={false}
          />
          <YAxis
            allowDecimals={unidad !== 'tickets'}
            tick={{ fontSize: 12, fontWeight: 500, fill: 'var(--color-muted-foreground)' }}
            axisLine={false}
            tickLine={false}
          />
          <Tooltip
            labelFormatter={(valor) => (/^\d{4}-\d{2}-\d{2}$/.test(String(valor)) ? fechaNumerica(String(valor)) : valor)}
            contentStyle={TOOLTIP_STYLE}
            labelStyle={{ color: 'var(--color-foreground)', fontWeight: 700, marginBottom: 4 }}
            itemStyle={{ color: 'var(--color-foreground)', fontWeight: 600 }}
          />
          <Legend wrapperStyle={{ fontSize: '0.75rem', fontWeight: 600, paddingTop: 6 }} />
          <Line
            type="monotone"
            dataKey="valor"
            name={unidad ? `Total (${unidad})` : 'Valor'}
            stroke="var(--color-chart-real)"
            strokeWidth={2.5}
            dot={datos.length > 45 ? false : { r: 3.5, fill: 'var(--color-chart-real)', stroke: 'var(--color-surface)', strokeWidth: 1.5 }}
            activeDot={{ r: 5.5, fill: 'var(--color-chart-real)', stroke: 'var(--color-surface)', strokeWidth: 2 }}
          />
        </LineChart>
      </ResponsiveContainer>
    </ChartCard>
  )
}

/* ══ Barras verticales por categoría ═══════════════════════════ */

export function GraficoBarras({
  datos,
  titulo,
  descripcion,
  unidad,
  acciones,
  alto = 240,
  orden = false,
}: {
  datos: FilaBarra[]
  titulo: string
  descripcion?: string
  unidad?: string
  acciones?: ReactNode
  alto?: number
  orden?: boolean
}) {
  if (datos.length === 0) {
    return (
      <ChartCard titulo={titulo} descripcion={descripcion} tabla={[]} acciones={acciones}>
        <SinDatos titulo="Sin datos que graficar" />
      </ChartCard>
    )
  }

  const ordenados = orden ? [...datos].sort((a, b) => b.valor - a.valor) : datos
  const alturaEtiquetas = Math.max(80, ordenados.length * 28)

  return (
    <ChartCard
      titulo={titulo}
      descripcion={descripcion}
      acciones={acciones}
      sufijo={unidad}
      tabla={ordenados.map((fila) => ({ etiqueta: fila.etiqueta, valor: fila.valor }))}
    >
      <ResponsiveContainer width="100%" height={alto}>
        <BarChart data={ordenados} layout="vertical" margin={{ top: 4, right: 16, bottom: 0, left: 8 }}>
          <CartesianGrid stroke="var(--color-chart-grid)" strokeDasharray="3 3" horizontal={false} />
          <XAxis
            type="number"
            tick={{ fontSize: 12, fontWeight: 500, fill: 'var(--color-muted-foreground)' }}
            axisLine={{ stroke: 'var(--color-chart-grid)' }}
            tickLine={false}
          />
          <YAxis
            type="category"
            dataKey="etiqueta"
            width={alturaEtiquetas > 80 ? 120 : 90}
            tick={{ fontSize: 12, fontWeight: 500, fill: 'var(--color-foreground)' }}
            axisLine={false}
            tickLine={false}
          />
          <Tooltip
            cursor={{ fill: 'color-mix(in srgb, var(--color-primary) 12%, transparent)' }}
            contentStyle={TOOLTIP_STYLE}
            labelStyle={{ color: 'var(--color-foreground)', fontWeight: 700 }}
            itemStyle={{ color: 'var(--color-foreground)', fontWeight: 600 }}
          />
          <Bar dataKey="valor" name={unidad ?? 'Valor'} radius={[0, 4, 4, 0]}>
            {ordenados.map((fila, indice) => (
              <Cell
                key={`${fila.etiqueta}-${indice}`}
                fill={fila.detalle?.includes('previsto') ? 'var(--color-chart-ai)' : colorPorIndice(indice)}
              />
            ))}
          </Bar>
        </BarChart>
      </ResponsiveContainer>
    </ChartCard>
  )
}

/* ══ Distribución ═════════════════════════════════════════════ */

export function GraficoDistribucion({
  datos,
  titulo,
  descripcion,
  acciones,
}: {
  datos: { etiqueta: string; valor: number; color?: string }[]
  titulo: string
  descripcion?: string
  acciones?: ReactNode
}) {
  if (datos.length === 0) {
    return (
      <ChartCard titulo={titulo} descripcion={descripcion} tabla={[]} acciones={acciones}>
        <SinDatos titulo="Sin datos que distribuir" />
      </ChartCard>
    )
  }

  const total = datos.reduce((suma, fila) => suma + fila.valor, 0)

  return (
    <ChartCard
      titulo={titulo}
      descripcion={descripcion}
      acciones={acciones}
      tabla={datos.map((fila) => ({
        etiqueta: fila.etiqueta,
        valor: `${numero(fila.valor)} (${porcentaje(total ? (fila.valor / total) * 100 : 0, 0)})`,
      }))}
    >
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
        <ResponsiveContainer width="100%" height={200} className="sm:w-1/2">
          <PieChart>
            <Pie
              data={datos}
              dataKey="valor"
              nameKey="etiqueta"
              innerRadius={45}
              outerRadius={80}
              paddingAngle={2}
              label={({ name, value }) => `${name}: ${value}`}
              labelLine={false}
            >
              {datos.map((fila, indice) => (
                <Cell key={`${fila.etiqueta}-${indice}`} fill={fila.color ?? colorPorIndice(indice)} />
              ))}
            </Pie>
            <Tooltip contentStyle={TOOLTIP_STYLE} />
          </PieChart>
        </ResponsiveContainer>
        <ul className="flex flex-col gap-1.5 sm:w-1/2">
          {datos.map((fila, indice) => (
            <li key={fila.etiqueta} className="flex items-center gap-2 text-sm">
              <span
                aria-hidden="true"
                className="size-3 shrink-0 rounded-[3px]"
                style={{ backgroundColor: fila.color ?? colorPorIndice(indice) }}
              />
              <span className="min-w-0 flex-1 truncate font-medium text-foreground">{fila.etiqueta}</span>
              <span className="cifra font-bold text-foreground">{numero(fila.valor)}</span>
              <span className="cifra text-xs text-muted-foreground">
                ({porcentaje(total ? (fila.valor / total) * 100 : 0, 0)})
              </span>
            </li>
          ))}
        </ul>
      </div>
    </ChartCard>
  )
}

/** Paleta categórica corporativa diferenciada: azul institucional, cian petróleo, índigo, esmeralda, ámbar, pizarra. */
function colorPorIndice(indice: number): string {
  const paleta = [
    'var(--color-chart-real)',
    'var(--color-chart-ai)',
    'var(--color-chart-purple)',
    'var(--color-chart-ok)',
    'var(--color-chart-warn)',
    'var(--color-chart-neutral)',
  ]
  return paleta[indice % paleta.length]
}

/* ══ Aviso de periodo sin datos ══════════════════════════════ */

export function AvisoPeriodoVacio({ periodo }: { periodo?: string }) {
  return (
    <div className="flex items-start gap-2 rounded-[var(--radius-panel)] border border-warning-borde bg-warning-soft p-3 text-sm text-warning-strong">
      <CircleAlert size={16} className="mt-0.5 shrink-0" aria-hidden="true" />
      <span>
        En {periodo ?? 'este periodo'} no hay tickets registrados todavía. Los gráficos se quedan esperando casos reales.
      </span>
    </div>
  )
}
