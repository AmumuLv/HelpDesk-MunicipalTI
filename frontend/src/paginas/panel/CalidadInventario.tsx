/**
 * Calidad del inventario: avance del registro de datos técnicos y pendientes.
 *
 * Muestra un resumen ejecutivo claro (avance global, equipos evaluados, campos
 * pendientes y fichas al 100 %), filtros ricos por zona y oficina, y desgloses
 * accionables por campo, zona, tipo de equipo y oficina con acceso directo al
 * inventario filtrado.
 */

import {
  AlertTriangle,
  Barcode,
  Building2,
  ChevronRight,
  CircleCheck,
  ClipboardList,
  Cpu,
  HardDrive,
  Info,
  Laptop,
  Layers,
  MapPin,
  MemoryStick,
  Monitor,
  Network,
  RotateCcw,
  ShieldCheck,
  Tag,
  TriangleAlert,
  Wifi,
} from 'lucide-react'
import type { LucideIcon } from 'lucide-react'
import { useEffect, useMemo, useState } from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'

import { useCalidadInventario, useCatalogoEquipos, useOficinas, useZonas } from '../../api/hooks'
import type { FiltrosCalidad } from '../../api/tipos'
import { Button } from '../../componentes/base/Button'
import { EmptyState, ErrorState, PageHeader, Panel, SkeletonPanel } from '../../componentes/base/Estructura'
import { SelectorOficinaRico, SelectorZonaRico } from '../../componentes/dominio/FiltrosRicos'
import { IconoTipoEquipo } from '../../componentes/dominio/IconoTipoEquipo'
import { KpiCard, KpiPorcentaje } from '../../componentes/dominio/KpiCard'
import { numero, porcentaje } from '../../dominio/formato'

/** Límites iniciales por bloque para evitar listas infinitas hacia abajo. */
const LIMITE_ZONAS = 8
const LIMITE_TIPOS = 8
const LIMITE_OFICINAS = 10

function etiquetaEquipos(cantidad: number): string {
  return `${numero(cantidad)} ${cantidad === 1 ? 'equipo' : 'equipos'}`
}

const META_CAMPO: Record<string, { etiqueta: string; icono: LucideIcon }> = {
  codigo_patrimonial: { etiqueta: 'Código patrimonial', icono: Barcode },
  marca: { etiqueta: 'Marca', icono: Tag },
  modelo: { etiqueta: 'Modelo', icono: Tag },
  procesador: { etiqueta: 'Procesador', icono: Cpu },
  memoria_ram: { etiqueta: 'Memoria RAM', icono: MemoryStick },
  almacenamiento: { etiqueta: 'Almacenamiento', icono: HardDrive },
  tamano_pantalla: { etiqueta: 'Tamaño de pantalla', icono: Monitor },
  direccion_ip: { etiqueta: 'Dirección IP', icono: Network },
  direccion_mac: { etiqueta: 'Dirección MAC', icono: Wifi },
  nombre_equipo: { etiqueta: 'Nombre del equipo', icono: Laptop },
  propiedad: { etiqueta: 'Propiedad', icono: Building2 },
  estado: { etiqueta: 'Estado del equipo', icono: ShieldCheck },
}

function nombreCampo(clave: string): string {
  return META_CAMPO[clave]?.etiqueta ?? clave.replace(/_/g, ' ')
}

function iconoCampo(clave: string): LucideIcon {
  return META_CAMPO[clave]?.icono ?? ClipboardList
}

/** Color semántico de la barra de avance (0 % = rojo, 40–79 % = ámbar, ≥80 % = verde). */
function colorAvance(valor: number): { barra: string; pill: string } {
  if (valor >= 80) {
    return {
      barra: 'bg-emerald-500 dark:bg-emerald-400',
      pill: 'bg-emerald-500/12 text-emerald-700 dark:bg-emerald-500/20 dark:text-emerald-300',
    }
  }
  if (valor >= 40) {
    return {
      barra: 'bg-amber-500 dark:bg-amber-400',
      pill: 'bg-amber-500/12 text-amber-800 dark:bg-amber-500/20 dark:text-amber-300',
    }
  }
  return {
    barra: 'bg-rose-500 dark:bg-rose-400',
    pill: 'bg-rose-500/12 text-rose-700 dark:bg-rose-500/20 dark:text-rose-300',
  }
}

