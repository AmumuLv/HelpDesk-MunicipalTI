import { ReaccionesArticulo } from '../../componentes/dominio/ReaccionesArticulo'
import { ESTILOS_ANUNCIO, type AnuncioGlobal } from '../../componentes/dominio/AnuncioGlobalModal'
import { BuscadorMini, FiltroRicoPopover, OpcionFila } from '../../componentes/dominio/FiltrosRicos'
/**
 * Base de conocimiento: artículos y respuestas rápidas.
 *
 * Dos pestañas porque son dos cosas distintas: los artículos los lee el usuario
 * final; las respuestas rápidas las inserta el técnico en el chat sin volver a
 * escribir lo mismo.
 */

import {
  AppWindow,
  ArrowRight,
  BookOpen,
  Calendar,
  CalendarRange,
  Clock,
  Eye,
  FileText,
  Globe,
  KeyRound,
  ListOrdered,
  Lock,
  Mail,
  Megaphone,
  MessageSquareQuote,
  Monitor,
  Pause,
  Pencil,
  Play,
  Plus,
  Power,
  Printer,
  ShieldCheck,
  Tag,
  Trash2,
  Users,
  Wifi,
  Wrench,
} from 'lucide-react'
import type { LucideIcon } from 'lucide-react'
import { useEffect, useMemo, useState } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'

import { api, erroresDeValidacion } from '../../api/cliente'
import { useArticulos, useCategoriasKb, useRespuestasRapidas } from '../../api/hooks'
import type { ArticuloKbDetalle, FiltrosArticulos } from '../../api/tipos'
import { Button } from '../../componentes/base/Button'
import { Input, SearchInput, Select, Textarea } from '../../componentes/base/Campo'
import { ConfirmDialog, DialogModal } from '../../componentes/base/Sobreposiciones'
import {
  EmptyState,
  ErrorState,
  PageHeader,
  Panel,
  SkeletonPanel,
} from '../../componentes/base/Estructura'
import { fechaCorta, numero } from '../../dominio/formato'
import { useAvisos } from '../../estado/useAvisos'
import { useSesion } from '../../estado/useSesion'

function fechaIsoLocal(diasOffset = 0): string {
  const fecha = new Date()
  fecha.setDate(fecha.getDate() + diasOffset)
  const anio = fecha.getFullYear()
  const mes = String(fecha.getMonth() + 1).padStart(2, '0')
  const dia = String(fecha.getDate()).padStart(2, '0')
  return `${anio}-${mes}-${dia}`
}

function formatearFechaIsoCorta(iso?: string | null): string {
  if (!iso || !/^\d{4}-\d{2}-\d{2}$/.test(iso)) return ''
  const [anio, mes, dia] = iso.split('-')
  return `${dia}/${mes}/${anio}`
}

function textoVigenciaAnuncio(desde?: string | null, hasta?: string | null): string {
  if (desde && hasta) {
    if (desde === hasta) return `Solo ${formatearFechaIsoCorta(desde)}`
    const d1 = formatearFechaIsoCorta(desde)
    const d2 = formatearFechaIsoCorta(hasta)
    return `${d1.slice(0, 5)} – ${d2}`
  }
  if (desde) return `Desde ${formatearFechaIsoCorta(desde)}`
  if (hasta) return `Hasta ${formatearFechaIsoCorta(hasta)}`
  return 'Sin límite de fechas'
}

type EstiloCategoriaKb = {
  Icono: LucideIcon
  chip: string
  iconoBox: string
  borde: string
}

