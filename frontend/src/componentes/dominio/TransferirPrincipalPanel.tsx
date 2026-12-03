import { Crown, ShieldAlert } from 'lucide-react'
import { useState } from 'react'

import { api, ErrorPeticion } from '../../api/cliente'
import { useUsuarios } from '../../api/hooks'
import { useAvisos } from '../../estado/useAvisos'
import { useSesion } from '../../estado/useSesion'
import { Button } from '../base/Button'
import { Checkbox, Input, Select } from '../base/Campo'
import { Nota, Panel } from '../base/Estructura'

export function TransferirPrincipalPanel() {
  const sesion = useSesion()
  const avisos = useAvisos()
  const admins = useUsuarios({ rol: 'administrador', solo_activos: true, por_pagina: 100 })

  const [nuevoAdminId, setNuevoAdminId] = useState('')
  const [passwordActual, setPasswordActual] = useState('')
  const [desactivarAnterior, setDesactivarAnterior] = useState(false)
  const [enviando, setEnviando] = useState(false)
  const [error, setError] = useState<string | null>(null)

  if (!sesion.usuario?.administrador_principal) return null

  const candidatos = (admins.data?.items ?? []).filter(
    (u) => u.id !== sesion.usuario?.id && u.activo !== false && !u.archivado,
  )

  async function transferir(evento: React.FormEvent) {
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
      descripcion="Transfiere el rol de Administrador Principal a otra cuenta de administrador activa sin borrar ni alterar tu historial de auditoría."
    >
      <div className="space-y-4">
        <Nota tono="aviso">
          <div className="flex items-start gap-2">
            <Crown size={16} className="mt-0.5 shrink-0 text-amber-600" aria-hidden="true" />
            <span>
              Crea primero la cuenta individual del nuevo Jefe de OTIC con rol <strong>Administrador</strong> en <strong>Usuarios</strong> y luego transfiérele la titularidad desde aquí. En emergencias sin acceso a la web, el especialista del servidor puede ejecutar <code>python -m app.scripts.relevar_principal --nuevo-correo correo@entidad</code>.
            </span>
          </div>
        </Nota>

        {candidatos.length === 0 ? (
          <Nota tono="info">
            No hay otro administrador activo disponible. Crea primero la nueva cuenta con rol <strong>Administrador</strong> para poder transferir la titularidad.
          </Nota>
        ) : (
          <form onSubmit={transferir} className="space-y-3.5">
            {error ? <Nota tono="peligro">{error}</Nota> : null}

            <div className="grid gap-3.5 sm:grid-cols-2">
              <Select
                etiqueta="Nuevo Administrador Principal"
                value={nuevoAdminId}
                onChange={(e) => setNuevoAdminId(e.target.value)}
              >
                <option value="">Seleccionar administrador activo…</option>
                {candidatos.map((u) => (
                  <option key={u.id} value={u.id}>
                    {u.nombre} ({u.email})
                  </option>
                ))}
              </Select>

              <Input
                etiqueta="Tu contraseña actual (confirmación)"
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
    </Panel>
  )
}
