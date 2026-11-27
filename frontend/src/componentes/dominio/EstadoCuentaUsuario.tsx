import { useState } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { Link } from 'react-router-dom'
import { numero } from '../../dominio/formato'
import { api } from '../../api/cliente'
import { useAvisos } from '../../estado/useAvisos'
import { Button } from '../base/Button'
import { ConfirmDialog } from '../base/Sobreposiciones'
import { Nota } from '../base/Estructura'
import { EtiquetaEstadoActivo } from './EtiquetaActivo'

export function ImpactoBajaCuenta({ usuarioId, equipos, asignados }: { usuarioId: string; equipos: number; asignados: number }) {
  return <span className="block space-y-2">
    <span className="block">{numero(equipos)} equipos registrados a su nombre · {numero(asignados)} tickets abiertos asignados.</span>
    {asignados > 0 ? <Link className="block font-semibold text-warning-strong underline"
      to={`/panel/tickets?vista=todos_estados&solo_abiertos=1&tecnico_id=${usuarioId}`}>Reasignar sus tickets antes de desactivar</Link> : null}
  </span>
}

export function EstadoCuentaUsuario({ usuarioId, nombre, activo, archivado = false, propia, equipos, asignados }: {
  usuarioId: string; nombre: string; activo: boolean; archivado?: boolean; propia: boolean; equipos: number; asignados: number
}) {
  const invalidar = useQueryClient()
  const avisos = useAvisos()
  const [confirmando, setConfirmando] = useState(false)
  const [guardando, setGuardando] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const estaActiva = activo && !archivado
  const cambiar = async () => {
    if (guardando || propia) return
    setGuardando(true)
    setError(null)
    try {
      await api.editar(`/usuarios/${usuarioId}`, { activo: !estaActiva })
      await Promise.all([
        invalidar.invalidateQueries({ queryKey: ['usuario', usuarioId] }),
        invalidar.invalidateQueries({ queryKey: ['usuarios'] }),
        invalidar.invalidateQueries({ queryKey: ['equipo-ti'] }),
      ])
      setConfirmando(false)
      avisos.exito(estaActiva ? 'Cuenta desactivada' : 'Cuenta reactivada')
    } catch (fallo) {
      setError(fallo instanceof Error ? fallo.message : 'No se pudo cambiar el estado.')
      setConfirmando(false)
    } finally {
      setGuardando(false)
    }
  }
  return (
    <div className="flex flex-col gap-3">
      <div className="self-start"><EtiquetaEstadoActivo activo={activo} archivado={archivado} cuenta /></div>
      <p className="text-sm text-muted-foreground">{propia ? 'Esta es tu cuenta. Puedes editar tus datos; no puedes desactivarla desde aquí.' : estaActiva ? 'Desactivar impide iniciar sesión y conserva los tickets, equipos e historial.' : 'Reactivar devuelve el acceso y conserva los tickets, equipos e historial.'}</p>
      {error ? <Nota tono="peligro" titulo="No se pudo cambiar el estado">{error}</Nota> : null}
      {!propia ? <Button className="self-start" variante={estaActiva ? 'destructivo' : 'exito'} disabled={guardando} onClick={() => setConfirmando(true)}>{estaActiva ? 'Desactivar cuenta' : 'Reactivar cuenta'}</Button> : null}
      <ConfirmDialog abierto={confirmando} alCerrar={() => { if (!guardando) setConfirmando(false) }}
        alConfirmar={() => void cambiar()} titulo={estaActiva ? 'Desactivar cuenta' : 'Reactivar cuenta'}
        mensaje={estaActiva ? <span className="block space-y-2">
          <span className="block">{nombre} dejará de poder iniciar sesión. Se conservan su historial e inventario.</span>
          <ImpactoBajaCuenta usuarioId={usuarioId} equipos={equipos} asignados={asignados} />
        </span> : `${nombre} volverá a poder iniciar sesión.`}
        textoConfirmar={estaActiva ? 'Desactivar' : 'Reactivar'} peligro={estaActiva} cargando={guardando} />
    </div>
  )
}