function estiloCategoriaKb(categoria: string): EstiloCategoriaKb {
  const c = categoria.toLowerCase()
  if (/acceso|permiso|clave|contrase|cuenta|usuario|sesion|sesi[oó]n/.test(c)) {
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

function SelectorCategoriaKb({
  valor,
  categorias,
  alCambiar,
}: {
  valor: string
  categorias: string[]
  alCambiar: (v: string) => void
}) {
  const [abierto, setAbierto] = useState(false)
  const [buscar, setBuscar] = useState('')
  const filtradas = buscar.trim()
    ? categorias.filter(c => c.toLowerCase().includes(buscar.trim().toLowerCase()))
    : categorias
  const estiloActivo = valor ? estiloCategoriaKb(valor) : null

  return (
    <FiltroRicoPopover
      etiqueta="Categoría"
      abierto={abierto}
      alCambiar={e => { setAbierto(e); if (!e) setBuscar('') }}
      ancho="w-72"
      activo={Boolean(valor)}
      contenidoDisparador={
        valor && estiloActivo ? (
          <span className="flex min-w-0 items-center gap-2">
            <estiloActivo.Icono size={14} className="shrink-0 text-primary" aria-hidden />
            <span className="truncate font-medium text-foreground">{valor}</span>
          </span>
        ) : (
          <span className="flex min-w-0 items-center gap-2">
            <Tag size={14} className="shrink-0 text-muted-foreground" aria-hidden />
            <span className="truncate">Todas las categorías</span>
          </span>
        )
      }
    >
      <div className="space-y-2">
        {categorias.length > 5 ? <BuscadorMini valor={buscar} alCambiar={setBuscar} placeholder="Buscar categoría…" /> : null}
        <div className="sin-barra max-h-64 space-y-0.5 overflow-y-auto">
          {!buscar ? (
            <OpcionFila elegido={!valor} alElegir={() => { alCambiar(''); setAbierto(false) }}>
              <span>Todas las categorías</span>
            </OpcionFila>
          ) : null}
          {filtradas.map(c => {
            const est = estiloCategoriaKb(c)
            const Ico = est.Icono
            return (
              <OpcionFila key={c} elegido={valor === c} alElegir={() => { alCambiar(c); setAbierto(false) }}>
                <span className="flex min-w-0 items-center gap-2">
                  <span className={`grid size-5 shrink-0 place-items-center rounded-md ${est.iconoBox}`} aria-hidden>
                    <Ico size={12} />
                  </span>
                  <span className="truncate">{c}</span>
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

const OPCIONES_VISIBILIDAD = [
  { valor: '', etiqueta: 'Todos los artículos', Icono: BookOpen, color: 'text-muted-foreground' },
  { valor: 'todos', etiqueta: 'Para todos los usuarios', Icono: Globe, color: 'text-emerald-600 dark:text-emerald-400' },
  { valor: 'equipo_ti', etiqueta: 'Solo equipo TI', Icono: Lock, color: 'text-amber-600 dark:text-amber-400' },
] as const

function SelectorVisibilidadKb({
  valor,
  alCambiar,
}: {
  valor: 'todos' | 'equipo_ti' | ''
  alCambiar: (v: 'todos' | 'equipo_ti' | '') => void
}) {
  const [abierto, setAbierto] = useState(false)
  const activa = OPCIONES_VISIBILIDAD.find(o => o.valor === valor) || OPCIONES_VISIBILIDAD[0]
  const IconoActivo = activa.Icono

  return (
    <FiltroRicoPopover
      etiqueta="Visibilidad"
      abierto={abierto}
      alCambiar={setAbierto}
      ancho="w-64"
      activo={Boolean(valor)}
      contenidoDisparador={
        <span className="flex min-w-0 items-center gap-2">
          <IconoActivo size={14} className={`shrink-0 ${activa.color}`} aria-hidden />
          <span className={`truncate ${valor ? 'font-medium text-foreground' : ''}`}>{activa.etiqueta}</span>
        </span>
      }
    >
      <div className="space-y-0.5">
        {OPCIONES_VISIBILIDAD.map(op => {
          const Ico = op.Icono
          return (
            <OpcionFila key={op.etiqueta} elegido={valor === op.valor} alElegir={() => { alCambiar(op.valor); setAbierto(false) }}>
              <span className="flex min-w-0 items-center gap-2">
                <Ico size={14} className={`shrink-0 ${op.color}`} aria-hidden />
                <span className="truncate">{op.etiqueta}</span>
              </span>
            </OpcionFila>
          )
        })}
      </div>
    </FiltroRicoPopover>
  )
}

export function Conocimiento() {
  const sesion = useSesion()
  const avisos = useAvisos()
  const consultas = useQueryClient()

  const [pestana, setPestana] = useState<'articulos' | 'rapidas' | 'anuncios'>('articulos')
  const [texto, setTexto] = useState('')
  const [buscarRapida, setBuscarRapida] = useState('')
  const [categoria, setCategoria] = useState('')
  const [pagina, setPagina] = useState(1)
  const [visibilidad, setVisibilidad] = useState<'todos' | 'equipo_ti' | ''>('')
  const articulos = useArticulos({
    ...(texto.trim() ? { texto: texto.trim() } : {}),
    ...(visibilidad ? { visibilidad } : {}),
    categoria,
    pagina,
    por_pagina: 6,
  })
  const categorias = useCategoriasKb()
  const rapidas = useRespuestasRapidas()
  const anuncios = useQuery({
    queryKey: ['kb-anuncios'],
    queryFn: () => api.obtener<{ items: AnuncioGlobal[] }>('/kb/anuncios'),
    enabled: sesion.esTecnico,
    retry: false,
  })

  const [editando, setEditando] = useState<{ id?: string; titulo: string; cuerpo: string; resumen: string; categoria: string; pasos?: string; visibilidad?: 'todos' | 'equipo_ti'; visibilidadOriginal?: 'todos' | 'equipo_ti'; pin?: string } | null>(null)
  const [articuloAbierto, setArticuloAbierto] = useState<string | null>(null)
  const [editarAlCargar, setEditarAlCargar] = useState(false)
  const [guardando, setGuardando] = useState(false)
  const [configurandoPin, setConfigurandoPin] = useState(false)
  const [pinNuevo, setPinNuevo] = useState('')
  const [guardandoPin, setGuardandoPin] = useState(false)
  const [errores, setErrores] = useState<Record<string, string>>({})
  const [respuesta, setRespuesta] = useState<{ id?: string; titulo: string; cuerpo: string } | null>(null)
  const [guardandoRespuesta, setGuardandoRespuesta] = useState(false)
  const [anuncioEditando, setAnuncioEditando] = useState<{
    id?: string
    titulo: string
    mensaje: string
    tipo: AnuncioGlobal['tipo']
    audiencia: AnuncioGlobal['audiencia']
    activo: boolean
    visible_desde: string
    visible_hasta: string
    reiniciar_vistos?: boolean
  } | null>(null)
  const [guardandoAnuncio, setGuardandoAnuncio] = useState(false)
  const [borrando, setBorrando] = useState(false)
  const [eliminar, setEliminar] = useState<{ ruta: string; titulo: string } | null>(null)

  const eliminarContenido = async () => {
    if (!eliminar || borrando) return
    setBorrando(true)
    try {
      await api.borrar(eliminar.ruta)
      setEliminar(null)
      setArticuloAbierto(null)
      await Promise.all([articulos.refetch(), rapidas.refetch(), anuncios.refetch()])
      void consultas.invalidateQueries({ queryKey: ['kb-anuncios-pendientes'] })
      avisos.exito('Contenido retirado')
    } catch (fallo) { avisos.desdeError(fallo) }
    finally { setBorrando(false) }
  }

  const guardarAnuncio = async () => {
    if (!anuncioEditando || guardandoAnuncio) return
    if (
      anuncioEditando.visible_desde &&
      anuncioEditando.visible_hasta &&
      anuncioEditando.visible_desde > anuncioEditando.visible_hasta
    ) {
      avisos.error('Revisa las fechas', 'La fecha de inicio no puede ser posterior a la fecha de fin.')
      return
    }
    setGuardandoAnuncio(true)
    try {
      const payload = {
        titulo: anuncioEditando.titulo.trim(),
        mensaje: anuncioEditando.mensaje.trim(),
        tipo: anuncioEditando.tipo,
        audiencia: anuncioEditando.audiencia,
        activo: anuncioEditando.activo,
        visible_desde: anuncioEditando.visible_desde.trim() || null,
        visible_hasta: anuncioEditando.visible_hasta.trim() || null,
        ...(anuncioEditando.id ? { reiniciar_vistos: Boolean(anuncioEditando.reiniciar_vistos) } : {}),
      }
      if (anuncioEditando.id) {
        await api.editar(`/kb/anuncios/${anuncioEditando.id}`, payload)
      } else {
        await api.crear('/kb/anuncios', payload)
      }
      setAnuncioEditando(null)
      await anuncios.refetch()
      void consultas.invalidateQueries({ queryKey: ['kb-anuncios-pendientes'] })
      avisos.exito(anuncioEditando.id ? 'Anuncio actualizado' : 'Anuncio publicado', 'Se mostrará a los usuarios dentro de las fechas configuradas.')
    } catch (fallo) {
      avisos.desdeError(fallo)
    } finally {
      setGuardandoAnuncio(false)
    }
  }

  const alternarAnuncio = async (a: AnuncioGlobal) => {
    try {
      await api.editar(`/kb/anuncios/${a.id}`, { activo: !a.activo })
      await anuncios.refetch()
      void consultas.invalidateQueries({ queryKey: ['kb-anuncios-pendientes'] })
      avisos.info(a.activo ? 'Anuncio pausado' : 'Anuncio activado')
    } catch (fallo) {
      avisos.desdeError(fallo)
    }
  }

  const guardarRespuesta = async () => {
    if (!respuesta || guardandoRespuesta) return
    setGuardandoRespuesta(true)
    try {
      if (respuesta.id) await api.editar(`/kb/respuestas-rapidas/${respuesta.id}`, respuesta)
      else await api.crear('/kb/respuestas-rapidas', respuesta)
      setRespuesta(null)
      await rapidas.refetch()
      avisos.exito('Plantilla guardada')
    } catch (fallo) { avisos.desdeError(fallo) }
    finally { setGuardandoRespuesta(false) }
  }

  const detalleArticulo = useQuery({
    queryKey: ['kb-articulo', articuloAbierto],
    queryFn: () => api.obtener<ArticuloKbDetalle>(`/kb/articulos/${articuloAbierto}`),
    enabled: Boolean(articuloAbierto),
    placeholderData: undefined,
  })
  const articulosUnicos = articulos.data?.items ?? []
  const listaCategorias = categorias.data?.items ?? []

  const rapidasFiltradas = useMemo(() => {
    const lista = rapidas.data?.items ?? []
    const q = buscarRapida.trim().toLowerCase()
    if (!q) return lista
    return lista.filter(r => `${r.titulo} ${r.cuerpo}`.toLowerCase().includes(q))
  }, [rapidas.data?.items, buscarRapida])

  useEffect(() => {
    document.title = 'Base de conocimiento · Mesa de Ayuda TI'
  }, [])

  useEffect(() => {
    if (!editarAlCargar || detalleArticulo.isFetching || !detalleArticulo.data || detalleArticulo.data.id !== articuloAbierto) return
    setEditando({
      id: detalleArticulo.data.id,
      titulo: detalleArticulo.data.titulo,
      cuerpo: detalleArticulo.data.cuerpo,
      resumen: detalleArticulo.data.resumen,
      categoria: detalleArticulo.data.categoria,
      pasos: (detalleArticulo.data.pasos ?? []).join('\n'),
      visibilidad: detalleArticulo.data.visibilidad ?? 'todos',
      visibilidadOriginal: detalleArticulo.data.visibilidad ?? 'todos',
    })
    setArticuloAbierto(null)
    setEditarAlCargar(false)
  }, [detalleArticulo.data, detalleArticulo.isFetching, editarAlCargar, articuloAbierto])

  const abrirEditor = (articuloId: string) => {
    setErrores({})
    void consultas.invalidateQueries({ queryKey: ['kb-articulo', articuloId] })
    setEditarAlCargar(true)
    setArticuloAbierto(articuloId)
  }

  const requierePin = editando?.visibilidadOriginal === 'equipo_ti' && editando.visibilidad === 'todos'
  const guardarPin = async () => {
    if (guardandoPin || !/^[0-9]{4}$/.test(pinNuevo)) return
    setGuardandoPin(true)
    try {
      await api.reemplazar('/kb/pin-visibilidad', { pin: pinNuevo })
      setConfigurandoPin(false)
      avisos.exito('PIN de publicación actualizado')
    } catch (fallo) {
      avisos.desdeError(fallo)
    } finally {
      setPinNuevo('')
      setGuardandoPin(false)
    }
  }

  const guardarArticulo = async () => {
    if (!editando || guardando || (requierePin && !/^[0-9]{4}$/.test(editando.pin ?? ''))) return
    setGuardando(true)
    try {
      const cuerpo = {
        titulo: editando.titulo.trim(),
        cuerpo: editando.cuerpo.trim(),
        resumen: editando.resumen.trim(),
        categoria: editando.categoria.trim() || 'General',
        visibilidad: editando.visibilidad ?? 'todos',
        pasos: (editando.pasos ?? '').split('\n').map((paso) => paso.trim()).filter(Boolean),
      }
      if (editando.id) await api.editar(`/kb/articulos/${editando.id}`, requierePin ? { ...cuerpo, pin_visibilidad: editando.pin } : cuerpo)
      else await api.crear('/kb/articulos', cuerpo)
      await consultas.invalidateQueries({ queryKey: ['kb-articulo'] })
      await consultas.invalidateQueries({ queryKey: ['kb'] })
      avisos.exito(editando.id ? 'Artículo actualizado' : 'Artículo creado', cuerpo.titulo)
      setEditando(null)
      setErrores({})
      await Promise.all([articulos.refetch(), categorias.refetch()])
    } catch (fallo) {
      const validacion = erroresDeValidacion(fallo)
      setErrores(validacion)
      if (Object.keys(validacion).length === 0) avisos.desdeError(fallo)
    } finally {
      setGuardando(false)
    }
  }

  const hayFiltros = Boolean(texto.trim() || categoria || visibilidad)
  const totalArticulos = articulos.data?.total ?? 0
  const totalRapidas = rapidas.data?.items.length ?? 0
  const listaAnuncios = anuncios.data?.items ?? []
  const anunciosActivos = listaAnuncios.filter(a => a.activo).length

  return (
    <>
      <PageHeader
        titulo="Base de conocimiento"
        descripcion="Biblioteca compartida de tutoriales, soluciones y recomendaciones de software. Los artículos también se pueden consultar desde Ayuda."
        acciones={
          sesion.esTecnico ? (
            <div className="flex flex-wrap gap-2">
              {sesion.usuario?.administrador_principal ? (
                <Button variante="secundario" icono={<ShieldCheck size={16} />} onClick={() => { setPinNuevo(''); setConfigurandoPin(true) }}>
                  Configurar PIN de publicación
                </Button>
              ) : null}
              <Button
                variante="destacado"
                icono={<Plus size={16} aria-hidden="true" />}
                onClick={() =>
                  setEditando({
                    titulo: '',
                    cuerpo: '',
                    resumen: '',
                    categoria: listaCategorias[0] ?? 'Otros',
                  })
                }
              >
                Nuevo artículo
              </Button>
            </div>
          ) : null
        }
      />

      {/* ── Pestañas segmentadas limpias (sin barra de desplazamiento) ── */}
      <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
        <div
          role="tablist"
          aria-label="Secciones de la base de conocimiento"
          className="flex w-full max-w-full rounded-xl border border-border bg-surface-2/70 p-1 sm:inline-flex sm:w-auto"
        >
          <button
            type="button"
            role="tab"
            aria-selected={pestana === 'articulos'}
            onClick={() => setPestana('articulos')}
            className={`inline-flex min-w-0 flex-1 items-center justify-center gap-1.5 rounded-lg px-2 py-2 text-xs font-semibold transition-all sm:flex-none sm:gap-2 sm:px-3.5 sm:text-sm ${
              pestana === 'articulos'
                ? 'bg-surface text-primary-strong shadow-xs'
                : 'text-muted-foreground hover:text-foreground'
            }`}
          >
            <BookOpen size={15} aria-hidden="true" />
            <span>Artículos</span>
            <span className={`rounded-full px-2 py-0.5 text-[11px] font-bold ${
              pestana === 'articulos' ? 'bg-primary-soft text-primary-strong' : 'bg-surface text-muted-foreground'
            }`}>
              {numero(totalArticulos)}
            </span>
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={pestana === 'rapidas'}
            onClick={() => setPestana('rapidas')}
            className={`inline-flex min-w-0 flex-1 items-center justify-center gap-1.5 rounded-lg px-2 py-2 text-xs font-semibold transition-all sm:flex-none sm:gap-2 sm:px-3.5 sm:text-sm ${
              pestana === 'rapidas'
                ? 'bg-surface text-primary-strong shadow-xs'
                : 'text-muted-foreground hover:text-foreground'
            }`}
          >
            <MessageSquareQuote size={15} aria-hidden="true" />
            <span>Respuestas rápidas</span>
            <span className={`rounded-full px-2 py-0.5 text-[11px] font-bold ${
              pestana === 'rapidas' ? 'bg-primary-soft text-primary-strong' : 'bg-surface text-muted-foreground'
            }`}>
              {numero(totalRapidas)}
            </span>
          </button>
          {sesion.esTecnico ? (
            <button
              type="button"
              role="tab"
              aria-selected={pestana === 'anuncios'}
              onClick={() => setPestana('anuncios')}
              className={`inline-flex min-w-0 flex-1 items-center justify-center gap-1.5 rounded-lg px-2 py-2 text-xs font-semibold transition-all sm:flex-none sm:gap-2 sm:px-3.5 sm:text-sm ${
                pestana === 'anuncios'
                  ? 'bg-surface text-primary-strong shadow-xs'
                  : 'text-muted-foreground hover:text-foreground'
              }`}
            >
              <Megaphone size={15} aria-hidden="true" />
              <span>Anuncios</span>
              <span className={`rounded-full px-2 py-0.5 text-[11px] font-bold ${
                pestana === 'anuncios' ? 'bg-primary-soft text-primary-strong' : 'bg-surface text-muted-foreground'
              }`}>
                {numero(anunciosActivos)}
              </span>
            </button>
          ) : null}
        </div>

        {pestana === 'articulos' && hayFiltros ? (
          <button
            type="button"
            onClick={() => { setTexto(''); setCategoria(''); setVisibilidad(''); setPagina(1) }}
            className="text-xs font-semibold text-primary-strong hover:underline"
          >
            Limpiar filtros
          </button>
        ) : null}
      </div>

      {pestana === 'articulos' ? (
        <div className="space-y-5">
          {/* ── Barra de filtros nivelada y unificada ── */}
          <div className="rounded-2xl border border-border bg-surface p-4 shadow-xs">
            <div className="grid items-end gap-3.5 sm:grid-cols-3">
              <div className="flex min-w-0 flex-col gap-1.5">
                <span className="text-sm font-semibold text-foreground">Buscar artículos</span>
                <SearchInput
                  etiqueta="Buscar artículos"
                  ocultarEtiqueta
                  valor={texto}
                  alCambiar={(valor) => { setTexto(valor); setPagina(1) }}
                  placeholder="Título, tema o palabra clave…"
                />
              </div>
              <SelectorCategoriaKb
                valor={categoria}
                categorias={listaCategorias}
                alCambiar={(valor) => { setCategoria(valor); setPagina(1) }}
              />
              <SelectorVisibilidadKb
                valor={visibilidad}
                alCambiar={(valor) => { setVisibilidad(valor); setPagina(1) }}
              />
            </div>
            <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-border/70 pt-2.5 text-xs text-muted-foreground">
              <span>
                {articulos.isLoading
                  ? 'Consultando biblioteca…'
                  : totalArticulos === 0
                    ? 'Sin artículos para los filtros seleccionados.'
                    : `Mostrando ${articulosUnicos.length} de ${numero(totalArticulos)} artículo${totalArticulos === 1 ? '' : 's'}`}
              </span>
              <span>{listaCategorias.length} categoría{listaCategorias.length === 1 ? '' : 's'} disponible{listaCategorias.length === 1 ? '' : 's'}</span>
            </div>
          </div>

          {editarAlCargar && detalleArticulo.isError ? (
            <ErrorState mensaje="No pudimos abrir el editor." alReintentar={() => void detalleArticulo.refetch()} />
          ) : null}

          {articulos.isLoading ? (
            <SkeletonPanel filas={4} />
          ) : articulos.isError ? (
            <ErrorState mensaje="No pudimos cargar los artículos." alReintentar={() => void articulos.refetch()} />
          ) : articulosUnicos.length === 0 ? (
            <EmptyState
              icono={<BookOpen size={22} aria-hidden="true" />}
              titulo={hayFiltros ? 'No encontramos artículos con esos filtros' : 'No hay artículos publicados'}
              descripcion={hayFiltros ? 'Prueba limpiando la búsqueda o cambiando la categoría.' : 'Un artículo por pregunta frecuente evita muchos tickets repetidos.'}
            />
          ) : (
            <ul aria-label="Artículos de la biblioteca" className="grid grid-cols-1 gap-4 md:grid-cols-2">
              {articulosUnicos.map((articulo) => {
                const estilo = estiloCategoriaKb(articulo.categoria)
                const IconoCat = estilo.Icono
                const esSoloTi = articulo.visibilidad === 'equipo_ti'
                const vistas = articulo.visualizaciones ?? 0
                return (
                  <li
                    key={articulo.id}
                    className={`group flex min-h-44 min-w-0 flex-col rounded-2xl border border-border border-l-4 ${estilo.borde} bg-surface p-4 shadow-xs transition-all hover:border-primary/40 hover:shadow-md`}
                  >
                    <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                      <span className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-xs font-semibold ${estilo.chip}`}>
                        <IconoCat size={12} aria-hidden="true" />
                        <span className="truncate">{articulo.categoria}</span>
                      </span>
                      <div className="flex items-center gap-1.5">
                        {esSoloTi ? (
                          <span className="inline-flex items-center gap-1 rounded-full bg-amber-50 px-2.5 py-0.5 text-[11px] font-semibold text-amber-700 dark:bg-amber-950/50 dark:text-amber-300">
                            <Lock size={11} aria-hidden="true" /> Solo TI
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2.5 py-0.5 text-[11px] font-semibold text-emerald-700 dark:bg-emerald-950/50 dark:text-emerald-300">
                            <Globe size={11} aria-hidden="true" /> Público
                          </span>
                        )}
                        {sesion.puede('kb.editar') ? (
                          <button
                            type="button"
                            aria-label={`Editar ${articulo.titulo}`}
                            title="Editar artículo"
                            onClick={() => abrirEditor(articulo.id)}
                            className="rounded-lg p-1.5 text-muted-foreground transition-colors hover:bg-surface-2 hover:text-primary-strong"
                          >
                            <Pencil size={14} aria-hidden="true" />
                          </button>
                        ) : null}
                      </div>
                    </div>

                    <button
                      type="button"
                      onClick={() => setArticuloAbierto(articulo.id)}
                      className="line-clamp-2 text-left text-base font-bold leading-snug text-foreground transition-colors group-hover:text-primary-strong"
                    >
                      {articulo.titulo}
                    </button>

                    <p className="mt-1.5 mb-4 line-clamp-2 text-sm leading-relaxed text-muted-foreground">
                      {articulo.resumen}
                    </p>

                    <div className="mt-auto flex items-center justify-between gap-2 border-t border-border/80 pt-3 text-xs text-muted-foreground">
                      <div className="flex flex-wrap items-center gap-3">
                        <span className="inline-flex items-center gap-1">
                          <Eye size={13} aria-hidden="true" />
                          {numero(vistas)} {vistas === 1 ? 'lectura' : 'lecturas'}
                        </span>
                        <span className="inline-flex items-center gap-1">
                          <Calendar size={13} aria-hidden="true" />
                          {fechaCorta(articulo.actualizado_en)}
                        </span>
                      </div>
                      <button
                        type="button"
                        onClick={() => setArticuloAbierto(articulo.id)}
                        className="inline-flex items-center gap-1 font-semibold text-primary-strong hover:underline"
                      >
                        Leer guía <ArrowRight size={13} aria-hidden="true" />
                      </button>
                    </div>
                  </li>
                )
              })}
            </ul>
          )}

          {(articulos.data?.total_paginas ?? 0) > 1 ? (
            <div className="flex items-center justify-between gap-3 rounded-xl border border-border bg-surface px-4 py-2.5 text-xs">
              <span className="text-muted-foreground">
                Página <strong className="text-foreground">{pagina}</strong> de <strong className="text-foreground">{articulos.data?.total_paginas}</strong>
              </span>
              <div className="flex items-center gap-2">
                <Button tamano="sm" disabled={pagina <= 1} onClick={() => setPagina(pagina - 1)}>Anterior</Button>
                <Button tamano="sm" disabled={pagina >= (articulos.data?.total_paginas ?? 1)} onClick={() => setPagina(pagina + 1)}>Siguiente</Button>
              </div>
            </div>
          ) : null}
        </div>
      ) : pestana === 'rapidas' ? (
        <Panel
          titulo="Plantillas para responder tickets"
          descripcion="Mensajes escritos por el equipo TI, como instrucciones o solicitudes de información. En un ticket elige una plantilla, revísala y envíala."
          acciones={
            sesion.puede('kb.editar') ? (
              <Button variante="primario" tamano="sm" onClick={() => setRespuesta({ titulo: '', cuerpo: '' })} icono={<Plus size={15} />}>
                Nueva respuesta rápida
              </Button>
            ) : null
          }
        >
          <div className="space-y-4">
            {totalRapidas > 3 ? (
              <SearchInput
                etiqueta="Buscar plantilla"
                ocultarEtiqueta
                valor={buscarRapida}
                alCambiar={setBuscarRapida}
                placeholder="Buscar por título o contenido de plantilla…"
              />
            ) : null}

            {rapidas.isLoading ? (
              <SkeletonPanel filas={3} />
            ) : rapidas.isError ? (
              <ErrorState mensaje="No pudimos cargar las plantillas." alReintentar={() => void rapidas.refetch()} />
            ) : rapidasFiltradas.length === 0 ? (
              <EmptyState
                compacto
                icono={<MessageSquareQuote size={20} aria-hidden="true" />}
                titulo={buscarRapida ? 'Sin plantillas que coincidan' : 'No hay respuestas rápidas'}
                descripcion={buscarRapida ? 'Prueba con otra palabra clave.' : 'Crea las que más repites para no escribirlas cada vez.'}
              />
            ) : (
              <ul className="grid gap-3 md:grid-cols-2">
                {rapidasFiltradas.map((rapida) => (
                  <li
                    key={rapida.id}
                    className="flex flex-col gap-2.5 rounded-2xl border border-border bg-surface p-4 transition-colors hover:border-primary/40"
                  >
                    <div className="flex items-start gap-2.5">
                      <span className="flex size-8 shrink-0 items-center justify-center rounded-lg bg-primary-soft text-primary-strong" aria-hidden="true">
                        <MessageSquareQuote size={16} />
                      </span>
                      <p className="pt-1 text-sm font-bold text-foreground">{rapida.titulo}</p>
                    </div>
                    <p className="line-clamp-3 whitespace-pre-line text-sm leading-relaxed text-muted-foreground">
                      {rapida.cuerpo}
                    </p>
                    {sesion.puede('kb.editar') ? (
                      <div className="mt-auto flex items-center justify-end gap-2 border-t border-border/70 pt-2.5">
                        <Button
                          tamano="sm"
                          variante="fantasma"
                          icono={<Pencil size={13} />}
                          onClick={() => setRespuesta({ id: rapida.id, titulo: rapida.titulo, cuerpo: rapida.cuerpo })}
                        >
                          Editar
                        </Button>
                        <Button
                          tamano="sm"
                          variante="fantasma"
                          icono={<Trash2 size={13} />}
                          onClick={() => setEliminar({ ruta: `/kb/respuestas-rapidas/${rapida.id}`, titulo: rapida.titulo })}
                        >
                          Retirar
                        </Button>
                      </div>
                    ) : null}
                  </li>
                ))}
              </ul>
            )}
          </div>
        </Panel>
      ) : (
        <Panel
          titulo="Anuncios globales"
          descripcion="Publica avisos importantes (cortes de luz, red, mantenimientos o comunicados) y define en qué fechas aparecen automáticamente."
          acciones={
            sesion.puede('kb.editar') ? (
              <Button
                variante="primario"
                tamano="sm"
                icono={<Megaphone size={15} />}
                onClick={() =>
                  setAnuncioEditando({
                    titulo: '',
                    mensaje: '',
                    tipo: 'info',
                    audiencia: 'todos',
                    activo: true,
                    visible_desde: fechaIsoLocal(0),
                    visible_hasta: fechaIsoLocal(0),
                  })
                }
              >
                Publicar anuncio
              </Button>
            ) : null
          }
        >
          {anuncios.isLoading ? (
            <SkeletonPanel filas={3} />
          ) : anuncios.isError ? (
            <ErrorState mensaje="No pudimos cargar los anuncios." alReintentar={() => void anuncios.refetch()} />
          ) : listaAnuncios.length === 0 ? (
            <EmptyState
              compacto
              icono={<Megaphone size={22} aria-hidden="true" />}
              titulo="Todavía no hay anuncios publicados"
              descripcion="Crea un anuncio para avisar a todos los usuarios cuando haya un mantenimiento, una falla general o una novedad importante."
            />
          ) : (
            <ul className="grid min-w-0 grid-cols-1 gap-3.5 md:grid-cols-2">
              {listaAnuncios.map((anuncio) => {
                const est = ESTILOS_ANUNCIO[anuncio.tipo] ?? ESTILOS_ANUNCIO.info
                const IconoAn = est.Icono
                const etiquetaAudiencia =
                  anuncio.audiencia === 'usuarios'
                    ? 'Solo usuarios'
                    : anuncio.audiencia === 'equipo_ti'
                      ? 'Solo equipo TI'
                      : anuncio.audiencia === 'administradores'
                        ? 'Solo administradores'
                        : 'Todos'
                const estadoVigencia =
                  anuncio.vigencia_estado ?? (anuncio.activo ? 'vigente' : 'pausado')
                const badgeVigencia =
                  estadoVigencia === 'programado'
                    ? {
                        texto: 'Programado',
                        clase: 'bg-indigo-50 text-indigo-700 dark:bg-indigo-950/50 dark:text-indigo-300',
                      }
                    : estadoVigencia === 'vencido'
                      ? {
                          texto: 'Finalizado',
                          clase: 'bg-amber-50 text-amber-800 dark:bg-amber-950/50 dark:text-amber-300',
                        }
                      : estadoVigencia === 'pausado'
                        ? {
                            texto: 'Pausado',
                            clase: 'bg-surface-2 text-muted-foreground',
                          }
                        : {
                            texto: 'Activo',
                            clase: 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/50 dark:text-emerald-300',
                          }
                const rangoVigencia = textoVigenciaAnuncio(anuncio.visible_desde, anuncio.visible_hasta)
                return (
                  <li
                    key={anuncio.id}
                    className={`flex min-w-0 flex-col gap-3 overflow-hidden rounded-2xl border border-border border-l-4 ${est.barra} bg-surface p-4 shadow-xs ${
                      estadoVigencia === 'pausado' || estadoVigencia === 'vencido' ? 'opacity-75' : ''
                    }`}
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-xs font-semibold ${est.badge}`}>
                        <IconoAn size={12} aria-hidden="true" />
                        {est.etiqueta}
                      </span>
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="inline-flex items-center gap-1 rounded-full bg-surface-2 px-2 py-0.5 text-[11px] font-semibold text-muted-foreground">
                          <Users size={11} aria-hidden="true" /> {etiquetaAudiencia}
                        </span>
                        <span className={`rounded-full px-2 py-0.5 text-[11px] font-bold ${badgeVigencia.clase}`}>
                          {badgeVigencia.texto}
                        </span>
                      </div>
                    </div>

                    <div>
                      <p className="break-words text-sm font-bold text-foreground [overflow-wrap:anywhere]">{anuncio.titulo}</p>
                      <p className="mt-1 line-clamp-3 whitespace-pre-line break-words text-sm leading-relaxed text-muted-foreground [overflow-wrap:anywhere]">
                        {anuncio.mensaje}
                      </p>
                    </div>

                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="inline-flex items-center gap-1.5 rounded-lg border border-border/80 bg-surface-2/65 px-2.5 py-1 text-[11px] font-medium text-foreground/85">
                        <CalendarRange size={12} className="shrink-0 text-primary" aria-hidden="true" />
                        <span>Vigencia: <strong>{rangoVigencia}</strong></span>
                      </span>
                    </div>

                    <div className="mt-auto flex flex-wrap items-center justify-between gap-2 border-t border-border/70 pt-2.5 text-xs text-muted-foreground">
                      <div className="flex flex-wrap items-center gap-3">
                        <span className="inline-flex items-center gap-1">
                          <Eye size={13} aria-hidden="true" />
                          Visto por <strong className="text-foreground">{numero(anuncio.vistos_count)}</strong>
                        </span>
                        <span className="inline-flex items-center gap-1">
                          <Calendar size={12} aria-hidden="true" />
                          {fechaCorta(anuncio.creado_en)}
                        </span>
                      </div>
                      {sesion.puede('kb.editar') ? (
                        <div className="flex items-center gap-1">
                          <Button
                            tamano="sm"
                            variante="fantasma"
                            icono={anuncio.activo ? <Pause size={13} /> : <Play size={13} />}
                            onClick={() => void alternarAnuncio(anuncio)}
                          >
                            {anuncio.activo ? 'Pausar' : 'Activar'}
                          </Button>
                          <Button
                            tamano="sm"
                            variante="fantasma"
                            icono={<Pencil size={13} />}
                            onClick={() =>
                              setAnuncioEditando({
                                id: anuncio.id,
                                titulo: anuncio.titulo,
                                mensaje: anuncio.mensaje,
                                tipo: anuncio.tipo,
                                audiencia: anuncio.audiencia,
                                activo: anuncio.activo,
                                visible_desde: anuncio.visible_desde ?? '',
                                visible_hasta: anuncio.visible_hasta ?? '',
                                reiniciar_vistos: false,
                              })
                            }
                          >
                            Editar
                          </Button>
                          <Button
                            tamano="sm"
                            variante="fantasma"
                            icono={<Trash2 size={13} />}
                            onClick={() => setEliminar({ ruta: `/kb/anuncios/${anuncio.id}`, titulo: anuncio.titulo })}
                          >
                            Retirar
                          </Button>
                        </div>
                      ) : null}
                    </div>
                  </li>
                )
              })}
            </ul>
          )}
        </Panel>
      )}

      <DialogModal
        abierto={Boolean(anuncioEditando)}
        alCerrar={() => { if (!guardandoAnuncio) setAnuncioEditando(null) }}
        titulo={anuncioEditando?.id ? 'Editar anuncio global' : 'Publicar anuncio global'}
        descripcion="Se mostrará automáticamente en pantalla una sola vez a cada usuario destinatario dentro de las fechas elegidas."
        pie={
          <>
            <Button disabled={guardandoAnuncio} onClick={() => setAnuncioEditando(null)}>Cancelar</Button>
            <Button
              variante="primario"
              cargando={guardandoAnuncio}
              disabled={
                !anuncioEditando ||
                anuncioEditando.titulo.trim().length < 3 ||
                anuncioEditando.mensaje.trim().length < 5 ||
                Boolean(
                  anuncioEditando.visible_desde &&
                  anuncioEditando.visible_hasta &&
                  anuncioEditando.visible_desde > anuncioEditando.visible_hasta,
                )
              }
              icono={<Megaphone size={15} />}
              onClick={() => void guardarAnuncio()}
            >
              {anuncioEditando?.id ? 'Guardar anuncio' : 'Publicar ahora'}
            </Button>
          </>
        }
      >
        {anuncioEditando ? (() => {
          const hoyIso = fechaIsoLocal(0)
          const tresDiasIso = fechaIsoLocal(2)
          const semanaIso = fechaIsoLocal(6)
          const rangoInvalido = Boolean(
            anuncioEditando.visible_desde &&
            anuncioEditando.visible_hasta &&
            anuncioEditando.visible_desde > anuncioEditando.visible_hasta,
          )
          const presetsVigencia = [
            { id: 'hoy', etiqueta: 'Solo hoy', desde: hoyIso, hasta: hoyIso },
            { id: '3dias', etiqueta: '3 días', desde: hoyIso, hasta: tresDiasIso },
            { id: 'semana', etiqueta: '1 semana', desde: hoyIso, hasta: semanaIso },
            { id: 'siempre', etiqueta: 'Sin límite', desde: '', hasta: '' },
          ]
          return (
          <div className="min-w-0 space-y-4">
            <Input
              etiqueta="Título del anuncio"
              maxLength={160}
              placeholder="Ej. Mantenimiento de red hoy a las 5:00 p. m."
              value={anuncioEditando.titulo}
              onChange={(e) => setAnuncioEditando({ ...anuncioEditando, titulo: e.target.value })}
            />
            <div className="grid min-w-0 gap-3 sm:grid-cols-2 [&>*]:min-w-0">
              <Select
                etiqueta="Tipo de anuncio"
                value={anuncioEditando.tipo}
                onChange={(e) => setAnuncioEditando({ ...anuncioEditando, tipo: e.target.value as AnuncioGlobal['tipo'] })}
                opciones={[
                  { valor: 'info', etiqueta: 'Anuncio institucional (Azul)' },
                  { valor: 'aviso', etiqueta: 'Aviso importante (Ámbar)' },
                  { valor: 'mantenimiento', etiqueta: 'Mantenimiento programado (Índigo)' },
                  { valor: 'urgente', etiqueta: 'Aviso urgente (Rojo)' },
                ]}
              />
              <Select
                etiqueta="Quién lo verá"
                value={anuncioEditando.audiencia}
                onChange={(e) => setAnuncioEditando({ ...anuncioEditando, audiencia: e.target.value as AnuncioGlobal['audiencia'] })}
                opciones={[
                  { valor: 'todos', etiqueta: 'Todos' },
                  { valor: 'usuarios', etiqueta: 'Solo usuarios' },
                  { valor: 'equipo_ti', etiqueta: 'Solo equipo TI' },
                  { valor: 'administradores', etiqueta: 'Solo administradores' },
                ]}
              />
            </div>

            <div className="rounded-xl border border-border bg-surface-2/45 p-3.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="inline-flex items-center gap-1.5 text-xs font-bold uppercase tracking-wide text-foreground">
                  <CalendarRange size={14} className="text-primary" aria-hidden="true" />
                  Vigencia (fechas en que aparece)
                </p>
                <div className="flex flex-wrap items-center gap-1.5">
                  {presetsVigencia.map((preset) => {
                    const activoPreset =
                      anuncioEditando.visible_desde === preset.desde &&
                      anuncioEditando.visible_hasta === preset.hasta
                    return (
                      <button
                        key={preset.id}
                        type="button"
                        onClick={() =>
                          setAnuncioEditando({
                            ...anuncioEditando,
                            visible_desde: preset.desde,
                            visible_hasta: preset.hasta,
                          })
                        }
                        className={`rounded-full border px-2.5 py-0.5 text-[11px] font-semibold transition-colors ${
                          activoPreset
                            ? 'border-primary bg-primary text-white shadow-2xs'
                            : 'border-border bg-surface text-muted-foreground hover:border-primary/40 hover:text-foreground'
                        }`}
                      >
                        {preset.etiqueta}
                      </button>
                    )
                  })}
                </div>
              </div>
              <div className="mt-3 grid min-w-0 gap-3 sm:grid-cols-2 [&>*]:min-w-0">
                <Input
                  etiqueta="Mostrar desde"
                  type="date"
                  value={anuncioEditando.visible_desde}
                  onChange={(e) => setAnuncioEditando({ ...anuncioEditando, visible_desde: e.target.value })}
                />
                <Input
                  etiqueta="Mostrar hasta"
                  type="date"
                  min={anuncioEditando.visible_desde || undefined}
                  value={anuncioEditando.visible_hasta}
                  onChange={(e) => setAnuncioEditando({ ...anuncioEditando, visible_hasta: e.target.value })}
                />
              </div>
              {rangoInvalido ? (
                <p className="mt-2 text-xs font-semibold text-destructive">
                  La fecha «Mostrar desde» no puede ser posterior a «Mostrar hasta».
                </p>
              ) : (
                <p className="mt-2 flex items-center gap-1.5 text-[11px] text-muted-foreground">
                  <Clock size={12} className="shrink-0" aria-hidden="true" />
                  <span>
                    {anuncioEditando.visible_desde || anuncioEditando.visible_hasta
                      ? `Visible: ${textoVigenciaAnuncio(anuncioEditando.visible_desde, anuncioEditando.visible_hasta)}. Fuera de esas fechas se oculta automáticamente.`
                      : 'Sin límite de fechas: permanecerá visible hasta que lo pauses o retires.'}
                  </span>
                </p>
              )}
            </div>

            <Textarea
              etiqueta="Mensaje"
              filas={5}
              maxLength={2000}
              value={anuncioEditando.mensaje}
              onChange={(e) => setAnuncioEditando({ ...anuncioEditando, mensaje: e.target.value })}
              ayuda="Explica de forma breve qué sucede, a quién afecta y qué deben hacer."
            />
            {anuncioEditando.id ? (
              <label className="flex cursor-pointer items-start gap-2.5 rounded-xl border border-border bg-surface-2/50 p-3 text-sm">
                <input
                  type="checkbox"
                  checked={Boolean(anuncioEditando.reiniciar_vistos)}
                  onChange={(e) => setAnuncioEditando({ ...anuncioEditando, reiniciar_vistos: e.target.checked })}
                  className="mt-0.5 size-4 accent-primary"
                />
                <span>
                  <span className="font-semibold">Volver a mostrar a quienes ya lo vieron</span>
                  <span className="block text-xs text-muted-foreground">Útil si actualizaste el horario o la información principal.</span>
                </span>
              </label>
            ) : null}
          </div>
          )
        })() : null}
      </DialogModal>

      <ConfirmDialog abierto={Boolean(eliminar)} alCerrar={() => { if (!borrando) setEliminar(null) }} alConfirmar={() => void eliminarContenido()} titulo="Retirar contenido" mensaje={`Se retirará «${eliminar?.titulo ?? ''}» de las consultas del equipo.`} textoConfirmar="Retirar" peligro cargando={borrando} />
      <DialogModal abierto={Boolean(respuesta)} alCerrar={() => { if (!guardandoRespuesta) setRespuesta(null) }} titulo={respuesta?.id ? 'Editar plantilla' : 'Nueva respuesta rápida'} pie={<Button variante="primario" cargando={guardandoRespuesta} disabled={!respuesta || respuesta.titulo.trim().length < 2 || respuesta.cuerpo.trim().length < 2} onClick={() => void guardarRespuesta()}>Guardar plantilla</Button>}>
        {respuesta ? <div className="space-y-4"><Input etiqueta="Nombre de la plantilla" maxLength={120} value={respuesta.titulo} onChange={(e) => setRespuesta({ ...respuesta, titulo: e.target.value })} /><Textarea etiqueta="Mensaje" maxLength={4000} value={respuesta.cuerpo} onChange={(e) => setRespuesta({ ...respuesta, cuerpo: e.target.value })} ayuda="Se insertará como borrador en el ticket. Puedes adaptarlo antes de enviarlo." /></div> : null}
      </DialogModal>

      <DialogModal
        abierto={Boolean(articuloAbierto) && !editarAlCargar}
        alCerrar={() => setArticuloAbierto(null)}
        titulo={detalleArticulo.data?.titulo ?? 'Artículo'}
        tamano="lg"
        descripcion="Biblioteca de ayuda del equipo TI"
        pie={detalleArticulo.data && sesion.puede('kb.editar') ? <><Button variante="secundario" icono={<Pencil size={14} aria-hidden="true" />} onClick={() => abrirEditor(detalleArticulo.data.id)}>Editar artículo</Button><Button onClick={() => { const articulo = detalleArticulo.data; setArticuloAbierto(null); setEliminar({ ruta: `/kb/articulos/${articulo.id}`, titulo: articulo.titulo }) }}>Retirar artículo</Button></> : undefined}
      >
        {detalleArticulo.isPending ? (
          <SkeletonPanel filas={3} />
        ) : detalleArticulo.isError ? (
          <ErrorState compacto mensaje="No pudimos abrir el artículo." alReintentar={() => void detalleArticulo.refetch()} />
        ) : detalleArticulo.data ? (
          <article className="space-y-5">
            <div className="rounded-lg border border-primary/15 bg-primary-soft p-4">
              <p className="mb-2 flex flex-wrap items-center gap-x-4 gap-y-2 text-xs text-muted-foreground"><span className="flex items-center gap-1.5 font-semibold text-primary-strong"><BookOpen size={16} aria-hidden="true" />{detalleArticulo.data.categoria}</span><span>Actualizado: {fechaCorta(detalleArticulo.data.actualizado_en)}</span></p>
              <p className="text-base leading-relaxed">{detalleArticulo.data.resumen}</p>
            </div>
            <section><h3 className="mb-2 flex items-center gap-2 text-sm font-semibold"><FileText size={17} className="text-primary-strong" aria-hidden="true" />Lo que necesitas saber</h3><p className="whitespace-pre-line break-words leading-relaxed">{detalleArticulo.data.cuerpo.split(/(https?:\/\/[^\s<>]+)/g).map((parte, indice) => /^https?:\/\//i.test(parte) ? <a key={indice} href={parte} target="_blank" rel="noopener noreferrer" className="text-primary-strong underline">{parte}</a> : parte)}</p></section>
            {detalleArticulo.data.pasos.length ? (
              <section><h3 className="mb-3 flex items-center gap-2 text-sm font-semibold"><ListOrdered size={17} className="text-primary-strong" aria-hidden="true" />Guía paso a paso</h3><ol className="space-y-2">
                {detalleArticulo.data.pasos.map((paso, indice) => <li key={`${indice}-${paso}`} className="flex items-start gap-3 rounded-lg border border-border bg-surface-2 p-3"><span className="flex size-7 shrink-0 items-center justify-center rounded-full bg-primary-soft text-sm font-bold text-primary-strong" aria-hidden="true">{indice + 1}</span><p className="min-w-0 pt-0.5 leading-relaxed">{paso}</p></li>)}
              </ol>
              </section>
            ) : null}
            <ReaccionesArticulo key={detalleArticulo.data.id} articulo={detalleArticulo.data} />
          </article>
        ) : null}
      </DialogModal>

      <DialogModal abierto={configurandoPin} alCerrar={() => { if (!guardandoPin) { setPinNuevo(''); setConfigurandoPin(false) } }}
        titulo="PIN de publicación" descripcion="Autoriza que un artículo reservado pueda pasar a visible para todos."
        pie={<Button cargando={guardandoPin} disabled={!/^[0-9]{4}$/.test(pinNuevo)} onClick={() => void guardarPin()}>Guardar PIN</Button>}>
        <Input etiqueta="Nuevo PIN" type="password" inputMode="numeric" autoComplete="off" maxLength={4}
          value={pinNuevo} onChange={evento => setPinNuevo(evento.target.value)} />
      </DialogModal>

      <DialogModal
        abierto={Boolean(editando)}
        alCerrar={() => { if (!guardando) setEditando(null) }}
        titulo={editando?.id ? 'Editar artículo' : 'Nuevo artículo'}
        descripcion="Organiza la información y escribe una guía fácil de seguir."
        tamano="lg"
        pie={
          <>
            <Button disabled={guardando} onClick={() => setEditando(null)}>Cancelar</Button>
            <Button
              variante="primario"
              cargando={guardando}
              disabled={!editando || editando.titulo.trim().length < 4 || editando.resumen.trim().length < 10 || editando.cuerpo.trim().length < 10 || (requierePin && !/^[0-9]{4}$/.test(editando.pin ?? ''))}
              onClick={() => void guardarArticulo()}
            >
              Guardar
            </Button>
          </>
        }
      >
        {editando ? (
          <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_minmax(0,2fr)]">
            <section className="min-w-0 space-y-4 rounded-lg border border-border bg-surface-2 p-4">
              <h3 className="flex items-center gap-2 text-sm font-semibold"><BookOpen size={17} aria-hidden="true" />Ficha del artículo</h3>
              <Select etiqueta="¿Quién puede leer este artículo?" value={editando.visibilidad ?? 'todos'} onChange={evento => setEditando({ ...editando, visibilidad: evento.target.value as 'todos' | 'equipo_ti' })} opciones={[{ valor: 'todos', etiqueta: 'Todos, incluidos los usuarios' }, { valor: 'equipo_ti', etiqueta: 'Solo técnicos TI y administradores' }]} />
              {requierePin ? <Input etiqueta="PIN de publicación" type="password" inputMode="numeric" autoComplete="off" maxLength={4}
                value={editando.pin ?? ''} onChange={evento => setEditando({ ...editando, pin: evento.target.value })} /> : null}
              <Input
                etiqueta="Título"
                maxLength={200}
                value={editando.titulo}
                error={errores.titulo}
                onChange={(evento) => setEditando({ ...editando, titulo: evento.target.value })}
              />
              <Select
                etiqueta="Categoría"
                value={editando.categoria}
                error={errores.categoria}
                onChange={(evento) => setEditando({ ...editando, categoria: evento.target.value })}
                opciones={[...new Set([...listaCategorias, editando.categoria])].filter(Boolean).map((c) => ({ valor: c, etiqueta: c }))}
              />
              <Input
                etiqueta="Resumen"
                value={editando.resumen}
                error={errores.resumen}
                onChange={(evento) => setEditando({ ...editando, resumen: evento.target.value })}
                maxLength={600}
                ayuda="Entre 10 y 600 caracteres."
              />
              <p className="text-xs text-muted-foreground">El título y el resumen aparecerán en la biblioteca. Usa la categoría para facilitar la búsqueda.</p>
            </section>
            <section className="min-w-0 space-y-4">
              <h3 className="flex items-center gap-2 text-sm font-semibold"><FileText size={17} className="text-primary-strong" aria-hidden="true" />Desarrolla tu guía</h3>
              <Textarea
                etiqueta="Contenido"
                filas={10}
                style={{ minHeight: 240 }}
                value={editando.cuerpo}
                error={errores.cuerpo}
                onChange={(evento) => setEditando({ ...editando, cuerpo: evento.target.value })}
                ayuda="Explica la solución, tutorial o recomendación. Puedes incluir enlaces completos; usa solo fuentes confiables. Mínimo 10 caracteres."
              />
              <div className="rounded-lg border border-border p-3"><p className="mb-2 flex items-center gap-2 text-xs text-muted-foreground"><ListOrdered size={16} aria-hidden="true" />Instrucciones en orden</p><Textarea etiqueta="Pasos (opcional)" filas={4} value={editando.pasos ?? ''} onChange={(evento) => setEditando({ ...editando, pasos: evento.target.value })} ayuda="Un paso por línea. Se mostrarán numerados al leer el artículo." /></div>
            </section>
          </div>
        ) : null}
      </DialogModal>
    </>
  )
}

export type { FiltrosArticulos }
export { Select }
