import { consulta } from '../api/cliente'
import type { ResumenAnalitica } from '../api/tipos'

type Gestion = NonNullable<ResumenAnalitica['gestion']>
export type PeriodoResumen = Pick<Gestion, 'desde' | 'hasta'>

export function periodoBandeja(fechas: PeriodoResumen, filtro: Record<string, string> = {}) {
  return `/panel/tickets${consulta({ vista: 'todos_estados', fecha_desde: fechas.desde, fecha_hasta: fechas.hasta, ...filtro })}`
}

export function enlaceInventario(estado?: string) {
  return `/panel/equipos?zona_id=&solo_faltantes=0&responsables_pendientes=0${estado ? `&estado=${encodeURIComponent(estado)}` : ''}`
}

function normalizar(valor: string) {
  return valor.normalize('NFD').replace(/\p{Diacritic}/gu, '').toLowerCase().trim()
}

export function estadoRegistrado(gestion: Gestion, ...equivalentes: string[]) {
  const coincide = (estado: string) => equivalentes.some(valor => normalizar(valor) === normalizar(estado))
  const fila = gestion.inventario.find(({ estado }) => estado && coincide(estado))
  if (fila?.estado) return { estado: fila.estado, total: fila.total }
  const estado = gestion.estados_inventario_configurados?.find(coincide)
  return estado ? { estado, total: 0 } : undefined
}
