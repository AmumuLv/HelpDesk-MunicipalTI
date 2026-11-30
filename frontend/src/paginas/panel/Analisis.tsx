/**
 * Análisis IA: dos pestañas claras — Paneles ejecutivos y Consultas de datos.
 *
 * Presenta KPIs ejecutivos con guía compacta (`?`), el estado de entrenamiento de
 * los 6 modelos locales de IA, señales DBSCAN / Isolation Forest y gráficos
 * corporativos personalizados con iconos, etiquetas discretas de IA y tablas azules.
 */

import {
  Activity,
  AlertTriangle,
  BarChart3,
  Building2,
  Calendar,
  Cpu,
  MapPin,
  MessageSquareText,
  Monitor,
  RefreshCw,
  ScanLine,
  ShieldCheck,
  Star,
  Tag,
  Tags,
  TicketCheck,
  Timer,
  TrendingUp,
  UserRound,
} from 'lucide-react'
import { useEffect, useMemo, useState } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router-dom'

import type { PanelAnalitica } from '../../api/tipos'
import { useEstadoIa, usePanelAnalitica, usePrediccionEquipos } from '../../api/hooks'
import { Button } from '../../componentes/base/Button'
import { ErrorState, Nota, SkeletonPanel } from '../../componentes/base/Estructura'
import { AsistenteAnalisis } from '../../componentes/dominio/AsistenteAnalisis'
import { DataTable, Paginacion } from '../../componentes/dominio/DataTable'
import { SelectorPeriodoRico } from '../../componentes/dominio/FiltrosRicos'
import { IconoTipoEquipo } from '../../componentes/dominio/IconoTipoEquipo'
import { KpiCard, KpiPorcentaje } from '../../componentes/dominio/KpiCard'
import { GuiaIndicador } from '../../componentes/dominio/LecturaAnalisis'
import { PrevencionAnalisis } from '../../componentes/dominio/PrevencionAnalisis'
import { BarrasCampos, ChartCard, GraficoLinea, SinDatos, type TonoBarra } from '../../componentes/graficos/Graficos'
import { MosaicoGraficos } from '../../componentes/graficos/MosaicoGraficos'
import { duracionLegible, fechaNumerica, numero } from '../../dominio/formato'
import { cn } from '../../lib/cn'
import './Analisis.css'

const PERIODOS = [
  { valor: '7d', etiqueta: 'Últimos 7 días' },
  { valor: '30d', etiqueta: 'Últimos 30 días' },
  { valor: '90d', etiqueta: 'Últimos 90 días' },
  { valor: '365d', etiqueta: 'Último año' },
  { valor: 'mes', etiqueta: 'Este mes' },
  { valor: 'mes_anterior', etiqueta: 'Mes anterior' },
  { valor: 'anio', etiqueta: 'Este año' },
]

