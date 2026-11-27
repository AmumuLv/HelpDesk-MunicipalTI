import { Link } from 'react-router-dom'
import { useResumenAnalitica } from '../../api/hooks'
import { consulta } from '../../api/cliente'
import { fechaNumerica, numero } from '../../dominio/formato'
import { ErrorState, Panel } from '../base/Estructura'

const dimensiones = [
  ['equipos', 'Equipos individuales', 'activo_id'],
  ['conjuntos', 'Conjuntos de escritorio', 'conjunto_id'],
  ['tipos', 'Tipos de equipo o componente', 'tipo_activo'],
  ['programas', 'Programas y sistemas', 'sistema_afectado'],
  ['categorias', 'Categorías', 'categoria'],
  ['reportantes', 'Personas que reportaron', 'reportante_id'],
  ['afectados', 'Personas afectadas', 'afectado_id'],
] as const

const enlaceInventario = '/panel/equipos?zona_id=&solo_faltantes=0&responsables_pendientes=0'

export function ResumenGestion() {
  const resumen = useResumenAnalitica()
  const data = resumen.data
  const gestion = data?.gestion

  function enlaceTicket(filtro: Record<string, string>) {
    return `/panel/tickets${consulta({ vista: 'todos_estados', fecha_desde: gestion?.desde, fecha_hasta: gestion?.hasta, ...filtro })}`
  }

  return (
    <Panel titulo="Incidencias e inventario" descripcion={gestion
      ? `Incidencias creadas del ${fechaNumerica(gestion.desde)} al ${fechaNumerica(gestion.hasta)}. Inventario según su estado actual.`
      : undefined}>
      {resumen.isPending ? <p role="status" className="text-sm">Cargando indicadores…</p> : null}
      {resumen.isError ? <ErrorState compacto mensaje="No se pudieron cargar los indicadores." alReintentar={() => void resumen.refetch()} /> : null}
      {data && gestion ? <>
        <div className="flex flex-wrap gap-x-5 gap-y-2 border-b border-border pb-3 text-sm">
          <Link className="font-semibold text-primary-strong hover:underline" to={enlaceTicket({})}>
            {numero(Object.values(gestion.estados).reduce((total, valor) => total + valor, 0))} en el periodo
          </Link>
          <Link className="text-primary-strong hover:underline" to={enlaceTicket({ estado: 'nuevo' })}>
            {numero(gestion.estados.nuevo ?? 0)} nuevos
          </Link>
          <Link className="text-primary-strong hover:underline" to={enlaceTicket({ estado: 'en_progreso' })}>
            {numero(gestion.estados.en_progreso ?? 0)} en progreso
          </Link>
          <Link className="text-primary-strong hover:underline" to={enlaceTicket({ estado: 'en_espera' })}>
            {numero(gestion.estados.en_espera ?? 0)} en espera
          </Link>
          <Link className="text-primary-strong hover:underline" to={enlaceTicket({ estado: 'cerrado' })}>
            {numero(data.tickets_resueltos_periodo)} cerrados
          </Link>
          <Link className="text-primary-strong hover:underline" to="/panel/equipo-ti">
            {data.satisfaccion_promedio == null ? 'Sin valoraciones del periodo' : `Atención: ${numero(data.satisfaccion_promedio)}/5 · ${numero(gestion.valoraciones)} valoraciones`}
          </Link>
        </div>
        <div className="grid gap-5 border-b border-border py-4 lg:grid-cols-2">
          {([
            ['oficinas', 'Oficinas con más incidencias', 'oficina_id'],
            ['zonas', 'Zonas con más incidencias', 'zona_id'],
          ] as const).map(([grupo, titulo, campo]) => {
            const filas = gestion.dimensiones[grupo] ?? []
            return <section key={grupo} className="min-w-0">
              <h3 className="text-sm font-semibold">{titulo}</h3>
              {filas.length ? <table aria-label={titulo} className="mt-1 w-full table-fixed text-sm">
                <thead className="text-xs text-muted-foreground">
                  <tr>
                    <th scope="col" className="w-[49%] text-left">Ubicación</th>
                    <th scope="col" className="text-right">Abiertos</th>
                    <th scope="col" className="text-right">Cerrados</th>
                    <th scope="col" className="text-right">Total</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {filas.map(fila => <tr key={fila.valor}>
                    <th scope="row" className="break-words py-2 pr-1 text-left font-medium">{fila.nombre}</th>
                    <td className="text-right tabular-nums">
                      {fila.abiertos === undefined ? '—' : <Link aria-label={`${fila.nombre}, ${fila.abiertos} abiertos`}
                        className="text-primary-strong hover:underline" to={enlaceTicket({ [campo]: fila.valor, solo_abiertos: '1' })}>{numero(fila.abiertos)}</Link>}
                    </td>
                    <td className="text-right tabular-nums">
                      {fila.cerrados === undefined ? '—' : <Link aria-label={`${fila.nombre}, ${fila.cerrados} cerrados`}
                        className="text-primary-strong hover:underline" to={enlaceTicket({ [campo]: fila.valor, estado: 'cerrado' })}>{numero(fila.cerrados)}</Link>}
                    </td>
                    <td className="text-right font-semibold tabular-nums">
                      <Link aria-label={`${fila.nombre}, ${fila.total} en total`} className="text-primary-strong hover:underline"
                        to={enlaceTicket({ [campo]: fila.valor })}>{numero(fila.total)}</Link>
                    </td>
                  </tr>)}
                </tbody>
              </table> : <p className="mt-1 text-sm text-muted-foreground">Sin registros en el periodo.</p>}
            </section>
          })}
        </div>
        <div className="grid gap-x-8 gap-y-5 py-4 sm:grid-cols-2 xl:grid-cols-3">
          {dimensiones.map(([grupo, titulo, campo]) => (
            <section key={grupo} className="min-w-0">
              <h3 className="text-sm font-semibold">{titulo}</h3>
              {gestion.dimensiones[grupo]?.length ? (
                <ul className="divide-y divide-border">
                  {gestion.dimensiones[grupo].map((fila) => (
                    <li key={fila.valor}>
                      <Link className="flex justify-between gap-2 py-1.5 text-sm text-primary-strong hover:underline"
                        to={enlaceTicket({ [campo]: fila.valor })}>
                        <span className="min-w-0 break-words">{fila.nombre}</span>
                        <strong className="tabular-nums">{numero(fila.total)}</strong>
                      </Link>
                    </li>
                  ))}
                </ul>
              ) : <p className="mt-1 text-sm text-muted-foreground">Sin registros en el periodo.</p>}
            </section>
          ))}
        </div>
        <div className="space-y-2 border-t border-border pt-3 text-sm">
          <p><Link className="font-semibold text-primary-strong hover:underline" to={enlaceInventario}>{numero(data.total_activos)} equipos registrados</Link></p>
          <div className="flex flex-wrap gap-x-5 gap-y-2">
            {gestion.inventario.map((fila) => fila.estado
              ? <Link key={fila.estado} className="text-primary-strong hover:underline"
                to={`${enlaceInventario}&estado=${encodeURIComponent(fila.estado)}`}>{fila.estado} · {numero(fila.total)}</Link>
              : <span key="sin-estado">Sin estado registrado · {numero(fila.total)}</span>)}
            <Link className="text-primary-strong hover:underline" to="/panel/equipos?zona_id=&solo_faltantes=1&responsables_pendientes=0">
              {numero(data.activos_con_datos_faltantes)} con datos por completar
            </Link>
          </div>
          <p className="text-muted-foreground">La obsolescencia y la evaluación técnica dependen del estado registrado en inventario.</p>
        </div>
      </> : null}
    </Panel>
  )
}
