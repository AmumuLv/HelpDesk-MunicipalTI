/**
 * Acceso: la primera pantalla de todo el sistema.
 *
 * Fondo fotográfico institucional con contraste cinematográfico, selector
 * segmentado moderno entre Personal y Equipo TI, y acceso directo y seguro.
 */

import {
  CircleAlert,
  Clock,
  Eye,
  EyeOff,
  FileText,
  Headset,
  LogIn,
  Mail,
  MessageSquare,
  ShieldCheck,
  Users,
} from 'lucide-react'
import { useEffect, useState } from 'react'
import { Link, useLocation, useNavigate } from 'react-router-dom'

import { useConfiguracionPublica, useEstadoInstalacion } from '../api/hooks'
import { BotonTema } from '../componentes/base/BotonTema'
import { Button } from '../componentes/base/Button'
import { Input } from '../componentes/base/Campo'
import { Nota } from '../componentes/base/Estructura'
import { LogoMesa } from '../componentes/base/LogoMesa'
import { DialogModal } from '../componentes/base/Sobreposiciones'
import { useAvisos } from '../estado/useAvisos'
import { useSesion } from '../estado/useSesion'
import { cn } from '../lib/cn'

type UbicacionConEstado = { state?: { desde?: string } }

export function Acceso({ acceso }: { acceso?: 'usuario' | 'ti' }) {
  const sesion = useSesion()
  const avisos = useAvisos()
  const navegar = useNavigate()
  const ubicacion = useLocation()

  const instalacion = useEstadoInstalacion()
  const publica = useConfiguracionPublica()

  const [correo, setCorreo] = useState('')
  const [password, setPassword] = useState('')
  const [verPassword, setVerPassword] = useState(false)
  const [enviando, setEnviando] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [verPoliticas, setVerPoliticas] = useState(false)

  const correoSoporte = 'soporteti@municasma.gob.pe'

  const institution = (publica.data?.institucion ?? 'Municipalidad Provincial de Casma').replace(
    /^Municipalidad(?:\s+de\s+Casma)?$/i,
    'Municipalidad Provincial de Casma',
  )
  const esModoTi = acceso === 'ti'
  const esModoUsuario = acceso === 'usuario'
  const tipoElegido = esModoUsuario || esModoTi
  const subtituloAcceso = esModoTi
    ? 'Panel de especialistas y administradores'
    : esModoUsuario
      ? 'Portal de atención para trabajadores'
      : 'Selecciona tu tipo de acceso'

  useEffect(() => {
    document.title = `Mesa de Ayuda TI · ${institution}`
  }, [institution])

  const entrar = async (evento: React.FormEvent) => {
    evento.preventDefault()
    if (!tipoElegido) return
    setError(null)
    setEnviando(true)
    try {
      await sesion.entrar(correo.trim(), password, acceso)
      const destino = (ubicacion as UbicacionConEstado).state?.desde ?? (acceso === 'ti' ? '/panel' : '/')
      navegar(destino, { replace: true })
      avisos.exito('Sesión iniciada', institution)
    } catch (fallo) {
      setError(fallo instanceof Error ? fallo.message : 'No pudimos iniciar sesión.')
    } finally {
      setEnviando(false)
    }
  }

  const sinInstalar = instalacion.data && !instalacion.data.hay_admin

  return (
    <main className="relative isolate flex min-h-dvh flex-col overflow-clip bg-slate-950">
      {/* ── Fondo fotográfico Plaza de Armas al atardecer ── */}
      <img
        src="/fondo-login.jpg"
        alt=""
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 -z-20 h-full w-full object-cover object-center"
      />
      {/* Capa fotográfica adaptada a tono claro (luminoso) y oscuro (nocturno) */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 -z-10 bg-gradient-to-br from-slate-900/68 via-slate-900/42 to-blue-950/32 transition-colors duration-300 dark:from-slate-950/88 dark:via-slate-950/65 dark:to-blue-950/55"
      />
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 -z-10 bg-[radial-gradient(ellipse_at_top_left,rgba(56,189,248,0.14),transparent_55%),radial-gradient(ellipse_at_bottom_right,rgba(37,99,235,0.18),transparent_55%)]"
      />

      {/* Botón de tema flotante translúcido */}
      <div className="absolute top-4 right-4 z-20 rounded-xl border border-white/20 bg-slate-950/45 p-1 backdrop-blur-md">
        <BotonTema compacto />
      </div>

      {/* ── Contenido principal ── */}
      <div className="mx-auto grid w-full max-w-6xl flex-1 items-center gap-10 px-3.5 pt-16 pb-8 sm:px-8 sm:py-12 lg:grid-cols-12 lg:gap-12">
        {/* Columna izquierda: presentación institucional impactante */}
        <section className="hidden text-white lg:col-span-7 lg:block" aria-label="Mesa de ayuda institucional">
          <div className="inline-flex items-center gap-2.5 rounded-full border border-white/25 bg-slate-950/45 px-4 py-1.5 text-xs font-bold tracking-wide text-sky-100 shadow-lg backdrop-blur-md">
            <span className="size-2 animate-pulse rounded-full bg-emerald-400" aria-hidden="true" />
            <span>MESA DE AYUDA TI · SOPORTE EN VIVO</span>
          </div>

          <h2 className="mt-6 max-w-xl text-5xl font-extrabold leading-[1.08] tracking-tight text-white drop-shadow-sm xl:text-[3.4rem]">
            Tu soporte técnico,{' '}
            <span className="bg-gradient-to-r from-sky-300 via-cyan-200 to-blue-200 bg-clip-text text-transparent">
              en un solo lugar.
            </span>
          </h2>

          <p className="mt-5 max-w-lg text-base leading-relaxed text-slate-200/95 sm:text-lg">
            Reporta cualquier incidencia en segundos, chatea directamente con tu especialista TI y sigue el avance de tu atención en tiempo real.
          </p>

          {/* 3 pilares limpios sin recuadros para dejar lucir la foto de fondo */}
          <div className="mt-9 flex flex-wrap items-center gap-x-7 gap-y-4 border-t border-white/20 pt-6">
            {[
              { Icono: Clock, titulo: 'Rápido', detalle: 'Reporta en 2 pasos' },
              { Icono: MessageSquare, titulo: 'Directo', detalle: 'Chat con fotos y audio' },
              { Icono: ShieldCheck, titulo: 'Seguro', detalle: 'Acceso institucional' },
            ].map(({ Icono, titulo, detalle }) => (
              <div key={titulo} className="flex items-center gap-2.5">
                <Icono size={18} className="shrink-0 text-sky-300 drop-shadow-xs" aria-hidden="true" />
                <div>
                  <p className="text-sm font-bold leading-tight text-white">{titulo}</p>
                  <p className="text-xs text-slate-200/90">{detalle}</p>
                </div>
              </div>
            ))}
          </div>
        </section>

        {/* Columna derecha: tarjeta de acceso limpia y moderna */}
        <div className="mx-auto w-full min-w-0 max-w-md lg:col-span-5 lg:justify-self-end">
          {/* Insignia visible en móvil */}
          <div className="mb-4 flex justify-center lg:hidden">
            <span className="inline-flex items-center gap-2 rounded-full border border-white/25 bg-slate-950/50 px-3.5 py-1 text-xs font-bold text-sky-100 backdrop-blur-md">
              <span className="size-1.5 animate-pulse rounded-full bg-emerald-400" aria-hidden="true" />
              Mesa de Ayuda TI
            </span>
          </div>

          <div className="relative overflow-hidden rounded-3xl border border-slate-200/90 bg-white p-5 text-slate-900 shadow-[0_24px_70px_rgba(2,6,23,0.42)] sm:p-8 dark:border-cyan-400/25 dark:bg-slate-950/72 dark:text-white dark:shadow-[0_30px_90px_rgba(2,6,23,0.82),inset_0_1px_0_rgba(255,255,255,0.14)] dark:backdrop-blur-2xl">
            {/* Línea de acento superior nítida */}
            <div aria-hidden="true" className="pointer-events-none absolute inset-x-0 top-0 h-1 bg-gradient-to-r from-blue-600 via-sky-500 to-cyan-500 dark:inset-x-8 dark:h-px dark:from-transparent dark:via-cyan-400/90 dark:to-transparent" />
            <div aria-hidden="true" className="pointer-events-none hidden -top-24 -right-24 size-56 rounded-full bg-cyan-500/15 blur-3xl dark:absolute dark:block" />

            {/* Identidad municipal */}
            <div className="relative flex items-center gap-3">
              <span className="flex shrink-0 items-center justify-center rounded-2xl border border-slate-200/80 bg-slate-50 p-1.5 [&>span]:size-11 sm:[&>span]:size-14 dark:border-white/15 dark:bg-white/10">
                <LogoMesa grande />
              </span>
              <div className="min-w-0 flex-1">
                <h1 aria-label={institution} className="text-base font-extrabold leading-tight tracking-tight text-slate-900 sm:text-xl dark:text-white">
                  {institution === 'Municipalidad Provincial de Casma' ? (
                    <>
                      <span className="block sm:whitespace-nowrap">Municipalidad Provincial</span>
                      <span className="block">de Casma</span>
                    </>
                  ) : (
                    institution
                  )}
                </h1>
                <p className="mt-0.5 text-xs font-medium text-slate-500 dark:text-sky-200/80">{subtituloAcceso}</p>
              </div>
            </div>

            {/* Selector segmentado futurista (nítido en claro, neón en oscuro) */}
            <div className="relative mt-6">
              <nav
                aria-label="Tipo de acceso"
                className={cn(
                  'relative grid grid-cols-2 rounded-2xl border p-1 transition-all',
                  !tipoElegido
                    ? 'border-blue-500 bg-blue-50/70 ring-4 ring-blue-500/15 dark:border-cyan-400/80 dark:bg-cyan-950/35 dark:ring-cyan-400/20'
                    : 'border-slate-200 bg-slate-100/90 dark:border-white/15 dark:bg-white/[0.06]',
                )}
              >
                {tipoElegido ? (
                  <span
                    aria-hidden="true"
                    className={cn(
                      'pointer-events-none absolute top-1 bottom-1 left-1 w-[calc(50%-4px)] rounded-xl transition-all duration-300 ease-out',
                      esModoTi
                        ? 'translate-x-full bg-slate-900 shadow-sm dark:bg-gradient-to-r dark:from-indigo-600 dark:via-blue-600 dark:to-cyan-500 dark:ring-1 dark:ring-cyan-300/60 dark:shadow-[0_4px_20px_rgba(56,189,248,0.42)]'
                        : 'translate-x-0 bg-gradient-to-r from-blue-600 to-blue-700 shadow-sm dark:from-blue-600 dark:via-blue-500 dark:to-cyan-500 dark:ring-1 dark:ring-cyan-300/50 dark:shadow-[0_4px_20px_rgba(37,99,235,0.48)]',
                    )}
                  />
                ) : null}

                <Link
                  to="/acceder/usuarios"
                  state={ubicacion.state}
                  aria-current={esModoUsuario ? 'page' : undefined}
                  className={cn(
                    'relative z-10 flex items-center justify-center gap-2 rounded-xl px-3 py-2.5 text-xs font-bold tracking-wide transition-colors duration-200 sm:text-sm',
                    esModoUsuario ? 'text-white' : 'text-slate-600 hover:text-slate-900 dark:text-slate-300 dark:hover:text-white',
                  )}
                >
                  <Users size={16} aria-hidden="true" />
                  <span>Trabajador</span>
                  {esModoUsuario ? (
                    <span className="size-1.5 rounded-full bg-sky-200 dark:bg-cyan-200 dark:shadow-[0_0_8px_#a5f3fc]" aria-hidden="true" />
                  ) : null}
                </Link>

                <Link
                  to="/acceder/ti"
                  state={ubicacion.state}
                  aria-current={esModoTi ? 'page' : undefined}
                  className={cn(
                    'relative z-10 flex items-center justify-center gap-2 rounded-xl px-3 py-2.5 text-xs font-bold tracking-wide transition-colors duration-200 sm:text-sm',
                    esModoTi ? 'text-white' : 'text-slate-600 hover:text-slate-900 dark:text-slate-300 dark:hover:text-white',
                  )}
                >
                  <Headset size={16} className={esModoTi ? 'text-sky-300 dark:text-cyan-200' : undefined} aria-hidden="true" />
                  <span>Equipo TI</span>
                  {esModoTi ? (
                    <span className="size-1.5 rounded-full bg-sky-300 dark:bg-cyan-200 dark:shadow-[0_0_8px_#67e8f9]" aria-hidden="true" />
                  ) : null}
                </Link>
              </nav>

              <p className="mt-2.5 text-center text-xs font-medium text-slate-500 dark:text-slate-300/90">
                {esModoTi
                  ? 'Ingreso exclusivo para técnicos y administradores de soporte.'
                  : esModoUsuario
                    ? 'Reporta problemas, consulta tus equipos y chatea con soporte.'
                    : 'Elige Trabajador o Equipo TI para habilitar el ingreso.'}
              </p>
            </div>

            {sinInstalar ? (
              <div className="relative mt-4">
                <Nota tono="aviso" titulo="El sistema todavía no está configurado" icono={<CircleAlert size={16} aria-hidden="true" />}>
                  <p>Antes del primer acceso hay que crear la institución y el administrador inicial.</p>
                  <Link to="/instalacion" className="mt-2 inline-block font-semibold underline">
                    Ir al asistente de instalación
                  </Link>
                </Nota>
              </div>
            ) : null}

            <form
              onSubmit={entrar}
              className={cn('relative mt-5 flex flex-col gap-4 transition-opacity duration-200', !tipoElegido && 'opacity-50')}
              noValidate
            >
              <Input
                key={acceso ?? 'sin-tipo'}
                etiqueta="Correo institucional"
                type="email"
                autoComplete="username"
                required
                disabled={!tipoElegido || enviando}
                tamano="tactil"
                value={correo}
                onChange={(evento) => setCorreo(evento.target.value)}
                placeholder={tipoElegido ? 'nombre@municasma.gob.pe' : 'Primero elige Trabajador o Equipo TI'}
                autoFocus={tipoElegido}
                className="[&_label]:text-slate-700 [&_input]:border-slate-300 [&_input]:bg-white [&_input]:text-slate-900 [&_input]:shadow-2xs [&_input]:placeholder:text-slate-400 [&_input]:focus:border-blue-600 dark:[&_label]:text-slate-200 dark:[&_input]:border-white/15 dark:[&_input]:bg-white/[0.08] dark:[&_input]:text-white dark:[&_input]:shadow-none dark:[&_input]:placeholder:text-slate-400 dark:[&_input]:focus:border-cyan-400/80 dark:[&_input]:focus:bg-white/[0.12]"
              />

              <div className="relative">
                <Input
                  etiqueta="Contraseña"
                  type={verPassword ? 'text' : 'password'}
                  className="[&_label]:text-slate-700 [&_input]:border-slate-300 [&_input]:bg-white [&_input]:pr-12 [&_input]:text-slate-900 [&_input]:shadow-2xs [&_input]:placeholder:text-slate-400 [&_input]:focus:border-blue-600 dark:[&_label]:text-slate-200 dark:[&_input]:border-white/15 dark:[&_input]:bg-white/[0.08] dark:[&_input]:text-white dark:[&_input]:shadow-none dark:[&_input]:placeholder:text-slate-400 dark:[&_input]:focus:border-cyan-400/80 dark:[&_input]:focus:bg-white/[0.12]"
                  autoComplete="current-password"
                  required
                  disabled={!tipoElegido || enviando}
                  tamano="tactil"
                  value={password}
                  onChange={(evento) => setPassword(evento.target.value)}
                  placeholder="••••••••"
                />
                <button
                  type="button"
                  disabled={!tipoElegido || enviando}
                  aria-label={verPassword ? 'Ocultar contraseña' : 'Mostrar contraseña'}
                  aria-pressed={verPassword}
                  onClick={() => setVerPassword(!verPassword)}
                  className="absolute right-1 bottom-0 flex size-12 items-center justify-center rounded-lg text-slate-400 transition-colors hover:text-slate-700 disabled:pointer-events-none dark:text-slate-300 dark:hover:text-white"
                >
                  {verPassword ? <EyeOff size={18} /> : <Eye size={18} />}
                </button>
              </div>

              {error ? (
                <p role="alert" className="rounded-xl border border-rose-300 bg-rose-50 px-3.5 py-2.5 text-sm font-semibold text-rose-800 dark:border-rose-400/40 dark:bg-rose-500/20 dark:text-rose-100">
                  {error}
                </p>
              ) : null}

              <Button
                type="submit"
                variante="primario"
                tamano="tactil"
                anchoCompleto
                cargando={enviando}
                disabled={!tipoElegido}
                icono={<LogIn size={18} aria-hidden="true" />}
                className="mt-1 min-h-12 rounded-xl border-0 bg-gradient-to-r from-blue-600 to-blue-700 font-bold text-white shadow-md shadow-blue-600/25 transition-all hover:from-blue-700 hover:to-blue-800 active:scale-[0.99] disabled:opacity-50 dark:from-blue-600 dark:via-blue-500 dark:to-cyan-500 dark:shadow-[0_8px_28px_rgba(37,99,235,0.45)] dark:hover:brightness-110"
              >
                {esModoTi ? 'Ingresar al panel TI' : 'Entrar'}
              </Button>
            </form>

            <div className="relative mt-5 space-y-3 border-t border-slate-200 pt-4 text-center dark:border-white/15">
              <div className="space-y-1.5">
                <p className="text-xs text-slate-500 dark:text-slate-300">
                  ¿Olvidaste tu cuenta o contraseña? Escribe al Equipo TI:
                </p>
                <a
                  href={`mailto:${correoSoporte}?subject=${encodeURIComponent('Solicitud de acceso / restablecimiento de cuenta')}`}
                  className="inline-flex items-center gap-1.5 rounded-full border border-blue-200 bg-blue-50 px-3.5 py-1 text-xs font-bold text-blue-700 transition-colors hover:bg-blue-100 dark:border-cyan-400/35 dark:bg-cyan-400/15 dark:text-cyan-200 dark:hover:border-cyan-300/60 dark:hover:bg-cyan-400/25 dark:hover:text-white"
                >
                  <Mail size={13} aria-hidden="true" />
                  <span>{correoSoporte}</span>
                </a>
              </div>

              <p className="text-[11px] leading-relaxed text-slate-500 dark:text-slate-300/90">
                Al ingresar aceptas nuestras{' '}
                <button
                  type="button"
                  onClick={() => setVerPoliticas(true)}
                  className="inline-flex items-center gap-1 font-semibold text-blue-700 underline-offset-2 hover:underline dark:text-sky-300 dark:hover:text-cyan-200"
                >
                  Políticas de uso y marco legal
                </button>
                .
              </p>
            </div>
          </div>
        </div>
      </div>

      <footer className="border-t border-white/15 bg-slate-950/60 px-4 py-3 text-center text-[11px] text-slate-300 backdrop-blur-md">
        Sistema de Mesa de Ayuda TI · {institution} · La sesión finaliza al cerrar la pestaña
      </footer>

      <DialogModal
        abierto={verPoliticas}
        alCerrar={() => setVerPoliticas(false)}
        titulo="Políticas de uso y marco legal"
        descripcion={`${institution} · Oficina de Tecnologías de la Información y Comunicaciones`}
        tamano="lg"
        pie={
          <Button variante="primario" onClick={() => setVerPoliticas(false)}>
            Entendido
          </Button>
        }
      >
        <div className="space-y-3 text-sm leading-relaxed text-foreground">
          <div className="flex items-start gap-2.5 rounded-xl border border-border/80 bg-surface-2/50 p-3.5">
            <ShieldCheck size={17} className="mt-0.5 shrink-0 text-primary-strong" aria-hidden="true" />
            <div>
              <p className="font-bold">1. Sustento legal nacional y municipal</p>
              <p className="mt-1 text-xs leading-relaxed text-muted-foreground">
                Esta plataforma institucional opera al amparo de la <strong>Ley N.° 27972 (Ley Orgánica de Municipalidades)</strong>, el <strong>Decreto Legislativo N.° 1412 (Ley de Gobierno Digital)</strong> y su Reglamento (<strong>D.S. N.° 029-2021-PCM</strong>), así como el <strong>Plan de Gobierno Digital 2026–2029 de la Municipalidad Provincial de Casma (Resolución de Alcaldía N.° 030-2026-MPC)</strong> y la designación del Oficial de Seguridad y Confianza Digital (<strong>R.A. N.° 203-2025-MPC</strong>).
              </p>
            </div>
          </div>

          <div className="flex items-start gap-2.5 rounded-xl border border-border/80 bg-surface-2/50 p-3.5">
            <FileText size={17} className="mt-0.5 shrink-0 text-primary-strong" aria-hidden="true" />
            <div>
              <p className="font-bold">2. Protección de datos personales (Ley N.° 29733)</p>
              <p className="mt-1 text-xs leading-relaxed text-muted-foreground">
                Conforme a la <strong>Ley N.° 29733 (Ley de Protección de Datos Personales)</strong> y su Reglamento, la información del personal, reportes, evidencias e inventario registrados en esta mesa de ayuda se tratan únicamente para la atención de incidencias, trazabilidad técnica y mejora del servicio institucional.
              </p>
            </div>
          </div>

          <div className="flex items-start gap-2.5 rounded-xl border border-border/80 bg-surface-2/50 p-3.5">
            <CircleAlert size={17} className="mt-0.5 shrink-0 text-primary-strong" aria-hidden="true" />
            <div>
              <p className="font-bold">3. Seguridad digital y uso responsable (Ley N.° 30096 y D.U. N.° 007-2020)</p>
              <p className="mt-1 text-xs leading-relaxed text-muted-foreground">
                En el marco del <strong>Decreto de Urgencia N.° 007-2020 (Marco de Confianza Digital)</strong> y la <strong>Ley N.° 30096 (Ley de Delitos Informáticos)</strong>, las credenciales son personales e intransferibles. Queda prohibido suplantar identidad, compartir contraseñas o intentar accesos no autorizados. Toda acción queda registrada en auditoría y la sesión cierra automáticamente al cerrar la pestaña.
              </p>
            </div>
          </div>

          <div className="flex items-start gap-2.5 rounded-xl border border-primary/20 bg-primary-soft/50 p-3.5">
            <Mail size={17} className="mt-0.5 shrink-0 text-primary-strong" aria-hidden="true" />
            <div>
              <p className="font-bold">4. Soporte de cuentas y restablecimiento</p>
              <p className="mt-1 text-xs leading-relaxed text-muted-foreground">
                Si olvidaste tu acceso o necesitas actualizar tus datos del padrón institucional, comunícate con el Equipo TI al correo{' '}
                <a href={`mailto:${correoSoporte}`} className="font-semibold text-primary-strong underline">
                  {correoSoporte}
                </a>
                .
              </p>
            </div>
          </div>
        </div>
      </DialogModal>
      {/* Sección informativa institucional debajo del pliegue (visible para usuarios y buscadores como Google) */}
      <section
        aria-labelledby="acerca-mesa-ti"
        className="relative z-10 border-t border-white/15 bg-slate-950/72 text-slate-100 backdrop-blur-md"
      >
        <div className="mx-auto max-w-6xl px-4 py-10 sm:px-8">
          <div className="grid gap-8 lg:grid-cols-12">
            <div className="space-y-2.5 lg:col-span-5">
              <p className="text-[11px] font-bold uppercase tracking-widest text-sky-300">
                Oficina de Tecnologías de la Información y Comunicaciones (OTIC)
              </p>
              <h2 id="acerca-mesa-ti" className="text-xl font-extrabold tracking-tight text-white sm:text-2xl">
                Mesa de Ayuda y Soporte Técnico TI — {institution}
              </h2>
              <p className="text-sm leading-relaxed text-slate-300">
                Plataforma oficial de atención de incidencias informáticas, gestión de inventario patrimonial y comunicación en tiempo real para las oficinas y trabajadores de la {institution} en Casma, Áncash.
              </p>
            </div>

            <div className="grid gap-3 sm:grid-cols-2 lg:col-span-7">
              {[
                {
                  titulo: 'Equipos e impresoras',
                  detalle: 'Atención de fallas en computadoras, laptops, monitores, impresoras, escáneres y lectores de huella.',
                },
                {
                  titulo: 'Red, internet y compartidas',
                  detalle: 'Soporte de conectividad LAN/Wi-Fi, carpetas compartidas de oficina y recursos en red.',
                },
                {
                  titulo: 'Sistemas y programas',
                  detalle: 'Asistencia técnica en SIGA, SIAF, sistemas municipales, Office y aplicativos institucionales.',
                },
                {
                  titulo: 'Seguimiento y chat en vivo',
                  detalle: 'Reporta en 2 pasos, adjunta fotos o notas de voz y sigue el avance de tu técnico asignado.',
                },
              ].map((item) => (
                <article key={item.titulo} className="rounded-2xl border border-white/12 bg-white/[0.05] p-4">
                  <h3 className="text-sm font-bold text-white">{item.titulo}</h3>
                  <p className="mt-1 text-xs leading-relaxed text-slate-300">{item.detalle}</p>
                </article>
              ))}
            </div>
          </div>

          <div className="mt-7 flex flex-wrap items-center justify-between gap-3 border-t border-white/10 pt-5 text-xs text-slate-300">
            <p>
              Atención institucional para personal autorizado de la {institution} · Casma, Áncash, Perú.
            </p>
            <p>
              Contacto de soporte:{' '}
              <a href={`mailto:${correoSoporte}`} className="font-semibold text-sky-300 underline hover:text-sky-200">
                {correoSoporte}
              </a>
            </p>
          </div>
        </div>
      </section>

      </main>
  )
}
