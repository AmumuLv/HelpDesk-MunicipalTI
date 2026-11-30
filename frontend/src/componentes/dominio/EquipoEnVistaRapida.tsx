/**
 * Vista rápida de un equipo en panel lateral (Sheet) desde la tabla de Equipos.
 *
 * Sigue el mismo patrón de «TicketEnVistaRapida» en Tickets: permite consultar
 * ubicación, responsable, estado, totalidad y especificaciones técnicas sin
 * perder la posición ni los filtros del inventario, con acceso directo a la
 * ficha completa para editar o ver el historial.
 */

import {
  ArrowRight,
  Barcode,
  Building2,
  Cpu,
  FileText,
  HardDrive,
  Layers,
  MapPin,
  MemoryStick,
  Monitor,
  Network,
  ShieldCheck,
  Tag,
  UserRound,
  Wifi,
} from 'lucide-react'
import { Link, useNavigate } from 'react-router-dom'

import { useActivo } from '../../api/hooks'
import type { ItemActivo } from '../../api/tipos'
import { etiquetaPropiedad } from '../../dominio/propiedad'
import { Button } from '../base/Button'
import { ErrorState, SkeletonPanel } from '../base/Estructura'
import { Sheet } from '../base/Sobreposiciones'
import { AvatarTecnico } from './AvatarTecnico'
import { CompletitudBadge, DisponibilidadBadge } from './Badge'
import { EnlaceOficina } from './EnlaceOficina'
import { IconoTipoEquipo } from './IconoTipoEquipo'
import { ZonaBadge } from './ZonaBadge'

interface PropsEquipoVistaRapida {
  equipo?: ItemActivo | undefined
  equipoId?: string | undefined
  zonaColorIndice?: number
  volverInventario: string
  cerrar: () => void
}