export function CalidadInventario() {
  const navegar = useNavigate()
  const [parametros, cambiarParametros] = useSearchParams()
  const filtros: FiltrosCalidad = useMemo(
    () => ({
      ...(parametros.get('zona_id') ? { zona_id: parametros.get('zona_id') as string } : {}),
      ...(parametros.get('oficina_id') ? { oficina_id: parametros.get('oficina_id') as string } : {}),
    }),
    [parametros],
  )

  const fijarFiltros = (cambio: { zona_id?: string; oficina_id?: string }) => {
    const nuevos = new URLSearchParams(parametros)
    for (const clave of ['zona_id', 'oficina_id'] as const) {
      const valor = cambio[clave]
      if (valor === undefined) continue
      if (valor) nuevos.set(clave, valor)
      else nuevos.delete(clave)
    }
    cambiarParametros(nuevos)
  }

  const zonas = useZonas()
  const oficinas = useOficinas(filtros.zona_id ? { zona_id: filtros.zona_id } : {})
  const calidad = useCalidadInventario(filtros)
  const catalogos = useCatalogoEquipos()
  const datos = calidad.data

  const tiposValidos = useMemo(
    () => new Set((catalogos.data?.tipos_dispositivo ?? []).map((item) => item.valor.toLowerCase())),
    [catalogos.data?.tipos_dispositivo],
  )

  const colorPorZona = useMemo(() => {
    const mapa = new Map<string, number>()
    for (const z of zonas.data?.items ?? []) {
      if (z.color_indice !== undefined) mapa.set(z.id, z.color_indice)
    }
    return mapa
  }, [zonas.data?.items])

  const hayFiltro = Boolean(filtros.zona_id || filtros.oficina_id)
  const hayFiltroZona = Boolean(filtros.zona_id)

  const [mostrarTodasLasZonas, setMostrarTodasLasZonas] = useState(false)
  const [mostrarTodosLosTipos, setMostrarTodosLosTipos] = useState(false)
  const [mostrarTodasLasOficinas, setMostrarTodasLasOficinas] = useState(false)

  const zonasLista = useMemo(() => datos?.por_zona ?? [], [datos?.por_zona])
  const zonasVisibles = useMemo(
    () => (mostrarTodasLasZonas ? zonasLista : zonasLista.slice(0, LIMITE_ZONAS)),
    [zonasLista, mostrarTodasLasZonas],
  )

  const tiposLista = useMemo(() => datos?.por_tipo ?? [], [datos?.por_tipo])
  const tiposVisibles = useMemo(
    () => (mostrarTodosLosTipos ? tiposLista : tiposLista.slice(0, LIMITE_TIPOS)),
    [tiposLista, mostrarTodosLosTipos],
  )

  const oficinasOrdenadas = useMemo(
    () => [...(datos?.por_oficina ?? [])].sort((a, b) => b.faltantes - a.faltantes),
    [datos?.por_oficina],
  )
  const oficinasVisibles = useMemo(
    () => (mostrarTodasLasOficinas ? oficinasOrdenadas : oficinasOrdenadas.slice(0, LIMITE_OFICINAS)),
    [oficinasOrdenadas, mostrarTodasLasOficinas],
  )

  const esperadosTotales = datos?.esperados_totales ?? 0
  const faltantesTotales = datos?.faltantes_totales ?? 0
  const completadosTotales = Math.max(0, esperadosTotales - faltantesTotales)
  const pctAvance = esperadosTotales > 0 ? (100 * completadosTotales) / esperadosTotales : 0
  const pctPendiente = esperadosTotales > 0 ? (100 * faltantesTotales) / esperadosTotales : 0

  useEffect(() => {
    document.title = 'Calidad del inventario · Mesa de Ayuda TI'
  }, [])

  if (calidad.isError) {
    return (
      <ErrorState
        mensaje="No pudimos calcular la calidad del inventario."
        detalle={calidad.error instanceof Error ? calidad.error.message : undefined}
        alReintentar={() => void calidad.refetch()}
      />
    )
  }

  return (
    <div className="space-y-5">
      <PageHeader
        titulo="Calidad del inventario"
        descripcion="Avance de registro de datos técnicos por campo, zona, tipo de equipo y oficina."
      />

      {/* Barra de filtros rica + nota compacta */}
      <div className="rounded-[var(--radius-panel)] border border-border bg-surface p-3.5 shadow-sm">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div className="grid w-full grid-cols-1 gap-3 sm:grid-cols-2 lg:max-w-xl">
            <SelectorZonaRico
              valor={filtros.zona_id ?? ''}
              zonas={zonas.data?.items ?? []}
              placeholder="Todas las zonas"
              alCambiar={(zonaId) => fijarFiltros({ zona_id: zonaId || '', oficina_id: '' })}
            />
            <SelectorOficinaRico
              valor={filtros.oficina_id ?? ''}
              oficinas={oficinas.data?.items ?? []}
              zonas={zonas.data?.items ?? []}
              placeholder="Todas las oficinas"
              alCambiar={(oficinaId) => fijarFiltros({ oficina_id: oficinaId || '' })}
            />
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {hayFiltro ? (
              <>
                <span className="inline-flex items-center gap-1.5 rounded-full border border-primary/25 bg-primary/10 px-2.5 py-1 text-xs font-semibold text-primary">
                  <Monitor size={13} aria-hidden />
                  <span>{numero(datos?.total_activos ?? 0)} equipos filtrados</span>
                </span>
                <Button
                  variante="secundario"
                  tamano="sm"
                  icono={<RotateCcw size={14} aria-hidden />}
                  onClick={() => cambiarParametros(new URLSearchParams())}
                >
                  Quitar filtros
                </Button>
              </>
            ) : (
              <span className="inline-flex items-center gap-1.5 rounded-full border border-border/80 bg-surface-2/80 px-3 py-1 text-xs text-muted-foreground">
                <Info size={13} className="shrink-0 text-primary" aria-hidden />
                <span>«No aplica» y «No disponible» no cuentan como pendientes.</span>
              </span>
            )}
          </div>
        </div>
      </div>

      {/* KPIs principales: lenguaje directo y porcentajes consistentes */}
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <KpiPorcentaje
          etiqueta="Avance de registro"
          porcentaje={datos ? Math.round(pctAvance) : undefined}
          tono={pctAvance >= 80 ? 'exito' : pctAvance >= 40 ? 'aviso' : 'peligro'}
          cargando={calidad.isLoading}
          detalle={
            datos
              ? `${numero(completadosTotales)} de ${numero(esperadosTotales)} campos completados`
              : undefined
          }
        />
        <KpiCard
          etiqueta="Equipos evaluados"
          valor={datos?.total_activos}
          cargando={calidad.isLoading}
          icono={<Monitor size={16} aria-hidden />}
          detalle={hayFiltro ? 'Dentro del filtro aplicado' : 'Total en el inventario activo'}
        />
        <KpiCard
          etiqueta="Campos pendientes"
          valor={datos ? numero(faltantesTotales) : undefined}
          tono="aviso"
          cargando={calidad.isLoading}
          icono={<TriangleAlert size={16} aria-hidden />}
          detalle={
            datos
              ? `${porcentaje(pctPendiente, 1)} de ${numero(esperadosTotales)} campos requeridos`
              : undefined
          }
        />
        <KpiCard
          etiqueta="Equipos al 100%"
          valor={datos?.con_datos_completos}
          tono="exito"
          cargando={calidad.isLoading}
          icono={<CircleCheck size={16} aria-hidden />}
          detalle={
            datos
              ? `Sin ningún campo pendiente · de ${numero(datos.total_activos)} equipos`
              : undefined
          }
        />
      </div>

      {calidad.isLoading ? (
        <SkeletonPanel filas={5} />
      ) : (datos?.total_activos ?? 0) === 0 ? (
        <EmptyState
          icono={<Monitor size={20} aria-hidden />}
          titulo="No hay equipos en este alcance"
          descripcion="Registra equipos, importa el inventario o quita los filtros activos para evaluar la calidad de los datos."
        />
      ) : (
        <div className="flex flex-col gap-5">
          {/* Fila 1: Campos más pendientes + Avance por zona */}
          <div className={hayFiltroZona ? 'grid grid-cols-1 gap-5' : 'grid grid-cols-1 items-stretch gap-5 xl:grid-cols-2'}>
            <Panel
              titulo="Campos más pendientes"
              descripcion={`Faltantes por dato técnico sobre los ${numero(datos?.total_activos ?? 0)} equipos evaluados.`}
            >
              <div className="flex flex-col gap-3.5">
                {(datos?.por_campo ?? []).map((fila) => {
                  const Icono = iconoCampo(fila.campo)
                  const nombre = nombreCampo(fila.campo)
                  const pct = datos?.total_activos ? (100 * fila.faltantes) / datos.total_activos : 0
                  const colorBarra =
                    pct >= 75
                      ? 'bg-rose-500 dark:bg-rose-400'
                      : pct >= 40
                        ? 'bg-amber-500 dark:bg-amber-400'
                        : 'bg-primary'
                  return (
                    <div key={fila.campo} className="space-y-1.5">
                      <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
                        <span className="inline-flex items-center gap-2 font-medium text-foreground">
                          <span className="flex size-6 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-primary">
                            <Icono size={13} aria-hidden />
                          </span>
                          <span>{nombre}</span>
                        </span>
                        <span className="inline-flex items-center gap-2 text-xs">
                          <span className="text-muted-foreground">
                            {numero(fila.faltantes)} de {numero(datos?.total_activos ?? 0)} equipos
                          </span>
                          <span className="rounded-full bg-surface-2 px-2 py-0.5 font-bold tabular-nums text-foreground">
                            {porcentaje(pct, 1)}
                          </span>
                        </span>
                      </div>
                      <div
                        role="meter"
                        aria-label={`Equipos sin ${nombre}`}
                        aria-valuenow={Number(pct.toFixed(1))}
                        aria-valuemin={0}
                        aria-valuemax={100}
                        className="h-2 overflow-hidden rounded-full bg-muted"
                      >
                        <div className={`h-full rounded-full transition-all ${colorBarra}`} style={{ width: `${Math.min(100, pct)}%` }} />
                      </div>
                    </div>
                  )
                })}
                {!datos?.por_campo?.length ? (
                  <p className="inline-flex items-center gap-2 text-sm font-medium text-success-strong">
                    <CircleCheck size={16} aria-hidden />
                    <span>No hay campos pendientes en este alcance.</span>
                  </p>
                ) : null}
                <p className="border-t border-border/70 pt-2.5 text-xs text-muted-foreground">
                  Un mismo equipo puede tener varios campos pendientes a la vez.
                </p>
              </div>
            </Panel>

            {!hayFiltroZona ? (
              <Panel
                titulo="Avance por zona"
                descripcion={
                  mostrarTodasLasZonas || zonasLista.length <= LIMITE_ZONAS
                    ? 'Campos completados en cada zona. Pulsa una fila para ver sus pendientes.'
                    : `Mostrando ${LIMITE_ZONAS} de ${numero(zonasLista.length)} zonas. Pulsa una fila para ver sus pendientes.`
                }
              >
                <div className="flex flex-col gap-3">
                  <div
                    className={
                      mostrarTodasLasZonas
                        ? 'flex max-h-[460px] flex-col gap-2 overflow-y-auto pr-1'
                        : 'flex flex-col gap-2'
                    }
                  >
                    {zonasVisibles.map((fila) => {
                      const completados = Math.max(0, fila.esperados - fila.faltantes)
                      const estilo = colorAvance(fila.porcentaje_datos)
                      const colorIdx = fila.id ? colorPorZona.get(fila.id) : undefined
                      const colorZona = colorIdx ? `var(--zona-${colorIdx})` : 'var(--color-primary)'
                      return (
                        <button
                          key={fila.id ?? fila.nombre}
                          type="button"
                          onClick={() => {
                            if (fila.id) navegar(`/panel/equipos?zona_id=${encodeURIComponent(fila.id)}&solo_faltantes=1`)
                          }}
                          className="group flex w-full flex-col gap-2 rounded-[var(--radius-control)] border border-border/70 bg-surface-2/40 px-3.5 py-2.5 text-left transition-colors hover:border-primary/40 hover:bg-primary/5"
                        >
                          <div className="flex items-center justify-between gap-2">
                            <div className="flex min-w-0 items-center gap-2">
                              <span
                                className="size-2.5 shrink-0 rounded-full"
                                style={{ backgroundColor: colorZona }}
                                aria-hidden
                              />
                              <span className="truncate text-sm font-semibold text-foreground">{fila.nombre}</span>
                              <span className="shrink-0 text-xs text-muted-foreground">
                                · {etiquetaEquipos(fila.total)}
                              </span>
                            </div>
                            <div className="flex shrink-0 items-center gap-2">
                              <span className="text-xs text-muted-foreground tabular-nums">
                                {numero(completados)}/{numero(fila.esperados)} campos
                              </span>
                              <span className={`rounded-full px-2 py-0.5 text-xs font-bold tabular-nums ${estilo.pill}`}>
                                {Math.round(fila.porcentaje_datos)}%
                              </span>
                              <ChevronRight size={14} className="text-muted-foreground transition-transform group-hover:translate-x-0.5 group-hover:text-primary" aria-hidden />
                            </div>
                          </div>
                          <div className="h-1.5 w-full overflow-hidden rounded-full bg-muted">
                            <div
                              className={`h-full rounded-full ${estilo.barra}`}
                              style={{ width: `${Math.min(100, fila.porcentaje_datos)}%` }}
                            />
                          </div>
                        </button>
                      )
                    })}
                    {!zonasLista.length ? (
                      <p className="text-sm text-muted-foreground">Sin zonas registradas en este alcance.</p>
                    ) : null}
                  </div>
                  {zonasLista.length > LIMITE_ZONAS ? (
                    <div className="flex items-center justify-between border-t border-border/70 pt-2.5">
                      <span className="text-xs text-muted-foreground">
                        {mostrarTodasLasZonas
                          ? `Mostrando todas las zonas (${numero(zonasLista.length)})`
                          : `${numero(zonasLista.length - LIMITE_ZONAS)} zonas adicionales disponibles`}
                      </span>
                      <Button variante="secundario" tamano="sm" onClick={() => setMostrarTodasLasZonas((v) => !v)}>
                        {mostrarTodasLasZonas ? `Ver solo ${LIMITE_ZONAS}` : `Ver las ${numero(zonasLista.length)} zonas`}
                      </Button>
                    </div>
                  ) : null}
                </div>
              </Panel>
            ) : null}
          </div>

          {/* Fila 2: Avance por tipo de equipo (rejilla compacta de 2 columnas con límite) */}
          <Panel
            titulo="Avance por tipo de equipo"
            descripcion={
              mostrarTodosLosTipos || tiposLista.length <= LIMITE_TIPOS
                ? 'Porcentaje de campos completados según el tipo. Pulsa una tarjeta para ver los equipos con datos pendientes.'
                : `Mostrando ${LIMITE_TIPOS} de ${numero(tiposLista.length)} tipos de equipo. Pulsa una tarjeta para ver sus pendientes.`
            }
            acciones={
              tiposLista.length > LIMITE_TIPOS ? (
                <Button variante="secundario" tamano="sm" onClick={() => setMostrarTodosLosTipos((v) => !v)}>
                  {mostrarTodosLosTipos ? `Ver solo ${LIMITE_TIPOS}` : `Ver los ${numero(tiposLista.length)} tipos`}
                </Button>
              ) : null
            }
          >
            <div
              className={
                mostrarTodosLosTipos
                  ? 'grid max-h-[460px] grid-cols-1 gap-3 overflow-y-auto pr-1 md:grid-cols-2'
                  : 'grid grid-cols-1 gap-3 md:grid-cols-2'
              }
            >
              {tiposVisibles.map((fila) => {
                const completados = Math.max(0, fila.esperados - fila.faltantes)
                const estilo = colorAvance(fila.porcentaje_datos)
                const fueraCatalogo = tiposValidos.size > 0 && !tiposValidos.has(fila.nombre.toLowerCase())
                return (
                  <button
                    key={fila.nombre}
                    type="button"
                    onClick={() => navegar(`/panel/equipos?tipo=${encodeURIComponent(fila.nombre)}&solo_faltantes=1`)}
                    className="group flex flex-col gap-2.5 rounded-[var(--radius-control)] border border-border/75 bg-surface-2/40 p-3 text-left transition-colors hover:border-primary/40 hover:bg-primary/5"
                  >
                    <div className="flex items-center justify-between gap-2.5">
                      <div className="flex min-w-0 items-center gap-2.5">
                        <IconoTipoEquipo tipo={fila.nombre} tamano={18} conFondo />
                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span className="truncate text-sm font-semibold text-foreground">{fila.nombre}</span>
                            {fueraCatalogo ? (
                              <span className="inline-flex items-center gap-1 rounded-full border border-amber-500/35 bg-amber-500/12 px-2 py-0.5 text-[10px] font-semibold text-amber-800 dark:text-amber-300">
                                <AlertTriangle size={10} aria-hidden />
                                Fuera de catálogo
                              </span>
                            ) : null}
                          </div>
                          <p className="text-xs text-muted-foreground tabular-nums">
                            {etiquetaEquipos(fila.total)} · {numero(completados)} de {numero(fila.esperados)} campos
                          </p>
                        </div>
                      </div>
                      <div className="flex shrink-0 items-center gap-1.5">
                        <span className={`rounded-full px-2.5 py-0.5 text-xs font-bold tabular-nums ${estilo.pill}`}>
                          {Math.round(fila.porcentaje_datos)}%
                        </span>
                        <ChevronRight size={14} className="text-muted-foreground transition-transform group-hover:translate-x-0.5 group-hover:text-primary" aria-hidden />
                      </div>
                    </div>
                    <div className="h-1.5 w-full overflow-hidden rounded-full bg-muted">
                      <div
                        className={`h-full rounded-full ${estilo.barra}`}
                        style={{ width: `${Math.min(100, fila.porcentaje_datos)}%` }}
                      />
                    </div>
                  </button>
                )
              })}
            </div>
          </Panel>

          {/* Fila 3: Avance por oficina (ordenado por más pendientes, en 2 columnas con altura acotada al expandir) */}
          <Panel
            titulo="Avance por oficina"
            descripcion={
              mostrarTodasLasOficinas
                ? `Mostrando las ${numero(oficinasOrdenadas.length)} oficinas ordenadas por mayor cantidad de campos pendientes.`
                : `Top ${Math.min(LIMITE_OFICINAS, oficinasOrdenadas.length)} oficinas con más campos pendientes (de ${numero(oficinasOrdenadas.length)}). Pulsa una para abrir su inventario.`
            }
            acciones={
              oficinasOrdenadas.length > LIMITE_OFICINAS ? (
                <Button variante="secundario" tamano="sm" onClick={() => setMostrarTodasLasOficinas((v) => !v)}>
                  {mostrarTodasLasOficinas
                    ? `Ver solo top ${LIMITE_OFICINAS}`
                    : `Ver las ${numero(oficinasOrdenadas.length)} oficinas`}
                </Button>
              ) : null
            }
          >
            <div
              className={
                mostrarTodasLasOficinas
                  ? 'grid max-h-[520px] grid-cols-1 gap-3 overflow-y-auto pr-1 xl:grid-cols-2'
                  : 'grid grid-cols-1 gap-3 xl:grid-cols-2'
              }
            >
              {oficinasVisibles.map((fila) => {
                const completados = Math.max(0, fila.esperados - fila.faltantes)
                const estilo = colorAvance(fila.porcentaje_datos)
                return (
                  <button
                    key={fila.id ?? fila.nombre}
                    type="button"
                    onClick={() => {
                      if (fila.id) navegar(`/panel/equipos?oficina_id=${encodeURIComponent(fila.id)}&solo_faltantes=1`)
                    }}
                    className="group flex flex-col gap-2 rounded-[var(--radius-control)] border border-border/75 bg-surface-2/40 p-3 text-left transition-colors hover:border-primary/40 hover:bg-primary/5"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="flex min-w-0 items-center gap-2">
                        <span className="flex size-7 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-primary">
                          <Building2 size={14} aria-hidden />
                        </span>
                        <div className="min-w-0">
                          <p className="truncate text-sm font-semibold text-foreground">{fila.nombre}</p>
                          <p className="text-xs text-muted-foreground tabular-nums">
                            {etiquetaEquipos(fila.total)} · {numero(completados)} de {numero(fila.esperados)} campos
                          </p>
                        </div>
                      </div>
                      <div className="flex shrink-0 items-center gap-1.5">
                        <span className={`rounded-full px-2.5 py-0.5 text-xs font-bold tabular-nums ${estilo.pill}`}>
                          {Math.round(fila.porcentaje_datos)}%
                        </span>
                        <ChevronRight size={14} className="text-muted-foreground transition-transform group-hover:translate-x-0.5 group-hover:text-primary" aria-hidden />
                      </div>
                    </div>

                    <div className="h-1.5 w-full overflow-hidden rounded-full bg-muted">
                      <div
                        className={`h-full rounded-full ${estilo.barra}`}
                        style={{ width: `${Math.min(100, fila.porcentaje_datos)}%` }}
                      />
                    </div>

                    {(fila.campos_faltantes ?? []).length > 0 ? (
                      <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
                        <span className="text-[11px] text-muted-foreground">Más faltantes:</span>
                        {fila.campos_faltantes.slice(0, 3).map((campo) => (
                          <span
                            key={campo.campo}
                            className="inline-flex items-center gap-1 rounded-full border border-border/70 bg-surface px-2 py-0.5 text-[11px] font-medium text-foreground"
                          >
                            <span>{nombreCampo(campo.campo)}</span>
                            <span className="font-bold text-amber-700 dark:text-amber-300">
                              ({numero(campo.faltantes)})
                            </span>
                          </span>
                        ))}
                      </div>
                    ) : null}
                  </button>
                )
              })}
            </div>
          </Panel>
        </div>
      )}

      {/* Pie discreto con indicador global */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border/60 pt-3 text-xs text-muted-foreground">
        <span className="inline-flex items-center gap-1.5">
          <Layers size={13} className="text-primary" aria-hidden />
          <span>
            Totalidad global del inventario: <strong className="text-foreground">{porcentaje(datos?.porcentaje_global)}</strong>
          </span>
        </span>
        <span className="inline-flex items-center gap-1.5">
          <MapPin size={13} className="text-primary" aria-hidden />
          <span>Pulsa cualquier zona, tipo u oficina para ir directo a sus equipos pendientes.</span>
        </span>
      </div>
    </div>
  )
}
