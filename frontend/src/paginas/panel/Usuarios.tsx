import { puedeEditarCuenta, puedeRestablecerCuenta, puedeCambiarEstadoCuenta } from '../../dominio/cuentas'
/**
 * Directorio de usuarios.
 *
 * Búsqueda, filtro por rol, zona y oficina. Cada fila dice su rol, su oficina, si
 * tiene activa la ayuda automática —que es lo que hace falta entender por qué a
 * alguien no le aparecen sugerencias— y si su cuenta sigue activa.
 *
 * Cuatro cosas que se corrigieron al recorrerla (decisiones 221 a 224):
 *
 * **El filtro de oficina no se acotaba a la zona elegida.** Se podía marcar zona
 * COMPLEJO y oficina de PISCINA y salir «0 resultados» sin explicación. Ahora las
 * oficinas son las de la zona, y si chegaram a quedar incompatibles se dice por qué.
 *
 * **No había forma de desactivar ni de reactivar a nadie.** El backend lo tenía y la
 * pantalla no lo llamaba; además la lista pedía solo las cuentas activas, así que
 * una cuenta desactivada desaparecía sin dejar rastro y sin vuelta atrás. Es el
 * mismo callejón sin salida que se corrigió en Zonas y oficinas.
 *
 * **El error del servidor solo salía como aviso en la esquina.** Si el correo ya
 * estaba en uso, el formulario se quedaba igual de limpio y el campooffensivo no se
 * marcaba. Ahora el motivo se escribe dentro del diálogo.
 *
 * **El rol se escribía de dos maneras.** El filtro decía «Técnico TI» y la tabla
 * aplicaba `capitalize` sobre el valor crudo, así que un técnico salía «Tecnico»:
 * sin tilde y con otro nombre. `capitalize` pone mayúscula, no tilde.
 */

import {
  Archive,
  ArrowUpRight,
  Ban,
  Building2,
  Check,
  CheckCircle2,
  ChevronDown,
  Crown,
  Eye,
  KeyRound,
  Plus,
  RotateCcw,
  Shield,
  Sparkles,
  UserRound,
  Users,
  Wrench,
} from 'lucide-react'
import type { LucideIcon } from 'lucide-react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { useEffect, useRef, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'

import { api, ErrorPeticion, erroresDeValidacion } from '../../api/cliente'
import { useFotoUsuario } from '../../api/fotos'
import { useOficinas, useSolicitudesCuenta, useUsuarios, useZonas } from '../../api/hooks'
import type { FiltrosUsuarios } from '../../api/tipos'
import { DataTable, Paginacion, type ColumnaTabla } from '../../componentes/dominio/DataTable'
import { Button } from '../../componentes/base/Button'
import { Input, SearchInput } from '../../componentes/base/Campo'
import { CampoPassword } from '../../componentes/base/CampoPassword'
import { RestablecerPassword } from '../../componentes/dominio/RestablecerPassword'
import { AYUDA_PASSWORD, validarPassword } from '../../lib/password'
import { ConfirmDialog, DialogModal, PopoverSimple } from '../../componentes/base/Sobreposiciones'
import { Avatar, EmptyState, ErrorState, Nota, PageHeader } from '../../componentes/base/Estructura'
import { ControlFoto } from '../../componentes/dominio/ControlFoto'
import { CuerpoPerfilUsuario } from '../../componentes/dominio/CuerpoPerfilUsuario'
import { EditorEspecialidades } from '../../componentes/dominio/EditorEspecialidades'
import { ImpactoBajaCuenta } from '../../componentes/dominio/EstadoCuentaUsuario'
import { SelectorOficinaRico, SelectorZonaRico } from '../../componentes/dominio/FiltrosRicos'
import { SolicitudesCuentaPanel } from '../../componentes/dominio/SolicitudesCuentaPanel'
import { ROLES, etiquetaRol, numero } from '../../dominio/formato'
import { useAvisos } from '../../estado/useAvisos'
import { useSesion } from '../../estado/useSesion'
import { Ubicacion } from '../../componentes/dominio/Ubicacion'
import { cn } from '../../lib/cn'
import type { MiPerfil, UsuarioResumen } from '../../api/tipos'

function estiloRol(rolValor: string, esPrincipal?: boolean): { icono: LucideIcon; clase: string; texto: string } {
  if (esPrincipal) {
    return {
      icono: Crown,
      clase: 'border-amber-500/55 bg-amber-500/20 text-amber-900 dark:border-amber-400/55 dark:bg-amber-500/25 dark:text-amber-200',
      texto: 'Admin principal',
    }
  }
  if (rolValor === 'administrador') {
    return {
      icono: Shield,
      clase: 'border-amber-500/45 bg-amber-500/14 text-amber-800 dark:border-amber-400/45 dark:bg-amber-500/20 dark:text-amber-300',
      texto: etiquetaRol(rolValor),
    }
  }
  if (rolValor === 'tecnico') {
    return {
      icono: Wrench,
      clase: 'border-cyan-500/40 bg-cyan-500/15 text-cyan-800 dark:border-cyan-400/45 dark:bg-cyan-500/20 dark:text-cyan-200',
      texto: etiquetaRol(rolValor),
    }
  }
  if (rolValor === 'solo_lectura') {
    return {
      icono: Eye,
      clase: 'border-slate-500/40 bg-slate-500/15 text-slate-700 dark:border-slate-400/45 dark:bg-slate-500/20 dark:text-slate-200',
      texto: etiquetaRol(rolValor),
    }
  }
  return {
    icono: UserRound,
    clase: 'border-blue-500/35 bg-blue-500/12 text-blue-700 dark:border-blue-400/40 dark:bg-blue-500/20 dark:text-blue-200',
    texto: etiquetaRol(rolValor),
  }
}

