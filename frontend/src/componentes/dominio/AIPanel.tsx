/**
 * AIPanel: lo que la IA propone sobre un ticket.
 *
 * Reglas de la casa, sin excepción:
 * - Si el backend no devuelve sugerencias, no se pinta nada.
 * - Las sugerencias indican cómo se obtuvieron y requieren revisión de TI.
 * - Hay tres salidas: Aplicar, Editar y Descartar. Descartar es una decisión
 *   real y queda auditada en el backend.
 * - Una vez que se decide, la sugerencia deja de ofrecerse. Se queda una línea
 *   que dice qué se cambió, y en el caso del descarte es deliberadamente
 *   discreta.
 */

import {
  AlertTriangle,
  ArrowUpRight,
  BookOpen,
  Check,
  CheckCheck,
  Cpu,
  Flame,
  Pencil,
  Sparkles,
  Tag,
  ThumbsDown,
  Timer,
  UserCheck,
  Zap,
} from 'lucide-react'
import { useState, type ReactNode } from 'react'
import { Link } from 'react-router-dom'

import { api } from '../../api/cliente'
import type { DecisionIA, SugerenciasTicket } from '../../api/tipos'
import { useAvisos } from '../../estado/useAvisos'
import { cn } from '../../lib/cn'
import { limitarTextoIA, TEXTOS_IA } from '../../dominio/textos-ia'

type Sugerencia = {
  clave: string
  etiqueta: string
  valor: string
  valorVisible?: string
  valorAplicar?: string
  editable?: boolean
  explicacion?: string
  accionable?: boolean
}

