import {
  BookOpen,
  Building2,
  BriefcaseBusiness,
  ChevronRight,
  ClipboardList,
  Crown,
  KeyRound,
  LogOut,
  MapPin,
  Monitor,
  Phone,
  Settings,
  ShieldCheck,
  Sparkles,
  UserRound,
  Wrench,
} from 'lucide-react'
import type { LucideIcon } from 'lucide-react'
import { useEffect, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'

import { api } from '../../api/cliente'
import { useFotoUsuario } from '../../api/fotos'
import { useGuardarPreferenciaIa, useMiPerfil, usePreferenciaIa } from '../../api/hooks'
import { Button } from '../../componentes/base/Button'
import { BotonVolver } from '../../componentes/base/BotonVolver'
import { Input, Switch } from '../../componentes/base/Campo'
import { ErrorState, PageHeader, PantallaFormulario, PersonaFila, SkeletonPanel } from '../../componentes/base/Estructura'
import { ControlFoto } from '../../componentes/dominio/ControlFoto'
import { DispositivosCuenta } from '../../componentes/dominio/DispositivosCuenta'
import { useAvisos } from '../../estado/useAvisos'
import { useSesion } from '../../estado/useSesion'
import { AYUDA_PASSWORD, validarPassword } from '../../lib/password'

export function Perfil() {
  const sesion = useSesion()
  const avisos = useAvisos()
  const navegar = useNavigate()

  const perfil = useMiPerfil()
  const foto = useFotoUsuario(sesion.usuario?.id, Boolean(perfil.data?.tiene_foto))
  const preferencia = usePreferenciaIa()
  const guardarPreferencia = useGuardarPreferenciaIa()

  const [passwordActual, setPasswordActual] = useState('')
  const [passwordNuevo, setPasswordNuevo] = useState('')
  const [repetir, setRepetir] = useState('')
  const [cambiando, setCambiando] = useState(false)

  useEffect(() => {
    document.title = 'Mi cuenta · Mesa de Ayuda'
  }, [])

  const politicaPassword = validarPassword(passwordNuevo)

  const cambiarPassword = async (evento: React.FormEvent) => {
    evento.preventDefault()
    if (!politicaPassword.valido) {
      avisos.aviso(politicaPassword.error ?? AYUDA_PASSWORD)
      return
    }
    if (passwordNuevo !== repetir) {
      avisos.aviso('La nueva contraseña y su repetición no coinciden.')
      return
    }
    setCambiando(true)
    try {
      await api.crear('/auth/password', {
        password_actual: passwordActual,
        password_nuevo: passwordNuevo,
      })
      avisos.exito('Contraseña actualizada', 'Vuelve a ingresar con la nueva contraseña.')
      await sesion.salir()
      navegar('/acceder', { replace: true })
      setPasswordActual('')
      setPasswordNuevo('')
      setRepetir('')
    } catch (fallo) {
      avisos.desdeError(fallo, 'No pudimos cambiar la contraseña')
    } finally {
      setCambiando(false)
    }
  }

  const salir = async () => {
    await sesion.salir()
    navegar('/acceder')
  }

  if (perfil.isLoading) return <SkeletonPanel filas={4} />

  if (perfil.isError || !perfil.data) {
    return (
      <ErrorState
        mensaje="No pudimos cargar tu perfil."
        detalle={perfil.error instanceof Error ? perfil.error.message : undefined}
        alReintentar={() => void perfil.refetch()}
      />
    )
  }

  const datos = perfil.data
  const datosIa = preferencia.data
  const globalActiva = datosIa?.ia_global_activa ?? false

  const esAdmin = sesion.rol === 'administrador'
  const esPrincipal = sesion.usuario?.administrador_principal === true
  const esTecnicoRol = sesion.rol === 'tecnico'
  const IconoRol: LucideIcon = esPrincipal ? Crown : esAdmin ? ShieldCheck : esTecnicoRol ? Wrench : UserRound
  const etiquetaRol = esPrincipal ? 'Administrador principal' : esAdmin ? 'Administrador' : esTecnicoRol ? 'Técnico TI' : 'Usuario'
  const badgeRolClase = esAdmin
    ? 'bg-amber-100/80 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300'
    : esTecnicoRol
      ? 'bg-cyan-100/80 text-cyan-800 dark:bg-cyan-950/60 dark:text-cyan-300'
      : 'bg-blue-100/80 text-blue-800 dark:bg-blue-950/60 dark:text-blue-300'

  const rutaEquipos = sesion.esTecnico ? '/panel/mis-equipos' : '/mis-equipos'
  const rutaAyuda = sesion.esTecnico ? '/panel/ayuda' : '/ayuda'

  /* ── Vista ejecutiva dedicada para Técnicos y Administradores TI ── */
  if (sesion.esTecnico) {
    const portada = esAdmin
      ? 'from-slate-900 via-amber-950/90 to-amber-700'
      : 'from-slate-900 via-blue-950 to-cyan-700'

    return (
      <div className="mx-auto w-full max-w-6xl space-y-5 pb-6">
        <PageHeader
          titulo="Mi perfil TI"
          descripcion="Tu ficha de especialista, seguridad de acceso y sesiones activas."
          acciones={
            <div className="flex flex-wrap items-center gap-2">
              {sesion.puede('tickets.operar') ? (
                <Button asChild variante="secundario" icono={<ClipboardList size={15} aria-hidden="true" />}>
                  <Link to="/panel/tickets?vista=mios">Mis asignaciones</Link>
                </Button>
              ) : null}
              <Button variante="destructivo" icono={<LogOut size={15} aria-hidden="true" />} onClick={() => void salir()}>
                Cerrar sesión
              </Button>
            </div>
          }
        />

        {/* Tarjeta Hero ejecutiva */}
        <section
          className={`relative overflow-hidden rounded-2xl border shadow-xs transition-shadow hover:shadow-md ${
            esAdmin
              ? 'border-amber-200/80 bg-gradient-to-br from-amber-50/50 via-surface to-surface dark:border-amber-900/50 dark:from-amber-950/25 dark:via-surface dark:to-surface'
              : 'border-blue-200/75 bg-gradient-to-br from-blue-50/55 via-surface to-surface dark:border-blue-900/50 dark:from-blue-950/30 dark:via-surface dark:to-surface'
          }`}
        >
          <div className={`h-1.5 w-full bg-gradient-to-r ${portada}`} aria-hidden="true" />
          <div
            aria-hidden="true"
            className={`pointer-events-none absolute -top-16 -right-16 size-48 rounded-full blur-2xl ${
              esAdmin ? 'bg-amber-400/15 dark:bg-amber-500/10' : 'bg-sky-400/15 dark:bg-sky-500/10'
            }`}
          />
          <div className="relative p-5 sm:p-6">
            <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
              <div className="flex min-w-0 flex-col gap-2">
                <span className={`inline-flex w-fit items-center gap-1.5 rounded-full px-3 py-0.5 text-xs font-bold shadow-2xs ${badgeRolClase}`}>
                  <IconoRol size={12} aria-hidden="true" />
                  {etiquetaRol}
                </span>
                <PersonaFila foto={foto} nombre={datos.nombre} detalle={datos.email ?? undefined} tamano="lg" rol={sesion.rol} />
              </div>

              <div className="shrink-0">
                <ControlFoto
                  usuarioId={datos.id}
                  nombre={datos.nombre}
                  puedeEditar
                  discreto
                  alCambiar={() => { void perfil.refetch() }}
                />
              </div>
            </div>

            <dl className="mt-5 grid grid-cols-1 gap-x-6 gap-y-4 border-t border-border/70 pt-5 sm:grid-cols-2 lg:grid-cols-4">
              <FilaDato
                Icono={Building2}
                etiqueta="Oficina"
                valor={datos.oficina_nombre ?? 'Sin oficina'}
                tono="bg-blue-100 text-blue-700 dark:bg-blue-950/60 dark:text-blue-300"
              />
              <FilaDato
                Icono={MapPin}
                etiqueta="Zona"
                valor={datos.zona_nombre ?? 'Sin zona'}
                tono="bg-cyan-100 text-cyan-700 dark:bg-cyan-950/60 dark:text-cyan-300"
              />
              <FilaDato
                Icono={BriefcaseBusiness}
                etiqueta="Cargo"
                valor={datos.cargo ?? 'No indicado'}
                tono="bg-indigo-100 text-indigo-700 dark:bg-indigo-950/60 dark:text-indigo-300"
              />
              <FilaDato
                Icono={Phone}
                etiqueta="Anexo / Teléfono"
                valor={datos.anexo ?? datos.telefono ?? 'No indicado'}
                tono="bg-emerald-100 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300"
              />
            </dl>
          </div>
        </section>

        {/* Espacio operativo en 2 columnas */}
        <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
          {/* Columna izquierda: Contraseña + preferencia IA */}
          <div className="space-y-5 lg:col-span-5">
            <section className="rounded-2xl border border-border/80 bg-surface p-5 shadow-xs sm:p-6">
              <div className="flex items-center gap-3">
                <span className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-amber-100 text-amber-700 shadow-2xs dark:bg-amber-950/60 dark:text-amber-300" aria-hidden="true">
                  <KeyRound size={18} />
                </span>
                <div>
                  <h2 className="text-base font-bold text-foreground">Seguridad y contraseña</h2>
                  <p className="text-xs text-muted-foreground">Actualiza tu clave de acceso institucional.</p>
                </div>
              </div>

              <form onSubmit={cambiarPassword} className="mt-4 flex flex-col gap-3.5" noValidate>
                <Input
                  etiqueta="Contraseña actual"
                  type="password"
                  autoComplete="current-password"
                  required
                  tamano="tactil"
                  value={passwordActual}
                  onChange={(evento) => setPasswordActual(evento.target.value)}
                />
                <Input
                  etiqueta="Nueva contraseña"
                  type="password"
                  autoComplete="new-password"
                  required
                  minLength={8}
                  tamano="tactil"
                  value={passwordNuevo}
                  onChange={(evento) => setPasswordNuevo(evento.target.value)}
                  error={politicaPassword.error}
                  ayuda={AYUDA_PASSWORD}
                />
                <Input
                  etiqueta="Repite la nueva contraseña"
                  type="password"
                  autoComplete="new-password"
                  required
                  tamano="tactil"
                  value={repetir}
                  onChange={(evento) => setRepetir(evento.target.value)}
                  error={repetir && repetir !== passwordNuevo ? 'No coinciden' : undefined}
                />
                <div className="pt-1">
                  <Button type="submit" variante="primario" tamano="tactil" anchoCompleto cargando={cambiando} icono={<KeyRound size={16} aria-hidden="true" />}>
                    Guardar nueva contraseña
                  </Button>
                </div>
              </form>
            </section>

            {datosIa && globalActiva ? (
              <section className="rounded-2xl border border-violet-200/70 bg-gradient-to-br from-violet-50/40 via-surface to-surface p-5 shadow-xs dark:border-violet-900/40 dark:from-violet-950/20 dark:via-surface dark:to-surface">
                <div className="flex items-center gap-3">
                  <span className="flex size-9 shrink-0 items-center justify-center rounded-xl bg-violet-100 text-violet-700 shadow-2xs dark:bg-violet-950/60 dark:text-violet-300" aria-hidden="true">
                    <Sparkles size={17} />
                  </span>
                  <div>
                    <h2 className="text-sm font-bold text-foreground">Asistencia inteligente</h2>
                    <p className="text-xs text-muted-foreground">Sugerencias contextuales para tu trabajo diario.</p>
                  </div>
                </div>
                <div className="mt-3.5">
                  <Switch
                    etiqueta="Mostrar guías recomendadas"
                    descripcion="Ver artículos sugeridos en tus vistas de atención."
                    valor={datosIa.recomendaciones_ia}
                    cargando={guardarPreferencia.isPending}
                    alCambiar={(valor) => {
                      guardarPreferencia.mutate(valor, {
                        onSuccess: () => avisos.info(valor ? 'Sugerencias activadas' : 'Sugerencias desactivadas'),
                        onError: (fallo: unknown) => avisos.desdeError(fallo),
                      })
                    }}
                  />
                </div>
              </section>
            ) : null}
          </div>

          {/* Columna derecha: Sesiones abiertas + accesos rápidos TI */}
          <div className="space-y-5 lg:col-span-7">
            <section className="rounded-2xl border border-border/80 bg-surface p-5 shadow-xs sm:p-6">
              <div className="mb-4 flex items-center gap-3">
                <span className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-emerald-100 text-emerald-700 shadow-2xs dark:bg-emerald-950/60 dark:text-emerald-300" aria-hidden="true">
                  <ShieldCheck size={18} />
                </span>
                <div>
                  <h2 className="text-base font-bold text-foreground">Sesiones abiertas</h2>
                  <p className="text-xs text-muted-foreground">Dispositivos y navegadores donde tu cuenta TI está activa.</p>
                </div>
              </div>
              <DispositivosCuenta />
            </section>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <Link
                to={rutaEquipos}
                className="group flex items-center gap-3 rounded-2xl border border-blue-200/70 bg-gradient-to-br from-blue-50/40 via-surface to-surface p-4 shadow-xs transition-all hover:border-blue-400/60 hover:shadow-sm dark:border-blue-900/40 dark:from-blue-950/20 dark:via-surface dark:to-surface"
              >
                <span className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-blue-100 text-blue-700 shadow-2xs transition-transform group-hover:scale-105 dark:bg-blue-950/60 dark:text-blue-300" aria-hidden="true">
                  <Monitor size={18} />
                </span>
                <div className="min-w-0 flex-1">
                  <p className="text-sm font-bold text-foreground group-hover:text-blue-700 dark:group-hover:text-blue-300">Mis equipos</p>
                  <p className="text-xs text-muted-foreground">Equipos asignados a tu cargo</p>
                </div>
                <ChevronRight size={16} className="shrink-0 text-muted-foreground transition-transform group-hover:translate-x-0.5 group-hover:text-blue-600" aria-hidden="true" />
              </Link>

              {sesion.puede('configuracion.ver') ? (
                <Link
                  to="/panel/configuracion"
                  className="group flex items-center gap-3 rounded-2xl border border-indigo-200/70 bg-gradient-to-br from-indigo-50/40 via-surface to-surface p-4 shadow-xs transition-all hover:border-indigo-400/60 hover:shadow-sm dark:border-indigo-900/40 dark:from-indigo-950/20 dark:via-surface dark:to-surface"
                >
                  <span className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-indigo-100 text-indigo-700 shadow-2xs transition-transform group-hover:scale-105 dark:bg-indigo-950/60 dark:text-indigo-300" aria-hidden="true">
                    <Settings size={18} />
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className="text-sm font-bold text-foreground group-hover:text-indigo-700 dark:group-hover:text-indigo-300">Configuración</p>
                    <p className="text-xs text-muted-foreground">Ajustes de la mesa de ayuda</p>
                  </div>
                  <ChevronRight size={16} className="shrink-0 text-muted-foreground transition-transform group-hover:translate-x-0.5 group-hover:text-indigo-600" aria-hidden="true" />
                </Link>
              ) : (
                <Link
                  to="/panel/tickets?vista=mios"
                  className="group flex items-center gap-3 rounded-2xl border border-cyan-200/70 bg-gradient-to-br from-cyan-50/40 via-surface to-surface p-4 shadow-xs transition-all hover:border-cyan-400/60 hover:shadow-sm dark:border-cyan-900/40 dark:from-cyan-950/20 dark:via-surface dark:to-surface"
                >
                  <span className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-cyan-100 text-cyan-700 shadow-2xs transition-transform group-hover:scale-105 dark:bg-cyan-950/60 dark:text-cyan-300" aria-hidden="true">
                    <ClipboardList size={18} />
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className="text-sm font-bold text-foreground group-hover:text-cyan-700 dark:group-hover:text-cyan-300">Mis asignaciones</p>
                    <p className="text-xs text-muted-foreground">Tickets asignados a tu cola</p>
                  </div>
                  <ChevronRight size={16} className="shrink-0 text-muted-foreground transition-transform group-hover:translate-x-0.5 group-hover:text-cyan-600" aria-hidden="true" />
                </Link>
              )}
            </div>
          </div>
        </div>
      </div>
    )
  }

  return (
    <PantallaFormulario>
      <div className="space-y-1.5">
        <BotonVolver destino="/" />
        <PageHeader
          titulo="Mi cuenta"
          descripcion="Tus datos institucionales y opciones de acceso."
          acciones={
            <div className="hidden lg:block">
              <Button variante="destructivo" icono={<LogOut size={15} aria-hidden="true" />} onClick={() => void salir()}>
                Cerrar sesión
              </Button>
            </div>
          }
        />
      </div>

      {/* ── Tarjeta principal de identidad (limpia, con toque de color y efecto sutil) ── */}
      <section className="relative overflow-hidden rounded-2xl border border-blue-200/70 bg-gradient-to-br from-blue-50/55 via-surface to-surface shadow-xs transition-shadow hover:shadow-md dark:border-blue-900/50 dark:from-blue-950/30 dark:via-surface dark:to-surface">
        <div className="h-1.5 w-full bg-gradient-to-r from-blue-600 via-sky-500 to-cyan-400" aria-hidden="true" />
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -top-16 -right-16 size-44 rounded-full bg-sky-400/15 blur-2xl dark:bg-sky-500/10"
        />

        <div className="relative p-5 sm:p-6">
          <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
            <div className="min-w-0 space-y-2">
              <span className={`inline-flex items-center gap-1.5 rounded-full px-3 py-0.5 text-xs font-bold shadow-2xs ${badgeRolClase}`}>
                <IconoRol size={12} aria-hidden="true" />
                {etiquetaRol}
              </span>
              <PersonaFila foto={foto} nombre={datos.nombre} detalle={datos.email ?? undefined} tamano="lg" rol={sesion.rol} />
            </div>
          </div>

          <dl className="mt-5 grid grid-cols-2 gap-x-4 gap-y-3.5 border-t border-border/70 pt-4 sm:gap-x-8 sm:gap-y-4 sm:pt-5">
            <div className="col-span-2 sm:col-span-1">
              <FilaDato Icono={Building2} etiqueta="Oficina" valor={datos.oficina_nombre ?? 'Sin oficina'} tono="bg-blue-100/90 text-blue-700 dark:bg-blue-950/70 dark:text-blue-300" />
            </div>
            <FilaDato Icono={MapPin} etiqueta="Zona" valor={datos.zona_nombre ?? 'Sin zona'} tono="bg-cyan-100/90 text-cyan-700 dark:bg-cyan-950/70 dark:text-cyan-300" />
            <FilaDato Icono={BriefcaseBusiness} etiqueta="Cargo" valor={datos.cargo ?? 'No indicado'} tono="bg-indigo-100/90 text-indigo-700 dark:bg-indigo-950/70 dark:text-indigo-300" />
            <div className="col-span-2 sm:col-span-1">
              <FilaDato Icono={Phone} etiqueta="Anexo / Teléfono" valor={datos.anexo ?? datos.telefono ?? 'No indicado'} tono="bg-teal-100/90 text-teal-700 dark:bg-teal-950/70 dark:text-teal-300" />
            </div>
          </dl>

          <p className="mt-5 flex flex-wrap items-center gap-1.5 border-t border-border/60 pt-3.5 text-xs text-muted-foreground">
            <span>¿Necesitas actualizar tu oficina o cargo?</span>
            <Link
              to="/reportar?tipo=Otro&solicitud=perfil"
              className="inline-flex items-center gap-1 rounded-full bg-primary-soft px-2.5 py-0.5 font-bold text-primary-strong transition-colors hover:bg-primary/15"
            >
              Solicítalo al equipo TI
            </Link>
          </p>
        </div>
      </section>

      {/* ── Accesos directos (navegación simple, sin paneles desplegables) ── */}
      <nav aria-label="Accesos de tu cuenta" className="divide-y divide-border/70 overflow-hidden rounded-2xl border border-border/80 bg-surface">
        <Link
          to={rutaEquipos}
          className="group flex items-center gap-3.5 px-5 py-4 transition-colors hover:bg-surface-2/50"
        >
          <span className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-blue-50 text-blue-700 dark:bg-blue-950/60 dark:text-blue-300" aria-hidden="true">
            <Monitor size={19} />
          </span>
          <div className="min-w-0 flex-1">
            <p className="text-sm font-bold text-foreground group-hover:text-primary-strong">Mis equipos</p>
            <p className="text-xs text-muted-foreground">Consulta los equipos asignados a tu cargo</p>
          </div>
          <ChevronRight size={17} className="shrink-0 text-muted-foreground transition-transform group-hover:translate-x-0.5 group-hover:text-primary-strong" aria-hidden="true" />
        </Link>

        <Link
          to={rutaAyuda}
          className="group flex items-center gap-3.5 px-5 py-4 transition-colors hover:bg-surface-2/50"
        >
          <span className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-emerald-50 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300" aria-hidden="true">
            <BookOpen size={19} />
          </span>
          <div className="min-w-0 flex-1">
            <p className="text-sm font-bold text-foreground group-hover:text-emerald-700 dark:group-hover:text-emerald-300">Guías rápidas</p>
            <p className="text-xs text-muted-foreground">Soluciones paso a paso para problemas frecuentes</p>
          </div>
          <ChevronRight size={17} className="shrink-0 text-muted-foreground transition-transform group-hover:translate-x-0.5 group-hover:text-emerald-700 dark:group-hover:text-emerald-300" aria-hidden="true" />
        </Link>

        {sesion.rol === 'usuario' ? (
          <Link
            to="/reportar?tipo=Otro&solicitud=password"
            className="group flex items-center gap-3.5 px-5 py-4 transition-colors hover:bg-surface-2/50"
          >
            <span className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-amber-50 text-amber-700 dark:bg-amber-950/60 dark:text-amber-300" aria-hidden="true">
              <KeyRound size={19} />
            </span>
            <div className="min-w-0 flex-1">
              <p className="text-sm font-bold text-foreground group-hover:text-primary-strong">Solicitar cambio de contraseña</p>
              <p className="text-xs text-muted-foreground">Envía una solicitud al equipo TI (nunca escribas tu clave actual)</p>
            </div>
            <ChevronRight size={17} className="shrink-0 text-muted-foreground transition-transform group-hover:translate-x-0.5 group-hover:text-primary-strong" aria-hidden="true" />
          </Link>
        ) : null}
      </nav>

      {/* ── Preferencia de guías recomendadas (solo si está activa en el sistema) ── */}
      {datosIa && globalActiva ? (
        <section className="rounded-2xl border border-border/80 bg-surface px-5 py-4">
          <div className="flex items-center gap-2 text-xs font-semibold text-primary-strong">
            <Sparkles size={14} aria-hidden="true" />
            <span>Ayuda sugerida</span>
          </div>
          <div className="mt-2">
            <Switch
              etiqueta="Mostrar guías recomendadas"
              descripcion="Ver artículos de ayuda relacionados al consultar tus reportes."
              valor={datosIa.recomendaciones_ia}
              cargando={guardarPreferencia.isPending}
              alCambiar={(valor) => {
                guardarPreferencia.mutate(valor, {
                  onSuccess: () => avisos.info(valor ? 'Sugerencias activadas' : 'Sugerencias desactivadas'),
                  onError: (fallo: unknown) => avisos.desdeError(fallo),
                })
              }}
            />
          </div>
        </section>
      ) : null}

      {/* ── Cambio directo de contraseña (solo técnicos y administradores) ── */}
      {sesion.rol !== 'usuario' ? (
        <section className="rounded-2xl border border-border/80 bg-surface p-5 sm:p-6">
          <h2 className="text-base font-bold text-foreground">Cambiar mi contraseña</h2>
          <p className="mt-0.5 text-xs text-muted-foreground">Actualiza tu clave de acceso si crees que alguien más la conoce.</p>
          <form onSubmit={cambiarPassword} className="mt-4 flex max-w-md flex-col gap-3.5" noValidate>
            <Input
              etiqueta="Contraseña actual"
              type="password"
              autoComplete="current-password"
              required
              tamano="tactil"
              value={passwordActual}
              onChange={(evento) => setPasswordActual(evento.target.value)}
            />
            <Input
              etiqueta="Nueva contraseña"
              type="password"
              autoComplete="new-password"
              required
              minLength={8}
              tamano="tactil"
              value={passwordNuevo}
              onChange={(evento) => setPasswordNuevo(evento.target.value)}
              error={politicaPassword.error}
              ayuda={AYUDA_PASSWORD}
            />
            <Input
              etiqueta="Repite la nueva contraseña"
              type="password"
              autoComplete="new-password"
              required
              tamano="tactil"
              value={repetir}
              onChange={(evento) => setRepetir(evento.target.value)}
              error={repetir && repetir !== passwordNuevo ? 'No coinciden' : undefined}
            />
            <div className="pt-1">
              <Button type="submit" variante="primario" tamano="tactil" cargando={cambiando} icono={<KeyRound size={16} aria-hidden="true" />}>
                Guardar nueva contraseña
              </Button>
            </div>
          </form>
        </section>
      ) : null}

      {/* ── Sesiones activas (directo y limpio, sin acordeón) ── */}
      <section className="rounded-2xl border border-border/80 bg-surface p-5 sm:p-6">
        <h2 className="text-base font-bold text-foreground">Sesiones abiertas</h2>
        <p className="mt-0.5 mb-4 text-xs text-muted-foreground">Dispositivos donde tu cuenta está iniciada actualmente.</p>
        <DispositivosCuenta />
      </section>

      {/* ── Cierre de sesión en móvil y tablet al pie de Mi cuenta ── */}
      <section className="rounded-2xl border border-destructive-borde/50 bg-surface p-4 lg:hidden">
        <Button variante="destructivo" tamano="tactil" anchoCompleto icono={<LogOut size={16} aria-hidden="true" />} onClick={() => void salir()}>
          Cerrar sesión
        </Button>
      </section>
    </PantallaFormulario>
  )
}

function FilaDato({
  Icono,
  etiqueta,
  valor,
  tono,
}: {
  Icono: LucideIcon
  etiqueta: string
  valor: string
  tono?: string
}) {
  return (
    <div className="group flex min-w-0 items-start gap-3">
      {tono ? (
        <span className={`flex size-8 shrink-0 items-center justify-center rounded-xl transition-transform group-hover:scale-105 ${tono}`} aria-hidden="true">
          <Icono size={15} />
        </span>
      ) : (
        <Icono size={16} className="mt-0.5 shrink-0 text-muted-foreground" aria-hidden="true" />
      )}
      <div className="min-w-0">
        <dt className="text-xs text-muted-foreground">{etiqueta}</dt>
        <dd className="mt-0.5 break-words text-sm font-semibold text-foreground">{valor}</dd>
      </div>
    </div>
  )
}
