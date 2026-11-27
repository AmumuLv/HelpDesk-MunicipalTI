import { Link } from 'react-router-dom'
import type { useResumenAnalitica } from '../../api/hooks'
import type { ResumenAnalitica } from '../../api/tipos'
import { fechaNumerica, numero } from '../../dominio/formato'
import { enlaceInventario, estadoRegistrado, periodoBandeja, type PeriodoResumen as Periodo } from '../../dominio/resumen'
import { ErrorState, Panel } from '../base/Estructura'
import { GraficoLinea } from '../graficos/Graficos'

type Gestion = NonNullable<ResumenAnalitica['gestion']>
type Fila = Gestion['dimensiones'][string][number]

const enlace = 'text-primary-strong hover:underline'
const secundarios = [
  ['tipos', 'Tipos de equipo o componente', 'tipo_activo'],
  ['programas', 'Programas y sistemas', 'sistema_afectado'],
  ['reportantes', 'Personas que reportaron', 'reportante_id'],
  ['afectados', 'Personas afectadas', 'afectado_id'],
] as const

export function ResumenGestion({ resumen }: { resumen: ReturnType<typeof useResumenAnalitica> }) {
  const data = resumen.data
  const gestion = data?.gestion
  if (!data || !gestion) {
    return <Panel titulo="Incidencias e inventario">
      {resumen.isPending ? <p role="status" className="text-sm">Cargando indicadores…</p> : (
        <ErrorState compacto mensaje="No se pudieron cargar los indicadores." alReintentar={() => void resumen.refetch()} />
      )}
    </Panel>
  }
  const periodo = `Del ${fechaNumerica(gestion.desde)} al ${fechaNumerica(gestion.hasta)}`
  const reparacion = estadoRegistrado(gestion, 'en reparación')
  const mantenimiento = estadoRegistrado(gestion, 'en mantenimiento')
  const evaluacion = estadoRegistrado(gestion, 'pendiente de evaluación técnica', 'en evaluación técnica', 'en evaluación')
  const serie = gestion.serie ?? []

  return <>
    <Panel titulo="Incidencias e inventario" descripcion={`Tickets creados en el periodo. ${periodo}.`}>
      <div className="flex flex-wrap gap-x-5 gap-y-2 border-b border-border pb-3 text-sm">
        {([['nuevo', 'nuevos'], ['en_progreso', 'en progreso'], ['en_espera', 'en espera'], ['cerrado', 'cerrados']] as const).map(([estado, etiqueta]) =>
          <Link key={estado} className={enlace} to={periodoBandeja(gestion, { estado })}>{numero(gestion.estados[estado] ?? 0)} {etiqueta}</Link>
        )}
      </div>
      <div className="mt-4 grid gap-5 lg:grid-cols-2">
        <Distribucion titulo="Oficinas con más incidencias" campo="oficina_id" filas={gestion.dimensiones.oficinas ?? []} periodo={gestion} />
        <Distribucion titulo="Zonas con más incidencias" campo="zona_id" filas={gestion.dimensiones.zonas ?? []} periodo={gestion} />
      </div>
    </Panel>
    <div className="grid gap-4 lg:grid-cols-2">
      <Panel titulo="Incidencias por categoría">
        <ListaDimension filas={gestion.dimensiones.categorias ?? []} campo="categoria" periodo={gestion} barras />
      </Panel>
      <div className="min-w-0">
        <GraficoLinea titulo="Tickets creados por día" descripcion={periodo} unidad="tickets"
          datos={serie.map(({ fecha, valor }) => ({ etiqueta: fecha, valor }))} />
      </div>
    </div>
    <Panel titulo="Equipos que requieren atención" descripcion="Vínculos históricos de tickets del periodo y estado actual del inventario.">
      <div className="grid gap-5 lg:grid-cols-2">
        <div>
          <h3 className="mb-1 text-sm font-semibold">Equipos individuales con incidencias</h3>
          <ListaDimension filas={gestion.dimensiones.equipos ?? []} campo="activo_id" periodo={gestion} />
        </div>
        <div>
          <h3 className="mb-1 text-sm font-semibold">Conjuntos con incidencias</h3>
          <ListaDimension filas={gestion.dimensiones.conjuntos ?? []} campo="conjunto_id" periodo={gestion} />
        </div>
      </div>
      <div className="mt-4 flex flex-wrap gap-x-5 gap-y-2 border-t border-border pt-3 text-sm">
        <Link className={enlace} to={enlaceInventario()}>{numero(data.total_activos)} equipos registrados</Link>
        <Link className={enlace} to="/panel/equipos?zona_id=&solo_faltantes=1&responsables_pendientes=0">
          {numero(data.activos_con_datos_faltantes)} con datos por completar
        </Link>
        {[reparacion, mantenimiento, evaluacion].map(fila => fila && <Link key={fila.estado} className={enlace} to={enlaceInventario(fila.estado)}>
          {fila.estado} · {numero(fila.total)}
        </Link>)}
      </div>
      <details className="mt-3 text-sm">
        <summary className="cursor-pointer font-semibold">Estados del inventario</summary>
        <ul className="mt-2 flex flex-wrap gap-x-5 gap-y-2">
          {gestion.inventario.map(fila => <li key={fila.estado || 'sin-estado'}>
            {fila.estado ? <Link className={enlace} to={enlaceInventario(fila.estado)}>{fila.estado} · {numero(fila.total)}</Link> :
              <span>Sin estado registrado · {numero(fila.total)}</span>}
          </li>)}
        </ul>
      </details>
      <details className="mt-3 text-sm">
        <summary className="cursor-pointer font-semibold">Otros desgloses de incidencias</summary>
        <div className="mt-3 grid gap-4 sm:grid-cols-2">
          {secundarios.map(([grupo, titulo, campo]) => <div key={grupo}>
            <h3 className="font-semibold">{titulo}</h3>
            <ListaDimension filas={gestion.dimensiones[grupo] ?? []} campo={campo} periodo={gestion} />
          </div>)}
        </div>
      </details>
    </Panel>
  </>
}

