import * as Dialog from '@radix-ui/react-dialog'
import { AlertTriangle, Bell, Calendar, CheckCircle2, ChevronRight, Megaphone, User, Users, Wrench, X } from 'lucide-react'
import type { LucideIcon } from 'lucide-react'
import { useState } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'

import { api } from '../../api/cliente'
import { fechaCorta } from '../../dominio/formato'
import { useSesion } from '../../estado/useSesion'
import { Button } from '../base/Button'

export type AnuncioGlobal = {
  id: string
  titulo: string
  mensaje: string
  tipo: 'info' | 'aviso' | 'mantenimiento' | 'urgente'
  audiencia: 'todos' | 'usuarios' | 'equipo_ti' | 'administradores'
  activo: boolean
  visible_desde?: string | null
  visible_hasta?: string | null
  vigencia_estado?: 'vigente' | 'programado' | 'vencido' | 'pausado'
  vistos_count: number
  creado_por: string
  creado_por_rol?: string
  creado_por_cargo?: string
  creado_en: string
  actualizado_en: string
}

// eslint-disable-next-line react-refresh/only-export-components
export const ESTILOS_ANUNCIO: Record<
  AnuncioGlobal['tipo'],
  {
    etiqueta: string
    Icono: LucideIcon
    barra: string
    iconoBox: string
    badge: string
    hero: string
    glow: string
    boton: string
    mensajeBorde: string
    mensajeFondo: string
    acentoTexto: string
  }
> = {
  info: {
    etiqueta: 'Anuncio institucional',
    Icono: Megaphone,
    barra: 'border-l-blue-600',
    iconoBox: 'bg-blue-600 text-white shadow-blue-600/25',
    badge: 'border-blue-200 bg-blue-50 text-blue-700 dark:border-blue-800/60 dark:bg-blue-950/50 dark:text-blue-300',
    hero: 'from-[#0b1f44] via-[#13387a] to-[#1d4ed8]',
    glow: 'bg-cyan-400/25',
    boton: 'bg-blue-600 hover:bg-blue-700 text-white shadow-blue-600/25',
    mensajeBorde: 'border-l-blue-600 border-blue-200/70 dark:border-blue-900/60',
    mensajeFondo: 'bg-blue-50/55 dark:bg-blue-950/25',
    acentoTexto: 'text-blue-600 dark:text-blue-400',
  },
  aviso: {
    etiqueta: 'Aviso importante',
    Icono: Bell,
    barra: 'border-l-amber-500',
    iconoBox: 'bg-amber-500 text-white shadow-amber-500/25',
    badge: 'border-amber-200 bg-amber-50 text-amber-800 dark:border-amber-800/60 dark:bg-amber-950/50 dark:text-amber-300',
    hero: 'from-[#78350f] via-[#b45309] to-[#ea580c]',
    glow: 'bg-amber-300/30',
    boton: 'bg-amber-600 hover:bg-amber-700 text-white shadow-amber-600/25',
    mensajeBorde: 'border-l-amber-500 border-amber-200/80 dark:border-amber-900/60',
    mensajeFondo: 'bg-amber-50/60 dark:bg-amber-950/25',
    acentoTexto: 'text-amber-600 dark:text-amber-400',
  },
  mantenimiento: {
    etiqueta: 'Mantenimiento programado',
    Icono: Wrench,
    barra: 'border-l-indigo-600',
    iconoBox: 'bg-indigo-600 text-white shadow-indigo-600/25',
    badge: 'border-indigo-200 bg-indigo-50 text-indigo-700 dark:border-indigo-800/60 dark:bg-indigo-950/50 dark:text-indigo-300',
    hero: 'from-[#1e1b4b] via-[#3730a3] to-[#2563eb]',
    glow: 'bg-sky-400/25',
    boton: 'bg-indigo-600 hover:bg-indigo-700 text-white shadow-indigo-600/25',
    mensajeBorde: 'border-l-indigo-600 border-indigo-200/75 dark:border-indigo-900/60',
    mensajeFondo: 'bg-indigo-50/55 dark:bg-indigo-950/25',
    acentoTexto: 'text-indigo-600 dark:text-indigo-400',
  },
  urgente: {
    etiqueta: 'Aviso urgente',
    Icono: AlertTriangle,
    barra: 'border-l-rose-600',
    iconoBox: 'bg-rose-600 text-white shadow-rose-600/25',
    badge: 'border-rose-200 bg-rose-50 text-rose-700 dark:border-rose-800/60 dark:bg-rose-950/50 dark:text-rose-300',
    hero: 'from-[#4c0519] via-[#9f1239] to-[#e11d48]',
    glow: 'bg-orange-400/25',
    boton: 'bg-rose-600 hover:bg-rose-700 text-white shadow-rose-600/25',
    mensajeBorde: 'border-l-rose-600 border-rose-200/75 dark:border-rose-900/60',
    mensajeFondo: 'bg-rose-50/55 dark:bg-rose-950/25',
    acentoTexto: 'text-rose-600 dark:text-rose-400',
  },
}

