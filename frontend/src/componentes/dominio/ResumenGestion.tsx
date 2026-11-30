import { useState } from 'react'
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import { ArrowUpRight, Building2, CalendarDays, ChevronDown, Hash, Layers, MapPin, Monitor, Tag, User } from 'lucide-react'
import type { FiltrosTicket, ResumenEjecutivo } from '../../api/tipos'
import { fechaNumerica, numero } from '../../dominio/formato'
import { ContenidoTab, ListaTabs, Panel, Tab, TabsPanel } from '../base/Estructura'
import type { AbrirDetalle } from './DetalleResumen'

type Fila = ResumenEjecutivo['gestion']['dimensiones'][string][number] & { responsable?: string | null }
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
              <Tooltip
                isAnimationActive={false}
                itemSorter={item => (item.dataKey === 'valor' ? 0 : 1)}
                cursor={{ fill: 'color-mix(in srgb, var(--color-primary) 12%, transparent)', radius: 6 }}
                labelFormatter={valor => etiquetaFecha(String(valor))}
                contentStyle={{ backgroundColor: 'var(--color-surface)', borderColor: 'var(--color-border-fuerte)', borderRadius: 8, boxShadow: 'var(--shadow-popover)' }}
                labelStyle={{ color: 'var(--color-foreground)', fontWeight: 700 }}
                itemStyle={{ color: 'var(--color-foreground)' }}
              />
              <Bar dataKey="valor" name="Creados" fill="var(--color-resumen-abierto)" radius={[4, 4, 0, 0]} isAnimationActive={false}
                className="cursor-pointer" onClick={punto => { if (punto.payload?.fecha) verPeriodo(punto.payload.fecha, false) }} />
              <Bar dataKey="cerrados" name="Cerrados" fill="var(--color-resumen-cerrado)" radius={[4, 4, 0, 0]} isAnimationActive={false}
                className="cursor-pointer" onClick={punto => { if (punto.payload?.fecha) verPeriodo(punto.payload.fecha, true) }} />
            </BarChart>
          </ResponsiveContainer>
        </div>
        <details className="resumen-desplegable mt-3 text-sm">
          <summary>
            <span className="inline-flex items-center gap-2">
              <CalendarDays size={15} className="text-primary-strong" aria-hidden />
              Consultar cantidades por {porMes ? 'mes' : 'día'}
              <span className="cifra rounded-[var(--radius-badge)] border border-border bg-surface px-1.5 py-0.5 text-[11px] font-semibold text-muted-foreground">
                {numero(serie.length)}
              </span>
            </span>
            <ChevronDown size={16} className="resumen-desplegable-chevron" aria-hidden />
          </summary>
          <div className="resumen-desplegable-cuerpo">
            <div className="max-h-56 overflow-auto rounded-[var(--radius-control)] border border-border">
              <table className="w-full text-left text-xs">
                <caption className="sr-only">Tickets creados y cerrados por {porMes ? 'mes' : 'día'}</caption>
                <thead className="sticky top-0 bg-surface-2 text-muted-foreground">
                  <tr>
                    <th scope="col" className="px-3 py-2 font-semibold">Fecha</th>
                    <th scope="col" className="px-3 py-2 font-semibold">Creados</th>
                    <th scope="col" className="px-3 py-2 font-semibold">Cerrados</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">{[...serie].reverse().map(punto => <tr key={punto.fecha}>
                  <th scope="row" className="px-3 py-2 font-medium text-foreground">{etiquetaFecha(punto.fecha)}</th>
                  <td className="px-3 py-1.5"><button className="cifra min-h-7 min-w-7 rounded-[var(--radius-badge)] px-1.5 font-semibold text-primary-strong hover:bg-primary-soft" aria-label={`${punto.valor} creados ${porMes ? 'en' : 'el'} ${etiquetaFecha(punto.fecha)}`}
                    onClick={() => verPeriodo(punto.fecha, false)}>{numero(punto.valor)}</button></td>
                  <td className="px-3 py-1.5"><button className="cifra min-h-7 min-w-7 rounded-[var(--radius-badge)] px-1.5 font-semibold text-success-strong hover:bg-success-soft" aria-label={`${punto.cerrados ?? 0} cerrados ${porMes ? 'en' : 'el'} ${etiquetaFecha(punto.fecha)}`}
                    onClick={() => verPeriodo(punto.fecha, true)}>{numero(punto.cerrados ?? 0)}</button></td>
                </tr>)}</tbody>
              </table>
            </div>
          </div>
        </details>
      </Panel>
    </div>
    <div className="min-w-0 xl:col-span-5">
      <Panel titulo="Incidencias por ubicación" descripcion="Distribución de tickets por oficina o zona.">
        <TabsPanel valor={lugar} alCambiar={setLugar}>
          <ListaTabs className="overflow-y-hidden"><Tab valor="oficinas">Oficinas</Tab><Tab valor="zonas">Zonas</Tab></ListaTabs>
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
    {([
      ['equipos', 'Equipos individuales con más incidencias', '', 'violeta'],
      ['conjuntos', 'Conjuntos con más incidencias', '', 'cian'],
    ] as const).map(([clave, titulo, tema, colorBarra]) =>
      <div className="min-w-0 lg:col-span-6" key={clave}>
        <Panel className={tema} titulo={titulo}>
          <Ranking filas={filas[clave] ?? []} campo={clave} color={colorBarra} base={base} alcance={alcance} abrir={abrir} />
        </Panel>
      </div>,
    )}
    <div className="min-w-0 lg:col-span-6">
      <RankingsTabs tema="" color="ambar" titulo="Motivos de incidencia" descripcion="Categorías, programas y tipos de equipo más reportados." claves={['categorias', 'programas', 'tipos']} datos={datos} base={base} alcance={alcance} abrir={abrir} />
    </div>
    <div className="min-w-0 lg:col-span-6">
      <RankingsTabs tema="" color="esmeralda" titulo="Personas" descripcion="Quién sufrió la incidencia y quién registró el ticket." claves={['afectados', 'reportantes']} datos={datos} base={base} alcance={alcance} abrir={abrir} />
    </div>
  </>
}