export function AIPanel({
  ticketId,
  consulta,
  alAplicar,
}: {
  ticketId: string
  consulta: { data?: SugerenciasTicket; isLoading: boolean; isError: boolean }
  alAplicar: () => void
}) {
  const avisos = useAvisos()
  const [editando, setEditando] = useState<string | null>(null)
  const [valorEditado, setValorEditado] = useState('')
  const [ocupado, setOcupado] = useState<string | null>(null)

  const datos = consulta.data

  if (consulta.isLoading) {
    return (
      <div
        className="relative overflow-hidden rounded-[var(--radius-panel)] border border-cyan-500/30 bg-gradient-to-br from-[#0B1530] via-[#13224A] to-[#1C194D] p-5 text-white"
        role="status"
        aria-live="polite"
      >
        <span className="solo-lectores">Consultando las ayudas automáticas…</span>
        <div className="flex items-center gap-3">
          <span className="grid size-9 place-items-center rounded-xl bg-cyan-400/15 text-cyan-300">
            <Cpu size={18} className="animate-pulse" aria-hidden />
          </span>
          <div className="space-y-1.5">
            <div className="h-3.5 w-44 animate-pulse rounded bg-white/15" />
            <div className="h-2.5 w-60 animate-pulse rounded bg-white/10" />
          </div>
        </div>
        <div className="mt-4 h-20 w-full animate-pulse rounded-xl bg-white/8" />
      </div>
    )
  }

  if (!datos || !datos.disponible) return null
  const decisiones = datos.decisiones ?? {}
  const sugerencias = aSugerencias(datos)
  if (!sugerencias.length && !datos.articulos?.length) {
    return (
      <div className="flex flex-col items-center justify-center rounded-[var(--radius-panel)] border border-dashed border-cyan-500/30 bg-surface-2/60 px-6 py-10 text-center">
        <span className="grid size-11 place-items-center rounded-xl bg-cyan-500/12 text-cyan-600 dark:text-cyan-300">
          <Sparkles size={20} aria-hidden />
        </span>
        <p className="mt-3 text-sm font-semibold text-foreground">Sin sugerencias pendientes</p>
        <p className="mt-1 max-w-sm text-xs text-muted-foreground">
          La clasificación actual no requiere ajustes adicionales. Puedes revisar casos resueltos en «Soluciones similares (IA)».
        </p>
      </div>
    )
  }

  const insuficiente = datos.confianza_suficiente === false
  const pendientes = sugerencias.filter((item) => !decisiones[item.clave])
  const decididas = sugerencias.filter((item) => decisiones[item.clave])

  const decidir = async (clave: string, accion: 'aplicar' | 'descartar', valor?: string) => {
    setOcupado(clave)
    try {
      const respuesta = await api.crear<{ cambios?: Record<string, unknown> }>(`/tickets/${ticketId}/ia`, {
        clave,
        accion,
        ...(valor ? { valor } : {}),
      })
      if (accion === 'aplicar') {
        avisos.exito('Sugerencia aplicada', descripcionDeCambio(respuesta?.cambios))
      } else {
        avisos.info('Sugerencia descartada', 'No volverás a ver esta recomendación en este ticket.')
      }
      setEditando(null)
      alAplicar()
    } catch (fallo) {
      avisos.desdeError(fallo)
    } finally {
      setOcupado(null)
    }
  }

  return (
    <section aria-labelledby="titulo-ia" className="space-y-4">
      {/* ══ CABECERA FUTURISTA DE NÚCLEO IA ══ */}
      <header className="relative overflow-hidden rounded-[var(--radius-panel)] border border-cyan-400/35 bg-gradient-to-br from-[#0B1530] via-[#13224A] to-[#1E1B4B] p-4 text-white shadow-sm">
        <div className="pointer-events-none absolute -top-12 -right-10 size-40 rounded-full bg-cyan-400/20 blur-2xl" aria-hidden />
        <div className="pointer-events-none absolute -bottom-12 left-10 size-36 rounded-full bg-violet-500/25 blur-2xl" aria-hidden />

        <div className="relative flex flex-wrap items-start justify-between gap-3">
          <div className="flex items-center gap-3">
            <span className="grid size-11 shrink-0 place-items-center rounded-xl border border-cyan-400/40 bg-gradient-to-br from-cyan-400/20 to-violet-500/20 text-cyan-300 shadow-[0_0_20px_rgba(34,211,238,0.24)]">
              <Sparkles size={20} aria-hidden="true" />
            </span>
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h2 id="titulo-ia" className="text-base font-bold tracking-tight text-white">
                  Copiloto de análisis IA
                </h2>
                <span className="inline-flex items-center gap-1.5 rounded-full border border-cyan-400/35 bg-cyan-400/15 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider text-cyan-200">
                  <span className="size-1.5 animate-pulse rounded-full bg-cyan-300" aria-hidden />
                  {datos.llm_disponible === false ? 'Motor local' : 'IA activa'}
                </span>
              </div>
              <p className="mt-0.5 text-xs text-slate-300">
                Orientación predictiva para TI · cada cambio requiere tu aprobación.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-1.5 text-[11px] font-semibold">
            {pendientes.length > 0 ? (
              <span className="cifra rounded-full border border-cyan-400/30 bg-white/10 px-2.5 py-0.5 text-cyan-100">
                {pendientes.length} {pendientes.length === 1 ? 'propuesta' : 'propuestas'}
              </span>
            ) : null}
            {datos.articulos?.length ? (
              <span className="cifra rounded-full border border-violet-400/30 bg-violet-400/15 px-2.5 py-0.5 text-violet-100">
                {datos.articulos.length} {datos.articulos.length === 1 ? 'guía' : 'guías'}
              </span>
            ) : null}
          </div>
        </div>
      </header>

      {insuficiente ? (
        <div className="flex items-start gap-2.5 rounded-[var(--radius-control)] border border-warning-borde bg-warning-soft/75 px-3.5 py-2.5 text-xs font-medium text-warning-strong">
          <AlertTriangle size={16} className="mt-0.5 shrink-0" aria-hidden="true" />
          <span>Señales limitadas en el texto. Verifica los datos del ticket antes de aplicar una propuesta.</span>
        </div>
      ) : null}

      {/* ══ DECISIONES YA TOMADAS ══ */}
      {decididas.length > 0 ? (
        <ul className="space-y-1.5">
          {decididas.map((item) => (
            <LineaDecidida
              key={item.clave}
              etiqueta={item.etiqueta}
              valor={item.valorVisible ?? item.valor}
              decision={decisiones[item.clave] as DecisionIA}
            />
          ))}
        </ul>
      ) : null}

      {/* ══ SUGERENCIAS ACTIVAS ══ */}
      {pendientes.length > 0 ? (
        <div className="space-y-2.5">
          <p className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-muted-foreground">
            <Zap size={12} className="text-cyan-600 dark:text-cyan-400" aria-hidden />
            <span>Recomendaciones detectadas</span>
          </p>
          <ul className="space-y-2.5">
            {pendientes.map((sugerencia) => (
              <li
                key={sugerencia.clave}
                className="relative overflow-hidden rounded-[var(--radius-panel)] border border-cyan-500/30 bg-surface p-3.5 shadow-xs transition-all hover:border-cyan-500/55 hover:shadow-sm dark:border-cyan-400/25 dark:bg-[#111D35] dark:shadow-[0_4px_20px_rgba(0,0,0,0.35)] dark:hover:border-cyan-400/55"
              >
                <span
                  className="absolute inset-y-0 left-0 w-1 bg-gradient-to-b from-cyan-400 via-blue-500 to-violet-500"
                  aria-hidden
                />

                <div className="pl-2">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-cyan-700 dark:text-cyan-300">
                      <IconoSugerencia clave={sugerencia.clave} />
                      <span>{sugerencia.etiqueta}</span>
                    </span>
                    <span className="inline-flex items-center rounded-full border border-cyan-500/30 bg-cyan-500/12 px-2.5 py-0.5 text-xs font-bold text-foreground dark:border-cyan-400/35 dark:bg-cyan-400/15 dark:text-cyan-100">
                      {sugerencia.valorVisible ?? sugerencia.valor}
                    </span>
                  </div>

                  {editando === sugerencia.clave ? (
                    <div className="mt-3 flex flex-col gap-2">
                      <input
                        type="text"
                        value={valorEditado}
                        onChange={(evento) => setValorEditado(evento.target.value)}
                        aria-label={`Editar ${sugerencia.etiqueta}`}
                        className="h-9 w-full rounded-[var(--radius-control)] border border-cyan-500/45 bg-surface-2 px-3 text-sm text-foreground focus:outline-none focus:ring-2 focus:ring-cyan-500/40"
                      />
                      <div className="flex gap-2">
                        <button
                          type="button"
                          disabled={!valorEditado.trim() || ocupado === sugerencia.clave}
                          onClick={() => void decidir(sugerencia.clave, 'aplicar', valorEditado.trim())}
                          className="inline-flex items-center gap-1.5 rounded-[var(--radius-control)] bg-gradient-to-r from-cyan-600 to-blue-600 px-3 py-1.5 text-xs font-semibold text-white shadow-xs transition-all hover:from-cyan-500 hover:to-blue-500 disabled:opacity-50"
                        >
                          <Check size={13} aria-hidden />
                          Guardar cambio
                        </button>
                        <button
                          type="button"
                          onClick={() => setEditando(null)}
                          className="rounded-[var(--radius-control)] border border-border bg-surface-2 px-3 py-1.5 text-xs font-semibold text-foreground hover:bg-muted"
                        >
                          Cancelar
                        </button>
                      </div>
                    </div>
                  ) : (
                    <>
                      {sugerencia.explicacion ? (
                        <div className="mt-2.5 flex items-start gap-2 rounded-[var(--radius-control)] border border-cyan-500/20 bg-cyan-500/6 px-3 py-2 text-xs text-muted-foreground dark:border-cyan-400/25 dark:bg-cyan-950/45 dark:text-slate-200">
                          <Cpu size={13} className="mt-0.5 shrink-0 text-cyan-600 dark:text-cyan-300" aria-hidden />
                          <span>
                            <strong className="font-semibold text-foreground dark:text-cyan-200">Razonamiento: </strong>
                            {limitarTextoIA(sugerencia.explicacion)}
                          </span>
                        </div>
                      ) : null}

                      {sugerencia.accionable === false ? null : (
                        <div className="mt-3 flex flex-wrap items-center gap-2">
                          <BotonIA
                            variante="primario"
                            icono={<Check size={13} aria-hidden="true" />}
                            onClick={() => void decidir(sugerencia.clave, 'aplicar', sugerencia.valorAplicar ?? sugerencia.valor)}
                            cargando={ocupado === sugerencia.clave}
                          >
                            Aplicar
                          </BotonIA>
                          {sugerencia.editable === false ? null : (
                            <BotonIA
                              variante="secundario"
                              icono={<Pencil size={13} aria-hidden="true" />}
                              onClick={() => {
                                setEditando(sugerencia.clave)
                                setValorEditado(sugerencia.valor)
                              }}
                            >
                              Editar
                            </BotonIA>
                          )}
                          <BotonIA
                            variante="descartar"
                            icono={<ThumbsDown size={13} aria-hidden="true" />}
                            onClick={() => void decidir(sugerencia.clave, 'descartar')}
                          >
                            Descartar
                          </BotonIA>
                        </div>
                      )}
                    </>
                  )}
                </div>
              </li>
            ))}
          </ul>
        </div>
      ) : null}

      {/* ══ ARTÍCULOS RECOMENDADOS ══ */}
      {datos.articulos?.length ? (
        <div className="space-y-2">
          <p className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-muted-foreground">
            <BookOpen size={12} className="text-violet-600 dark:text-violet-400" aria-hidden />
            <span>Guías de conocimiento sugeridas</span>
          </p>
          <ul className="grid gap-2 sm:grid-cols-2">
            {datos.articulos.map((articulo) => (
              <li key={articulo.id}>
                <Link
                  to={`/panel/ayuda/${articulo.id}`}
                  className="group flex items-center gap-2.5 rounded-[var(--radius-control)] border border-violet-500/25 bg-surface px-3 py-2.5 text-xs font-semibold text-foreground transition-all hover:border-violet-500/60 hover:bg-violet-500/8 dark:border-violet-400/30 dark:bg-[#161838] dark:text-slate-100 dark:hover:border-violet-400/65 dark:hover:bg-violet-500/20"
                >
                  <span className="grid size-7 shrink-0 place-items-center rounded-lg bg-violet-500/15 text-violet-600 dark:bg-violet-400/20 dark:text-violet-300">
                    <BookOpen size={14} aria-hidden />
                  </span>
                  <span className="min-w-0 flex-1 truncate group-hover:text-violet-700 dark:group-hover:text-violet-200">
                    {articulo.titulo}
                  </span>
                  <ArrowUpRight size={14} className="shrink-0 text-muted-foreground transition-transform group-hover:translate-x-0.5 group-hover:-translate-y-0.5 group-hover:text-violet-500 dark:text-slate-400 dark:group-hover:text-violet-300" aria-hidden />
                </Link>
              </li>
            ))}
          </ul>
        </div>
      ) : null}

      {datos.llm_disponible === false ? (
        <p className="rounded-[var(--radius-control)] border border-border bg-surface-2/60 px-3 py-2 text-[11px] text-muted-foreground">
          {TEXTOS_IA.basica}
        </p>
      ) : null}
    </section>
  )
}

