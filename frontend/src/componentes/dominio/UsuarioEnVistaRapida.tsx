/**
 * Vista rápida de un usuario en panel lateral (Sheet).
 *
 * Permite consultar cargo, contacto, ubicación, estado de cuenta y equipos a
 * cargo directamente desde Ficha de oficina u otras vistas sin abandonar la
 * página actual, con botón para abrir el perfil completo.
 */

import { useQuery } from '@tanstack/react-query'
import {
  ArrowRight,
  Briefcase,
  Building2,
  Layers,
  Mail,
  MapPin,
  Monitor,
  Phone,
  ShieldCheck,
  UserRound,
} from 'lucide-react'
import { Link, useNavigate } from 'react-router-dom'

import { api } from '../../api/cliente'
import { claves } from '../../api/consultas'
import type { UsuarioDetalle } from '../../api/tipos'
import { etiquetaRol, numero, plural } from '../../dominio/formato'
import { Button } from '../base/Button'
import { ErrorState, InsigniaRol, SkeletonPanel } from '../base/Estructura'
import { Sheet } from '../base/Sobreposiciones'
import { AvatarTecnico } from './AvatarTecnico'
import { DisponibilidadBadge } from './Badge'
import { IconoTipoEquipo } from './IconoTipoEquipo'
import { ZonaBadge } from './ZonaBadge'

type EquipoAsignadoResumen = {
  id: string
  nombre: string
  tipo: string
  codigo_patrimonial: string | null
  conjunto_nombre?: string | null
  estado?: string | null
}

type UsuarioResumenRapido = Omit<UsuarioDetalle, 'equipos_responsable'> & {
  equipos_responsable: EquipoAsignadoResumen[]
}

