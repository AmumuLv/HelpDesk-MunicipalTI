import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  Building2,
  Check,
  CheckCircle2,
  Clock,
  MessageCircle,
  Search,
  Send,
  ShieldCheck,
  Sparkles,
  UserRound,
  Users,
  X,
} from 'lucide-react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { useEffect, useMemo, useRef, useState } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router-dom'
import { api, ErrorPeticion } from '../../api/cliente'
import { useFotoUsuario } from '../../api/fotos'
import { useAjustesTicket, useCompaneros } from '../../api/hooks'
import { claveSolicitud } from '../../api/solicitudes'
import type { CuerpoTicket, TicketCreado } from '../../api/tipos'
import { Button } from '../../componentes/base/Button'
import { Textarea } from '../../componentes/base/Campo'
import { Avatar, ErrorState, SkeletonPanel } from '../../componentes/base/Estructura'
import { IconoTipoEquipo } from '../../componentes/dominio/IconoTipoEquipo'
import { URGENCIAS, type ClaveUrgencia } from '../../dominio/estados'
import { elementoIcono } from '../../dominio/iconos'
import { useSesion } from '../../estado/useSesion'
import { cn } from '../../lib/cn'

const SOLICITUDES = new Map([
  ['password', 'Necesito que el administrador restablezca mi contraseña. Solicito la revisión del equipo TI.'],
  ['inventario', 'Necesito que el equipo TI revise los equipos que aparecen asignados a mi cuenta.'],
  ['perfil', 'Necesito que el administrador revise mis datos en el padrón de la institución.'],
])

const ESTILOS_CATEGORIA = [
  {
    icono: 'from-amber-500 to-orange-500 text-white shadow-amber-500/25',
    glow: 'bg-amber-400/20',
    bordeHover: 'hover:border-amber-400/80',
    etiqueta: 'Software',
    pill: 'bg-amber-50 text-amber-800 border-amber-200 dark:bg-amber-950/50 dark:text-amber-300 dark:border-amber-800/60',
  },
  {
    icono: 'from-blue-600 to-indigo-600 text-white shadow-blue-600/25',
    glow: 'bg-blue-500/20',
    bordeHover: 'hover:border-blue-400/80',
    etiqueta: 'Sistemas',
    pill: 'bg-blue-50 text-blue-800 border-blue-200 dark:bg-blue-950/50 dark:text-blue-300 dark:border-blue-800/60',
  },
  {
    icono: 'from-cyan-500 to-teal-600 text-white shadow-cyan-500/25',
    glow: 'bg-cyan-400/20',
    bordeHover: 'hover:border-cyan-400/80',
    etiqueta: 'Archivos',
    pill: 'bg-cyan-50 text-cyan-800 border-cyan-200 dark:bg-cyan-950/50 dark:text-cyan-300 dark:border-cyan-800/60',
  },
  {
    icono: 'from-emerald-500 to-green-600 text-white shadow-emerald-500/25',
    glow: 'bg-emerald-400/20',
    bordeHover: 'hover:border-emerald-400/80',
    etiqueta: 'Impresión',
    pill: 'bg-emerald-50 text-emerald-800 border-emerald-200 dark:bg-emerald-950/50 dark:text-emerald-300 dark:border-emerald-800/60',
  },
  {
    icono: 'from-violet-600 to-purple-600 text-white shadow-violet-600/25',
    glow: 'bg-violet-500/20',
    bordeHover: 'hover:border-violet-400/80',
    etiqueta: 'Asistencia',
    pill: 'bg-violet-50 text-violet-800 border-violet-200 dark:bg-violet-950/50 dark:text-violet-300 dark:border-violet-800/60',
  },
  {
    icono: 'from-sky-500 to-blue-600 text-white shadow-sky-500/25',
    glow: 'bg-sky-400/20',
    bordeHover: 'hover:border-sky-400/80',
    etiqueta: 'Conexión',
    pill: 'bg-sky-50 text-sky-800 border-sky-200 dark:bg-sky-950/50 dark:text-sky-300 dark:border-sky-800/60',
  },
  {
    icono: 'from-rose-500 to-red-600 text-white shadow-rose-500/25',
    glow: 'bg-rose-500/20',
    bordeHover: 'hover:border-rose-400/80',
    etiqueta: 'Hardware',
    pill: 'bg-rose-50 text-rose-800 border-rose-200 dark:bg-rose-950/50 dark:text-rose-300 dark:border-rose-800/60',
  },
  {
    icono: 'from-slate-600 to-slate-800 text-white shadow-slate-600/25',
    glow: 'bg-slate-400/20',
    bordeHover: 'hover:border-slate-400/80',
    etiqueta: 'General',
    pill: 'bg-slate-100 text-slate-800 border-slate-200 dark:bg-slate-800 dark:text-slate-200 dark:border-slate-700',
  },
]

