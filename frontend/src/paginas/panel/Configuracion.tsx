/**
 * Configuración: los ajustes de la institución.
 *
 * Pestañas por área porque cada una la toca alguien distinto. Los interruptores
 * de IA explican su estado real sin tecnicismos ni promesas que no puedan
 * cumplirse.
 *
 * Los permisos por rol se editan aparte, y siempre con confirmación antes de
 * tocar algo que afecta a todo el equipo TI.
 */

import {
  ArrowRight,
  Bell,
  BrainCircuit,
  Building2,
  Calendar,
  CheckCircle2,
  Clock3,
  Database,
  Globe,
  Save,
  Server,
  ShieldCheck,
  Sparkles,
  Tag,
} from 'lucide-react'
import type { LucideIcon } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { Link } from 'react-router-dom'

import { api } from '../../api/cliente'
import { useConfiguracion, useEstadoIa, useMatrizPermisos, usePermisosTecnicos } from '../../api/hooks'
import { EtiquetaIA } from '../../componentes/dominio/Badge'
import { Button } from '../../componentes/base/Button'
import { Checkbox, Input, SearchInput, Select, Switch, Textarea } from '../../componentes/base/Campo'
import {
  ErrorState,
  Nota,
  PageHeader,
  Panel,
  PantallaFormulario,
  SkeletonPanel,
} from '../../componentes/base/Estructura'
import { useAvisos } from '../../estado/useAvisos'
import { TEXTOS_IA } from '../../dominio/textos-ia'
import { useSesion } from '../../estado/useSesion'
import { Paginacion } from '../../componentes/dominio/DataTable'
import { ConfiguracionSla } from '../../componentes/dominio/ConfiguracionSla'
import { TransferirPrincipalPanel } from '../../componentes/dominio/TransferirPrincipalPanel'

type PestanaConfig = 'negocio' | 'ia' | 'sla' | 'notificaciones' | 'permisos' | 'sistema'

const PESTANAS: { id: PestanaConfig; etiqueta: string; Icono: LucideIcon }[] = [
  { id: 'negocio', etiqueta: 'Institución', Icono: Building2 },
  { id: 'ia', etiqueta: 'Ayudas automáticas', Icono: Sparkles },
  { id: 'sla', etiqueta: 'SLA y horarios', Icono: Clock3 },
  { id: 'notificaciones', etiqueta: 'Notificaciones', Icono: Bell },
  { id: 'permisos', etiqueta: 'Permisos por rol', Icono: ShieldCheck },
  { id: 'sistema', etiqueta: 'Sistema', Icono: Server },
]

const DIAS_CORTOS = ['Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb', 'Dom']

function inicialesNombre(nombre: string): string {
  const partes = nombre.trim().split(/\s+/).filter(Boolean)
  if (!partes.length) return 'T'
  if (partes.length === 1) return partes[0].slice(0, 2).toUpperCase()
  return `${partes[0][0]}${partes[1][0]}`.toUpperCase()
}

