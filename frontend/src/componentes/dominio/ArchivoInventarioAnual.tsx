/**
 * Archivo anual del inventario y comparador entre años.
 *
 * Permite:
 * 1. Comparar el inventario de dos años distintos (altas, equipos que ya no
 *    aparecen, traslados de oficina, cambios de responsable y cambios técnicos).
 * 2. Registrar el Excel/CSV de cada año como copia histórica independiente
 *    (sin modificar el inventario operativo actual).
 * 3. Consultar, buscar, descargar o eliminar cualquier versión anual guardada.
 */

import {
  Archive,
  ArrowRight,
  ArrowRightLeft,
  Building2,
  CalendarDays,
  CheckCircle2,
  Download,
  FileSpreadsheet,
  Layers,
  MapPin,
  MinusCircle,
  Pencil,
  PlusCircle,
  ShieldCheck,
  Trash2,
  Upload,
  UserRound,
  X,
} from 'lucide-react'
import { useMemo, useRef, useState } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { api, consulta, ErrorPeticion } from '../../api/cliente'
import { descargarDeLaApi } from '../../api/descarga'
import { useAvisos } from '../../estado/useAvisos'
import { useSesion } from '../../estado/useSesion'
import { ConfirmDialog } from '../base/Sobreposiciones'
import { fechaHora, numero } from '../../dominio/formato'
import { cn } from '../../lib/cn'
import { Button } from '../base/Button'
import { Input, SearchInput, Select } from '../base/Campo'
import { ErrorState, Nota, Panel, SkeletonPanel } from '../base/Estructura'
import { DisponibilidadBadge } from './Badge'
import { DataTable, Paginacion, type ColumnaTabla } from './DataTable'
import { IconoTipoEquipo } from './IconoTipoEquipo'
import './ArchivoInventarioAnual.css'

type Version = {
  id: string
  anio: number
  codigo_campana: string
  archivo_nombre?: string
  archivo_hash?: string
  archivo_hash_contenido?: string
  zona_csv?: string | null
  fuente?: string
  cerrado_en: string
  cerrado_por: string
  total_items: number
  sin_codigo?: number
  ya_registrado?: boolean
}
type Equipo = {
  codigo?: string
  nombre: string
  tipo?: string
  zona?: string
  oficina?: string
  responsable?: string
  conjunto_nombre?: string
  campos?: Record<string, string | null>
}
type Diferencia = { campo: string; antes: string | null; despues: string | null }
type Movimiento = { codigo?: string; nombre: string; de?: string | null; a?: string | null }
type Cambio = { codigo?: string; nombre: string; diferencias: Diferencia[] }
type Comparacion = {
  suficiente_datos: boolean
  mensaje?: string
  criterio?: string
  versiones: { codigo: string; archivo?: string; fuente: string }[]
  totales: Record<string, number>
  altas: Equipo[]
  bajas: Equipo[]
  traslados: Movimiento[]
  cambios_responsable?: Movimiento[]
  cambios: Cambio[]
  sin_cambios: number
  porcentaje_cambio?: number
}

const ETIQUETA_CAMPO: Record<string, string> = {
  codigo_patrimonial: 'Código patrimonial',
  nombre_equipo: 'Nombre del equipo',
  tipo_equipo: 'Conjunto',
  dispositivo: 'Dispositivo',
  marca: 'Marca',
  modelo: 'Modelo',
  tamano_pantalla: 'Pantalla',
  procesador: 'Procesador',
  memoria_ram: 'Memoria RAM',
  almacenamiento: 'Almacenamiento',
  direccion_ip: 'Dirección IP',
  direccion_mac: 'Dirección MAC',
  propiedad: 'Propiedad',
  estado: 'Estado',
  responsable: 'Responsable',
  oficina: 'Oficina',
  zona: 'Zona',
  tipo: 'Tipo',
  observaciones: 'Observaciones',
}

function etiquetaCampo(clave: string): string {
  return ETIQUETA_CAMPO[clave] ?? clave.replaceAll('_', ' ')
}

type Pestana = 'comparar' | 'registrar' | 'consultar'

