import type { Conjunto } from '../api/tipos'

export function etiquetasConjunto(conjuntos: Conjunto[]) {
  const filas = conjuntos.map(conjunto => ({
    valor: conjunto.id,
    etiqueta: [conjunto.nombre, conjunto.oficina_nombre || 'Sin oficina', conjunto.zona_nombre || 'Sin zona',
      conjunto.responsable_nombre, conjunto.activo === false ? 'Archivado' : null].filter(Boolean).join(' · '),
  }))
  const conteos = new Map<string, number>()
  for (const fila of filas) conteos.set(fila.etiqueta, (conteos.get(fila.etiqueta) ?? 0) + 1)
  return filas.map(fila => (conteos.get(fila.etiqueta) ?? 0) > 1 ? { ...fila, etiqueta: `${fila.etiqueta} · ID ${fila.valor}` } : fila)
}
