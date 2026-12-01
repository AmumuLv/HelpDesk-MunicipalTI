import { ArrowRight, BookOpen, CheckCircle2, Clock, Headphones, MessageCircle, Monitor, PauseCircle, Siren, Ticket, Wrench } from 'lucide-react'
import { useEffect } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { useMisTickets } from '../../api/hooks'
import { ErrorState, SkeletonPanel } from '../../componentes/base/Estructura'
import { EstadoReporte } from '../../componentes/dominio/EstadoReporte'
import { AvatarTecnicoDeTicket } from '../../componentes/dominio/PerfilTecnicoTicket'
import { desdeHace } from '../../dominio/formato'
import { useSesion } from '../../estado/useSesion'

export function Inicio() {
  const sesion = useSesion()
  const navegar = useNavigate()
  const reportes = useMisTickets({ solo_abiertos: true, por_pagina: 3 })
  useEffect(() => { document.title = 'Inicio · Mesa de Ayuda' }, [])

  const primerNombre = sesion.usuario?.nombre?.trim().split(/\s+/)[0] || ''
  const nombreSaludo = primerNombre
    ? primerNombre.charAt(0).toUpperCase() + primerNombre.slice(1).toLowerCase()
    : 'te damos la bienvenida'
  const activos = reportes.data?.items ?? []

  return (
    <div className="space-y-6 pb-4">
      {/* ── Saludo limpio y directo (sin cajas innecesarias) ── */}
      <div className="flex items-center gap-3.5">
        <span className="flex size-12 shrink-0 items-center justify-center rounded-2xl bg-gradient-to-br from-blue-600 to-cyan-500 text-white shadow-sm" aria-hidden="true">
          <Headphones size={23} />
        </span>
        <div className="min-w-0">
          <h1 className="truncate text-2xl font-extrabold tracking-tight text-foreground sm:text-3xl">
            Hola, {nombreSaludo}
          </h1>
          <p className="text-sm text-muted-foreground">¿En qué te podemos ayudar hoy?</p>
        </div>
      </div>

      {/* ── Botón de pánico físico 3D: inconfundible, táctil y sin parecer IA ── */}
      <section
        aria-labelledby="pedir-ayuda"
        className="flex flex-col items-center rounded-3xl border border-red-200/80 bg-gradient-to-b from-red-50/80 via-surface to-surface px-5 py-7 text-center shadow-xs sm:px-8 sm:py-9 dark:border-red-900/50 dark:from-red-950/30 dark:via-surface dark:to-surface"
      >
        <h2 id="pedir-ayuda" className="text-2xl font-extrabold tracking-tight text-foreground sm:text-3xl">
          ¿Algo no funciona?
        </h2>
        <p className="mt-1.5 max-w-md text-sm leading-relaxed text-muted-foreground sm:text-base">
          Presiona el botón rojo y cuéntanos qué ocurre. No necesitas saber de tecnología.
        </p>

        {/* Base metálica + onda roja + domo 3D presionable */}
        <div className="relative my-7 flex items-center justify-center sm:my-8">
          <span
            aria-hidden="true"
            className="portal-panico-onda pointer-events-none absolute inset-0 rounded-full bg-red-500/30"
          />
          <div className="relative rounded-full border border-slate-300/90 bg-gradient-to-b from-slate-200 via-slate-100 to-slate-300 p-3.5 shadow-[inset_0_2px_4px_rgba(255,255,255,0.85),0_10px_24px_rgba(15,23,42,0.12)] sm:p-4 dark:border-slate-600/80 dark:from-slate-700 dark:via-slate-800 dark:to-slate-900 dark:shadow-[inset_0_2px_4px_rgba(255,255,255,0.08),0_12px_28px_rgba(0,0,0,0.45)]">
            <Link
              to="/reportar"
              aria-label="Necesito ayuda: presiona para reportar un problema"
              className="portal-panico-domo group flex size-36 flex-col items-center justify-center rounded-full text-white focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-red-500/50 sm:size-44"
            >
              <Siren size={42} strokeWidth={2.2} className="drop-shadow-xs transition-transform group-hover:scale-105" aria-hidden="true" />
              <span className="mt-2 text-sm font-black uppercase tracking-wider drop-shadow-xs sm:text-base">
                Necesito
              </span>
              <span className="-mt-0.5 text-lg font-black uppercase tracking-widest drop-shadow-xs sm:text-xl">
                ayuda
              </span>
            </Link>
          </div>
        </div>

        <p className="inline-flex items-center gap-1.5 rounded-full border border-red-200/80 bg-red-50/80 px-3.5 py-1 text-xs font-semibold text-red-700 dark:border-red-900/60 dark:bg-red-950/40 dark:text-red-300">
          Toca el botón rojo · 2 pasos sencillos · Luego chateas con soporte
        </p>
      </section>

      {/* ── Tu ayuda en curso (directo al grano, estilo app móvil) ── */}
      <section aria-labelledby="reportes-en-curso" className="space-y-3">
        <div className="flex items-center justify-between gap-2">
          <h2 id="reportes-en-curso" className="text-base font-extrabold tracking-tight text-foreground sm:text-lg">
            Tu ayuda en curso
          </h2>
          <Link
            to="/mis-tickets"
            className="inline-flex min-h-10 items-center gap-1 rounded-full px-2.5 text-xs font-bold text-primary-strong hover:bg-primary-soft sm:text-sm"
          >
            Ver todos <ArrowRight size={14} aria-hidden="true" />
          </Link>
        </div>

        {reportes.isPending ? (
          <SkeletonPanel filas={2} />
        ) : reportes.isError ? (
          <ErrorState compacto mensaje="No pudimos cargar tus reportes." alReintentar={() => void reportes.refetch()} />
        ) : activos.length === 0 ? (
          <div className="flex items-center gap-3.5 rounded-2xl border border-emerald-200/80 bg-emerald-50/50 px-4 py-4 dark:border-emerald-900/50 dark:bg-emerald-950/25">
            <span className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-emerald-100 text-emerald-700 dark:bg-emerald-900/50 dark:text-emerald-300" aria-hidden="true">
              <CheckCircle2 size={21} />
            </span>
            <div className="min-w-0">
              <p className="text-sm font-bold text-foreground">No tienes reportes pendientes</p>
              <p className="mt-0.5 text-xs text-muted-foreground">
                Todo está al día. Si surge algún problema, toca «Necesito ayuda» arriba.
              </p>
            </div>
          </div>
        ) : (
          <ul className="space-y-3">
            {activos.map((reporte) => {
              const est = reporte.estado === 'en_progreso'
                ? { borde: 'border-l-cyan-500', caja: 'bg-cyan-100/90 text-cyan-700 dark:bg-cyan-950/60 dark:text-cyan-300', Icono: Wrench }
                : reporte.estado === 'en_espera'
                  ? { borde: 'border-l-amber-500', caja: 'bg-amber-100/90 text-amber-700 dark:bg-amber-950/60 dark:text-amber-300', Icono: PauseCircle }
                  : { borde: 'border-l-blue-600', caja: 'bg-blue-100/90 text-blue-700 dark:bg-blue-950/60 dark:text-blue-300', Icono: Clock }
              const IconoEstado = est.Icono
              return (
                <li key={reporte.id}>
                  <Link
                    to={`/mis-tickets/${reporte.id}`}
                    className={`group block overflow-hidden rounded-2xl border border-border border-l-4 ${est.borde} bg-surface p-4 shadow-xs transition-all hover:border-primary/50 hover:shadow-md active:scale-[0.995]`}
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="inline-flex items-center gap-2 text-xs text-muted-foreground">
                        <span className="inline-flex items-center gap-1 rounded-md bg-primary-soft px-2 py-0.5 font-mono text-[11px] font-bold text-primary-strong">
                          <Ticket size={11} aria-hidden="true" />
                          {reporte.codigo}
                        </span>
                        <span className="inline-flex items-center gap-1">
                          <Clock size={12} className="text-muted-foreground/80" aria-hidden="true" />
                          {desdeHace(reporte.creado_en)}
                        </span>
                      </span>
                      <EstadoReporte estado={reporte.estado} />
                    </div>

                    <div className="mt-3 flex items-start gap-3">
                      <span className={`flex size-9 shrink-0 items-center justify-center rounded-xl ${est.caja}`} aria-hidden="true">
                        <IconoEstado size={18} />
                      </span>
                      <h3 className="min-w-0 flex-1 pt-0.5 line-clamp-2 break-words text-base font-bold leading-snug text-foreground group-hover:text-primary-strong" title={reporte.asunto}>
                        {reporte.asunto}
                      </h3>
                    </div>

                    <div className="mt-3.5 flex flex-col gap-2.5 border-t border-border/70 pt-3 sm:flex-row sm:items-center sm:justify-between">
                      <div className="flex min-w-0 items-center gap-2">
                        {reporte.tecnico_id && reporte.tecnico_nombre ? (
                          <>
                            <AvatarTecnicoDeTicket
                              ticketId={reporte.id}
                              tecnicoId={reporte.tecnico_id}
                              nombre={reporte.tecnico_nombre}
                              tieneFoto={reporte.tecnico_tiene_foto}
                            />
                            <span className="min-w-0 truncate text-xs text-muted-foreground">
                              Te atiende <strong className="font-semibold text-foreground">{reporte.tecnico_nombre}</strong>
                            </span>
                          </>
                        ) : (
                          <span className="inline-flex items-center gap-1.5 rounded-full bg-blue-50/90 px-2.5 py-1 text-xs font-medium text-blue-700 dark:bg-blue-950/50 dark:text-blue-300">
                            <Headphones size={13} className="shrink-0" aria-hidden="true" />
                            Recibido · Esperando técnico
                          </span>
                        )}
                      </div>
                      <button
                        type="button"
                        onClick={(e) => {
                          e.preventDefault()
                          e.stopPropagation()
                          navegar(`/mis-tickets/${reporte.id}?chat=1`)
                        }}
                        className="inline-flex w-full shrink-0 items-center justify-center gap-1.5 rounded-xl bg-primary-soft px-3.5 py-2 text-xs font-bold text-primary-strong transition-colors hover:bg-primary hover:text-white active:scale-[0.98] sm:w-auto sm:rounded-full sm:py-1.5"
                      >
                        <MessageCircle size={14} aria-hidden="true" />
                        Abrir chat
                      </button>
                    </div>
                  </Link>
                </li>
              )
            })}
          </ul>
        )}
      </section>

      {/* ── Accesos secundarios ligeros (sin paneles pesados) ── */}
      <div className="grid grid-cols-2 gap-3 pt-1">
        <Link
          to="/mis-equipos"
          className="group flex items-center gap-3 rounded-2xl border border-border bg-surface p-3.5 transition-all hover:border-primary/45 hover:bg-surface-2/40"
        >
          <span className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-blue-100 text-blue-700 dark:bg-blue-900/50 dark:text-blue-300" aria-hidden="true">
            <Monitor size={19} />
          </span>
          <div className="min-w-0">
            <p className="truncate text-sm font-bold text-foreground group-hover:text-primary-strong">Mis equipos</p>
            <p className="hidden text-xs text-muted-foreground sm:block">Equipos a tu cargo</p>
          </div>
        </Link>

        <Link
          to="/ayuda"
          className="group flex items-center gap-3 rounded-2xl border border-border bg-surface p-3.5 transition-all hover:border-emerald-400/60 hover:bg-surface-2/40"
        >
          <span className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-emerald-100 text-emerald-700 dark:bg-emerald-900/50 dark:text-emerald-300" aria-hidden="true">
            <BookOpen size={19} />
          </span>
          <div className="min-w-0">
            <p className="truncate text-sm font-bold text-foreground group-hover:text-emerald-700 dark:group-hover:text-emerald-300">Guías rápidas</p>
            <p className="hidden text-xs text-muted-foreground sm:block">Soluciones paso a paso</p>
          </div>
        </Link>
      </div>
    </div>
  )
}
