import { useState } from 'react'
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import { ArrowRight } from 'lucide-react'
import type { FiltrosTicket, ResumenEjecutivo } from '../../api/tipos'
import { fechaNumerica, numero } from '../../dominio/formato'
import { ContenidoTab, ListaTabs, Panel, Tab, TabsPanel } from '../base/Estructura'
import type { AbrirDetalle } from './DetalleResumen'

type Fila = ResumenEjecutivo['gestion']['dimensiones'][string][number]
type Props = { datos: ResumenEjecutivo; base: FiltrosTicket; alcance: string; abrir: AbrirDetalle }

const etiquetas = {
  oficinas: 'Oficinas',
  zonas: 'Zonas',
  categorias: 'Categorías',
  programas: 'Programas',
  tipos: 'Tipos de equipo',
  afectados: 'Personas afectadas',
  reportantes: 'Personas que reportaron',
}

const CAMPOS: Record<keyof typeof etiquetas | 'equipos' | 'conjuntos', keyof FiltrosTicket> = {
  oficinas: 'oficina_id', zonas: 'zona_id', categorias: 'categoria', programas: 'sistema_afectado',
  tipos: 'tipo_activo', afectados: 'afectado_id', reportantes: 'reportante_id', equipos: 'activo_id', conjuntos: 'conjunto_id',
}

export function ResumenGraficos({ datos, base, alcance, abrir }: Props) {
  const [lugar, setLugar] = useState('oficinas')
  const serie = datos.gestion.serie ?? []
  const filas = datos.gestion.dimensiones
  const porMes = serie.some(punto => punto.hasta)
  const formatoMes = new Intl.DateTimeFormat('es-PE', { month: 'short', year: 'numeric', timeZone: 'UTC' })
  const etiquetaFecha = (fecha: string) => porMes ? formatoMes.format(new Date(`${fecha}T12:00:00Z`)) : fechaNumerica(fecha)
  const verPeriodo = (fecha: string, cierre: boolean) => {
    const hasta = serie.find(punto => punto.fecha === fecha)?.hasta ?? fecha
    const desde = base.fecha_desde && base.fecha_desde > fecha ? base.fecha_desde : fecha
    const titulo = `Tickets ${cierre ? 'cerrados' : 'creados'} ${porMes ? 'en el mes' : 'el día'}`
    abrir({
      tipo: 'tickets', titulo,
      filtros: { ...base, fecha_desde: desde, fecha_hasta: hasta, fecha_por: cierre ? 'cierre' : 'creacion' },
      contexto: [etiquetaFecha(fecha), alcance].join(' · '),
    })
  }
  return <>
    <div className="min-w-0 xl:col-span-7">
      <Panel titulo="Evolución de incidencias" descripcion={porMes ? 'Tickets creados y cerrados por mes desde el primer registro.' : 'Movimientos de creación y cierre por fecha de cada evento.'}>
        <div className="mb-3 flex flex-wrap items-center gap-x-5 gap-y-1 text-sm">
          <button className="hover:underline" onClick={() => abrir({ tipo: 'tickets', titulo: 'Tickets creados en el periodo', filtros: base, contexto: alcance })}>
            <Leyenda tono="bg-resumen-abierto" titulo={`${numero(datos.total)} creados`} />
          </button>
          <button className="hover:underline" onClick={() => abrir({
            tipo: 'tickets', titulo: 'Tickets cerrados en el periodo', filtros: { ...base, fecha_por: 'cierre' }, contexto: alcance,
          })}>
            <Leyenda tono="bg-resumen-cerrado" titulo={`${numero(serie.reduce((total, punto) => total + (punto.cerrados ?? 0), 0))} cerrados`} />
          </button>
        </div>
        <div className="h-56 w-full min-w-0 sm:h-64" role="group" aria-label="Histograma de incidencias">
          <ResponsiveContainer width="100%" height="100%" minWidth={0}>
            <BarChart data={serie} margin={{ top: 5, left: -22, right: 8 }}>
              <CartesianGrid stroke="var(--color-border)" vertical={false} strokeDasharray="3 3" />
              <XAxis dataKey="fecha" tickFormatter={(valor: string) => porMes ? etiquetaFecha(valor) : fechaNumerica(valor).slice(0, 5)}
                tick={{ fontSize: 12, fill: 'var(--color-muted-foreground)' }} minTickGap={20} />
              <YAxis allowDecimals={false} tick={{ fontSize: 12, fill: 'var(--color-muted-foreground)' }} />
              <Tooltip isAnimationActive={false} labelFormatter={valor => etiquetaFecha(String(valor))}
                contentStyle={{ backgroundColor: 'var(--color-surface)', borderColor: 'var(--color-border)', borderRadius: 8 }}
                labelStyle={{ color: 'var(--color-foreground)' }} itemStyle={{ color: 'var(--color-foreground)' }} />
              <Bar dataKey="valor" name="Creados" fill="var(--color-resumen-abierto)" radius={[4, 4, 0, 0]} isAnimationActive={false}
                className="cursor-pointer" onClick={punto => { if (punto.payload?.fecha) verPeriodo(punto.payload.fecha, false) }} />
              <Bar dataKey="cerrados" name="Cerrados" fill="var(--color-resumen-cerrado)" radius={[4, 4, 0, 0]} isAnimationActive={false}
                className="cursor-pointer" onClick={punto => { if (punto.payload?.fecha) verPeriodo(punto.payload.fecha, true) }} />
            </BarChart>
          </ResponsiveContainer>
        </div>
        <details className="mt-3 text-sm">
          <summary className="cursor-pointer font-semibold text-primary-strong">Consultar cantidades por {porMes ? 'mes' : 'día'}</summary>
          <div className="mt-2 max-h-56 overflow-auto">
            <table className="w-full text-left">
              <caption className="sr-only">Tickets creados y cerrados por {porMes ? 'mes' : 'día'}</caption>
              <thead className="sticky top-0 bg-surface-2"><tr><th scope="col">Fecha</th><th scope="col">Creados</th><th scope="col">Cerrados</th></tr></thead>
              <tbody className="divide-y divide-border">{[...serie].reverse().map(punto => <tr key={punto.fecha}>
                <th scope="row" className="py-2 font-medium">{etiquetaFecha(punto.fecha)}</th>
                <td><button className="min-h-8 min-w-8 text-primary-strong hover:underline" aria-label={`${punto.valor} creados ${porMes ? 'en' : 'el'} ${etiquetaFecha(punto.fecha)}`}
                  onClick={() => verPeriodo(punto.fecha, false)}>{numero(punto.valor)}</button></td>
                <td><button className="min-h-8 min-w-8 text-primary-strong hover:underline" aria-label={`${punto.cerrados ?? 0} cerrados ${porMes ? 'en' : 'el'} ${etiquetaFecha(punto.fecha)}`}
                  onClick={() => verPeriodo(punto.fecha, true)}>{numero(punto.cerrados ?? 0)}</button></td>
              </tr>)}</tbody>
            </table>
          </div>
        </details>
      </Panel>
    </div>
    <div className="min-w-0 xl:col-span-5">
      <Panel titulo="Incidencias por ubicación">
        <TabsPanel valor={lugar} alCambiar={setLugar}>
          <ListaTabs><Tab valor="oficinas">Oficinas</Tab><Tab valor="zonas">Zonas</Tab></ListaTabs>
          {(['oficinas', 'zonas'] as const).map(clave => <ContenidoTab valor={clave} key={clave}>
            <Distribucion filas={filas[clave] ?? []} campo={clave} base={base} alcance={alcance} abrir={abrir} />
          </ContenidoTab>)}
        </TabsPanel>
      </Panel>
    </div>
  </>
}

