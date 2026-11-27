/**
 * Auditoría: qué hizo cada persona y cuándo.
 *
 * Registro de solo lectura, con el antes y el después de cada cambio. No hay
 * forma de editar ni de borrar: es el historial del sistema, y por eso mismo no
 * se toca desde la interfaz.
 */

import { ScrollText, ShieldCheck } from 'lucide-react'
import { useEffect, useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { api, consulta } from '../../api/cliente'
import { useSesion } from '../../estado/useSesion'
import { Link } from 'react-router-dom'

import { useAuditoria } from '../../api/hooks'
import type { FiltrosAuditoria } from '../../api/tipos'
import { DataTable, type ColumnaTabla } from '../../componentes/dominio/DataTable'
import { Button } from '../../componentes/base/Button'
import { Select } from '../../componentes/base/Campo'
import { DialogModal } from '../../componentes/base/Sobreposiciones'
import { EmptyState, ErrorState, Nota, PageHeader, Panel } from '../../componentes/base/Estructura'
import { fechaHora, numero } from '../../dominio/formato'
import { cambiosAuditoria, ENTIDADES_AUDITORIA } from '../../dominio/auditoria'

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

export function Auditoria() {
  const [detalle, setDetalle] = useState<Registro | null>(null)
  const [filtros, setFiltros] = useState<FiltrosAuditoria>({})
  const [cursores, setCursores] = useState<(string | undefined)[]>([undefined])
  const [pagina, setPagina] = useState(1)
  const [totalInicial, setTotalInicial] = useState<number | null>(null)
  const { usuario } = useSesion()
  const principal = usuario?.administrador_principal === true
  const [anio, setAnio] = useState<number | null>(null)
  const revision = useQuery({
    queryKey: ['auditoria', 'revision-anual', anio], enabled: principal && anio !== null,
    queryFn: () => api.obtener<{ total: number; movimientos_visibles: number; plazo_revision_dias?: number | null }>(`/auditoria/revision-anual${consulta({ anio })}`),
  })
  const porPagina = 20
  const auditoria = useAuditoria({ ...filtros, pagina, por_pagina: porPagina, cursor: cursores[pagina - 1] })
  const total = auditoria.data?.total ?? totalInicial
  const siguiente = auditoria.data?.siguiente_cursor

  function cambiarFiltro(cambio: Partial<FiltrosAuditoria>) {
    if ('desde' in cambio || 'hasta' in cambio) setAnio(null)
    setFiltros((actual) => ({ ...actual, ...cambio,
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

  function avanzar() {
    if (!siguiente) return
    setTotalInicial(total)
    setCursores((actual) => [...actual.slice(0, pagina), siguiente])
    setPagina(pagina + 1)
  }
  const rangoInvalido = Boolean(filtros.desde && filtros.hasta && filtros.hasta < filtros.desde)

  useEffect(() => {
    document.title = 'Auditoría · Mesa de Ayuda TI'
  }, [])

  const acciones = (auditoria.data?.acciones ?? []) as { clave?: string; texto?: string }[]
  const cambios = cambiosAuditoria(detalle?.antes, detalle?.despues)

  const columnas: ColumnaTabla<Registro>[] = [
    {
      accessorKey: 'fecha',
      header: 'Fecha',
      cell: ({ row }) => <span className="block text-sm whitespace-nowrap">
        {fechaHora(row.original.fecha)}
        {row.original.fuera_plazo_revision ? <small className="block text-muted-foreground">Revisar conservación</small> : null}
      </span>,
    },
    {
      accessorKey: 'usuario_nombre',
      header: 'Quién',
      cell: ({ row }) => (
        <span className="block min-w-0">
          <span className="block truncate font-medium">{row.original.usuario_nombre}</span>
          <span className="block truncate text-2xs text-muted-foreground capitalize">{row.original.rol}</span>
        </span>
      ),
    },
    {
      accessorKey: 'accion',
      header: 'Movimiento',
      cell: ({ row }) => <div className="min-w-0"><span className="block text-sm font-medium">{row.original.accion_texto || row.original.accion}</span><span className="mt-1 inline-block rounded bg-muted px-2 py-0.5 text-xs text-muted-foreground">{ENTIDADES_AUDITORIA[row.original.entidad] ?? row.original.entidad.replaceAll('_', ' ')}</span>{['error', 'fallido', 'denegado', 'bloqueado'].includes(row.original.resultado ?? '') ? <span className="ml-2 text-xs font-semibold text-destructive">Alerta de seguridad</span> : null}</div>,
    },
    {
      accessorKey: 'resumen',
      header: 'Detalle',
      cell: ({ row }) => <div className="min-w-0 max-w-md"><p className="line-clamp-2 break-words text-sm text-muted-foreground">{row.original.resumen || 'Sin descripción adicional'}</p><button className="mt-1 text-xs font-semibold text-blue-600 hover:underline dark:text-blue-400" onClick={() => setDetalle(row.original)}>Ver detalle</button></div>,
    },
  ]

  return (
    <>
      <PageHeader
        titulo="Auditoría"
        descripcion="Historial de movimientos importantes y alertas del sistema."
        acciones={<>
          <Button variante="secundario" asChild>
            <Link to={`/panel/reportes?tipo=auditoria&desde=${filtros.desde || ''}&hasta=${filtros.hasta || ''}${filtros.accion ? `&accion=${encodeURIComponent(filtros.accion)}` : ''}`} className="flex min-w-0 items-center gap-2">
              <ShieldCheck size={16} className="shrink-0" aria-hidden="true" />
              <span className="min-w-0 truncate">Reporte de auditoría</span>
            </Link>
          </Button>
        </>}
      />

      {principal ? (
        <Panel titulo="Revisión anual">
          <div className="flex flex-wrap items-end gap-3">
            <Select etiqueta="Año de auditoría" value={anio ? String(anio) : ''} placeholder="Seleccionar año"
              opciones={Array.from({ length: new Date().getFullYear() - 1999 }, (_, indice) => {
                const valor = String(new Date().getFullYear() - indice)
                return { valor, etiqueta: valor }
              })}
              onChange={(evento) => seleccionarAnio(evento.target.value)} />
            {revision.data ? <p className="text-sm">
              {numero(revision.data.total)} registros conservados. {numero(revision.data.movimientos_visibles)} se incluyen en la vista habitual.
              {revision.data.plazo_revision_dias ? ` Plazo de revisión: ${revision.data.plazo_revision_dias} días.` : ' Conservación sin caducidad configurada.'}
            </p> : null}
            {revision.isError ? <ErrorState compacto mensaje="No pudimos cargar la revisión anual." alReintentar={() => void revision.refetch()} /> : null}
          </div>
        </Panel>
      ) : null}
      <Panel>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
          <label className="flex flex-col gap-1.5">
            <span className="text-sm font-semibold">Desde</span>
            <input
              type="date"
              value={filtros.desde ?? ''}
              onChange={(evento) =>
                cambiarFiltro({ desde: evento.target.value })
              }
              className="h-[var(--spacing-control)] rounded-[var(--radius-control)] border border-input bg-surface px-3"
            />
          </label>
          <label className="flex flex-col gap-1.5">
            <span className="text-sm font-semibold">Hasta</span>
            <input
              type="date"
              value={filtros.hasta ?? ''}
              onChange={(evento) =>
                cambiarFiltro({ hasta: evento.target.value })
              }
              className="h-[var(--spacing-control)] rounded-[var(--radius-control)] border border-input bg-surface px-3"
            />
          </label>
          <Select
            etiqueta="Acción"
            value={filtros.accion || ''}
            onChange={(evento) => {
              cambiarFiltro({ accion: evento.target.value || undefined })
            }}
            placeholder="Todas"
            opciones={acciones.map((item) => ({
              valor: item.clave ?? '',
              etiqueta: item.texto ?? item.clave ?? '',
            }))}
          />
        </div>
      </Panel>

      {rangoInvalido ? <Nota tono="aviso">La fecha final debe ser igual o posterior a la inicial.</Nota> : auditoria.isError ? (
        <ErrorState
          mensaje="No pudimos cargar el registro de auditoría."
          detalle={auditoria.error instanceof Error ? auditoria.error.message : undefined}
          alReintentar={() => void auditoria.refetch()}
        />
      ) : (auditoria.data?.items.length ?? 0) === 0 && !auditoria.isLoading ? (
        <EmptyState
          icono={<ScrollText size={20} aria-hidden="true" />}
          titulo="No hay movimientos en este periodo"
          descripcion="Amplía el rango de fechas o quita el filtro de acción."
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
              <>
                <p className="font-semibold">{registro.resumen ?? registro.accion}</p>
                <p className="text-sm text-muted-foreground">
                  {registro.usuario_nombre} · {ENTIDADES_AUDITORIA[registro.entidad] ?? registro.entidad} · {fechaHora(registro.fecha)}
                </p>
                {registro.fuera_plazo_revision ? <small className="block text-muted-foreground">Revisar conservación</small> : null}
                <button className="mt-2 text-sm text-blue-600 hover:underline dark:text-blue-400" onClick={() => setDetalle(registro)}>Ver detalle</button>
              </>
            )}
          />
          {auditoria.data?.items.length ? (
            <nav aria-label="Paginación" className="no-imprimir flex flex-wrap items-center justify-between gap-3">
              <p className="text-sm text-muted-foreground">
                Mostrando <span className="font-semibold">{(pagina - 1) * porPagina + 1}</span> a{' '}
                <span className="font-semibold">{(pagina - 1) * porPagina + auditoria.data.items.length}</span>
                {total !== null ? <> de <span className="font-semibold">{numero(total)}</span></> : null}
              </p>
              <div className="flex flex-wrap items-center gap-1">
                <Button tamano="sm" disabled={pagina <= 1 || auditoria.isFetching} onClick={() => setPagina(pagina - 1)}>Anterior</Button>
                <span className="px-2 text-sm text-muted-foreground" aria-current="page">Página {pagina}</span>
                <Button tamano="sm" disabled={!siguiente || auditoria.isFetching} onClick={avanzar}>Siguiente</Button>
              </div>
            </nav>
          ) : null}
        </>
      )}

      <Nota tono="info">
        <p>
          En Acción puedes consultar los inicios y cierres de sesión. El historial de atención sigue en cada ticket. {auditoria.data?.plazo_revision_dias ? `El plazo de revisión es de ${auditoria.data.plazo_revision_dias} días. Los registros señalados siguen visibles.` : null}
        </p>
      </Nota>
      <DialogModal abierto={Boolean(detalle)} alCerrar={() => setDetalle(null)} titulo="Detalle del movimiento" descripcion={detalle ? `${detalle.usuario_nombre} · ${fechaHora(detalle.fecha)}` : undefined}>
        {detalle ? <div className="space-y-4">
          <div className="rounded-lg border border-border bg-surface-2 p-4"><p className="font-semibold">{detalle.accion_texto || detalle.accion}</p><p className="mt-1 break-words text-sm">{detalle.resumen || 'Sin descripción adicional.'}</p><p className="mt-2 text-xs text-muted-foreground">{ENTIDADES_AUDITORIA[detalle.entidad] ?? detalle.entidad.replaceAll('_', ' ')}</p></div>
          {cambios.length ? <section><h3 className="mb-3 text-sm font-semibold">Qué cambió</h3><ul className="space-y-3">{cambios.map((cambio) => <li key={cambio.campo} className="rounded-lg border border-border p-3"><h4 className="mb-2 break-words text-sm font-semibold capitalize">{cambio.campo}</h4><div className="grid grid-cols-2 gap-3 text-sm"><div className="min-w-0"><p className="mb-1 text-xs text-muted-foreground">Antes</p><p className="whitespace-pre-wrap break-words">{cambio.antes}</p></div><div className="min-w-0 border-l border-border pl-3"><p className="mb-1 text-xs text-muted-foreground">Después</p><p className="whitespace-pre-wrap break-words">{cambio.despues}</p></div></div></li>)}</ul></section> : <p className="text-sm text-muted-foreground">Este movimiento conserva su descripción; no incluye cambios de campos registrados.</p>}
        </div> : null}
      </DialogModal>
    </>
  )
}
