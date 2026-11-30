export const TEXTOS_IA = {
  pocosCasos: 'Pocos casos parecidos: sugerencia aproximada.',
  basica: 'IA básica: usa reglas y tu historial.',
  desactivada: 'La IA está desactivada. Puedes reportar igual.',
  disponible: 'La ayuda automática está disponible.',
} as const

export function limitarTextoIA(texto: string, limite = 220): string {
  if (texto.length <= limite) return texto
  const recorte = texto.slice(0, Math.max(0, limite - 1))
  const ultimoEspacio = recorte.lastIndexOf(' ')
  return `${(ultimoEspacio > 40 ? recorte.slice(0, ultimoEspacio) : recorte).trimEnd()}…`
}
