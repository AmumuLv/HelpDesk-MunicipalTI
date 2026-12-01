/**
 * Mis equipos: el inventario de la persona, agrupado como lo vive.
 *
 * Primero los conjuntos (la computadora de la sala es una, la del escritorio es
 * otra), después el uso común de la oficina. Si no hay equipos registrados, se
 * dice con claridad a quién preguntar en vez de mostrar una tabla vacía.
 */

import {
  Barcode,
  Building2,
  ChevronRight,
  Cpu,
  HardDrive,
  Keyboard,
  Laptop,
  Layers,
  LifeBuoy,
  Monitor,
  Mouse,
  Package,
  Printer,
  Router,
  User,
  Users,
} from 'lucide-react'
import type { LucideIcon } from 'lucide-react'
import { useEffect, useMemo, useState } from 'react'
import { useSesion } from '../../estado/useSesion'
import { Link } from 'react-router-dom'

import { useEquiposDePersona } from '../../api/hooks'
import { DisponibilidadBadge } from '../../componentes/dominio/Badge'
import { EquipoEnVistaRapida } from '../../componentes/dominio/EquipoEnVistaRapida'
import { Button } from '../../componentes/base/Button'
import { BotonVolver } from '../../componentes/base/BotonVolver'
import { SearchInput } from '../../componentes/base/Campo'
import { DialogModal } from '../../componentes/base/Sobreposiciones'
import {
  EmptyState,
  ErrorState,
  Nota,
  PageHeader,
  SkeletonPanel,
} from '../../componentes/base/Estructura'

type EstiloEquipo = {
  Icono: LucideIcon
  caja: string
}

function estiloPorEquipo(tipo?: string | null, nombre?: string | null): EstiloEquipo {
  const texto = `${tipo ?? ''} ${nombre ?? ''}`.toLowerCase()
  if (/\b(?:impresora|esc[aá]ner|scanner|multifuncional|plotter)\b/.test(texto)) {
    return { Icono: Printer, caja: 'bg-orange-100 text-orange-700 dark:bg-orange-900/50 dark:text-orange-300' }
  }
  if (/\b(?:cpu|computadora|pc|torre|gabinete|desktop)\b/.test(texto) && !/\bmonitor\b/.test(texto)) {
    return { Icono: Cpu, caja: 'bg-blue-100 text-blue-700 dark:bg-blue-900/50 dark:text-blue-300' }
  }
  if (/\b(?:monitor|pantalla|display)\b/.test(texto)) {
    return { Icono: Monitor, caja: 'bg-amber-100 text-amber-700 dark:bg-amber-900/50 dark:text-amber-300' }
  }
  if (/\b(?:laptop|port[aá]til|notebook)\b/.test(texto)) {
    return { Icono: Laptop, caja: 'bg-cyan-100 text-cyan-700 dark:bg-cyan-900/50 dark:text-cyan-300' }
  }
  if (/\b(?:teclado|keyboard)\b/.test(texto)) {
    return { Icono: Keyboard, caja: 'bg-emerald-100 text-emerald-700 dark:bg-emerald-900/50 dark:text-emerald-300' }
  }
  if (/\b(?:mouse|rat[oó]n)\b/.test(texto)) {
    return { Icono: Mouse, caja: 'bg-violet-100 text-violet-700 dark:bg-violet-900/50 dark:text-violet-300' }
  }
  if (/\b(?:router|switch|red|wifi|m[oó]dem|access point)\b/.test(texto)) {
    return { Icono: Router, caja: 'bg-sky-100 text-sky-700 dark:bg-sky-900/50 dark:text-sky-300' }
  }
  if (/\b(?:ups|estabilizador|disco|servidor|proyector)\b/.test(texto)) {
    return { Icono: HardDrive, caja: 'bg-teal-100 text-teal-700 dark:bg-teal-900/50 dark:text-teal-300' }
  }
  return { Icono: Package, caja: 'bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300' }
}

type EquipoItem = {
  id: string
  tipo: string
  nombre_equipo?: string | null
  marca?: string | null
  modelo?: string | null
  estado: string
  codigo_patrimonial?: unknown
  responsable_nombre?: string | null
  oficina_nombre?: string | null
}

