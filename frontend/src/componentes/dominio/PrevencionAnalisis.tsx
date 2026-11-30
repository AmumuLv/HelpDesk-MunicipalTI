/**
 * Centro operativo de los 6 modelos locales de IA y señales detectadas para TI.
 *
 * Explica en lenguaje sencillo —sin jerga técnica—:
 * - Si cada IA está trabajando hoy o en qué nivel de aprendizaje se encuentra (1 a 3)
 * - Cuántos datos requiere exactamente según el algoritmo configurado en el servidor
 * - Cuánto tiempo se estima para que termine de aprender
 * - Qué acción concreta debe hacer el equipo para entrenarla mejor
 */

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import {
  AlertTriangle,
  BookOpenCheck,
  BrainCircuit,
  Building2,
  CheckCircle2,
  Clock,
  Cpu,
  Database,
  ExternalLink,
  Lightbulb,
  Network,
  Radar,
  Tags,
  ThumbsDown,
  ThumbsUp,
  TrendingUp,
  type LucideIcon,
} from 'lucide-react'
import { useState } from 'react'
import { Link, useLocation } from 'react-router-dom'

import { api, consulta } from '../../api/cliente'
import type { PanelAnalitica, PrediccionEquipos } from '../../api/tipos'
import { fechaNumerica, numero, plural } from '../../dominio/formato'
import { cn } from '../../lib/cn'
import { ErrorState, Panel, SkeletonPanel } from '../base/Estructura'
import { TicketEnVistaRapida } from './ExploradorTickets'

type Senal = {
  id: string
  tipo: 'posible_colectiva' | 'aumento_atipico'
  firma_revision: string
  total: number
  revisiones: number
  utiles: number
  mi_revision: boolean | null
}
type Colectiva = Senal & {
  categoria: string
  zona: string
  oficinas: string[]
  desde: string
  hasta: string
  tickets: { id: string; codigo: string }[]
}
type Atipico = Senal & {
  oficina: string
  oficina_id: string
  dia: string
  referencia_mediana: number
  referencia_desde: string
  referencia_hasta: string
}
type Evaluacion = {
  version: string
  estado: string
  evaluado_en: string
  motivo: string
  metricas: { entrenamiento: number; evaluacion: number; corte?: string; f1_macro?: number }
}
type DatosPrevencion = {
  colectivas: { items: Colectiva[]; desde: string; hasta: string; tickets_analizados: number; limitado: boolean }
  atipicos: { items: Atipico[]; suficientes: number; dias_referencia?: number; dias_observados?: number }
  similitud: { revisiones: number; utiles: number }
  clasificador: {
    estado: 'validado' | 'no_validado' | 'datos_insuficientes'
    publicada: string | null
    ultima_evaluacion?: Evaluacion | null
    evaluaciones: Evaluacion[]
  }
}

interface PropsPrevencionAnalisis {
  periodo: string
  proyeccion?: PanelAnalitica['tendencia']['proyeccion']
  prediccionEquipos?: PrediccionEquipos
  llmDisponible?: boolean
}

type EstadoOperativo = 'trabajando' | 'parcial' | 'esperando' | 'alerta'

function estiloEstado(estado: EstadoOperativo): { chip: string; punto: string; borde: string; barraNivel: string } {
  if (estado === 'trabajando') {
    return {
      chip: 'border-emerald-500/35 bg-emerald-500/12 text-emerald-800 dark:border-emerald-400/35 dark:bg-emerald-500/20 dark:text-emerald-200',
      punto: 'bg-emerald-500',
      borde: 'border-t-emerald-500',
      barraNivel: 'bg-emerald-500',
    }
  }
  if (estado === 'alerta') {
    return {
      chip: 'border-rose-500/40 bg-rose-500/12 text-rose-700 dark:border-rose-400/40 dark:bg-rose-500/20 dark:text-rose-200',
      punto: 'bg-rose-500 animate-pulse',
      borde: 'border-t-rose-500',
      barraNivel: 'bg-rose-500',
    }
  }
  if (estado === 'parcial') {
    return {
      chip: 'border-amber-500/40 bg-amber-500/15 text-amber-800 dark:border-amber-400/40 dark:bg-amber-500/20 dark:text-amber-200',
      punto: 'bg-amber-500',
      borde: 'border-t-amber-500',
      barraNivel: 'bg-amber-500',
    }
  }
  return {
    chip: 'border-blue-500/35 bg-blue-500/12 text-blue-800 dark:border-blue-400/35 dark:bg-blue-500/20 dark:text-blue-200',
    punto: 'bg-blue-500',
    borde: 'border-t-blue-500',
    barraNivel: 'bg-blue-500',
  }
}

