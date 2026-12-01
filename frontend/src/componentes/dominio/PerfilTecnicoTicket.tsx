import { useEffect, useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import {
  BadgeCheck,
  Building2,
  CheckCircle2,
  ChevronRight,
  Crown,
  Headphones,
  MessageCircle,
  ShieldCheck,
  Star,
  Wrench,
} from 'lucide-react'
import { api } from '../../api/cliente'
import { DialogModal } from '../base/Sobreposiciones'
import { Avatar, ErrorState, SkeletonPanel } from '../base/Estructura'
import { Button } from '../base/Button'
import { numero } from '../../dominio/formato'

type PerfilTecnico = {
  nombre: string
  rol?: 'administrador' | 'tecnico'
  administrador_principal?: boolean
  cargo: string
  oficina?: string | null
  especialidades: string[]
  disponibilidad?: string
  tickets_resueltos?: number
  calificacion_promedio?: number | null
  total_calificaciones?: number
}

type TecnicoTicket = {
  ticketId: string
  tecnicoId: string
  nombre: string
  tieneFoto?: boolean
  cerrado?: boolean
}

function useFotoTecnicoTicket({ ticketId, tecnicoId, tieneFoto }: TecnicoTicket) {
  const [foto, setFoto] = useState<string | null>(null)
  const archivo = useQuery({
    queryKey: ['perfil-tecnico-ticket', ticketId, tecnicoId, 'foto'],
    queryFn: () => api.archivo(`/tickets/${ticketId}/tecnico-foto`, { cache: 'no-store' }),
    enabled: Boolean(tieneFoto),
    retry: false,
  })
  useEffect(() => {
    if (!tieneFoto || !archivo.data) { setFoto(null); return }
    const url = URL.createObjectURL(archivo.data)
    setFoto(url)
    return () => URL.revokeObjectURL(url)
  }, [archivo.data, tieneFoto])
  return foto
}

export function AvatarTecnicoDeTicket(datos: TecnicoTicket) {
  return <Avatar nombre={datos.nombre} foto={useFotoTecnicoTicket(datos)} tamano="sm" />
}

/** Tarjeta en vivo mientras aún no se asigna un técnico al reporte. */
export function EsperandoTecnicoCard() {
  return (
    <div className="flex items-center gap-4 rounded-2xl border border-blue-200/70 bg-gradient-to-r from-blue-50/70 via-surface to-surface p-4 shadow-xs dark:border-blue-900/50 dark:from-blue-950/35">
      <div className="relative flex size-13 shrink-0 items-center justify-center">
        <span className="absolute inset-0 animate-ping rounded-full bg-blue-500/20" aria-hidden="true" />
        <span className="relative flex size-12 items-center justify-center rounded-2xl bg-gradient-to-br from-blue-600 to-cyan-500 text-white shadow-sm" aria-hidden="true">
          <Headphones size={22} />
        </span>
      </div>
      <div className="min-w-0 flex-1">
        <div className="flex items-center gap-2">
          <span className="inline-flex items-center gap-1.5 rounded-full bg-blue-100/90 px-2.5 py-0.5 text-[11px] font-bold text-blue-800 dark:bg-blue-950/70 dark:text-blue-300">
            <span className="size-1.5 rounded-full bg-blue-600 dark:bg-blue-400" aria-hidden="true" />
            En cola de atención
          </span>
        </div>
        <p className="mt-1 text-sm font-bold text-foreground">Asignando un especialista TI…</p>
        <p className="mt-0.5 text-xs text-muted-foreground">
          Pronto verás aquí al técnico asignado a tu reporte.
        </p>
      </div>
    </div>
  )
}

export function PerfilTecnicoTicket(datos: TecnicoTicket) {
  const { ticketId, tecnicoId, nombre, cerrado } = datos
  const [abierto, setAbierto] = useState(false)
  const foto = useFotoTecnicoTicket(datos)
  const perfil = useQuery({
    queryKey: ['perfil-tecnico-ticket', ticketId, tecnicoId],
    queryFn: () => api.obtener<PerfilTecnico>(`/tickets/${ticketId}/tecnico-perfil`),
    staleTime: 60_000,
    retry: false,
  })

  const info = perfil.data
  const esAdmin = info?.rol === 'administrador'
  const esPrincipal = info?.administrador_principal === true
  const IconoRol = esPrincipal ? Crown : esAdmin ? ShieldCheck : Wrench
  const etiquetaRol = esPrincipal ? 'Administrador principal' : esAdmin ? 'Administrador TI' : 'Técnico TI'
  const badgeRolClase = esAdmin
    ? 'border-amber-200 bg-amber-50 text-amber-800 dark:border-amber-800/60 dark:bg-amber-950/50 dark:text-amber-300'
    : 'border-cyan-200 bg-cyan-50 text-cyan-800 dark:border-cyan-800/60 dark:bg-cyan-950/50 dark:text-cyan-300'

  const resueltos = info?.tickets_resueltos ?? 0
  const rating = info?.calificacion_promedio ?? null
  const totalRatings = info?.total_calificaciones ?? 0

  return (
    <>
      {/* ── Tarjeta estilo Rappi / Uber: presentación clara y confiable del técnico ── */}
      <button
        type="button"
        onClick={() => setAbierto(true)}
        aria-label={`Ver perfil de ${nombre}`}
        className="group w-full overflow-hidden rounded-2xl border border-blue-200/80 bg-surface text-left shadow-sm transition-all hover:border-primary/60 hover:shadow-md active:scale-[0.995] dark:border-blue-900/60"
      >
        {/* Franja superior discreta de estado en vivo */}
        <div className="flex items-center justify-between gap-2 bg-gradient-to-r from-[#0b1d3a] via-[#133268] to-[#1d4ed8] px-3.5 py-2 text-white sm:px-4">
          <span className="inline-flex min-w-0 items-center gap-2 text-xs font-bold">
            <span
              className={`size-2 shrink-0 rounded-full ${cerrado ? 'bg-slate-300' : 'animate-pulse bg-emerald-400'}`}
              aria-hidden="true"
            />
            <span className="truncate">{cerrado ? 'Especialista que te atendió' : 'Especialista · En atención'}</span>
          </span>
          <span className="inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded-full bg-white/15 px-2.5 py-0.5 text-[11px] font-semibold text-blue-50">
            Ver perfil
            <ChevronRight size={13} className="shrink-0 transition-transform group-hover:translate-x-0.5" aria-hidden="true" />
          </span>
        </div>

        {/* Cuerpo: foto + identidad + cargo */}
        <div className="p-3.5 sm:p-4">
          <div className="flex items-center gap-3">
            <div className="relative shrink-0">
              <div className="rounded-full ring-3 ring-primary/20">
                <Avatar nombre={info?.nombre || nombre} foto={foto} tamano="lg" />
              </div>
              <span
                className="absolute right-0 bottom-0 flex size-5 items-center justify-center rounded-full bg-emerald-500 text-white ring-2 ring-surface"
                aria-hidden="true"
              >
                <BadgeCheck size={13} strokeWidth={2.6} />
              </span>
            </div>

            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-center gap-1.5">
                <span className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[11px] font-bold sm:px-2.5 ${badgeRolClase}`}>
                  <IconoRol size={11} className="shrink-0" aria-hidden="true" />
                  {etiquetaRol}
                </span>
                <span className="text-[11px] font-medium text-emerald-700 dark:text-emerald-400">
                  Verificado TI
                </span>
              </div>

              <p className="mt-1 truncate text-base font-extrabold tracking-tight text-foreground group-hover:text-primary-strong sm:text-lg">
                {info?.nombre || nombre}
              </p>
              {info?.cargo ? (
                <p className="truncate text-xs text-muted-foreground">{info.cargo}</p>
              ) : null}
            </div>
          </div>

          {/* Métricas tipo Rappi: calificación + casos resueltos */}
          <div className="mt-3.5 grid grid-cols-2 gap-2 border-t border-border/70 pt-3 sm:mt-4 sm:gap-2.5 sm:pt-3.5">
            <div className="flex min-w-0 items-center gap-2 rounded-xl bg-amber-50/70 px-2.5 py-2 dark:bg-amber-950/35 sm:gap-2.5 sm:px-3">
              <span className="flex size-8 shrink-0 items-center justify-center rounded-lg bg-amber-100 text-amber-600 dark:bg-amber-900/60 dark:text-amber-300" aria-hidden="true">
                <Star size={16} className="fill-amber-400 text-amber-500" />
              </span>
              <div className="min-w-0">
                <p className="text-sm font-extrabold leading-tight text-foreground">
                  {rating !== null ? `${rating.toFixed(1)} / 5` : 'Sin calificar'}
                </p>
                <p className="truncate text-[11px] text-muted-foreground">
                  {totalRatings > 0
                    ? `${numero(totalRatings)} ${totalRatings === 1 ? 'calificación' : 'calificaciones'}`
                    : 'Calificación'}
                </p>
              </div>
            </div>

            <div className="flex min-w-0 items-center gap-2 rounded-xl bg-emerald-50/70 px-2.5 py-2 dark:bg-emerald-950/35 sm:gap-2.5 sm:px-3">
              <span className="flex size-8 shrink-0 items-center justify-center rounded-lg bg-emerald-100 text-emerald-700 dark:bg-emerald-900/60 dark:text-emerald-300" aria-hidden="true">
                <CheckCircle2 size={16} />
              </span>
              <div className="min-w-0">
                <p className="text-sm font-extrabold leading-tight text-foreground">
                  {numero(resueltos)}
                </p>
                <p className="truncate text-[11px] text-muted-foreground">
                  {resueltos === 1 ? 'Caso resuelto' : 'Casos resueltos'}
                </p>
              </div>
            </div>
          </div>
        </div>
      </button>

      {/* ── Modal completo del perfil del técnico ── */}
      <DialogModal
        abierto={abierto}
        alCerrar={() => setAbierto(false)}
        titulo="Tu especialista de soporte"
        descripcion="Perfil verificado del equipo TI municipal."
        tamano="sm"
      >
        {perfil.isPending ? (
          <SkeletonPanel filas={3} />
        ) : perfil.isError ? (
          <ErrorState compacto mensaje="No pudimos cargar el perfil del técnico." alReintentar={() => void perfil.refetch()} />
        ) : info ? (
          <div className="flex flex-col gap-4">
            {/* Tarjeta de identidad con cabecera azul institucional */}
            <div className="overflow-hidden rounded-2xl border border-border/80 bg-surface">
              <div className="h-16 bg-gradient-to-r from-[#0b1d3a] via-[#133268] to-[#1d4ed8]" aria-hidden="true" />
              <div className="-mt-9 flex flex-col items-center px-5 pb-5 text-center">
                <div className="relative">
                  <div className="rounded-full bg-surface p-1 shadow-md">
                    <Avatar nombre={info.nombre} foto={foto} tamano="lg" />
                  </div>
                  <span className="absolute right-0.5 bottom-0.5 flex size-6 items-center justify-center rounded-full bg-emerald-500 text-white ring-2 ring-surface" aria-hidden="true">
                    <BadgeCheck size={14} />
                  </span>
                </div>

                <span className={`mt-3 inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-xs font-bold ${badgeRolClase}`}>
                  <IconoRol size={12} aria-hidden="true" />
                  {etiquetaRol}
                </span>
                <h3 className="mt-1.5 break-words text-xl font-extrabold tracking-tight text-foreground">
                  {info.nombre}
                </h3>
                <p className="mt-0.5 text-sm text-muted-foreground">{info.cargo}</p>

                <div className="mt-4 grid w-full grid-cols-2 gap-2.5">
                  <div className="rounded-xl border border-amber-200/80 bg-amber-50/70 p-3 dark:border-amber-800/50 dark:bg-amber-950/35">
                    <p className="inline-flex items-center justify-center gap-1 text-lg font-extrabold text-amber-800 dark:text-amber-300">
                      <Star size={16} className="fill-amber-400 text-amber-500" aria-hidden="true" />
                      {rating !== null ? rating.toFixed(1) : '—'}
                    </p>
                    <p className="mt-0.5 text-[11px] font-semibold text-amber-900/80 dark:text-amber-200/80">
                      {totalRatings > 0
                        ? `${numero(totalRatings)} ${totalRatings === 1 ? 'calificación' : 'calificaciones'}`
                        : 'Sin calificaciones'}
                    </p>
                  </div>

                  <div className="rounded-xl border border-emerald-200/80 bg-emerald-50/70 p-3 dark:border-emerald-800/50 dark:bg-emerald-950/35">
                    <p className="inline-flex items-center justify-center gap-1 text-lg font-extrabold text-emerald-700 dark:text-emerald-300">
                      <CheckCircle2 size={16} aria-hidden="true" />
                      {numero(resueltos)}
                    </p>
                    <p className="mt-0.5 text-[11px] font-semibold text-emerald-900/80 dark:text-emerald-200/80">
                      {resueltos === 1 ? 'Incidencia resuelta' : 'Incidencias resueltas'}
                    </p>
                  </div>
                </div>
              </div>
            </div>

            {info.oficina ? (
              <div className="flex items-center gap-3 rounded-xl border border-border bg-surface-2/40 p-3">
                <span className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-blue-100 text-blue-700 dark:bg-blue-900/50 dark:text-blue-300" aria-hidden="true">
                  <Building2 size={17} />
                </span>
                <div className="min-w-0">
                  <p className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground">Área asignada</p>
                  <p className="break-words text-sm font-semibold text-foreground">{info.oficina}</p>
                </div>
              </div>
            ) : null}

            {info.especialidades.length ? (
              <div>
                <p className="mb-2 text-xs font-bold uppercase tracking-wider text-muted-foreground">Especialidades</p>
                <div className="flex flex-wrap gap-1.5">
                  {info.especialidades.map((especialidad) => (
                    <span
                      key={especialidad}
                      className="rounded-full border border-primary/25 bg-primary-soft px-2.5 py-1 text-xs font-semibold text-primary-strong"
                    >
                      {especialidad}
                    </span>
                  ))}
                </div>
              </div>
            ) : null}

            <div className="flex items-center gap-2.5 rounded-xl border border-border/80 bg-surface-2/50 px-3.5 py-2.5 text-xs text-muted-foreground">
              <MessageCircle size={16} className="shrink-0 text-primary-strong" aria-hidden="true" />
              <p>Puedes conversar directamente con tu especialista desde el chat de este reporte.</p>
            </div>

            <Button variante="primario" anchoCompleto onClick={() => setAbierto(false)}>
              Volver a mi reporte
            </Button>
          </div>
        ) : null}
      </DialogModal>
    </>
  )
}
