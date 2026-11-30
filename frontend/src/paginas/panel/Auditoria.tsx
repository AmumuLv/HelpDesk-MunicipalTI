/**
 * Auditoría: qué hizo cada persona y cuándo.
 *
 * Registro de solo lectura, con el antes y el después de cada cambio. No hay
 * forma de editar ni de borrar: es el historial del sistema, y por eso mismo no
 * se toca desde la interfaz.
 */

import {
  Activity,
  AlertTriangle,
  BookOpen,
  Building2,
  Calendar,
  Clock3,
  Eye,
  FileSpreadsheet,
  KeyRound,
  Monitor,
  ScrollText,
  Settings,
  ShieldAlert,
  ShieldCheck,
  Ticket,
  User,
} from 'lucide-react'
import type { LucideIcon } from 'lucide-react'
import { useEffect, useMemo, useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { api, consulta } from '../../api/cliente'
import { useSesion } from '../../estado/useSesion'
import { Link } from 'react-router-dom'

import { useAuditoria, useUsuarios } from '../../api/hooks'
import type { FiltrosAuditoria } from '../../api/tipos'
import { DataTable, type ColumnaTabla } from '../../componentes/dominio/DataTable'
import {
  BuscadorMini,
  FiltroRicoPopover,
  OpcionFila,
  SelectorPeriodoRico,
  SelectorResponsableRico,
} from '../../componentes/dominio/FiltrosRicos'
import { Button } from '../../componentes/base/Button'
import { DialogModal } from '../../componentes/base/Sobreposiciones'
import { EmptyState, ErrorState, Nota, PageHeader } from '../../componentes/base/Estructura'
import { fechaHora, hoy, numero, sumarDias } from '../../dominio/formato'
import { cambiosAuditoria, ENTIDADES_AUDITORIA, limpiarTextoAuditoria } from '../../dominio/auditoria'

type Registro = {
  id: string
  accion: string
  entidad: string
  entidad_id?: string | null
  usuario_nombre: string
  rol?: string
  accion_texto?: string
  resumen?: string
  fecha: string
  antes?: Record<string, unknown> | null
  despues?: Record<string, unknown> | null
  resultado?: string
  fuera_plazo_revision?: boolean
}

type EstiloEntidad = {
  Icono: LucideIcon
  chip: string
  iconoBox: string
}

function estiloEntidad(entidad: string): EstiloEntidad {
  const e = entidad.toLowerCase()
  if (/ticket/.test(e)) {
    return {
      Icono: Ticket,
      chip: 'bg-blue-50 text-blue-700 border-blue-200 dark:bg-blue-950/50 dark:text-blue-300 dark:border-blue-800/60',
      iconoBox: 'bg-blue-100 text-blue-700 dark:bg-blue-900/50 dark:text-blue-300',
    }
  }
  if (/articulo|kb|guia|respuesta/.test(e)) {
    return {
      Icono: BookOpen,
      chip: 'bg-indigo-50 text-indigo-700 border-indigo-200 dark:bg-indigo-950/50 dark:text-indigo-300 dark:border-indigo-800/60',
      iconoBox: 'bg-indigo-100 text-indigo-700 dark:bg-indigo-900/50 dark:text-indigo-300',
    }
  }
  if (/activo|equipo|conjunto|inventario|campana/.test(e)) {
    return {
      Icono: Monitor,
      chip: 'bg-violet-50 text-violet-700 border-violet-200 dark:bg-violet-950/50 dark:text-violet-300 dark:border-violet-800/60',
      iconoBox: 'bg-violet-100 text-violet-700 dark:bg-violet-900/50 dark:text-violet-300',
    }
  }
  if (/usuario|cuenta|permiso|rol/.test(e)) {
    return {
      Icono: KeyRound,
      chip: 'bg-amber-50 text-amber-700 border-amber-200 dark:bg-amber-950/50 dark:text-amber-300 dark:border-amber-800/60',
      iconoBox: 'bg-amber-100 text-amber-700 dark:bg-amber-900/50 dark:text-amber-300',
    }
  }
  if (/importacion|exportacion|reporte/.test(e)) {
    return {
      Icono: FileSpreadsheet,
      chip: 'bg-teal-50 text-teal-700 border-teal-200 dark:bg-teal-950/50 dark:text-teal-300 dark:border-teal-800/60',
      iconoBox: 'bg-teal-100 text-teal-700 dark:bg-teal-900/50 dark:text-teal-300',
    }
  }
  if (/zona|oficina/.test(e)) {
    return {
      Icono: Building2,
      chip: 'bg-cyan-50 text-cyan-700 border-cyan-200 dark:bg-cyan-950/50 dark:text-cyan-300 dark:border-cyan-800/60',
      iconoBox: 'bg-cyan-100 text-cyan-700 dark:bg-cyan-900/50 dark:text-cyan-300',
    }
  }
  if (/sesion|seguridad|auth|acceso/.test(e)) {
    return {
      Icono: ShieldAlert,
      chip: 'bg-rose-50 text-rose-700 border-rose-200 dark:bg-rose-950/50 dark:text-rose-300 dark:border-rose-800/60',
      iconoBox: 'bg-rose-100 text-rose-700 dark:bg-rose-900/50 dark:text-rose-300',
    }
  }
  return {
    Icono: Settings,
    chip: 'bg-slate-100 text-slate-700 border-slate-200 dark:bg-slate-800/70 dark:text-slate-300 dark:border-slate-700',
    iconoBox: 'bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300',
  }
}

function etiquetaEntidad(entidad: string): string {
  const conocida = ENTIDADES_AUDITORIA[entidad]
  if (conocida) return conocida
  const limpia = entidad.replaceAll('_', ' ').trim()
  return limpia ? limpia.charAt(0).toUpperCase() + limpia.slice(1) : 'Sistema'
}

function estiloRol(rol?: string): string {
  const r = (rol || '').toLowerCase()
  if (r.includes('admin')) return 'bg-amber-50 text-amber-800 border-amber-200 dark:bg-amber-950/50 dark:text-amber-300 dark:border-amber-800/60'
  if (r.includes('tecnic') || r.includes('técnic')) return 'bg-cyan-50 text-cyan-800 border-cyan-200 dark:bg-cyan-950/50 dark:text-cyan-300 dark:border-cyan-800/60'
  return 'bg-slate-100 text-slate-700 border-slate-200 dark:bg-slate-800/70 dark:text-slate-300 dark:border-slate-700'
}

function iniciales(nombre: string): string {
  const partes = nombre.trim().split(/\s+/).filter(Boolean)
  if (!partes.length) return 'S'
  if (partes.length === 1) return partes[0].slice(0, 2).toUpperCase()
  return `${partes[0][0]}${partes[1][0]}`.toUpperCase()
}

function SelectorAccionRico({
  valor,
  acciones,
  alCambiar,
}: {
  valor: string
  acciones: { clave?: string; texto?: string }[]
  alCambiar: (v: string) => void
}) {
  const [abierto, setAbierto] = useState(false)
  const [buscar, setBuscar] = useState('')
  const activa = acciones.find(a => (a.clave ?? '') === valor)
  const filtradas = buscar.trim()
    ? acciones.filter(a => `${a.texto ?? ''} ${a.clave ?? ''}`.toLowerCase().includes(buscar.trim().toLowerCase()))
    : acciones

  return (
    <FiltroRicoPopover
      etiqueta="Acción"
      abierto={abierto}
      alCambiar={e => { setAbierto(e); if (!e) setBuscar('') }}
      ancho="w-72"
      activo={Boolean(valor)}
      contenidoDisparador={
        activa ? (
          <span className="flex min-w-0 items-center gap-2">
            <Activity size={14} className="shrink-0 text-primary" aria-hidden />
            <span className="truncate font-medium text-foreground">{limpiarTextoAuditoria(activa.texto || activa.clave)}</span>
          </span>
        ) : (
          <span className="flex min-w-0 items-center gap-2">
            <Activity size={14} className="shrink-0 text-muted-foreground" aria-hidden />
            <span className="truncate">Todas las acciones</span>
          </span>
        )
      }
    >
      <div className="space-y-2">
        {acciones.length > 5 ? <BuscadorMini valor={buscar} alCambiar={setBuscar} placeholder="Buscar acción…" /> : null}
        <div className="sin-barra max-h-64 space-y-0.5 overflow-y-auto">
          {!buscar ? (
            <OpcionFila elegido={!valor} alElegir={() => { alCambiar(''); setAbierto(false) }}>
              <span>Todas las acciones</span>
            </OpcionFila>
          ) : null}
          {filtradas.map(item => {
            const clave = item.clave ?? ''
            const texto = limpiarTextoAuditoria(item.texto ?? clave)
            return (
              <OpcionFila key={clave} elegido={valor === clave} alElegir={() => { alCambiar(clave); setAbierto(false) }}>
                <span className="truncate">{texto}</span>
              </OpcionFila>
            )
          })}
          {filtradas.length === 0 ? <p className="px-2.5 py-2 text-xs text-muted-foreground">Sin coincidencias.</p> : null}
        </div>
      </div>
    </FiltroRicoPopover>
  )
}

export function Auditoria() {
  const [detalle, setDetalle] = useState<Registro | null>(null)
  const [filtros, setFiltros] = useState<FiltrosAuditoria>({})
  const [cursores, setCursores] = useState<(string | undefined)[]>([undefined])
  const [pagina, setPagina] = useState(1)
  const [totalInicial, setTotalInicial] = useState<number | null>(null)
  const sesion = useSesion()
  const principal = sesion.usuario?.administrador_principal === true
  const [anio, setAnio] = useState<number | null>(null)
  const revision = useQuery({
    queryKey: ['auditoria', 'revision-anual', anio], enabled: principal && anio !== null,
    queryFn: () => api.obtener<{ total: number; movimientos_visibles: number; plazo_revision_dias?: number | null }>(`/auditoria/revision-anual${consulta({ anio })}`),
  })
  const porPagina = 20
  const auditoria = useAuditoria({ ...filtros, pagina, por_pagina: porPagina, cursor: cursores[pagina - 1] })
  const usuarios = useUsuarios({ por_pagina: 100 }, sesion.puede('usuarios.ver'))
  const listaUsuarios = useMemo(() => usuarios.data?.items ?? [], [usuarios.data?.items])
  const total = auditoria.data?.total ?? totalInicial
  const siguiente = auditoria.data?.siguiente_cursor

  const opcionesAnios = useMemo(
    () => [
      { valor: '', etiqueta: 'Todos los años' },
      ...Array.from({ length: Math.min(12, new Date().getFullYear() - 2019) }, (_, indice) => {
        const valor = String(new Date().getFullYear() - indice)
        return { valor, etiqueta: `Año ${valor}` }
      }),
    ],
    [],
  )

  const presetsPeriodo = useMemo(() => {
    const h = hoy()
    return [
      { etiqueta: 'Hoy', d: h, h },
      { etiqueta: '7 días', d: sumarDias(h, -6), h },
      { etiqueta: '30 días', d: sumarDias(h, -29), h },
      { etiqueta: 'Todo', d: '', h: '' },
    ]
  }, [])

  function cambiarFiltro(cambio: Partial<FiltrosAuditoria>) {
    if ('desde' in cambio || 'hasta' in cambio) setAnio(null)
    setFiltros((actual) => ({
      ...actual,
      ...cambio,
      ...(('desde' in cambio || 'hasta' in cambio) ? { incluir_cotidianos: false } : {}),
    }))
    setPagina(1)
    setCursores([undefined])
    setTotalInicial(null)
  }

  function seleccionarAnio(valor: string) {
    const elegido = valor ? Number(valor) : null
    cambiarFiltro({
      desde: elegido ? `${elegido}-01-01` : '',
      hasta: elegido ? `${elegido}-12-31` : '',
    })
    setAnio(elegido)
    setFiltros((actual) => ({ ...actual, incluir_cotidianos: Boolean(elegido), accion: undefined, entidad: undefined }))
  }

  function limpiarTodo() {
    setAnio(null)
    setFiltros({})
    setPagina(1)
    setCursores([undefined])
    setTotalInicial(null)
  }

  function avanzar() {
    if (!siguiente) return
    setTotalInicial(total)
    setCursores((actual) => [...actual.slice(0, pagina), siguiente])
    setPagina(pagina + 1)
  }

  const rangoInvalido = Boolean(filtros.desde && filtros.hasta && filtros.hasta < filtros.desde)
  const hayFiltros = Boolean(filtros.desde || filtros.hasta || filtros.accion || filtros.usuario_id || anio !== null)

  useEffect(() => {
    document.title = 'Auditoría · Mesa de Ayuda TI'
  }, [])

  const acciones = (auditoria.data?.acciones ?? []) as { clave?: string; texto?: string }[]
  const cambios = cambiosAuditoria(detalle?.antes, detalle?.despues)

  const columnas: ColumnaTabla<Registro>[] = [
    {
      accessorKey: 'fecha',
      header: 'Fecha',
      cell: ({ row }) => (
        <div className="flex items-start gap-2 whitespace-nowrap">
          <Clock3 size={14} className="mt-0.5 shrink-0 text-muted-foreground" aria-hidden="true" />
          <div>
            <span className="block text-sm font-medium tabular-nums text-foreground">{fechaHora(row.original.fecha)}</span>
            {row.original.fuera_plazo_revision ? (
              <span className="mt-0.5 inline-flex items-center gap-1 rounded-full bg-amber-50 px-2 py-0.5 text-[10.5px] font-semibold text-amber-700 dark:bg-amber-950/50 dark:text-amber-300">
                <AlertTriangle size={10} aria-hidden="true" /> Revisar conservación
              </span>
            ) : null}
          </div>
        </div>
      ),
    },
    {
      accessorKey: 'usuario_nombre',
      header: 'Quién',
      cell: ({ row }) => (
        <div className="flex min-w-0 items-center gap-2.5">
          <span className="flex size-8 shrink-0 items-center justify-center rounded-full bg-primary-soft text-xs font-bold text-primary-strong">
            {iniciales(row.original.usuario_nombre || 'Sistema')}
          </span>
          <div className="min-w-0">
            <span className="block truncate text-sm font-semibold text-foreground">{row.original.usuario_nombre || 'Sistema'}</span>
            {row.original.rol ? (
              <span className={`mt-0.5 inline-block rounded-full border px-2 py-0.2 text-[10.5px] font-semibold capitalize ${estiloRol(row.original.rol)}`}>
                {row.original.rol}
              </span>
            ) : null}
          </div>
        </div>
      ),
    },
    {
      accessorKey: 'accion',
      header: 'Movimiento',
      cell: ({ row }) => {
        const est = estiloEntidad(row.original.entidad)
        const IcoEnt = est.Icono
        const esAlerta = ['error', 'fallido', 'denegado', 'bloqueado'].includes(row.original.resultado ?? '')
        return (
          <div className="min-w-0">
            <span className="block text-sm font-semibold text-foreground">{limpiarTextoAuditoria(row.original.accion_texto || row.original.accion)}</span>
            <div className="mt-1 flex flex-wrap items-center gap-1.5">
              <span className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[11px] font-semibold ${est.chip}`}>
                <IcoEnt size={11} aria-hidden="true" />
                {etiquetaEntidad(row.original.entidad)}
              </span>
              {esAlerta ? (
                <span className="inline-flex items-center gap-1 rounded-full border border-rose-200 bg-rose-50 px-2 py-0.5 text-[11px] font-semibold text-rose-700 dark:border-rose-800/60 dark:bg-rose-950/50 dark:text-rose-300">
                  <ShieldAlert size={11} aria-hidden="true" /> Alerta de seguridad
                </span>
              ) : null}
            </div>
          </div>
        )
      },
    },
    {
      accessorKey: 'resumen',
      header: 'Detalle',
      cell: ({ row }) => (
        <div className="min-w-[200px] max-w-md whitespace-normal">
          <p className="line-clamp-2 break-words text-sm leading-snug text-muted-foreground">
            {limpiarTextoAuditoria(row.original.resumen) || 'Sin descripción adicional'}
          </p>
          <button
            type="button"
            onClick={() => setDetalle(row.original)}
            className="mt-1.5 inline-flex items-center gap-1 text-xs font-semibold text-primary-strong hover:underline"
          >
            <Eye size={12} aria-hidden="true" /> Ver detalle
          </button>
        </div>
      ),
    },
  ]

  const detalleEstilo = detalle ? estiloEntidad(detalle.entidad) : null

  return (
    <>
      <PageHeader
        titulo="Auditoría"
        descripcion="Historial de movimientos importantes y alertas de seguridad del sistema."
        acciones={
          <Button variante="secundario" asChild>
            <Link
              to={`/panel/reportes?tipo=auditoria&desde=${filtros.desde || ''}&hasta=${filtros.hasta || ''}${filtros.accion ? `&accion=${encodeURIComponent(filtros.accion)}` : ''}${filtros.usuario_id ? `&usuario_id=${encodeURIComponent(filtros.usuario_id)}` : ''}`}
              className="flex min-w-0 items-center gap-2"
            >
              <ShieldCheck size={16} className="shrink-0" aria-hidden="true" />
              <span className="min-w-0 truncate">Reporte de auditoría</span>
            </Link>
          </Button>
        }
      />

      {/* ── Barra de filtros unificada (incluye Revisión anual compacta) ── */}
      <div className="mb-4 rounded-2xl border border-border bg-surface p-4 shadow-xs">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2.5 border-b border-border/70 pb-3">
          <div className="flex flex-wrap items-center gap-2">
            <span className="inline-flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-muted-foreground">
              <Calendar size={13} aria-hidden="true" /> Rango rápido:
            </span>
            {presetsPeriodo.map((p) => {
              const activo = (filtros.desde || '') === p.d && (filtros.hasta || '') === p.h && anio === null
              return (
                <button
                  key={p.etiqueta}
                  type="button"
                  onClick={() => cambiarFiltro({ desde: p.d, hasta: p.h })}
                  className={`rounded-full px-2.5 py-1 text-xs font-semibold transition-colors ${
                    activo
                      ? 'bg-primary text-primary-foreground shadow-xs'
                      : 'border border-border bg-surface text-muted-foreground hover:border-primary/40 hover:text-foreground'
                  }`}
                >
                  {p.etiqueta}
                </button>
              )
            })}
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            {total !== null ? (
              <span className="rounded-full bg-surface-2 px-2.5 py-1 text-xs font-semibold text-muted-foreground">
                {numero(total)} movimiento{total === 1 ? '' : 's'}
              </span>
            ) : null}
            {hayFiltros ? (
              <button
                type="button"
                onClick={limpiarTodo}
                className="text-xs font-semibold text-primary-strong hover:underline"
              >
                Limpiar filtros
              </button>
            ) : null}
          </div>
        </div>

        <div className={`grid items-end gap-3 sm:grid-cols-2 ${principal ? 'xl:grid-cols-5' : 'lg:grid-cols-4'}`}>
          <label className="flex min-w-0 flex-col gap-1.5">
            <span className="text-sm font-semibold text-foreground">Desde</span>
            <input
              type="date"
              value={filtros.desde ?? ''}
              onChange={(evento) => cambiarFiltro({ desde: evento.target.value })}
              className="h-[var(--spacing-control)] rounded-[var(--radius-control)] border border-input bg-surface px-3 text-sm"
            />
          </label>
          <label className="flex min-w-0 flex-col gap-1.5">
            <span className="text-sm font-semibold text-foreground">Hasta</span>
            <input
              type="date"
              value={filtros.hasta ?? ''}
              onChange={(evento) => cambiarFiltro({ hasta: evento.target.value })}
              className="h-[var(--spacing-control)] rounded-[var(--radius-control)] border border-input bg-surface px-3 text-sm"
            />
          </label>
          <SelectorAccionRico
            valor={filtros.accion || ''}
            acciones={acciones}
            alCambiar={(v) => cambiarFiltro({ accion: v || undefined })}
          />
          {sesion.puede('usuarios.ver') ? (
            <SelectorResponsableRico
              etiqueta="Usuario"
              valor={filtros.usuario_id || ''}
              personas={listaUsuarios}
              placeholder="Todos los usuarios"
              alCambiar={(id) => cambiarFiltro({ usuario_id: id || undefined })}
            />
          ) : null}
          {principal ? (
            <SelectorPeriodoRico
              etiqueta="Revisión anual"
              valor={anio ? String(anio) : ''}
              opciones={opcionesAnios}
              placeholder="Seleccionar año"
              alCambiar={seleccionarAnio}
            />
          ) : null}
        </div>

        {principal && anio !== null && revision.data ? (
          <div className="mt-3 flex flex-wrap items-center gap-2 rounded-xl border border-primary/20 bg-primary-soft/30 px-3.5 py-2 text-xs text-foreground">
            <ShieldCheck size={14} className="shrink-0 text-primary-strong" aria-hidden="true" />
            <span>
              <strong>Revisión {anio}:</strong> {numero(revision.data.total)} registros conservados ({numero(revision.data.movimientos_visibles)} en la vista habitual).
              {revision.data.plazo_revision_dias
                ? ` Plazo de revisión: ${revision.data.plazo_revision_dias} días.`
                : ' Conservación sin caducidad configurada.'}
            </span>
          </div>
        ) : null}
        {principal && revision.isError ? (
          <div className="mt-3">
            <ErrorState compacto mensaje="No pudimos cargar la revisión anual." alReintentar={() => void revision.refetch()} />
          </div>
        ) : null}
      </div>

      {rangoInvalido ? (
        <Nota tono="aviso">La fecha final debe ser igual o posterior a la inicial.</Nota>
      ) : auditoria.isError ? (
        <ErrorState
          mensaje="No pudimos cargar el registro de auditoría."
          detalle={auditoria.error instanceof Error ? auditoria.error.message : undefined}
          alReintentar={() => void auditoria.refetch()}
        />
      ) : (auditoria.data?.items.length ?? 0) === 0 && !auditoria.isLoading ? (
        <EmptyState
          icono={<ScrollText size={20} aria-hidden="true" />}
          titulo="No hay movimientos en este periodo"
          descripcion="Amplía el rango de fechas o limpia los filtros activos."
        />
      ) : (
        <>
          <DataTable
            columnas={columnas}
            datos={(auditoria.data?.items ?? []) as Registro[]}
            claveFila={(fila) => fila.id}
            cargando={auditoria.isLoading}
            columnasConfigurables
            etiquetaVacia="No hay movimientos en este periodo."
            tarjeta={(registro) => (
              <div className="space-y-1.5">
                <p className="font-semibold text-foreground">{limpiarTextoAuditoria(registro.accion_texto || registro.accion)}</p>
                <p className="text-sm text-muted-foreground">{limpiarTextoAuditoria(registro.resumen) || 'Sin descripción adicional'}</p>
                <p className="text-xs text-muted-foreground">
                  {registro.usuario_nombre} · {etiquetaEntidad(registro.entidad)} · {fechaHora(registro.fecha)}
                </p>
                {registro.fuera_plazo_revision ? <small className="block text-amber-700">Revisar conservación</small> : null}
                <button
                  type="button"
                  className="mt-1 inline-flex items-center gap-1 text-xs font-semibold text-primary-strong hover:underline"
                  onClick={() => setDetalle(registro)}
                >
                  <Eye size={12} aria-hidden="true" /> Ver detalle
                </button>
              </div>
            )}
          />
          {auditoria.data?.items.length ? (
            <nav aria-label="Paginación" className="no-imprimir mt-3 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border bg-surface px-4 py-2.5 text-xs">
              <p className="text-muted-foreground">
                Mostrando <span className="font-semibold text-foreground">{(pagina - 1) * porPagina + 1}</span> a{' '}
                <span className="font-semibold text-foreground">{(pagina - 1) * porPagina + auditoria.data.items.length}</span>
                {total !== null ? <> de <span className="font-semibold text-foreground">{numero(total)}</span></> : null}
              </p>
              <div className="flex flex-wrap items-center gap-1.5">
                <Button tamano="sm" disabled={pagina <= 1 || auditoria.isFetching} onClick={() => setPagina(pagina - 1)}>Anterior</Button>
                <span className="px-2 font-semibold text-foreground" aria-current="page">Página {pagina}</span>
                <Button tamano="sm" disabled={!siguiente || auditoria.isFetching} onClick={avanzar}>Siguiente</Button>
              </div>
            </nav>
          ) : null}
        </>
      )}

      <p className="mt-3 text-xs text-muted-foreground">
        En «Acción» también puedes consultar inicios y cierres de sesión. El historial de atención sigue en cada ticket.
        {auditoria.data?.plazo_revision_dias ? ` Plazo de revisión configurado: ${auditoria.data.plazo_revision_dias} días.` : ''}
      </p>

      <DialogModal
        abierto={Boolean(detalle)}
        alCerrar={() => setDetalle(null)}
        titulo="Detalle del movimiento"
        descripcion={detalle ? `${detalle.usuario_nombre} · ${fechaHora(detalle.fecha)}` : undefined}
      >
        {detalle && detalleEstilo ? (
          <div className="space-y-4">
            <div className="flex items-start gap-3 rounded-xl border border-border bg-surface-2/60 p-4">
              <span className={`flex size-10 shrink-0 items-center justify-center rounded-xl ${detalleEstilo.iconoBox}`} aria-hidden="true">
                <detalleEstilo.Icono size={18} />
              </span>
              <div className="min-w-0 flex-1">
                <p className="text-sm font-bold text-foreground">{limpiarTextoAuditoria(detalle.accion_texto || detalle.accion)}</p>
                <p className="mt-1 break-words text-sm text-muted-foreground">{limpiarTextoAuditoria(detalle.resumen) || 'Sin descripción adicional.'}</p>
                <div className="mt-2.5 flex flex-wrap items-center gap-2">
                  <span className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-xs font-semibold ${detalleEstilo.chip}`}>
                    {etiquetaEntidad(detalle.entidad)}
                  </span>
                  <span className="inline-flex items-center gap-1 text-xs text-muted-foreground">
                    <User size={12} aria-hidden="true" /> {detalle.usuario_nombre}
                  </span>
                </div>
              </div>
            </div>

            {cambios.length ? (
              <section>
                <h3 className="mb-2.5 text-xs font-bold uppercase tracking-wider text-muted-foreground">Qué cambió</h3>
                <ul className="space-y-2.5">
                  {cambios.map((cambio) => (
                    <li key={cambio.campo} className="overflow-hidden rounded-xl border border-border">
                      <div className="border-b border-border bg-surface-2/70 px-3 py-1.5 text-xs font-bold capitalize text-foreground">
                        {cambio.campo}
                      </div>
                      <div className="grid grid-cols-2 divide-x divide-border text-sm">
                        <div className="min-w-0 bg-rose-50/40 p-3 dark:bg-rose-950/20">
                          <p className="mb-1 text-[11px] font-bold uppercase tracking-wide text-rose-700 dark:text-rose-300">Antes</p>
                          <p className="whitespace-pre-wrap break-words text-foreground">{cambio.antes}</p>
                        </div>
                        <div className="min-w-0 bg-emerald-50/40 p-3 dark:bg-emerald-950/20">
                          <p className="mb-1 text-[11px] font-bold uppercase tracking-wide text-emerald-700 dark:text-emerald-300">Después</p>
                          <p className="whitespace-pre-wrap break-words text-foreground">{cambio.despues}</p>
                        </div>
                      </div>
                    </li>
                  ))}
                </ul>
              </section>
            ) : (
              <p className="text-sm text-muted-foreground">
                Este movimiento conserva su descripción; no incluye cambios de campos registrados.
              </p>
            )}
          </div>
        ) : null}
      </DialogModal>
    </>
  )
}
