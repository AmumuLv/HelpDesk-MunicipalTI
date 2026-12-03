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

export function normalizarEstadoResumen(valor: string) {
  return valor.normalize('NFD').replace(/\p{Diacritic}/gu, '').toLowerCase().trim()
}

export function estadoRegistrado(gestion: Gestion, ...equivalentes: string[]) {
  const coincide = (estado: string) => equivalentes.some(valor => normalizarEstadoResumen(valor) === normalizarEstadoResumen(estado))
  const filas = gestion.inventario.filter(({ estado }) => estado && coincide(estado))
  if (filas.length) {
    const estado = gestion.estados_inventario_configurados?.find(coincide) ?? filas[0].estado!
    const total = filas.reduce((suma, fila) => suma + fila.total, 0)
    return { estado, total }
  }
  const estado = gestion.estados_inventario_configurados?.find(coincide)
  return estado ? { estado, total: 0 } : undefined
}