function IconoSugerencia({ clave }: { clave: string }) {
  if (clave === 'categoria') return <Tag size={12} aria-hidden />
  if (clave === 'prioridad') return <Flame size={12} aria-hidden />
  if (clave === 'tecnico_sugerido_id') return <UserCheck size={12} aria-hidden />
  if (clave === 'riesgo_sla') return <Timer size={12} aria-hidden />
  return <Sparkles size={12} aria-hidden />
}

function LineaDecidida({
  etiqueta,
  valor,
  decision,
}: {
  etiqueta: string
  valor: string
  decision: DecisionIA
}) {
  if (decision.accion === 'descartar') {
    return (
      <li className="flex items-center gap-2 rounded-[var(--radius-control)] border border-border/70 bg-surface-2/60 px-3 py-1.5 text-xs text-muted-foreground">
        <ThumbsDown size={12} aria-hidden="true" className="shrink-0 opacity-70" />
        <span>
          {etiqueta}: sugerencia descartada
          {decision.anterior ? `, se mantuvo «${decision.anterior}»` : ''}
        </span>
      </li>
    )
  }

  const elegido = decision.elegido || valor
  return (
    <li className="flex items-center gap-2 rounded-[var(--radius-control)] border border-emerald-500/30 bg-emerald-500/8 px-3 py-2 text-xs text-foreground">
      <CheckCheck size={14} aria-hidden="true" className="shrink-0 text-emerald-600 dark:text-emerald-400" />
      <span>
        <span className="font-semibold">{etiqueta} aplicada: </span>
        <span className="font-bold">{elegido}</span>
        {decision.anterior && decision.anterior !== elegido ? (
          <span className="text-muted-foreground"> (antes: {decision.anterior})</span>
        ) : null}
      </span>
    </li>
  )
}