export function Configuracion() {
  const sesion = useSesion()
  const avisos = useAvisos()
  const config = useConfiguracion()
  const estadoIa = useEstadoIa()

  const [pestana, setPestana] = useState<PestanaConfig>('negocio')
  const [institucion, setInstitucion] = useState('')
  const [iaGlobal, setIaGlobal] = useState(false)
  const [iaAprendizaje, setIaAprendizaje] = useState(false)
  const [iaRecomendaciones, setIaRecomendaciones] = useState(false)
  const [confianzaMinima, setConfianzaMinima] = useState('')
  const [guardando, setGuardando] = useState(false)
  const [avisarAfectado, setAvisarAfectado] = useState(true)
  const [avisarReportante, setAvisarReportante] = useState(true)
  const [emailActivo, setEmailActivo] = useState(false)
  const [correoDestino, setCorreoDestino] = useState('')
  const [smtpRemitente, setSmtpRemitente] = useState('Mesa de Ayuda TI — OTIC')
  const [smtpHost, setSmtpHost] = useState('')
  const [smtpPuerto, setSmtpPuerto] = useState('587')
  const [smtpUsuario, setSmtpUsuario] = useState('')
  const [smtpPassword, setSmtpPassword] = useState('')
  const [smtpTls, setSmtpTls] = useState(true)
  const [probandoCorreo, setProbandoCorreo] = useState(false)
  const ultimoFormulario = useRef<string | null>(null)
  const formularioActual = useRef('')
  formularioActual.current = JSON.stringify([
    institucion, iaGlobal, iaAprendizaje, iaRecomendaciones, confianzaMinima,
    avisarAfectado, avisarReportante, emailActivo, correoDestino, smtpRemitente,
    smtpHost, smtpPuerto, smtpUsuario, smtpPassword, smtpTls,
  ])

  useEffect(() => {
    document.title = 'Configuración · Mesa de Ayuda TI'
  }, [])

  useEffect(() => {
    if (!config.data) return
    const actual = formularioActual.current
    const notif = config.data.notificaciones
    const nuevo = JSON.stringify([
      config.data.institucion?.nombre ?? '',
      config.data.ia?.global_activa ?? false,
      config.data.ia?.aprendizaje_activo ?? false,
      config.data.ia?.recomendaciones_activas ?? false,
      String(config.data.ia?.confianza_minima ?? ''),
      notif?.avisar_al_afectado ?? true,
      notif?.avisar_al_reportante ?? true,
      notif?.email_activo ?? false,
      notif?.correo_destino ?? '',
      notif?.smtp_remitente_nombre ?? 'Mesa de Ayuda TI — OTIC',
      notif?.smtp_host ?? '',
      String(notif?.smtp_puerto ?? 587),
      notif?.smtp_usuario ?? '',
      '',
      notif?.smtp_tls ?? true,
    ])
    const editando = ultimoFormulario.current !== null && actual !== ultimoFormulario.current
    ultimoFormulario.current = nuevo
    if (editando) return
    setInstitucion(config.data.institucion?.nombre ?? '')
    setIaGlobal(config.data.ia?.global_activa ?? false)
    setIaAprendizaje(config.data.ia?.aprendizaje_activo ?? false)
    setIaRecomendaciones(config.data.ia?.recomendaciones_activas ?? false)
    setConfianzaMinima(String(config.data.ia?.confianza_minima ?? ''))
    setAvisarAfectado(notif?.avisar_al_afectado ?? true)
    setAvisarReportante(notif?.avisar_al_reportante ?? true)
    setEmailActivo(notif?.email_activo ?? false)
    setCorreoDestino(notif?.correo_destino ?? '')
    setSmtpRemitente(notif?.smtp_remitente_nombre ?? 'Mesa de Ayuda TI — OTIC')
    setSmtpHost(notif?.smtp_host ?? '')
    setSmtpPuerto(String(notif?.smtp_puerto ?? 587))
    setSmtpUsuario(notif?.smtp_usuario ?? '')
    setSmtpPassword('')
    setSmtpTls(notif?.smtp_tls ?? true)
  }, [config.data])

  const puedeEditar = sesion.puede('configuracion.editar')

  const guardar = async () => {
    if (!institucion.trim() || !confianzaMinima.trim() || !Number.isFinite(Number(confianzaMinima)) || Number(confianzaMinima) < 0 || Number(confianzaMinima) > 1) {
      avisos.aviso('Revisa el nombre y la confianza mínima: debe ser un número entre 0 y 1.')
      return
    }
    const puertoNum = Number(smtpPuerto || '587')
    if (!Number.isInteger(puertoNum) || puertoNum < 1 || puertoNum > 65535) {
      avisos.aviso('El puerto SMTP debe ser un número entre 1 y 65535.')
      return
    }
    setGuardando(true)
    try {
      await api.editar('/configuracion', {
        negocio: { institucion_nombre: institucion.trim() },
        notificaciones: {
          avisar_al_afectado: avisarAfectado,
          avisar_al_reportante: avisarReportante,
          email_activo: emailActivo,
          correo_destino: correoDestino.trim(),
          smtp_remitente_nombre: smtpRemitente.trim() || 'Mesa de Ayuda TI — OTIC',
          smtp_host: smtpHost.trim(),
          smtp_puerto: puertoNum,
          smtp_usuario: smtpUsuario.trim(),
          smtp_tls: smtpTls,
          ...(smtpPassword.trim() ? { smtp_password: smtpPassword.trim() } : {}),
        },
        ia: {
          global_activa: iaGlobal,
          aprendizaje_activo: iaAprendizaje,
          recomendaciones_activas: iaRecomendaciones,
          ...(confianzaMinima ? { confianza_minima: Number(confianzaMinima) } : {}),
        },
      })
      setSmtpPassword('')
      avisos.exito('Configuración guardada')
      await Promise.all([config.refetch(), estadoIa.refetch()])
    } catch (fallo) {
      avisos.desdeError(fallo)
    } finally {
      setGuardando(false)
    }
  }

  const probarCorreo = async () => {
    setProbandoCorreo(true)
    try {
      const res = await api.crear<{ ok: boolean; destino: string }>('/configuracion/probar-correo', {})
      avisos.exito(`Correo de prueba enviado correctamente a ${res.destino}.`)
    } catch (fallo) {
      avisos.desdeError(fallo)
    } finally {
      setProbandoCorreo(false)
    }
  }

  if (config.isError) {
    return (
      <ErrorState
        mensaje="No pudimos cargar la configuración."
        detalle={config.error instanceof Error ? config.error.message : undefined}
        alReintentar={() => void config.refetch()}
      />
    )
  }

  const diasLaborables = new Set(config.data?.sla?.calendario?.dias_laborables ?? [])
  const horarioTexto = (config.data?.sla?.calendario?.tramos ?? []).map((tramo) => `${tramo.entrada}–${tramo.salida}`).join(' y ') || 'Sin horario configurado'
  const confianzaPct = Number.isFinite(Number(confianzaMinima)) ? Math.round(Math.max(0, Math.min(1, Number(confianzaMinima))) * 100) : null

  return (
    <PantallaFormulario>
      <PageHeader
        titulo="Configuración"
        descripcion="Ajustes generales, ayudas automáticas y accesos del equipo."
        acciones={
          puedeEditar && !['sla', 'permisos', 'sistema'].includes(pestana) ? (
            <Button variante="primario" disabled={!config.data} cargando={guardando} onClick={() => void guardar()} icono={<Save size={16} aria-hidden="true" />}>
              Guardar cambios
            </Button>
          ) : null
        }
      />

      {config.isLoading ? (
        <SkeletonPanel filas={5} />
      ) : (
        <div className="space-y-5">
          {/* ── Pestañas segmentadas limpias con iconos (distribuidas sin espacio vacío) ── */}
          <div
            role="tablist"
            aria-label="Secciones de configuración"
            className="grid grid-cols-2 gap-1.5 rounded-2xl border border-border bg-surface-2/70 p-1.5 sm:grid-cols-3 lg:grid-cols-6"
          >
            {PESTANAS.map(({ id, etiqueta, Icono }) => {
              const activa = pestana === id
              return (
                <button
                  key={id}
                  type="button"
                  role="tab"
                  aria-selected={activa}
                  onClick={() => setPestana(id)}
                  className={`inline-flex items-center justify-center gap-2 rounded-xl px-3 py-2 text-sm font-semibold transition-all ${
                    activa
                      ? 'bg-surface text-primary-strong shadow-xs'
                      : 'text-muted-foreground hover:bg-surface/60 hover:text-foreground'
                  }`}
                >
                  <Icono size={15} className="shrink-0" aria-hidden="true" />
                  <span className="truncate">{etiqueta}</span>
                </button>
              )
            })}
          </div>

          {pestana === 'negocio' ? (
            <Panel titulo="Datos de la institución" descripcion="Aparecen en la pantalla de acceso, reportes y encabezados.">
              <div className="space-y-5">
                <div className="max-w-xl">
                  <Input
                    etiqueta="Nombre de la institución"
                    value={institucion}
                    disabled={!puedeEditar}
                    onChange={(evento) => setInstitucion(evento.target.value)}
                  />
                </div>

                <div className="grid gap-3.5 md:grid-cols-3">
                  <div className="flex items-start gap-3 rounded-xl border border-border bg-surface-2/40 p-3.5">
                    <span className="flex size-9 shrink-0 items-center justify-center rounded-xl bg-blue-100 text-blue-700 dark:bg-blue-900/50 dark:text-blue-300" aria-hidden="true">
                      <Globe size={17} />
                    </span>
                    <div className="min-w-0">
                      <p className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground">Zona horaria</p>
                      <p className="mt-0.5 text-sm font-bold text-foreground">{config.data?.negocio?.zona_horaria ?? 'America/Lima'}</p>
                    </div>
                  </div>

                  <div className="flex items-start gap-3 rounded-xl border border-border bg-surface-2/40 p-3.5">
                    <span className="flex size-9 shrink-0 items-center justify-center rounded-xl bg-indigo-100 text-indigo-700 dark:bg-indigo-900/50 dark:text-indigo-300" aria-hidden="true">
                      <Clock3 size={17} />
                    </span>
                    <div className="min-w-0">
                      <p className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground">Horario institucional</p>
                      <p className="mt-0.5 text-sm font-bold text-foreground">{horarioTexto}</p>
                    </div>
                  </div>

                  <div className="flex items-start gap-3 rounded-xl border border-border bg-surface-2/40 p-3.5">
                    <span className="flex size-9 shrink-0 items-center justify-center rounded-xl bg-teal-100 text-teal-700 dark:bg-teal-900/50 dark:text-teal-300" aria-hidden="true">
                      <Calendar size={17} />
                    </span>
                    <div className="min-w-0 flex-1">
                      <p className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground">Días de atención</p>
                      <div className="mt-1.5 flex flex-wrap gap-1">
                        {DIAS_CORTOS.map((dia, idx) => {
                          const activo = diasLaborables.has(idx)
                          return (
                            <span
                              key={dia}
                              className={`rounded-md px-2 py-0.5 text-[11px] font-bold ${
                                activo
                                  ? 'bg-primary-soft text-primary-strong'
                                  : 'bg-surface text-muted-foreground/60'
                              }`}
                            >
                              {dia}
                            </span>
                          )
                        })}
                      </div>
                    </div>
                  </div>
                </div>

                <p className="text-xs text-muted-foreground">
                  Los horarios particulares y ausencias de cada técnico se gestionan desde la sección <strong>Equipo TI</strong>.
                </p>
              </div>
            </Panel>
          ) : null}

          {pestana === 'ia' ? (
            <Panel
              titulo={
                <span className="flex items-center gap-2">
                  <span className="flex size-7 items-center justify-center rounded-lg bg-gradient-to-br from-indigo-600 to-cyan-500 text-white shadow-xs" aria-hidden="true">
                    <Sparkles size={14} />
                  </span>
                  <span>Ayudas automáticas</span>
                  <EtiquetaIA />
                </span>
              }
              descripcion="Sugerencias de IA para clasificación, asignación, riesgo de SLA y resúmenes. Nunca es un requisito para trabajar."
            >
              <div className="grid items-start gap-5 lg:grid-cols-[minmax(0,1.25fr)_minmax(0,0.85fr)]">
                <div className="space-y-4">
                  {estadoIa.data ? (
                    <div className={`flex items-center gap-3 rounded-xl border px-3.5 py-2.5 text-sm ${
                      estadoIa.data.disponible
                        ? 'border-indigo-200 bg-gradient-to-r from-indigo-50/80 via-cyan-50/40 to-transparent text-indigo-950 dark:border-indigo-800/60 dark:from-indigo-950/50 dark:text-indigo-100'
                        : 'border-amber-200 bg-amber-50/70 text-amber-950 dark:border-amber-800/60 dark:bg-amber-950/35 dark:text-amber-100'
                    }`}>
                      <Sparkles size={16} className="shrink-0 text-indigo-600 dark:text-indigo-300" aria-hidden="true" />
                      <p className="font-medium">{estadoIa.data.disponible ? TEXTOS_IA.disponible : TEXTOS_IA.basica}</p>
                    </div>
                  ) : null}

                  <div className="flex flex-col divide-y divide-border/80 rounded-2xl border border-indigo-200/70 bg-gradient-to-b from-indigo-50/25 to-transparent px-4 dark:border-indigo-900/50 dark:from-indigo-950/20">
                    <div className="py-3.5">
                      <Switch
                        etiqueta="Activar las ayudas automáticas de IA"
                        descripcion="Si se desactiva, nada cambia para el trabajo: solo deja de haber sugerencias de IA."
                        valor={iaGlobal}
                        disabled={!puedeEditar}
                        alCambiar={setIaGlobal}
                      />
                    </div>
                    <div className="py-3.5">
                      <Switch
                        etiqueta="Permitir recomendaciones IA al reportar"
                        descripcion="El portal sugiere una categoría y artículos de ayuda al crear un ticket."
                        valor={iaRecomendaciones}
                        disabled={!puedeEditar || !iaGlobal}
                        alCambiar={setIaRecomendaciones}
                      />
                    </div>
                    <div className="py-3.5">
                      <Switch
                        etiqueta="Aprender de las decisiones del equipo"
                        descripcion="Permite que los modelos de IA usen las confirmaciones del equipo para mejorar futuras sugerencias."
                        valor={iaAprendizaje}
                        disabled={!puedeEditar || !iaGlobal}
                        alCambiar={setIaAprendizaje}
                      />
                    </div>
                    <div className="py-3.5">
                      <label className="flex max-w-xs flex-col gap-1.5">
                        <span className="flex items-center justify-between text-sm font-semibold">
                          <span>Confianza mínima para sugerir</span>
                          {confianzaPct !== null ? (
                            <span className="rounded-full bg-indigo-100 px-2.5 py-0.5 text-xs font-bold text-indigo-700 dark:bg-indigo-900/60 dark:text-indigo-300">
                              {confianzaPct}%
                            </span>
                          ) : null}
                        </span>
                        <input
                          value={confianzaMinima}
                          disabled={!puedeEditar}
                          onChange={(evento) => setConfianzaMinima(evento.target.value)}
                          inputMode="decimal"
                          type="number"
                          min="0"
                          max="1"
                          step="0.05"
                          className="h-[var(--spacing-control)] rounded-[var(--radius-control)] border border-input bg-surface px-3 text-sm"
                        />
                        <span className="text-xs text-muted-foreground">
                          Entre 0 y 1. Por debajo de este umbral la IA no muestra sugerencias.
                        </span>
                      </label>
                    </div>
                  </div>
                </div>

                {/* Tarjeta lateral: Resumen del motor IA local */}
                <aside className="rounded-2xl border border-indigo-200/80 bg-gradient-to-br from-indigo-50/70 via-surface to-cyan-50/40 p-4 dark:border-indigo-900/60 dark:from-indigo-950/35 dark:via-surface dark:to-cyan-950/20">
                  <div className="flex items-center gap-2.5">
                    <span className="flex size-9 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-indigo-600 to-cyan-500 text-white shadow-xs" aria-hidden="true">
                      <BrainCircuit size={18} />
                    </span>
                    <div>
                      <p className="text-sm font-bold text-foreground">Motor de IA local</p>
                      <p className="text-xs text-muted-foreground">6 modelos integrados en tu servidor</p>
                    </div>
                  </div>

                  <ul className="mt-4 space-y-2 text-xs">
                    {[
                      ['Clasificación de tickets', 'SVM (LinearSVC)'],
                      ['Soluciones similares', 'KNN + TF-IDF'],
                      ['Pronóstico de volumen', 'Regresión lineal'],
                      ['Riesgo de falla (90d)', 'Regresión logística'],
                      ['Fallas colectivas', 'DBSCAN'],
                      ['Picos atípicos por oficina', 'Isolation Forest'],
                    ].map(([funcion, modelo]) => (
                      <li key={funcion} className="flex items-center justify-between gap-2 rounded-lg border border-border/70 bg-surface/80 px-3 py-2">
                        <span className="font-medium text-foreground">{funcion}</span>
                        <span className="rounded-full bg-indigo-50 px-2 py-0.5 text-[10.5px] font-bold text-indigo-700 dark:bg-indigo-950/60 dark:text-indigo-300">
                          {modelo}
                        </span>
                      </li>
                    ))}
                  </ul>

                  {sesion.puede('analitica.ver') ? (
                    <Link
                      to="/panel/analisis"
                      className="mt-4 inline-flex w-full items-center justify-center gap-1.5 rounded-xl border border-indigo-200 bg-surface px-3 py-2 text-xs font-bold text-indigo-700 transition-colors hover:bg-indigo-50 dark:border-indigo-800/60 dark:text-indigo-300 dark:hover:bg-indigo-950/50"
                    >
                      Ver avance y entrenamiento en Análisis IA <ArrowRight size={13} aria-hidden="true" />
                    </Link>
                  ) : null}
                </aside>
              </div>
            </Panel>
          ) : null}

          {pestana === 'sla' ? <ConfiguracionSla /> : null}

          {pestana === 'notificaciones' ? (
            <div className="space-y-4">
              <Panel
                titulo="Avisos dentro de la página"
                descripcion="Las personas reciben avisos en la campana de notificaciones y pueden abrir su ticket para ver los cambios."
              >
                <div className="space-y-4">
                  <Nota tono="info">
                    Estas opciones controlan las notificaciones dentro del sistema. El usuario también puede consultar siempre el estado y el historial en <strong>Mis tickets</strong>.
                  </Nota>
                  <div className="grid gap-3 md:grid-cols-2">
                    <div className="rounded-xl border border-border bg-surface-2/40 p-3.5">
                      <Checkbox
                        etiqueta="Avisar al afectado cuando cambia el estado de su ticket"
                        valor={avisarAfectado}
                        disabled={!puedeEditar}
                        alCambiar={setAvisarAfectado}
                      />
                    </div>
                    <div className="rounded-xl border border-border bg-surface-2/40 p-3.5">
                      <Checkbox
                        etiqueta="Avisar a quien reportó, aunque no sea el afectado"
                        valor={avisarReportante}
                        disabled={!puedeEditar}
                        alCambiar={setAvisarReportante}
                      />
                    </div>
                  </div>
                </div>
              </Panel>

              <Panel
                titulo="Correo interno de OTIC (solicitudes de cuenta)"
                descripcion="Recibe por correo las solicitudes enviadas desde el botón «Solicitar cuenta a OTIC» del login. Este correo nunca se muestra en la web pública."
              >
                <div className="space-y-4">
                  <Nota tono="info">
                    Incluso sin configurar SMTP, todas las solicitudes llegan automáticamente a <strong>Usuarios → Solicitudes de cuenta</strong> y a la campana de avisos. Puedes vincular un correo de prueba o de Gmail/Outlook aquí para recibir también copia por email.
                  </Nota>

                  <div className="rounded-xl border border-border bg-surface-2/40 p-3.5">
                    <Checkbox
                      etiqueta="Activar envío automático de correos (SMTP interno)"
                      valor={emailActivo}
                      disabled={!puedeEditar}
                      alCambiar={setEmailActivo}
                    />
                  </div>

                  <div className="grid gap-3.5 sm:grid-cols-2">
                    <Input
                      etiqueta="Correo destino de OTIC"
                      type="email"
                      placeholder="Ej. otic@municasma.gob.pe o tu correo de prueba"
                      ayuda="Aquí llegarán las nuevas solicitudes de cuenta."
                      value={correoDestino}
                      disabled={!puedeEditar}
                      onChange={(e) => setCorreoDestino(e.target.value)}
                    />
                    <Input
                      etiqueta="Nombre visible del remitente"
                      placeholder="Mesa de Ayuda TI — OTIC"
                      ayuda="Nombre que aparece al enviar correos."
                      value={smtpRemitente}
                      disabled={!puedeEditar}
                      onChange={(e) => setSmtpRemitente(e.target.value)}
                    />
                    <Input
                      etiqueta="Servidor SMTP"
                      placeholder="Ej. smtp.gmail.com o smtp.office365.com"
                      value={smtpHost}
                      disabled={!puedeEditar}
                      onChange={(e) => setSmtpHost(e.target.value)}
                    />
                    <div className="grid grid-cols-2 gap-3">
                      <Input
                        etiqueta="Puerto"
                        type="number"
                        placeholder="587"
                        value={smtpPuerto}
                        disabled={!puedeEditar}
                        onChange={(e) => setSmtpPuerto(e.target.value)}
                      />
                      <div className="flex items-end pb-2">
                        <Checkbox
                          etiqueta="Usar TLS"
                          valor={smtpTls}
                          disabled={!puedeEditar}
                          alCambiar={setSmtpTls}
                        />
                      </div>
                    </div>
                    <Input
                      etiqueta="Usuario SMTP (correo emisor)"
                      type="email"
                      placeholder="Ej. tu-correo@gmail.com"
                      value={smtpUsuario}
                      disabled={!puedeEditar}
                      onChange={(e) => setSmtpUsuario(e.target.value)}
                    />
                    <Input
                      etiqueta="Contraseña de aplicación SMTP"
                      type="password"
                      placeholder={
                        config.data?.notificaciones?.smtp_password_configurada
                          ? 'Guardada (déjalo vacío para conservarla)'
                          : 'Contraseña de aplicación (16 caracteres en Gmail)'
                      }
                      value={smtpPassword}
                      disabled={!puedeEditar}
                      onChange={(e) => setSmtpPassword(e.target.value)}
                    />
                  </div>

                  {puedeEditar ? (
                    <div className="flex flex-wrap items-center justify-end gap-2 pt-1">
                      <Button
                        type="button"
                        variante="secundario"
                        cargando={probandoCorreo}
                        onClick={probarCorreo}
                      >
                        Enviar correo de prueba
                      </Button>
                    </div>
                  ) : null}
                </div>
              </Panel>
            </div>
          ) : null}

          {pestana === 'permisos' ? <PermisosPorRol /> : null}

          {pestana === 'sistema' ? (
            <div className="space-y-4">
              <Panel titulo="Información del sistema" descripcion="Estado técnico de solo lectura.">
                <div className="space-y-4">
                  <div className="grid gap-3.5 sm:grid-cols-3">
                    <div className="flex items-start gap-3 rounded-xl border border-border bg-surface-2/40 p-3.5">
                      <span className="flex size-9 shrink-0 items-center justify-center rounded-xl bg-blue-100 text-blue-700 dark:bg-blue-900/50 dark:text-blue-300" aria-hidden="true">
                        <Tag size={17} />
                      </span>
                      <div className="min-w-0">
                        <p className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground">Versión</p>
                        <p className="mt-0.5 text-sm font-bold text-foreground">{config.data?.sistema?.version ?? '—'}</p>
                      </div>
                    </div>
                    <div className="flex items-start gap-3 rounded-xl border border-border bg-surface-2/40 p-3.5">
                      <span className="flex size-9 shrink-0 items-center justify-center rounded-xl bg-emerald-100 text-emerald-700 dark:bg-emerald-900/50 dark:text-emerald-300" aria-hidden="true">
                        <CheckCircle2 size={17} />
                      </span>
                      <div className="min-w-0">
                        <p className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground">Primer arranque</p>
                        <p className="mt-0.5 text-sm font-bold text-foreground">{config.data?.sistema?.primer_arranque_completo ? 'Completado' : 'Pendiente'}</p>
                      </div>
                    </div>
                    <div className="flex items-start gap-3 rounded-xl border border-border bg-surface-2/40 p-3.5">
                      <span className="flex size-9 shrink-0 items-center justify-center rounded-xl bg-amber-100 text-amber-700 dark:bg-amber-900/50 dark:text-amber-300" aria-hidden="true">
                        <Database size={17} />
                      </span>
                      <div className="min-w-0">
                        <p className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground">Datos de demostración</p>
                        <p className="mt-0.5 text-sm font-bold text-foreground">{config.data?.sistema?.datos_demo ? 'Cargados' : 'No cargados'}</p>
                      </div>
                    </div>
                  </div>
                  <Nota tono="aviso">
                    <p>
                      Los datos de demostración se borran con <code>python -m app.scripts.demo eliminar</code>.
                    </p>
                  </Nota>
                </div>
              </Panel>
              <TransferirPrincipalPanel />
            </div>
          ) : null}
        </div>
      )}
    </PantallaFormulario>
  )
}

