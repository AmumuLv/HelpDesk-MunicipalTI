/**
 * Ayuda: la base de conocimiento para el usuario final.
 *
 * Búsqueda por texto, filtro por categoría y una pestaña de los más leídos. Los
 * artículos sugeridos por la IA solo aparecen si la persona tiene las
 * recomendaciones activadas y la API los devuelve.
 */

import {
  AppWindow,
  ArrowRight,
  BookOpen,
  Eye,
  KeyRound,
  Mail,
  Monitor,
  Power,
  Printer,
  Search,
  Sparkles,
  Tag,
  ThumbsUp,
  TrendingUp,
  Wifi,
  Wrench,
} from 'lucide-react'
import type { LucideIcon } from 'lucide-react'
import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'

import { useArticulos, useCategoriasKb, useSugerenciaReporte } from '../../api/hooks'
import type { FiltrosArticulos } from '../../api/tipos'
import { EtiquetaIA } from '../../componentes/dominio/Badge'
import { BuscadorMini, FiltroRicoPopover, OpcionFila } from '../../componentes/dominio/FiltrosRicos'
import { Button } from '../../componentes/base/Button'
import { BotonVolver } from '../../componentes/base/BotonVolver'
import { SearchInput } from '../../componentes/base/Campo'
import { EmptyState, ErrorState, PageHeader, Panel, SkeletonPanel } from '../../componentes/base/Estructura'
import { numero } from '../../dominio/formato'
import { useSesion } from '../../estado/useSesion'

type EstiloTema = {
  Icono: LucideIcon
  chip: string
  iconoBox: string
  borde: string
}

function estiloTema(categoria: string): EstiloTema {
  const c = categoria.toLowerCase()
  if (/acceso|permiso|clave|contrase|cuenta|usuario|sesi/.test(c)) {
    return {
      Icono: KeyRound,
      chip: 'bg-indigo-50 text-indigo-700 border-indigo-200 dark:bg-indigo-950/50 dark:text-indigo-300 dark:border-indigo-800/60',
      iconoBox: 'bg-indigo-100 text-indigo-700 dark:bg-indigo-900/50 dark:text-indigo-300',
      borde: 'border-l-indigo-500',
    }
  }
  if (/impresora|esc[aá]ner|papel|t[oó]ner/.test(c)) {
    return {
      Icono: Printer,
      chip: 'bg-orange-50 text-orange-700 border-orange-200 dark:bg-orange-950/50 dark:text-orange-300 dark:border-orange-800/60',
      iconoBox: 'bg-orange-100 text-orange-700 dark:bg-orange-900/50 dark:text-orange-300',
      borde: 'border-l-orange-500',
    }
  }
  if (/internet|red|wifi|vpn|cable|conexi/.test(c)) {
    return {
      Icono: Wifi,
      chip: 'bg-cyan-50 text-cyan-700 border-cyan-200 dark:bg-cyan-950/50 dark:text-cyan-300 dark:border-cyan-800/60',
      iconoBox: 'bg-cyan-100 text-cyan-700 dark:bg-cyan-900/50 dark:text-cyan-300',
      borde: 'border-l-cyan-500',
    }
  }
  if (/enciende|energ[ií]a|apaga|bater[ií]a|corriente|falla/.test(c)) {
    return {
      Icono: Power,
      chip: 'bg-rose-50 text-rose-700 border-rose-200 dark:bg-rose-950/50 dark:text-rose-300 dark:border-rose-800/60',
      iconoBox: 'bg-rose-100 text-rose-700 dark:bg-rose-900/50 dark:text-rose-300',
      borde: 'border-l-rose-500',
    }
  }
  if (/correo|email|outlook|mensaj/.test(c)) {
    return {
      Icono: Mail,
      chip: 'bg-teal-50 text-teal-700 border-teal-200 dark:bg-teal-950/50 dark:text-teal-300 dark:border-teal-800/60',
      iconoBox: 'bg-teal-100 text-teal-700 dark:bg-teal-900/50 dark:text-teal-300',
      borde: 'border-l-teal-500',
    }
  }
  if (/software|programa|sistema|office|app|instal/.test(c)) {
    return {
      Icono: AppWindow,
      chip: 'bg-violet-50 text-violet-700 border-violet-200 dark:bg-violet-950/50 dark:text-violet-300 dark:border-violet-800/60',
      iconoBox: 'bg-violet-100 text-violet-700 dark:bg-violet-900/50 dark:text-violet-300',
      borde: 'border-l-violet-500',
    }
  }
  if (/equipo|pc|computadora|monitor|hardware|teclado|mouse|laptop/.test(c)) {
    return {
      Icono: Monitor,
      chip: 'bg-blue-50 text-blue-700 border-blue-200 dark:bg-blue-950/50 dark:text-blue-300 dark:border-blue-800/60',
      iconoBox: 'bg-blue-100 text-blue-700 dark:bg-blue-900/50 dark:text-blue-300',
      borde: 'border-l-blue-500',
    }
  }
  if (/soporte|mantenimiento|t[eé]cnic/.test(c)) {
    return {
      Icono: Wrench,
      chip: 'bg-amber-50 text-amber-700 border-amber-200 dark:bg-amber-950/50 dark:text-amber-300 dark:border-amber-800/60',
      iconoBox: 'bg-amber-100 text-amber-700 dark:bg-amber-900/50 dark:text-amber-300',
      borde: 'border-l-amber-500',
    }
  }
  return {
    Icono: BookOpen,
    chip: 'bg-sky-50 text-sky-700 border-sky-200 dark:bg-sky-950/50 dark:text-sky-300 dark:border-sky-800/60',
    iconoBox: 'bg-sky-100 text-sky-700 dark:bg-sky-900/50 dark:text-sky-300',
    borde: 'border-l-sky-500',
  }
}