function descripcionDeCambio(cambios?: Record<string, unknown>): string | undefined {
  if (!cambios || Object.keys(cambios).length === 0) return 'No había nada que cambiar.'
  const etiquetas: Record<string, string> = {
    categoria: 'la categoría',
    prioridad: 'la prioridad',
    tecnico_nombre: 'el técnico',
    estado: 'el estado',
  }
  const partes = Object.keys(cambios)
    .filter((clave) => etiquetas[clave])
    .map((clave) => `Actualizó ${etiquetas[clave]}.`)
  if (partes.length === 0) return 'Quedó registrada como decisión de la IA.'
  return partes.join(' ')
}

function BotonIA({
  children,
  onClick,
  icono,
  cargando,
  variante,
}: {
  children: ReactNode
  onClick: () => void
  icono: ReactNode
  cargando?: boolean
  variante: 'primario' | 'secundario' | 'descartar'
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={cargando}
      className={cn(
        'inline-flex items-center gap-1.5 rounded-[var(--radius-control)] px-3 py-1.5 text-xs font-semibold transition-all disabled:opacity-50',
        variante === 'primario'
          ? 'bg-gradient-to-r from-cyan-600 to-blue-600 text-white shadow-xs hover:from-cyan-500 hover:to-blue-500 dark:from-cyan-500 dark:to-blue-500 dark:shadow-[0_0_14px_rgba(34,211,238,0.28)]'
          : variante === 'secundario'
            ? 'border border-cyan-500/35 bg-surface-2 text-foreground hover:border-cyan-500/60 hover:bg-cyan-500/10 dark:border-cyan-400/35 dark:bg-[#172542] dark:text-cyan-100 dark:hover:border-cyan-300/60 dark:hover:bg-cyan-500/20'
            : 'border border-border bg-surface text-muted-foreground hover:border-destructive-borde hover:bg-destructive-soft hover:text-destructive-strong dark:border-slate-600/60 dark:bg-[#162036] dark:text-slate-300 dark:hover:border-rose-400/50 dark:hover:bg-rose-500/20 dark:hover:text-rose-200',
      )}
    >
      {icono}
      {children}
    </button>
  )
}

