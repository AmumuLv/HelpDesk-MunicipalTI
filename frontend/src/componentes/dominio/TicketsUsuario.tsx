import { Navigate, useLocation } from 'react-router-dom'

export function TicketsUsuario({ usuarioId }: { usuarioId: string }) {
  const { search } = useLocation()
  const parametros = new URLSearchParams(search)
  parametros.delete('tab')
  const relacion = parametros.get('relacion')
  if (relacion) parametros.set('relacion_historial', relacion)
  parametros.delete('relacion')
  parametros.set('historial_usuario_id', usuarioId)
  parametros.set('vista', 'todos_estados')
  return <Navigate replace to={`/panel/tickets?${parametros}`} />
}