export function Analisis() {
  const [parametros, setParametros] = useSearchParams()
  const pestana = parametros.get('tab') === 'asistente' ? 'asistente' : 'paneles'
  const periodo = PERIODOS.some((p) => p.valor === parametros.get('periodo')) ? parametros.get('periodo')! : '30d'
  const cambiar = (clave: string, valor: string) => {
    const siguientes = new URLSearchParams(parametros)
    siguientes.set(clave, valor)
    setParametros(siguientes)
  }
  const consultar = (pregunta: string) => {
    const siguientes = new URLSearchParams(parametros)
    siguientes.set('tab', 'asistente')
    siguientes.set('pregunta', pregunta)
    siguientes.delete('conversacion')
    setParametros(siguientes)
  }

  const panel = usePanelAnalitica({ periodo })
  const prediccion = usePrediccionEquipos()
  const estadoIa = useEstadoIa()
  const [paginaConjuntos, setPaginaConjuntos] = useState(1)
  const conjuntos = useMemo(() => panel.data?.ranking_conjuntos?.items ?? [], [panel.data?.ranking_conjuntos?.items])

  useEffect(() => {
    document.title = 'Análisis IA · Mesa de Ayuda TI'
  }, [])

  const kpis = panel.data?.kpis
  const rango = kpis?.periodo

  // Solo oficinas con al menos 1 SLA vencido, ordenadas de mayor a menor
  const slaVencidosLimpios = useMemo(
    () =>
      (panel.data?.riesgo_sla_oficina?.items ?? [])
        .filter((fila) => fila.vencidos > 0)
        .sort((a, b) => b.vencidos - a.vencidos),
    [panel.data?.riesgo_sla_oficina?.items],
  )

  // Unifica causas duplicadas (ej. "Internet / Red") y ordena de mayor a menor
  const causasAgrupadas = useMemo(() => {
    const mapa = new Map<string, { etiqueta: string; valor: number }>()
    for (const fila of panel.data?.causas?.items ?? []) {
      const etiqueta = etiquetaCausa(fila.categoria, fila.problema)
      const clave = etiqueta.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim()
      const existente = mapa.get(clave)
      if (existente) existente.valor += fila.total
      else mapa.set(clave, { etiqueta, valor: fila.total })
    }
    return [...mapa.values()].sort((a, b) => b.valor - a.valor)
  }, [panel.data?.causas?.items])

  // Solo familias con incidencias registradas (> 0), ordenadas por tasa de incidencia
  const familiasActivas = useMemo(
    () =>
      (prediccion.data?.familias ?? [])
        .filter((f) => f.tickets_12m > 0)
        .sort((a, b) => b.tasa_falla - a.tasa_falla || b.tickets_12m - a.tickets_12m),
    [prediccion.data?.familias],
  )

  const hayProgramasEnConjuntos = useMemo(
    () => conjuntos.some((c) => (c.programas ?? 0) > 0),
    [conjuntos],
  )

  const panelFamilias = (
    <ChartCard
      titulo="Incidencias por familia de equipos"
      descripcion="Historial observado de los últimos 12 meses por tipo de equipo."
      icono={<Cpu size={16} className="text-violet-600 dark:text-violet-400" aria-hidden="true" />}
      etiquetaIa="Regresión logística · 90d"
      columnaEtiqueta="Familia de equipo"
      acciones={
        <GuiaIndicador
          titulo="Incidencias por familia"
          significado="Porcentaje de equipos de cada tipo que registraron al menos una incidencia en 12 meses."
          calculo="Equipos con incidencia ÷ total de equipos de ese tipo × 100. Sirve como base para el modelo de Regresión logística."
          limite="Un ticket no siempre implica daño físico; varias incidencias de un mismo equipo cuentan una sola vez."
        />
      }
      tabla={(prediccion.data?.familias ?? []).map((f) => ({
        etiqueta: f.tipo || 'Sin tipo',
        valor: `${Math.round(f.tasa_falla * 1000) / 10}% (${f.tickets_12m} ${f.tickets_12m === 1 ? 'ticket' : 'tickets'} / ${f.activos} ${f.activos === 1 ? 'equipo' : 'equipos'})`,
      }))}
    >
      {prediccion.isPending ? (
        <SkeletonPanel filas={3} />
      ) : prediccion.isError ? (
        <ErrorState compacto mensaje="No pudimos cargar el historial de equipos." alReintentar={() => void prediccion.refetch()} />
      ) : !familiasActivas.length ? (
        <SinDatos
          titulo="Sin incidencias vinculadas a equipos"
          descripcion="Vincula tickets a equipos del inventario para consultar tasas por familia."
        />
      ) : (
        <BarrasCampos
          unidad="%"
          sufijo="%"
          maximo={100}
          tono="warn"
          anchoEtiqueta="w-2/5"
          datos={familiasActivas.map((f) => ({
            etiqueta: f.tipo || 'Sin tipo',
            valor: Math.round(f.tasa_falla * 1000) / 10,
            detalle: `${numero(f.tickets_12m)} ${f.tickets_12m === 1 ? 'ticket' : 'tickets'} / ${numero(f.activos)} ${f.activos === 1 ? 'equipo' : 'equipos'}`,
            icono: <IconoTipoEquipo tipo={f.tipo} tamano={14} />,
          }))}
          pie={`Mostrando ${numero(familiasActivas.length)} familias con incidencias (el listado completo está en la tabla).`}
        />
      )}
    </ChartCard>
  )

  return (
    <div className="analisis-centro">
      {/* Cabecera ejecutiva */}
      <header className="analisis-cabecera">
        <div className="min-w-0">
          <h1 className="text-2xl font-bold tracking-tight text-foreground sm:text-[1.75rem]">Análisis IA</h1>
          <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted-foreground">
            <span>Indicadores ejecutivos, modelos locales de IA y tendencias por unidad orgánica.</span>
            {kpis?.periodo ? (
              <span className="cifra inline-flex items-center gap-1 rounded-full border border-border bg-surface-2 px-2.5 py-0.5 font-semibold text-foreground">
                <Calendar size={12} className="text-primary-strong" aria-hidden="true" />
                {fechaNumerica(kpis.periodo.desde)} — {fechaNumerica(kpis.periodo.hasta)}
              </span>
            ) : null}
          </div>
        </div>
        <div className="analisis-cabecera-filtros">
          <div className="w-48">
            <SelectorPeriodoRico
              etiqueta="Periodo"
              valor={periodo}
              alCambiar={(valor) => cambiar('periodo', valor)}
              opciones={PERIODOS}
            />
          </div>
          <Button
            variante="primario"
            icono={<RefreshCw size={15} />}
            disabled={panel.isFetching || prediccion.isFetching}
            onClick={() => {
              void panel.refetch()
              void prediccion.refetch()
              void estadoIa.refetch()
            }}
          >
            Actualizar
          </Button>
        </div>
      </header>

      {/* Navegación por pestañas segmentadas con iconos */}
      <nav
        aria-label="Secciones de Análisis IA"
        className="mb-4 flex flex-wrap items-center gap-1.5 rounded-xl border border-border bg-surface-2/60 p-1.5"
      >
        {(
          [
            { valor: 'paneles', etiqueta: 'Paneles ejecutivos', icono: BarChart3 },
            { valor: 'asistente', etiqueta: 'Consultas de datos', icono: MessageSquareText },
          ] as const
        ).map((item) => {
          const IconoTab = item.icono
          const activa = pestana === item.valor
          return (
            <button
              key={item.valor}
              type="button"
              onClick={() => cambiar('tab', item.valor)}
              aria-current={activa ? 'page' : undefined}
              className={cn(
                'inline-flex items-center gap-2 rounded-lg px-3.5 py-2 text-sm font-semibold transition-all',
                activa
                  ? 'bg-surface text-primary-strong shadow-xs ring-1 ring-primary/30'
                  : 'text-muted-foreground hover:bg-surface/60 hover:text-foreground',
              )}
            >
              <IconoTab size={16} aria-hidden="true" />
              <span>{item.etiqueta}</span>
            </button>
          )
        })}
      </nav>

      {pestana === 'paneles' ? (
        <div className="flex flex-col gap-5">
          {panel.isPending ? (
            <SkeletonPanel filas={6} />
          ) : panel.isError ? (
            <ErrorState mensaje="No pudimos cargar el análisis." detalle={panel.error.message} alReintentar={() => void panel.refetch()} />
          ) : (
            <>
              {kpis?.suficiente_datos === false ? (
                <Nota tono="aviso" titulo="Datos insuficientes para este periodo">
                  <p>
                    Hay pocos tickets en {periodo === '30d' ? 'los últimos 30 días' : 'el periodo elegido'} para concluir
                    algo con confianza. Los recuentos siguen disponibles; las estimaciones requieren más historial.
                  </p>
                </Nota>
              ) : null}

              {/* KPIs principales con guía discreta (`?`) sin barras inferiores */}
              <section aria-label="Indicadores principales" className="space-y-3">
                <div className="analisis-kpi-franja">
                  <div className="analisis-indicator">
                    <KpiCard
                      etiqueta="Tickets del periodo"
                      valor={kpis?.tickets_analizados}
                      tono="primario"
                      icono={<Activity size={16} />}
                      detalle="Del total activo creado en el rango elegido"
                    />
                    <div className="analisis-indicator-guia">
                      <GuiaIndicador
                        discreto
                        significado="Cuántos reportes nuevos se registraron."
                        calculo="Cuenta los tickets cuya fecha de creación está dentro del intervalo; excluye eliminados."
                        limite="Una subida de reportes no demuestra que la atención haya empeorado."
                        pregunta="¿Hay más tickets que en el periodo anterior?"
                        alPreguntar={consultar}
                      />
                    </div>
                  </div>

                  <div className="analisis-indicator">
                    <KpiCard
                      etiqueta="Cerrados"
                      valor={kpis?.cerrados}
                      tono="exito"
                      icono={<TicketCheck size={16} />}
                      detalle={
                        kpis?.tickets_analizados
                          ? `${Math.round(((kpis.cerrados ?? 0) / kpis.tickets_analizados) * 100)}% del total del periodo`
                          : 'Tickets resueltos en el rango elegido'
                      }
                    />
                    <div className="analisis-indicator-guia">
                      <GuiaIndicador
                        discreto
                        significado="Cuántos de los tickets analizados terminaron su atención."
                        calculo="Cuenta los tickets creados en el periodo que actualmente tienen estado cerrado."
                        limite="No cuenta cierres hechos durante esas fechas si el ticket se creó antes."
                        pregunta="¿Cuántos tickets están abiertos y cerrados?"
                        alPreguntar={consultar}
                      />
                    </div>
                  </div>

                  <div className="analisis-indicator">
                    {kpis?.cumplimiento_sla == null ? (
                      <KpiCard
                        etiqueta="Cumplimiento de SLA"
                        valor="Sin datos"
                        tono="exito"
                        icono={<ShieldCheck size={16} />}
                        detalle="Sin tickets cerrados para calcularlo"
                      />
                    ) : (
                      <KpiPorcentaje
                        etiqueta="Cumplimiento de SLA"
                        porcentaje={kpis.cumplimiento_sla}
                        detalle={`${numero(kpis.cerrados_a_tiempo ?? kpis.casos_atendidos_anticipadamente)} de ${numero(kpis.cerrados)} cerrados dentro de plazo`}
                        tono={kpis.cumplimiento_sla >= 85 ? 'exito' : kpis.cumplimiento_sla >= 65 ? 'aviso' : 'peligro'}
                      />
                    )}
                    <div className="analisis-indicator-guia">
                      <GuiaIndicador
                        discreto
                        significado="Qué parte de los tickets cerrados figura dentro del plazo de atención."
                        calculo="Cerrados sin marca de incumplimiento ÷ total de cerrados analizados × 100."
                        limite="Depende de que los plazos SLA estén configurados y registrados correctamente."
                        pregunta="¿Cuál es el cumplimiento de SLA?"
                        alPreguntar={consultar}
                      />
                    </div>
                  </div>

                  <div className="analisis-indicator">
                    <KpiCard
                      etiqueta="Tiempo medio resolución"
                      valor={kpis?.tiempo_medio_resolucion_min == null ? 'Sin datos' : duracionLegible(kpis.tiempo_medio_resolucion_min)}
                      tono="aviso"
                      icono={<Timer size={16} />}
                      detalle={kpis?.muestras_tiempo != null ? `Basado en ${numero(kpis.muestras_tiempo)} registros con tiempo` : 'Solo tickets con tiempo informado'}
                    />
                    <div className="analisis-indicator-guia">
                      <GuiaIndicador
                        discreto
                        significado="Cuánto tardó en promedio la resolución registrada."
                        calculo="Suma los minutos informados y divide entre los tickets que tienen ese dato."
                        limite="Es un promedio histórico, no una promesa de cuánto tardará el próximo caso."
                        pregunta="¿Cuál es el tiempo promedio de resolución?"
                        alPreguntar={consultar}
                      />
                    </div>
                  </div>
                </div>

                {/* Franja secundaria compacta */}
                <div className="analisis-kpi-secundaria">
                  <div className="analisis-indicator">
                    <KpiCard
                      etiqueta="Satisfacción ciudadana"
                      valor={kpis?.satisfaccion_promedio == null ? 'Sin datos' : kpis.satisfaccion_promedio}
                      sufijo={kpis?.satisfaccion_promedio == null ? undefined : '/5'}
                      tono="exito"
                      icono={<Star size={16} />}
                      detalle={
                        kpis?.muestras_satisfaccion != null
                          ? `${numero(kpis.muestras_satisfaccion)} valoraciones recibidas en el periodo`
                          : 'Promedio de las valoraciones recibidas'
                      }
                    />
                    <div className="analisis-indicator-guia">
                      <GuiaIndicador
                        discreto
                        significado="Cómo calificaron la atención quienes enviaron una valoración."
                        calculo="Suma las valoraciones y divide entre la cantidad recibida, en escala de 1 a 5."
                        limite="Una muestra pequeña puede ser poco representativa."
                        pregunta="¿Cuál es la satisfacción del servicio?"
                        alPreguntar={consultar}
                      />
                    </div>
                  </div>

                  <div className="analisis-indicator">
                    {kpis?.precision_clasificacion == null ? (
                      <KpiCard
                        etiqueta="Precisión de clasificación IA"
                        valor="Sin datos"
                        tono="ia"
                        icono={<ScanLine size={16} />}
                        detalle="Confirma categorías en tickets para entrenar SVM (LinearSVC)"
                      />
                    ) : (
                      <KpiPorcentaje
                        etiqueta="Precisión de clasificación IA"
                        porcentaje={kpis.precision_clasificacion}
                        detalle={
                          kpis.retroalimentaciones_clasificacion != null
                            ? `${numero(kpis.retroalimentaciones_clasificacion)} evaluaciones registradas`
                            : 'Según evaluaciones registradas de la clasificación'
                        }
                        tono="ia"
                      />
                    )}
                    <div className="analisis-indicator-guia">
                      <GuiaIndicador
                        discreto
                        significado="Cuántas clasificaciones evaluadas se confirmaron como correctas."
                        calculo="Evaluaciones correctas ÷ evaluaciones registradas × 100."
                        limite="Sin evaluaciones registradas no se muestra un cero ficticio."
                        pregunta="¿Qué significa la precisión de clasificación?"
                        alPreguntar={consultar}
                      />
                    </div>
                  </div>
                </div>
              </section>

              {/* Centro de los 6 modelos de IA locales + señales DBSCAN e Isolation Forest */}
              <PrevencionAnalisis
                periodo={periodo}
                proyeccion={panel.data?.tendencia?.proyeccion}
                prediccionEquipos={prediccion.data}
                llmDisponible={estadoIa.data?.disponible}
              />

              {/* Grilla ejecutiva de gráficos */}
              <div className="analisis-section-title">
                <h2>Tendencia y distribución de incidencias</h2>
                <p>Haz clic en una barra o despliega la tabla para explorar el detalle.</p>
              </div>

              <MosaicoGraficos>
                {/* 8 columnas: Tickets por día + Regresión lineal */}
                <div className="flex min-w-0 flex-col gap-2.5">
                  <GraficoLinea
                    titulo="Tickets por día"
                    descripcion="Evolución diaria de casos registrados en el periodo."
                    icono={<TrendingUp size={16} className="text-blue-600 dark:text-blue-400" aria-hidden="true" />}
                    etiquetaIa="Regresión lineal"
                    columnaEtiqueta="Fecha"
                    unidad="tickets"
                    altura={275}
                    datos={lineaDelPanel(panel.data)}
                    acciones={
                      <GuiaIndicador
                        titulo="Tickets por día"
                        significado="Muestra qué días recibieron más reportes dentro del periodo elegido."
                        calculo="Cuenta los tickets creados cada día y alimenta la proyección por Regresión lineal."
                        limite="Un pico muestra más reportes, pero su causa se confirma en las alertas DBSCAN e Isolation Forest."
                      />
                    }
                  />
                  <ProyeccionVolumen datos={panel.data?.tendencia?.proyeccion} />
                </div>

                {/* 4 columnas: Oficinas con más tickets */}
                <RankingAnalisis
                  titulo="Oficinas con más tickets"
                  destino="oficinas"
                  rango={rango}
                  tono="real"
                  datos={(panel.data?.ranking_oficinas?.items ?? []).map((fila) => ({
                    id: fila.id || undefined,
                    etiqueta: fila.oficina ?? 'Sin oficina',
                    valor: fila.total,
                    detalle: (fila.criticas ?? 0) > 0 ? `${numero(fila.criticas ?? 0)} críticos` : undefined,
                  }))}
                />

                {/* 6 columnas: SLA vencidos por oficina */}
                <ChartCard
                  titulo="SLA vencidos por oficina"
                  descripcion="Oficinas con casos abiertos fuera de plazo (ordenadas de mayor a menor)."
                  icono={<AlertTriangle size={16} className="text-rose-600 dark:text-rose-400" aria-hidden="true" />}
                  columnaEtiqueta="Oficina"
                  sufijo="casos"
                  acciones={
                    <GuiaIndicador
                      titulo="SLA vencidos por oficina"
                      significado="Muestra en qué oficinas hay tickets abiertos cuyo plazo ya venció."
                      calculo="Compara la fecha límite de cada ticket abierto con la hora actual y oculta oficinas en 0."
                      limite="Los tickets sin fecha límite registrada no entran en este cálculo."
                    />
                  }
                  tabla={slaVencidosLimpios.map((f) => ({ etiqueta: f.nombre, valor: f.vencidos }))}
                >
                  {slaVencidosLimpios.length === 0 ? (
                    <SinDatos
                      titulo="Sin SLA vencidos en este periodo"
                      descripcion="Ninguna oficina presenta casos abiertos fuera de plazo."
                    />
                  ) : (
                    <GraficoBarrasInterno
                      tono="critical"
                      iconoPorDefecto={<Building2 size={13} aria-hidden="true" />}
                      datos={slaVencidosLimpios.slice(0, 8).map((fila) => ({
                        etiqueta: fila.nombre,
                        valor: fila.vencidos,
                      }))}
                    />
                  )}
                </ChartCard>

                {/* 6 columnas: Causas más frecuentes */}
                <ChartCard
                  titulo="Causas más frecuentes"
                  descripcion="Categorías y problemas más reportados en el periodo."
                  icono={<Tags size={16} className="text-indigo-600 dark:text-indigo-400" aria-hidden="true" />}
                  etiquetaIa="SVM · LinearSVC"
                  columnaEtiqueta="Causa / Categoría"
                  sufijo="casos"
                  acciones={
                    <GuiaIndicador
                      titulo="Causas más frecuentes"
                      significado="Agrupa los motivos de reporte más frecuentes unificando nombres repetidos."
                      calculo="Suma los tickets por categoría y problema. Cada categoría confirmada entrena a SVM (LinearSVC)."
                      limite="Clasificar los tickets en «Sin clasificar» acelera la precisión del clasificador automático."
                    />
                  }
                  tabla={causasAgrupadas}
                >
                  {causasAgrupadas.length === 0 ? (
                    <SinDatos titulo="Sin causas identificadas" />
                  ) : (
                    <GraficoBarrasInterno
                      tono="indigo"
                      iconoPorDefecto={<Tag size={13} aria-hidden="true" />}
                      datos={causasAgrupadas.slice(0, 8)}
                    />
                  )}
                </ChartCard>

                {/* 6 columnas: Zonas con más tickets */}
                <RankingAnalisis
                  titulo="Zonas con más tickets"
                  destino="zonas"
                  rango={rango}
                  tono="ai"
                  datos={(panel.data?.ranking_zonas?.items ?? []).map((fila) => ({
                    id: fila.id || undefined,
                    etiqueta: fila.zona,
                    valor: fila.total,
                  }))}
                />

                {/* 6 columnas: Computadoras con más incidencias */}
                <ChartCard
                  titulo="Computadoras con más incidencias"
                  descripcion="PC de escritorio con componentes y programas vinculados."
                  icono={<Monitor size={16} className="text-amber-600 dark:text-amber-400" aria-hidden="true" />}
                  etiquetaIa="Regresión logística"
                  tabla={[]}
                  acciones={
                    <GuiaIndicador
                      titulo="Computadoras con más incidencias"
                      significado="Muestra las PC de escritorio que concentran más reportes."
                      calculo="Agrupa cada ticket una sola vez por conjunto (incluyendo monitor, CPU y periféricos)."
                      limite="Las laptops y equipos independientes no se agrupan como conjuntos."
                    />
                  }
                >
                  <DataTable
                    datos={conjuntos.slice((paginaConjuntos - 1) * 6, paginaConjuntos * 6)}
                    claveFila={(c) => c.id}
                    permitirOrdenar={false}
                    columnas={[
                      {
                        accessorKey: 'nombre',
                        header: 'Computadora',
                        cell: ({ row }) => (
                          <div className="flex min-w-0 items-start gap-2.5">
                            <span className="mt-0.5 flex size-7 shrink-0 items-center justify-center rounded-lg bg-blue-500/12 text-blue-700 dark:bg-blue-500/20 dark:text-blue-300">
                              <Monitor size={14} aria-hidden="true" />
                            </span>
                            <div className="min-w-0 flex-1">
                              <p className="truncate font-bold text-foreground">{row.original.nombre}</p>
                              <p className="mt-0.5 flex items-center gap-1 truncate text-xs text-muted-foreground">
                                <Building2 size={11} className="shrink-0" aria-hidden="true" />
                                <span className="truncate">{row.original.oficina}</span>
                              </p>
                              <p className="mt-0.5 flex items-center gap-1 truncate text-xs">
                                <UserRound size={11} className="shrink-0 text-muted-foreground" aria-hidden="true" />
                                {row.original.responsable_id ? (
                                  <Link
                                    to={`/panel/usuarios/${row.original.responsable_id}`}
                                    className="truncate font-medium text-primary-strong hover:underline"
                                  >
                                    {row.original.responsable}
                                  </Link>
                                ) : (
                                  <span className="truncate text-muted-foreground">{row.original.responsable}</span>
                                )}
                              </p>
                            </div>
                          </div>
                        ),
                      },
                      {
                        accessorKey: 'total',
                        header: 'Tickets',
                        cell: ({ row }) => (
                          <Link
                            className="cifra inline-flex min-w-10 items-center justify-center rounded-full bg-blue-500/12 px-2.5 py-0.5 text-xs font-bold text-blue-800 hover:bg-blue-500/20 dark:bg-blue-500/20 dark:text-blue-200"
                            to={enlaceBandeja('conjunto_id', row.original.id, rango)}
                          >
                            {numero(row.original.total)}
                          </Link>
                        ),
                      },
                      ...(hayProgramasEnConjuntos
                        ? [{ accessorKey: 'programas' as const, header: 'Programas' }]
                        : []),
                      {
                        accessorKey: 'abiertos',
                        header: 'Abiertos',
                        cell: ({ row }) => (
                          <span
                            className={cn(
                              'cifra inline-flex min-w-10 items-center justify-center rounded-full px-2.5 py-0.5 text-xs font-bold',
                              row.original.abiertos > 0
                                ? 'bg-amber-500/15 text-amber-800 dark:bg-amber-500/20 dark:text-amber-200'
                                : 'bg-surface-2 text-muted-foreground',
                            )}
                          >
                            {numero(row.original.abiertos)}
                          </span>
                        ),
                      },
                    ]}
                  />
                  {conjuntos.length > 6 ? (
                    <div className="mt-3">
                      <Paginacion
                        pagina={paginaConjuntos}
                        totalPaginas={Math.ceil(conjuntos.length / 6)}
                        total={conjuntos.length}
                        porPagina={6}
                        alCambiar={setPaginaConjuntos}
                      />
                    </div>
                  ) : null}
                </ChartCard>

                {/* 12 columnas: Familias de equipos */}
                {panelFamilias}
              </MosaicoGraficos>
            </>
          )}
          {(panel.isPending || panel.isError) && panelFamilias}
        </div>
      ) : (
        <AsistenteAnalisis periodo={periodo} />
      )}
    </div>
  )
}

