/**
 * Perfil completo de una persona del directorio, adaptado visual y funcionalmente
 * según su rol: Usuario, Técnico TI, Administrador o Administrador principal.
 *
 * Cada rol utiliza una identidad visual coherente (un solo color de acento por rol),
 * métricas relevantes a su actividad real, pestañas segmentadas con iconos,
 * historial de tickets integrado con vista rápida lateral, equipos agrupados por
 * conjunto con ficha lateral, horario semanal visual para personal TI y una
 * pestaña de Cuenta y edición estructurada en dos columnas.
 */

import { useQuery, useQueryClient } from '@tanstack/react-query'
import {
  ArrowLeft,
  ArrowUpRight,
  Barcode,
  BriefcaseBusiness,
  Building2,
  CalendarDays,
  CheckCircle2,
  ChevronRight,
  Clock,
  Clock3,
  ContactRound,
  Crown,
  Hash,
  KeyRound,
  Layers,
  LayoutGrid,
  Mail,
  MapPin,
  Monitor,
  Pencil,
  Phone,
  Save,
  Settings2,
  Shield,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  Tag,
  Ticket,
  UserRound,
  Wrench,
  type LucideIcon,
} from 'lucide-react'
import { useEffect, useMemo, useState, type CSSProperties, type ReactNode } from 'react'
import { Link, useLocation, useParams, useSearchParams } from 'react-router-dom'

import { api, ErrorPeticion, erroresDeValidacion } from '../../api/cliente'
import { claves } from '../../api/consultas'
import { useFotoUsuario } from '../../api/fotos'
import { useOficinas, useZonas } from '../../api/hooks'
import type { HorarioSemanal, UsuarioDetalle } from '../../api/tipos'
import { Button } from '../../componentes/base/Button'
import { Input } from '../../componentes/base/Campo'
import {
  Avatar,
  EmptyState,
  ErrorState,
  NoPermission,
  Nota,
  PageHeader,
  Panel,
  SkeletonPanel,
} from '../../componentes/base/Estructura'
import { DisponibilidadBadge } from '../../componentes/dominio/Badge'
import { ControlFoto } from '../../componentes/dominio/ControlFoto'
import { Paginacion } from '../../componentes/dominio/DataTable'
import { DispositivosCuenta } from '../../componentes/dominio/DispositivosCuenta'
import { EditorEspecialidades } from '../../componentes/dominio/EditorEspecialidades'
import { EquipoEnVistaRapida } from '../../componentes/dominio/EquipoEnVistaRapida'
import { EstadoCuentaUsuario } from '../../componentes/dominio/EstadoCuentaUsuario'
import { EtiquetaEstadoActivo } from '../../componentes/dominio/EtiquetaActivo'
import { SelectorOficinaRico, SelectorZonaRico } from '../../componentes/dominio/FiltrosRicos'
import { IconoTipoEquipo } from '../../componentes/dominio/IconoTipoEquipo'
import { RestablecerPassword } from '../../componentes/dominio/RestablecerPassword'
import { TicketsUsuario } from '../../componentes/dominio/TicketsUsuario'
import { ZonaBadge } from '../../componentes/dominio/ZonaBadge'
import { puedeCambiarEstadoCuenta, puedeEditarCuenta, puedeRestablecerCuenta } from '../../dominio/cuentas'
import { etiquetaRol, fechaCorta, fechaHora, numero, plural, ROLES } from '../../dominio/formato'
import { useAvisos } from '../../estado/useAvisos'
import { useSesion } from '../../estado/useSesion'
import { cn } from '../../lib/cn'

type EquipoResponsable = {
  id: string
  nombre: string
  tipo: string
  codigo_patrimonial: string | null
  oficina_nombre?: string | null
  conjunto_nombre?: string | null
  estado?: string | null
}

type PerfilPersona = Omit<UsuarioDetalle, 'equipos_responsable' | 'especiales'> & {
  equipos_responsable: EquipoResponsable[]
  horario?: HorarioSemanal
  especiales?: string[]
  carga_actual?: number
  tickets_resueltos?: number
  tickets_terceros?: number
}

type PestanaPerfil = 'resumen' | 'tickets' | 'equipos' | 'cuenta'

const EQUIPOS_POR_PAGINA = 12
const DIAS_SEMANA = [
  { corto: 'Lun', largo: 'Lunes' },
  { corto: 'Mar', largo: 'Martes' },
  { corto: 'Mié', largo: 'Miércoles' },
  { corto: 'Jue', largo: 'Jueves' },
  { corto: 'Vie', largo: 'Viernes' },
  { corto: 'Sáb', largo: 'Sábado' },
  { corto: 'Dom', largo: 'Domingo' },
] as const

interface IdentidadRolPerfil {
  tituloPagina: string
  descripcionPagina: string
  etiquetaRol: string
  etiquetaCuenta: string
  subtituloAutoridad: string | null
  icono: LucideIcon
  acentoHex: string
  badgeClase: string
  anilloClase: string
}

function identidadPorRol(datos: PerfilPersona, colorZona: string): IdentidadRolPerfil {
  if (datos.rol === 'administrador' && datos.administrador_principal) {
    return {
      tituloPagina: 'Perfil de administrador principal',
      descripcionPagina: 'Control total del sistema, gestión de cuentas, permisos y supervisión operativa.',
      etiquetaRol: 'Administrador principal',
      etiquetaCuenta: 'Cuenta principal · Control total del sistema',
      subtituloAutoridad: 'Máxima autoridad administrativa con gestión completa de usuarios, permisos, inventario y mesa de ayuda.',
      icono: Crown,
      acentoHex: '#D97706',
      badgeClase: 'border-amber-500/55 bg-amber-500/20 text-amber-900 dark:border-amber-400/55 dark:bg-amber-500/25 dark:text-amber-200',
      anilloClase: 'ring-amber-500/40',
    }
  }
  if (datos.rol === 'administrador') {
    return {
      tituloPagina: 'Perfil de administrador',
      descripcionPagina: 'Gestión administrativa del sistema, supervisión de soporte y control de cuentas.',
      etiquetaRol: 'Administrador',
      etiquetaCuenta: 'Cuenta de administración',
      subtituloAutoridad: 'Permisos de administración para supervisar oficinas, cuentas, equipos y atención de soporte TI.',
      icono: Shield,
      acentoHex: '#D97706',
      badgeClase: 'border-amber-500/45 bg-amber-500/15 text-amber-800 dark:border-amber-400/45 dark:bg-amber-500/20 dark:text-amber-200',
      anilloClase: 'ring-amber-500/35',
    }
  }
  if (datos.rol === 'tecnico') {
    return {
      tituloPagina: 'Perfil de técnico TI',
      descripcionPagina: 'Gestión operativa de soporte, registro y atención de tickets, horario y equipos.',
      etiquetaRol: 'Técnico TI',
      etiquetaCuenta: 'Integrante del Equipo TI de soporte',
      subtituloAutoridad: 'Atiende incidencias asignadas y registra tickets para usuarios y oficinas municipales.',
      icono: Wrench,
      acentoHex: '#0891B2',
      badgeClase: 'border-cyan-500/45 bg-cyan-500/15 text-cyan-800 dark:border-cyan-400/45 dark:bg-cyan-500/20 dark:text-cyan-200',
      anilloClase: 'ring-cyan-500/35',
    }
  }
  return {
    tituloPagina: 'Perfil de usuario',
    descripcionPagina: 'Datos de contacto, equipos asignados e historial de incidencias reportadas.',
    etiquetaRol: 'Usuario',
    etiquetaCuenta: 'Cuenta de usuario municipal',
    subtituloAutoridad: null,
    icono: UserRound,
    acentoHex: colorZona,
    badgeClase: 'border-blue-500/40 bg-blue-500/15 text-blue-800 dark:border-blue-400/45 dark:bg-blue-500/20 dark:text-blue-200',
    anilloClase: 'ring-primary/30',
  }
}

export function PerfilUsuario() {
  const { id } = useParams<{ id: string }>()
  return <ContenidoPerfilUsuario key={id} id={id} />
}