export function MisEquipos() {
  const sesion = useSesion()
  const equipos = useEquiposDePersona()
  const [busqueda, setBusqueda] = useState('')
  const [equipoVistaId, setEquipoVistaId] = useState<string | null>(null)
  const [equipoDetalle, setEquipoDetalle] = useState<EquipoItem | null>(null)

  const abrirEquipo = (equipo: EquipoItem) => {
    if (sesion.puede('equipos.ver')) {
      setEquipoVistaId(equipo.id)
    } else {
      setEquipoDetalle(equipo)
    }
  }

  useEffect(() => {
    document.title = 'Mis equipos · Mesa de Ayuda'
  }, [])

  const datos = equipos.data
  const porConjunto = useMemo(() => datos?.por_conjunto ?? [], [datos?.por_conjunto])
  const usoComun = useMemo(() => datos?.uso_comun_oficina ?? [], [datos?.uso_comun_oficina])
  const totalPropios = porConjunto.reduce((suma, grupo) => suma + grupo.equipos.length, 0)
  const total = totalPropios + usoComun.length

  const q = busqueda.trim().toLowerCase()
  const coincide = (e: EquipoItem) => {
    if (!q) return true
    const cod = typeof e.codigo_patrimonial === 'string' ? e.codigo_patrimonial : ''
    return `${e.nombre_equipo ?? ''} ${e.tipo} ${e.marca ?? ''} ${e.modelo ?? ''} ${cod} ${e.oficina_nombre ?? ''}`.toLowerCase().includes(q)
  }

  const conjuntosFiltrados = useMemo(
    () => porConjunto
      .map(g => ({ ...g, equipos: g.equipos.filter(coincide) }))
      .filter(g => g.equipos.length > 0),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [porConjunto, q],
  )
  const usoComunFiltrado = useMemo(
    () => usoComun.filter(coincide),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [usoComun, q],
  )

  if (equipos.isLoading) return <SkeletonPanel filas={4} />

  if (equipos.isError) {
    return (
      <ErrorState
        mensaje="No pudimos cargar tus equipos."
        detalle={equipos.error instanceof Error ? equipos.error.message : undefined}
        alReintentar={() => void equipos.refetch()}
      />
    )
  }

  if (total === 0) {
    return (
      <div className="space-y-5">
        <div className="space-y-1.5">
          <BotonVolver destino="/" />
          <PageHeader titulo="Mis equipos" descripcion="Los equipos que tienes asignados en esta institución." />
        </div>
        <EmptyState
          icono={<Monitor size={20} aria-hidden="true" />}
          titulo="No tienes equipos registrados"
          descripcion="Puedes pedir ayuda aunque tu equipo todavía no aparezca aquí."
          accion={
            <Button asChild variante="primario">
              <Link to={sesion.esTecnico ? '/panel/tickets/nuevo' : '/reportar'}>Pedir ayuda</Link>
            </Button>
          }
        />
      </div>
    )
  }

  const sinResultados = q && conjuntosFiltrados.length === 0 && usoComunFiltrado.length === 0

  return (
    <div className="space-y-5">
      <div className="space-y-1.5">
        <div className="flex items-center justify-between gap-2">
          <BotonVolver destino="/" />
          <div className="lg:hidden">
            <Button asChild variante="secundario" tamano="sm" className="rounded-full px-3" icono={<LifeBuoy size={14} />}>
              <Link to={sesion.esTecnico ? '/panel/tickets/nuevo' : '/reportar'}>Reportar</Link>
            </Button>
          </div>
        </div>
        <PageHeader
          titulo="Mis equipos"
          descripcion={`${total} ${total === 1 ? 'equipo disponible' : 'equipos disponibles'} en tu entorno de trabajo.`}
          acciones={
            <div className="hidden lg:block">
              <Button asChild variante="secundario" icono={<LifeBuoy size={15} />}>
                <Link to={sesion.esTecnico ? '/panel/tickets/nuevo' : '/reportar'}>Reportar un problema</Link>
              </Button>
            </div>
          }
        />
      </div>

      {/* ── Resumen compacto ── */}
      <div className="grid gap-3 sm:grid-cols-3">
        <div className="flex items-center gap-3 rounded-2xl border border-border bg-surface p-3.5 shadow-xs">
          <span className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-blue-100 text-blue-700 dark:bg-blue-900/50 dark:text-blue-300" aria-hidden="true">
            <Monitor size={19} />
          </span>
          <div>
            <p className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground">Total disponibles</p>
            <p className="text-xl font-extrabold tabular-nums text-foreground">{total}</p>
          </div>
        </div>
        <div className="flex items-center gap-3 rounded-2xl border border-border bg-surface p-3.5 shadow-xs">
          <span className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-indigo-100 text-indigo-700 dark:bg-indigo-900/50 dark:text-indigo-300" aria-hidden="true">
            <User size={19} />
          </span>
          <div>
            <p className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground">A tu cargo</p>
            <p className="text-xl font-extrabold tabular-nums text-foreground">{totalPropios}</p>
          </div>
        </div>
        <div className="flex items-center gap-3 rounded-2xl border border-border bg-surface p-3.5 shadow-xs">
          <span className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-teal-100 text-teal-700 dark:bg-teal-900/50 dark:text-teal-300" aria-hidden="true">
            <Users size={19} />
          </span>
          <div>
            <p className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground">Uso común de oficina</p>
            <p className="text-xl font-extrabold tabular-nums text-foreground">{usoComun.length}</p>
          </div>
        </div>
      </div>

      {total > 4 ? (
        <div className="max-w-md">
          <SearchInput
            etiqueta="Buscar en mis equipos"
            ocultarEtiqueta
            valor={busqueda}
            alCambiar={setBusqueda}
            placeholder="Buscar por nombre, tipo o código patrimonial…"
          />
        </div>
      ) : null}

      {sinResultados ? (
        <EmptyState
          compacto
          icono={<Monitor size={20} aria-hidden="true" />}
          titulo="Ningún equipo coincide con tu búsqueda"
          descripcion="Prueba con otro nombre, tipo de equipo o limpia el buscador."
          accion={<Button onClick={() => setBusqueda('')}>Limpiar búsqueda</Button>}
        />
      ) : (
        <div className="space-y-4">
          {conjuntosFiltrados.map((grupo) => {
            const esConjunto = Boolean(grupo.conjunto)
            return (
              <GrupoEquipos
                key={grupo.conjunto ?? 'sin-conjunto'}
                titulo={grupo.conjunto ?? 'Equipos individuales'}
                etiquetaConteo={`${grupo.equipos.length} ${esConjunto ? (grupo.equipos.length === 1 ? 'componente' : 'componentes') : (grupo.equipos.length === 1 ? 'equipo' : 'equipos')}`}
                equipos={grupo.equipos}
                alSeleccionar={abrirEquipo}
              />
            )
          })}

          {usoComunFiltrado.length ? (
            <GrupoEquipos
              titulo="Uso común de la oficina"
              subtitulo="Equipos compartidos que puede usar cualquier persona de la oficina"
              etiquetaConteo={`${usoComunFiltrado.length} ${usoComunFiltrado.length === 1 ? 'equipo' : 'equipos'}`}
              equipos={usoComunFiltrado}
              compartido
              alSeleccionar={abrirEquipo}
            />
          ) : null}
        </div>
      )}

      <Nota tono="info" titulo="¿Falta algún equipo o ves un dato incorrecto?" icono={<Users size={16} aria-hidden="true" />}>
        <p>
          Si un equipo no aparece o está mal descrito,{' '}
          <Link to={sesion.esTecnico ? '/panel/tickets/nuevo' : '/reportar?tipo=Otro&solicitud=inventario'} className="font-semibold underline">
            avisa a soporte TI
          </Link>
          . No necesitas elegir un equipo para enviar tu reporte.
        </p>
      </Nota>

      {equipoVistaId ? (
        <EquipoEnVistaRapida
          equipoId={equipoVistaId}
          volverInventario="/panel/mis-equipos"
          cerrar={() => setEquipoVistaId(null)}
        />
      ) : null}

      <DialogModal
        abierto={Boolean(equipoDetalle)}
        alCerrar={() => setEquipoDetalle(null)}
        titulo={equipoDetalle?.nombre_equipo || equipoDetalle?.tipo || 'Detalle del equipo'}
        descripcion={equipoDetalle?.tipo}
        pie={
          equipoDetalle ? (
            <div className="flex w-full flex-col-reverse gap-2 sm:flex-row sm:items-center sm:justify-between">
              <Button asChild variante="primario" className="w-full sm:w-auto" icono={<LifeBuoy size={15} />}>
                <Link to="/reportar" onClick={() => setEquipoDetalle(null)}>Reportar un problema</Link>
              </Button>
              <Button variante="secundario" className="w-full sm:w-auto" onClick={() => setEquipoDetalle(null)}>Cerrar</Button>
            </div>
          ) : undefined
        }
      >
        {equipoDetalle ? (() => {
          const est = estiloPorEquipo(equipoDetalle.tipo, equipoDetalle.nombre_equipo)
          const IconoEq = est.Icono
          const codigoPat = typeof equipoDetalle.codigo_patrimonial === 'string' && equipoDetalle.codigo_patrimonial.trim()
            ? equipoDetalle.codigo_patrimonial.trim()
            : 'Sin código'
          const marcaModelo = [equipoDetalle.marca, equipoDetalle.modelo].filter(Boolean).join(' · ') || 'No especificado'

          return (
            <div className="space-y-3.5">
              {/* Cabecera visual del equipo + estado */}
              <div className="flex items-center justify-between gap-3 rounded-2xl border border-border/80 bg-surface-2/50 p-3.5">
                <div className="flex min-w-0 items-center gap-3">
                  <span className={`flex size-11 shrink-0 items-center justify-center rounded-xl ${est.caja}`} aria-hidden="true">
                    <IconoEq size={21} />
                  </span>
                  <div className="min-w-0">
                    <p className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground">Tipo de equipo</p>
                    <p className="truncate text-sm font-extrabold text-foreground">{equipoDetalle.tipo}</p>
                  </div>
                </div>
                <div className="shrink-0">
                  <DisponibilidadBadge estado={equipoDetalle.estado} tamano="sm" />
                </div>
              </div>

              {/* Ficha técnica compacta con íconos de color */}
              <dl className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                <div className="flex items-start gap-2.5 rounded-xl border border-border/80 bg-surface p-3">
                  <span className="flex size-8 shrink-0 items-center justify-center rounded-lg bg-indigo-100/90 text-indigo-700 dark:bg-indigo-950/60 dark:text-indigo-300" aria-hidden="true">
                    <Barcode size={16} />
                  </span>
                  <div className="min-w-0">
                    <dt className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground">Código patrimonial</dt>
                    <dd className="mt-0.5 break-all font-mono text-sm font-semibold text-foreground">{codigoPat}</dd>
                  </div>
                </div>

                <div className="flex items-start gap-2.5 rounded-xl border border-border/80 bg-surface p-3">
                  <span className="flex size-8 shrink-0 items-center justify-center rounded-lg bg-cyan-100/90 text-cyan-700 dark:bg-cyan-950/60 dark:text-cyan-300" aria-hidden="true">
                    <Layers size={16} />
                  </span>
                  <div className="min-w-0">
                    <dt className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground">Marca / Modelo</dt>
                    <dd className="mt-0.5 break-words text-sm font-semibold text-foreground">{marcaModelo}</dd>
                  </div>
                </div>

                {equipoDetalle.oficina_nombre ? (
                  <div className="flex items-start gap-2.5 rounded-xl border border-border/80 bg-surface p-3 sm:col-span-2">
                    <span className="flex size-8 shrink-0 items-center justify-center rounded-lg bg-blue-100/90 text-blue-700 dark:bg-blue-950/60 dark:text-blue-300" aria-hidden="true">
                      <Building2 size={16} />
                    </span>
                    <div className="min-w-0">
                      <dt className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground">Oficina</dt>
                      <dd className="mt-0.5 break-words text-sm font-semibold text-foreground">{equipoDetalle.oficina_nombre}</dd>
                    </div>
                  </div>
                ) : null}

                {equipoDetalle.responsable_nombre ? (
                  <div className="flex items-start gap-2.5 rounded-xl border border-border/80 bg-surface p-3 sm:col-span-2">
                    <span className="flex size-8 shrink-0 items-center justify-center rounded-lg bg-teal-100/90 text-teal-700 dark:bg-teal-950/60 dark:text-teal-300" aria-hidden="true">
                      <User size={16} />
                    </span>
                    <div className="min-w-0">
                      <dt className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground">Responsable</dt>
                      <dd className="mt-0.5 break-words text-sm font-semibold text-foreground">{equipoDetalle.responsable_nombre}</dd>
                    </div>
                  </div>
                ) : null}
              </dl>
            </div>
          )
        })() : null}
      </DialogModal>
    </div>
  )
}