function PillRol({ rol, principal }: { rol: string; principal?: boolean }) {
  const { icono: Icono, clase, texto } = estiloRol(rol, principal)
  return (
    <span className={cn('inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-xs font-semibold', clase)}>
      <Icono size={12} className="shrink-0" aria-hidden="true" />
      <span className="truncate">{texto}</span>
    </span>
  )
}

function PillEstadoCuenta({ activo, archivado }: { activo: boolean; archivado?: boolean }) {
  if (archivado) {
    return (
      <span className="inline-flex items-center gap-1.5 rounded-full border border-slate-500/35 bg-slate-500/15 px-2.5 py-0.5 text-xs font-semibold text-slate-700 dark:border-slate-400/40 dark:bg-slate-500/20 dark:text-slate-200">
        <Archive size={12} aria-hidden="true" />
        <span>Archivado</span>
      </span>
    )
  }
  if (activo) {
    return (
      <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-500/40 bg-emerald-500/15 px-2.5 py-0.5 text-xs font-semibold text-emerald-700 dark:border-emerald-400/45 dark:bg-emerald-500/20 dark:text-emerald-200">
        <CheckCircle2 size={12} aria-hidden="true" />
        <span>Activo</span>
      </span>
    )
  }
  return (
    <span className="inline-flex items-center gap-1.5 rounded-full border border-rose-500/40 bg-rose-500/15 px-2.5 py-0.5 text-xs font-semibold text-rose-700 dark:border-rose-400/45 dark:bg-rose-500/20 dark:text-rose-200">
      <Ban size={12} aria-hidden="true" />
      <span>Desactivado</span>
    </span>
  )
}

function PillAyudaIA({ activada }: { activada?: boolean }) {
  return activada ? (
    <span className="inline-flex items-center gap-1.5 rounded-full border border-indigo-500/40 bg-indigo-500/15 px-2.5 py-0.5 text-xs font-semibold text-indigo-700 dark:border-indigo-400/45 dark:bg-indigo-500/20 dark:text-indigo-200">
      <Sparkles size={12} aria-hidden="true" />
      <span>Activada</span>
    </span>
  ) : (
    <span className="inline-flex items-center gap-1.5 rounded-full border border-border bg-surface-2 px-2.5 py-0.5 text-xs font-medium text-muted-foreground">
      <span>Desactivada</span>
    </span>
  )
}

function SelectorRolRico({
  etiqueta = 'Rol',
  valor,
  opciones,
  incluirTodos = false,
  alCambiar,
  error,
}: {
  etiqueta?: string
  valor: string
  opciones: { valor: string; etiqueta: string }[]
  incluirTodos?: boolean
  alCambiar: (v: string) => void
  error?: string
}) {
  const [abierto, setAbierto] = useState(false)
  const actual = valor ? estiloRol(valor) : null
  const IconoActual = actual?.icono ?? Users
  return (
    <div className="flex min-w-0 flex-col gap-1">
      <span className="text-sm font-medium text-foreground">{etiqueta}</span>
      <PopoverSimple
        abierto={abierto}
        alCambiar={setAbierto}
        ancho="w-60"
        disparador={
          <button
            type="button"
            className={cn(
              'flex h-10 w-full items-center justify-between gap-2 rounded-[var(--radius-control)] border bg-surface px-3 text-sm transition-colors hover:border-primary/50',
              error ? 'border-destructive' : 'border-border',
            )}
          >
            <span className="flex min-w-0 items-center gap-2">
              <IconoActual size={14} className={valor ? 'shrink-0 text-primary' : 'shrink-0 text-muted-foreground'} aria-hidden="true" />
              <span className={cn('truncate', valor ? 'font-semibold text-foreground' : 'text-muted-foreground')}>
                {valor ? etiquetaRol(valor) : 'Todos los roles'}
              </span>
            </span>
            <ChevronDown size={15} className="shrink-0 text-muted-foreground" aria-hidden="true" />
          </button>
        }
        contenido={
          <div className="-m-1.5 flex flex-col gap-0.5 p-1">
            {incluirTodos ? (
              <button
                type="button"
                onClick={() => {
                  alCambiar('')
                  setAbierto(false)
                }}
                className={cn(
                  'flex w-full items-center justify-between gap-2 rounded-lg px-2.5 py-2 text-left text-xs font-semibold transition-colors',
                  !valor ? 'bg-primary/10 text-primary' : 'text-foreground hover:bg-muted',
                )}
              >
                <span className="flex items-center gap-2">
                  <Users size={13} aria-hidden="true" />
                  <span>Todos los roles</span>
                </span>
                {!valor ? <Check size={13} aria-hidden="true" /> : null}
              </button>
            ) : null}
            {opciones.map((op) => {
              const { icono: Icono } = estiloRol(op.valor)
              const activo = valor === op.valor
              return (
                <button
                  key={op.valor}
                  type="button"
                  onClick={() => {
                    alCambiar(op.valor)
                    setAbierto(false)
                  }}
                  className={cn(
                    'flex w-full items-center justify-between gap-2 rounded-lg px-2.5 py-2 text-left text-xs font-semibold transition-colors',
                    activo ? 'bg-primary/10 text-primary' : 'text-foreground hover:bg-muted',
                  )}
                >
                  <span className="flex items-center gap-2">
                    <Icono size={13} aria-hidden="true" />
                    <span>{op.etiqueta}</span>
                  </span>
                  {activo ? <Check size={13} aria-hidden="true" /> : null}
                </button>
              )
            })}
          </div>
        }
      />
      {error ? <span className="text-xs text-destructive-strong">{error}</span> : null}
    </div>
  )
}

