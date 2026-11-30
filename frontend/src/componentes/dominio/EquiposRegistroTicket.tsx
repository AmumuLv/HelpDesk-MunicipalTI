import { Check, CircleHelp, Monitor } from 'lucide-react'
import type { ReactNode } from 'react'
import { colorTipoEquipo } from '../../dominio/color-equipo'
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
  const grupos = esOficina ? ['oficina'] : soloPropios ? ['propios'] : ['propios']
  const equiposVisibles = (opciones?.equipos ?? []).filter(equipo => grupos.includes(equipo.grupo))
  const conjuntosVisibles = (opciones?.conjuntos ?? []).filter(pc => grupos.includes(pc.grupo))
  const idsConjuntos = new Set(conjuntosVisibles.map(pc => pc.id))
  const individuales = equiposVisibles.filter(equipo => !equipo.conjunto_id || !idsConjuntos.has(equipo.conjunto_id))
  const hayEquipos = conjuntosVisibles.length > 0 || individuales.length > 0

  return (
    <div className="space-y-3 border-t border-border pt-4" role="group" aria-label={esOficina ? 'Equipos compartidos de la oficina' : 'Equipos y conjuntos del usuario'}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="text-sm font-bold text-foreground">
          {esOficina ? 'Equipos compartidos de la oficina' : 'Equipos y conjuntos del usuario'}
        </h3>
        <span className="text-xs text-muted-foreground">
          Elige una computadora completa o un componente específico
        </span>
      </div>

      {conjuntosVisibles.length > 0 ? (
        <div className="space-y-2.5">
          {conjuntosVisibles.map(pc => {
            const piezas = equiposVisibles.filter(equipo => equipo.conjunto_id === pc.id)
            const pcElegida = conjunto === pc.id && !activo
            const tienePiezaElegida = piezas.some(pieza => pieza.id === activo)
            return (
              <div
                key={pc.id}
                className={`overflow-hidden rounded-[var(--radius-panel)] border transition-colors ${
                  pcElegida || tienePiezaElegida
                    ? 'border-primary bg-surface ring-1 ring-primary/40'
                    : 'border-primary-borde/70 bg-surface'
                }`}
              >
                {/* Cabecera seleccionable: Computadora completa */}
                <button
                  type="button"
                  data-destino={`pc:${pc.id}`}
                  aria-pressed={pcElegida}
                  onClick={() => seleccionar(null, pc.id, false)}
                  className={`flex w-full items-center gap-3 px-3.5 py-2.5 text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-accion ${
                    pcElegida
                      ? 'bg-primary-soft'
                      : 'bg-primary-soft/45 hover:bg-primary-soft/75'
                  }`}
                >
                  <span className={`grid size-9 shrink-0 place-items-center rounded-[var(--radius-control)] transition-colors ${
                    pcElegida
                      ? 'bg-primary text-white'
                      : 'bg-primary/14 text-primary-strong'
                  }`}>
                    <Monitor size={18} aria-hidden />
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="flex flex-wrap items-center gap-2">
                      <span className={`truncate text-sm font-bold ${pcElegida ? 'text-primary-strong' : 'text-foreground'}`}>
                        {pc.nombre}
                      </span>
                      <span className="rounded-full border border-primary-borde bg-primary-soft px-2 py-0.5 text-[11px] font-semibold text-primary-strong">
                        Conjunto completo
                      </span>
                    </span>
                    <span className="mt-0.5 block text-xs text-muted-foreground">
                      {piezas.length
                        ? `Incluye ${piezas.length} ${piezas.length === 1 ? 'componente registrado' : 'componentes registrados'}`
                        : 'Computadora completa'}
                    </span>
                  </span>
                  <span className={`grid size-5 shrink-0 place-items-center rounded-full border transition-colors ${
                    pcElegida
                      ? 'border-primary bg-primary text-white'
                      : 'border-primary-borde bg-surface'
                  }`}>
                    {pcElegida ? <Check size={12} strokeWidth={2.8} aria-hidden /> : null}
                  </span>
                </button>

                {/* Componentes individuales del conjunto */}
                {piezas.length > 0 ? (
                  <div className="border-t border-border/80 bg-surface-2/60 px-3 py-2.5">
                    <p className="mb-2 text-[11px] font-bold uppercase tracking-wider text-muted-foreground">
                      O elige solo un componente
                    </p>
                    <div className={`grid grid-cols-1 gap-2 ${piezas.length > 1 ? 'sm:grid-cols-2' : ''}`}>
                      {piezas.map(pieza => (
                        <OpcionEquipo
                          key={pieza.id}
                          referencia={`equipo:${pieza.id}`}
                          nombre={pieza.nombre}
                          tipo={pieza.tipo}
                          elegido={activo === pieza.id}
                          detalle={[pieza.tipo, pieza.codigo || pieza.id.slice(-6)].filter(Boolean).join(' · ')}
                          alElegir={() => seleccionar(pieza.id, '', false)}
                        />
                      ))}
                    </div>
                  </div>
                ) : null}
              </div>
            )
          })}
        </div>
      ) : null}

      {individuales.length > 0 ? (
        <div className="space-y-2">
          {conjuntosVisibles.length > 0 ? (
            <p className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground">
              Equipos individuales
            </p>
          ) : null}
          <div className={`grid grid-cols-1 gap-2 ${individuales.length > 1 ? 'sm:grid-cols-2' : ''}`}>
            {individuales.map(equipo => (
              <OpcionEquipo
                key={equipo.id}
                referencia={`equipo:${equipo.id}`}
                nombre={equipo.nombre}
                tipo={equipo.tipo}
                elegido={activo === equipo.id}
                detalle={[equipo.tipo, equipo.codigo || equipo.id.slice(-6), equipo.ubicacion].filter(Boolean).join(' · ')}
                alElegir={() => seleccionar(equipo.id, '', false)}
              />
            ))}
          </div>
        </div>
      ) : null}

      {opciones && !hayEquipos ? (
        <p className="rounded-[var(--radius-control)] border border-dashed border-border bg-surface-2 px-3 py-2.5 text-xs text-muted-foreground">
          {esOficina
            ? 'Esta oficina no tiene equipos compartidos registrados. Puedes continuar con «Incidencia general de la oficina».'
            : 'Este usuario no tiene equipos ni conjuntos propios registrados. Puedes continuar con «Equipo por identificar».'}
        </p>
      ) : null}

      <OpcionEquipo
        nombre={esOficina ? 'Incidencia general de la oficina' : 'Equipo por identificar'}
        detalle={esOficina ? 'Para problemas de red, sistema o sin equipo específico' : 'Si aún no sabes qué equipo es, puedes identificarlo después'}
        icono={<CircleHelp size={18} aria-hidden />}
        elegido={pendiente}
        discreto
        alElegir={() => seleccionar(null, '', true)}
      />
    </div>
  )
}