function GrupoEquipos({
  titulo,
  subtitulo,
  etiquetaConteo,
  equipos,
  compartido = false,
  alSeleccionar,
}: {
  titulo: string
  subtitulo?: string
  etiquetaConteo: string
  equipos: EquipoItem[]
  compartido?: boolean
  alSeleccionar: (equipo: EquipoItem) => void
}) {
  const oficinasUnicas = [...new Set(equipos.map((e) => e.oficina_nombre).filter(Boolean))]
  const oficinaComun = oficinasUnicas.length === 1 ? oficinasUnicas[0] : null
  return (
    <section className="overflow-hidden rounded-2xl border border-border bg-surface shadow-xs">
      <header className="flex flex-wrap items-center justify-between gap-2.5 border-b border-border bg-gradient-to-r from-primary-soft/55 via-surface-2/50 to-transparent px-4 py-3">
        <div className="flex min-w-0 flex-wrap items-center gap-2.5">
          <span
            className={`flex size-8 shrink-0 items-center justify-center rounded-lg ${
              compartido
                ? 'bg-teal-100 text-teal-700 dark:bg-teal-900/50 dark:text-teal-300'
                : 'bg-primary-soft text-primary-strong'
            }`}
            aria-hidden="true"
          >
            {compartido ? <Users size={16} /> : <Layers size={16} />}
          </span>
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="truncate text-sm font-bold text-foreground">{titulo}</h2>
              {oficinaComun ? (
                <span className="inline-flex items-center gap-1 rounded-full border border-border bg-surface px-2.5 py-0.5 text-xs font-medium text-muted-foreground">
                  <Building2 size={11} className="shrink-0 text-primary-strong" aria-hidden="true" />
                  <span className="truncate">{oficinaComun}</span>
                </span>
              ) : null}
            </div>
            {subtitulo ? <p className="mt-0.5 text-xs text-muted-foreground">{subtitulo}</p> : null}
          </div>
        </div>
        <span className="rounded-full border border-primary-borde bg-surface px-2.5 py-0.5 text-xs font-bold text-primary-strong">
          {etiquetaConteo}
        </span>
      </header>
      <ul className="grid grid-cols-1 gap-3 p-3.5 lg:grid-cols-2">
        {equipos.map((equipo) => (
          <li key={equipo.id}>
            <TarjetaEquipo
              equipo={equipo}
              compartido={compartido}
              ocultarOficina={Boolean(oficinaComun)}
              alAbrir={() => alSeleccionar(equipo)}
            />
          </li>
        ))}
      </ul>
    </section>
  )
}

