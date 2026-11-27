import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Link } from 'react-router-dom'
import { api, consulta } from '../../api/cliente'
import { Button } from '../base/Button'
import { ErrorState, Panel } from '../base/Estructura'
import { fechaNumerica, numero } from '../../dominio/formato'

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
type Datos = {
  colectivas: { items: Colectiva[]; desde: string; hasta: string; tickets_analizados: number; limitado: boolean }
  atipicos: { items: Atipico[]; suficientes: number }
  similitud: { revisiones: number; utiles: number }
  clasificador: {
    estado: 'validado' | 'no_validado' | 'datos_insuficientes'
    publicada: string | null
    ultima_evaluacion?: Evaluacion | null
    evaluaciones: Evaluacion[]
  }
}

export function PrevencionAnalisis({ periodo }: { periodo: string }) {
  const cliente = useQueryClient()
  const clave = ['analitica', 'prevencion', periodo]
  const consultaPanel = useQuery({
    queryKey: clave,
    queryFn: () => api.obtener<Datos>(`/analitica/prevencion${consulta({ periodo })}`),
    staleTime: 60_000,
  })
  const revision = useMutation({
    mutationFn: ({ senal, util }: { senal: Senal; util: boolean }) =>
      api.crear('/analitica/prevencion/revision', { id: senal.id, tipo: senal.tipo, firma: senal.firma_revision, util }),
    onSuccess: () => cliente.invalidateQueries({ queryKey: clave }),
  })
  const datos = consultaPanel.data
  const evaluacion = datos?.clasificador.ultima_evaluacion

  function acciones(senal: Senal) {
    return (
      <div className="mt-2 flex flex-wrap items-center gap-2">
        {([true, false] as const).map((util) => (
          <Button key={String(util)} variante="secundario" disabled={revision.isPending}
            aria-pressed={senal.mi_revision === util} onClick={() => revision.mutate({ senal, util })}>
            {util ? 'Útil' : 'No útil'}
          </Button>
        ))}
        <span className="text-xs text-muted-foreground">{senal.utiles} de {senal.revisiones} revisiones útiles</span>
      </div>
    )
  }

  return (
    <Panel titulo="Señales para revisión TI" descripcion="Coincidencias y aumentos detectados en los reportes. Confirma la causa al revisar los tickets.">
      {consultaPanel.isPending ? <p role="status">Buscando señales…</p> : null}
      {consultaPanel.isError ? <ErrorState compacto mensaje="No se pudieron cargar las señales." alReintentar={() => void consultaPanel.refetch()} /> : null}
      {datos ? (
        <div className="space-y-4">
          <section>
            <h3 className="font-semibold">Posibles incidencias colectivas</h3>
            <p className="text-sm text-muted-foreground">
              {numero(datos.colectivas.tickets_analizados)} tickets revisados del {fechaNumerica(datos.colectivas.desde)} al {fechaNumerica(datos.colectivas.hasta)}.
              {datos.colectivas.limitado ? ' Se analizaron solo los más recientes.' : ''}
            </p>
            {datos.colectivas.items.length === 0 ? <p className="mt-1 text-sm">Sin coincidencias detectadas.</p> : (
              <ul className="divide-y divide-border">
                {datos.colectivas.items.map((senal) => (
                  <li key={senal.id} className="py-3">
                    <p className="font-medium">{senal.categoria} · {senal.zona} · {numero(senal.total)} tickets</p>
                    <p className="text-sm text-muted-foreground">{senal.oficinas.join(', ')}</p>
                    <div className="flex flex-wrap gap-x-3 gap-y-1">
                      {senal.tickets.map((ticket) => <Link className="text-sm text-primary-strong hover:underline" key={ticket.id} to={`/panel/tickets/${ticket.id}`}>{ticket.codigo}</Link>)}
                    </div>
                    {acciones(senal)}
                  </li>
                ))}
              </ul>
            )}
          </section>
          <section>
            <h3 className="font-semibold">Aumentos atípicos por oficina</h3>
            {datos.atipicos.items.length === 0 ? <p className="mt-1 text-sm">
              {datos.atipicos.suficientes ? 'Sin aumentos detectados en las oficinas evaluadas.' : 'Historial insuficiente para detectar aumentos.'}
            </p> : (
              <ul className="divide-y divide-border">
                {datos.atipicos.items.map((senal) => (
                  <li key={senal.id} className="py-3">
                    <Link className="font-medium text-primary-strong hover:underline"
                      to={`/panel/tickets${consulta({ vista: 'todos_estados', oficina_id: senal.oficina_id, fecha_desde: senal.dia, fecha_hasta: senal.dia })}`}>
                      {senal.oficina} · {numero(senal.total)} tickets el {fechaNumerica(senal.dia)}
                    </Link>
                    <p className="text-sm text-muted-foreground">
                      Mediana diaria de {numero(senal.referencia_mediana)} del {fechaNumerica(senal.referencia_desde)} al {fechaNumerica(senal.referencia_hasta)}.
                    </p>
                    {acciones(senal)}
                  </li>
                ))}
              </ul>
            )}
          </section>
          <section className="border-t border-border pt-3">
            <h3 className="font-semibold">Sugerencia de categoría</h3>
            <p className="text-sm">
              {datos.clasificador.estado === 'validado' ? 'Modelo de categorías publicado.' : datos.clasificador.estado === 'no_validado' ? 'Evaluación disponible. La sugerencia usa reglas.' : 'Datos insuficientes para publicar el modelo. La sugerencia usa reglas.'}
            </p>
            {evaluacion ? <p className="text-sm text-muted-foreground">
              Última evaluación el {fechaNumerica(evaluacion.evaluado_en)}. {numero(evaluacion.metricas.entrenamiento)} de entrenamiento y {numero(evaluacion.metricas.evaluacion)} de evaluación.
              {evaluacion.metricas.f1_macro !== undefined ? ` F1 macro de ${numero(Math.round(evaluacion.metricas.f1_macro * 1000) / 10)} %.` : ''}
              {' '}{evaluacion.motivo}
            </p> : null}
            {datos.clasificador.evaluaciones.length ? (
              <details className="mt-2 text-sm">
                <summary className="cursor-pointer text-primary-strong">Ver evaluaciones recientes</summary>
                <ul className="divide-y divide-border">
                  {datos.clasificador.evaluaciones.map(item => (
                    <li key={item.version} className="py-2">
                      <p>{fechaNumerica(item.evaluado_en)} · {item.version.slice(0, 8)}{item.version === datos.clasificador.publicada ? ' · Publicada' : ''}</p>
                      <p className="text-muted-foreground">
                        {numero(item.metricas.evaluacion)} evaluados{item.metricas.corte ? ` desde el ${fechaNumerica(item.metricas.corte)}` : ''}.
                        {item.metricas.f1_macro === undefined ? '' : ` F1 macro de ${numero(Math.round(item.metricas.f1_macro * 1000) / 10)} %.`}
                      </p>
                    </li>
                  ))}
                </ul>
              </details>
            ) : null}
          </section>
          <section className="border-t border-border pt-3">
            <h3 className="font-semibold">Soluciones similares</h3>
            <p className="text-sm">{datos.similitud.revisiones
              ? `${numero(datos.similitud.utiles)} de ${numero(datos.similitud.revisiones)} coincidencias revisadas fueron útiles según TI.`
              : 'Todavía no hay revisiones de coincidencias por parte de TI.'}</p>
          </section>
          {revision.isError ? <p role="alert" className="text-sm text-destructive">No se guardó la revisión. Vuelve a intentarlo.</p> : null}
        </div>
      ) : null}
    </Panel>
  )
}