function OpcionEquipo({ nombre, tipo, detalle, elegido, icono, referencia, discreto, alElegir }: {
  nombre: string; tipo?: string; detalle: string; elegido: boolean; icono?: ReactNode; referencia?: string; discreto?: boolean; alElegir: () => void
}) {
  const tokenColor = !discreto && !icono ? colorTipoEquipo(tipo) : null
  return (
    <button
      type="button"
      data-destino={referencia}
      aria-pressed={elegido}
      onClick={alElegir}
      className={`relative flex min-h-[3.5rem] w-full min-w-0 items-center gap-2.5 overflow-hidden rounded-[var(--radius-control)] border px-3 py-2 text-left transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accion ${
        elegido
          ? 'border-primary bg-primary-soft ring-1 ring-primary'
          : discreto
            ? 'border-dashed border-input bg-surface-2/60 hover:border-primary-borde hover:bg-surface'
            : 'border-border bg-surface hover:border-primary-borde hover:bg-surface-2'
      }`}
    >
      {tokenColor ? (
        <span
          aria-hidden
          className="absolute inset-y-0 left-0 w-1"
          style={{ backgroundColor: `var(${tokenColor})`, opacity: elegido ? 1 : 0.7 }}
        />
      ) : null}
      {icono ? (
        <span className={`grid size-9 shrink-0 place-items-center rounded-[var(--radius-control)] ${elegido ? 'bg-primary text-white' : 'bg-muted text-muted-foreground'}`}>
          {icono}
        </span>
      ) : (
        <span className="pl-0.5">
          <IconoTipoEquipo tipo={tipo} tamano={20} conFondo />
        </span>
      )}
      <span className="min-w-0 flex-1">
        <span className={`block truncate text-sm font-semibold ${elegido ? 'text-primary-strong' : 'text-foreground'}`} title={nombre}>
          {nombre}
        </span>
        <span className="block truncate text-xs text-muted-foreground" title={detalle}>
          {detalle}
        </span>
      </span>
      <span className={`grid size-5 shrink-0 place-items-center rounded-full border transition-colors ${
        elegido
          ? 'border-primary bg-primary text-white'
          : 'border-input bg-surface'
      }`}>
        {elegido ? <Check size={12} strokeWidth={2.8} aria-hidden /> : null}
      </span>
    </button>
  )
}
