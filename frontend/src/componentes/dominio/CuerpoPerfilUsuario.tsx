/**
 * Perfil adaptativo por rol (Usuario, Técnico TI, Administrador / Admin principal).
 *
 * Cada rol maneja y necesita ver información distinta:
 * - Administrador (dorado; con corona si es principal): nivel de acceso, alcance
 *   de control del sistema, tickets activos/resueltos y ayuda IA.
 * - Técnico TI (cian): carga actual de tickets, casos resueltos, ayuda IA,
 *   acceso directo a su ficha en Equipo TI y ubicación.
 * - Usuario (color de su zona): ubicación, cargo/contacto, tickets abiertos,
 *   equipos a su cargo (con listado detallado) e historial de reportes.
 */

import {
  ArrowRight,
  Briefcase,
  Building2,
  CheckCircle2,
  Clock,
  Crown,
  Mail,
  MapPin,
  Monitor,
  Phone,
  Shield,
  ShieldCheck,
  Sparkles,
  Ticket,
  Wrench,
} from 'lucide-react'
import { Link } from 'react-router-dom'

import { useFotoUsuario } from '../../api/fotos'
import { useZonas } from '../../api/hooks'
import type { UsuarioDetalle } from '../../api/tipos'
import { numero, plural } from '../../dominio/formato'
import { cn } from '../../lib/cn'
import { Avatar, InsigniaRol } from '../base/Estructura'
import { DisponibilidadBadge } from './Badge'
import { EtiquetaEstadoActivo } from './EtiquetaActivo'
import { IconoTipoEquipo } from './IconoTipoEquipo'
import { ZonaBadge } from './ZonaBadge'

type UsuarioPerfilExtendido = UsuarioDetalle & {
  carga_actual?: number
  tickets_resueltos?: number
  tickets_terceros?: number
}

function TarjetaDato({
  icono: Icono,
  rotulo,
  valor,
  color,
  sinDato,
}: {
  icono: typeof MapPin
  rotulo: string
  valor?: string | null
  color?: string
  sinDato?: boolean
}) {
  return (
    <div className="flex min-w-0 items-start gap-2.5 rounded-[var(--radius-panel)] border border-border bg-surface-2/70 p-2.5">
      <span
        aria-hidden="true"
        className="flex size-8 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-primary"
        style={
          color
            ? { backgroundColor: `color-mix(in srgb, ${color} 18%, transparent)`, color }
            : undefined
        }
      >
        <Icono size={16} />
      </span>
      <span className="min-w-0">
        <span className="block text-[10px] font-bold uppercase tracking-wider text-muted-foreground">
          {rotulo}
        </span>
        <span
          className={cn(
            'mt-0.5 block break-words text-sm leading-snug',
            sinDato || !valor?.trim() ? 'italic text-muted-foreground' : 'font-semibold text-foreground',
          )}
        >
          {valor?.trim() ? valor : 'Sin indicar'}
        </span>
      </span>
    </div>
  )
}

function Metrica({
  valor,
  rotulo,
  icono: Icono,
  acento,
  detalle,
}: {
  valor: string
  rotulo: string
  icono: typeof Ticket
  acento?: string
  detalle?: string
}) {
  return (
    <div className="flex min-w-0 flex-col items-center gap-0.5 rounded-[var(--radius-panel)] border border-border bg-surface-2/70 px-3 py-2.5 text-center">
      <Icono size={15} aria-hidden="true" className={cn('shrink-0', acento ?? 'text-primary')} />
      <span className="text-xl font-extrabold leading-tight tabular-nums text-foreground">{valor}</span>
      <span className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground">{rotulo}</span>
      {detalle ? <span className="text-[11px] text-muted-foreground">{detalle}</span> : null}
    </div>
  )
}