export function Usuarios() {
  const sesion = useSesion()
  const avisos = useAvisos()
  const invalidar = useQueryClient()
  const [parametros, setParametros] = useSearchParams()
  const pestana: 'directorio' | 'solicitudes' = parametros.get('pestana') === 'solicitudes' ? 'solicitudes' : 'directorio'
  const cambiarPestana = (nueva: 'directorio' | 'solicitudes') => {
    const copia = new URLSearchParams(parametros)
    if (nueva === 'solicitudes') copia.set('pestana', 'solicitudes')
    else copia.delete('pestana')
    setParametros(copia, { replace: true })
  }
  const solicitudesPendientes = useSolicitudesCuenta('pendiente', sesion.puede('usuarios.ver'))
  const rolInicial = sesion.esAdmin && parametros.get('crear') === 'tecnico' ? 'tecnico' : 'usuario'
  const zonas = useZonas()
  const oficinas = useOficinas()

  const [texto, setTexto] = useState('')
  const [rol, setRol] = useState('')
  const [zonaId, setZonaId] = useState(() => parametros.get('zona_id') ?? '')
  const [oficinaId, setOficinaId] = useState(() => parametros.get('oficina_id') ?? '')
  const [pagina, setPagina] = useState(1)
  const [estadoCuenta, setEstadoCuenta] = useState<NonNullable<FiltrosUsuarios["estado"]>>("activos")
  const [creando, setCreando] = useState(Boolean(parametros.get('crear')))
  const [seleccionado, setSeleccionado] = useState<string | null>(null)
  const [mostrarPassword, setMostrarPassword] = useState(false)
  const passwordRef = useRef<HTMLDetailsElement>(null)
  const detalle = useQuery({
    queryKey: ['usuario', seleccionado],
    queryFn: () => api.obtener<MiPerfil>(`/usuarios/${seleccionado}`),
    enabled: Boolean(seleccionado),
    placeholderData: undefined,
  })
  const [nombre, setNombre] = useState('')
  const [email, setEmail] = useState('')
  const [telefono, setTelefono] = useState('')
  const [anexo, setAnexo] = useState('')
  const [cargo, setCargo] = useState('')
  const [zonaNueva, setZonaNueva] = useState('')
  const [password, setPassword] = useState('')
  const [confirmacionPassword, setConfirmacionPassword] = useState('')
  const [rolNuevo, setRolNuevo] = useState(rolInicial)
  const [oficinaNueva, setOficinaNueva] = useState('')
  const [especialidadesNuevas, setEspecialidadesNuevas] = useState<string[]>([])
  const [guardando, setGuardando] = useState(false)
  const [errores, setErrores] = useState<Record<string, string>>({})
  /* El motivo del rechazo del servidor, para escribirlo **dentro** del diálogo y no
     solo como aviso en la esquina. `null` = todavía no ha fallado nada. */
  const [errorGeneral, setErrorGeneral] = useState<string | null>(null)
  const [cambiandoActivo, setCambiandoActivo] = useState<{ usuario: UsuarioResumen; activar: boolean } | null>(null)
  const idBaja = cambiandoActivo && !cambiandoActivo.activar ? cambiandoActivo.usuario.id : null
  const impactoBaja = useQuery({
    queryKey: ['usuario', idBaja, 'impacto-baja'],
    queryFn: () => api.obtener<MiPerfil & { carga_actual: number }>(`/usuarios/${idBaja}`),
    enabled: Boolean(idBaja),
    staleTime: 0,
  })

  useEffect(() => {
    document.title = 'Usuarios · Mesa de Ayuda TI'
  }, [])

  const filtros: FiltrosUsuarios = {
    ...(texto.trim() ? { texto: texto.trim() } : {}),
    ...(rol ? { rol } : {}),
    ...(zonaId ? { zona_id: zonaId } : {}),
    ...(oficinaId ? { oficina_id: oficinaId } : {}),
    estado: estadoCuenta,
    pagina,
    por_pagina: 25,
  }
  const usuarios = useUsuarios(filtros)

  /*
    Las oficinas del filtro se acotan a la zona elegida.

    Antes salían las 59 con cualquier zona marcada, y marcar zona COMPLEJO + oficina
    de PISCINA daba «0 resultados» sin decir que esa combinación no existe. Además,
    al cambiar de zona la oficina anterior se quedaba puesta —y ahora es de otra
    zona—, que es como se llegaba a esa combinación imposible sin querer.
  */
  const oficinasDeLaZona = (oficinas.data?.items ?? []).filter((oficina) => !zonaId || oficina.zona_id === zonaId)
  const zonaElegida = zonas.data?.items.find((zona) => zona.id === zonaId)
  const oficinaElegida = oficinas.data?.items.find((oficina) => oficina.id === oficinaId)
  const combinacionImposible = Boolean(
    zonaElegida && oficinaElegida && oficinaElegida.zona_id !== zonaElegida.id,
  )

  /*
    Anchos declarados. Sin ellos la tabla reparte el espacio a partes iguales y la
    ubicación —que lleva la oficina **y** la pastilla de zona debajo— se queda
    mirando la mitad del nombre: «GERENCIA DE ADMINISTRACI…», «SUB GERENCIA DE
    DESARROL…». En una pantalla de la que lo que interesa es saber dónde está cada
    persona, esa es la columna que no puede recortarse.

    Suman 100, y todas lo declaran porque la tabla solo usa `<colgroup>` cuando lo
    hacen todas: una columna sin ancho y la declaración se ignoran.
  */
  const columnas: ColumnaTabla<UsuarioResumen>[] = [
    {
      accessorKey: 'nombre',
      header: 'Persona',
      meta: { ancho: '30%' },
      cell: ({ row }) => (
        <span className="flex min-w-0 items-center gap-2">
          <AvatarConFoto usuario={row.original} />
          <span className="min-w-0">
            <span className="block truncate font-medium">{row.original.nombre}</span>
            <span className="block truncate text-2xs text-muted-foreground">{row.original.email}</span>
          </span>
        </span>
      ),
    },
    {
      accessorKey: 'rol',
      header: 'Rol',
      meta: { celdaLibre: true, ancho: '15%' },
      cell: ({ row }) => <PillRol rol={row.original.rol} principal={row.original.administrador_principal} />,
    },
    {
      id: 'ubicacion',
      header: 'Ubicación',
      meta: { celdaLibre: true, ancho: '29%' },
      cell: ({ row }) => (
        <Ubicacion
          zonaId={row.original.zona_id}
          zonaNombre={row.original.zona_nombre}
          oficinaId={row.original.oficina_id}
          oficinaNombre={row.original.oficina_nombre}
        />
      ),
    },
    {
      accessorKey: 'recomendaciones_ia',
      header: 'Ayuda IA',
      enableSorting: false,
      meta: { celdaLibre: true, ancho: '14%' },
      cell: ({ row }) => <PillAyudaIA activada={row.original.recomendaciones_ia} />,
    },
    {
      accessorKey: 'activo',
      header: 'Estado',
      meta: { celdaLibre: true, ancho: '12%' },
      cell: ({ row }) => <PillEstadoCuenta activo={row.original.activo} archivado={row.original.archivado} />,
    },
  ]

  const politicaPassword = validarPassword(password)

  const crear = async () => {
    if (guardando || nombre.trim().length < 3 || !email.trim() || !politicaPassword.valido || password !== confirmacionPassword) return
    setErrores({})
    setErrorGeneral(null)
    setGuardando(true)
    try {
      const creado = await api.crear<{ id?: string }>('/usuarios', {
        nombre: nombre.trim(),
        email: email.trim(),
        telefono: telefono.trim() || undefined,
        anexo: anexo.trim() || undefined,
        cargo: cargo.trim() || undefined,
        password,
        rol: rolNuevo,
        ...(zonaNueva ? { zona_id: zonaNueva } : {}),
        ...(oficinaNueva ? { oficina_id: oficinaNueva } : {}),
      })
      if ((rolNuevo === 'tecnico' || rolNuevo === 'administrador') && especialidadesNuevas.length > 0 && creado?.id) {
        try {
          await api.editar(`/equipo-ti/${creado.id}/perfil`, { especialidades: especialidadesNuevas })
        } catch {
          avisos.aviso('Usuario creado, pero no se pudieron guardar las especialidades. Puedes editarlas en su perfil.')
        }
      }
      avisos.exito('Usuario creado', email.trim())
      await invalidar.invalidateQueries({ queryKey: ['instalacion'] })
      await invalidar.invalidateQueries({ queryKey: ['equipo-ti'] })
      setCreando(false)
      setNombre('')
      setEmail('')
      setTelefono('')
      setAnexo('')
      setCargo('')
      setZonaNueva('')
      setPassword('')
      setConfirmacionPassword('')
      setRolNuevo(rolInicial)
      setOficinaNueva('')
      setEspecialidadesNuevas([])
      setErrores({})
      await usuarios.refetch()
    } catch (fallo) {
      const validacion = erroresDeValidacion(fallo)
      if (fallo instanceof ErrorPeticion && fallo.estado === 409) validacion.email = fallo.message
      setErrores(validacion)
      if (Object.keys(validacion).length === 0) {
        /*
          Sin errores por campo —un correo repetido, un nombre que ya existe— no hay
          dónde pegarlos. Antes solo se llamaba a `avisos.desdeError`, que pinta una
          pastilla en la esquina: se quedaba abierta mientras el formulario, a dos
          pasos de donde está la pastilla, seguía impávido. Ahora el motivo se escribe
          arriba del formulario, dentro del diálogo, que es donde se está mirando.
        */
        const mensaje = fallo instanceof Error ? fallo.message : 'No se pudo crear la cuenta.'
        setErrorGeneral(mensaje)
        avisos.desdeError(fallo)
      }
    } finally {
      setGuardando(false)
    }
  }

  const cambiarActivo = async () => {
    if (!cambiandoActivo || guardando) return
    setGuardando(true)
    try {
      if (cambiandoActivo.activar) {
        // Reactivar es un `PATCH` con `activo`. No hay endpoint aparte: el de
        // desactivar es un `POST` que solo sabe apagar, y usar el `PATCH` para
        // ambos deja un solo camino y una sola comprobación de permisos.
        await api.editar(`/usuarios/${cambiandoActivo.usuario.id}`, { activo: true })
      } else {
        await api.crear(`/usuarios/${cambiandoActivo.usuario.id}/desactivar`)
      }
      avisos.exito(
        cambiandoActivo.activar ? 'Cuenta reactivada' : 'Cuenta desactivada',
        cambiandoActivo.activar
          ? `${cambiandoActivo.usuario.nombre} vuelve a poder entrar.`
          : `${cambiandoActivo.usuario.nombre} no podrá entrar. Su historial y sus equipos no se tocan.`,
      )
      setCambiandoActivo(null)
      setSeleccionado(null)
      await usuarios.refetch()
    } catch (fallo) {
      avisos.desdeError(fallo)
    } finally {
      setGuardando(false)
    }
  }

  /* Hay filtros puesta: se puede volver atrás con un clic. */
  const hayFiltros = Boolean(texto.trim() || rol || zonaId || oficinaId || estadoCuenta !== 'activos')
  const quitarFiltros = () => {
    setTexto('')
    setRol('')
    setZonaId('')
    setOficinaId('')
    setEstadoCuenta('activos')
    setPagina(1)
  }

  return (
    <>
      <PageHeader
        titulo="Usuarios"
        descripcion="Quiénes tienen cuenta en el sistema y a qué rol pertenecen."
        acciones={
          sesion.puede('usuarios.editar') ? (
            <Button variante="destacado" icono={<Plus size={16} aria-hidden="true" />} onClick={() => {
            setCreando(true)
            setErrores({})
            setErrorGeneral(null)
          }}>
              Nuevo usuario
            </Button>
          ) : null
        }
      />

      <div className="mb-4 flex flex-wrap items-center gap-2 border-b border-border pb-2.5" role="tablist" aria-label="Secciones de usuarios">
        <button
          type="button"
          role="tab"
          aria-selected={pestana === 'directorio'}
          onClick={() => cambiarPestana('directorio')}
          className={cn(
            'inline-flex items-center gap-2 rounded-xl px-3.5 py-2 text-sm font-semibold transition-colors',
            pestana === 'directorio'
              ? 'bg-primary-strong text-primary-foreground shadow-xs'
              : 'bg-surface-2 text-foreground hover:bg-surface-2/80',
          )}
        >
          <Users size={15} aria-hidden="true" />
          <span>Directorio</span>
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={pestana === 'solicitudes'}
          onClick={() => cambiarPestana('solicitudes')}
          className={cn(
            'inline-flex items-center gap-2 rounded-xl px-3.5 py-2 text-sm font-semibold transition-colors',
            pestana === 'solicitudes'
              ? 'bg-primary-strong text-primary-foreground shadow-xs'
              : 'bg-surface-2 text-foreground hover:bg-surface-2/80',
          )}
        >
          <span>Solicitudes de cuenta</span>
          {(solicitudesPendientes.data?.pendientes ?? 0) > 0 ? (
            <span className="rounded-full bg-amber-500 px-1.5 py-0.5 text-[11px] font-bold text-white tabular-nums">
              {solicitudesPendientes.data?.pendientes}
            </span>
          ) : null}
        </button>
      </div>

      {pestana === 'solicitudes' ? (
        <SolicitudesCuentaPanel puedeEditar={sesion.puede('usuarios.editar')} />
      ) : (
        <>
      {/* Barra de filtros unificada con pastillas de estado, iconos y selectores ricos */}
      <div className="space-y-3 rounded-[var(--radius-panel)] border border-border bg-surface p-3.5 shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-2.5 border-b border-border/70 pb-3">
          <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label="Estado de las cuentas">
            {(
              [
                { valor: 'activos' as const, etiqueta: 'Activos', icono: CheckCircle2 },
                { valor: 'desactivados' as const, etiqueta: 'Desactivados', icono: Ban },
                { valor: 'archivados' as const, etiqueta: 'Archivados', icono: Archive },
                { valor: 'todos' as const, etiqueta: 'Todos', icono: Users },
              ] as const
            ).map(({ valor, etiqueta, icono: Icono }) => {
              const activo = estadoCuenta === valor
              return (
                <button
                  key={valor}
                  type="button"
                  aria-pressed={activo}
                  onClick={() => {
                    setEstadoCuenta(valor)
                    setPagina(1)
                  }}
                  className={cn(
                    'inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-semibold transition-all',
                    activo
                      ? 'border-primary bg-primary text-primary-foreground shadow-xs'
                      : 'border-border bg-surface-2/60 text-foreground hover:border-primary/40 hover:bg-primary/5',
                  )}
                >
                  <Icono size={13} aria-hidden="true" />
                  <span>{etiqueta}</span>
                </button>
              )
            })}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <span className="inline-flex items-center gap-1.5 rounded-full border border-primary/25 bg-primary/10 px-2.5 py-1 text-xs font-bold text-primary tabular-nums">
              <Users size={13} aria-hidden="true" />
              <span>
                {numero(usuarios.data?.total ?? 0)} {usuarios.data?.total === 1 ? 'cuenta' : 'cuentas'}
              </span>
            </span>
            {hayFiltros ? (
              <Button variante="secundario" tamano="sm" icono={<RotateCcw size={13} aria-hidden="true" />} onClick={quitarFiltros}>
                Limpiar
              </Button>
            ) : null}
          </div>
        </div>

        <div className="grid grid-cols-1 items-end gap-3 sm:grid-cols-2 xl:grid-cols-4">
          <SearchInput
            etiqueta="Buscar personas"
            bloqueado={Boolean(seleccionado) || creando}
            valor={texto}
            alCambiar={(valor) => {
              setTexto(valor)
              setPagina(1)
            }}
            placeholder="Nombre, correo o cargo…"
          />
          <SelectorRolRico
            etiqueta="Rol"
            valor={rol}
            opciones={ROLES}
            incluirTodos
            alCambiar={(valor) => {
              setRol(valor)
              setPagina(1)
            }}
          />
          <SelectorZonaRico
            etiqueta="Zona"
            valor={zonaId}
            zonas={zonas.data?.items ?? []}
            placeholder="Todas las zonas"
            alCambiar={(valor) => {
              setZonaId(valor)
              setOficinaId('')
              setPagina(1)
            }}
          />
          <SelectorOficinaRico
            etiqueta="Oficina"
            valor={oficinaId}
            oficinas={oficinasDeLaZona}
            zonas={zonas.data?.items ?? []}
            placeholder={zonaElegida ? `Todas de ${zonaElegida.nombre}` : 'Todas las oficinas'}
            alCambiar={(valor) => {
              setOficinaId(valor)
              setPagina(1)
            }}
          />
        </div>
      </div>

      {/* La combinación imposible ya no se puede marcar, pero si llegara por la URL
          o por un «atrás» del navegador, se explica en vez de salir en blanco. */}
      {combinacionImposible ? (
        <Nota tono="aviso" titulo="Esa oficina no pertenece a la zona elegida">
          <p>
            {zonaElegida?.nombre} y {oficinaElegida?.nombre} no van juntas. Cambia una de las dos
            para ver gente.
          </p>
        </Nota>
      ) : null}

      {usuarios.isError ? (
        <ErrorState
          mensaje="No pudimos cargar el directorio."
          detalle={usuarios.error instanceof Error ? usuarios.error.message : undefined}
          alReintentar={() => void usuarios.refetch()}
        />
      ) : (usuarios.data?.items.length ?? 0) === 0 && !usuarios.isLoading ? (
        <EmptyState
          icono={<Users size={20} aria-hidden="true" />}
          titulo={
            combinacionImposible
              ? 'Esa combinación de zona y oficina no tiene cuentas'
              : hayFiltros
                ? 'No hay personas con estos filtros'
                : 'Todavía no hay ninguna cuenta'
          }
          descripcion={
            hayFiltros
              ? 'Prueba con otra palabra o quita los filtros.'
              : 'Crea la primera con «Nuevo usuario».'
          }
          accion={
            /*
              Con filtros puestos y cero resultados no había forma de volver: había que
              vaciar los cuatro a mano. Es el caso de buscar el correo de alguien que
              todavía no tiene cuenta —la razón más normal para buscar y no encontrar.
            */
            hayFiltros ? (
              <Button variante="secundario" onClick={quitarFiltros}>
                Quitar los filtros
              </Button>
            ) : undefined
          }
        />
      ) : (
        <>
          <DataTable
            columnas={columnas}
            datos={usuarios.data?.items ?? []}
            claveFila={(fila) => fila.id}
            cargando={usuarios.isLoading}
            columnasConfigurables
            encabezadoAzul
            alPulsarFila={(fila) => { setMostrarPassword(false); setSeleccionado(fila.id) }}
            etiquetaVacia="No hay personas con estos filtros."
            tarjeta={(usuario) => (
              <>
                <div className="flex items-center gap-2">
                  <AvatarConFoto usuario={usuario} />
                  <div className="min-w-0">
                    <p className="truncate font-semibold">{usuario.nombre}</p>
                    <p className="truncate text-sm text-muted-foreground">{usuario.email}</p>
                  </div>
                </div>
                <p className="mt-1.5 text-sm text-muted-foreground">
                  {usuario.administrador_principal ? 'Administrador principal' : etiquetaRol(usuario.rol)} · {usuario.oficina_nombre ?? 'Sin oficina'}
                </p>
                <div className="mt-2 flex flex-wrap items-center gap-1.5">
                  <PillRol rol={usuario.rol} principal={usuario.administrador_principal} />
                  <PillEstadoCuenta activo={usuario.activo} archivado={usuario.archivado} />
                  <PillAyudaIA activada={usuario.recomendaciones_ia} />
                </div>
              </>
            )}
          />
          <Paginacion
            pagina={usuarios.data?.pagina ?? 1}
            totalPaginas={usuarios.data?.total_paginas ?? 1}
            total={usuarios.data?.total ?? 0}
            porPagina={25}
            alCambiar={setPagina}
          />
        </>
      )}
        </>
      )}

      <DialogModal abierto={Boolean(seleccionado)} alCerrar={() => setSeleccionado(null)} titulo="Perfil del usuario" tamano="md"
        pie={detalle.data ? (
          <div className="flex w-full flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap gap-2">
              {puedeRestablecerCuenta(sesion, detalle.data) ? (
                <Button variante="secundario" icono={<KeyRound size={16} />} onClick={() => {
                  setMostrarPassword(!mostrarPassword)
                  requestAnimationFrame(() => passwordRef.current?.scrollIntoView({ block: 'nearest', behavior: 'smooth' }))
                }}>Restablecer contraseña</Button>
              ) : null}
              {puedeCambiarEstadoCuenta(sesion, detalle.data) ? (
                <Button variante="destructivo" onClick={() => setCambiandoActivo({
                  usuario: { id: detalle.data!.id, nombre: detalle.data!.nombre } as UsuarioResumen,
                  activar: detalle.data!.activo === false,
                })}>{detalle.data.activo === false ? 'Reactivar cuenta' : 'Desactivar cuenta'}</Button>
              ) : null}
            </div>
            <Button asChild variante="primario" icono={<ArrowUpRight size={16} />}>
              <Link to={`/panel/usuarios/${detalle.data.id}`}><ArrowUpRight size={16} aria-hidden="true" />Abrir perfil completo</Link>
            </Button>
          </div>
        ) : undefined}>
        {detalle.isPending ? (
          <p className="text-sm text-muted-foreground">Cargando perfil…</p>
        ) : detalle.isError ? (
          <ErrorState mensaje="No pudimos cargar el perfil." detalle={detalle.error.message} alReintentar={() => void detalle.refetch()} />
        ) : detalle.data ? (
          <CuerpoPerfilUsuario
            usuario={detalle.data}
            acciones={
              <section
                aria-label="Acciones de la cuenta"
                className="flex flex-col gap-3 rounded-[var(--radius-panel)] border border-border bg-surface-2/70 p-3"
              >
                <p className="text-2xs font-semibold uppercase tracking-wide text-muted-foreground">{detalle.data.archivado ? 'Cuenta archivada' : 'Cuenta'}</p>
                {detalle.data.desactivado_en ? <p className="text-sm text-muted-foreground">Baja: {new Date(detalle.data.desactivado_en).toLocaleDateString('es-PE')}</p> : null}
                {detalle.data.archivado_en ? <p className="text-sm text-muted-foreground">Archivo: {new Date(detalle.data.archivado_en).toLocaleDateString('es-PE')}</p> : null}
                <ControlFoto
                  usuarioId={detalle.data.id}
                  nombre={detalle.data.nombre}
                  puedeEditar={puedeEditarCuenta(sesion, detalle.data)}
                  alCambiar={(tiene) => {
                    /*
                      La foto vive en un caché de módulo aparte del de React Query,
                      así que hay que olvidarla a mano o seguiría viendo la anterior.
                      Se recarga el perfil para que `tiene_foto` vuelva a salir del
                      backend, y la lista para que la columna de la persona se entere.
                    */
                    void detalle.refetch()
                    void usuarios.refetch()
                    void invalidar.invalidateQueries({ queryKey: ['equipo-ti'] })
                    if (tiene) avisos.exito('Foto actualizada', 'Ya se ve en su avatar.')
                  }}
                />
                {puedeRestablecerCuenta(sesion, detalle.data) ? (
                  <>
                    <details ref={passwordRef} open={mostrarPassword} onToggle={(evento) => setMostrarPassword(evento.currentTarget.open)} className="group rounded-xl border border-border bg-surface p-3">
                      <summary className="flex cursor-pointer items-center gap-2 text-sm font-semibold text-primary-strong focus-visible:outline-2 focus-visible:outline-ring">
                        <KeyRound size={17} aria-hidden="true" />Restablecer contraseña
                        <ChevronDown size={16} aria-hidden="true" className="ml-auto transition-transform group-open:rotate-180" />
                      </summary>
                      <div className="mt-4"><RestablecerPassword key={detalle.data.id} usuarioId={detalle.data.id} nombre={detalle.data.nombre} permitido={puedeRestablecerCuenta(sesion, detalle.data)} /></div>
                    </details>
                  </>
                ) : null}
              </section>
            }
          />
        ) : null}
      </DialogModal>

      <ConfirmDialog
        abierto={Boolean(cambiandoActivo)}
        alCerrar={() => { if (!guardando) setCambiandoActivo(null) }}
        alConfirmar={() => void cambiarActivo()}
        titulo={cambiandoActivo?.activar ? 'Reactivar cuenta' : 'Desactivar cuenta'}
        mensaje={
          cambiandoActivo
            ? cambiandoActivo.activar
              ? `«${cambiandoActivo.usuario.nombre}» volverá a poder entrar al sistema.`
              : <span className="block space-y-2">
                  <span className="block">«{cambiandoActivo.usuario.nombre}» perderá el acceso. Se conservarán su historial y el inventario municipal.</span>
                  {impactoBaja.data ? <ImpactoBajaCuenta usuarioId={cambiandoActivo.usuario.id}
                    equipos={impactoBaja.data.equipos_responsable?.length ?? 0} asignados={impactoBaja.data.carga_actual} />
                    : <span className="block">{impactoBaja.isError ? 'No se pudieron consultar sus responsabilidades.' : 'Consultando sus responsabilidades…'}</span>}
                </span>
            : ''
        }
        textoConfirmar={cambiandoActivo?.activar ? 'Reactivar' : 'Desactivar'}
        cargando={guardando}
        peligro={!cambiandoActivo?.activar}
      />

      <DialogModal
        abierto={creando}
        alCerrar={() => { if (!guardando) { setCreando(false); setPassword(''); setConfirmacionPassword('') } }}
        titulo="Nuevo usuario"
        descripcion="La cuenta queda activa desde el momento de crearla."
        tamano="lg"
        pie={
          <>
            <Button disabled={guardando} onClick={() => { setCreando(false); setPassword(''); setConfirmacionPassword('') }}>Cancelar</Button>
            <Button
              type="submit"
              form="crear-usuario"
              variante="primario"
              cargando={guardando}
              disabled={nombre.trim().length < 3 || !email.trim() || !politicaPassword.valido || password !== confirmacionPassword}
            >
              Crear usuario
            </Button>
          </>
        }
      >
        {/*
          Dos columnas. Con ocho campos en una sola el cuerpo se desplazaba y el
          último —la oficina— quedaba cortado detrás del pie de botones; al poner
          una explicación debajo de cada campo, todavía peor. En dos columnas entra
          entero y además se lee por parejas: lo que identifica arriba, lo que sitúa
          abajo.

          El motivo del rechazo va aquí dentro y no solo como aviso en la esquina: con
          el formulario abierto e impávido delante, la única pista a dos pasos no
          guiaba.
        */}
        <form id="crear-usuario" className="flex flex-col gap-4" autoComplete="off" onSubmit={(evento) => { evento.preventDefault(); void crear() }}>
          <fieldset disabled={guardando} className="flex min-w-0 flex-col gap-4">
          {errorGeneral ? <Nota tono="peligro" titulo="No se pudo crear la cuenta">{errorGeneral}</Nota> : null}
          <div className="flex min-w-0 items-center gap-3 rounded-xl border border-primary/25 bg-primary/[0.06] p-4">
            <Avatar nombre={nombre.trim() || 'Nueva cuenta'} tamano="md" />
            <div className="min-w-0 flex-1">
              <p className="truncate font-bold text-foreground">{nombre.trim() || 'Nueva cuenta'}</p>
              <p className="truncate text-xs text-muted-foreground">{email.trim() || 'Completa los datos de acceso'}</p>
            </div>
            <PillRol rol={rolNuevo} />
          </div>
          <section className="rounded-xl border border-border p-4">
          <h3 className="mb-4 flex items-center gap-2 font-semibold"><Users size={18} className="text-info-strong" />Datos personales</h3>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <Input
              etiqueta="Nombre completo"
              requerido
              minLength={3}
              maxLength={160}
              value={nombre}
              error={errores.nombre}
              onChange={(evento) => setNombre(evento.target.value)}
              ayuda="Así aparecerá en la lista y en los tickets que reporte."
            />
            <Input
              etiqueta="Correo institucional"
              type="email"
              requerido
              name="usuario-nuevo-correo"
              autoComplete="off"
              value={email}
              error={errores.email}
              onChange={(evento) => setEmail(evento.target.value)}
              ayuda="Correo que usará para iniciar sesión."
            />
            <Input
              etiqueta="Teléfono"
              type="tel"
              value={telefono}
              error={errores.telefono}
              onChange={(evento) => setTelefono(evento.target.value)}
              ayuda="Opcional."
            />
            <Input etiqueta="Anexo" value={anexo} maxLength={40} error={errores.anexo}
              onChange={(evento) => setAnexo(evento.target.value)} ayuda="Número interno de la oficina, si tiene uno." />
            <Input
              etiqueta="Cargo o puesto"
              value={cargo}
              error={errores.cargo}
              onChange={(evento) => setCargo(evento.target.value)}
              ayuda="Por ejemplo: Secretaria o Jefe de soporte."
            />
          </div>
          </section>
          <section className="rounded-xl border border-border bg-surface-2/30 p-4">
          <h3 className="mb-4 flex items-center gap-2 font-semibold"><KeyRound size={18} className="text-success-strong" />Acceso a la cuenta</h3>
          <div className="grid gap-4 sm:grid-cols-2">
          <CampoPassword
            etiqueta="Contraseña"
            requerido
            minLength={8}
            name="usuario-nuevo-password"
            autoComplete="new-password"
            value={password}
            error={errores.password ?? politicaPassword.error}
            onChange={(evento) => setPassword(evento.target.value)}
            ayuda={AYUDA_PASSWORD}
          />
          <CampoPassword etiqueta="Confirmar contraseña" name="usuario-nuevo-confirmacion" requerido minLength={8}
            value={confirmacionPassword} onChange={(evento) => setConfirmacionPassword(evento.target.value)}
            error={confirmacionPassword && password !== confirmacionPassword ? 'Las contraseñas no coinciden.' : undefined} />
          </div></section>
          <section className="rounded-xl border border-border p-4">
          <h3 className="mb-4 flex items-center gap-2 font-semibold"><Building2 size={18} className="text-primary" />Rol y ubicación</h3>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
            <SelectorRolRico
              etiqueta="Rol"
              valor={rolNuevo}
              error={errores.rol}
              alCambiar={setRolNuevo}
              opciones={ROLES.filter((opcion) => sesion.esAdmin ? opcion.valor !== 'administrador' || sesion.usuario?.administrador_principal : opcion.valor === 'usuario')}
            />
            <SelectorZonaRico
              etiqueta="Zona"
              valor={zonaNueva}
              zonas={zonas.data?.items ?? []}
              placeholder="Sin zona asignada"
              alCambiar={(valor) => {
                setZonaNueva(valor)
                setOficinaNueva('')
              }}
            />
            <SelectorOficinaRico
              etiqueta="Oficina del usuario"
              valor={oficinaNueva}
              oficinas={(oficinas.data?.items ?? []).filter((oficina) => !zonaNueva || oficina.zona_id === zonaNueva)}
              zonas={zonas.data?.items ?? []}
              placeholder="Sin oficina asignada"
              alCambiar={setOficinaNueva}
            />
          </div>
          </section>
          {rolNuevo === 'tecnico' || rolNuevo === 'administrador' ? (
            <section className="rounded-xl border border-border bg-surface-2/30 p-4">
              <div className="mb-3">
                <h3 className="flex items-center gap-2 font-semibold">
                  <Wrench size={17} className="text-primary" aria-hidden="true" />
                  Especialidades técnicas (opcional)
                </h3>
                <p className="mt-0.5 text-xs text-muted-foreground">
                  Se muestran en su perfil TI y ayudan a sugerir al técnico adecuado en cada ticket.
                </p>
              </div>
              <EditorEspecialidades
                valor={especialidadesNuevas}
                alCambiar={setEspecialidadesNuevas}
                disabled={guardando}
              />
            </section>
          ) : null}
          </fieldset>
        </form>
      </DialogModal>
    </>
  )
}

/**
 * Avatar de una fila del listado, con la foto si la tiene.
 *
 * Va en su propio componente porque es un gancho: `useFotoUsuario` no se puede
 * llamar dentro de la función de la celda, que React llama como texto.
 */
function AvatarConFoto({ usuario }: { usuario: UsuarioResumen }) {
  const foto = useFotoUsuario(usuario.id, usuario.tiene_foto)
  return <Avatar nombre={usuario.nombre} tamano="sm" foto={foto} />
}
