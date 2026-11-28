import { Check, CircleHelp } from 'lucide-react'
import type { ReactNode } from 'react'
import type { OpcionesDestino } from './DestinoIncidencia'
import { IconoTipoEquipo } from './IconoTipoEquipo'

export function EquiposRegistroTicket({ opciones, activo, conjunto, pendiente, esOficina, soloPropios, seleccionar }: {
  opciones?: OpcionesDestino
  activo: string | null
  conjunto: string
  pendiente: boolean
  esOficina: boolean
  soloPropios: boolean
  seleccionar: (activo: string | null, conjunto: string, pendiente: boolean) => void
}) {
  const grupos = opciones?.grupo_bloqueado ? [opciones.grupo_bloqueado] : soloPropios ? ['propios'] : ['propios', 'oficina']
  return <fieldset className="space-y-4">
    <legend className="mb-2 text-base font-bold">{esOficina ? 'Equipos de la oficina' : 'Equipos registrados'}</legend>
    {grupos.map(grupo => {
      const equipos = (opciones?.equipos ?? []).filter(equipo => equipo.grupo === grupo)
      const conjuntos = (opciones?.conjuntos ?? []).filter(pc => pc.grupo === grupo)
      if (!equipos.length && !conjuntos.length) return null
      const ids = new Set(conjuntos.map(pc => pc.id))
      const individuales = equipos.filter(equipo => !equipo.conjunto_id || !ids.has(equipo.conjunto_id))
      return <div key={grupo} className="space-y-2">
        {!esOficina && !soloPropios ? <h3 className="text-sm font-semibold">{grupo === 'propios' ? 'De la persona' : 'Compartidos en su oficina'}</h3> : null}
        {conjuntos.map(pc => {
          const piezas = equipos.filter(equipo => equipo.conjunto_id === pc.id)
          return <div key={pc.id} className="rounded-xl border border-border bg-surface-2 p-2.5">
            <OpcionEquipo referencia={`pc:${pc.id}`} nombre={pc.nombre} detalle="Computadora completa" tipo="Computadora" elegido={conjunto === pc.id && !activo} alElegir={() => seleccionar(null, pc.id, false)} />
            {piezas.length ? <div className="mt-2 grid grid-cols-1 gap-2 sm:grid-cols-2">
              {piezas.map(pieza => <OpcionEquipo key={pieza.id} referencia={`equipo:${pieza.id}`} nombre={pieza.nombre} tipo={pieza.tipo} elegido={activo === pieza.id}
                detalle={[pieza.tipo, pieza.codigo || pieza.id.slice(-6)].filter(Boolean).join(' · ')} alElegir={() => seleccionar(pieza.id, '', false)} />)}
            </div> : null}
          </div>
        })}
        {individuales.length ? <div className="grid gap-2 sm:grid-cols-2">{individuales.map(equipo =>
          <OpcionEquipo key={equipo.id} referencia={`equipo:${equipo.id}`} nombre={equipo.nombre} tipo={equipo.tipo} elegido={activo === equipo.id}
            detalle={[equipo.tipo, equipo.codigo || equipo.id.slice(-6), equipo.ubicacion].filter(Boolean).join(' · ')}
            alElegir={() => seleccionar(equipo.id, '', false)} />)}</div> : null}
      </div>
    })}
    {opciones && !opciones.equipos.some(e => grupos.includes(e.grupo)) && !opciones.conjuntos.some(c => grupos.includes(c.grupo)) ? <p className="text-sm text-muted-foreground">Aquí todavía no hay equipos registrados.</p> : null}
    <OpcionEquipo nombre={esOficina ? 'Incidencia general de la oficina' : 'Equipo por identificar'} detalle={esOficina ? 'Para un problema sin equipo específico' : 'Puedes identificarlo después'} icono={<CircleHelp size={25} aria-hidden />}
      elegido={pendiente} alElegir={() => seleccionar(null, '', true)} />
  </fieldset>
}

function OpcionEquipo({ nombre, tipo, detalle, elegido, icono, referencia, alElegir }: {
  nombre: string; tipo?: string; detalle: string; elegido: boolean; icono?: ReactNode; referencia?: string; alElegir: () => void
}) {
  return <button type="button" data-destino={referencia} aria-pressed={elegido} onClick={alElegir}
    className={`flex min-h-16 w-full min-w-0 items-center gap-2.5 rounded-lg border px-2.5 py-2 text-left transition-colors focus-visible:ring-2 focus-visible:ring-accion ${elegido ? 'border-accion bg-primary-soft' : 'border-border bg-surface hover:border-warning'}`}>
    {icono ? <span className="grid size-12 shrink-0 place-items-center rounded-lg bg-warning-soft text-warning-strong">{icono}</span> : <IconoTipoEquipo tipo={tipo} tamano={26} conFondo />}
    <span className="min-w-0 flex-1"><span className="block break-words text-sm font-semibold">{nombre}</span><span className="block break-words text-xs text-muted-foreground">{detalle}</span></span>
    {elegido ? <Check size={17} aria-hidden className="shrink-0 text-primary-strong" /> : null}
  </button>
}