function SelectorTemaRico({
  valor,
  temas,
  alCambiar,
}: {
  valor: string
  temas: string[]
  alCambiar: (v: string) => void
}) {
  const [abierto, setAbierto] = useState(false)
  const [buscar, setBuscar] = useState('')
  const filtrados = buscar.trim()
    ? temas.filter(t => t.toLowerCase().includes(buscar.trim().toLowerCase()))
    : temas
  const estActivo = valor ? estiloTema(valor) : null

  return (
    <FiltroRicoPopover
      etiqueta="Tema"
      abierto={abierto}
      alCambiar={e => { setAbierto(e); if (!e) setBuscar('') }}
      ancho="w-[var(--radix-popover-trigger-width)] sm:w-72"
      activo={Boolean(valor)}
      contenidoDisparador={
        valor && estActivo ? (
          <span className="flex min-w-0 items-center gap-2">
            <estActivo.Icono size={14} className="shrink-0 text-primary" aria-hidden />
            <span className="truncate font-medium text-foreground">{valor}</span>
          </span>
        ) : (
          <span className="flex min-w-0 items-center gap-2">
            <Tag size={14} className="shrink-0 text-muted-foreground" aria-hidden />
            <span className="truncate">Todos los temas</span>
          </span>
        )
      }
    >
      <div className="space-y-2">
        {temas.length > 5 ? <BuscadorMini valor={buscar} alCambiar={setBuscar} placeholder="Buscar tema…" /> : null}
        <div className="sin-barra max-h-64 space-y-0.5 overflow-y-auto">
          {!buscar ? (
            <OpcionFila elegido={!valor} alElegir={() => { alCambiar(''); setAbierto(false) }}>
              <span>Todos los temas</span>
            </OpcionFila>
          ) : null}
          {filtrados.map(tema => {
            const est = estiloTema(tema)
            const Ico = est.Icono
            return (
              <OpcionFila key={tema} elegido={valor === tema} alElegir={() => { alCambiar(tema); setAbierto(false) }}>
                <span className="flex min-w-0 items-center gap-2">
                  <span className={`grid size-5 shrink-0 place-items-center rounded-md ${est.iconoBox}`} aria-hidden>
                    <Ico size={12} />
                  </span>
                  <span className="truncate">{tema}</span>
                </span>
              </OpcionFila>
            )
          })}
          {filtrados.length === 0 ? <p className="px-2.5 py-2 text-xs text-muted-foreground">Sin coincidencias.</p> : null}
        </div>
      </div>
    </FiltroRicoPopover>
  )
}

