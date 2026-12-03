export function normalizarFiltro(texto: string, normalizarNumeros = false) {
  let normalizado = texto
    .toLowerCase()
    .normalize('NFKD')
    .replace(/\p{Diacritic}/gu, '')
  if (normalizarNumeros) {
    normalizado = normalizado
      .replace(/\bn\s*[.°ºo]+\s*(?=\d)/gu, 'n ')
      .replace(/\b0+(?=\d)/g, '')
  }
  return normalizado
    .replace(/\s+/g, ' ')
    .trim()
}