function frasesRapidasPara(titulo?: string): string[] {
  const t = (titulo ?? '').toLowerCase()
  if (t.includes('impresora')) return ['No imprime ningún documento.', 'Se atascó una hoja en la impresora.', 'No puedo escanear desde mi PC.']
  if (t.includes('internet') || t.includes('red')) return ['Mi computadora no tiene internet.', 'El internet está demasiado lento.', 'Se desconecta a cada momento.']
  if (t.includes('huella')) return ['El lector no reconoce mi huella.', 'El lector de huella no enciende.', 'No registra mi asistencia.']
  if (t.includes('siga') || t.includes('casita') || t.includes('servidor')) return ['No puedo ingresar al sistema.', 'El sistema se queda cargando o colgado.', 'Me aparece un mensaje de error al entrar.']
  if (t.includes('compartida')) return ['No abre la carpeta compartida de mi oficina.', 'Me pide clave o dice sin acceso a la carpeta.', 'No puedo guardar archivos en la compartida.']
  if (t.includes('office') || t.includes('programa') || t.includes('formateo')) return ['Necesito instalar o activar Office.', 'Un programa se cierra o no abre.', 'Mi PC está muy lenta y necesita revisión.']
  if (t.includes('enciende') || t.includes('equipo')) return ['Mi computadora no enciende.', 'La pantalla se queda en negro.', 'Falla el teclado o el mouse.']
  return ['Necesito ayuda con mi correo o cuenta.', 'Aparece un error en mi pantalla y no puedo continuar.', 'Necesito orientación del equipo de soporte TI.']
}

const ESTILOS_URGENCIA = [
  {
    titulo: 'Sí, puedo continuar',
    Icono: CheckCircle2,
    activo: 'border-emerald-500 bg-emerald-50/80 ring-2 ring-emerald-500/20 dark:border-emerald-500 dark:bg-emerald-950/40',
    iconoActivo: 'bg-emerald-600 text-white',
    iconoBase: 'bg-emerald-100 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300',
  },
  {
    titulo: 'Con dificultad',
    Icono: Clock,
    activo: 'border-amber-500 bg-amber-50/80 ring-2 ring-amber-500/20 dark:border-amber-500 dark:bg-amber-950/40',
    iconoActivo: 'bg-amber-500 text-white',
    iconoBase: 'bg-amber-100 text-amber-700 dark:bg-amber-950/60 dark:text-amber-300',
  },
  {
    titulo: 'No puedo trabajar',
    Icono: AlertTriangle,
    activo: 'border-rose-500 bg-rose-50/80 ring-2 ring-rose-500/20 dark:border-rose-500 dark:bg-rose-950/40',
    iconoActivo: 'bg-rose-600 text-white',
    iconoBase: 'bg-rose-100 text-rose-700 dark:bg-rose-950/60 dark:text-rose-300',
  },
]

type CompaneroConFoto = {
  id: string
  nombre: string
  iniciales?: string
  cargo?: string | null
  rol?: string | null
  tiene_foto?: boolean
}