export function PrevencionAnalisis({
  periodo,
  proyeccion,
  prediccionEquipos,
  llmDisponible,
}: PropsPrevencionAnalisis) {
  const { pathname, search } = useLocation()
  const cliente = useQueryClient()
  const clave = ['analitica', 'prevencion', periodo]
  const [ticketRapidoId, setTicketRapidoId] = useState<string | null>(null)

  const consultaPanel = useQuery({
    queryKey: clave,
    queryFn: () => api.obtener<DatosPrevencion>(`/analitica/prevencion${consulta({ periodo })}`),
    staleTime: 60_000,
  })

  const revision = useMutation({
    mutationFn: ({ senal, util }: { senal: Senal; util: boolean }) =>
      api.crear('/analitica/prevencion/revision', {
        id: senal.id,
        tipo: senal.tipo,
        firma: senal.firma_revision,
        util,
      }),
    onSuccess: () => cliente.invalidateQueries({ queryKey: clave }),
  })

  const datos = consultaPanel.data
  const evaluacion = datos?.clasificador.ultima_evaluacion

  const diasProyeccion = proyeccion?.muestras ?? 0
  const reqProyeccion = proyeccion?.minimo_requerido ?? 180
  const faltanDiasProyeccion = Math.max(0, reqProyeccion - diasProyeccion)
  const pctProyeccion = Math.min(100, Math.round((diasProyeccion / Math.max(1, reqProyeccion)) * 100))
  const mesesRestantesProy = Math.max(1, Math.round(faltanDiasProyeccion / 30))

  const modelos: {
    numero: number
    algoritmo: string
    nombre: string
    estado: EstadoOperativo
    etiquetaEstado: string
    nivel: 1 | 2 | 3
    etiquetaNivel: string
    datosRequeridos: string
    tiempoEstimado: string
    metricaActual: string
    queNecesita: string
    progreso?: number
    icono: LucideIcon
    colorIcono: string
  }[] = [
    {
      numero: 1,
      algoritmo: 'SVM (LinearSVC)',
      nombre: 'Clasificación de categorías',
      estado: datos?.clasificador.estado === 'validado' ? 'trabajando' : 'parcial',
      etiquetaEstado: datos?.clasificador.estado === 'validado' ? 'Publicado' : 'Modo reglas',
      nivel:
        datos?.clasificador.estado === 'validado'
          ? 3
          : datos?.clasificador.estado === 'no_validado'
            ? 2
            : 1,
      etiquetaNivel:
        datos?.clasificador.estado === 'validado'
          ? 'Nivel 3 · Maduro'
          : datos?.clasificador.estado === 'no_validado'
            ? 'Nivel 2 · Calibrando'
            : 'Nivel 1 · Inicial',
      datosRequeridos: '17+ tickets confirmados por categoría (mín. 2 categorías)',
      tiempoEstimado: datos?.clasificador.estado === 'validado' ? 'Listo y operando' : '2 a 4 semanas de uso regular',
      metricaActual:
        evaluacion?.metricas.f1_macro != null
          ? `F1 macro: ${numero(Math.round(evaluacion.metricas.f1_macro * 1000) / 10)}%`
          : `${numero((evaluacion?.metricas.entrenamiento ?? 0) + (evaluacion?.metricas.evaluacion ?? 0))} evaluados`,
      queNecesita: 'Confirmar la categoría correcta de cada ticket al atenderlo o cerrarlo.',
      icono: Tags,
      colorIcono: 'bg-indigo-500/15 text-indigo-700 dark:text-indigo-300',
    },
    {
      numero: 2,
      algoritmo: 'KNN + TF-IDF + Coseno',
      nombre: 'Tickets similares y soluciones',
      estado: 'trabajando',
      etiquetaEstado: 'Trabajando en vivo',
      nivel: 3,
      etiquetaNivel: 'Nivel 3 · Operativo',
      datosRequeridos: 'No requiere entrenamiento previo (mejora con 30+ soluciones)',
      tiempoEstimado: 'Inmediato (activo desde el día 1)',
      metricaActual: datos?.similitud.revisiones
        ? `${numero(datos.similitud.utiles)}/${numero(datos.similitud.revisiones)} útiles`
        : 'Motor activo',
      queNecesita: 'Registrar soluciones claras al cerrar tickets y calificar si fueron útiles.',
      icono: BookOpenCheck,
      colorIcono: 'bg-cyan-500/15 text-cyan-700 dark:text-cyan-300',
    },
    {
      numero: 3,
      algoritmo: 'Regresión lineal',
      nombre: 'Pronóstico de volumen futuro',
      estado: proyeccion?.estado === 'validado' ? 'trabajando' : 'esperando',
      etiquetaEstado: proyeccion?.estado === 'validado' ? 'Proyectando' : `${pctProyeccion}% avance`,
      nivel: proyeccion?.estado === 'validado' ? 3 : pctProyeccion >= 40 ? 2 : 1,
      etiquetaNivel:
        proyeccion?.estado === 'validado'
          ? 'Nivel 3 · Validado'
          : pctProyeccion >= 40
            ? 'Nivel 2 · En aprendizaje'
            : 'Nivel 1 · Inicial',
      datosRequeridos: `${numero(diasProyeccion)} de ${numero(reqProyeccion)} días continuos de historial`,
      tiempoEstimado:
        proyeccion?.estado === 'validado'
          ? 'Listo y proyectando a 30 días'
          : `~${numero(faltanDiasProyeccion)} días (~${numero(mesesRestantesProy)} ${mesesRestantesProy === 1 ? 'mes' : 'meses'})`,
      metricaActual:
        proyeccion?.estado === 'validado' && proyeccion.metodo
          ? `MAE: ${new Intl.NumberFormat('es-PE', { maximumFractionDigits: 2 }).format(proyeccion.mae[proyeccion.metodo])} tkt/día`
          : `${numero(diasProyeccion)} / ${numero(reqProyeccion)} días`,
      queNecesita: 'Mantener el registro continuo de tickets cada semana sin interrupciones.',
      progreso: proyeccion?.estado === 'validado' ? 100 : pctProyeccion,
      icono: TrendingUp,
      colorIcono: 'bg-blue-500/15 text-blue-700 dark:text-blue-300',
    },
    {
      numero: 4,
      algoritmo: 'Regresión logística',
      nombre: 'Riesgo de falla a 90 días',
      estado:
        prediccionEquipos?.estado === 'validado'
          ? 'trabajando'
          : prediccionEquipos?.estado === 'no_validado'
            ? 'parcial'
            : 'esperando',
      etiquetaEstado:
        prediccionEquipos?.estado === 'validado'
          ? 'Prediciendo'
          : prediccionEquipos?.estado === 'no_validado'
            ? 'En validación'
            : 'Recopilando',
      nivel:
        prediccionEquipos?.estado === 'validado'
          ? 3
          : prediccionEquipos?.estado === 'no_validado'
            ? 2
            : 1,
      etiquetaNivel:
        prediccionEquipos?.estado === 'validado'
          ? 'Nivel 3 · Validado'
          : prediccionEquipos?.estado === 'no_validado'
            ? 'Nivel 2 · Calibrando'
            : 'Nivel 1 · Inicial',
      datosRequeridos: '40+ equipos con historial de fallas (ventana de 90 días)',
      tiempoEstimado:
        prediccionEquipos?.estado === 'validado'
          ? 'Listo en cada ficha de equipo'
          : '3 a 6 meses de operación con equipos vinculados',
      metricaActual: `${numero(prediccionEquipos?.familias?.filter((f) => f.tickets_12m > 0).length ?? 0)} familias con fallas`,
      queNecesita: 'Vincular siempre el equipo afectado al registrar o atender cada ticket.',
      icono: Cpu,
      colorIcono: 'bg-violet-500/15 text-violet-700 dark:text-violet-300',
    },
    {
      numero: 5,
      algoritmo: 'DBSCAN',
      nombre: 'Incidencias colectivas',
      estado: (datos?.colectivas.items.length ?? 0) > 0 ? 'alerta' : 'trabajando',
      etiquetaEstado:
        (datos?.colectivas.items.length ?? 0) > 0
          ? `${numero(datos?.colectivas.items.length ?? 0)} alertas`
          : 'Trabajando en vivo',
      nivel: 3,
      etiquetaNivel: 'Nivel 3 · Operativo',
      datosRequeridos: 'Sin entrenamiento previo (alerta con ≥ 3 tickets en ≥ 2 oficinas)',
      tiempoEstimado: 'Inmediato (vigilancia activa)',
      metricaActual: `${numero(datos?.colectivas.tickets_analizados ?? 0)} tickets revisados`,
      queNecesita: 'Indicar correctamente la zona, oficina y descripción del problema en cada reporte.',
      icono: Network,
      colorIcono: 'bg-amber-500/15 text-amber-700 dark:text-amber-300',
    },
    {
      numero: 6,
      algoritmo: 'Isolation Forest',
      nombre: 'Detección de anomalías',
      estado:
        (datos?.atipicos.items.length ?? 0) > 0
          ? 'alerta'
          : (datos?.atipicos.suficientes ?? 0) > 0
            ? 'trabajando'
            : 'esperando',
      etiquetaEstado:
        (datos?.atipicos.items.length ?? 0) > 0
          ? `${numero(datos?.atipicos.items.length ?? 0)} anomalías`
          : (datos?.atipicos.suficientes ?? 0) > 0
            ? 'Trabajando en vivo'
            : 'Aprendiendo base',
      nivel: (datos?.atipicos.suficientes ?? 0) > 0 ? 3 : 1,
      etiquetaNivel:
        (datos?.atipicos.suficientes ?? 0) > 0 ? 'Nivel 3 · Vigilancia activa' : 'Nivel 1 · Aprendiendo ritmo',
      datosRequeridos: '56 días de historial y ≥ 12 días con tickets por oficina',
      tiempoEstimado:
        (datos?.atipicos.suficientes ?? 0) > 0
          ? `Activo en ${numero(datos?.atipicos.suficientes ?? 0)} oficinas`
          : '~2 meses (56 días) por oficina',
      metricaActual: `${numero(datos?.atipicos.suficientes ?? 0)} oficinas monitoreadas`,
      queNecesita: 'Registrar todos los tickets con su oficina correcta para conocer el ritmo normal.',
      icono: Radar,
      colorIcono: 'bg-rose-500/15 text-rose-700 dark:text-rose-300',
    },
  ]

  const activosAhora = modelos.filter((m) => m.estado === 'trabajando' || m.estado === 'alerta').length
  const enPreparacion = modelos.length - activosAhora

  function botonesRevision(senal: Senal) {
    return (
      <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2 border-t border-border/70 pt-2.5">
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            disabled={revision.isPending}
            aria-pressed={senal.mi_revision === true}
            onClick={() => revision.mutate({ senal, util: true })}
            className={cn(
              'inline-flex items-center gap-1 rounded-full border px-2.5 py-1 text-xs font-semibold transition-colors',
              senal.mi_revision === true
                ? 'border-emerald-500/50 bg-emerald-500/15 text-emerald-800 dark:text-emerald-200'
                : 'border-border bg-surface text-muted-foreground hover:border-emerald-500/40 hover:text-foreground',
            )}
          >
            <ThumbsUp size={12} aria-hidden="true" />
            Útil
          </button>
          <button
            type="button"
            disabled={revision.isPending}
            aria-pressed={senal.mi_revision === false}
            onClick={() => revision.mutate({ senal, util: false })}
            className={cn(
              'inline-flex items-center gap-1 rounded-full border px-2.5 py-1 text-xs font-semibold transition-colors',
              senal.mi_revision === false
                ? 'border-rose-500/50 bg-rose-500/15 text-rose-700 dark:text-rose-200'
                : 'border-border bg-surface text-muted-foreground hover:border-rose-500/40 hover:text-foreground',
            )}
          >
            <ThumbsDown size={12} aria-hidden="true" />
            No útil
          </button>
        </div>
        <span className="text-[11px] tabular-nums text-muted-foreground">
          {numero(senal.utiles)} de {numero(senal.revisiones)} útiles
        </span>
      </div>
    )
  }

  return (
    <div className="flex flex-col gap-4">
      {/* ══ PANEL 1: ESTADO Y NIVEL DE APRENDIZAJE DE LOS 6 MODELOS IA ══ */}
      <Panel
        titulo={
          <span className="flex flex-wrap items-center gap-2">
            <BrainCircuit size={18} className="text-primary-strong" aria-hidden="true" />
            <span>Entrenamiento y estado de tus 6 modelos de IA</span>
            <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-500/35 bg-emerald-500/12 px-2.5 py-0.5 text-xs font-bold text-emerald-800 dark:text-emerald-200">
              <span className="size-1.5 rounded-full bg-emerald-500" aria-hidden="true" />
              {numero(activosAhora)} operando en vivo
            </span>
            {enPreparacion > 0 ? (
              <span className="inline-flex items-center rounded-full border border-blue-500/35 bg-blue-500/10 px-2.5 py-0.5 text-xs font-semibold text-blue-800 dark:text-blue-200">
                {numero(enPreparacion)} en aprendizaje
              </span>
            ) : null}
          </span>
        }
        descripcion="Nivel de aprendizaje, datos mínimos requeridos, tiempo estimado para madurar y qué hacer para entrenar cada algoritmo."
        acciones={
          <span
            className={cn(
              'inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs font-semibold whitespace-nowrap',
              llmDisponible
                ? 'border-emerald-500/35 bg-emerald-500/12 text-emerald-800 dark:text-emerald-200'
                : 'border-border bg-surface-2 text-muted-foreground',
            )}
          >
            <CheckCircle2 size={13} aria-hidden="true" />
            {llmDisponible ? 'IA local + asistente externo' : '100% IA local en servidor'}
          </span>
        }
      >
        {consultaPanel.isPending ? (
          <SkeletonPanel filas={3} />
        ) : consultaPanel.isError ? (
          <ErrorState
            compacto
            mensaje="No pudimos cargar el estado de los modelos locales."
            alReintentar={() => void consultaPanel.refetch()}
          />
        ) : (
          <div className="grid grid-cols-1 gap-3.5 md:grid-cols-2 xl:grid-cols-3">
            {modelos.map((modelo) => {
              const IconoModelo = modelo.icono
              const estilos = estiloEstado(modelo.estado)
              return (
                <article
                  key={modelo.numero}
                  className={cn(
                    'flex min-w-0 flex-col justify-between rounded-xl border border-border border-t-2 bg-surface p-4 shadow-2xs transition-all hover:border-primary/40 hover:shadow-xs',
                    estilos.borde,
                  )}
                >
                  <div>
                    {/* Cabecera: algoritmo + estado */}
                    <div className="flex items-start justify-between gap-2">
                      <div className="flex min-w-0 items-center gap-2.5">
                        <span
                          className={cn(
                            'flex size-9 shrink-0 items-center justify-center rounded-xl',
                            modelo.colorIcono,
                          )}
                        >
                          <IconoModelo size={17} aria-hidden="true" />
                        </span>
                        <div className="min-w-0">
                          <p className="truncate text-sm font-bold text-foreground">{modelo.algoritmo}</p>
                          <p className="truncate text-xs font-medium text-muted-foreground">{modelo.nombre}</p>
                        </div>
                      </div>
                      <span
                        className={cn(
                          'inline-flex shrink-0 items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-[10px] font-bold whitespace-nowrap',
                          estilos.chip,
                        )}
                      >
                        <span className={cn('size-1.5 rounded-full', estilos.punto)} aria-hidden="true" />
                        {modelo.etiquetaEstado}
                      </span>
                    </div>

                    {/* Indicador visual de Nivel de Aprendizaje (3 segmentos) */}
                    <div className="mt-3 flex items-center justify-between gap-2">
                      <span className="text-[11px] font-bold text-foreground">{modelo.etiquetaNivel}</span>
                      <div className="flex items-center gap-1" aria-label={`Nivel ${modelo.nivel} de 3`}>
                        {[1, 2, 3].map((paso) => (
                          <span
                            key={paso}
                            className={cn(
                              'h-1.5 w-6 rounded-full',
                              paso <= modelo.nivel ? estilos.barraNivel : 'bg-border',
                            )}
                          />
                        ))}
                      </div>
                    </div>

                    {typeof modelo.progreso === 'number' && modelo.progreso < 100 ? (
                      <div className="mt-2">
                        <div className="h-1.5 w-full overflow-hidden rounded-full bg-border">
                          <div
                            className="h-full rounded-full bg-blue-500 transition-all"
                            style={{ width: `${Math.max(4, modelo.progreso)}%` }}
                          />
                        </div>
                      </div>
                    ) : null}

                    {/* Datos requeridos + Tiempo estimado */}
                    <dl className="mt-3 space-y-1.5 rounded-lg border border-border/70 bg-surface-2/45 p-2.5 text-[11px]">
                      <div className="flex items-start gap-1.5">
                        <Database size={12} className="mt-0.5 shrink-0 text-primary-strong" aria-hidden="true" />
                        <div className="min-w-0">
                          <dt className="inline font-bold text-foreground">Requiere: </dt>
                          <dd className="inline text-muted-foreground">{modelo.datosRequeridos}</dd>
                        </div>
                      </div>
                      <div className="flex items-start gap-1.5">
                        <Clock size={12} className="mt-0.5 shrink-0 text-primary-strong" aria-hidden="true" />
                        <div className="min-w-0">
                          <dt className="inline font-bold text-foreground">Tiempo estimado: </dt>
                          <dd className="inline text-muted-foreground">{modelo.tiempoEstimado}</dd>
                        </div>
                      </div>
                    </dl>
                  </div>

                  {/* Qué hacer para entrenarlo mejor + métrica actual */}
                  <div className="mt-3 flex flex-col gap-1.5 border-t border-border/70 pt-2.5 text-[11px]">
                    <p className="flex items-start gap-1.5 text-foreground/90">
                      <Lightbulb size={12} className="mt-0.5 shrink-0 text-amber-500" aria-hidden="true" />
                      <span>{modelo.queNecesita}</span>
                    </p>
                    <p className="text-right font-semibold tabular-nums text-muted-foreground">
                      Hoy: <span className="text-foreground">{modelo.metricaActual}</span>
                    </p>
                  </div>
                </article>
              )
            })}
          </div>
        )}

        {datos?.clasificador.evaluaciones.length ? (
          <details className="mt-3.5 rounded-xl border border-border bg-surface-2/40 px-3.5 py-2.5 text-xs">
            <summary className="cursor-pointer font-semibold text-primary-strong">
              Ver historial de evaluaciones del clasificador SVM (LinearSVC)
            </summary>
            <ul className="mt-2 divide-y divide-border">
              {datos.clasificador.evaluaciones.slice(0, 5).map((item) => (
                <li key={item.version} className="flex flex-wrap items-center justify-between gap-2 py-2">
                  <div>
                    <p className="font-semibold text-foreground">
                      {fechaNumerica(item.evaluado_en)} · <span className="font-mono">{item.version.slice(0, 8)}</span>
                      {item.version === datos.clasificador.publicada ? (
                        <span className="ml-1.5 rounded-full bg-emerald-500/15 px-2 py-0.5 text-[10px] font-bold text-emerald-700 dark:text-emerald-300">
                          Publicada
                        </span>
                      ) : null}
                    </p>
                    <p className="text-muted-foreground">{item.motivo}</p>
                  </div>
                  <div className="text-right tabular-nums text-muted-foreground">
                    <p>{numero(item.metricas.evaluacion)} evaluados</p>
                    {item.metricas.f1_macro != null ? (
                      <p className="font-bold text-foreground">
                        F1 macro: {numero(Math.round(item.metricas.f1_macro * 1000) / 10)}%
                      </p>
                    ) : null}
                  </div>
                </li>
              ))}
            </ul>
          </details>
        ) : null}
      </Panel>

      {/* ══ PANEL 2: SEÑALES DETECTADAS (DBSCAN + ISOLATION FOREST) ══ */}
      {datos ? (
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
          <Panel
            titulo={
              <span className="flex items-center gap-2">
                <Network size={17} className="text-amber-600 dark:text-amber-400" aria-hidden="true" />
                <span>Incidencias colectivas</span>
                <span className="rounded-full border border-amber-500/35 bg-amber-500/12 px-2 py-0.5 text-[10px] font-bold text-amber-800 dark:text-amber-200">
                  DBSCAN
                </span>
              </span>
            }
            descripcion={`${numero(datos.colectivas.tickets_analizados)} tickets analizados del ${fechaNumerica(datos.colectivas.desde)} al ${fechaNumerica(datos.colectivas.hasta)}.`}
          >
            {datos.colectivas.items.length === 0 ? (
              <div className="flex items-center gap-2.5 rounded-xl border border-dashed border-border bg-surface-2/40 p-4 text-xs text-muted-foreground">
                <CheckCircle2 size={16} className="shrink-0 text-emerald-600 dark:text-emerald-400" aria-hidden="true" />
                <span>Sin incidencias colectivas detectadas en los últimos 7 días.</span>
              </div>
            ) : (
              <div className="flex flex-col gap-3">
                {datos.colectivas.items.slice(0, 5).map((senal) => (
                  <div key={senal.id} className="rounded-xl border border-amber-500/30 bg-amber-500/6 p-3.5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <p className="text-sm font-bold text-foreground">
                        {senal.categoria} · {senal.zona}
                      </p>
                      <span className="rounded-full bg-amber-500/15 px-2.5 py-0.5 text-xs font-bold text-amber-800 dark:text-amber-200">
                        {plural(senal.total, 'ticket', 'tickets')}
                      </span>
                    </div>
                    <p className="mt-1 text-xs text-muted-foreground">{senal.oficinas.join(', ')}</p>
                    <div className="mt-2 flex flex-wrap gap-1.5">
                      {senal.tickets.map((ticket) => (
                        <button
                          key={ticket.id}
                          type="button"
                          onClick={() => setTicketRapidoId(ticket.id)}
                          className="rounded-md border border-primary/30 bg-surface px-2 py-0.5 font-mono text-[11px] font-bold text-primary-strong transition-colors hover:bg-primary/10"
                        >
                          {ticket.codigo}
                        </button>
                      ))}
                    </div>
                    {botonesRevision(senal)}
                  </div>
                ))}
              </div>
            )}
          </Panel>

          <Panel
            titulo={
              <span className="flex items-center gap-2">
                <Radar size={17} className="text-rose-600 dark:text-rose-400" aria-hidden="true" />
                <span>Aumentos atípicos por oficina</span>
                <span className="rounded-full border border-rose-500/35 bg-rose-500/12 px-2 py-0.5 text-[10px] font-bold text-rose-700 dark:text-rose-200">
                  Isolation Forest
                </span>
              </span>
            }
            descripcion={
              datos.atipicos.suficientes
                ? `${numero(datos.atipicos.suficientes)} oficinas con historial suficiente para detectar picos anómalos.`
                : 'Se requieren 12 días con reportes dentro de 56 días por oficina para detectar anomalías.'
            }
          >
            {datos.atipicos.items.length === 0 ? (
              <div className="flex items-center gap-2.5 rounded-xl border border-dashed border-border bg-surface-2/40 p-4 text-xs text-muted-foreground">
                <CheckCircle2 size={16} className="shrink-0 text-emerald-600 dark:text-emerald-400" aria-hidden="true" />
                <span>
                  {datos.atipicos.suficientes
                    ? 'Sin picos anómalos detectados en las oficinas evaluadas.'
                    : 'Historial aún en acumulación para activar alertas por oficina.'}
                </span>
              </div>
            ) : (
              <div className="flex flex-col gap-3">
                {datos.atipicos.items.slice(0, 5).map((senal) => (
                  <div key={senal.id} className="rounded-xl border border-rose-500/30 bg-rose-500/6 p-3.5">
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div className="min-w-0">
                        <Link
                          className="inline-flex items-center gap-1.5 text-sm font-bold text-foreground hover:text-primary-strong hover:underline"
                          to={`/panel/tickets${consulta({
                            vista: 'todos_estados',
                            oficina_id: senal.oficina_id,
                            fecha_desde: senal.dia,
                            fecha_hasta: senal.dia,
                          })}`}
                        >
                          <Building2 size={13} className="shrink-0 text-rose-600 dark:text-rose-400" aria-hidden="true" />
                          <span className="truncate">{senal.oficina}</span>
                          <ExternalLink size={12} className="shrink-0" aria-hidden="true" />
                        </Link>
                        <p className="mt-1 text-xs text-muted-foreground">
                          <AlertTriangle size={11} className="mr-1 inline text-rose-600 dark:text-rose-400" aria-hidden="true" />
                          {numero(senal.total)} tickets el {fechaNumerica(senal.dia)} (mediana habitual: {numero(senal.referencia_mediana)})
                        </p>
                      </div>
                    </div>
                    {botonesRevision(senal)}
                  </div>
                ))}
              </div>
            )}
          </Panel>
        </div>
      ) : null}

      {revision.isError ? (
        <p role="alert" className="text-sm text-destructive">
          No se guardó la revisión. Vuelve a intentarlo.
        </p>
      ) : null}

      {ticketRapidoId ? (
        <TicketEnVistaRapida
          id={ticketRapidoId}
          regreso={() => ({ url: `${pathname}${search}`, posicion: window.scrollY })}
          cerrar={() => setTicketRapidoId(null)}
          restaurarFoco={() => undefined}
        />
      ) : null}
    </div>
  )
}