export function Ayuda() {
  const sesion = useSesion()
  const [texto, setTexto] = useState('')
  const [categoria, setCategoria] = useState('')
  const [pestana, setPestana] = useState<'todos' | 'populares'>('todos')

  useEffect(() => {
    document.title = 'Ayuda · Mesa de Ayuda'
  }, [])

  const filtros: FiltrosArticulos = {
    ...(texto.trim() ? { texto: texto.trim() } : {}),
    ...(categoria ? { categoria } : {}),
    por_pagina: 20,
  }
  const articulos = useArticulos(filtros)
  const categorias = useCategoriasKb()

  const puedeSugerir = sesion.usuario?.recomendaciones_ia === true
  const sugeridos = useSugerenciaReporte({}, puedeSugerir)

  const items = articulos.data?.items ?? []
  const listaTemas = categorias.data?.items ?? []
  const visibles = pestana === 'populares'
    ? [...items].sort((a, b) => ((b.visualizaciones ?? b.popularidad ?? 0) - (a.visualizaciones ?? a.popularidad ?? 0)))
    : items
  const hayFiltros = Boolean(texto.trim() || categoria)

  return (
    <div className="space-y-5">
      <div className="space-y-1.5">
        <BotonVolver destino="/" />
        <PageHeader
          titulo="Ayuda"
          descripcion="Respuestas rápidas y guías paso a paso sobre el uso de equipos y sistemas."
        />
      </div>

      {/* ── Barra de búsqueda y filtro nivelada ── */}
      <div className="rounded-2xl border border-border bg-surface p-4 shadow-xs">
        <div className="grid items-end gap-3.5 sm:grid-cols-[minmax(0,1fr)_16rem]">
          <div className="flex min-w-0 flex-col gap-1.5">
            <span className="text-sm font-semibold text-foreground">Buscar en la ayuda</span>
            <SearchInput
              etiqueta="Buscar en la ayuda"
              ocultarEtiqueta
              valor={texto}
              alCambiar={setTexto}
              placeholder="Escribe lo que necesitas…"
            />
          </div>
          <SelectorTemaRico
            valor={categoria}
            temas={listaTemas}
            alCambiar={setCategoria}
          />
        </div>
      </div>

      {/* Sugerencias de la IA */}
      {puedeSugerir && (sugeridos.data?.articulos.length ?? 0) > 0 ? (
        <Panel
          titulo={
            <span className="flex items-center gap-2">
              <span className="flex size-6 items-center justify-center rounded-lg bg-gradient-to-br from-indigo-600 to-cyan-500 text-white" aria-hidden="true">
                <Sparkles size={13} />
              </span>
              Sugeridos para ti <EtiquetaIA />
            </span>
          }
          descripcion={sugeridos.data?.explicacion}
        >
          <ul className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            {sugeridos.data?.articulos.map((articulo) => (
              <li key={articulo.id}>
                <Link
                  to={`${sesion.esTecnico ? '/panel/ayuda' : '/ayuda'}/${articulo.id}`}
                  className="group flex h-full flex-col rounded-xl border border-indigo-200/80 bg-gradient-to-br from-indigo-50/60 to-cyan-50/30 p-3.5 transition-all hover:border-indigo-400 hover:shadow-xs dark:border-indigo-800/60 dark:from-indigo-950/40 dark:to-cyan-950/20"
                >
                  <p className="text-sm font-bold text-foreground group-hover:text-primary-strong">{articulo.titulo}</p>
                  <p className="mt-1 line-clamp-2 text-xs leading-relaxed text-muted-foreground">{articulo.resumen}</p>
                </Link>
              </li>
            ))}
          </ul>
        </Panel>
      ) : null}

      {/* ── Pestañas segmentadas limpias ── */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div
          role="tablist"
          aria-label="Orden de los artículos"
          className="inline-flex rounded-xl border border-border bg-surface-2/70 p-1"
        >
          <button
            type="button"
            role="tab"
            aria-selected={pestana === 'todos'}
            onClick={() => setPestana('todos')}
            className={`inline-flex h-9 items-center gap-2 rounded-lg px-3.5 text-sm font-semibold transition-all ${
              pestana === 'todos' ? 'bg-surface text-primary-strong shadow-xs' : 'text-muted-foreground hover:text-foreground'
            }`}
          >
            <BookOpen size={15} aria-hidden="true" />
            <span>Todos</span>
            <span className={`rounded-full px-2 py-0.5 text-[11px] font-bold tabular-nums ${
              pestana === 'todos' ? 'bg-primary-soft text-primary-strong' : 'bg-surface text-muted-foreground'
            }`}>
              {numero(items.length)}
            </span>
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={pestana === 'populares'}
            onClick={() => setPestana('populares')}
            className={`inline-flex h-9 items-center gap-2 rounded-lg px-3.5 text-sm font-semibold transition-all ${
              pestana === 'populares' ? 'bg-surface text-primary-strong shadow-xs' : 'text-muted-foreground hover:text-foreground'
            }`}
          >
            <TrendingUp size={15} aria-hidden="true" />
            <span>Más leídos</span>
          </button>
        </div>

        {hayFiltros ? (
          <button
            type="button"
            onClick={() => { setTexto(''); setCategoria('') }}
            className="text-xs font-semibold text-primary-strong hover:underline"
          >
            Limpiar filtros
          </button>
        ) : null}
      </div>

      {articulos.isLoading ? (
        <SkeletonPanel filas={4} />
      ) : articulos.isError ? (
        <ErrorState
          mensaje="No pudimos cargar los artículos."
          detalle={articulos.error instanceof Error ? articulos.error.message : undefined}
          alReintentar={() => void articulos.refetch()}
        />
      ) : visibles.length === 0 ? (
        <EmptyState
          icono={hayFiltros ? <Search size={20} aria-hidden="true" /> : <BookOpen size={20} aria-hidden="true" />}
          titulo={hayFiltros ? 'Ningún artículo coincide' : 'Todavía no hay artículos publicados'}
          descripcion={
            hayFiltros
              ? 'Prueba con otras palabras o quita el filtro de tema.'
              : 'El equipo TI puede publicar artículos desde su panel.'
          }
          accion={
            hayFiltros ? (
              <Button onClick={() => { setTexto(''); setCategoria('') }}>Quitar filtros</Button>
            ) : null
          }
        />
      ) : (
        <ul className="grid grid-cols-1 gap-4 md:grid-cols-2">
          {visibles.map((articulo) => {
            const est = estiloTema(articulo.categoria)
            const IconoTema = est.Icono
            const vistas = articulo.visualizaciones ?? 0
            const likes = articulo.me_gusta ?? 0
            return (
              <li key={articulo.id}>
                <Link
                  to={`${sesion.esTecnico ? '/panel/ayuda' : '/ayuda'}/${articulo.id}`}
                  className={`group flex h-full flex-col rounded-2xl border border-border border-l-4 ${est.borde} bg-surface p-4 shadow-xs transition-all hover:border-primary/40 hover:shadow-md`}
                >
                  <div className="mb-2.5 flex items-center justify-between gap-2">
                    <span className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-xs font-semibold ${est.chip}`}>
                      <IconoTema size={12} aria-hidden="true" />
                      <span className="truncate">{articulo.categoria}</span>
                    </span>
                  </div>

                  <p className="line-clamp-2 text-base font-bold leading-snug text-foreground transition-colors group-hover:text-primary-strong">
                    {articulo.titulo}
                  </p>
                  <p className="mt-1.5 mb-4 line-clamp-2 flex-1 text-sm leading-relaxed text-muted-foreground">
                    {articulo.resumen}
                  </p>

                  <div className="mt-auto flex items-center justify-between gap-2 border-t border-border/80 pt-3 text-xs text-muted-foreground">
                    <div className="flex flex-wrap items-center gap-3">
                      <span className="inline-flex items-center gap-1">
                        <Eye size={13} aria-hidden="true" />
                        {numero(vistas)} {vistas === 1 ? 'lectura' : 'lecturas'}
                      </span>
                      <span className="inline-flex items-center gap-1">
                        <ThumbsUp size={13} aria-hidden="true" />
                        {numero(likes)} me gusta
                      </span>
                    </div>
                    <span className="inline-flex items-center gap-1 font-semibold text-primary-strong group-hover:underline">
                      Leer guía <ArrowRight size={13} aria-hidden="true" />
                    </span>
                  </div>
                </Link>
              </li>
            )
          })}
        </ul>
      )}
    </div>
  )
}