function etiquetaAudiencia(audiencia: AnuncioGlobal['audiencia']): string {
  if (audiencia === 'usuarios') return 'Solo usuarios'
  if (audiencia === 'equipo_ti') return 'Solo equipo TI'
  if (audiencia === 'administradores') return 'Solo administradores'
  return 'Para todos'
}

export function AnuncioGlobalModal() {
  const sesion = useSesion()
  const consultas = useQueryClient()
  const [descartados, setDescartados] = useState<string[]>([])
  const [confirmando, setConfirmando] = useState(false)

  const pendientes = useQuery({
    queryKey: ['kb-anuncios-pendientes', sesion.usuario?.id],
    queryFn: () => api.obtener<{ items: AnuncioGlobal[] }>('/kb/anuncios/pendientes'),
    enabled: Boolean(sesion.usuario?.id),
    staleTime: 10_000,
    refetchInterval: 30_000,
    refetchOnWindowFocus: true,
    retry: false,
  })

  const todosPendientes = pendientes.data?.items ?? []
  const claveAnuncio = (a: AnuncioGlobal) => `${a.id}:${a.actualizado_en}`
  const lista = todosPendientes.filter((a) => !descartados.includes(claveAnuncio(a)))
  const actual = lista[0] ?? null

  const marcarVisto = async () => {
    if (!actual || confirmando) return
    const id = actual.id
    const clave = claveAnuncio(actual)
    setConfirmando(true)
    setDescartados((prev) => [...prev, clave])
    try {
      await api.crear(`/kb/anuncios/${encodeURIComponent(id)}/visto`, {})
      void consultas.invalidateQueries({ queryKey: ['kb-anuncios-pendientes'] })
      void consultas.invalidateQueries({ queryKey: ['kb-anuncios'] })
    } catch {
      // Si falla la red, igual se oculta en esta sesión para no bloquear al usuario.
    } finally {
      setConfirmando(false)
    }
  }

  if (!actual) return null

  const estilo = ESTILOS_ANUNCIO[actual.tipo] ?? ESTILOS_ANUNCIO.info
  const Icono = estilo.Icono
  const totalEnCola = Math.max(todosPendientes.length, lista.length)
  const indiceActual = Math.min(totalEnCola, totalEnCola - lista.length + 1)

  return (
    <Dialog.Root open onOpenChange={(open) => { if (!open) void marcarVisto() }}>
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-50 bg-slate-950/70 backdrop-blur-sm" />
        <Dialog.Content
          aria-describedby="anuncio-global-mensaje"
          className="fixed top-1/2 left-1/2 z-50 flex max-h-[90dvh] w-[min(36rem,calc(100vw-1.5rem))] -translate-x-1/2 -translate-y-1/2 flex-col overflow-hidden rounded-[26px] border border-white/15 bg-surface shadow-[0_28px_70px_rgba(2,6,23,0.45)] focus:outline-none"
        >
          {/* ── Cabecera institucional compacta y elegante ── */}
          <div className={`relative overflow-hidden bg-gradient-to-br ${estilo.hero} px-5 pt-4 pb-5 text-white sm:px-7 sm:pt-5 sm:pb-6`}>
            <div aria-hidden="true" className={`pointer-events-none absolute -top-20 -right-16 size-56 rounded-full blur-3xl ${estilo.glow}`} />
            <div aria-hidden="true" className="pointer-events-none absolute -bottom-20 -left-16 size-44 rounded-full bg-white/10 blur-2xl" />

            {/* Franja institucional con escudo */}
            <div className="relative flex items-center justify-between gap-2.5">
              <div className="flex min-w-0 items-center gap-2.5">
                <span className="flex size-8 shrink-0 items-center justify-center rounded-xl bg-white/95 p-1 shadow-sm ring-1 ring-white/40">
                  <img src="/identidad/escudo-casma.png" alt="" className="size-full object-contain" />
                </span>
                <div className="min-w-0 leading-tight">
                  <p className="text-[10px] font-bold uppercase tracking-[0.12em] text-white/75">
                    Comunicado oficial · OTIC
                  </p>
                  <p className="truncate text-xs font-semibold text-white">
                    {sesion.nombreInstitucion}
                  </p>
                </div>
              </div>

              <div className="flex shrink-0 items-center gap-1.5">
                {totalEnCola > 1 ? (
                  <span className="inline-flex items-center whitespace-nowrap rounded-full border border-white/20 bg-black/25 px-2.5 py-1 text-[11px] font-bold tabular-nums text-white/95 backdrop-blur-xs">
                    {indiceActual} / {totalEnCola}
                  </span>
                ) : null}
                <Dialog.Close asChild>
                  <button
                    type="button"
                    aria-label="Cerrar comunicado"
                    className="flex size-8 shrink-0 items-center justify-center rounded-full border border-white/15 bg-white/10 text-white transition-colors hover:bg-white/25"
                  >
                    <X size={16} />
                  </button>
                </Dialog.Close>
              </div>
            </div>

            {/* Bloque principal: icono + etiquetas + título */}
            <div className="relative mt-4 flex items-start gap-3.5 sm:mt-5 sm:items-center sm:gap-4">
              <span
                className="flex size-12 shrink-0 items-center justify-center rounded-2xl bg-white/15 text-white shadow-lg ring-1 ring-white/30 backdrop-blur-xs sm:size-14"
                aria-hidden="true"
              >
                <Icono size={24} strokeWidth={2.1} className="sm:size-7" />
              </span>
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="inline-flex items-center rounded-full bg-white px-2.5 py-0.5 text-[10.5px] font-extrabold uppercase tracking-wide text-slate-900 shadow-xs">
                    {estilo.etiqueta}
                  </span>
                  <span className="inline-flex items-center gap-1 rounded-full border border-white/15 bg-black/20 px-2.5 py-0.5 text-[10.5px] font-semibold text-white/95">
                    <Users size={11} aria-hidden="true" />
                    {etiquetaAudiencia(actual.audiencia)}
                  </span>
                </div>
                <Dialog.Title className="mt-2 break-words text-xl font-extrabold leading-snug tracking-tight text-white sm:text-2xl">
                  {actual.titulo}
                </Dialog.Title>
              </div>
            </div>

            {/* Indicador visual de pasos si hay varios comunicados */}
            {totalEnCola > 1 ? (
              <div className="relative mt-4 flex gap-1.5" aria-hidden="true">
                {Array.from({ length: totalEnCola }).map((_, idx) => (
                  <span
                    key={idx}
                    className={`h-1 flex-1 rounded-full transition-all ${
                      idx < indiceActual ? 'bg-white' : 'bg-white/25'
                    }`}
                  />
                ))}
              </div>
            ) : null}
          </div>

          {/* ── Cuerpo con tarjeta de mensaje limpia y firma institucional ── */}
          <div className="flex-1 overflow-y-auto px-5 py-5 sm:px-7 sm:py-6">
            <div className={`rounded-2xl border border-l-4 p-4 sm:p-5 ${estilo.mensajeBorde} ${estilo.mensajeFondo}`}>
              <p
                id="anuncio-global-mensaje"
                className="break-words whitespace-pre-line text-[15px] leading-relaxed text-foreground sm:text-base [overflow-wrap:anywhere]"
              >
                {actual.mensaje}
              </p>
            </div>

            {/* Firma institucional */}
            <div className="mt-4 flex flex-wrap items-center justify-between gap-2 px-1 text-xs text-muted-foreground">
              <span className="inline-flex flex-wrap items-center gap-1.5">
                <span className={`flex size-6 shrink-0 items-center justify-center rounded-full bg-surface-2 ${estilo.acentoTexto}`}>
                  <User size={12} aria-hidden="true" />
                </span>
                <span>
                  Emitido por <strong className="font-semibold text-foreground">{actual.creado_por || 'Soporte TI'}</strong>
                </span>
                {actual.creado_por_cargo ? (
                  <span
                    className={`inline-flex items-center rounded-full px-2 py-0.5 text-[10.5px] font-bold ${
                      actual.creado_por_rol === 'administrador'
                        ? 'bg-amber-100 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300'
                        : 'bg-blue-100 text-blue-700 dark:bg-blue-950/60 dark:text-blue-300'
                    }`}
                  >
                    {actual.creado_por_cargo}
                  </span>
                ) : null}
              </span>
              <span className="inline-flex items-center gap-1.5 rounded-full bg-surface-2 px-2.5 py-1 text-[11px] font-medium text-muted-foreground">
                <Calendar size={12} className={estilo.acentoTexto} aria-hidden="true" />
                <span>{fechaCorta(actual.creado_en)}</span>
              </span>
            </div>
          </div>

          {/* ── Pie de confirmación ── */}
          <div className="flex flex-col gap-2.5 border-t border-border/80 bg-surface-2/60 px-5 py-4 sm:flex-row sm:items-center sm:justify-between sm:px-7">
            <span className="order-2 text-center text-[11.5px] text-muted-foreground sm:order-1 sm:text-left">
              Este comunicado aparece una sola vez al ingresar.
            </span>
            <Button
              variante="primario"
              tamano="tactil"
              cargando={confirmando}
              className={`order-1 w-full rounded-xl border-0 px-5 font-bold shadow-md transition-transform active:scale-[0.99] sm:order-2 sm:w-auto ${estilo.boton}`}
              icono={lista.length > 1 ? <ChevronRight size={17} aria-hidden="true" /> : <CheckCircle2 size={17} aria-hidden="true" />}
              onClick={() => void marcarVisto()}
            >
              {lista.length > 1 ? `Entendido · Ver siguiente (${indiceActual}/${totalEnCola})` : 'Entendido, continuar'}
            </Button>
          </div>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  )
}