export function ResumenRankings({ datos, base, alcance, abrir }: Props) {
  const filas = datos.gestion.dimensiones
  return <>
    {([['equipos', 'Equipos individuales con más incidencias'], ['conjuntos', 'Conjuntos con más incidencias']] as const).map(([clave, titulo]) =>
      <div className="min-w-0 lg:col-span-6" key={clave}>
        <Panel titulo={titulo}><Ranking filas={filas[clave] ?? []} campo={clave} base={base} alcance={alcance} abrir={abrir} /></Panel>
      </div>,
    )}
    <div className="min-w-0 lg:col-span-6">
      <RankingsTabs titulo="Motivos de incidencia" claves={['categorias', 'programas', 'tipos']} datos={datos} base={base} alcance={alcance} abrir={abrir} />
    </div>
    <div className="min-w-0 lg:col-span-6">
      <RankingsTabs titulo="Personas" claves={['afectados', 'reportantes']} datos={datos} base={base} alcance={alcance} abrir={abrir} />
    </div>
  </>
}

function RankingsTabs({ titulo, claves, datos, base, alcance, abrir }: Props & { titulo: string; claves: (keyof typeof etiquetas)[] }) {
  const [tab, setTab] = useState<string>(claves[0])
  return <Panel titulo={titulo}>
    <TabsPanel valor={tab} alCambiar={setTab}>
      <ListaTabs>{claves.map(clave => <Tab key={clave} valor={clave}>{etiquetas[clave]}</Tab>)}</ListaTabs>
      {claves.map(clave => <ContenidoTab valor={clave} key={clave}>
        <Ranking filas={datos.gestion.dimensiones[clave] ?? []} campo={clave} base={base} alcance={alcance} abrir={abrir} />
      </ContenidoTab>)}
    </TabsPanel>
  </Panel>
}