export function ArchivoInventarioAnual() {
  const avisos = useAvisos()
  const sesion = useSesion()
  const cache = useQueryClient()
  const versiones = useQuery({
    queryKey: ['campanas', 'historico'],
    queryFn: () => api.obtener<{ items: Version[] }>('/campanas/versiones/historico'),
  })
  const lista = useMemo(() => versiones.data?.items ?? [], [versiones.data?.items])
  const aniosGuardados = useMemo(
    () => [...new Set(lista.map((v) => v.anio))].sort((a, b) => b - a),
    [lista],
  )

  const [pestanaElegida, setPestanaElegida] = useState<Pestana | null>(null)
  const [anioBase, setAnioBase] = useState('')
  const [anioDestino, setAnioDestino] = useState('')
  const pestana: Pestana = pestanaElegida ?? (aniosGuardados.length >= 2 ? 'comparar' : aniosGuardados.length === 1 ? 'consultar' : 'registrar')

  const [seleccion, setSeleccion] = useState('')
  const version = lista.find((v) => v.id === seleccion) ?? lista.find((v) => v.fuente === 'archivo_anual') ?? lista[0]
  const [archivo, setArchivo] = useState<File | null>(null)
  const [anio, setAnio] = useState(String(new Date().getFullYear()))
  const [zonaCsv, setZonaCsv] = useState('')
  const [guardando, setGuardando] = useState(false)
  const [error, setError] = useState('')
  const [porEliminar, setPorEliminar] = useState<Version | null>(null)
  const [eliminando, setEliminando] = useState(false)
  const bloqueoEliminar = useRef(false)
  const [texto, setTexto] = useState('')
  const [pagina, setPagina] = useState(1)
  const entrada = useRef<HTMLInputElement>(null)
  const bloqueo = useRef(false)

  const equipos = useQuery({
    queryKey: ['archivo-anual', version?.id, texto, pagina],
    queryFn: () =>
      api.obtener<{ items: Equipo[]; total: number; pagina: number; total_paginas: number }>(
        `/campanas/versiones/${version!.id}/equipos${consulta({ texto, pagina, por_pagina: 25 })}`,
      ),
    enabled: Boolean(version) && pestana === 'consultar',
    placeholderData: undefined,
  })

  const guardar = async () => {
    if (!archivo || bloqueo.current) return
    bloqueo.current = true
    setGuardando(true)
    setError('')
    try {
      const cuerpo = new FormData()
      cuerpo.append('archivo', archivo)
      cuerpo.append('anio', anio)
      if (zonaCsv.trim()) cuerpo.append('zona_csv', zonaCsv.trim())
      let creado: Version
      try {
        creado = await api.subir<Version>('/campanas/anual/importar', cuerpo)
      } catch (fallo) {
        if (!(fallo instanceof ErrorPeticion) || (fallo.estado > 0 && fallo.estado < 500) || !crypto.subtle) throw fallo
        const huella = [...new Uint8Array(await crypto.subtle.digest('SHA-256', await archivo.arrayBuffer()))]
          .map((n) => n.toString(16).padStart(2, '0'))
          .join('')
        const existentes = await api.obtener<{ items: Version[] }>('/campanas/versiones/historico').catch(() => null)
        const esCsv = archivo.name.toLowerCase().endsWith('.csv')
        let registrado = existentes?.items.find(
          (v) =>
            v.anio === Number(anio) &&
            (esCsv
              ? v.archivo_hash_contenido === huella && v.zona_csv?.trim().toLocaleLowerCase() === zonaCsv.trim().toLocaleLowerCase()
              : v.archivo_hash === huella),
        )
        if (!registrado && esCsv) {
          const anterior = existentes?.items.find(
            (v) => v.anio === Number(anio) && v.archivo_hash === huella && v.archivo_nombre?.toLowerCase().endsWith('.csv'),
          )
          if (anterior) {
            const detalle = await api
              .obtener<{ items: Equipo[] }>(`/campanas/versiones/${anterior.id}/equipos?por_pagina=1`)
              .catch(() => null)
            if (detalle?.items[0]?.zona?.trim().toLocaleLowerCase() === zonaCsv.trim().toLocaleLowerCase()) {
              registrado = anterior
            }
          }
        }
        if (!registrado) throw fallo
        creado = { ...registrado, ya_registrado: true }
      }
      cache.setQueryData<{ items: Version[] }>(['campanas', 'historico'], (anterior) => ({
        items: [creado, ...(anterior?.items ?? []).filter((v) => v.id !== creado.id)].sort(
          (a, b) => b.anio - a.anio || b.cerrado_en.localeCompare(a.cerrado_en),
        ),
      }))
      setSeleccion(creado.id)
      setPagina(1)
      setTexto('')
      setArchivo(null)
      void cache.invalidateQueries({ queryKey: ['campanas', 'historico'] })
      void cache.invalidateQueries({ queryKey: ['archivo-anual', creado.id] })
      void cache.invalidateQueries({ queryKey: ['comparar-inventarios'] })
      if (entrada.current) entrada.current.value = ''
      avisos.exito(
        creado.ya_registrado ? 'Este archivo ya estaba registrado' : `Inventario ${creado.anio} registrado`,
        `${numero(creado.total_items)} equipos conservados en esta versión histórica.`,
      )
      setPestanaElegida('consultar')
    } catch (fallo) {
      setError(fallo instanceof Error ? fallo.message : 'No se pudo registrar el archivo.')
    } finally {
      bloqueo.current = false
      setGuardando(false)
    }
  }

  const eliminar = async () => {
    if (!porEliminar || bloqueoEliminar.current) return
    bloqueoEliminar.current = true
    setEliminando(true)
    try {
      await api.borrar(`/campanas/versiones/${porEliminar.id}`)
      cache.setQueryData<{ items: Version[] }>(['campanas', 'historico'], (previo) => ({
        items: (previo?.items ?? []).filter((v) => v.id !== porEliminar.id),
      }))
      if (version?.id === porEliminar.id) {
        setSeleccion('')
        setTexto('')
        setPagina(1)
      }
      cache.removeQueries({ queryKey: ['archivo-anual', porEliminar.id] })
      await Promise.all([
        cache.invalidateQueries({ queryKey: ['campanas', 'historico'] }),
        cache.invalidateQueries({ queryKey: ['comparar-inventarios'] }),
      ])
      setPorEliminar(null)
      avisos.exito('Versión anual eliminada', 'El inventario operativo actual se conserva intacto.')
    } catch (fallo) {
      avisos.desdeError(fallo)
    } finally {
      bloqueoEliminar.current = false
      setEliminando(false)
    }
  }

  const columnas: ColumnaTabla<Equipo>[] = useMemo(
    () => [
      {
        accessorKey: 'nombre',
        header: 'Equipo',
        cell: ({ row }) => (
          <div className="flex items-center gap-2.5">
            <IconoTipoEquipo tipo={row.original.tipo} tamano={18} conFondo />
            <div className="min-w-0">
              <p className="truncate font-semibold text-foreground">{row.original.nombre}</p>
              <p className="truncate text-xs text-muted-foreground">{row.original.tipo || 'Sin tipo'}</p>
            </div>
          </div>
        ),
      },
      {
        accessorKey: 'codigo',
        header: 'Patrimonio',
        cell: ({ row }) =>
          row.original.codigo ||
          (row.original.campos?.propiedad?.trim().toUpperCase() === 'PERSONAL' ? 'No aplica' : 'Sin código'),
      },
      {
        accessorKey: 'zona',
        header: 'Ubicación',
        cell: ({ row }) => (
          <div className="min-w-0">
            <p className="truncate font-medium text-foreground">{row.original.oficina || '—'}</p>
            <p className="truncate text-xs text-muted-foreground">{row.original.zona || 'Sin zona'}</p>
          </div>
        ),
      },
      {
        accessorKey: 'conjunto_nombre',
        header: 'Conjunto',
        cell: ({ row }) => {
          const conj = row.original.conjunto_nombre || row.original.campos?.tipo_equipo
          return conj ? (
            <span className="inline-flex items-center gap-1.5">
              <Layers size={13} className="shrink-0 text-primary" aria-hidden />
              <span className="truncate">{conj}</span>
            </span>
          ) : (
            <span className="text-xs text-muted-foreground">Individual</span>
          )
        },
      },
      {
        accessorKey: 'responsable',
        header: 'Responsable',
        meta: { celdaLibre: true },
        cell: ({ row }) =>
          row.original.responsable ? (
            <span className="inline-flex items-center gap-1.5 font-medium text-foreground">
              <UserRound size={13} className="shrink-0 text-primary" aria-hidden />
              <span className="truncate">{row.original.responsable}</span>
            </span>
          ) : (
            <span className="inline-flex items-center gap-1.5 rounded-full border border-cyan-500/30 bg-cyan-500/10 px-2.5 py-0.5 text-xs font-medium text-cyan-800 dark:border-cyan-400/35 dark:bg-cyan-500/15 dark:text-cyan-200">
              <Building2 size={12} className="shrink-0" aria-hidden />
              <span>Uso común</span>
            </span>
          ),
      },
      {
        id: 'estado',
        header: 'Estado',
        meta: { celdaLibre: true },
        cell: ({ row }) =>
          row.original.campos?.estado ? (
            <DisponibilidadBadge estado={row.original.campos.estado} tamano="sm" />
          ) : (
            <span className="text-xs text-muted-foreground">No indicado</span>
          ),
      },
    ],
    [],
  )

  return (
    <div className="anual-workspace">
      {/* Cabecera ejecutiva clara */}
      <section className="anual-overview" aria-label="Resumen del archivo anual">
        <div className="anual-overview-title">
          <span className="anual-emblem">
            <ArrowRightLeft size={26} />
          </span>
          <div>
            <span className="anual-eyebrow">ARCHIVO HISTÓRICO Y COMPARADOR ANUAL</span>
            <h2>Compara el inventario año por año</h2>
            <p>
              Guarda una copia independiente del Excel de cada año (sin alterar tu inventario operativo actual) y detecta
              al instante equipos nuevos, faltantes, traslados de oficina y cambios de responsable.
            </p>
          </div>
        </div>
        <div className="anual-stats">
          <div>
            <strong>{numero(aniosGuardados.length)}</strong>
            <span>Años guardados</span>
          </div>
          <div>
            <strong>{numero(lista.length)}</strong>
            <span>Versiones registradas</span>
          </div>
          <div>
            <ShieldCheck size={20} />
            <span>
              Copia independiente
              <br />
              No modifica tus equipos actuales
            </span>
          </div>
        </div>
      </section>

      {/* Navegación por pestañas claras */}
      <nav className="anual-steps" aria-label="Secciones de inventario anual">
        {(
          [
            {
              id: 'comparar' as const,
              numero: '01',
              titulo: 'Comparar dos años',
              detalle: aniosGuardados.length >= 2 ? 'Ver altas, faltantes, traslados y cambios' : 'Requiere al menos 2 años registrados',
              Icono: ArrowRightLeft,
            },
            {
              id: 'registrar' as const,
              numero: '02',
              titulo: 'Registrar archivo anual',
              detalle: 'Subir el Excel o CSV de un año',
              Icono: Upload,
            },
            {
              id: 'consultar' as const,
              numero: '03',
              titulo: 'Consultar versiones',
              detalle: `${numero(lista.length)} ${lista.length === 1 ? 'versión guardada' : 'versiones guardadas'}`,
              Icono: Archive,
            },
          ] as const
        ).map(({ id, numero: num, titulo, detalle, Icono }) => {
          const activa = pestana === id
          return (
            <button
              key={id}
              type="button"
              aria-pressed={activa}
              onClick={() => setPestanaElegida(id)}
              className={cn(
                'flex items-center gap-3 rounded-xl border p-4 text-left transition-all',
                activa
                  ? 'border-primary bg-primary/8 shadow-sm ring-1 ring-primary/25 dark:bg-primary/15'
                  : 'border-border bg-surface hover:border-primary/40 hover:bg-primary/5',
              )}
            >
              <span
                className={cn(
                  'grid size-8 shrink-0 place-items-center rounded-lg text-xs font-extrabold',
                  activa ? 'bg-primary-strong text-primary-foreground' : 'bg-surface-2 text-primary-strong',
                )}
              >
                {num}
              </span>
              <div className="min-w-0 flex-1">
                <strong className="block text-sm font-bold text-foreground">{titulo}</strong>
                <span className="mt-0.5 block text-xs text-muted-foreground">{detalle}</span>
              </div>
              <Icono size={18} className={activa ? 'text-primary' : 'text-muted-foreground'} aria-hidden="true" />
            </button>
          )
        })}
      </nav>

      {/* Pestaña 1: Comparar años */}
      {pestana === 'comparar' ? (
        <CompararInventarios versiones={lista} irARegistrar={() => setPestanaElegida('registrar')}
          origen={anioBase} setOrigen={setAnioBase} destino={anioDestino} setDestino={setAnioDestino} />
      ) : null}

      {/* Pestaña 2: Registrar archivo anual */}
      {pestana === 'registrar' ? (
        <Panel
          titulo={
            <span className="flex items-center gap-2">
              <Upload className="text-primary" size={20} />
              <span>Registrar archivo del inventario por año</span>
            </span>
          }
          descripcion="Sube el Excel completo de un año para conservarlo en el histórico y poder compararlo con otros años. No modifica los equipos actuales."
          acciones={
            <Button
              variante="secundario"
              tamano="sm"
              icono={<Download size={15} />}
              onClick={() =>
                void descargarDeLaApi('/importacion/plantilla', 'plantilla-inventario.xlsx').catch((fallo) =>
                  avisos.desdeError(fallo),
                )
              }
            >
              Descargar plantilla
            </Button>
          }
        >
          <div className="space-y-4">
            {/* Selector de año con accesos rápidos + campo numérico */}
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-[var(--radius-control)] border border-border/80 bg-surface-2/50 p-3.5">
              <div className="flex items-center gap-2.5">
                <span className="flex size-9 shrink-0 items-center justify-center rounded-xl bg-primary/10 text-primary">
                  <CalendarDays size={18} aria-hidden="true" />
                </span>
                <div>
                  <p className="text-sm font-bold text-foreground">Año del inventario</p>
                  <p className="text-xs text-muted-foreground">Elige a qué año corresponde el archivo que vas a subir.</p>
                </div>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                {[new Date().getFullYear() - 2, new Date().getFullYear() - 1, new Date().getFullYear()].map((anioRapido) => {
                  const activo = anio === String(anioRapido)
                  return (
                    <button
                      key={anioRapido}
                      type="button"
                      disabled={guardando}
                      onClick={() => setAnio(String(anioRapido))}
                      className={cn(
                        'rounded-full border px-3 py-1.5 text-xs font-bold tabular-nums transition-colors',
                        activo
                          ? 'border-primary-strong bg-primary-strong text-primary-foreground shadow-xs'
                          : 'border-border bg-surface text-foreground hover:border-primary/40 hover:bg-primary/5',
                      )}
                    >
                      {anioRapido}
                    </button>
                  )
                })}
                <input
                  type="number"
                  aria-label="Otro año del inventario"
                  min={2000}
                  max={2100}
                  value={anio}
                  disabled={guardando}
                  onChange={(e) => setAnio(e.target.value)}
                  className="h-8 w-24 rounded-full border border-border bg-surface px-3 text-center text-xs font-bold tabular-nums text-foreground focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary/20"
                />
              </div>
            </div>

            {/* Zona interactiva de carga (arrastrar o seleccionar) */}
            <input
              ref={entrada}
              type="file"
              accept=".xlsx,.xlsm,.csv"
              aria-label="Archivo Excel o CSV del inventario anual"
              className="solo-lectores"
              disabled={guardando}
              onChange={(e) => {
                setArchivo(e.target.files?.[0] ?? null)
                setError('')
              }}
            />

            {!archivo ? (
              <div
                onDragOver={(evento) => evento.preventDefault()}
                onDrop={(evento) => {
                  evento.preventDefault()
                  const soltado = evento.dataTransfer.files?.[0]
                  if (soltado) {
                    setArchivo(soltado)
                    setError('')
                  }
                }}
                className="flex flex-col items-center gap-3 rounded-[var(--radius-panel)] border-2 border-dashed border-primary/35 bg-primary/[0.03] px-6 py-7 text-center transition-colors hover:border-primary/60 dark:bg-primary/[0.06]"
              >
                <span className="flex size-12 items-center justify-center rounded-2xl bg-primary/12 text-primary">
                  <FileSpreadsheet size={24} aria-hidden="true" />
                </span>
                <div className="space-y-0.5">
                  <p className="text-sm font-bold text-foreground">
                    Arrastra aquí el Excel o CSV del año {anio || 'seleccionado'}
                  </p>
                  <p className="text-xs text-muted-foreground">
                    Formatos admitidos: <strong>.xlsx</strong>, <strong>.xlsm</strong> o <strong>.csv</strong> (máx. 20 MB)
                  </p>
                </div>
                <Button
                  variante="primario"
                  icono={<Upload size={16} />}
                  disabled={guardando}
                  onClick={() => entrada.current?.click()}
                >
                  Elegir archivo
                </Button>
              </div>
            ) : (
              <div className="flex flex-wrap items-center justify-between gap-3 rounded-[var(--radius-panel)] border border-emerald-500/35 bg-emerald-500/[0.06] p-4 dark:bg-emerald-500/12">
                <div className="flex min-w-0 items-center gap-3">
                  <span className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-emerald-500/15 text-emerald-700 dark:text-emerald-300">
                    <FileSpreadsheet size={20} aria-hidden="true" />
                  </span>
                  <div className="min-w-0">
                    <p className="truncate text-sm font-bold text-foreground">{archivo.name}</p>
                    <p className="mt-0.5 flex flex-wrap items-center gap-1.5 text-xs text-muted-foreground">
                      <span>{(archivo.size / 1024).toLocaleString('es-PE', { maximumFractionDigits: 1 })} KB</span>
                      <span>·</span>
                      <span className="inline-flex items-center gap-1 font-semibold text-emerald-700 dark:text-emerald-300">
                        <CheckCircle2 size={12} aria-hidden="true" />
                        Listo para guardar en {anio || 'el año indicado'}
                      </span>
                    </p>
                  </div>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <Button
                    variante="secundario"
                    tamano="sm"
                    disabled={guardando}
                    onClick={() => entrada.current?.click()}
                  >
                    Cambiar archivo
                  </Button>
                  <Button
                    variante="fantasma"
                    tamano="sm"
                    soloIcono
                    aria-label="Quitar archivo seleccionado"
                    disabled={guardando}
                    onClick={() => {
                      setArchivo(null)
                      setError('')
                      if (entrada.current) entrada.current.value = ''
                    }}
                  >
                    <X size={15} />
                  </Button>
                  <Button
                    variante="primario"
                    icono={<Upload size={16} />}
                    cargando={guardando}
                    disabled={
                      !Number.isInteger(Number(anio)) ||
                      Number(anio) < 2000 ||
                      Number(anio) > 2100 ||
                      (archivo.name.toLowerCase().endsWith('.csv') && !zonaCsv.trim())
                    }
                    onClick={() => void guardar()}
                  >
                    Guardar año {anio}
                  </Button>
                </div>
              </div>
            )}

            {archivo?.name.toLowerCase().endsWith('.csv') ? (
              <div className="max-w-md">
                <Input
                  etiqueta="Zona del CSV"
                  value={zonaCsv}
                  disabled={guardando}
                  onChange={(e) => setZonaCsv(e.target.value)}
                  ayuda="Un CSV representa una sola zona. Para varias zonas usa Excel con una hoja por zona."
                />
              </div>
            ) : null}
          </div>

          <div className="mt-4 grid grid-cols-1 gap-2.5 sm:grid-cols-3">
            <div className="rounded-[var(--radius-control)] border border-border/70 bg-surface-2/50 p-3 text-xs">
              <p className="font-semibold text-foreground">1. Formato oficial</p>
              <p className="mt-0.5 text-muted-foreground">
                Usa una hoja por zona en Excel (con columnas Área, Dispositivo, Código patrimonial, Estado y Responsable).
              </p>
            </div>
            <div className="rounded-[var(--radius-control)] border border-border/70 bg-surface-2/50 p-3 text-xs">
              <p className="font-semibold text-foreground">2. Sin duplicados</p>
              <p className="mt-0.5 text-muted-foreground">
                Revisa que no haya códigos patrimoniales, IP ni MAC repetidos en el archivo. Subir el mismo archivo no crea copias.
              </p>
            </div>
            <div className="rounded-[var(--radius-control)] border border-border/70 bg-surface-2/50 p-3 text-xs">
              <p className="font-semibold text-foreground">3. Listo para comparar</p>
              <p className="mt-0.5 text-muted-foreground">
                Cuando tengas al menos 2 años guardados, ve a <strong>Comparar dos años</strong> para ver todas las diferencias.
              </p>
            </div>
          </div>

          {error ? (
            <div className="mt-3" role="alert">
              <Nota tono="peligro" titulo="Revisa el archivo antes de guardar">
                <p className="max-h-72 overflow-y-auto whitespace-pre-line break-words text-xs">{error}</p>
              </Nota>
            </div>
          ) : null}
        </Panel>
      ) : null}

      {/* Pestaña 3: Consultar versiones guardadas */}
      {pestana === 'consultar' ? (
        <Panel
          titulo={
            <span className="flex items-center gap-2">
              <CalendarDays className="text-primary" size={20} />
              <span>Inventarios anuales guardados</span>
            </span>
          }
          descripcion="Selecciona un año para explorar sus equipos, descargar su Excel o eliminar una copia histórica."
        >
          {versiones.isPending ? (
            <SkeletonPanel filas={3} />
          ) : versiones.isError ? (
            <ErrorState mensaje="No pudimos cargar los inventarios anuales." alReintentar={() => void versiones.refetch()} />
          ) : !lista.length ? (
            <div className="anual-empty">
              <Archive size={35} />
              <h3>Aún no hay inventarios anuales guardados</h3>
              <p>Registra el archivo Excel de tu primer año para empezar a construir el histórico.</p>
              <Button variante="primario" className="mt-4" icono={<Upload size={15} />} onClick={() => setPestanaElegida('registrar')}>
                Registrar primer año
              </Button>
            </div>
          ) : (
            <>
              <div className="anual-years" aria-label="Acceso rápido por año">
                {aniosGuardados.map((anioItem) => {
                  const cant = lista.filter((v) => v.anio === anioItem).length
                  return (
                    <button
                      type="button"
                      key={anioItem}
                      aria-pressed={version?.anio === anioItem}
                      onClick={() => {
                        const elegida =
                          lista.find((v) => v.anio === anioItem && v.fuente === 'archivo_anual') ??
                          lista.find((v) => v.anio === anioItem)
                        if (elegida) setSeleccion(elegida.id)
                        setPagina(1)
                        setTexto('')
                      }}
                    >
                      <CalendarDays size={15} />
                      <strong>{anioItem}</strong>
                      <span>
                        {cant} {cant === 1 ? 'versión' : 'versiones'}
                      </span>
                    </button>
                  )
                })}
              </div>

              <div className="grid items-end gap-3 sm:grid-cols-[minmax(0,1fr)_auto]">
                <Select
                  etiqueta="Versión seleccionada"
                  value={version?.id ?? ''}
                  onChange={(e) => {
                    setSeleccion(e.target.value)
                    setPagina(1)
                    setTexto('')
                  }}
                  opciones={lista.map((v) => ({
                    valor: v.id,
                    etiqueta: `${v.anio} · ${v.archivo_nombre || v.codigo_campana} · ${fechaHora(v.cerrado_en)}`,
                  }))}
                />
                <div className="flex flex-wrap items-center gap-2">
                  <Button
                    variante="secundario"
                    icono={<Download size={16} />}
                    onClick={() => {
                      if (version) {
                        void descargarDeLaApi(`/campanas/versiones/${version.id}/excel`, `inventario-${version.anio}.xlsx`).catch(
                          (f) => avisos.desdeError(f),
                        )
                      }
                    }}
                  >
                    Descargar Excel
                  </Button>
                  {sesion.esAdmin && version?.fuente === 'archivo_anual' ? (
                    <Button
                      variante="destructivo"
                      tamano="sm"
                      icono={<Trash2 size={15} />}
                      disabled={guardando || eliminando}
                      onClick={() => setPorEliminar(version)}
                    >
                      Eliminar
                    </Button>
                  ) : null}
                </div>
              </div>

              <div className="anual-version-info">
                <span className="anual-version-count">
                  <FileSpreadsheet size={16} />
                  <strong>{numero(version?.total_items ?? 0)} equipos</strong>
                </span>
                <span>Registrado por {version?.cerrado_por || 'Equipo TI'}</span>
                <span>{version ? fechaHora(version.cerrado_en) : ''}</span>
              </div>

              {version?.fuente !== 'archivo_anual' ? (
                <Nota tono="aviso">Esta versión procede de una campaña de verificación y puede cubrir solo parte del inventario.</Nota>
              ) : null}
              {version?.sin_codigo ? (
                <Nota tono="info" titulo={`${numero(version.sin_codigo)} equipos sin código patrimonial`}>
                  <p>Para comparaciones entre años, estos equipos se identifican por zona, oficina, conjunto, tipo y nombre.</p>
                </Nota>
              ) : null}

              <div className="my-3">
                <SearchInput
                  etiqueta="Buscar equipo, código, oficina o responsable en este año"
                  valor={texto}
                  alCambiar={(t) => {
                    setTexto(t)
                    setPagina(1)
                  }}
                />
              </div>

              {equipos.isError ? (
                <ErrorState mensaje="No se pudo abrir esta versión." alReintentar={() => void equipos.refetch()} />
              ) : (
                <DataTable
                  columnas={columnas}
                  datos={equipos.data?.items ?? []}
                  claveFila={(fila) =>
                    fila.codigo || `${fila.zona}-${fila.oficina}-${fila.conjunto_nombre || fila.campos?.tipo_equipo}-${fila.tipo}-${fila.nombre}`
                  }
                  cargando={equipos.isPending}
                  permitirOrdenar={false}
                />
              )}
              <Paginacion
                pagina={equipos.data?.pagina ?? 1}
                totalPaginas={equipos.data?.total_paginas ?? 1}
                total={equipos.data?.total ?? 0}
                porPagina={25}
                alCambiar={setPagina}
              />
            </>
          )}
        </Panel>
      ) : null}

      <ConfirmDialog
        abierto={Boolean(porEliminar)}
        alCerrar={() => {
          if (!bloqueoEliminar.current) setPorEliminar(null)
        }}
        alConfirmar={() => void eliminar()}
        titulo="Eliminar versión del inventario"
        mensaje={
          <>
            <p>
              Se eliminará la versión de <strong>{porEliminar?.anio}</strong>: {porEliminar?.archivo_nombre || porEliminar?.codigo_campana}.
            </p>
            <p className="mt-2">Esta acción no se puede deshacer. Los equipos del inventario actual y las demás versiones se conservan.</p>
          </>
        }
        textoConfirmar="Eliminar versión"
        peligro
        cargando={eliminando}
      />
    </div>
  )
}

