import { History } from 'lucide-react'
import { Link } from 'react-router-dom'
import { consulta } from '../../api/cliente'
import { Button } from '../base/Button'

export function HistorialConjunto({ id, equipoId }: { id?: string | null; equipoId?: string }) {
  if (!id && !equipoId) return null
  const filtros = consulta({ vista: 'todos_estados', ...(equipoId ? { activo_id: equipoId } : { conjunto_id: id }) })
  return <Button asChild variante="fantasma" tamano="sm" icono={<History size={15} aria-hidden />}>
    <Link to={`/panel/tickets${filtros}`}>{equipoId ? 'Historial del equipo' : 'Historial del conjunto'}</Link>
  </Button>
}