function ContenidoPerfilUsuario({ id }: { id?: string }) {
  const { pathname, search } = useLocation()
  const [parametros] = useSearchParams()
  const sesion = useSesion()
  const avisos = useAvisos()
  const invalidar = useQueryClient()

  const perfil = useQuery({
    queryKey: claves.usuario(id ?? ''),
    queryFn: () => api.obtener<PerfilPersona>(`/usuarios/${id}`),
    enabled: Boolean(id),
    placeholderData: undefined,
    retry: false,
  })

  const tabInicial = parametros.get('tab')
  const [pestana, setPestana] = useState<PestanaPerfil>(
    tabInicial === 'tickets' || tabInicial === 'equipos' || tabInicial === 'cuenta' ? tabInicial : 'resumen',
  )
  const [editando, setEditando] = useState(false)
  const [editandoEsp, setEditandoEsp] = useState(false)
  const [especialidadesEdit, setEspecialidadesEdit] = useState<string[]>([])
  const [guardandoEsp, setGuardandoEsp] = useState(false)
  const [errores, setErrores] = useState<Record<string, string>>({})
  const [errorGeneral, setErrorGeneral] = useState<string | null>(null)
  const [guardando, setGuardando] = useState(false)

  const [nombre, setNombre] = useState('')
  const [email, setEmail] = useState('')
  const [cargo, setCargo] = useState('')
  const [telefono, setTelefono] = useState('')
  const [anexo, setAnexo] = useState('')
  const [zonaId, setZonaId] = useState('')
  const [oficinaId, setOficinaId] = useState('')
  const [rolNuevo, setRolNuevo] = useState('usuario')
  const [ayudaIa, setAyudaIa] = useState(true)

  const [paginaEquipos, setPaginaEquipos] = useState(1)
  const [equipoVistaRapidaId, setEquipoVistaRapidaId] = useState<string | null>(null)

  const puedeEditarUbicacion = sesion.esAdmin || (id !== sesion.usuario?.id && sesion.puede('usuarios.editar'))
  const zonas = useZonas()
  const oficinas = useOficinas(zonaId ? { zona_id: zonaId } : {})

  const foto = useFotoUsuario(perfil.data?.id, perfil.data?.tiene_foto)

  useEffect(() => {
    const datos = perfil.data
    if (!datos) {
      document.title = 'Perfil · Mesa de Ayuda TI'
      return
    }
    const sufijo =
      datos.rol === 'administrador'
        ? datos.administrador_principal
          ? 'Administrador principal'
          : 'Administrador'
        : datos.rol === 'tecnico'
          ? 'Técnico TI'
          : 'Usuario'
    document.title = `${datos.nombre} (${sufijo}) · Mesa de Ayuda TI`
  }, [perfil.data])

  const equipos = useMemo(() => perfil.data?.equipos_responsable ?? [], [perfil.data?.equipos_responsable])

  const equiposPaginados = useMemo(
    () => equipos.slice((paginaEquipos - 1) * EQUIPOS_POR_PAGINA, paginaEquipos * EQUIPOS_POR_PAGINA),
    [equipos, paginaEquipos],
  )

  const gruposEquipos = useMemo(() => {
    const porConjunto = new Map<string, EquipoResponsable[]>()
    const independientes: EquipoResponsable[] = []
    for (const eq of equiposPaginados) {
      const nombreConj = eq.conjunto_nombre?.trim()
      if (nombreConj) {
        const lista = porConjunto.get(nombreConj) ?? []
        lista.push(eq)
        porConjunto.set(nombreConj, lista)
      } else {
        independientes.push(eq)
      }
    }
    return {
      conjuntos: Array.from(porConjunto.entries()),
      independientes,
    }
  }, [equiposPaginados])

  const abrirEdicion = () => {
    const datos = perfil.data
    if (!datos) return
    setNombre(datos.nombre)
    setEmail(datos.email ?? '')
    setCargo(datos.cargo ?? '')
    setTelefono(datos.telefono ?? '')
    setAnexo(datos.anexo ?? '')
    setZonaId(datos.zona_id ?? '')
    setOficinaId(datos.oficina_id ?? '')
    setRolNuevo(datos.rol)
    setAyudaIa(datos.recomendaciones_ia)
    setErrores({})
    setErrorGeneral(null)
    setPestana('cuenta')
    setEditando(true)
  }

  const guardar = async (evento: React.FormEvent) => {
    evento.preventDefault()
    if (!id || !perfil.data || !puedeEditarCuenta(sesion, perfil.data) || nombre.trim().length < 3 || guardando) return
    setGuardando(true)
    setErrores({})
    setErrorGeneral(null)
    try {
      await api.editar(`/usuarios/${id}`, {
        nombre: nombre.trim(),
        email: email.trim() || null,
        cargo: cargo.trim() || null,
        telefono: telefono.trim() || null,
        anexo: anexo.trim() || null,
        ...(puedeEditarUbicacion ? { zona_id: zonaId || null, oficina_id: oficinaId || null } : {}),
        recomendaciones_ia: ayudaIa,
        ...(sesion.esAdmin && id !== sesion.usuario?.id ? { rol: rolNuevo } : {}),
      })
      await Promise.all([
        invalidar.invalidateQueries({ queryKey: claves.usuario(id) }),
        invalidar.invalidateQueries({ queryKey: ['usuarios'] }),
        invalidar.invalidateQueries({ queryKey: claves.miPerfil }),
        invalidar.invalidateQueries({ queryKey: claves.sesion }),
        invalidar.invalidateQueries({ queryKey: ['equipo-ti'] }),
        invalidar.invalidateQueries({ queryKey: ['oficina'] }),
        invalidar.invalidateQueries({ queryKey: ['zona'] }),
      ])
      setEditando(false)
      avisos.exito('Perfil actualizado')
    } catch (fallo) {
      const campos = erroresDeValidacion(fallo)
      if (fallo instanceof ErrorPeticion && fallo.estado === 409) campos.email = fallo.message
      setErrores(campos)
      setErrorGeneral(fallo instanceof Error ? fallo.message : 'No se pudieron guardar los datos.')
    } finally {
      setGuardando(false)
    }
  }

  if (perfil.isLoading) return <SkeletonPanel filas={5} />
  if (perfil.isError || !perfil.data) {
    if (perfil.error instanceof ErrorPeticion && perfil.error.esPermiso) {
      return <NoPermission queIntentas="el perfil de esta persona" />
    }
    return (
      <ErrorState
        mensaje={
          perfil.error instanceof ErrorPeticion && perfil.error.estado === 404
            ? 'Este usuario no existe.'
            : 'No pudimos cargar el perfil.'
        }
        detalle={perfil.error instanceof Error ? perfil.error.message : undefined}
        alReintentar={() => void perfil.refetch()}
      />
    )
  }

  const datos = perfil.data
  const puedeAdministrar = puedeEditarCuenta(sesion, datos)
  const esAdmin = datos.rol === 'administrador'
  const esTecnico = datos.rol === 'tecnico'
  const esOperadorTI = esAdmin || esTecnico

  const indiceZona = zonas.data?.items.find((zona) => zona.id === datos.zona_id)?.color_indice
  const colorZona = indiceZona && indiceZona >= 1 && indiceZona <= 8 ? `var(--zona-${indiceZona})` : '#2563EB'
  const identidad = identidadPorRol(datos, colorZona)
  const IconoRol = identidad.icono

  const colorAcento = identidad.acentoHex
  const colorSuave = `color-mix(in srgb, ${colorAcento} 10%, var(--color-surface))`
  const colorFuerte = `color-mix(in srgb, ${colorAcento} 80%, var(--color-foreground))`
  const colorBorde = `color-mix(in srgb, ${colorAcento} 32%, var(--color-border))`

  const coloresPerfil = {
    '--perfil-acento': colorAcento,
    '--color-primary': colorAcento,
    '--color-primary-strong': colorFuerte,
    '--color-primary-soft': colorSuave,
    '--color-primary-borde': colorBorde,
    '--rol-relleno': colorAcento,
    '--rol-fuerte': colorFuerte,
    '--rol-suave': colorSuave,
    '--rol-borde': colorBorde,
  } as CSSProperties

  const estadoCuentaTexto = datos.archivado ? 'Archivada' : datos.activo ? 'Activa' : 'Desactivada'
  const totalPaginasEquipos = Math.max(1, Math.ceil(equipos.length / EQUIPOS_POR_PAGINA))
  const volverActual = `${pathname}${search}`
  const incidenciasUsuario = Math.max(datos.tickets_afectado ?? 0, datos.tickets_activos ?? 0)
  const incidenciasAbiertasUsuario = datos.tickets_activos ?? 0
  const incidenciasCerradasUsuario = Math.max(0, incidenciasUsuario - incidenciasAbiertasUsuario)

  const kpisHero = esAdmin
    ? [
        {
          etiqueta: 'Nivel de acceso',
          valor: datos.administrador_principal ? 'Total' : 'Administración',
          detalle: datos.administrador_principal ? 'Administrador principal' : 'Gestión del sistema',
          icono: datos.administrador_principal ? Crown : Shield,
          onClick: undefined,
        },
        {
          etiqueta: 'Tickets en gestión',
          valor: numero(datos.carga_actual ?? 0),
          detalle: `${numero(datos.tickets_resueltos ?? 0)} resueltos · ${numero(datos.tickets_creados ?? 0)} registrados`,
          icono: Ticket,
          onClick: sesion.puede('tickets.operar') ? () => setPestana('tickets') : undefined,
        },
        {
          etiqueta: 'Equipos a cargo',
          valor: numero(equipos.length),
          detalle: equipos.length ? 'Ver inventario asignado' : 'Sin equipos asignados',
          icono: Monitor,
          onClick: () => setPestana('equipos'),
        },
        {
          etiqueta: 'Último acceso',
          valor: datos.ultimo_acceso ? fechaCorta(datos.ultimo_acceso) : 'Sin acceso',
          detalle: `Cuenta ${estadoCuentaTexto.toLowerCase()} · creada el ${fechaCorta(datos.creado_en)}`,
          icono: Clock3,
          onClick: puedeAdministrar ? () => setPestana('cuenta') : undefined,
        },
      ]
    : esTecnico
      ? [
          {
            etiqueta: 'Tickets en atención',
            valor: numero(datos.carga_actual ?? 0),
            detalle: `${numero(datos.tickets_resueltos ?? 0)} resueltos · ${numero(datos.tickets_creados ?? 0)} registrados`,
            icono: Wrench,
            onClick: sesion.puede('tickets.operar') ? () => setPestana('tickets') : undefined,
          },
          {
            etiqueta: 'Equipos a cargo',
            valor: numero(equipos.length),
            detalle: equipos.length ? 'Ver inventario asignado' : 'Sin equipos asignados',
            icono: Monitor,
            onClick: () => setPestana('equipos'),
          },
          {
            etiqueta: 'Último acceso',
            valor: datos.ultimo_acceso ? fechaCorta(datos.ultimo_acceso) : 'Sin acceso',
            detalle: `Cuenta creada el ${fechaCorta(datos.creado_en)}`,
            icono: Clock3,
            onClick: undefined,
          },
          {
            etiqueta: 'Estado de cuenta',
            valor: estadoCuentaTexto,
            detalle: 'Integrante del Equipo TI',
            icono: ShieldCheck,
            onClick: puedeAdministrar ? () => setPestana('cuenta') : undefined,
          },
        ]
      : [
          {
            etiqueta: 'Equipos a cargo',
            valor: numero(equipos.length),
            detalle: equipos.length ? 'Ver equipos asignados' : 'Sin equipos asignados',
            icono: Monitor,
            onClick: () => setPestana('equipos'),
          },
          {
            etiqueta: 'Tickets del usuario',
            valor: numero(incidenciasUsuario),
            detalle: `${numero(incidenciasAbiertasUsuario)} abiertos · ${numero(incidenciasCerradasUsuario)} cerrados`,
            icono: Ticket,
            onClick: sesion.puede('tickets.operar') ? () => setPestana('tickets') : undefined,
          },
          {
            etiqueta: 'Último acceso',
            valor: datos.ultimo_acceso ? fechaCorta(datos.ultimo_acceso) : 'Sin acceso',
            detalle: `Cuenta creada el ${fechaCorta(datos.creado_en)}`,
            icono: Clock3,
            onClick: undefined,
          },
          {
            etiqueta: 'Estado de cuenta',
            valor: estadoCuentaTexto,
            detalle: datos.email ? 'Con acceso por correo' : 'Sin correo de acceso',
            icono: ShieldCheck,
            onClick: puedeAdministrar ? () => setPestana('cuenta') : undefined,
          },
        ]

  const pestanasDisponibles: { valor: PestanaPerfil; etiqueta: string; icono: LucideIcon; contador?: number }[] = [
    { valor: 'resumen', etiqueta: 'Resumen', icono: LayoutGrid },
    ...(sesion.puede('tickets.operar') ? [{ valor: 'tickets' as const, etiqueta: 'Tickets', icono: Ticket }] : []),
    { valor: 'equipos', etiqueta: 'Equipos', icono: Monitor, contador: equipos.length },
    ...(puedeAdministrar ? [{ valor: 'cuenta' as const, etiqueta: 'Cuenta y edición', icono: Settings2 }] : []),
  ]

  const rolesEditables = ROLES.filter(
    (opcion) =>
      opcion.valor !== 'administrador' ||
      sesion.usuario?.administrador_principal ||
      datos.rol === 'administrador',
  )

  return (
    <div className="flex min-w-0 flex-col gap-5" style={coloresPerfil}>
      <PageHeader
        titulo={identidad.tituloPagina}
        descripcion={identidad.descripcionPagina}
        migas={[
          { texto: 'Panel', enlace: '/panel' },
          { texto: 'Usuarios', enlace: '/panel/usuarios' },
          { texto: identidad.tituloPagina },
        ]}
        acciones={
          <>
            <Button asChild variante="secundario">
              <Link to="/panel/usuarios">
                <ArrowLeft size={16} aria-hidden="true" />
                Volver al directorio
              </Link>
            </Button>
            {esOperadorTI && sesion.puede('horarios.ver') ? (
              <Button asChild variante="secundario">
                <Link to={`/panel/equipo-ti?tab=horarios&tecnico_id=${datos.id}`}>
                  <CalendarDays size={16} aria-hidden="true" />
                  Ver en Equipo TI
                </Link>
              </Button>
            ) : null}
            {puedeAdministrar ? (
              <Button variante="primario" icono={<Pencil size={16} aria-hidden="true" />} onClick={abrirEdicion}>
                Editar datos
              </Button>
            ) : null}
          </>
        }
      />

      {/* Cabecera hero con identidad visual propia del rol */}
      <section className="overflow-hidden rounded-2xl border border-border bg-surface shadow-sm">
        <div
          className="h-1.5 w-full"
          style={{
            background: esAdmin
              ? 'linear-gradient(90deg, #B45309 0%, #F59E0B 50%, #D97706 100%)'
              : colorAcento,
          }}
          aria-hidden="true"
        />

        <div
          className="border-b border-border px-5 py-5 sm:px-6"
          style={{
            background: `linear-gradient(135deg, color-mix(in srgb, ${colorAcento} 11%, var(--color-surface)) 0%, var(--color-surface) 75%)`,
          }}
        >
          <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
            <div className="flex min-w-0 items-start gap-4">
              <div className={cn('shrink-0 rounded-full ring-4', identidad.anilloClase)}>
                <Avatar nombre={datos.nombre} foto={foto} tamano="lg" />
              </div>

              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-2">
                  <span
                    className={cn(
                      'inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-xs font-bold',
                      identidad.badgeClase,
                    )}
                  >
                    <IconoRol size={13} aria-hidden="true" />
                    {identidad.etiquetaRol}
                  </span>
                  <EtiquetaEstadoActivo activo={datos.activo} archivado={datos.archivado} cuenta />
                  {datos.zona_nombre ? (
                    <ZonaBadge id={datos.zona_id} nombre={datos.zona_nombre} />
                  ) : null}
                </div>

                <h2 className="mt-2 truncate text-xl font-bold tracking-tight text-foreground sm:text-2xl">
                  {datos.nombre}
                </h2>

                <div className="mt-1.5 flex flex-wrap items-center gap-x-4 gap-y-1 text-sm text-muted-foreground">
                  <span className="inline-flex min-w-0 items-center gap-1.5">
                    <Mail size={14} className="shrink-0 text-primary-strong" aria-hidden="true" />
                    <span className="truncate">{datos.email ?? 'Sin correo registrado'}</span>
                  </span>
                  {datos.oficina_nombre ? (
                    <span className="inline-flex min-w-0 items-center gap-1.5">
                      <Building2 size={14} className="shrink-0 text-primary-strong" aria-hidden="true" />
                      {sesion.puede('org.ver') && datos.oficina_id ? (
                        <Link
                          to={`/panel/oficinas/${datos.oficina_id}`}
                          className="truncate font-medium text-foreground hover:text-primary-strong hover:underline"
                        >
                          {datos.oficina_nombre}
                        </Link>
                      ) : (
                        <span className="truncate">{datos.oficina_nombre}</span>
                      )}
                    </span>
                  ) : null}
                  {datos.cargo ? (
                    <span className="inline-flex min-w-0 items-center gap-1.5">
                      <BriefcaseBusiness size={14} className="shrink-0 text-primary-strong" aria-hidden="true" />
                      <span className="truncate">{datos.cargo}</span>
                    </span>
                  ) : null}
                </div>
              </div>
            </div>

            {identidad.subtituloAutoridad ? (
              <div
                className="flex max-w-md items-start gap-2.5 rounded-xl border px-3.5 py-2.5 text-xs leading-relaxed"
                style={{
                  borderColor: colorBorde,
                  backgroundColor: colorSuave,
                }}
              >
                <IconoRol size={16} className="mt-0.5 shrink-0 text-primary-strong" aria-hidden="true" />
                <div>
                  <p className="font-bold text-foreground">{identidad.etiquetaCuenta}</p>
                  <p className="mt-0.5 text-muted-foreground">{identidad.subtituloAutoridad}</p>
                </div>
              </div>
            ) : (
              <div
                className="inline-flex items-center gap-2 self-start rounded-xl border px-3.5 py-2 text-xs font-semibold lg:self-center"
                style={{
                  borderColor: colorBorde,
                  backgroundColor: colorSuave,
                  color: colorFuerte,
                }}
              >
                <UserRound size={15} aria-hidden="true" />
                <span>{identidad.etiquetaCuenta}</span>
              </div>
            )}
          </div>
        </div>

        {/* 4 KPIs coherentes con un solo color de acento por rol */}
        <div className="grid grid-cols-1 gap-3 p-4 sm:grid-cols-2 lg:grid-cols-4 sm:p-5">
          {kpisHero.map((kpi) => {
            const IconoKpi = kpi.icono
            const contenido = (
              <>
                <div className="flex items-start justify-between gap-2">
                  <span className="text-[11px] font-bold tracking-wider text-muted-foreground uppercase">
                    {kpi.etiqueta}
                  </span>
                  <span
                    className="flex size-8 shrink-0 items-center justify-center rounded-lg"
                    style={{
                      backgroundColor: colorSuave,
                      color: colorFuerte,
                    }}
                  >
                    <IconoKpi size={16} aria-hidden="true" />
                  </span>
                </div>
                <p className="mt-2 text-2xl font-bold tracking-tight tabular-nums text-foreground">
                  {kpi.valor}
                </p>
                <div className="mt-2.5 flex items-center justify-between gap-1.5 border-t border-border/60 pt-2">
                  <div className="flex min-w-0 flex-wrap items-center gap-1.5">
                    {kpi.detalle.split('·').map((parte, idx) => {
                      const texto = parte.trim()
                      const esResuelto = /resuelto|cerrado|activa/i.test(texto)
                      const esAdminBadge = /administrador|gestión del sistema|equipo ti/i.test(texto)
                      const esAccion = /^ver /i.test(texto)
                      return (
                        <span
                          key={`${kpi.etiqueta}-${idx}`}
                          className={cn(
                            'inline-flex items-center rounded-full px-2 py-0.5 text-[11px] font-semibold',
                            esAccion
                              ? 'bg-primary-soft font-bold text-primary-strong'
                              : esResuelto
                                ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300'
                                : esAdminBadge
                                  ? 'bg-amber-50 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300'
                                  : 'bg-surface-2 text-muted-foreground',
                          )}
                        >
                          {texto}
                        </span>
                      )
                    })}
                  </div>
                  {kpi.onClick ? (
                    <span className="flex size-5 shrink-0 items-center justify-center rounded-full bg-surface-2 text-muted-foreground transition-all group-hover:translate-x-0.5 group-hover:bg-primary-soft group-hover:text-primary-strong" aria-hidden="true">
                      <ChevronRight size={12} />
                    </span>
                  ) : null}
                </div>
              </>
            )

            if (kpi.onClick) {
              return (
                <button
                  key={kpi.etiqueta}
                  type="button"
                  onClick={kpi.onClick}
                  className="group flex flex-col rounded-xl border border-border bg-surface p-3.5 text-left transition-all hover:border-primary-borde hover:bg-surface-2/50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                >
                  {contenido}
                </button>
              )
            }

            return (
              <div
                key={kpi.etiqueta}
                className="flex flex-col rounded-xl border border-border bg-surface p-3.5"
              >
                {contenido}
              </div>
            )
          })}
        </div>
      </section>

      {/* Navegación por pestañas segmentadas con iconos */}
      <nav
        aria-label="Secciones del perfil"
        className="flex flex-wrap items-center gap-1.5 rounded-xl border border-border bg-surface-2/60 p-1.5"
      >
        {pestanasDisponibles.map((item) => {
          const IconoTab = item.icono
          const activa = pestana === item.valor
          return (
            <button
              key={item.valor}
              type="button"
              onClick={() => setPestana(item.valor)}
              aria-current={activa ? 'page' : undefined}
              className={cn(
                'inline-flex items-center gap-2 rounded-lg px-3.5 py-2 text-sm font-semibold transition-all',
                activa
                  ? 'bg-surface text-primary-strong shadow-xs ring-1 ring-primary-borde'
                  : 'text-muted-foreground hover:bg-surface/60 hover:text-foreground',
              )}
            >
              <IconoTab size={16} aria-hidden="true" />
              <span>{item.etiqueta}</span>
              {typeof item.contador === 'number' ? (
                <span
                  className={cn(
                    'rounded-full px-2 py-0.5 text-[11px] font-bold tabular-nums',
                    activa
                      ? 'bg-primary-soft text-primary-strong'
                      : 'bg-surface text-muted-foreground',
                  )}
                >
                  {numero(item.contador)}
                </span>
              ) : null}
            </button>
          )
        })}
      </nav>

      {/* ══ PESTAÑA RESUMEN ══════════════════════════════════════ */}
      {pestana === 'resumen' ? (
        <div className="flex flex-col gap-5">
          <Panel
            titulo={
              <span className="flex items-center gap-2">
                <IconoRol size={18} className="text-primary-strong" aria-hidden="true" />
                <span>
                  {esAdmin
                    ? 'Información del administrador'
                    : esTecnico
                      ? 'Información del técnico TI'
                      : 'Información de la persona'}
                </span>
              </span>
            }
            descripcion="Ubicación institucional, contacto y datos de acceso registrados en el directorio."
          >
            <dl className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
              <TarjetaDato etiqueta="Zona" icono={MapPin}>
                <ZonaBadge id={datos.zona_id} nombre={datos.zona_nombre} />
              </TarjetaDato>
              <TarjetaDato etiqueta="Oficina" icono={Building2}>
                {sesion.puede('org.ver') && datos.oficina_id ? (
                  <Link
                    to={`/panel/oficinas/${datos.oficina_id}`}
                    className="font-semibold text-primary-strong hover:underline"
                  >
                    {datos.oficina_nombre ?? 'Sin oficina'}
                  </Link>
                ) : (
                  <span>{datos.oficina_nombre ?? 'Sin oficina asignada'}</span>
                )}
              </TarjetaDato>
              <TarjetaDato etiqueta="Cargo" icono={BriefcaseBusiness}>
                {datos.cargo ? (
                  <span>{datos.cargo}</span>
                ) : (
                  <span className="italic text-muted-foreground">No indicado</span>
                )}
              </TarjetaDato>
              <TarjetaDato etiqueta="Teléfono" icono={Phone}>
                {datos.telefono ? (
                  <span>{datos.telefono}</span>
                ) : (
                  <span className="italic text-muted-foreground">No indicado</span>
                )}
              </TarjetaDato>
              <TarjetaDato etiqueta="Anexo" icono={Hash}>
                {datos.anexo ? (
                  <span>{datos.anexo}</span>
                ) : (
                  <span className="italic text-muted-foreground">No indicado</span>
                )}
              </TarjetaDato>
              <TarjetaDato etiqueta="Creación de cuenta" icono={CalendarDays}>
                <span>{fechaHora(datos.creado_en)}</span>
              </TarjetaDato>
              <TarjetaDato etiqueta="Último acceso" icono={Clock3}>
                <span>{datos.ultimo_acceso ? fechaHora(datos.ultimo_acceso) : 'Sin acceso registrado'}</span>
              </TarjetaDato>
              <TarjetaDato etiqueta="Ayuda IA" icono={Sparkles}>
                <span
                  className={cn(
                    'inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-xs font-semibold',
                    datos.recomendaciones_ia
                      ? 'bg-primary-soft text-primary-strong'
                      : 'bg-surface-2 text-muted-foreground',
                  )}
                >
                  <Sparkles size={12} aria-hidden="true" />
                  {datos.recomendaciones_ia ? 'Activada' : 'Desactivada'}
                </span>
              </TarjetaDato>
              {datos.desactivado_en ? (
                <TarjetaDato etiqueta="Fecha de baja" icono={ShieldAlert}>
                  <span>{fechaHora(datos.desactivado_en)}</span>
                </TarjetaDato>
              ) : null}
              {datos.archivado_en ? (
                <TarjetaDato etiqueta="Fecha de archivo" icono={ShieldAlert}>
                  <span>{fechaHora(datos.archivado_en)}</span>
                </TarjetaDato>
              ) : null}
            </dl>
          </Panel>

          {/* Actividad de tickets diferenciada por rol */}
          <Panel
            titulo={
              <span className="flex items-center gap-2">
                <Ticket size={18} className="text-primary-strong" aria-hidden="true" />
                <span>
                  {esAdmin
                    ? 'Supervisión y actividad de tickets'
                    : esTecnico
                      ? 'Actividad operativa TI'
                      : 'Actividad de incidencias reportadas'}
                </span>
              </span>
            }
            descripcion={
              esOperadorTI
                ? 'Distingue los casos que atiende y registra para otras oficinas de las incidencias reportadas para sí mismo.'
                : 'Resumen de tickets reportados por esta persona, incidencias abiertas y reportes hechos para su oficina.'
            }
            acciones={
              sesion.puede('tickets.operar') ? (
                <Button variante="secundario" tamano="sm" onClick={() => setPestana('tickets')}>
                  <span className="inline-flex items-center gap-1.5 whitespace-nowrap">
                    <span>Consultar tickets</span>
                    <ArrowUpRight size={14} aria-hidden="true" />
                  </span>
                </Button>
              ) : undefined
            }
          >
            {esOperadorTI ? (
              <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                <MetricaActividad
                  etiqueta="En atención actual"
                  valor={numero(datos.carga_actual ?? 0)}
                  ayuda="Tickets asignados actualmente abiertos"
                  icono={Wrench}
                />
                <MetricaActividad
                  etiqueta="Casos resueltos"
                  valor={numero(datos.tickets_resueltos ?? 0)}
                  ayuda="Tickets atendidos y cerrados por esta cuenta"
                  icono={CheckCircle2}
                />
                <MetricaActividad
                  etiqueta="Tickets registrados"
                  valor={numero(datos.tickets_creados ?? 0)}
                  ayuda="Registrados en mesa TI para usuarios u oficinas"
                  icono={Ticket}
                />
                <MetricaActividad
                  etiqueta="Incidencias propias"
                  valor={numero(datos.tickets_afectado ?? 0)}
                  ayuda="Reportes donde figura como afectado personal"
                  icono={UserRound}
                />
              </div>
            ) : (
              <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                <MetricaActividad
                  etiqueta="Incidencias a su nombre"
                  valor={numero(incidenciasUsuario)}
                  ayuda="Total de casos registrados donde figura como afectado"
                  icono={Ticket}
                />
                <MetricaActividad
                  etiqueta="Incidencias abiertas"
                  valor={numero(incidenciasAbiertasUsuario)}
                  ayuda="Casos personales aún pendientes de cierre"
                  icono={Clock}
                />
                <MetricaActividad
                  etiqueta="Incidencias cerradas"
                  valor={numero(incidenciasCerradasUsuario)}
                  ayuda="Casos atendidos y finalizados"
                  icono={CheckCircle2}
                />
                <MetricaActividad
                  etiqueta="Ingresados desde su cuenta"
                  valor={numero(datos.tickets_creados ?? 0)}
                  ayuda="Reportes que registró directamente este usuario"
                  icono={UserRound}
                />
              </div>
            )}
          </Panel>

          {/* Horario y perfil TI rediseñado con tarjetas semanales */}
          {esOperadorTI && sesion.puede('horarios.ver') ? (
            <Panel
              titulo={
                <span className="flex items-center gap-2">
                  <CalendarDays size={18} className="text-primary-strong" aria-hidden="true" />
                  <span>Horario semanal y perfil TI</span>
                </span>
              }
              descripcion="Especialidades técnicas y disponibilidad programada de lunes a domingo."
              acciones={
                <Button asChild variante="secundario" tamano="sm">
                  <Link to={`/panel/equipo-ti?tab=horarios&tecnico_id=${datos.id}`}>
                    <CalendarDays size={14} aria-hidden="true" />
                    Editar horario completo
                  </Link>
                </Button>
              }
            >
              <div className="flex flex-col gap-4">
                {/* Especialidades + carga activa */}
                <div className="flex flex-col gap-3 rounded-xl border border-border bg-surface-2/50 px-4 py-3">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="inline-flex items-center gap-1.5 text-xs font-bold tracking-wider text-muted-foreground uppercase">
                        <Tag size={13} className="text-primary-strong" aria-hidden="true" />
                        Especialidades:
                      </span>
                      {!editandoEsp ? (
                        datos.especiales?.length ? (
                          datos.especiales.map((esp) => (
                            <span
                              key={esp}
                              className="inline-flex items-center gap-1 rounded-full border border-primary-borde bg-primary-soft px-2.5 py-0.5 text-xs font-semibold text-primary-strong"
                            >
                              <Wrench size={11} aria-hidden="true" />
                              {esp}
                            </span>
                          ))
                        ) : (
                          <span className="text-xs italic text-muted-foreground">Sin especialidades registradas</span>
                        )
                      ) : null}
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      <span className="inline-flex items-center gap-1.5 rounded-full border border-primary-borde bg-primary-soft px-3 py-1 text-xs font-bold text-primary-strong">
                        <Clock size={13} aria-hidden="true" />
                        {plural(datos.carga_actual ?? 0, 'ticket asignado activo', 'tickets asignados activos')}
                      </span>
                      {(sesion.esAdmin || sesion.puede('horarios.editar_todos')) && !editandoEsp ? (
                        <Button
                          variante="secundario"
                          tamano="sm"
                          icono={<Pencil size={13} aria-hidden="true" />}
                          onClick={() => {
                            setEspecialidadesEdit(datos.especiales ?? [])
                            setEditandoEsp(true)
                          }}
                        >
                          Editar especialidades
                        </Button>
                      ) : null}
                    </div>
                  </div>

                  {editandoEsp ? (
                    <div className="flex flex-col gap-3 border-t border-border/80 pt-3">
                      <EditorEspecialidades
                        valor={especialidadesEdit}
                        alCambiar={setEspecialidadesEdit}
                        disabled={guardandoEsp}
                      />
                      <div className="flex justify-end gap-2">
                        <Button
                          variante="secundario"
                          tamano="sm"
                          disabled={guardandoEsp}
                          onClick={() => setEditandoEsp(false)}
                        >
                          Cancelar
                        </Button>
                        <Button
                          variante="primario"
                          tamano="sm"
                          icono={<Save size={14} aria-hidden="true" />}
                          cargando={guardandoEsp}
                          onClick={async () => {
                            setGuardandoEsp(true)
                            try {
                              await api.editar(`/equipo-ti/${datos.id}/perfil`, {
                                especialidades: especialidadesEdit,
                              })
                              await Promise.all([
                                invalidar.invalidateQueries({ queryKey: claves.usuario(datos.id) }),
                                invalidar.invalidateQueries({ queryKey: claves.tecnico(datos.id) }),
                                invalidar.invalidateQueries({ queryKey: claves.panelEquipo }),
                              ])
                              await perfil.refetch()
                              setEditandoEsp(false)
                              avisos.exito('Especialidades actualizadas')
                            } catch (fallo) {
                              avisos.desdeError(fallo)
                            } finally {
                              setGuardandoEsp(false)
                            }
                          }}
                        >
                          Guardar especialidades
                        </Button>
                      </div>
                    </div>
                  ) : null}
                </div>

                {/* Grilla de 7 días */}
                <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4 lg:grid-cols-7">
                  {DIAS_SEMANA.map((dia, indice) => {
                    const configuracion = datos.horario?.dias?.[indice]
                    const tieneTurno = Boolean(
                      configuracion && !configuracion.libre && configuracion.tramos?.length,
                    )
                    return (
                      <div
                        key={dia.largo}
                        className={cn(
                          'flex flex-col justify-between rounded-xl border p-3 transition-colors',
                          tieneTurno
                            ? 'border-primary-borde bg-primary-soft/60'
                            : 'border-border bg-surface-2/40',
                        )}
                      >
                        <div className="flex items-center justify-between gap-1">
                          <span className="text-xs font-bold tracking-wide text-foreground uppercase">
                            {dia.corto}
                          </span>
                          <span
                            className={cn(
                              'size-2 rounded-full',
                              tieneTurno ? 'bg-primary' : 'bg-border',
                            )}
                            aria-hidden="true"
                          />
                        </div>
                        <p className="mt-0.5 text-[11px] text-muted-foreground">{dia.largo}</p>

                        <div className="mt-3">
                          {tieneTurno && configuracion?.tramos ? (
                            <div className="flex flex-col gap-1">
                              {configuracion.tramos.map((tramo, idxTramo) => (
                                <span
                                  key={`${dia.corto}-${idxTramo}`}
                                  className="inline-flex items-center gap-1 rounded-md bg-surface px-2 py-1 text-[11px] font-bold tabular-nums text-primary-strong shadow-2xs"
                                >
                                  <Clock size={11} className="shrink-0" aria-hidden="true" />
                                  {tramo.entrada}–{tramo.salida}
                                </span>
                              ))}
                            </div>
                          ) : (
                            <span className="inline-flex items-center rounded-full border border-border bg-surface px-2 py-0.5 text-[11px] font-medium text-muted-foreground">
                              Día libre
                            </span>
                          )}
                        </div>
                      </div>
                    )
                  })}
                </div>
              </div>
            </Panel>
          ) : null}
        </div>
      ) : null}

      {/* ══ PESTAÑA TICKETS (INLINE CON VISTA RÁPIDA) ════════════ */}
      {pestana === 'tickets' && sesion.puede('tickets.operar') ? (
        <TicketsUsuario key={datos.id} usuarioId={datos.id} rol={datos.rol} nombrePersona={datos.nombre} />
      ) : null}

      {/* ══ PESTAÑA EQUIPOS (CONJUNTOS + FICHA LATERAL) ══════════ */}
      {pestana === 'equipos' ? (
        <Panel
          titulo={
            <span className="flex items-center gap-2">
              <Monitor size={18} className="text-primary-strong" aria-hidden="true" />
              <span>Equipos a su cargo</span>
              <span className="inline-flex items-center rounded-full border border-primary-borde bg-primary-soft px-2.5 py-0.5 text-xs font-bold tabular-nums text-primary-strong">
                {numero(equipos.length)}
              </span>
            </span>
          }
          descripcion="Equipos agrupados por conjunto y componentes individuales asignados. Haz clic en cualquiera para ver su ficha sin salir del perfil."
        >
          {equipos.length === 0 ? (
            <EmptyState
              titulo="Sin equipos asignados"
              descripcion="Esta persona no figura como responsable de ningún equipo del inventario."
              icono={<Monitor size={24} className="text-muted-foreground" aria-hidden="true" />}
            />
          ) : (
            <div className="flex flex-col gap-4">
              {/* Conjuntos con todos sus componentes */}
              {gruposEquipos.conjuntos.map(([nombreConjunto, componentes]) => {
                const oficinasUnicas = [...new Set(componentes.map((c) => c.oficina_nombre).filter(Boolean))]
                const oficinaComun = oficinasUnicas.length === 1 ? oficinasUnicas[0] : null
                return (
                  <div
                    key={nombreConjunto}
                    className="overflow-hidden rounded-2xl border border-border bg-surface shadow-xs"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2.5 border-b border-border bg-gradient-to-r from-primary-soft/55 via-surface-2/50 to-transparent px-4 py-3">
                      <div className="flex min-w-0 flex-wrap items-center gap-2.5">
                        <span className="flex size-8 shrink-0 items-center justify-center rounded-lg bg-primary-soft text-primary-strong" aria-hidden="true">
                          <Layers size={16} />
                        </span>
                        <span className="truncate text-sm font-bold text-foreground">{nombreConjunto}</span>
                        {oficinaComun ? (
                          <span className="inline-flex items-center gap-1 rounded-full border border-border bg-surface px-2.5 py-0.5 text-xs font-medium text-muted-foreground">
                            <Building2 size={11} className="shrink-0 text-primary-strong" aria-hidden="true" />
                            <span className="truncate">{oficinaComun}</span>
                          </span>
                        ) : null}
                      </div>
                      <span className="inline-flex items-center rounded-full border border-primary-borde bg-surface px-2.5 py-0.5 text-xs font-bold text-primary-strong">
                        {plural(componentes.length, 'componente', 'componentes')}
                      </span>
                    </div>
                    <div className="grid grid-cols-1 gap-2.5 p-3 sm:grid-cols-2 sm:p-3.5 [&>*]:min-w-0">
                      {componentes.map((eq) => (
                        <TarjetaEquipoPerfil
                          key={eq.id}
                          equipo={eq}
                          ocultarOficina={Boolean(oficinaComun)}
                          puedeVer={sesion.puede('equipos.ver')}
                          alAbrir={() => setEquipoVistaRapidaId(eq.id)}
                        />
                      ))}
                    </div>
                  </div>
                )
              })}

              {/* Equipos independientes */}
              {gruposEquipos.independientes.length > 0 ? (
                <div className="flex flex-col gap-2.5">
                  {gruposEquipos.conjuntos.length > 0 ? (
                    <p className="text-xs font-bold tracking-wider text-muted-foreground uppercase">
                      Equipos individuales ({numero(gruposEquipos.independientes.length)})
                    </p>
                  ) : null}
                  <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 [&>*]:min-w-0">
                    {gruposEquipos.independientes.map((eq) => (
                      <TarjetaEquipoPerfil
                        key={eq.id}
                        equipo={eq}
                        puedeVer={sesion.puede('equipos.ver')}
                        alAbrir={() => setEquipoVistaRapidaId(eq.id)}
                      />
                    ))}
                  </div>
                </div>
              ) : null}

              {totalPaginasEquipos > 1 ? (
                <div className="pt-1">
                  <Paginacion
                    pagina={paginaEquipos}
                    totalPaginas={totalPaginasEquipos}
                    total={equipos.length}
                    porPagina={EQUIPOS_POR_PAGINA}
                    alCambiar={setPaginaEquipos}
                  />
                </div>
              ) : null}
            </div>
          )}
        </Panel>
      ) : null}

      {/* ══ PESTAÑA CUENTA Y EDICIÓN (2 COLUMNAS BALANCEADAS) ═════ */}
      {pestana === 'cuenta' && puedeAdministrar ? (
        <div className="grid grid-cols-1 items-start gap-4 xl:grid-cols-12">
          {/* Columna izquierda: Identidad/ubicación + Dispositivos conectados */}
          <div className="flex flex-col gap-4 xl:col-span-7">
            <Panel
              titulo={
                <span className="flex items-center gap-2">
                  <ContactRound size={18} className="text-primary-strong" aria-hidden="true" />
                  <span>Identidad, acceso y ubicación</span>
                </span>
              }
                descripcion="Actualiza los datos de contacto, rol, preferencias de IA y oficina asignada."
                acciones={
                  !editando ? (
                    <Button variante="primario" tamano="sm" icono={<Pencil size={14} aria-hidden="true" />} onClick={abrirEdicion}>
                      Editar información
                    </Button>
                  ) : undefined
                }
              >
                {!editando ? (
                  <dl className="grid gap-3 sm:grid-cols-2">
                    <TarjetaDato etiqueta="Nombre completo" icono={UserRound}>
                      <span>{datos.nombre}</span>
                    </TarjetaDato>
                    <TarjetaDato etiqueta="Correo de acceso" icono={Mail}>
                      <span className="break-all">{datos.email || 'Sin correo registrado'}</span>
                    </TarjetaDato>
                    <TarjetaDato etiqueta="Rol de la cuenta" icono={IconoRol}>
                      <span
                        className={cn(
                          'inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-xs font-bold',
                          identidad.badgeClase,
                        )}
                      >
                        <IconoRol size={12} aria-hidden="true" />
                        {identidad.etiquetaRol}
                      </span>
                    </TarjetaDato>
                    <TarjetaDato etiqueta="Ayuda IA" icono={Sparkles}>
                      <span>{datos.recomendaciones_ia ? 'Activada' : 'Desactivada'}</span>
                    </TarjetaDato>
                    <TarjetaDato etiqueta="Zona" icono={MapPin}>
                      <ZonaBadge id={datos.zona_id} nombre={datos.zona_nombre} />
                    </TarjetaDato>
                    <TarjetaDato etiqueta="Oficina" icono={Building2}>
                      <span>{datos.oficina_nombre || 'Sin oficina'}</span>
                    </TarjetaDato>
                    <TarjetaDato etiqueta="Cargo" icono={BriefcaseBusiness}>
                      <span>{datos.cargo || 'No indicado'}</span>
                    </TarjetaDato>
                    <TarjetaDato etiqueta="Teléfono / Anexo" icono={Phone}>
                      <span>
                        {[datos.telefono, datos.anexo ? `Anexo ${datos.anexo}` : null].filter(Boolean).join(' · ') ||
                          'No indicado'}
                      </span>
                    </TarjetaDato>
                  </dl>
                ) : (
                  <div className="flex flex-col gap-4">
                    {errorGeneral ? (
                      <Nota tono="peligro" titulo="No se pudieron guardar los cambios">
                        {errorGeneral}
                      </Nota>
                    ) : null}

                    <div className="flex items-start gap-2.5 rounded-xl border border-primary-borde bg-primary-soft p-3 text-xs leading-relaxed">
                      <ShieldCheck size={16} className="mt-0.5 shrink-0 text-primary-strong" aria-hidden="true" />
                      <p className="text-foreground">
                        Si cambias el correo electrónico, la persona deberá iniciar sesión usando la nueva dirección.
                      </p>
                    </div>

                    <form
                      id="editar-perfil-usuario"
                      autoComplete="off"
                      onSubmit={guardar}
                      className="grid grid-cols-1 gap-4 sm:grid-cols-2"
                    >
                      <div className="flex items-center gap-2 border-b border-border pb-2 sm:col-span-2">
                        <UserRound size={15} className="text-primary-strong" aria-hidden="true" />
                        <p className="text-xs font-bold tracking-wider text-muted-foreground uppercase">
                          Identidad y contacto
                        </p>
                      </div>

                      <Input
                        error={errores.nombre}
                        disabled={guardando}
                        etiqueta="Nombre completo"
                        requerido
                        minLength={3}
                        maxLength={160}
                        value={nombre}
                        onChange={(evento) => setNombre(evento.target.value)}
                      />
                      <Input
                        error={errores.email}
                        disabled={guardando}
                        etiqueta="Correo electrónico"
                        name="usuario-editar-correo"
                        autoComplete="off"
                        type="email"
                        ayuda="Opcional. Permite iniciar sesión con email."
                        maxLength={160}
                        value={email}
                        onChange={(evento) => setEmail(evento.target.value)}
                      />
                      <Input
                        error={errores.cargo}
                        disabled={guardando}
                        etiqueta="Cargo"
                        maxLength={120}
                        value={cargo}
                        onChange={(evento) => setCargo(evento.target.value)}
                      />
                      <div className="grid grid-cols-2 gap-3">
                        <Input
                          error={errores.telefono}
                          disabled={guardando}
                          etiqueta="Teléfono"
                          maxLength={40}
                          value={telefono}
                          onChange={(evento) => setTelefono(evento.target.value)}
                        />
                        <Input
                          error={errores.anexo}
                          disabled={guardando}
                          etiqueta="Anexo"
                          maxLength={40}
                          value={anexo}
                          onChange={(evento) => setAnexo(evento.target.value)}
                        />
                      </div>

                      <div className="flex items-center gap-2 border-b border-border pt-2 pb-2 sm:col-span-2">
                        <Settings2 size={15} className="text-primary-strong" aria-hidden="true" />
                        <p className="text-xs font-bold tracking-wider text-muted-foreground uppercase">
                          Rol, preferencias y ubicación
                        </p>
                      </div>

                      {sesion.esAdmin && datos.id !== sesion.usuario?.id ? (
                        <div className="flex flex-col gap-1.5 sm:col-span-2">
                          <span className="text-sm font-semibold text-foreground">Rol de la cuenta</span>
                          <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
                            {rolesEditables.map((opcion) => {
                              const seleccionado = rolNuevo === opcion.valor
                              const IconoOpcion =
                                opcion.valor === 'administrador'
                                  ? Shield
                                  : opcion.valor === 'tecnico'
                                    ? Wrench
                                    : UserRound
                              return (
                                <button
                                  key={opcion.valor}
                                  type="button"
                                  disabled={guardando}
                                  onClick={() => setRolNuevo(opcion.valor)}
                                  className={cn(
                                    'flex items-center gap-2 rounded-xl border px-3 py-2.5 text-left text-sm font-semibold transition-all',
                                    seleccionado
                                      ? 'border-primary-borde bg-primary-soft text-primary-strong shadow-2xs'
                                      : 'border-border bg-surface text-muted-foreground hover:bg-surface-2 hover:text-foreground',
                                  )}
                                >
                                  <IconoOpcion size={16} className="shrink-0" aria-hidden="true" />
                                  <span className="truncate">{etiquetaRol(opcion.valor)}</span>
                                </button>
                              )
                            })}
                          </div>
                        </div>
                      ) : null}

                      <div className="flex flex-col gap-1.5 sm:col-span-2">
                        <span className="text-sm font-semibold text-foreground">Asistencia con IA</span>
                        <div className="inline-flex w-fit rounded-xl border border-border bg-surface-2/60 p-1">
                          <button
                            type="button"
                            disabled={guardando}
                            onClick={() => setAyudaIa(true)}
                            className={cn(
                              'inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors',
                              ayudaIa
                                ? 'bg-surface text-primary-strong shadow-2xs'
                                : 'text-muted-foreground hover:text-foreground',
                            )}
                          >
                            <Sparkles size={13} aria-hidden="true" />
                            Activada
                          </button>
                          <button
                            type="button"
                            disabled={guardando}
                            onClick={() => setAyudaIa(false)}
                            className={cn(
                              'inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors',
                              !ayudaIa
                                ? 'bg-surface text-foreground shadow-2xs'
                                : 'text-muted-foreground hover:text-foreground',
                            )}
                          >
                            Desactivada
                          </button>
                        </div>
                      </div>

                      <fieldset aria-label="Zona" disabled={!puedeEditarUbicacion || guardando} className="min-w-0 disabled:opacity-60">
                        <SelectorZonaRico
                          etiqueta="Zona"
                          valor={zonaId}
                          zonas={zonas.data?.items ?? []}
                          placeholder="Sin zona"
                          alCambiar={(nuevaZona) => {
                            setZonaId(nuevaZona)
                            setOficinaId('')
                          }}
                        />
                      </fieldset>

                      <fieldset aria-label="Oficina" disabled={!puedeEditarUbicacion || guardando} className="min-w-0 disabled:opacity-60">
                        <SelectorOficinaRico
                          etiqueta="Oficina"
                          valor={oficinaId}
                          oficinas={oficinas.data?.items ?? []}
                          zonas={zonas.data?.items ?? []}
                          placeholder="Sin oficina"
                          alCambiar={(nuevaOficinaId) => {
                            const nuevaOficina = oficinas.data?.items.find((of) => of.id === nuevaOficinaId)
                            setOficinaId(nuevaOficinaId)
                            if (nuevaOficina?.zona_id) setZonaId(nuevaOficina.zona_id)
                          }}
                        />
                      </fieldset>

                      <div className="flex flex-wrap items-center gap-2 border-t border-border pt-4 sm:col-span-2">
                        <Button
                          type="submit"
                          variante="primario"
                          cargando={guardando}
                          disabled={nombre.trim().length < 3}
                        >
                          Guardar cambios
                        </Button>
                        <Button variante="secundario" disabled={guardando} onClick={() => setEditando(false)}>
                          Cancelar
                        </Button>
                      </div>
                    </form>
                  </div>
                )}
              </Panel>

              {sesion.esAdmin || sesion.usuario?.id === datos.id ? <DispositivosCuenta usuarioId={datos.id} /> : null}
            </div>

            {/* Columna lateral: Foto, contraseña y estado de la cuenta */}
            <div className="flex flex-col gap-4 xl:col-span-5">
              <Panel
                titulo={
                  <span className="flex items-center gap-2">
                    <UserRound size={18} className="text-primary-strong" aria-hidden="true" />
                    <span>Foto de perfil</span>
                  </span>
                }
                descripcion="Imagen visible en el directorio, tickets y asignaciones."
              >
                <ControlFoto
                  usuarioId={datos.id}
                  nombre={datos.nombre}
                  puedeEditar={puedeAdministrar}
                  alCambiar={() => {
                    void perfil.refetch()
                    void invalidar.invalidateQueries({ queryKey: ['usuarios'] })
                    void invalidar.invalidateQueries({ queryKey: ['equipo-ti'] })
                  }}
                />
              </Panel>

              {puedeRestablecerCuenta(sesion, datos) ? (
                <Panel
                  titulo={
                    <span className="flex items-center gap-2">
                      <KeyRound size={18} className="text-primary-strong" aria-hidden="true" />
                      <span>Restablecer contraseña</span>
                    </span>
                  }
                  descripcion="Asigna una nueva contraseña y verifica sus caracteres antes de guardarla."
                >
                  <RestablecerPassword
                    key={datos.id}
                    usuarioId={datos.id}
                    nombre={datos.nombre}
                    permitido={puedeRestablecerCuenta(sesion, datos)}
                  />
                </Panel>
              ) : null}

              {puedeCambiarEstadoCuenta(sesion, datos) ? (
                <Panel
                  titulo={
                    <span className="flex items-center gap-2">
                      <ShieldAlert size={18} className="text-primary-strong" aria-hidden="true" />
                      <span>Estado de la cuenta</span>
                    </span>
                  }
                >
                  <EstadoCuentaUsuario
                    key={datos.id}
                    usuarioId={datos.id}
                    nombre={datos.nombre}
                    activo={datos.activo}
                    archivado={datos.archivado}
                    propia={datos.id === sesion.usuario?.id}
                    equipos={datos.equipos_responsable?.length ?? 0}
                    asignados={datos.carga_actual ?? 0}
                  />
                </Panel>
              ) : null}
            </div>
        </div>
      ) : null}

      {/* Panel lateral de equipo sin salir del perfil */}
      {equipoVistaRapidaId ? (
        <EquipoEnVistaRapida
          equipoId={equipoVistaRapidaId}
          zonaColorIndice={indiceZona}
          volverInventario={volverActual}
          cerrar={() => setEquipoVistaRapidaId(null)}
        />
      ) : null}
    </div>
  )
}