function Distribucion({ titulo, campo, filas, periodo }: { titulo: string; campo: string; filas: Fila[]; periodo: Periodo }) {
  const maximo = Math.max(1, ...filas.map(fila => fila.total))
  return <section className="min-w-0">
    <h3 className="text-sm font-semibold">{titulo}</h3>
    {filas.length ? <table aria-label={titulo} className="mt-2 w-full table-fixed text-xs sm:text-sm">
      <thead className="text-xs text-muted-foreground"><tr>
        <th scope="col" className="w-[46%] text-left">Ubicación</th>
        <th scope="col" className="text-right">Abiertos</th>
        <th scope="col" className="text-right">Cerrados</th>
        <th scope="col" className="text-right">Total</th>
      </tr></thead>
      <tbody className="divide-y divide-border">{filas.map(fila => {
        const filtro = { [campo]: fila.valor }
        return <tr key={fila.valor}>
          <th scope="row" className="break-words py-2 pr-2 text-left font-medium">
            {fila.nombre}<Barra total={fila.total} maximo={maximo} />
          </th>
          <td className="text-right tabular-nums">{fila.abiertos === undefined ? '—' :
            <Link aria-label={`${fila.nombre}, ${fila.abiertos} abiertos`} className={enlace}
              to={periodoBandeja(periodo, { ...filtro, solo_abiertos: '1' })}>{numero(fila.abiertos)}</Link>}</td>
          <td className="text-right tabular-nums">{fila.cerrados === undefined ? '—' :
            <Link aria-label={`${fila.nombre}, ${fila.cerrados} cerrados`} className={enlace}
              to={periodoBandeja(periodo, { ...filtro, estado: 'cerrado' })}>{numero(fila.cerrados)}</Link>}</td>
          <td className="text-right font-semibold tabular-nums">
            <Link aria-label={`${fila.nombre}, ${fila.total} en total`} className={enlace}
              to={periodoBandeja(periodo, filtro)}>{numero(fila.total)}</Link>
          </td>
        </tr>
      })}</tbody>
    </table> : <SinRegistros />}
  </section>
}

function ListaDimension({ filas, campo, periodo, barras = false }: { filas: Fila[]; campo: string; periodo: Periodo; barras?: boolean }) {
  const maximo = Math.max(1, ...filas.map(fila => fila.total))
  return filas.length ? <ul className="divide-y divide-border">{filas.map(fila => <li key={fila.valor} className="py-2">
    <Link className={`flex justify-between gap-2 text-sm ${enlace}`} to={periodoBandeja(periodo, { [campo]: fila.valor })}>
      <span className="min-w-0 break-words">{fila.nombre}</span><strong className="tabular-nums">{numero(fila.total)}</strong>
    </Link>
    {barras ? <Barra total={fila.total} maximo={maximo} /> : null}
  </li>)}</ul> : <SinRegistros />
}

function Barra({ total, maximo }: { total: number; maximo: number }) {
  return <div aria-hidden className="mt-1 h-1 overflow-hidden rounded-full bg-muted">
    <div className="h-full rounded-full bg-primary/65" style={{ width: `${100 * total / maximo}%` }} />
  </div>
}

function SinRegistros() {
  return <p className="mt-1 text-sm text-muted-foreground">Sin registros en el periodo.</p>
}
