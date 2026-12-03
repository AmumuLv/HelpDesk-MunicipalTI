import {
  AlertTriangle,
  Building2,
  Check,
  CheckCircle2,
  Copy,
  IdCard,
  KeyRound,
  Mail,
  Phone,
  ShieldAlert,
  ShieldCheck,
  UserPlus,
  XCircle,
} from 'lucide-react'
import { useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'

import { api, ErrorPeticion } from '../../api/cliente'
import { useOficinas, useSolicitudesCuenta, type SolicitudCuentaItem } from '../../api/hooks'
import { fechaHora } from '../../dominio/formato'
import { useAvisos } from '../../estado/useAvisos'
import { cn } from '../../lib/cn'
import { Button } from '../base/Button'
import { Input, Textarea } from '../base/Campo'
import { EmptyState, ErrorState, Nota } from '../base/Estructura'
import { DialogModal } from '../base/Sobreposiciones'
import { SelectorOficinaRico } from './FiltrosRicos'

type RespuestaAprobar = {
  solicitud: SolicitudCuentaItem
  password_temporal: string
  correo_enviado: boolean
}

export function SolicitudesCuentaPanel({ puedeEditar }: { puedeEditar: boolean }) {
  const avisos = useAvisos()
  const qc = useQueryClient()
  const oficinas = useOficinas()
  const [filtroEstado, setFiltroEstado] = useState<'pendiente' | 'aprobada' | 'rechazada' | 'todas'>('pendiente')
  const consulta = useSolicitudesCuenta(filtroEstado === 'todas' ? undefined : filtroEstado)

  const [aprobando, setAprobando] = useState<SolicitudCuentaItem | null>(null)
  const [oficinaId, setOficinaId] = useState('')
  const [cargoEdit, setCargoEdit] = useState('')
  const [passwordManual, setPasswordManual] = useState('')
  const [notificarCorreo, setNotificarCorreo] = useState(true)
  const [guardando, setGuardando] = useState(false)
  const [errorModal, setErrorModal] = useState<string | null>(null)

  const [credencialesCreadas, setCredencialesCreadas] = useState<{
    tipo: 'cuenta_nueva' | 'restablecer_password'
    nombre: string
    email: string
    celular: string
    password: string
    correoEnviado: boolean
  } | null>(null)
  const [copiado, setCopiado] = useState(false)

  const [rechazando, setRechazando] = useState<SolicitudCuentaItem | null>(null)
  const [motivoRechazo, setMotivoRechazo] = useState('')
  const [marcarSpam, setMarcarSpam] = useState(false)

  function abrirAprobar(item: SolicitudCuentaItem) {
    setAprobando(item)
    setOficinaId(item.oficina_id ?? '')
    setCargoEdit(item.cargo ?? '')
    setPasswordManual('')
    setNotificarCorreo(true)
    setErrorModal(null)
  }

  async function confirmarAprobar(evento: React.FormEvent) {
    evento.preventDefault()
    if (!aprobando) return
    setErrorModal(null)
    setGuardando(true)
    try {
      const cuerpo: Record<string, unknown> = {
        notificar_por_correo: notificarCorreo,
      }
      if (aprobando.tipo === 'cuenta_nueva') {
        cuerpo.cargo = cargoEdit.trim() || aprobando.cargo
        cuerpo.oficina_id = oficinaId || null
      }
      if (passwordManual.trim()) cuerpo.password = passwordManual.trim()
      const res = await api.crear<RespuestaAprobar>(`/solicitudes-cuenta/${aprobando.id}/aprobar`, cuerpo)
      setAprobando(null)
      setCredencialesCreadas({
        tipo: aprobando.tipo,
        nombre: aprobando.nombre,
        email: aprobando.email,
        celular: aprobando.celular,
        password: res.password_temporal,
        correoEnviado: res.correo_enviado,
      })
      setCopiado(false)
      avisos.exito(
        aprobando.tipo === 'restablecer_password'
          ? `Contraseña restablecida para ${aprobando.nombre}.`
          : `Cuenta creada para ${aprobando.nombre}.`,
      )
      qc.invalidateQueries({ queryKey: ['solicitudes-cuenta'] })
      qc.invalidateQueries({ queryKey: ['usuarios'] })
    } catch (e) {
      setErrorModal(e instanceof ErrorPeticion ? e.message : 'No se pudo atender la solicitud.')
    } finally {
      setGuardando(false)
    }
  }

  async function confirmarRechazar(evento: React.FormEvent) {
    evento.preventDefault()
    if (!rechazando) return
    setGuardando(true)
    try {
      await api.crear(`/solicitudes-cuenta/${rechazando.id}/rechazar`, {
        motivo: motivoRechazo.trim(),
        es_spam: marcarSpam,
      })
      avisos.info(marcarSpam ? 'Solicitud marcada como spam / datos falsos.' : `Solicitud de ${rechazando.nombre} rechazada.`)
      setRechazando(null)
      setMotivoRechazo('')
      setMarcarSpam(false)
      qc.invalidateQueries({ queryKey: ['solicitudes-cuenta'] })
    } catch (e) {
      avisos.error(e instanceof ErrorPeticion ? e.message : 'No se pudo rechazar la solicitud.')
    } finally {
      setGuardando(false)
    }
  }

  async function copiarCredenciales() {
    if (!credencialesCreadas) return
    const titulo =
      credencialesCreadas.tipo === 'restablecer_password'
        ? `Nueva clave Mesa de Ayuda TI — ${credencialesCreadas.nombre}`
        : `Cuenta Mesa de Ayuda TI — ${credencialesCreadas.nombre}`
    const texto = [
      titulo,
      `Correo: ${credencialesCreadas.email}`,
      `Contraseña temporal: ${credencialesCreadas.password}`,
    ].join('\n')
    try {
      await navigator.clipboard.writeText(texto)
      setCopiado(true)
      avisos.exito('Credenciales copiadas al portapapeles.')
    } catch {
      avisos.error('No se pudo copiar automáticamente.')
    }
  }

  const items = consulta.data?.items ?? []

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label="Filtrar solicitudes por estado">
          {([
            ['pendiente', 'Pendientes'],
            ['aprobada', 'Atendidas'],
            ['rechazada', 'Rechazadas / Spam'],
            ['todas', 'Todas'],
          ] as const).map(([clave, etiqueta]) => (
            <button
              key={clave}
              type="button"
              onClick={() => setFiltroEstado(clave)}
              className={cn(
                'inline-flex cursor-pointer items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-semibold transition-colors',
                filtroEstado === clave
                  ? 'border-primary-strong bg-primary-strong text-primary-foreground'
                  : 'border-border bg-surface text-foreground hover:bg-surface-2',
              )}
            >
              <span>{etiqueta}</span>
              {clave === 'pendiente' && (consulta.data?.pendientes ?? 0) > 0 ? (
                <span className="rounded-full bg-white/20 px-1.5 text-[11px] font-bold">
                  {consulta.data?.pendientes}
                </span>
              ) : null}
            </button>
          ))}
        </div>
        <Button variante="secundario" tamano="sm" onClick={() => consulta.refetch()}>
          Actualizar
        </Button>
      </div>

      {consulta.isError ? (
        <ErrorState
          mensaje="No se pudieron cargar las solicitudes"
          detalle="Revisa tu conexión e intenta nuevamente."
          alReintentar={() => { void consulta.refetch() }}
        />
      ) : !consulta.isLoading && items.length === 0 ? (
        <EmptyState
          titulo={filtroEstado === 'pendiente' ? 'Sin solicitudes pendientes' : 'No hay solicitudes en este estado'}
          descripcion="Cuando un trabajador solicite una cuenta nueva o un cambio de contraseña desde el login, aparecerá aquí para verificación de OTIC."
        />
      ) : (
        <div className="grid gap-3">
          {items.map((item) => {
            const esReset = item.tipo === 'restablecer_password'
            const inv = item.verificacion_inventario
            const cuenta = item.cuenta_existente
            const bloqueadoPorCuenta =
              (esReset && (!cuenta?.existe || cuenta.estado !== 'activa' || Boolean(cuenta.es_principal))) ||
              (!esReset && Boolean(cuenta?.existe))

            return (
              <article
                key={item.id}
                className="rounded-2xl border border-border bg-surface p-4 shadow-xs transition-colors hover:border-primary/30"
              >
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="min-w-0 space-y-1.5">
                    <div className="flex flex-wrap items-center gap-2">
                      <span
                        className={cn(
                          'inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-bold',
                          esReset
                            ? 'bg-violet-100 text-violet-800 dark:bg-violet-950/60 dark:text-violet-200'
                            : 'bg-blue-100 text-blue-800 dark:bg-blue-950/60 dark:text-blue-200',
                        )}
                      >
                        {esReset ? <KeyRound size={11} aria-hidden="true" /> : <UserPlus size={11} aria-hidden="true" />}
                        {esReset ? 'Cambio de contraseña' : 'Cuenta nueva'}
                      </span>
                      <h3 className="text-sm font-bold text-foreground">{item.nombre}</h3>
                      <span
                        className={cn(
                          'rounded-full px-2 py-0.5 text-[11px] font-semibold',
                          item.estado === 'pendiente' && 'bg-warning-soft text-warning-strong',
                          item.estado === 'aprobada' && 'bg-success-soft text-success-strong',
                          item.estado === 'rechazada' && 'bg-destructive-soft text-destructive-strong',
                        )}
                      >
                        {item.estado === 'pendiente'
                          ? 'Pendiente'
                          : item.estado === 'aprobada'
                            ? esReset ? 'Clave restablecida' : 'Cuenta creada'
                            : item.es_spam ? 'Spam / Datos falsos' : 'Rechazada'}
                      </span>
                      {inv?.encontrado ? (
                        <span className="inline-flex items-center gap-1 rounded-full bg-emerald-100 px-2 py-0.5 text-[11px] font-bold text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-200">
                          <ShieldCheck size={12} aria-hidden="true" />
                          Encontrado en inventario ({inv.equipos} {inv.equipos === 1 ? 'equipo' : 'equipos'}
                          {inv.oficinas.length ? ` · ${inv.oficinas[0]}` : ''})
                        </span>
                      ) : null}
                      {item.correo_enviado ? (
                        <span className="inline-flex items-center gap-1 rounded-full bg-info-soft px-2 py-0.5 text-[11px] font-medium text-info-strong">
                          <Mail size={11} aria-hidden="true" /> Aviso por correo
                        </span>
                      ) : null}
                    </div>

                    <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted-foreground">
                      <strong className="text-foreground">{item.email}</strong>
                      {item.dni ? (
                        <span className="inline-flex items-center gap-1 font-mono text-foreground">
                          <IdCard size={12} className="text-primary-strong" aria-hidden="true" />
                          DNI: {item.dni}
                        </span>
                      ) : null}
                      {item.celular ? (
                        <span className="inline-flex items-center gap-1 font-mono text-foreground">
                          <Phone size={12} className="text-emerald-600" aria-hidden="true" />
                          Cel: {item.celular}
                        </span>
                      ) : null}
                    </div>

                    <p className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
                      {item.cargo ? <span>{item.cargo}</span> : null}
                      {item.empresa ? <><span>·</span><span>{item.empresa}</span></> : null}
                      <span className="inline-flex items-center gap-1">
                        <Building2 size={12} aria-hidden="true" />
                        {item.oficina_nombre || 'Oficina no especificada'}
                      </span>
                      <span>·</span>
                      <span>{fechaHora(item.creado_en)}</span>
                    </p>

                    {item.estado === 'pendiente' && cuenta?.existe ? (
                      <div
                        className={cn(
                          'inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1 text-xs font-medium',
                          cuenta.estado === 'activa'
                            ? esReset && !cuenta.es_principal
                              ? 'bg-info-soft text-info-strong'
                              : 'bg-warning-soft text-warning-strong'
                            : 'bg-destructive-soft text-destructive-strong',
                        )}
                      >
                        <AlertTriangle size={13} className="shrink-0" aria-hidden="true" />
                        {cuenta.es_principal
                          ? 'Corresponde al Administrador Principal (protegido contra restablecimiento público).'
                          : cuenta.estado === 'archivada' || cuenta.estado === 'desactivada'
                            ? `Cuenta ${cuenta.estado} (${cuenta.nombre}). Respeta el flujo de baja: crea una cuenta nueva con otro correo o verifica antes de reactivar.`
                            : esReset
                              ? `Cuenta activa verificada: ${cuenta.nombre} (${cuenta.oficina_nombre || 'Sin oficina'}).`
                              : `Ya existe una cuenta activa con este correo (${cuenta.nombre}).`}
                      </div>
                    ) : item.estado === 'pendiente' && esReset ? (
                      <div className="inline-flex items-center gap-1.5 rounded-lg bg-warning-soft px-2.5 py-1 text-xs font-medium text-warning-strong">
                        <AlertTriangle size={13} className="shrink-0" aria-hidden="true" />
                        No existe ninguna cuenta registrada con este correo.
                      </div>
                    ) : null}

                    {item.observacion ? (
                      <p className="mt-1 rounded-lg bg-surface-2 px-2.5 py-1.5 text-xs text-foreground">
                        {item.observacion}
                      </p>
                    ) : null}

                    {item.estado !== 'pendiente' && item.atendido_por_nombre ? (
                      <p className="text-[11px] text-muted-foreground">
                        Atendido por <strong>{item.atendido_por_nombre}</strong>
                        {item.motivo_rechazo ? ` · Motivo: ${item.motivo_rechazo}` : ''}
                      </p>
                    ) : null}
                  </div>

                  {item.estado === 'pendiente' && puedeEditar ? (
                    <div className="flex shrink-0 flex-wrap items-center gap-2">
                      <Button
                        variante="primario"
                        tamano="sm"
                        disabled={bloqueadoPorCuenta}
                        icono={esReset ? <KeyRound size={14} aria-hidden="true" /> : <UserPlus size={14} aria-hidden="true" />}
                        onClick={() => abrirAprobar(item)}
                      >
                        {esReset ? 'Restablecer clave' : 'Crear cuenta'}
                      </Button>
                      <Button
                        variante="secundario"
                        tamano="sm"
                        icono={<XCircle size={14} aria-hidden="true" />}
                        onClick={() => {
                          setRechazando(item)
                          setMotivoRechazo('')
                          setMarcarSpam(false)
                        }}
                      >
                        Rechazar
                      </Button>
                    </div>
                  ) : null}
                </div>
              </article>
            )
          })}
        </div>
      )}

      {/* Modal aprobar / crear cuenta o restablecer clave */}
      <DialogModal
        abierto={Boolean(aprobando)}
        alCerrar={() => setAprobando(null)}
        titulo={aprobando?.tipo === 'restablecer_password' ? 'Restablecer contraseña desde solicitud' : 'Crear cuenta desde solicitud'}
        descripcion={aprobando ? `${aprobando.nombre} (${aprobando.email})` : ''}
        tamano="md"
      >
        {aprobando ? (
          <form onSubmit={confirmarAprobar} className="space-y-3.5">
            {errorModal ? <Nota tono="peligro">{errorModal}</Nota> : null}
            <div className="space-y-1 rounded-xl border border-border bg-surface-2/60 p-3 text-xs">
              <p><strong>Nombre:</strong> {aprobando.nombre}</p>
              <p><strong>DNI (solo verificación):</strong> {aprobando.dni || '—'} · <strong>Celular:</strong> {aprobando.celular || '—'}</p>
              <p><strong>Correo:</strong> {aprobando.email}</p>
              {aprobando.empresa ? <p><strong>Empresa:</strong> {aprobando.empresa}</p> : null}
              {aprobando.oficina_nombre ? <p><strong>Oficina indicada:</strong> {aprobando.oficina_nombre}</p> : null}
            </div>

            {aprobando.tipo === 'cuenta_nueva' ? (
              <>
                <Input
                  etiqueta="Cargo"
                  value={cargoEdit}
                  onChange={(e) => setCargoEdit(e.target.value)}
                />
                <SelectorOficinaRico
                  etiqueta="Oficina asignada"
                  valor={oficinaId}
                  alCambiar={setOficinaId}
                  oficinas={oficinas.data?.items ?? []}
                />
              </>
            ) : (
              <Nota tono="info">
                Al restablecer la contraseña se cerrarán automáticamente todas las sesiones abiertas anteriormente en esa cuenta.
              </Nota>
            )}

            <Input
              etiqueta="Contraseña temporal (opcional)"
              placeholder="Déjalo vacío para generar una clave segura automáticamente"
              value={passwordManual}
              onChange={(e) => setPasswordManual(e.target.value)}
            />

            <label className="flex items-center gap-2 text-xs text-foreground">
              <input
                type="checkbox"
                checked={notificarCorreo}
                onChange={(e) => setNotificarCorreo(e.target.checked)}
                className="size-4 rounded border-border"
              />
              <span>Enviar credenciales al correo del trabajador si el SMTP interno está activo</span>
            </label>

            <div className="flex justify-end gap-2 pt-2">
              <Button type="button" variante="secundario" onClick={() => setAprobando(null)} disabled={guardando}>
                Cancelar
              </Button>
              <Button
                type="submit"
                variante="primario"
                cargando={guardando}
                icono={aprobando.tipo === 'restablecer_password' ? <KeyRound size={15} aria-hidden="true" /> : <UserPlus size={15} aria-hidden="true" />}
              >
                {aprobando.tipo === 'restablecer_password' ? 'Confirmar restablecimiento' : 'Confirmar y crear cuenta'}
              </Button>
            </div>
          </form>
        ) : null}
      </DialogModal>

      {/* Modal credenciales listas */}
      <DialogModal
        abierto={Boolean(credencialesCreadas)}
        alCerrar={() => setCredencialesCreadas(null)}
        titulo={credencialesCreadas?.tipo === 'restablecer_password' ? 'Contraseña restablecida' : 'Cuenta creada correctamente'}
        tamano="sm"
      >
        {credencialesCreadas ? (
          <div className="space-y-4">
            <Nota tono="exito">
              <div className="flex items-start gap-2">
                <CheckCircle2 size={16} className="mt-0.5 shrink-0" aria-hidden="true" />
                <span>
                  {credencialesCreadas.tipo === 'restablecer_password' ? 'Nueva clave generada para ' : 'Cuenta creada para '}
                  <strong>{credencialesCreadas.nombre}</strong>.
                  {credencialesCreadas.correoEnviado
                    ? ' También se envió por correo.'
                    : ` Copia las credenciales y envíaselas a su celular (${credencialesCreadas.celular || 'registrado'}).`}
                </span>
              </div>
            </Nota>
            <div className="space-y-1 rounded-xl border border-border bg-surface-2 p-3 font-mono text-xs">
              <p><span className="text-muted-foreground">Correo:</span> <strong>{credencialesCreadas.email}</strong></p>
              <p><span className="text-muted-foreground">Clave:</span> <strong>{credencialesCreadas.password}</strong></p>
              {credencialesCreadas.celular ? <p><span className="text-muted-foreground">Celular:</span> <strong>{credencialesCreadas.celular}</strong></p> : null}
            </div>
            <div className="flex justify-end gap-2">
              <Button
                variante="secundario"
                icono={copiado ? <Check size={14} aria-hidden="true" /> : <Copy size={14} aria-hidden="true" />}
                onClick={copiarCredenciales}
              >
                {copiado ? 'Copiado' : 'Copiar credenciales'}
              </Button>
              <Button variante="primario" onClick={() => setCredencialesCreadas(null)}>
                Listo
              </Button>
            </div>
          </div>
        ) : null}
      </DialogModal>

      {/* Modal rechazar / spam */}
      <DialogModal
        abierto={Boolean(rechazando)}
        alCerrar={() => setRechazando(null)}
        titulo="Rechazar solicitud"
        descripcion={rechazando ? `${rechazando.nombre} (${rechazando.email})` : ''}
        tamano="sm"
      >
        <form onSubmit={confirmarRechazar} className="space-y-3.5">
          <label className="flex items-center gap-2 rounded-xl border border-destructive/30 bg-destructive-soft/40 p-2.5 text-xs font-medium text-foreground">
            <input
              type="checkbox"
              checked={marcarSpam}
              onChange={(e) => setMarcarSpam(e.target.checked)}
              className="size-4 rounded border-border"
            />
            <ShieldAlert size={15} className="shrink-0 text-destructive-strong" aria-hidden="true" />
            <span>Marcar como spam o datos falsos</span>
          </label>
          <Textarea
            etiqueta="Motivo (opcional)"
            filas={3}
            placeholder="Ej. DNI o datos no coinciden con personal de la municipalidad"
            value={motivoRechazo}
            onChange={(e) => setMotivoRechazo(e.target.value)}
          />
          <div className="flex justify-end gap-2">
            <Button type="button" variante="secundario" onClick={() => setRechazando(null)} disabled={guardando}>
              Cancelar
            </Button>
            <Button type="submit" variante="destructivo" cargando={guardando}>
              {marcarSpam ? 'Marcar como spam' : 'Rechazar solicitud'}
            </Button>
          </div>
        </form>
      </DialogModal>
    </div>
  )
}