/**
 * Permisos delegables del equipo TI.
 */
function PermisosPorRol() {
  const [busqueda, setBusqueda] = useState('')
  const [pagina, setPagina] = useState(1)
  const normal = (v: string) => v.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
  const coincide = (...valores: string[]) => normal(valores.join(' ')).includes(normal(busqueda.trim()))
  const matriz = useMatrizPermisos()
  const tecnicos = usePermisosTecnicos()
  const avisos = useAvisos()
  const sesion = useSesion()

  const [pendientes, setPendientes] = useState<Record<string, Record<string, boolean>>>({})
  const [guardando, setGuardando] = useState(false)

  const alternar = (tecnicoId: string, permiso: string) => {
    setPendientes((actual) => {
      const lista = actual[tecnicoId] ?? tecnicos.data?.items.find((ficha) => ficha.usuario_id === tecnicoId)?.permisos ?? {}
      return {
        ...actual,
        [tecnicoId]: { ...lista, [permiso]: !lista[permiso] },
      }
    })
  }

  const guardar = async (tecnicoId: string) => {
    const cambios = { cambios: pendientes[tecnicoId] ?? {} }
    setGuardando(true)
    try {
      await api.reemplazar(`/permisos/tecnicos/${tecnicoId}`, cambios)
      avisos.exito('Permisos actualizados')
      setPendientes((actual) => {
        const copia = { ...actual }
        delete copia[tecnicoId]
        return copia
      })
      await tecnicos.refetch()
    } catch (fallo) {
      avisos.desdeError(fallo)
    } finally {
      setGuardando(false)
    }
  }

  if (matriz.isLoading || tecnicos.isLoading) return <SkeletonPanel filas={4} />
  if (matriz.isError || tecnicos.isError) return <ErrorState mensaje="No pudimos cargar los permisos." alReintentar={() => { void matriz.refetch(); void tecnicos.refetch() }} />

  const grupos = Array.isArray(matriz.data) ? matriz.data : []
  const fichas = tecnicos.data?.items ?? []
  const fichasVisibles = fichas.filter(ficha => coincide(ficha.nombre, ficha.rol) || grupos.some(g => coincide(g.etiqueta) || g.permisos.some(p => coincide(p.etiqueta, p.clave, p.descripcion || ''))))

  const totalPaginas = Math.max(1, Math.ceil(fichasVisibles.length / 2))
  const paginaActual = Math.min(pagina, totalPaginas)

  if (!sesion.puede('permisos.ver')) {
    return (
      <Panel titulo="Permisos por rol">
        <p className="text-sm text-muted-foreground">Necesitas el permiso de administrador para ver esta sección.</p>
      </Panel>
    )
  }

  return (
    <Panel
      titulo="Permisos por rol"
      descripcion="Los permisos amplían funciones del técnico; no cambian su rol. Guarda los cambios de cada persona por separado."
    >
      <div className="mb-4">
        <SearchInput
          etiqueta="Buscar permisos, roles o personas"
          valor={busqueda}
          alCambiar={valor => { setBusqueda(valor); setPagina(1) }}
          placeholder="Buscar por nombre, rol o permiso…"
        />
      </div>
      {fichas.length === 0 ? (
        <p className="text-sm text-muted-foreground">No hay técnicos registrados.</p>
      ) : (
        <ul className="flex flex-col gap-4">
          {!fichasVisibles.length ? <li className="py-4 text-sm text-muted-foreground">No hay permisos, roles o personas que coincidan con la búsqueda.</li> : null}
          {fichasVisibles.slice((paginaActual - 1) * 2, paginaActual * 2).map((ficha) => {
            const yaAsignados = pendientes[ficha.usuario_id] ?? ficha.permisos ?? {}
            const esAdminFicha = ficha.rol === 'administrador'
            const hayCambios = Boolean(pendientes[ficha.usuario_id])
            return (
              <li key={ficha.usuario_id} className="rounded-2xl border border-border bg-surface p-4 shadow-xs">
                <div className="mb-3 flex flex-wrap items-center justify-between gap-2 border-b border-border/80 pb-3">
                  <div className="flex items-center gap-2.5">
                    <span className="flex size-9 shrink-0 items-center justify-center rounded-full bg-primary-soft text-xs font-bold text-primary-strong">
                      {inicialesNombre(ficha.nombre)}
                    </span>
                    <div>
                      <p className="text-sm font-bold text-foreground">{ficha.nombre}</p>
                      <span className={`mt-0.5 inline-block rounded-full border px-2 py-0.2 text-[10.5px] font-semibold capitalize ${
                        esAdminFicha
                          ? 'border-amber-200 bg-amber-50 text-amber-800 dark:border-amber-800/60 dark:bg-amber-950/50 dark:text-amber-300'
                          : 'border-cyan-200 bg-cyan-50 text-cyan-800 dark:border-cyan-800/60 dark:bg-cyan-950/50 dark:text-cyan-300'
                      }`}>
                        {esAdminFicha ? 'Administrador' : 'Técnico TI'}
                      </span>
                    </div>
                  </div>
                  {hayCambios ? (
                    <Button tamano="sm" variante="primario" cargando={guardando} icono={<Save size={14} />} onClick={() => void guardar(ficha.usuario_id)}>
                      Guardar cambios de {ficha.nombre.split(' ')[0]}
                    </Button>
                  ) : null}
                </div>

                <div className="grid gap-3 md:grid-cols-2">
                  {grupos
                    .filter(g => coincide(ficha.nombre, ficha.rol, g.etiqueta) || g.permisos.some(p => coincide(p.etiqueta, p.clave, p.descripcion || '')))
                    .map((grupo) => (
                      <div key={grupo.grupo} className="rounded-xl border border-border/80 bg-surface-2/40 p-3">
                        <p className="mb-2 text-[11px] font-bold uppercase tracking-wider text-muted-foreground">{grupo.etiqueta}</p>
                        <div className="flex flex-col gap-1.5">
                          {grupo.permisos
                            .filter(p => coincide(ficha.nombre, ficha.rol, grupo.etiqueta, p.etiqueta, p.clave, p.descripcion || ''))
                            .map((permiso) => (
                              <label key={permiso.clave} className="flex cursor-pointer items-center gap-2 text-sm">
                                <input
                                  type="checkbox"
                                  checked={Boolean(yaAsignados[permiso.clave])}
                                  disabled={guardando || esAdminFicha || !sesion.esAdmin}
                                  onChange={() => alternar(ficha.usuario_id, permiso.clave)}
                                  className="size-4 accent-primary"
                                />
                                <span title={permiso.descripcion} className="text-foreground">{permiso.etiqueta}</span>
                              </label>
                            ))}
                        </div>
                      </div>
                    ))}
                </div>
              </li>
            )
          })}
        </ul>
      )}
      <div className="mt-4">
        <Paginacion pagina={paginaActual} totalPaginas={totalPaginas} total={fichasVisibles.length} porPagina={2} alCambiar={setPagina} />
      </div>
    </Panel>
  )
}

export { Select, Textarea }