export function Reportar() {
  const sesion = useSesion()
  const navegar = useNavigate()
  const [parametros, cambiarParametros] = useSearchParams()
  const cache = useQueryClient()
  const ajustes = useAjustesTicket()
  const companeros = useCompaneros()
  const [paso, setPaso] = useState(1)
  const [tipo, setTipo] = useState('')
  const [busquedaCategoria, setBusquedaCategoria] = useState('')
  const [descripcion, setDescripcion] = useState('')
  const [fraseActiva, setFraseActiva] = useState<string | null>(null)
  const [urgencia, setUrgencia] = useState<ClaveUrgencia | null>(null)
  const [reportePara, setReportePara] = useState<'propio' | 'companero' | 'oficina'>('propio')
  const [tipoOficina, setTipoOficina] = useState('')
  const [afectadoId, setAfectadoId] = useState('')
  const [enviando, setEnviando] = useState(false)
  const [error, setError] = useState('')
  const bloqueo = useRef(false)
  const solicitud = useRef({ firma: '', clave: '' })
  const encabezado = useRef<HTMLHeadingElement>(null)
  const tipos = useMemo(() => ajustes.data?.tipos_problema ?? [], [ajustes.data])
  const indiceElegido = tipos.findIndex((item) => item.clave === tipo)
  const tipoElegido = indiceElegido >= 0 ? tipos[indiceElegido] : undefined
  const estiloElegido = ESTILOS_CATEGORIA[(indiceElegido >= 0 ? indiceElegido : 0) % ESTILOS_CATEGORIA.length]
  const equiposOficina = useQuery({
    queryKey: ['portal-tipos-oficina', sesion.usuario?.id],
    queryFn: () => api.obtener<{ tipos: string[] }>('/portal/equipos-oficina-tipos'),
    enabled: reportePara === 'oficina',
  })
  const valido = Boolean(
    tipoElegido &&
    urgencia &&
    descripcion.trim().length >= 10 &&
    descripcion.trim().length <= 3800 &&
    (reportePara !== 'companero' || afectadoId),
  )

  useEffect(() => { document.title = 'Pedir ayuda · Mesa de Ayuda' }, [])
  const tipoEnlace = parametros.get('tipo') === 'Correo/cuenta' ? 'Otro' : parametros.get('tipo')
  const motivoSolicitud = parametros.get('solicitud')
  useEffect(() => {
    const borrador = SOLICITUDES.get(motivoSolicitud ?? '')
    if (borrador) setDescripcion((texto) => texto || borrador)
  }, [motivoSolicitud])
  useEffect(() => {
    if (tipoEnlace && tipos.some((item) => item.clave === tipoEnlace)) {
      setTipo(tipoEnlace)
      setPaso(2)
    }
  }, [tipoEnlace, tipos])
  useEffect(() => {
    encabezado.current?.focus()
    window.scrollTo({ top: 0, behavior: 'instant' })
  }, [paso])

  const seleccionarCategoria = (clave: string) => {
    if (clave !== tipo) {
      // Si el texto actual provenía solo de una frase rápida anterior, la limpiamos al cambiar de categoría.
      if (fraseActiva && descripcion.trim() === fraseActiva) {
        setDescripcion('')
      }
      setFraseActiva(null)
    }
    setTipo(clave)
    setError('')
    setPaso(2)
  }

  const volverCategorias = () => {
    setError('')
    setPaso(1)
    if (parametros.has('tipo')) {
      const siguientes = new URLSearchParams(parametros)
      siguientes.delete('tipo')
      cambiarParametros(siguientes, { replace: true })
    }
  }

  // Solo permite 1 frase rápida seleccionada a la vez; tocar de nuevo la quita fácilmente.
  const alternarFrase = (frase: string) => {
    if (fraseActiva === frase) {
      setFraseActiva(null)
      setDescripcion((actual) => actual.replace(frase, '').replace(/\s{2,}/g, ' ').trim())
      return
    }
    setDescripcion((actual) => {
      const sinAnterior = fraseActiva ? actual.replace(fraseActiva, '').trim() : actual.trim()
      return sinAnterior ? `${frase} ${sinAnterior}` : frase
    })
    setFraseActiva(frase)
  }

  const limpiarDescripcion = () => {
    setDescripcion('')
    setFraseActiva(null)
  }

  const enviar = async () => {
    if (!valido || bloqueo.current) return
    bloqueo.current = true
    setEnviando(true)
    setError('')
    let creado: TicketCreado
    try {
      const cuerpo: CuerpoTicket = {
        tipo_problema: tipo,
        descripcion: descripcion.trim(),
        urgencia: urgencia!,
        reporte_para: reportePara,
        persona: reportePara === 'companero'
          ? { es_para_mi: false, afectado_id: afectadoId }
          : { es_para_mi: true, afectado_id: sesion.usuario?.id ?? null },
        ...(reportePara === 'oficina' && tipoOficina ? { activo_no_identificado: tipoOficina } : {}),
        adjuntos: [],
      }
      creado = await api.crear<TicketCreado>('/tickets', cuerpo, {
        headers: { 'Idempotency-Key': claveSolicitud(solicitud.current, cuerpo) },
      })
    } catch (fallo) {
      setError(fallo instanceof ErrorPeticion ? fallo.message : 'No pudimos enviar tu reporte. Tus datos siguen aquí; puedes volver a intentarlo.')
      bloqueo.current = false
      setEnviando(false)
      return
    }
    void cache.invalidateQueries({ queryKey: ['tickets'] })
    void cache.invalidateQueries({ queryKey: ['mis-tickets'] })
    navegar(`/mis-tickets/${creado.ticket.id}`, { replace: true, state: { reporteRecibido: true } })
  }

  if (ajustes.isPending) return <SkeletonPanel filas={4} />
  if (ajustes.isError) return <ErrorState mensaje="No pudimos cargar las opciones de ayuda." alReintentar={() => void ajustes.refetch()} />

  const frases = frasesRapidasPara(tipoElegido?.titulo)
  const termino = busquedaCategoria.trim().toLowerCase()
  const tiposFiltrados = termino
    ? tipos.filter((item) => `${item.titulo} ${item.descripcion} ${item.clave}`.toLowerCase().includes(termino))
    : tipos
  const listaCompaneros = (companeros.data?.items ?? []) as CompaneroConFoto[]

  return (
    <div className="mx-auto w-full max-w-3xl pb-6">
      {/* ── Navegación superior + barra de progreso ── */}
      <div className="mb-4 flex items-center justify-between gap-3">
        {paso === 2 ? (
          <button
            type="button"
            disabled={enviando}
            onClick={volverCategorias}
            className="inline-flex min-h-10 items-center gap-1.5 rounded-full px-3 text-sm font-semibold text-muted-foreground transition-colors hover:bg-surface hover:text-foreground"
          >
            <ArrowLeft size={16} aria-hidden="true" />
            Cambiar problema
          </button>
        ) : (
          <Link
            to="/"
            className="inline-flex min-h-10 items-center gap-1.5 rounded-full px-3 text-sm font-semibold text-muted-foreground transition-colors hover:bg-surface hover:text-foreground"
          >
            <ArrowLeft size={16} aria-hidden="true" />
            Volver al inicio
          </Link>
        )}

        <span className="rounded-full bg-primary-soft px-3 py-1 text-xs font-bold text-primary-strong">
          Paso {paso} de 2
        </span>
      </div>

      <div className="mb-6 h-1.5 w-full overflow-hidden rounded-full bg-surface-2" aria-hidden="true">
        <div
          className="h-full rounded-full bg-gradient-to-r from-blue-600 to-cyan-500 transition-all duration-300"
          style={{ width: paso === 1 ? '50%' : '100%' }}
        />
      </div>

      <h1 ref={encabezado} tabIndex={-1} className="text-2xl font-extrabold tracking-tight text-foreground outline-none sm:text-3xl">
        {paso === 1 ? '¿Con qué necesitas ayuda?' : 'Cuéntanos qué ocurre'}
      </h1>
      <p className="mt-1.5 text-sm text-muted-foreground sm:text-base">
        {paso === 1
          ? 'Elige una tarjeta o escribe una palabra clave para encontrar tu problema al instante.'
          : 'Puedes elegir una frase rápida o escribirlo con tus propias palabras.'}
      </p>

      {paso === 1 ? (
        <div className="mt-5 space-y-5">
          {/* Buscador instantáneo estilo app moderna */}
          <div className="relative">
            <Search size={18} className="pointer-events-none absolute top-1/2 left-4 -translate-y-1/2 text-muted-foreground" aria-hidden="true" />
            <input
              type="search"
              value={busquedaCategoria}
              onChange={(e) => setBusquedaCategoria(e.target.value)}
              placeholder="Busca rápido: impresora, internet, SIGA, huella, pantalla…"
              aria-label="Buscar tipo de problema"
              className="h-12 w-full rounded-2xl border border-border/80 bg-surface pr-10 pl-11 text-sm text-foreground shadow-xs transition-all placeholder:text-muted-foreground focus:border-primary focus:ring-4 focus:ring-primary/15 focus:outline-none"
            />
            {busquedaCategoria ? (
              <button
                type="button"
                aria-label="Limpiar búsqueda"
                onClick={() => setBusquedaCategoria('')}
                className="absolute top-1/2 right-3 flex size-7 -translate-y-1/2 items-center justify-center rounded-full text-muted-foreground hover:bg-surface-2 hover:text-foreground"
              >
                <X size={15} />
              </button>
            ) : null}
          </div>

          {/* Bento interactivo de incidencias (compacto horizontal en móvil, Bento en PC) */}
          {tiposFiltrados.length > 0 ? (
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 sm:gap-3.5" role="group" aria-label="Tipo de problema">
              {tiposFiltrados.map((item) => {
                const indiceReal = tipos.findIndex((t) => t.clave === item.clave)
                const estilo = ESTILOS_CATEGORIA[(indiceReal >= 0 ? indiceReal : 0) % ESTILOS_CATEGORIA.length]
                return (
                  <button
                    key={item.clave}
                    type="button"
                    onClick={() => seleccionarCategoria(item.clave)}
                    className={cn(
                      'group relative flex flex-row items-center gap-3.5 overflow-hidden rounded-2xl border border-border/90 bg-surface p-4 text-left shadow-[0_4px_16px_rgba(15,23,42,0.06)] ring-1 ring-slate-900/[0.03] transition-all duration-200 hover:-translate-y-0.5 hover:shadow-[0_10px_28px_rgba(37,99,235,0.12)] active:scale-[0.985] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary dark:ring-white/[0.05] sm:flex-col sm:items-stretch sm:justify-between sm:gap-0 sm:rounded-3xl sm:p-5 sm:hover:-translate-y-1 sm:hover:shadow-lg',
                      estilo.bordeHover,
                    )}
                  >
                    {/* Barra de acento superior con el degradado de la categoría */}
                    <span
                      aria-hidden="true"
                      className={cn('pointer-events-none absolute inset-x-0 top-0 h-1 bg-gradient-to-r opacity-90', estilo.icono)}
                    />
                    {/* Resplandor ambiental sutil en esquina superior derecha */}
                    <span
                      aria-hidden="true"
                      className={cn(
                        'pointer-events-none absolute -top-10 -right-10 size-32 rounded-full opacity-75 blur-2xl transition-opacity duration-300 group-hover:opacity-100 sm:size-36',
                        estilo.glow,
                      )}
                    />

                    {/* Icono principal (izquierda en móvil, cabecera con etiqueta en PC) */}
                    <div className="relative flex shrink-0 items-start justify-between gap-3 sm:w-full">
                      <span
                        className={cn(
                          'flex size-12 shrink-0 items-center justify-center rounded-2xl bg-gradient-to-br shadow-md ring-2 ring-white/80 transition-transform duration-200 group-hover:scale-105 dark:ring-slate-900/60',
                          estilo.icono,
                        )}
                        aria-hidden="true"
                      >
                        {elementoIcono(item.icono)}
                      </span>
                      <span className={cn('hidden rounded-full border px-2.5 py-0.5 text-[11px] font-bold sm:inline-flex', estilo.pill)}>
                        {estilo.etiqueta}
                      </span>
                    </div>

                    {/* Título completo (nunca cortado) y descripción */}
                    <div className="relative min-w-0 flex-1 sm:mt-4">
                      <span className={cn('mb-1 inline-flex rounded-full border px-2.5 py-0.5 text-[10.5px] font-bold sm:hidden', estilo.pill)}>
                        {estilo.etiqueta}
                      </span>
                      <span className="block text-[15.5px] font-extrabold leading-snug text-foreground group-hover:text-primary-strong sm:text-base">
                        {item.clave === 'Otro' ? 'Otro problema' : item.titulo}
                      </span>
                      <span className="mt-1 block text-xs leading-relaxed text-muted-foreground sm:text-[13px]">
                        {item.descripcion}
                      </span>
                    </div>

                    {/* Flecha derecha en móvil / Pie "Elegir esta opción" en PC */}
                    <span
                      className="relative flex size-8 shrink-0 items-center justify-center rounded-full border border-primary/20 bg-primary-soft text-primary-strong shadow-2xs transition-all duration-200 group-hover:translate-x-0.5 group-hover:bg-primary group-hover:text-white sm:hidden"
                      aria-hidden="true"
                    >
                      <ArrowRight size={15} />
                    </span>

                    <div className="relative mt-4 hidden items-center justify-between border-t border-border/50 pt-3 sm:flex">
                      <span className="text-xs font-bold text-primary-strong opacity-85 transition-opacity group-hover:opacity-100">
                        Elegir esta opción
                      </span>
                      <span
                        className="flex size-7 items-center justify-center rounded-full bg-primary-soft text-primary-strong transition-transform duration-200 group-hover:translate-x-1"
                        aria-hidden="true"
                      >
                        <ArrowRight size={14} />
                      </span>
                    </div>
                  </button>
                )
              })}
            </div>
          ) : (
            <div className="flex flex-col items-center rounded-3xl border border-dashed border-border bg-surface px-6 py-8 text-center">
              <p className="text-sm font-bold text-foreground">No encontramos «{busquedaCategoria}» en la lista</p>
              <p className="mt-1 text-xs text-muted-foreground">No te preocupes, puedes reportarlo directo en «Otro problema».</p>
              <Button
                className="mt-4"
                variante="primario"
                onClick={() => {
                  const otro = tipos.find((t) => t.clave === 'Otro') ?? tipos[tipos.length - 1]
                  if (otro) seleccionarCategoria(otro.clave)
                }}
              >
                Continuar con «Otro problema»
              </Button>
            </div>
          )}

          {!tipos.length ? <ErrorState mensaje="No hay opciones de ayuda disponibles." alReintentar={() => void ajustes.refetch()} /> : null}
        </div>
      ) : (
        <form className="mt-6 flex flex-col gap-5" onSubmit={(evento) => { evento.preventDefault(); void enviar() }}>
          <fieldset disabled={enviando} className="contents">
            {/* Categoría elegida */}
            <div className="flex items-center justify-between gap-3 rounded-2xl border border-border/80 bg-surface px-4 py-3">
              <div className="flex min-w-0 items-center gap-3">
                <span className={cn('flex size-9 shrink-0 items-center justify-center rounded-xl border', estiloElegido.pill)} aria-hidden="true">
                  {elementoIcono(tipoElegido?.icono || 'message-circle')}
                </span>
                <div className="min-w-0">
                  <span className="block text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">Problema elegido</span>
                  <span className="block truncate text-sm font-bold text-foreground">{tipoElegido?.titulo}</span>
                </div>
              </div>
              <Button tamano="sm" variante="secundario" onClick={volverCategorias}>
                Cambiar
              </Button>
            </div>

            {/* 1. ¿Para quién? */}
            <section className="rounded-2xl border border-border/80 bg-surface p-5">
              <h2 className="text-sm font-bold text-foreground sm:text-base">1. ¿Para quién es la ayuda?</h2>
              <div className="mt-3 grid grid-cols-1 gap-2.5 sm:grid-cols-3" role="group" aria-label="A quién afecta el problema">
                {[
                  {
                    valor: 'propio',
                    titulo: 'Para mí',
                    detalle: 'En mi puesto',
                    Icono: UserRound,
                    iconoBase: 'bg-blue-100 text-blue-700 dark:bg-blue-950/70 dark:text-blue-300',
                    iconoActivo: 'bg-gradient-to-br from-blue-500 to-blue-600 text-white shadow-sm shadow-blue-500/30',
                    cardActivo: 'border-blue-500 bg-blue-50/70 ring-2 ring-blue-500/20 dark:border-blue-500/80 dark:bg-blue-950/35',
                    cardHover: 'hover:border-blue-300 hover:bg-blue-50/35 dark:hover:border-blue-800/70 dark:hover:bg-blue-950/20',
                    checkBg: 'bg-blue-600',
                  },
                  {
                    valor: 'companero',
                    titulo: 'Un compañero',
                    detalle: 'Otra persona',
                    Icono: Users,
                    iconoBase: 'bg-violet-100 text-violet-700 dark:bg-violet-950/70 dark:text-violet-300',
                    iconoActivo: 'bg-gradient-to-br from-violet-500 to-indigo-600 text-white shadow-sm shadow-violet-500/30',
                    cardActivo: 'border-violet-500 bg-violet-50/70 ring-2 ring-violet-500/20 dark:border-violet-500/80 dark:bg-violet-950/35',
                    cardHover: 'hover:border-violet-300 hover:bg-violet-50/35 dark:hover:border-violet-800/70 dark:hover:bg-violet-950/20',
                    checkBg: 'bg-violet-600',
                  },
                  {
                    valor: 'oficina',
                    titulo: 'La oficina',
                    detalle: 'Equipo compartido',
                    Icono: Building2,
                    iconoBase: 'bg-teal-100 text-teal-700 dark:bg-teal-950/70 dark:text-teal-300',
                    iconoActivo: 'bg-gradient-to-br from-teal-500 to-emerald-600 text-white shadow-sm shadow-teal-500/30',
                    cardActivo: 'border-teal-500 bg-teal-50/70 ring-2 ring-teal-500/20 dark:border-teal-500/80 dark:bg-teal-950/35',
                    cardHover: 'hover:border-teal-300 hover:bg-teal-50/35 dark:hover:border-teal-800/70 dark:hover:bg-teal-950/20',
                    checkBg: 'bg-teal-600',
                  },
                ].map(({ Icono, ...opcion }) => {
                  const activo = reportePara === opcion.valor
                  return (
                    <button
                      key={opcion.valor}
                      type="button"
                      aria-label={opcion.titulo}
                      aria-pressed={activo}
                      onClick={() => {
                        setReportePara(opcion.valor as typeof reportePara)
                        setAfectadoId('')
                        setTipoOficina('')
                      }}
                      className={cn(
                        'group relative flex items-center gap-3 rounded-xl border p-3.5 text-left transition-all active:scale-[0.99]',
                        activo
                          ? opcion.cardActivo
                          : cn('border-border/80 bg-surface', opcion.cardHover),
                      )}
                    >
                      <span
                        className={cn(
                          'flex size-10 shrink-0 items-center justify-center rounded-xl transition-transform duration-200 group-hover:scale-105',
                          activo ? opcion.iconoActivo : opcion.iconoBase,
                        )}
                        aria-hidden="true"
                      >
                        <Icono size={19} />
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="block text-sm font-bold text-foreground">{opcion.titulo}</span>
                        <span className="block text-xs text-muted-foreground">{opcion.detalle}</span>
                      </span>
                      {activo ? (
                        <span className={cn('flex size-5 shrink-0 items-center justify-center rounded-full text-white shadow-2xs', opcion.checkBg)} aria-hidden="true">
                          <Check size={12} strokeWidth={3} />
                        </span>
                      ) : null}
                    </button>
                  )
                })}
              </div>

              {reportePara === 'companero' ? (
                <div className="mt-4">
                  <SelectorCompaneroConFoto
                    companeros={listaCompaneros}
                    cargando={companeros.isPending}
                    valor={afectadoId}
                    alCambiar={setAfectadoId}
                  />
                </div>
              ) : null}

              {reportePara === 'oficina' ? (
                <div className="mt-4">
                  <p className="mb-2.5 text-xs text-muted-foreground">¿Qué equipo falla? Si no sabes, deja «No lo sé».</p>
                  {equiposOficina.isError ? (
                    <ErrorState compacto mensaje="No pudimos cargar los tipos de equipos. Puedes continuar sin elegir uno." alReintentar={() => void equiposOficina.refetch()} />
                  ) : null}
                  {equiposOficina.isPending ? <p role="status" className="mb-2 text-xs text-muted-foreground">Cargando opciones…</p> : null}
                  <div className="grid grid-cols-2 gap-2 sm:grid-cols-3" role="group" aria-label="Tipo de equipo de la oficina">
                    {['', ...(equiposOficina.data?.tipos ?? [])].map((nombre) => {
                      const activo = tipoOficina === nombre
                      return (
                        <button
                          type="button"
                          key={nombre}
                          aria-pressed={activo}
                          onClick={() => setTipoOficina(nombre)}
                          className={cn(
                            'flex min-h-20 min-w-0 flex-col items-center justify-center gap-1.5 rounded-xl border p-3 text-center text-xs font-bold transition-all active:scale-[0.98]',
                            activo
                              ? 'border-primary bg-primary-soft/70 text-primary-strong ring-2 ring-primary/20'
                              : 'border-border/80 hover:border-primary/40 hover:bg-surface-2/40',
                          )}
                        >
                          <span aria-hidden="true"><IconoTipoEquipo tipo={nombre || undefined} tamano={24} /></span>
                          <span className="break-words">{nombre || 'No lo sé'}</span>
                        </button>
                      )
                    })}
                  </div>
                </div>
              ) : null}
            </section>

            {/* 2. Descripción + frase rápida (máximo 1 a la vez, fácil de quitar) */}
            <section className="rounded-2xl border border-border/80 bg-surface p-5">
              <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                <h2 className="text-sm font-bold text-foreground sm:text-base">2. ¿Qué está pasando?</h2>
                <span className="inline-flex items-center gap-1 text-xs font-medium text-primary-strong">
                  <Sparkles size={12} aria-hidden="true" />
                  Elige una frase rápida (opcional)
                </span>
              </div>

              <div className="mb-3.5 flex flex-col gap-2 sm:flex-row sm:flex-wrap" role="radiogroup" aria-label="Frases rápidas sugeridas">
                {frases.map((frase) => {
                  const activa = fraseActiva === frase
                  return (
                    <button
                      key={frase}
                      type="button"
                      role="radio"
                      aria-checked={activa}
                      onClick={() => alternarFrase(frase)}
                      className={cn(
                        'inline-flex w-full items-center justify-between gap-2 rounded-xl border px-3.5 py-2.5 text-left text-xs font-semibold leading-snug transition-all active:scale-[0.99] sm:w-auto sm:justify-start sm:rounded-full sm:py-1.5',
                        activa
                          ? 'border-primary bg-primary text-white shadow-xs'
                          : 'border-border bg-surface-2/60 text-foreground hover:border-primary/50 hover:bg-primary-soft/50',
                      )}
                    >
                      <span className="flex min-w-0 items-center gap-1.5">
                        {activa ? <Check size={12} strokeWidth={3} className="shrink-0" aria-hidden="true" /> : null}
                        <span>{frase}</span>
                      </span>
                      {activa ? (
                        <span className="flex size-4 shrink-0 items-center justify-center rounded-full bg-white/20" aria-hidden="true">
                          <X size={10} strokeWidth={3} />
                        </span>
                      ) : null}
                    </button>
                  )
                })}
              </div>

              <div className="relative">
                {descripcion.trim().length > 0 ? (
                  <button
                    type="button"
                    onClick={limpiarDescripcion}
                    className="absolute top-0 right-0 inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-xs font-semibold text-muted-foreground transition-colors hover:bg-surface-2 hover:text-destructive-strong"
                  >
                    <X size={12} aria-hidden="true" />
                    Limpiar
                  </button>
                ) : null}
                <Textarea
                  etiqueta="Detalle del problema"
                  requerido
                  filas={3}
                  maxLength={3800}
                  value={descripcion}
                  onChange={(evento) => {
                    const nuevo = evento.target.value
                    setDescripcion(nuevo)
                    if (fraseActiva && !nuevo.includes(fraseActiva)) setFraseActiva(null)
                  }}
                  placeholder="Cuéntanos con tus palabras qué ocurrió (ej. «Mi pantalla se quedó en negro desde esta mañana»)."
                  ayuda={descripcion.trim().length >= 10 ? 'Perfecto, ya es claro para soporte.' : 'Escribe al menos 10 caracteres o elige una frase arriba.'}
                />
              </div>
            </section>

            {/* 3. Semáforo interactivo de urgencia */}
            <section className="rounded-2xl border border-border/80 bg-surface p-5">
              <fieldset>
                <legend className="mb-3 text-sm font-bold text-foreground sm:text-base">3. ¿Puedes seguir trabajando?</legend>
                <div className="grid gap-2.5 sm:grid-cols-3">
                  {URGENCIAS.map((opcion, indice) => {
                    const ui = ESTILOS_URGENCIA[indice] ?? ESTILOS_URGENCIA[0]
                    const IconoUrg = ui.Icono
                    const activo = urgencia === opcion.clave
                    return (
                      <label
                        key={opcion.clave}
                        className={cn(
                          'relative flex cursor-pointer items-start gap-3 rounded-xl border p-3.5 text-sm transition-all active:scale-[0.99]',
                          activo ? ui.activo : 'border-border/80 bg-surface hover:border-primary/40 hover:bg-surface-2/40',
                        )}
                      >
                        <input
                          className="sr-only"
                          type="radio"
                          name="urgencia"
                          value={opcion.clave}
                          checked={activo}
                          onChange={() => setUrgencia(opcion.clave)}
                          required
                        />
                        <span
                          className={cn('flex size-9 shrink-0 items-center justify-center rounded-xl transition-colors', activo ? ui.iconoActivo : ui.iconoBase)}
                          aria-hidden="true"
                        >
                          <IconoUrg size={18} />
                        </span>
                        <span className="min-w-0 flex-1">
                          <span className="block font-bold text-foreground">{ui.titulo}</span>
                          <span className="mt-0.5 block text-xs leading-snug text-muted-foreground">{opcion.descripcion}</span>
                        </span>
                      </label>
                    )
                  })}
                </div>
              </fieldset>
            </section>

            <p className="flex items-center gap-2 px-1 text-xs text-muted-foreground sm:text-sm">
              <MessageCircle size={16} className="shrink-0 text-primary-strong" aria-hidden="true" />
              Después de enviar podrás chatear, mandar fotos o grabar un audio directo al técnico.
            </p>
          </fieldset>

          {error ? (
            <div role="alert" className="rounded-xl border border-destructive-borde bg-destructive-soft p-4 text-sm text-destructive-strong">
              {error}
              <Link to="/mis-tickets" className="mt-2 block font-semibold underline">
                Ver mis reportes antes de volver a enviar
              </Link>
            </div>
          ) : null}

          <div className="rounded-2xl border border-border/80 bg-surface p-3 shadow-xs">
            <Button
              type="submit"
              variante="primario"
              tamano="tactil"
              anchoCompleto
              icono={<Send size={19} />}
              className="min-h-14 rounded-xl text-base font-bold"
              cargando={enviando}
              disabled={!valido}
            >
              Enviar a soporte
            </Button>
            {!valido && !enviando ? (
              <p role="status" className="mt-2 text-center text-xs text-muted-foreground">
                {descripcion.trim().length < 10
                  ? 'Elige una frase rápida o escribe qué ocurre (mínimo 10 caracteres).'
                  : !urgencia
                    ? 'Elige si puedes seguir trabajando.'
                    : 'Elige a la persona que necesita ayuda.'}
              </p>
            ) : (
              <p className="mt-2 flex items-center justify-center gap-1.5 text-xs font-medium text-emerald-700 dark:text-emerald-400">
                <ShieldCheck size={13} aria-hidden="true" />
                Todo listo · Tu reporte llegará de inmediato al equipo TI
              </p>
            )}
          </div>
        </form>
      )}
    </div>
  )
}