function CompararInventarios({
  versiones,
  irARegistrar,
  origen,
  setOrigen,
  destino,
  setDestino,
}: {
  versiones: Version[]
  irARegistrar: () => void
  origen: string
  setOrigen: (valor: string) => void
  destino: string
  setDestino: (valor: string) => void
}) {
  const anios = useMemo(() => [...new Set(versiones.map((v) => v.anio))].sort((a, b) => a - b), [versiones])
  const a = anios.includes(Number(origen)) ? origen : String(anios[0] ?? '')
  const b = anios.includes(Number(destino)) ? destino : String(anios.at(-1) ?? '')
  const [pedido, setPedido] = useState<[string, string] | null>(null)
  const [grupo, setGrupo] = useState<'altas' | 'bajas' | 'traslados' | 'responsables' | 'cambios'>('altas')
  const [busqueda, setBusqueda] = useState('')
  const [pagina, setPagina] = useState(1)

  const comparacion = useQuery({
    queryKey: ['comparar-inventarios', pedido],
    queryFn: () =>
      api.obtener<Comparacion>(`/campanas/versiones/comparar${consulta({ anio_a: pedido![0], anio_b: pedido![1] })}`),
    enabled: Boolean(pedido),
    placeholderData: undefined,
    retry: false,
  })
  const datos = comparacion.data

  const grupos = useMemo(() => {
    if (!datos?.suficiente_datos) return []
    return [
      {
        id: 'altas' as const,
        nombre: 'Equipos nuevos',
        icono: PlusCircle,
        tono: 'border-emerald-500/35 bg-emerald-500/12 text-emerald-700 dark:text-emerald-300',
        borde: 'border-l-emerald-500',
        filas: datos.altas ?? [],
      },
      {
        id: 'bajas' as const,
        nombre: `No aparecen en ${pedido?.[1] ?? 'destino'}`,
        icono: MinusCircle,
        tono: 'border-rose-500/35 bg-rose-500/12 text-rose-700 dark:text-rose-300',
        borde: 'border-l-rose-500',
        filas: datos.bajas ?? [],
      },
      {
        id: 'traslados' as const,
        nombre: 'Traslados',
        icono: MapPin,
        tono: 'border-blue-500/35 bg-blue-500/12 text-blue-700 dark:text-blue-300',
        borde: 'border-l-blue-500',
        filas: datos.traslados ?? [],
      },
      {
        id: 'responsables' as const,
        nombre: 'Cambios de responsable',
        icono: UserRound,
        tono: 'border-violet-500/35 bg-violet-500/12 text-violet-700 dark:text-violet-300',
        borde: 'border-l-violet-500',
        filas: datos.cambios_responsable ?? [],
      },
      {
        id: 'cambios' as const,
        nombre: 'Cambios técnicos',
        icono: Pencil,
        tono: 'border-amber-500/35 bg-amber-500/12 text-amber-800 dark:text-amber-300',
        borde: 'border-l-amber-500',
        filas: datos.cambios ?? [],
      },
    ]
  }, [datos, pedido])

  const grupoActual = grupos.find((g) => g.id === grupo) ?? grupos[0]
  const filasFiltradas = useMemo(() => {
    const lista = grupoActual?.filas ?? []
    const q = busqueda.trim().toLocaleLowerCase('es')
    if (!q) return lista
    return lista.filter((fila) => JSON.stringify(fila).toLocaleLowerCase('es').includes(q))
  }, [grupoActual, busqueda])

  const totalA = pedido && datos?.totales ? (datos.totales[pedido[0]] ?? 0) : 0
  const totalB = pedido && datos?.totales ? (datos.totales[pedido[1]] ?? 0) : 0
  const delta = totalB - totalA

  return (
    <Panel
      titulo={
        <span className="flex items-center gap-2">
          <ArrowRightLeft size={20} className="text-primary" />
          <span>Comparar inventarios entre dos años</span>
        </span>
      }
      descripcion="Elige un año base (anterior) y un año a comparar (más reciente). Se compara la última versión guardada de cada año."
    >
      {anios.length < 2 ? (
        <div className="rounded-[var(--radius-panel)] border border-dashed border-border bg-surface-2/40 p-6 text-center">
          <ArrowRightLeft size={28} className="mx-auto text-primary/70" aria-hidden />
          <h3 className="mt-2.5 text-base font-bold text-foreground">
            {anios.length === 0
              ? 'Registra al menos dos años para poder compararlos'
              : `Solo tienes registrado el año ${anios[0]}`}
          </h3>
          <p className="mx-auto mt-1 max-w-md text-xs text-muted-foreground">
            Sube el Excel de otro año en la pestaña <strong>Registrar archivo anual</strong> para detectar equipos nuevos,
            faltantes, traslados de oficina y cambios de responsable.
          </p>
          <Button variante="primario" className="mt-4" icono={<Upload size={15} />} onClick={irARegistrar}>
            Registrar otro año
          </Button>
        </div>
      ) : (
        <>
          <div className="grid items-end gap-3 rounded-[var(--radius-control)] border border-border/80 bg-surface-2/50 p-3.5 sm:grid-cols-[1fr_auto_1fr_auto]">
            <Select
              etiqueta="Año base (anterior)"
              value={a}
              opciones={anios.map((v) => ({ valor: String(v), etiqueta: `Inventario ${v}` }))}
              onChange={(e) => {
                setOrigen(e.target.value)
                setPedido(null)
              }}
            />
            <span className="hidden pb-2.5 text-muted-foreground sm:inline-flex">
              <ArrowRight size={18} aria-hidden />
            </span>
            <Select
              etiqueta="Año a comparar (reciente)"
              value={b}
              opciones={anios.map((v) => ({ valor: String(v), etiqueta: `Inventario ${v}` }))}
              onChange={(e) => {
                setDestino(e.target.value)
                setPedido(null)
              }}
            />
            <Button
              variante="primario"
              icono={<ArrowRightLeft size={16} />}
              disabled={!a || !b || Number(a) >= Number(b)}
              cargando={comparacion.isFetching}
              onClick={() => {
                setPedido([a, b])
                setPagina(1)
                setBusqueda('')
              }}
            >
              Comparar años
            </Button>
          </div>

          {Number(a) >= Number(b) ? (
            <p className="mt-2.5 text-xs font-medium text-amber-700 dark:text-amber-300">
              El año a comparar debe ser posterior al año base (por ejemplo, {anios[0]} → {anios.at(-1)}).
            </p>
          ) : null}

          {pedido && comparacion.isPending ? (
            <div className="mt-4">
              <SkeletonPanel filas={3} />
            </div>
          ) : comparacion.isError ? (
            <div className="mt-4">
              <ErrorState
                mensaje="No se pudo realizar la comparación."
                detalle={comparacion.error.message}
                alReintentar={() => void comparacion.refetch()}
              />
            </div>
          ) : datos && pedido ? (
            !datos.suficiente_datos ? (
              <div className="mt-4">
                <Nota tono="aviso">{datos.mensaje}</Nota>
              </div>
            ) : (
              <div className="mt-5 space-y-4">
                {/* 4 tarjetas resumen de la comparación */}
                <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
                  <div className="rounded-[var(--radius-panel)] border border-border/80 bg-surface-2/50 p-3.5">
                    <p className="text-xs font-medium text-muted-foreground">Equipos en {pedido[0]}</p>
                    <p className="mt-1 text-2xl font-extrabold tabular-nums text-foreground">{numero(totalA)}</p>
                  </div>
                  <div className="rounded-[var(--radius-panel)] border border-border/80 bg-surface-2/50 p-3.5">
                    <p className="text-xs font-medium text-muted-foreground">Equipos en {pedido[1]}</p>
                    <div className="mt-1 flex items-baseline gap-2">
                      <p className="text-2xl font-extrabold tabular-nums text-foreground">{numero(totalB)}</p>
                      {delta !== 0 ? (
                        <span
                          className={cn(
                            'rounded-full px-2 py-0.5 text-[11px] font-bold tabular-nums',
                            delta > 0
                              ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                              : 'bg-rose-500/15 text-rose-700 dark:text-rose-300',
                          )}
                        >
                          {delta > 0 ? `+${numero(delta)}` : numero(delta)}
                        </span>
                      ) : null}
                    </div>
                  </div>
                  <div className="rounded-[var(--radius-panel)] border border-emerald-500/30 bg-emerald-500/[0.06] p-3.5">
                    <p className="text-xs font-medium text-emerald-800 dark:text-emerald-300">Sin cambios</p>
                    <p className="mt-1 text-2xl font-extrabold tabular-nums text-emerald-700 dark:text-emerald-300">
                      {numero(datos.sin_cambios)}
                    </p>
                  </div>
                  <div className="rounded-[var(--radius-panel)] border border-primary/30 bg-primary/[0.06] p-3.5">
                    <p className="text-xs font-medium text-primary">Variación detectada</p>
                    <p className="mt-1 text-2xl font-extrabold tabular-nums text-primary">
                      {datos.porcentaje_cambio != null ? `${datos.porcentaje_cambio}%` : '—'}
                    </p>
                  </div>
                </div>

                {/* Nota de seguridad + detalle del criterio */}
                <div className="flex flex-wrap items-center justify-between gap-2 rounded-[var(--radius-control)] border border-border/70 bg-surface-2/40 px-3.5 py-2.5 text-xs text-muted-foreground">
                  <span className="inline-flex items-center gap-2">
                    <ShieldCheck size={15} className="shrink-0 text-primary" aria-hidden />
                    <span>
                      Los equipos que no aparecen en {pedido[1]} solo se muestran como diferencia; <strong>no</strong> se
                      dan de baja del inventario operativo.
                    </span>
                  </span>
                  <details className="text-xs">
                    <summary className="cursor-pointer font-semibold text-primary hover:underline">
                      Ver criterio y archivos
                    </summary>
                    <p className="mt-1.5 text-muted-foreground">
                      <strong>Archivos:</strong> {datos.versiones.map((v) => v.archivo || v.codigo).join(' → ')}
                    </p>
                    <p className="mt-1 text-muted-foreground">{datos.criterio}</p>
                  </details>
                </div>

                {/* Pestañas de categorías de diferencias */}
                <div className="flex flex-wrap gap-2">
                  {grupos.map((g) => {
                    const Icono = g.icono
                    const activo = grupoActual?.id === g.id
                    return (
                      <button
                        key={g.id}
                        type="button"
                        aria-pressed={activo}
                        onClick={() => {
                          setGrupo(g.id)
                          setPagina(1)
                        }}
                        className={cn(
                          'inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-semibold transition-all',
                          activo
                            ? `${g.tono} shadow-xs`
                            : 'border-border bg-surface text-foreground hover:border-primary/40 hover:bg-surface-2',
                        )}
                      >
                        <Icono size={13} aria-hidden />
                        <span>{g.nombre}</span>
                        <span className="rounded-full bg-black/10 px-1.5 py-0.5 text-[11px] tabular-nums dark:bg-white/10">
                          {numero(g.filas.length)}
                        </span>
                      </button>
                    )
                  })}
                </div>

                {/* Buscador dentro de los resultados */}
                {(grupoActual?.filas.length ?? 0) > 5 ? (
                  <SearchInput
                    etiqueta={`Filtrar dentro de «${grupoActual?.nombre}»`}
                    valor={busqueda}
                    alCambiar={(v) => {
                      setBusqueda(v)
                      setPagina(1)
                    }}
                  />
                ) : null}

                {/* Lista de diferencias */}
                {filasFiltradas.length === 0 ? (
                  <p className="rounded-[var(--radius-control)] border border-border/70 bg-surface-2/40 p-4 text-center text-sm text-muted-foreground">
                    {busqueda.trim()
                      ? 'Ningún resultado coincide con tu búsqueda.'
                      : `No se detectaron diferencias en «${grupoActual?.nombre}».`}
                  </p>
                ) : (
                  <ul className="flex flex-col gap-2.5">
                    {filasFiltradas.slice((pagina - 1) * 10, pagina * 10).map((fila, i) => (
                      <li
                        key={`${fila.codigo ?? fila.nombre}-${i}`}
                        className={cn(
                          'rounded-[var(--radius-control)] border border-border border-l-4 bg-surface p-3.5 text-sm',
                          grupoActual?.borde,
                        )}
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="flex min-w-0 items-center gap-2">
                            {'tipo' in fila && fila.tipo ? <IconoTipoEquipo tipo={fila.tipo} tamano={16} /> : null}
                            <span className="truncate font-bold text-foreground">{fila.nombre}</span>
                          </div>
                          <span className="rounded-full border border-border bg-surface-2 px-2 py-0.5 text-[11px] font-medium text-muted-foreground">
                            {fila.codigo || 'Sin código patrimonial'}
                          </span>
                        </div>

                        {'oficina' in fila ? (
                          <p className="mt-1.5 flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
                            <span className="inline-flex items-center gap-1">
                              <MapPin size={12} className="text-primary" aria-hidden />
                              <span>
                                {fila.zona || 'Sin zona'} · {fila.oficina || 'Sin oficina'}
                              </span>
                            </span>
                            {fila.responsable ? (
                              <span className="inline-flex items-center gap-1">
                                <UserRound size={12} className="text-primary" aria-hidden />
                                <span>{fila.responsable}</span>
                              </span>
                            ) : null}
                          </p>
                        ) : null}

                        {'de' in fila ? (
                          <div className="mt-2 flex flex-wrap items-center gap-2 rounded-lg bg-surface-2/70 px-3 py-2 text-xs">
                            <span className="text-muted-foreground line-through">{fila.de || 'Sin asignar'}</span>
                            <ArrowRight size={13} className="shrink-0 text-primary" aria-hidden />
                            <span className="font-semibold text-foreground">{fila.a || 'Sin asignar'}</span>
                          </div>
                        ) : null}

                        {'diferencias' in fila ? (
                          <ul className="mt-2 grid grid-cols-1 gap-1.5 sm:grid-cols-2">
                            {fila.diferencias.map((d) => (
                              <li
                                key={d.campo}
                                className="flex flex-wrap items-center gap-1.5 rounded-lg bg-surface-2/70 px-2.5 py-1.5 text-xs"
                              >
                                <span className="font-semibold text-foreground">{etiquetaCampo(d.campo)}:</span>
                                <span className="text-muted-foreground line-through">{d.antes || 'Vacío'}</span>
                                <ArrowRight size={12} className="shrink-0 text-primary" aria-hidden />
                                <span className="font-semibold text-primary">{d.despues || 'Vacío'}</span>
                              </li>
                            ))}
                          </ul>
                        ) : null}
                      </li>
                    ))}
                  </ul>
                )}

                {filasFiltradas.length > 10 ? (
                  <Paginacion
                    pagina={pagina}
                    totalPaginas={Math.max(1, Math.ceil(filasFiltradas.length / 10))}
                    total={filasFiltradas.length}
                    porPagina={10}
                    alCambiar={setPagina}
                  />
                ) : null}
              </div>
            )
          ) : null}
        </>
      )}
    </Panel>
  )
}