export function EquipoEnVistaRapida({
  equipo,
  equipoId,
  zonaColorIndice,
  volverInventario,
  cerrar,
}: PropsEquipoVistaRapida) {
  const navegar = useNavigate()
  const idActivo = equipo?.id ?? equipoId
  const detalle = useActivo(idActivo)
  const datos = detalle.data ?? equipo

  const marcaModelo = [datos?.marca, datos?.modelo].filter(Boolean).join(' · ')
  const propEtiqueta = etiquetaPropiedad(datos?.propiedad || '')
  const esPersonal = (datos?.propiedad || '').trim().toLocaleLowerCase('es') === 'personal'
  const tieneFoto = equipo?.responsable_tiene_foto ?? datos?.responsable_tiene_foto

  const especificaciones = [
    { label: 'Código patrimonial', valor: datos?.codigo_patrimonial, icono: Barcode },
    { label: 'Marca', valor: datos?.marca, icono: Tag },
    { label: 'Modelo', valor: datos?.modelo, icono: Tag },
    { label: 'Procesador', valor: datos?.procesador, icono: Cpu },
    { label: 'Memoria RAM', valor: datos?.memoria_ram, icono: MemoryStick },
    { label: 'Almacenamiento', valor: datos?.almacenamiento, icono: HardDrive },
    { label: 'Pantalla', valor: datos?.tamano_pantalla, icono: Monitor },
    { label: 'Dirección IP', valor: datos?.direccion_ip, icono: Network },
    { label: 'Dirección MAC', valor: datos?.direccion_mac, icono: Wifi },
  ].filter((item) => Boolean(item.valor && String(item.valor).trim()))

  return (
    <Sheet
      abierto={Boolean(idActivo)}
      alCerrar={cerrar}
      className="right-0"
      ancho="lg"
      titulo={datos?.nombre_equipo || datos?.tipo || 'Vista rápida del equipo'}
      descripcion={
        datos
          ? [datos.tipo, marcaModelo || null].filter(Boolean).join(' · ')
          : 'Datos registrados en el inventario.'
      }
      pie={
        datos ? (
          <div className="flex items-center justify-end gap-2">
            <Button variante="secundario" onClick={cerrar}>
              Cerrar
            </Button>
            <Button
              variante="primario"
              icono={<ArrowRight size={15} aria-hidden />}
              onClick={() => {
                cerrar()
                navegar(`/panel/equipos/${datos.id}`, { state: { volverInventario } })
              }}
            >
              Abrir ficha completa
            </Button>
          </div>
        ) : undefined
      }
    >
      {!datos && detalle.isPending ? (
        <SkeletonPanel filas={4} />
      ) : !datos && detalle.isError ? (
        <ErrorState
          compacto
          mensaje="No se pudo abrir los datos del equipo."
          alReintentar={() => void detalle.refetch()}
        />
      ) : datos ? (
        <div className="space-y-4">
          {/* Tarjeta principal: Tipo, Estado y Totalidad de datos */}
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-[var(--radius-panel)] border border-border bg-surface-2/70 p-4">
            <div className="flex min-w-0 items-center gap-3">
              <IconoTipoEquipo tipo={datos.tipo} tamano={22} conFondo />
              <div className="min-w-0">
                <p className="truncate text-base font-extrabold text-foreground">
                  {datos.nombre_equipo || datos.tipo || 'Sin nombre'}
                </p>
                <p className="truncate text-xs text-muted-foreground">
                  {datos.tipo || 'Sin tipo'}
                  {marcaModelo ? ` · ${marcaModelo}` : ''}
                </p>
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <DisponibilidadBadge estado={datos.estado} tamano="sm" />
              <CompletitudBadge porcentaje={datos.completitud} faltantes={datos.faltantes} />
            </div>
          </div>

          {/* Ubicación y asignación */}
          <section className="rounded-[var(--radius-control)] border border-border bg-surface p-3.5">
            <h3 className="mb-3 flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-muted-foreground">
              <MapPin size={13} className="text-primary" aria-hidden />
              <span>Ubicación y asignación</span>
            </h3>
            <dl className="grid gap-2.5 sm:grid-cols-2">
              <div className="rounded-[var(--radius-control)] border border-border/60 bg-surface-2/50 px-3 py-2">
                <dt className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">Zona</dt>
                <dd className="mt-1.5">
                  <ZonaBadge id={datos.zona_id} nombre={datos.zona_nombre} colorIndice={zonaColorIndice} />
                </dd>
              </div>

              <div className="rounded-[var(--radius-control)] border border-border/60 bg-surface-2/50 px-3 py-2">
                <dt className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">Oficina</dt>
                <dd className="mt-1.5 truncate text-sm font-semibold">
                  <EnlaceOficina
                    id={datos.oficina_id}
                    nombre={datos.oficina_nombre}
                    zonaId={datos.zona_id}
                    colorIndice={zonaColorIndice}
                  />
                </dd>
              </div>

              <div className="rounded-[var(--radius-control)] border border-border/60 bg-surface-2/50 px-3 py-2">
                <dt className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                  Responsable
                </dt>
                <dd className="mt-1.5">
                  {datos.responsable_id ? (
                    <Link
                      to={`/panel/usuarios/${datos.responsable_id}`}
                      onClick={cerrar}
                      className="inline-flex min-w-0 max-w-full items-center gap-2 text-sm font-semibold text-info-strong hover:underline"
                    >
                      <AvatarTecnico
                        id={datos.responsable_id}
                        nombre={datos.responsable_nombre || 'Usuario'}
                        tieneFoto={tieneFoto}
                        tamano="sm"
                      />
                      <span className="truncate">{datos.responsable_nombre || 'Ver perfil'}</span>
                    </Link>
                  ) : (
                    <span className="inline-flex items-center gap-1.5 rounded-full border border-cyan-500/30 bg-cyan-500/10 px-2.5 py-0.5 text-xs font-medium text-cyan-800 dark:border-cyan-400/35 dark:bg-cyan-500/15 dark:text-cyan-200">
                      <Building2 size={12} className="shrink-0" aria-hidden />
                      <span>Uso común (oficina)</span>
                    </span>
                  )}
                </dd>
              </div>

              <div className="rounded-[var(--radius-control)] border border-border/60 bg-surface-2/50 px-3 py-2">
                <dt className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                  Conjunto y propiedad
                </dt>
                <dd className="mt-1.5 flex flex-wrap items-center gap-2 text-xs font-medium text-foreground">
                  {datos.conjunto_nombre ? (
                    <span className="inline-flex items-center gap-1 rounded-full bg-primary/10 px-2 py-0.5 text-primary">
                      <Layers size={12} aria-hidden />
                      <span>{datos.conjunto_nombre}</span>
                    </span>
                  ) : (
                    <span className="text-muted-foreground">Sin conjunto</span>
                  )}
                  {propEtiqueta ? (
                    <span className="inline-flex items-center gap-1 rounded-full border border-border bg-surface px-2 py-0.5">
                      {esPersonal ? (
                        <UserRound size={12} className="text-violet-600 dark:text-violet-400" aria-hidden />
                      ) : (
                        <Building2 size={12} className="text-primary" aria-hidden />
                      )}
                      <span>{propEtiqueta}</span>
                    </span>
                  ) : null}
                </dd>
              </div>
            </dl>
          </section>

          {/* Identificación y especificaciones técnicas */}
          <section className="rounded-[var(--radius-control)] border border-border bg-surface p-3.5">
            <h3 className="mb-3 flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-muted-foreground">
              <ShieldCheck size={13} className="text-primary" aria-hidden />
              <span>Especificaciones técnicas</span>
            </h3>
            {especificaciones.length > 0 ? (
              <dl className="grid gap-2.5 sm:grid-cols-2">
                {especificaciones.map(({ label, valor, icono: Icono }) => (
                  <div
                    key={label}
                    className="rounded-[var(--radius-control)] border border-border/60 bg-surface-2/50 px-3 py-2"
                  >
                    <dt className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                      <Icono size={12} className="shrink-0 text-primary/80" aria-hidden />
                      <span>{label}</span>
                    </dt>
                    <dd className="mt-1 break-words text-sm font-semibold text-foreground">{String(valor)}</dd>
                  </div>
                ))}
              </dl>
            ) : (
              <p className="text-sm italic text-muted-foreground">
                Este equipo aún no tiene especificaciones técnicas registradas. Abre la ficha completa para completarlas.
              </p>
            )}
          </section>

          {/* Observaciones si existen */}
          {datos.observaciones ? (
            <section className="rounded-[var(--radius-control)] border border-border bg-surface p-3.5">
              <h3 className="mb-1.5 flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-muted-foreground">
                <FileText size={13} className="text-primary" aria-hidden />
                <span>Observaciones</span>
              </h3>
              <p className="whitespace-pre-wrap break-words text-sm leading-relaxed text-foreground">
                {datos.observaciones}
              </p>
            </section>
          ) : null}
        </div>
      ) : null}
    </Sheet>
  )
}