/** Serie diaria, manteniendo la fecha completa en los datos accesibles. */
const METODOS_VOLUMEN: Record<string, string> = {
  ultimo_valor: 'Último valor',
  promedio_historico: 'Promedio histórico',
  promedio_movil_28d: 'Promedio móvil de 28 días',
  mediana_movil_28d: 'Mediana móvil de 28 días',
  tendencia_lineal: 'Tendencia lineal',
  estacional_365d: 'Estacional de 365 días',
}

function ProyeccionVolumen({ datos }: { datos?: PanelAnalitica['tendencia']['proyeccion'] }) {
  if (!datos?.estado) return null
  const formatearError = new Intl.NumberFormat('es-PE', { maximumFractionDigits: 2 }).format
  return (
    <details className="rounded-xl border border-border bg-surface px-3.5 py-2.5 text-xs shadow-2xs">
      <summary className="flex cursor-pointer flex-wrap items-center justify-between gap-2 font-semibold text-foreground">
        <span className="inline-flex items-center gap-2">
          <TrendingUp size={14} className="text-blue-600 dark:text-blue-400" aria-hidden="true" />
          <span>Detalle de proyección (Regresión lineal)</span>
        </span>
        <span
          className={cn(
            'rounded-full border px-2.5 py-0.5 text-[11px] font-bold whitespace-nowrap',
            datos.estado === 'validado'
              ? 'border-emerald-500/35 bg-emerald-500/12 text-emerald-800 dark:text-emerald-200'
              : 'border-blue-500/35 bg-blue-500/12 text-blue-800 dark:text-blue-200',
          )}
        >
          {datos.estado === 'validado'
            ? 'Validado'
            : `${numero(datos.muestras ?? 0)} / ${numero(datos.minimo_requerido ?? 180)} días`}
        </span>
      </summary>
      <p className="mt-2 text-muted-foreground">{datos.mensaje}</p>
      {datos.estado === 'validado' && datos.metodo ? (
        <>
          <p className="mt-2">Historia del {fechaNumerica(datos.desde_observado)} al {fechaNumerica(datos.hasta_observado)}.</p>
          <p>{datos.horizonte_dias} días proyectados, del {fechaNumerica(datos.desde_proyeccion)} al {fechaNumerica(datos.hasta_proyeccion)}.</p>
          <p>{METODOS_VOLUMEN[datos.metodo] ?? datos.metodo}. Error medio de {formatearError(datos.mae[datos.metodo])} tickets por día.</p>
          <p className="mt-2 text-muted-foreground">{datos.limitacion}</p>
          <details className="my-3">
            <summary className="cursor-pointer font-medium text-primary-strong">Comparar error por método</summary>
            <div className="mt-2 overflow-x-auto rounded-lg border border-border">
              <table className="w-full text-left text-xs">
                <thead className="bg-blue-600 text-white dark:bg-blue-950/90">
                  <tr>
                    <th scope="col" className="p-2">Método</th>
                    <th scope="col" className="p-2">MAE</th>
                    {(datos.tramos ?? []).map((tramo) => (
                      <th key={tramo.desde} scope="col" className="p-2">
                        {fechaNumerica(tramo.desde)} – {fechaNumerica(tramo.hasta)}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {Object.entries(datos.mae)
                    .sort((a, b) => a[1] - b[1])
                    .map(([metodo, mae]) => (
                      <tr key={metodo}>
                        <th scope="row" className="p-2 font-medium">{METODOS_VOLUMEN[metodo] ?? metodo}</th>
                        <td className="cifra p-2 font-semibold">{formatearError(mae)}</td>
                        {(datos.tramos ?? []).map((tramo) => (
                          <td key={tramo.desde} className="cifra p-2">
                            {tramo.mae[metodo] === undefined ? '—' : formatearError(tramo.mae[metodo])}
                          </td>
                        ))}
                      </tr>
                    ))}
                </tbody>
              </table>
            </div>
          </details>
          <ul className="mt-2 grid gap-1 sm:grid-cols-2" aria-label="Tickets proyectados por día">
            {datos.proyectado.map((punto) => (
              <li key={punto.fecha}>{fechaNumerica(punto.fecha)} · {punto.valor} tickets</li>
            ))}
          </ul>
        </>
      ) : null}
    </details>
  )
}

function lineaDelPanel(panel: { tendencia?: { serie?: { fecha?: string; valor?: number }[] } } | undefined) {
  return (panel?.tendencia?.serie ?? []).map((punto) => ({ etiqueta: punto.fecha ?? '', valor: Number(punto.valor ?? 0) }))
}

function GraficoBarrasInterno({
  datos,
  tono = 'real',
  iconoPorDefecto,
}: {
  datos: { etiqueta: string; valor: number }[]
  tono?: TonoBarra
  iconoPorDefecto?: React.ReactNode
}) {
  return <BarrasCampos datos={datos} unidad="casos" tono={tono} anchoEtiqueta="w-2/5" iconoPorDefecto={iconoPorDefecto} />
}

function etiquetaCausa(categoria: string, problema: string | null) {
  const clave = (texto: string) => texto.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]/gi, '').toLowerCase()
  return !problema || clave(categoria) === clave(problema) ? categoria : `${categoria} · ${problema}`
}

type RangoBandeja = { desde: string; hasta: string }

function enlaceBandeja(campo: string, id: string, rango?: RangoBandeja) {
  const parametros = new URLSearchParams({ vista: 'todos_estados', [campo]: id })
  if (rango) {
    parametros.set('fecha_desde', rango.desde)
    parametros.set('fecha_hasta', rango.hasta)
  }
  return `/panel/tickets?${parametros}`
}

function RankingAnalisis({
  titulo,
  destino,
  datos,
  rango,
  tono = 'real',
}: {
  titulo: string
  destino: 'oficinas' | 'zonas'
  rango?: RangoBandeja
  tono?: TonoBarra
  datos: { id?: string; etiqueta: string; valor: number; detalle?: string }[]
}) {
  const navegar = useNavigate()
  const esOficinas = destino === 'oficinas'

  return (
    <ChartCard
      titulo={titulo}
      descripcion="Haz clic en una fila para abrir los tickets de ese periodo."
      icono={
        esOficinas ? (
          <Building2 size={16} className="text-emerald-600 dark:text-emerald-400" aria-hidden="true" />
        ) : (
          <MapPin size={16} className="text-cyan-600 dark:text-cyan-400" aria-hidden="true" />
        )
      }
      etiquetaIa={esOficinas ? 'Isolation Forest' : 'DBSCAN · Zonas'}
      columnaEtiqueta={esOficinas ? 'Oficina' : 'Zona'}
      tabla={datos}
      sufijo="tickets"
      acciones={
        <GuiaIndicador
          titulo={titulo}
          significado={`Compara cuántos tickets se registraron en cada ${esOficinas ? 'oficina' : 'zona'}.`}
          calculo="Agrupa por ubicación los tickets creados dentro del periodo. Muestra el top 8 en barras y el total en la tabla."
          limite="El tamaño de cada ubicación puede variar; más tickets no implica por sí solo peor desempeño."
        />
      }
    >
      <BarrasCampos
        datos={datos.slice(0, 8)}
        unidad="tickets"
        tono={tono}
        anchoEtiqueta="w-2/5"
        iconoPorDefecto={esOficinas ? <Building2 size={13} aria-hidden="true" /> : <MapPin size={13} aria-hidden="true" />}
        descripcionSeleccion="Ver tickets del mismo periodo."
        alSeleccionar={(fila) => {
          if (fila.id) navegar(enlaceBandeja(esOficinas ? 'oficina_id' : 'zona_id', fila.id, rango))
        }}
        pie={`${numero(datos.reduce((suma, fila) => suma + fila.valor, 0))} tickets en total en este periodo.`}
      />
    </ChartCard>
  )
}
