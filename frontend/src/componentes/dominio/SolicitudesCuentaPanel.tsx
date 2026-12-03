import { Building2, Check, CheckCircle2, Copy, Mail, UserPlus, XCircle } from 'lucide-react'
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

type SolicitudCuenta = SolicitudCuentaItem

type RespuestaAprobar = {
  solicitud: SolicitudCuenta
  password_temporal: string
  correo_enviado: boolean
}

export function SolicitudesCuentaPanel({ puedeEditar }: { puedeEditar: boolean }) {
  const avisos = useAvisos()
  const qc = useQueryClient()
  const oficinas = useOficinas()
  const [filtroEstado, setFiltroEstado] = useState<'pendiente' | 'aprobada' | 'rechazada' | 'todas'>('pendiente')
  const consulta = useSolicitudesCuenta(filtroEstado === 'todas' ? undefined : filtroEstado)

  const [aprobando, setAprobando] = useState<SolicitudCuenta | null>(null)
  const [oficinaId, setOficinaId] = useState('')
  const [cargoEdit, setCargoEdit] = useState('')
  const [passwordManual, setPasswordManual] = useState('')
  const [notificarCorreo, setNotificarCorreo] = useState(true)
  const [guardando, setGuardando] = useState(false)
  const [errorModal, setErrorModal] = useState<string | null>(null)

  const [credencialesCreadas, setCredencialesCreadas] = useState<{
    nombre: string
    email: string
    password: string
    correoEnviado: boolean
  } | null>(null)
  const [copiado, setCopiado] = useState(false)

  const [rechazando, setRechazando] = useState<SolicitudCuenta | null>(null)
  const [motivoRechazo, setMotivoRechazo] = useState('')

  function abrirAprobar(item: SolicitudCuenta) {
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
        cargo: cargoEdit.trim() || aprobando.cargo,
        oficina_id: oficinaId || null,
        notificar_por_correo: notificarCorreo,
      }
      if (passwordManual.trim()) cuerpo.password = passwordManual.trim()
      const res = await api.crear<RespuestaAprobar>(`/solicitudes-cuenta/${aprobando.id}/aprobar`, cuerpo)
      setAprobando(null)
      setCredencialesCreadas({
        nombre: aprobando.nombre,
        email: aprobando.email,
        password: res.password_temporal,
        correoEnviado: res.correo_enviado,
      })
      setCopiado(false)
      avisos.exito(`Cuenta creada para ${aprobando.nombre}.`)
      qc.invalidateQueries({ queryKey: ['solicitudes-cuenta'] })
      qc.invalidateQueries({ queryKey: ['usuarios'] })
    } catch (e) {
      setErrorModal(e instanceof ErrorPeticion ? e.message : 'No se pudo crear la cuenta.')
    } finally {
      setGuardando(false)
    }
  }

  async function confirmarRechazar(evento: React.FormEvent) {
    evento.preventDefault()
    if (!rechazando) return
    setGuardando(true)
    try {
      await api.crear(`/solicitudes-cuenta/${rechazando.id}/rechazar`, { motivo: motivoRechazo.trim() })
      avisos.info(`Solicitud de ${rechazando.nombre} rechazada.`)
      setRechazando(null)
      setMotivoRechazo('')
      qc.invalidateQueries({ queryKey: ['solicitudes-cuenta'] })
    } catch (e) {
      avisos.error(e instanceof ErrorPeticion ? e.message : 'No se pudo rechazar la solicitud.')
    } finally {
      setGuardando(false)
    }
  }

  async function copiarCredenciales() {
    if (!credencialesCreadas) return
    const texto = [
      `Cuenta Mesa de Ayuda TI — ${credencialesCreadas.nombre}`,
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
            ['aprobada', 'Aprobadas'],
            ['rechazada', 'Rechazadas'],
            ['todas', 'Todas'],
          ] as const).map(([clave, etiqueta]) => (
            <button
              key={clave}
              type="button"
              onClick={() => setFiltroEstado(clave)}
              className={cn(
                'inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-semibold transition-colors',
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
          mensaje="No se pudieron cargar las solicitudes de cuenta"
          detalle="Revisa tu conexión e intenta nuevamente."
          alReintentar={() => { void consulta.refetch() }}
        />
      ) : !consulta.isLoading && items.length === 0 ? (
        <EmptyState
          titulo={filtroEstado === 'pendiente' ? 'Sin solicitudes pendientes' : 'No hay solicitudes en este estado'}
          descripcion="Cuando un trabajador nuevo solicite su cuenta desde la pantalla de acceso, aparecerá aquí para crearla con un clic."
        />
      ) : (
        <div className="grid gap-3">
          {items.map((item) => (
            <article
              key={item.id}
              className="rounded-2xl border border-border bg-surface p-4 shadow-xs transition-colors hover:border-primary/30"
            >
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="min-w-0 space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <h3 className="text-sm font-bold text-foreground">{item.nombre}</h3>
                    <span
                      className={cn(
                        'rounded-full px-2 py-0.5 text-[11px] font-semibold',
                        item.estado === 'pendiente' && 'bg-warning-soft text-warning-strong',
                        item.estado === 'aprobada' && 'bg-success-soft text-success-strong',
                        item.estado === 'rechazada' && 'bg-destructive-soft text-destructive-strong',
                      )}
                    >
                      {item.estado === 'pendiente' ? 'Pendiente' : item.estado === 'aprobada' ? 'Cuenta creada' : 'Rechazada'}
                    </span>
                    {item.correo_enviado ? (
                      <span className="inline-flex items-center gap-1 rounded-full bg-info-soft px-2 py-0.5 text-[11px] font-medium text-info-strong">
                        <Mail size={11} aria-hidden="true" /> Aviso enviado por correo
                      </span>
                    ) : null}
                  </div>
                  <p className="text-xs text-muted-foreground">
                    <strong className="text-foreground">{item.email}</strong> · {item.cargo} · {item.empresa}
                  </p>
                  <p className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
                    <span className="inline-flex items-center gap-1">
                      <Building2 size={12} aria-hidden="true" />
                      {item.oficina_nombre || 'Oficina no especificada'}
                    </span>
                    <span>·</span>
                    <span>Solicitado el {fechaHora(item.creado_en)}</span>
                  </p>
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
                      icono={<UserPlus size={14} aria-hidden="true" />}
                      onClick={() => abrirAprobar(item)}
                    >
                      Crear cuenta
                    </Button>
                    <Button
                      variante="secundario"
                      tamano="sm"
                      icono={<XCircle size={14} aria-hidden="true" />}
                      onClick={() => {
                        setRechazando(item)
                        setMotivoRechazo('')
                      }}
                    >
                      Rechazar
                    </Button>
                  </div>
                ) : null}
              </div>
            </article>
          ))}
        </div>
      )}

      {/* Modal aprobar / crear cuenta */}
      <DialogModal
        abierto={Boolean(aprobando)}
        alCerrar={() => setAprobando(null)}
        titulo="Crear cuenta desde solicitud"
        descripcion={aprobando ? `${aprobando.nombre} (${aprobando.email})` : ''}
        tamano="md"
      >
        {aprobando ? (
          <form onSubmit={confirmarAprobar} className="space-y-3.5">
            {errorModal ? <Nota tono="peligro">{errorModal}</Nota> : null}
            <div className="rounded-xl border border-border bg-surface-2/60 p-3 text-xs space-y-1">
              <p><strong>Nombre:</strong> {aprobando.nombre}</p>
              <p><strong>Correo:</strong> {aprobando.email}</p>
              <p><strong>Empresa:</strong> {aprobando.empresa}</p>
              {aprobando.oficina_nombre ? <p><strong>Oficina indicada:</strong> {aprobando.oficina_nombre}</p> : null}
            </div>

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
              <Button type="submit" variante="primario" cargando={guardando} icono={<UserPlus size={15} aria-hidden="true" />}>
                Confirmar y crear cuenta
              </Button>
            </div>
          </form>
        ) : null}
      </DialogModal>

      {/* Modal credenciales listas */}
      <DialogModal
        abierto={Boolean(credencialesCreadas)}
        alCerrar={() => setCredencialesCreadas(null)}
        titulo="Cuenta creada correctamente"
        tamano="sm"
      >
        {credencialesCreadas ? (
          <div className="space-y-4">
            <Nota tono="exito">
              <div className="flex items-start gap-2">
                <CheckCircle2 size={16} className="mt-0.5 shrink-0" aria-hidden="true" />
                <span>
                  Se creó la cuenta de <strong>{credencialesCreadas.nombre}</strong>.
                  {credencialesCreadas.correoEnviado
                    ? ' También se enviaron sus credenciales por correo.'
                    : ' Copia las credenciales para entregárselas por WhatsApp o correo.'}
                </span>
              </div>
            </Nota>
            <div className="rounded-xl border border-border bg-surface-2 p-3 font-mono text-xs space-y-1">
              <p><span className="text-muted-foreground">Correo:</span> <strong>{credencialesCreadas.email}</strong></p>
              <p><span className="text-muted-foreground">Clave:</span> <strong>{credencialesCreadas.password}</strong></p>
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

      {/* Modal rechazar */}
      <DialogModal
        abierto={Boolean(rechazando)}
        alCerrar={() => setRechazando(null)}
        titulo="Rechazar solicitud de cuenta"
        descripcion={rechazando ? `${rechazando.nombre} (${rechazando.email})` : ''}
        tamano="sm"
      >
        <form onSubmit={confirmarRechazar} className="space-y-3.5">
          <Textarea
            etiqueta="Motivo (opcional)"
            filas={3}
            placeholder="Ej. Persona no pertenece a la entidad o solicitud duplicada"
            value={motivoRechazo}
            onChange={(e) => setMotivoRechazo(e.target.value)}
          />
          <div className="flex justify-end gap-2">
            <Button type="button" variante="secundario" onClick={() => setRechazando(null)} disabled={guardando}>
              Cancelar
            </Button>
            <Button type="submit" variante="destructivo" cargando={guardando}>
              Rechazar solicitud
            </Button>
          </div>
        </form>
      </DialogModal>
    </div>
  )
}