export function CuerpoPerfilUsuario({
  usuario,
  acciones,
}: {
  usuario: UsuarioPerfilExtendido
  acciones?: React.ReactNode
}) {
  const zonas = useZonas({ solo_activas: false })
  const foto = useFotoUsuario(usuario.id, usuario.tiene_foto)
  const colorZona = (() => {
    const zona = zonas.data?.items.find((z) => z.id === usuario.zona_id)
    const indice = zona?.color_indice
    return indice !== undefined && indice >= 1 && indice <= 8 ? `var(--zona-${indice})` : null
  })()

  const esAdmin = usuario.rol === 'administrador'
  const esPrincipal = Boolean(esAdmin && usuario.administrador_principal)
  const esTecnico = usuario.rol === 'tecnico'
  const equipos = usuario.equipos_responsable ?? []
  const ticketsAbiertos = usuario.tickets_activos ?? 0
  const cargaTecnico = usuario.carga_actual ?? ticketsAbiertos
  const ticketsResueltos = usuario.tickets_resueltos ?? 0
  const ticketsCreados = usuario.tickets_creados ?? 0

  // Color principal de cabecera según el rol
  const colorCabecera = esAdmin ? '#D97706' : esTecnico ? '#0891B2' : colorZona

  return (
    <div className="flex flex-col gap-4">
      {/* Cabecera adaptada al rol */}
      <header
        className="-mx-1 -mt-1 rounded-[var(--radius-panel)] border border-border/70 px-4 py-4"
        style={
          colorCabecera
            ? {
                background: `linear-gradient(135deg, color-mix(in srgb, ${colorCabecera} 18%, var(--color-surface)) 0%, var(--color-surface) 100%)`,
                borderTopWidth: '3px',
                borderTopColor: colorCabecera,
              }
            : undefined
        }
      >
        <div className="flex items-start gap-3.5">
          <span
            className="shrink-0 rounded-full"
            style={
              colorCabecera
                ? { boxShadow: `0 0 0 3px color-mix(in srgb, ${colorCabecera} 45%, transparent)` }
                : undefined
            }
          >
            <Avatar nombre={usuario.nombre} tamano="lg" foto={foto} className="size-14 text-lg" />
          </span>
          <div className="min-w-0 flex-1">
            <h3 className="truncate text-lg font-extrabold leading-tight text-foreground">{usuario.nombre}</h3>
            <p className="mt-0.5 flex min-w-0 items-center gap-1.5 text-xs text-muted-foreground">
              <Mail size={13} aria-hidden className="shrink-0" />
              <span className="truncate">{usuario.email || 'Sin correo registrado'}</span>
            </p>
            <div className="mt-2 flex flex-wrap items-center gap-1.5">
              <InsigniaRol rol={usuario.rol} principal={esPrincipal} />
              <EtiquetaEstadoActivo activo={usuario.activo} />
              {usuario.zona_nombre || usuario.oficina_nombre ? (
                <ZonaBadge id={usuario.zona_id} nombre={usuario.zona_nombre} />
              ) : null}
            </div>
          </div>
        </div>

        {/* Enlace rápido para técnicos hacia su panel en Equipo TI */}
        {esTecnico ? (
          <div className="mt-3 flex items-center justify-between border-t border-border/60 pt-2.5 text-xs">
            <span className="inline-flex items-center gap-1.5 font-medium text-cyan-800 dark:text-cyan-300">
              <Wrench size={13} aria-hidden="true" />
              <span>Integrante del Equipo TI de soporte</span>
            </span>
            <Link
              to={`/panel/equipo-ti/${usuario.id}`}
              className="inline-flex items-center gap-1 font-bold text-primary hover:underline"
            >
              <span>Ver rendimiento</span>
              <ArrowRight size={12} aria-hidden="true" />
            </Link>
          </div>
        ) : null}

        {/* Banda de autoridad para administradores */}
        {esAdmin ? (
          <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-amber-500/25 pt-2.5 text-xs">
            <span className="inline-flex items-center gap-1.5 font-semibold text-amber-800 dark:text-amber-300">
              {esPrincipal ? <Crown size={14} aria-hidden="true" /> : <Shield size={14} aria-hidden="true" />}
              <span>
                {esPrincipal
                  ? 'Administrador principal · Control total y configuración del sistema'
                  : 'Administrador · Gestión de usuarios, inventario y operaciones TI'}
              </span>
            </span>
          </div>
        ) : null}
      </header>

      {/* Bloque de métricas diferenciado por rol (paleta limpia y textos naturales) */}
      {esAdmin ? (
        <section aria-label="Resumen de administración" className="space-y-3">
          <p className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground">
            Resumen administrativo
          </p>
          <div className="grid grid-cols-3 gap-2">
            <Metrica
              icono={esPrincipal ? Crown : Shield}
              acento="text-amber-600 dark:text-amber-400"
              rotulo="Nivel de acceso"
              valor={esPrincipal ? 'Total' : 'Completo'}
              detalle={esPrincipal ? 'Control total del sistema' : 'Gestión operativa y usuarios'}
            />
            <Metrica
              icono={Ticket}
              acento="text-amber-600 dark:text-amber-400"
              rotulo="Tickets a su cargo"
              valor={numero(cargaTecnico)}
              detalle={
                cargaTecnico === 0
                  ? 'Sin casos asignados'
                  : cargaTecnico === 1
                    ? '1 caso en atención'
                    : `${numero(cargaTecnico)} casos en atención`
              }
            />
            <Metrica
              icono={Sparkles}
              acento="text-amber-600 dark:text-amber-400"
              rotulo="Asistente IA"
              valor={usuario.recomendaciones_ia ? 'Activa' : 'Inactiva'}
              detalle={usuario.recomendaciones_ia ? 'Recomendaciones habilitadas' : 'Sin recomendaciones'}
            />
          </div>
          <div className="flex flex-wrap gap-1.5 rounded-[var(--radius-control)] border border-amber-500/25 bg-amber-500/[0.05] px-3 py-2 text-[11px] font-semibold text-amber-900 dark:text-amber-200">
            <span className="inline-flex items-center gap-1 rounded-full bg-amber-500/15 px-2 py-0.5">
              <ShieldCheck size={11} aria-hidden="true" /> Usuarios y roles
            </span>
            <span className="inline-flex items-center gap-1 rounded-full bg-amber-500/15 px-2 py-0.5">
              <ShieldCheck size={11} aria-hidden="true" /> Inventario y zonas
            </span>
            <span className="inline-flex items-center gap-1 rounded-full bg-amber-500/15 px-2 py-0.5">
              <ShieldCheck size={11} aria-hidden="true" /> Tickets y SLA
            </span>
            <span className="inline-flex items-center gap-1 rounded-full bg-amber-500/15 px-2 py-0.5">
              <ShieldCheck size={11} aria-hidden="true" /> Auditoría
            </span>
          </div>
        </section>
      ) : esTecnico ? (
        <section aria-label="Actividad operativa del técnico">
          <p className="mb-1.5 text-[11px] font-bold uppercase tracking-wider text-muted-foreground">
            Actividad operativa TI
          </p>
          <div className="grid grid-cols-3 gap-2">
            <Metrica
              icono={Wrench}
              acento="text-cyan-600 dark:text-cyan-400"
              rotulo="Tickets asignados"
              valor={numero(cargaTecnico)}
              detalle={
                cargaTecnico === 0
                  ? 'Disponible para atender'
                  : cargaTecnico === 1
                    ? '1 caso en atención'
                    : `${numero(cargaTecnico)} casos en atención`
              }
            />
            <Metrica
              icono={CheckCircle2}
              acento="text-cyan-600 dark:text-cyan-400"
              rotulo="Tickets resueltos"
              valor={numero(ticketsResueltos)}
              detalle={ticketsResueltos === 0 ? 'Aún sin cierres' : 'Cerrados con éxito'}
            />
            <Metrica
              icono={Sparkles}
              acento="text-cyan-600 dark:text-cyan-400"
              rotulo="Asistente IA"
              valor={usuario.recomendaciones_ia ? 'Activa' : 'Inactiva'}
              detalle={usuario.recomendaciones_ia ? 'Recomendaciones habilitadas' : 'Sin recomendaciones'}
            />
          </div>
        </section>
      ) : (
        <section aria-label="Actividad del usuario">
          <p className="mb-1.5 text-[11px] font-bold uppercase tracking-wider text-muted-foreground">Actividad</p>
          <div className="grid grid-cols-3 gap-2">
            <Metrica
              icono={Ticket}
              rotulo={ticketsAbiertos === 1 ? 'Ticket abierto' : 'Tickets abiertos'}
              valor={numero(ticketsAbiertos)}
              detalle={ticketsAbiertos === 0 ? 'Ninguno en curso' : 'En atención por TI'}
            />
            <Metrica
              icono={Monitor}
              rotulo={equipos.length === 1 ? 'Equipo a cargo' : 'Equipos a cargo'}
              valor={numero(equipos.length)}
              detalle={equipos.length === 0 ? 'Sin equipos asignados' : 'Registrados en inventario'}
            />
            <Metrica
              icono={Clock}
              rotulo="Historial"
              valor={numero(ticketsCreados)}
              detalle={
                ticketsCreados === 0
                  ? 'Sin reportes previos'
                  : ticketsCreados === 1
                    ? '1 ticket reportado'
                    : 'Tickets reportados'
              }
            />
          </div>
        </section>
      )}

      {/* Ubicación y datos de contacto */}
      <section aria-label="Datos de la persona" className="grid grid-cols-1 gap-2 sm:grid-cols-2">
        <TarjetaDato icono={MapPin} rotulo="Zona" valor={usuario.zona_nombre} color={colorCabecera ?? undefined} />
        <TarjetaDato icono={Building2} rotulo="Oficina" valor={usuario.oficina_nombre} color={colorCabecera ?? undefined} />
        <TarjetaDato icono={Briefcase} rotulo="Cargo" valor={usuario.cargo} color={colorCabecera ?? undefined} />
        <TarjetaDato
          icono={Phone}
          rotulo={usuario.anexo ? 'Teléfono y anexo' : 'Teléfono'}
          valor={[usuario.telefono, usuario.anexo && `anexo ${usuario.anexo}`].filter(Boolean).join(' · ')}
          color={colorCabecera ?? undefined}
        />
      </section>

      {/* Equipos a su cargo: siempre visible para usuarios; para técnico/admin solo si tiene equipos asignados */}
      {!esAdmin && (!esTecnico || equipos.length > 0) ? (
        <section aria-label="Equipos a su cargo">
          <p className="mb-1.5 flex items-center justify-between text-[11px] font-bold uppercase tracking-wider text-muted-foreground">
            <span>Equipos a su cargo</span>
            <span className="font-semibold normal-case text-foreground">{plural(equipos.length, 'equipo')}</span>
          </p>
          {equipos.length ? (
            <ul className="flex flex-col gap-1.5">
              {equipos.slice(0, 5).map((equipo) => (
                <li
                  key={equipo.id}
                  className="flex items-center justify-between gap-2.5 rounded-[var(--radius-control)] border border-border bg-surface-2/50 px-3 py-2"
                >
                  <div className="flex min-w-0 items-center gap-2.5">
                    <IconoTipoEquipo tipo={equipo.tipo} tamano={16} conFondo />
                    <span className="min-w-0">
                      <span className="block truncate text-sm font-semibold text-foreground">{equipo.nombre}</span>
                      <span className="block text-[11px] text-muted-foreground">
                        {equipo.tipo || 'Sin tipo'} · {equipo.codigo_patrimonial || 'Sin código'}
                      </span>
                    </span>
                  </div>
                  {'estado' in equipo && typeof equipo.estado === 'string' ? (
                    <DisponibilidadBadge estado={equipo.estado} tamano="sm" />
                  ) : null}
                </li>
              ))}
            </ul>
          ) : (
            <p className="rounded-[var(--radius-control)] border border-dashed border-border bg-surface-2/40 px-3 py-2.5 text-sm text-muted-foreground">
              No tiene equipos asignados directamente.
            </p>
          )}
          {equipos.length > 5 ? (
            <p className="mt-2 text-xs text-muted-foreground">
              Mostrando 5 de {numero(equipos.length)} equipos. Abre el perfil completo para consultar todos.
            </p>
          ) : null}
        </section>
      ) : null}

      {acciones}
    </div>
  )
}
