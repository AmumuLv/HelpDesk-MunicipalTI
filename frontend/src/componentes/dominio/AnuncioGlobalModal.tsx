import * as Dialog from '@radix-ui/react-dialog'
import { AlertTriangle, Bell, Calendar, CheckCircle2, Megaphone, ShieldCheck, User, Users, Wrench, X } from 'lucide-react'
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
  vistos_count: number
  creado_por: string
  creado_en: string
  actualizado_en: string
}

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
  }
> = {
  info: {
    etiqueta: 'Anuncio institucional',
    Icono: Megaphone,
    barra: 'border-l-blue-600',
    iconoBox: 'bg-blue-600 text-white shadow-blue-600/25',
    badge: 'border-blue-200 bg-blue-50 text-blue-700 dark:border-blue-800/60 dark:bg-blue-950/50 dark:text-blue-300',
    hero: 'from-blue-700 via-blue-800 to-slate-900',
    glow: 'bg-cyan-400/25',
    boton: 'bg-blue-600 hover:bg-blue-700 text-white',
  },
  aviso: {
    etiqueta: 'Aviso importante',
    Icono: Bell,
    barra: 'border-l-amber-500',
    iconoBox: 'bg-amber-500 text-white shadow-amber-500/25',
    badge: 'border-amber-200 bg-amber-50 text-amber-800 dark:border-amber-800/60 dark:bg-amber-950/50 dark:text-amber-300',
    hero: 'from-amber-500 via-orange-600 to-amber-800',
    glow: 'bg-yellow-300/25',
    boton: 'bg-amber-600 hover:bg-amber-700 text-white',
  },
  mantenimiento: {
    etiqueta: 'Mantenimiento programado',
    Icono: Wrench,
    barra: 'border-l-indigo-600',
    iconoBox: 'bg-indigo-600 text-white shadow-indigo-600/25',
    badge: 'border-indigo-200 bg-indigo-50 text-indigo-700 dark:border-indigo-800/60 dark:bg-indigo-950/50 dark:text-indigo-300',
    hero: 'from-indigo-600 via-blue-700 to-indigo-950',
    glow: 'bg-sky-400/25',
    boton: 'bg-indigo-600 hover:bg-indigo-700 text-white',
  },
  urgente: {
    etiqueta: 'Aviso urgente',
    Icono: AlertTriangle,
    barra: 'border-l-rose-600',
    iconoBox: 'bg-rose-600 text-white shadow-rose-600/25',
    badge: 'border-rose-200 bg-rose-50 text-rose-700 dark:border-rose-800/60 dark:bg-rose-950/50 dark:text-rose-300',
    hero: 'from-rose-600 via-red-700 to-rose-950',
    glow: 'bg-orange-400/25',
    boton: 'bg-rose-600 hover:bg-rose-700 text-white',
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
    staleTime: 60_000,
    retry: false,
  })

  const lista = (pendientes.data?.items ?? []).filter((a) => !descartados.includes(a.id))
  const actual = lista[0] ?? null

  const marcarVisto = async () => {
    if (!actual || confirmando) return
    const id = actual.id
    setConfirmando(true)
    setDescartados((prev) => [...prev, id])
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

  return (
    <Dialog.Root open onOpenChange={(open) => { if (!open) void marcarVisto() }}>
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-50 bg-slate-950/65 backdrop-blur-xs" />
        <Dialog.Content
          aria-describedby="anuncio-global-mensaje"
          className="fixed top-1/2 left-1/2 z-50 flex max-h-[90vh] w-[min(42rem,calc(100vw-2rem))] -translate-x-1/2 -translate-y-1/2 flex-col overflow-hidden rounded-3xl border border-white/15 bg-surface shadow-2xl focus:outline-none"
        >
          {/* ── Cabecera editorial a sangre completa ── */}
          <div className={`relative overflow-hidden bg-gradient-to-br ${estilo.hero} px-6 pt-5 pb-7 text-white sm:px-8 sm:pt-6 sm:pb-8`}>
            <div aria-hidden="true" className={`pointer-events-none absolute -top-20 -right-20 size-64 rounded-full blur-3xl ${estilo.glow}`} />
            <div aria-hidden="true" className="pointer-events-none absolute -bottom-16 -left-16 size-48 rounded-full bg-white/10 blur-2xl" />

            {/* Franja institucional superior */}
            <div className="relative flex items-center justify-between gap-3">
              <span className="inline-flex items-center gap-1.5 rounded-full bg-white/15 px-3 py-1 text-[11px] font-bold uppercase tracking-wider text-white/95 backdrop-blur-xs">
                <ShieldCheck size={13} aria-hidden="true" />
                <span>Comunicado oficial · {sesion.nombreInstitucion}</span>
              </span>

              <div className="flex items-center gap-2">
                {lista.length > 1 ? (
                  <span className="rounded-full bg-black/25 px-2.5 py-1 text-[11px] font-bold text-white/95">
                    1 de {lista.length}
                  </span>
                ) : null}
                <Dialog.Close asChild>
                  <button
                    type="button"
                    aria-label="Cerrar comunicado"
                    className="flex size-8 items-center justify-center rounded-full bg-white/15 text-white transition-colors hover:bg-white/25"
                  >
                    <X size={16} />
                  </button>
                </Dialog.Close>
              </div>
            </div>

            {/* Medallón + etiquetas + titular grande */}
            <div className="relative mt-6 flex flex-col gap-4 sm:flex-row sm:items-center">
              <span
                className="flex size-16 shrink-0 items-center justify-center rounded-2xl bg-white/15 text-white ring-1 ring-white/30 shadow-lg backdrop-blur-xs"
                aria-hidden="true"
              >
                <Icono size={32} strokeWidth={2.1} />
              </span>
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="inline-flex items-center rounded-full bg-white px-3 py-0.5 text-[11px] font-extrabold uppercase tracking-wide text-slate-900 shadow-xs">
                    {estilo.etiqueta}
                  </span>
                  <span className="inline-flex items-center gap-1 rounded-full bg-black/20 px-2.5 py-0.5 text-[11px] font-semibold text-white/95">
                    <Users size={11} aria-hidden="true" />
                    {etiquetaAudiencia(actual.audiencia)}
                  </span>
                </div>
                <Dialog.Title className="mt-2.5 text-2xl font-extrabold leading-tight tracking-tight text-white sm:text-3xl">
                  {actual.titulo}
                </Dialog.Title>
              </div>
            </div>
          </div>

          {/* ── Cuerpo limpio sin cajas anidadas ── */}
          <div className="overflow-y-auto px-6 py-6 sm:px-8 sm:py-7">
            <p
              id="anuncio-global-mensaje"
              className="break-words whitespace-pre-line text-base leading-relaxed text-foreground sm:text-[17px]"
            >
              {actual.mensaje}
            </p>

            {/* Firma institucional discreta */}
            <div className="mt-6 flex flex-wrap items-center gap-x-5 gap-y-2 border-t border-border/80 pt-4 text-xs text-muted-foreground">
              <span className="inline-flex items-center gap-1.5">
                <User size={13} className="text-primary-strong" aria-hidden="true" />
                <span>
                  Emitido por <strong className="font-semibold text-foreground">{actual.creado_por || 'Soporte TI'}</strong>
                </span>
              </span>
              <span className="inline-flex items-center gap-1.5">
                <Calendar size={13} className="text-primary-strong" aria-hidden="true" />
                <span>{fechaCorta(actual.creado_en)}</span>
              </span>
            </div>
          </div>

          {/* ── Pie de confirmación ── */}
          <div className="flex flex-col-reverse gap-3 border-t border-border bg-surface-2/60 px-6 py-4 sm:flex-row sm:items-center sm:justify-between sm:px-8">
            <span className="text-center text-xs text-muted-foreground sm:text-left">
              Este comunicado aparece una sola vez al ingresar.
            </span>
            <Button
              variante="primario"
              tamano="tactil"
              cargando={confirmando}
              className={`w-full rounded-xl border-0 px-6 font-bold shadow-sm sm:w-auto ${estilo.boton}`}
              icono={<CheckCircle2 size={17} aria-hidden="true" />}
              onClick={() => void marcarVisto()}
            >
              {lista.length > 1 ? 'Entendido · Ver siguiente' : 'Entendido, continuar'}
            </Button>
          </div>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  )
}