function SelectorCompaneroConFoto({
  companeros,
  cargando,
  valor,
  alCambiar,
}: {
  companeros: CompaneroConFoto[]
  cargando: boolean
  valor: string
  alCambiar: (id: string) => void
}) {
  const [filtro, setFiltro] = useState('')
  const elegido = companeros.find((c) => c.id === valor)
  const filtrados = filtro.trim()
    ? companeros.filter((c) => `${c.nombre} ${c.cargo ?? ''}`.toLowerCase().includes(filtro.trim().toLowerCase()))
    : companeros

  return (
    <div className="space-y-2.5">
      <div className="flex items-center justify-between gap-2">
        <span className="text-sm font-bold text-foreground">
          ¿Qué compañero necesita ayuda? <span className="text-destructive">*</span>
        </span>
        {elegido ? (
          <button
            type="button"
            onClick={() => alCambiar('')}
            className="inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-xs font-semibold text-muted-foreground hover:bg-surface-2 hover:text-foreground"
          >
            <X size={12} aria-hidden="true" />
            Cambiar
          </button>
        ) : null}
      </div>

      {cargando ? (
        <p role="status" className="text-xs text-muted-foreground">Cargando compañeros de tu oficina…</p>
      ) : companeros.length === 0 ? (
        <p className="rounded-xl border border-border/80 bg-surface-2/40 px-3.5 py-3 text-xs text-muted-foreground">
          No hay otros compañeros registrados en tu oficina.
        </p>
      ) : elegido ? (
        <FilaCompanero persona={elegido} seleccionado alElegir={() => alCambiar('')} />
      ) : (
        <div className="space-y-2">
          {companeros.length > 5 ? (
            <div className="relative">
              <Search size={15} className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-muted-foreground" aria-hidden="true" />
              <input
                type="search"
                value={filtro}
                onChange={(e) => setFiltro(e.target.value)}
                placeholder="Buscar compañero por nombre…"
                className="h-10 w-full rounded-xl border border-border bg-surface pr-3 pl-9 text-xs text-foreground placeholder:text-muted-foreground focus:border-primary focus:ring-2 focus:ring-primary/15 focus:outline-none"
              />
            </div>
          ) : null}

          <div className="grid max-h-60 grid-cols-1 gap-2 overflow-y-auto pr-0.5 sm:grid-cols-2">
            {filtrados.map((persona) => (
              <FilaCompanero
                key={persona.id}
                persona={persona}
                seleccionado={false}
                alElegir={() => {
                  alCambiar(persona.id)
                  setFiltro('')
                }}
              />
            ))}
            {filtrados.length === 0 ? (
              <p className="col-span-full py-3 text-center text-xs text-muted-foreground">
                No se encontró a «{filtro}».
              </p>
            ) : null}
          </div>
        </div>
      )}
    </div>
  )
}