type ColorRanking = 'violeta' | 'cian' | 'ambar' | 'esmeralda'

function RankingsTabs({ titulo, descripcion, claves, tema, color, datos, base, alcance, abrir }: Props & { titulo: string; descripcion?: string; tema?: string; color: ColorRanking; claves: (keyof typeof etiquetas)[] }) {
  const [tab, setTab] = useState<string>(claves[0])
  return <Panel className={tema} titulo={titulo} descripcion={descripcion}>
    <TabsPanel valor={tab} alCambiar={setTab}>
      <ListaTabs className="overflow-y-hidden">{claves.map(clave => <Tab key={clave} valor={clave}>{etiquetas[clave]}</Tab>)}</ListaTabs>
      {claves.map(clave => <ContenidoTab valor={clave} key={clave} className="pt-2.5">
        <Ranking filas={datos.gestion.dimensiones[clave] ?? []} campo={clave} color={color} base={base} alcance={alcance} abrir={abrir} />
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
  return <div className="mt-3 space-y-2.5">
    <div className="flex flex-wrap items-center gap-2 text-xs font-semibold">
      <span className="resumen-leyenda-chip resumen-leyenda-abierto"><span aria-hidden className="size-2 rounded-full bg-resumen-abierto" />Abiertos</span>
      <span className="resumen-leyenda-chip resumen-leyenda-cerrado"><span aria-hidden className="size-2 rounded-full bg-resumen-cerrado" />Cerrados</span>
    </div>
    <ul className="space-y-2" aria-label={etiquetas[campo]}>
      {filas.map((fila, indice) => {
        const filtros = { ...base, [CAMPOS[campo]]: fila.valor }
        function ver(titulo: string, extra: FiltrosTicket = {}) {
          abrir({ tipo: 'tickets', titulo: `${fila.nombre} · ${titulo}`, filtros: { ...filtros, ...extra }, contexto: alcance })
        }
        const posicion = indice === 0 ? 'resumen-rank-1' : indice === 1 ? 'resumen-rank-2' : indice === 2 ? 'resumen-rank-3' : 'resumen-rank-n'
        return <li key={fila.valor} className="resumen-ubicacion-item">
          <button type="button" onClick={() => ver('Todos los tickets')} aria-label={`${fila.nombre}, ${fila.total} en total`}
            className="resumen-ubicacion-cabecera group">
            <span className="flex min-w-0 items-center gap-2">
              <span className={`resumen-rank-badge cifra ${posicion}`}>#{indice + 1}</span>
              <span className="min-w-0 truncate text-sm font-bold text-foreground group-hover:text-primary-strong">{fila.nombre}</span>
            </span>
            <span className="flex shrink-0 items-center gap-1">
              <span className="resumen-ubicacion-total cifra">{numero(fila.total)}</span>
              <ArrowUpRight size={14} className="text-muted-foreground opacity-60 transition-transform group-hover:translate-x-0.5 group-hover:-translate-y-0.5 group-hover:text-primary-strong group-hover:opacity-100" aria-hidden />
            </span>
          </button>
          <div className="mt-2 flex h-2 gap-0.5 overflow-hidden rounded-full bg-muted" aria-hidden>
            {(fila.abiertos ?? 0) > 0 ? <span className="rounded-l-full bg-resumen-abierto transition-all duration-300" style={{ width: `${100 * (fila.abiertos ?? 0) / max}%` }} /> : null}
            {(fila.cerrados ?? 0) > 0 ? <span className="rounded-r-full bg-resumen-cerrado transition-all duration-300" style={{ width: `${100 * (fila.cerrados ?? 0) / max}%` }} /> : null}
          </div>
          <div className="mt-2 flex flex-wrap items-center gap-1.5">
            <button type="button" className="resumen-mini-pill resumen-mini-abierto cifra" onClick={() => ver('Abiertos', { solo_abiertos: true })}>
              {numero(fila.abiertos ?? 0)} abiertos
            </button>
            <button type="button" className="resumen-mini-pill resumen-mini-cerrado cifra" onClick={() => ver('Cerrados', { estado: 'cerrado' })}>
              {numero(fila.cerrados ?? 0)} cerrados
            </button>
          </div>
        </li>
      })}
    </ul>
  </div>
}

function Ranking({ filas, campo, color, base, alcance, abrir }: {
  filas: Fila[]; campo: keyof typeof CAMPOS; color: ColorRanking; base: FiltrosTicket; alcance: string; abrir: AbrirDetalle
}) {
  if (!filas.length) return <SinRegistros />
  const max = Math.max(1, ...filas.map(fila => fila.total))
  const identificaEquipo = campo === 'equipos' || campo === 'conjuntos'
  const IconoCampo = campo === 'equipos' ? Monitor : campo === 'conjuntos' ? Layers : campo === 'afectados' || campo === 'reportantes' ? User : Tag
  return <ul className="space-y-2">{filas.map((fila, indice) => {
    const homonimo = identificaEquipo && filas.some(otra => otra.valor !== fila.valor &&
      otra.nombre === fila.nombre && otra.oficina === fila.oficina && otra.zona === fila.zona && otra.codigo === fila.codigo)
    const referencia = homonimo ? `Ref. ${fila.valor.slice(-6).toUpperCase()}` : ''
    const tieneMeta = Boolean(fila.responsable || fila.oficina || fila.zona || fila.codigo || referencia)
    const posicion = indice === 0 ? 'resumen-rank-1' : indice === 1 ? 'resumen-rank-2' : indice === 2 ? 'resumen-rank-3' : 'resumen-rank-n'
    return <li key={fila.valor}>
      <button type="button" className={`resumen-ranking-item resumen-ranking-${color} group`}
        onClick={() => abrir({
          tipo: 'tickets', titulo: referencia ? `${fila.nombre} · ${referencia}` : fila.nombre,
          filtros: { ...base, [CAMPOS[campo]]: fila.valor }, contexto: alcance,
        })}>
        <span className="flex items-center justify-between gap-2 text-sm">
          <span className="flex min-w-0 items-center gap-2">
            <span className={`resumen-rank-badge cifra ${posicion}`}>#{indice + 1}</span>
            <IconoCampo size={14} className="resumen-ranking-icono shrink-0" aria-hidden />
            <span className="min-w-0 truncate font-bold text-foreground">{fila.nombre}</span>
          </span>
          <span className="flex shrink-0 items-center gap-1">
            <span className="resumen-ranking-contador cifra">{numero(fila.total)}</span>
            <ArrowUpRight size={14} aria-hidden className="text-muted-foreground opacity-60 transition-transform group-hover:translate-x-0.5 group-hover:-translate-y-0.5 group-hover:opacity-100" />
          </span>
        </span>
        {tieneMeta ? <span className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-0.5 pl-8">
          {fila.responsable ? (
            <span className="resumen-meta-chip resumen-meta-dueno">
              <User size={11} aria-hidden />
              {fila.responsable}
            </span>
          ) : null}
          {fila.oficina ? (
            <span className="resumen-meta-chip resumen-meta-oficina">
              <Building2 size={11} aria-hidden />
              {fila.oficina}
            </span>
          ) : null}
          {fila.zona ? (
            <span className="resumen-meta-chip resumen-meta-zona">
              <MapPin size={11} aria-hidden />
              {fila.zona}
            </span>
          ) : null}
          {(fila.codigo || referencia) ? (
            <span className="resumen-meta-chip resumen-meta-ref cifra font-mono">
              <Hash size={10} aria-hidden />
              {fila.codigo || referencia}
            </span>
          ) : null}
        </span> : null}
        <span className="mt-2 block h-2 overflow-hidden rounded-full bg-muted" aria-hidden>
          <span className="resumen-ranking-barra block h-full rounded-full transition-all duration-300" style={{ width: `${100 * fila.total / max}%` }} />
        </span>
      </button>
    </li>
  })}</ul>
}

function SinRegistros() { return <p className="py-4 text-sm text-muted-foreground">Sin registros en el periodo.</p> }
