import { Crown, ShieldAlert, Terminal } from 'lucide-react'
import { useState } from 'react'

import { api, ErrorPeticion } from '../../api/cliente'
import { useUsuarios } from '../../api/hooks'
import { useAvisos } from '../../estado/useAvisos'
import { useSesion } from '../../estado/useSesion'
import { Button } from '../base/Button'
import { Checkbox, Input, Select } from '../base/Campo'
import { Nota, Panel } from '../base/Estructura'
import { ConfirmDialog } from '../base/Sobreposiciones'

export function TransferirPrincipalPanel() {
  const sesion = useSesion()
  const avisos = useAvisos()
  const admins = useUsuarios({ rol: 'administrador', solo_activos: true, por_pagina: 100 })

  const [nuevoAdminId, setNuevoAdminId] = useState('')
  const [passwordActual, setPasswordActual] = useState('')
  const [desactivarAnterior, setDesactivarAnterior] = useState(false)
  const [confirmarAbierto, setConfirmarAbierto] = useState(false)
  const [enviando, setEnviando] = useState(false)
  const [error, setError] = useState<string | null>(null)

  if (!sesion.usuario?.administrador_principal) return null

  const candidatos = (admins.data?.items ?? []).filter(
    (u) => u.id !== sesion.usuario?.id && u.activo !== false && !u.archivado,
  )
  const elegido = candidatos.find((u) => u.id === nuevoAdminId)

  function solicitarConfirmacion(evento: React.FormEvent) {
    evento.preventDefault()
    setError(null)
    if (!nuevoAdminId) {
      setError('Selecciona la cuenta del nuevo Administrador Principal.')
      return
    }
    if (!passwordActual) {
      setError('Ingresa tu contraseña actual para confirmar la transferencia.')
      return
    }
    setConfirmarAbierto(true)
  }

  async function ejecutarTransferencia() {
    setConfirmarAbierto(false)
    setError(null)
    setEnviando(true)
    try {
      await api.crear('/usuarios/transferir-principal', {
        nuevo_admin_id: nuevoAdminId,
        password_actual: passwordActual,
        desactivar_anterior: desactivarAnterior,
      })
      avisos.exito('Titularidad de Administrador Principal transferida correctamente.')
      setNuevoAdminId('')
      setPasswordActual('')
      if (desactivarAnterior) {
        await sesion.salir()
      } else {
        window.location.reload()
      }
    } catch (e) {
      setError(e instanceof ErrorPeticion ? e.message : 'No se pudo transferir la titularidad.')
    } finally {
      setEnviando(false)
    }
  }

  return (
    <Panel
      titulo="Titularidad de Administrador Principal (relevo de cargo)"
      descripcion="Cede el cargo de Administrador Principal a otra cuenta de administrador activa manteniendo intacta tu auditoría."
    >
      <div className="space-y-4">
        <div className="grid gap-3 md:grid-cols-2">
          <div className="rounded-xl border border-amber-500/30 bg-amber-50/70 p-3.5 text-xs dark:border-amber-400/25 dark:bg-amber-950/30">
            <p className="mb-2 flex items-center gap-1.5 font-bold text-amber-900 dark:text-amber-200">
              <Crown size={15} aria-hidden="true" />
              Relevo ordenado (desde la web)
            </p>
            <ol className="list-decimal space-y-1 pl-4 leading-relaxed text-amber-950/90 dark:text-amber-100/90">
              <li>
                Crea primero la cuenta individual del nuevo Jefe de OTIC con rol <strong>Administrador</strong> en{' '}
                <strong>Usuarios</strong>.
              </li>
              <li>Selecciónala en el formulario de abajo y confirma con tu contraseña actual.</li>
            </ol>
          </div>

          <div className="rounded-xl border border-border bg-surface-2/60 p-3.5 text-xs">
            <p className="mb-2 flex items-center gap-1.5 font-bold text-foreground">
              <Terminal size={14} className="text-primary-strong" aria-hidden="true" />
              Relevo de emergencia (sin acceso a la web)
            </p>
            <p className="mb-2 leading-relaxed text-muted-foreground">
              Si el titular anterior salió sin entregar su clave, el especialista del servidor puede ejecutar:
            </p>
            <code className="block overflow-x-auto rounded-lg border border-border bg-surface px-2.5 py-2 font-mono text-[11px] text-foreground">
              docker compose exec api python -m app.scripts.relevar_principal --nuevo-correo correo@entidad
            </code>
          </div>
        </div>

        {candidatos.length === 0 ? (
          <Nota tono="info">
            No hay otro administrador activo disponible. Crea primero la nueva cuenta con rol <strong>Administrador</strong> para poder transferir la titularidad.
          </Nota>
        ) : (
          <form onSubmit={solicitarConfirmacion} className="space-y-3.5">
            {error ? <Nota tono="peligro">{error}</Nota> : null}

            <div className="grid gap-3.5 sm:grid-cols-2">
              <Select
                etiqueta="Nuevo Administrador Principal"
                requerido
                placeholder="Seleccionar administrador activo…"
                opciones={candidatos.map((u) => ({ valor: u.id, etiqueta: `${u.nombre} (${u.email})` }))}
                value={nuevoAdminId}
                onChange={(e) => setNuevoAdminId(e.target.value)}
              />

              <Input
                etiqueta="Tu contraseña actual (confirmación)"
                requerido
                type="password"
                placeholder="Confirma con tu clave actual"
                value={passwordActual}
                onChange={(e) => setPasswordActual(e.target.value)}
                autoComplete="current-password"
              />
            </div>

            <div className="rounded-xl border border-border bg-surface-2/40 p-3">
              <Checkbox
                etiqueta="Desactivar mi cuenta actual al transferir (cierra mi sesión y conserva mi historial)"
                valor={desactivarAnterior}
                alCambiar={setDesactivarAnterior}
              />
            </div>

            <div className="flex justify-end">
              <Button
                type="submit"
                variante="destructivo"
                cargando={enviando}
                icono={<ShieldAlert size={15} aria-hidden="true" />}
              >
                Transferir titularidad principal
              </Button>
            </div>
          </form>
        )}
      </div>

      <ConfirmDialog
        abierto={confirmarAbierto}
        alCerrar={() => setConfirmarAbierto(false)}
        alConfirmar={() => { void ejecutarTransferencia() }}
        titulo="¿Estás seguro de transferir la titularidad principal?"
        mensaje={
          elegido
            ? `La cuenta de ${elegido.nombre} (${elegido.email}) pasará a ser el nuevo Administrador Principal.${
                desactivarAnterior
                  ? ' Tu cuenta actual se desactivará y tu sesión se cerrará inmediatamente.'
                  : ' Tu cuenta actual quedará como administrador secundario.'
              } Esta acción queda registrada en Auditoría.`
            : 'Esta acción transferirá el control de Administrador Principal y quedará registrada en Auditoría.'
        }
        textoConfirmar="Sí, transferir titularidad"
        peligro
      />
    </Panel>
  )
}