function FilaCompanero({
  persona,
  seleccionado,
  alElegir,
}: {
  persona: CompaneroConFoto
  seleccionado: boolean
  alElegir: () => void
}) {
  const foto = useFotoUsuario(persona.id, Boolean(persona.tiene_foto))

  return (
    <button
      type="button"
      onClick={alElegir}
      className={cn(
        'flex w-full items-center gap-3 rounded-xl border p-2.5 text-left transition-all active:scale-[0.99]',
        seleccionado
          ? 'border-primary bg-primary-soft/70 ring-2 ring-primary/20'
          : 'border-border/80 bg-surface hover:border-primary/45 hover:bg-surface-2/40',
      )}
    >
      <Avatar nombre={persona.nombre} foto={foto} tamano="md" />
      <div className="min-w-0 flex-1">
        <p className="truncate text-sm font-bold text-foreground">{persona.nombre}</p>
        {persona.cargo ? (
          <p className="truncate text-xs text-muted-foreground">{persona.cargo}</p>
        ) : null}
      </div>
      {seleccionado ? (
        <span className="flex size-5 shrink-0 items-center justify-center rounded-full bg-primary text-white" aria-hidden="true">
          <Check size={12} strokeWidth={3} />
        </span>
      ) : null}
    </button>
  )
}
