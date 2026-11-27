import type { FiltrosActivos, ResumenAnalitica } from '../api/tipos'

type Gestion = NonNullable<ResumenAnalitica['gestion']>
export function enlaceInventario(filtros: FiltrosActivos = {}) {
  const parametros = new URLSearchParams({
    zona_id: filtros.zona_id ?? '', oficina_id: filtros.oficina_id ?? '',
    solo_faltantes: filtros.solo_faltantes ? '1' : '0', responsables_pendientes: '0',
  })
  if (filtros.estado) parametros.set('estado', filtros.estado)
  return `/panel/equipos?${parametros}`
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