function Leyenda({ tono, titulo }: { tono: string; titulo: string }) {
  return <span className="inline-flex items-center gap-2"><span aria-hidden className={`size-2.5 rounded-sm ${tono}`} />{titulo}</span>
}

function Distribucion({ filas, campo, base, alcance, abrir }: {
  filas: Fila[]; campo: 'oficinas' | 'zonas'; base: FiltrosTicket; alcance: string; abrir: AbrirDetalle
}) {
  if (!filas.length) return <SinRegistros />
  const max = Math.max(1, ...filas.map(fila => fila.total))
  return <div className="mt-3">
    <div className="flex flex-wrap gap-3 text-sm"><Leyenda tono="bg-resumen-abierto" titulo="Abiertos" /><Leyenda tono="bg-resumen-cerrado" titulo="Cerrados" /></div>
    <ul className="mt-2 divide-y divide-border" aria-label={etiquetas[campo]}>
      {filas.map(fila => {
        const filtros = { ...base, [CAMPOS[campo]]: fila.valor }
        function ver(titulo: string, extra: FiltrosTicket = {}) {
          abrir({ tipo: 'tickets', titulo: `${fila.nombre} · ${titulo}`, filtros: { ...filtros, ...extra }, contexto: alcance })
        }
        return <li key={fila.valor} className="py-2.5">
          <button onClick={() => ver('Todos los tickets')} aria-label={`${fila.nombre}, ${fila.total} en total`}
            className="flex w-full items-start justify-between gap-2 text-left text-sm font-semibold hover:text-primary-strong hover:underline">
            <span className="min-w-0 break-words">{fila.nombre}</span><span className="shrink-0 tabular-nums">{numero(fila.total)}</span>
          </button>
          <div className="flex h-2.5 overflow-hidden rounded-full bg-muted" aria-hidden>
            <span className="bg-resumen-abierto transition-all duration-300" style={{ width: `${100 * (fila.abiertos ?? 0) / max}%` }} />
            <span className="bg-resumen-cerrado transition-all duration-300" style={{ width: `${100 * (fila.cerrados ?? 0) / max}%` }} />
          </div>
          <div className="mt-1 flex flex-wrap gap-x-4 text-sm text-muted-foreground">
            <button className="hover:underline" onClick={() => ver('Abiertos', { solo_abiertos: true })}>{numero(fila.abiertos ?? 0)} abiertos</button>
            <button className="hover:underline" onClick={() => ver('Cerrados', { estado: 'cerrado' })}>{numero(fila.cerrados ?? 0)} cerrados</button>
          </div>
        </li>
      })}
    </ul>
  </div>
}

function Ranking({ filas, campo, base, alcance, abrir }: {
  filas: Fila[]; campo: keyof typeof CAMPOS; base: FiltrosTicket; alcance: string; abrir: AbrirDetalle
}) {
  if (!filas.length) return <SinRegistros />
  const max = Math.max(1, ...filas.map(fila => fila.total))
  const identificaEquipo = campo === 'equipos' || campo === 'conjuntos'
  return <ul className="divide-y divide-border">{filas.map(fila => {
    const homonimo = identificaEquipo && filas.some(otra => otra.valor !== fila.valor &&
      otra.nombre === fila.nombre && otra.oficina === fila.oficina && otra.zona === fila.zona && otra.codigo === fila.codigo)
    const referencia = homonimo ? `Ref. ${fila.valor.slice(-6).toUpperCase()}` : ''
    const detalle = [fila.oficina, fila.zona, fila.codigo, referencia].filter(Boolean).join(' · ')
    return <li key={fila.valor}>
      <button className="group block w-full rounded-md px-1 py-2.5 text-left hover:bg-muted/50"
        onClick={() => abrir({
          tipo: 'tickets', titulo: referencia ? `${fila.nombre} · ${referencia}` : fila.nombre,
          filtros: { ...base, [CAMPOS[campo]]: fila.valor }, contexto: alcance,
        })}>
        <span className="flex items-start justify-between gap-3 text-sm">
          <span className="min-w-0 break-words font-semibold">{fila.nombre}</span>
          <span className="flex shrink-0 items-center gap-2 font-semibold tabular-nums text-primary-strong">
            {numero(fila.total)}<ArrowRight size={14} aria-hidden className="opacity-60" />
          </span>
        </span>
        {detalle ? <span className="mt-0.5 block break-words text-sm text-muted-foreground">{detalle}</span> : null}
        <span className="mt-1.5 block h-2 overflow-hidden rounded-full bg-muted" aria-hidden>
          <span className="block h-full rounded-full bg-resumen-abierto transition-all duration-300" style={{ width: `${100 * fila.total / max}%` }} />
        </span>
      </button>
    </li>
  })}</ul>
}

function SinRegistros() { return <p className="py-4 text-sm text-muted-foreground">Sin registros en el periodo.</p> }