function TarjetaEquipo({
  equipo,
  compartido = false,
  ocultarOficina = false,
  alAbrir,
}: {
  equipo: EquipoItem
  compartido?: boolean
  ocultarOficina?: boolean
  alAbrir: () => void
}) {
  const nombre = equipo.nombre_equipo || `${equipo.marca ?? ''} ${equipo.modelo ?? ''}`.trim() || equipo.tipo
  const codigo = typeof equipo.codigo_patrimonial === 'string' && equipo.codigo_patrimonial.trim() ? equipo.codigo_patrimonial.trim() : null
  const estilo = estiloPorEquipo(equipo.tipo, equipo.nombre_equipo)
  const Icono = estilo.Icono

  return (
    <button
      type="button"
      onClick={alAbrir}
      className="group flex w-full items-center gap-3 rounded-xl border border-border bg-surface px-3.5 py-3 text-left transition-all hover:border-primary/45 hover:bg-surface-2/40 hover:shadow-xs focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
    >
      <span className={`flex size-10 shrink-0 items-center justify-center rounded-xl ${estilo.caja}`} aria-hidden="true">
        <Icono size={19} />
      </span>
      <div className="min-w-0 flex-1">
        <p className="truncate text-sm font-bold text-foreground group-hover:text-primary-strong" title={nombre}>{nombre}</p>
        <div className="mt-1 flex flex-wrap items-center gap-1.5 text-xs text-muted-foreground">
          <span className="rounded-md bg-surface-2 px-1.5 py-0.5 text-[11px] font-semibold text-foreground/85">
            {equipo.tipo}
          </span>
          {codigo ? (
            <span className="inline-flex items-center gap-1 rounded-md border border-border/80 bg-surface-2/60 px-1.5 py-0.5 font-mono text-[11px] text-foreground/90">
              <Barcode size={11} className="shrink-0 text-muted-foreground" aria-hidden="true" />
              {codigo}
            </span>
          ) : (
            <span className="text-[11px] italic text-muted-foreground/75">Sin código</span>
          )}
          {!ocultarOficina && equipo.oficina_nombre ? (
            <span className="inline-flex items-center gap-1 truncate text-[11.5px]">
              <Building2 size={11} className="shrink-0" aria-hidden="true" />
              <span className="truncate">{equipo.oficina_nombre}</span>
            </span>
          ) : equipo.responsable_nombre ? (
            <span className="inline-flex items-center gap-1 truncate text-[11.5px]">
              <User size={11} className="shrink-0" aria-hidden="true" />
              <span className="truncate">{equipo.responsable_nombre}</span>
            </span>
          ) : compartido ? (
            <span className="inline-flex items-center gap-1 text-[11.5px]">
              <Users size={11} className="shrink-0" aria-hidden="true" />
              Uso compartido
            </span>
          ) : null}
        </div>
      </div>
      <div className="flex shrink-0 items-center gap-2">
        <DisponibilidadBadge estado={equipo.estado} tamano="sm" />
        <ChevronRight
          size={15}
          className="text-muted-foreground transition-transform group-hover:translate-x-0.5 group-hover:text-primary-strong"
          aria-hidden="true"
        />
      </div>
    </button>
  )
}