function TarjetaDato({
  etiqueta,
  icono: Icono,
  children,
}: {
  etiqueta: string
  icono: LucideIcon
  children: ReactNode
}) {
  return (
    <div className="flex items-start gap-3 rounded-xl border border-border bg-surface-2/40 px-3.5 py-3">
      <span className="mt-0.5 flex size-8 shrink-0 items-center justify-center rounded-lg bg-primary-soft text-primary-strong">
        <Icono size={16} aria-hidden="true" />
      </span>
      <div className="min-w-0 flex-1">
        <dt className="text-[11px] font-bold tracking-wider text-muted-foreground uppercase">{etiqueta}</dt>
        <dd className="mt-1 text-sm font-semibold text-foreground">{children}</dd>
      </div>
    </div>
  )
}

function MetricaActividad({
  etiqueta,
  valor,
  ayuda,
  icono: Icono,
}: {
  etiqueta: string
  valor: string
  ayuda: string
  icono: LucideIcon
}) {
  return (
    <div className="flex flex-col rounded-xl border border-border bg-surface-2/40 p-4">
      <div className="flex items-center justify-between gap-2">
        <span className="text-xs font-bold tracking-wide text-muted-foreground uppercase">{etiqueta}</span>
        <span className="flex size-7 shrink-0 items-center justify-center rounded-lg bg-primary-soft text-primary-strong">
          <Icono size={15} aria-hidden="true" />
        </span>
      </div>
      <p className="mt-2 text-2xl font-bold tracking-tight tabular-nums text-foreground">{valor}</p>
      <p className="mt-1 text-xs text-muted-foreground">{ayuda}</p>
    </div>
  )
}