export function UsuarioEnVistaRapida({
  id,
  cerrar,
  alAbrirEquipo,
}: {
  id: string | undefined
  cerrar: () => void
  alAbrirEquipo?: (equipoId: string) => void
}) {
  const navegar = useNavigate()
  const perfil = useQuery({
    queryKey: claves.usuario(id ?? ''),
    queryFn: () => api.obtener<UsuarioResumenRapido>(`/usuarios/${id}`),
    enabled: Boolean(id),
    retry: false,
  })
  const datos = id ? perfil.data : undefined

  return (
    <Sheet
      abierto={Boolean(id)}
      alCerrar={cerrar}
      className="right-0"
      ancho="lg"
      titulo={datos?.nombre ?? 'Perfil de usuario'}
      descripcion={datos?.cargo || (datos ? etiquetaRol(datos.rol) : 'Consultando datos del usuario…')}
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
                navegar(`/panel/usuarios/${datos.id}`)
              }}
            >
              Abrir perfil completo
            </Button>
          </div>
        ) : undefined
      }
    >
      {perfil.isPending ? (
        <SkeletonPanel filas={4} />
      ) : perfil.isError ? (
        <ErrorState compacto mensaje="No pudimos cargar el perfil del usuario." alReintentar={() => void perfil.refetch()} />
      ) : datos ? (
        <div className="space-y-4">
          {/* Cabecera con avatar, nombre, cargo y rol */}
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-[var(--radius-panel)] border border-border bg-surface-2/70 p-4">
            <div className="flex min-w-0 items-center gap-3">
              <AvatarTecnico id={datos.id} nombre={datos.nombre} tieneFoto={datos.tiene_foto} tamano="lg" />
              <div className="min-w-0">
                <p className="truncate text-base font-extrabold text-foreground">{datos.nombre}</p>
                <p className="mt-0.5 flex items-center gap-1.5 truncate text-xs text-muted-foreground">
                  <Briefcase size={12} className="shrink-0 text-primary" aria-hidden />
                  <span className="truncate">{datos.cargo?.trim() || 'Sin cargo registrado'}</span>
                </p>
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-1.5">
              <InsigniaRol rol={datos.rol} />
              <span
                className={
                  datos.activo
                    ? 'inline-flex items-center gap-1 rounded-full border border-emerald-500/35 bg-emerald-500/12 px-2.5 py-0.5 text-[11px] font-semibold text-emerald-700 dark:text-emerald-300'
                    : 'inline-flex items-center gap-1 rounded-full border border-border bg-muted px-2.5 py-0.5 text-[11px] font-semibold text-muted-foreground'
                }
              >
                <ShieldCheck size={11} aria-hidden />
                <span>{datos.activo ? 'Activo' : 'Inactivo'}</span>
              </span>
            </div>
          </div>

          {/* Ubicación y contacto */}
          <section className="rounded-[var(--radius-control)] border border-border bg-surface p-3.5">
            <h3 className="mb-3 flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-muted-foreground">
              <UserRound size={13} className="text-primary" aria-hidden />
              <span>Ubicación y contacto</span>
            </h3>
            <dl className="grid gap-2.5 sm:grid-cols-2">
              <div className="rounded-[var(--radius-control)] border border-border/60 bg-surface-2/50 px-3 py-2">
                <dt className="flex items-center gap-1 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                  <MapPin size={11} className="text-primary" aria-hidden />
                  <span>Zona</span>
                </dt>
                <dd className="mt-1.5">
                  <ZonaBadge id={datos.zona_id} nombre={datos.zona_nombre} />
                </dd>
              </div>

              <div className="rounded-[var(--radius-control)] border border-border/60 bg-surface-2/50 px-3 py-2">
                <dt className="flex items-center gap-1 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                  <Building2 size={11} className="text-primary" aria-hidden />
                  <span>Oficina</span>
                </dt>
                <dd className="mt-1.5 truncate text-sm font-semibold text-foreground">
                  {datos.oficina_id ? (
                    <Link to={`/panel/oficinas/${datos.oficina_id}`} onClick={cerrar} className="text-info-strong hover:underline">
                      {datos.oficina_nombre || 'Ver oficina'}
                    </Link>
                  ) : (
                    datos.oficina_nombre || 'Sin oficina'
                  )}
                </dd>
              </div>

              <div className="rounded-[var(--radius-control)] border border-border/60 bg-surface-2/50 px-3 py-2">
                <dt className="flex items-center gap-1 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                  <Mail size={11} className="text-primary" aria-hidden />
                  <span>Correo</span>
                </dt>
                <dd className="mt-1 truncate text-sm font-medium text-foreground">{datos.email || 'Sin correo'}</dd>
              </div>

              <div className="rounded-[var(--radius-control)] border border-border/60 bg-surface-2/50 px-3 py-2">
                <dt className="flex items-center gap-1 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                  <Phone size={11} className="text-primary" aria-hidden />
                  <span>Teléfono / anexo</span>
                </dt>
                <dd className="mt-1 truncate text-sm font-medium text-foreground">
                  {[datos.telefono, datos.anexo ? `Anexo ${datos.anexo}` : null].filter(Boolean).join(' · ') || 'No registrado'}
                </dd>
              </div>
            </dl>
          </section>

          {/* Equipos a cargo */}
          <section className="rounded-[var(--radius-control)] border border-border bg-surface p-3.5">
            <div className="mb-3 flex items-center justify-between gap-2">
              <h3 className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-muted-foreground">
                <Monitor size={13} className="text-primary" aria-hidden />
                <span>Equipos a cargo</span>
              </h3>
              <span className="rounded-full bg-primary/10 px-2 py-0.5 text-[11px] font-bold text-primary">
                {plural(datos.equipos_responsable.length, 'equipo')}
              </span>
            </div>

            {datos.equipos_responsable.length === 0 ? (
              <p className="text-sm italic text-muted-foreground">No tiene equipos asignados directamente.</p>
            ) : (
              <ul className="flex max-h-64 flex-col gap-2 overflow-y-auto pr-1">
                {datos.equipos_responsable.map((eq) => (
                  <li key={eq.id}>
                    {alAbrirEquipo ? (
                      <button
                        type="button"
                        onClick={() => {
                          cerrar()
                          alAbrirEquipo(eq.id)
                        }}
                        className="group flex w-full items-center justify-between gap-2.5 rounded-[var(--radius-control)] border border-border/75 bg-surface-2/40 px-3 py-2 text-left transition-colors hover:border-primary/40 hover:bg-primary/5"
                      >
                        <div className="flex min-w-0 items-center gap-2.5">
                          <IconoTipoEquipo tipo={eq.tipo} tamano={16} conFondo />
                          <div className="min-w-0">
                            <p className="truncate text-sm font-semibold text-foreground group-hover:text-primary">
                              {eq.nombre || eq.tipo}
                            </p>
                            <p className="flex flex-wrap items-center gap-1.5 text-[11px] text-muted-foreground">
                              <span>{eq.tipo}</span>
                              {eq.codigo_patrimonial ? <span>· {eq.codigo_patrimonial}</span> : null}
                              {eq.conjunto_nombre ? (
                                <span className="inline-flex items-center gap-0.5 text-primary">
                                  <Layers size={10} aria-hidden />
                                  {eq.conjunto_nombre}
                                </span>
                              ) : null}
                            </p>
                          </div>
                        </div>
                        {eq.estado ? <DisponibilidadBadge estado={eq.estado} tamano="sm" /> : null}
                      </button>
                    ) : (
                      <Link
                        to={`/panel/equipos/${eq.id}`}
                        onClick={cerrar}
                        className="group flex items-center justify-between gap-2.5 rounded-[var(--radius-control)] border border-border/75 bg-surface-2/40 px-3 py-2 transition-colors hover:border-primary/40 hover:bg-primary/5"
                      >
                        <div className="flex min-w-0 items-center gap-2.5">
                          <IconoTipoEquipo tipo={eq.tipo} tamano={16} conFondo />
                          <div className="min-w-0">
                            <p className="truncate text-sm font-semibold text-foreground group-hover:text-primary">
                              {eq.nombre || eq.tipo}
                            </p>
                            <p className="text-[11px] text-muted-foreground">
                              {eq.tipo}
                              {eq.codigo_patrimonial ? ` · ${eq.codigo_patrimonial}` : ''}
                            </p>
                          </div>
                        </div>
                        {eq.estado ? <DisponibilidadBadge estado={eq.estado} tamano="sm" /> : null}
                      </Link>
                    )}
                  </li>
                ))}
              </ul>
            )}
          </section>

          {datos.tickets_creados != null ? (
            <p className="text-xs text-muted-foreground">
              Historial de reportes: <strong className="text-foreground">{numero(datos.tickets_creados)}</strong> tickets registrados.
            </p>
          ) : null}
        </div>
      ) : null}
    </Sheet>
  )
}