const PRIORIDAD_BONITA: Record<string, string> = {
  baja: 'Baja',
  media: 'Media',
  alta: 'Alta',
  critica: 'Crítica',
}

function aSugerencias(datos: SugerenciasTicket): Sugerencia[] {
  const lista: Sugerencia[] = []

  if (datos.categoria) {
    lista.push({
      clave: 'categoria',
      etiqueta: 'Categoría',
      valor: datos.categoria,
      explicacion: datos.metodo_categoria === 'linear_svc'
        ? datos.explicacion ?? 'Clasificador local evaluado.'
        : `Palabras clave del texto. ${datos.explicacion ?? ''}`.trim(),
    })
  }
  if (datos.prioridad) {
    lista.push({
      clave: 'prioridad',
      etiqueta: 'Prioridad',
      valor: datos.prioridad,
      valorVisible: PRIORIDAD_BONITA[datos.prioridad.toLowerCase()] ?? datos.prioridad,
      explicacion: 'Urgencia indicada y señales del texto.',
    })
  }
  if (datos.tecnico_sugerido_nombre) {
    lista.push({
      clave: 'tecnico_sugerido_id',
      etiqueta: 'Técnico sugerido',
      valor: datos.tecnico_sugerido_nombre,
      valorAplicar: datos.tecnico_sugerido_id ?? undefined,
      editable: false,
      accionable: Boolean(datos.tecnico_sugerido_id) && datos.tecnico_sugerido_aplicable !== false,
      explicacion: datos.explicacion_asignacion ?? 'Según carga actual y especialidad.',
    })
  }
  if (datos.riesgo_sla) {
    lista.push({
      clave: 'riesgo_sla',
      etiqueta: 'Riesgo de SLA',
      valor: datos.riesgo_sla,
      explicacion: 'Plazo de atención registrado en este ticket.',
      accionable: false,
    })
  }

  return lista
}