function TarjetaEquipoPerfil({
  equipo,
  ocultarOficina = false,
  puedeVer,
  alAbrir,
}: {
  equipo: EquipoResponsable
  ocultarOficina?: boolean
  puedeVer: boolean
  alAbrir: () => void
}) {
  const contenido = (
    <div className="flex w-full min-w-0 flex-col gap-2 sm:flex-row sm:items-center sm:gap-3">
      <div className="flex min-w-0 flex-1 items-center gap-3">
        <IconoTipoEquipo tipo={equipo.tipo} conFondo tamano={20} />
        <div className="min-w-0 flex-1">
          <p className="truncate text-sm font-bold text-foreground group-hover:text-primary-strong">
            {equipo.nombre || equipo.tipo || 'Equipo'}
          </p>
          <div className="mt-1 flex flex-wrap items-center gap-1.5 text-xs text-muted-foreground">
            <span className="rounded-md bg-surface-2 px-1.5 py-0.5 text-[11px] font-semibold text-foreground/85">
              {equipo.tipo || 'Sin tipo'}
            </span>
            {equipo.codigo_patrimonial ? (
              <span className="inline-flex items-center gap-1 rounded-md border border-border/80 bg-surface-2/60 px-1.5 py-0.5 font-mono text-[11px] text-foreground/90">
                <Barcode size={11} className="shrink-0 text-muted-foreground" aria-hidden="true" />
                {equipo.codigo_patrimonial}
              </span>
            ) : (
              <span className="text-[11px] italic text-muted-foreground/75">Sin código</span>
            )}
            {!ocultarOficina && equipo.oficina_nombre ? (
              <span className="inline-flex items-center gap-1 truncate text-[11.5px]">
                <Building2 size={11} className="shrink-0" aria-hidden="true" />
                <span className="truncate">{equipo.oficina_nombre}</span>
              </span>
            ) : null}
          </div>
        </div>
      </div>

      <div className="flex shrink-0 items-center justify-between gap-2 border-t border-border/60 pt-2 sm:justify-end sm:border-t-0 sm:pt-0">
        {equipo.estado ? <DisponibilidadBadge estado={equipo.estado} tamano="sm" /> : <span />}
        {puedeVer ? (
          <ChevronRight
            size={15}
            className="text-muted-foreground transition-transform group-hover:translate-x-0.5 group-hover:text-primary-strong"
            aria-hidden="true"
          />
        ) : null}
      </div>
    </div>
  )

  if (puedeVer) {
    return (
      <button
        type="button"
        onClick={alAbrir}
        className="group flex w-full min-w-0 items-center rounded-xl border border-border bg-surface px-3 py-3 text-left transition-all hover:border-primary/45 hover:bg-surface-2/50 hover:shadow-xs focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring sm:px-3.5"
      >
        {contenido}
      </button>
    )
  }

  return (
    <div className="flex w-full min-w-0 items-center rounded-xl border border-border bg-surface px-3 py-3 sm:px-3.5">
      {contenido}
    </div>
  )
}
