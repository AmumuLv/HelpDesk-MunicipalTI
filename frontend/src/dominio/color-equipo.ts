const REGlas: { patron: RegExp; token: string }[] = [
  { patron: /sistema de audio|audio|parlante|altavoz|bocina|microfono|mic\b/, token: '--icono-audio' },
  { patron: /disco duro externo|disco externo|almacenamiento externo|dd externo/, token: '--icono-disco' },
  { patron: /ups|estabilizador|no-?break|respaldo de energia|bateria/, token: '--icono-ups' },
  { patron: /servidor|server|blade/, token: '--icono-servidor' },
  { patron: /tablet|tableta/, token: '--icono-tablet' },
  { patron: /celular|movil|telefono|smartphone/, token: '--icono-celular' },
  { patron: /switch/, token: '--icono-switch' },
  { patron: /router|wi-?fi|red|access\s?point|accespoint|modem/, token: '--icono-router' },
  { patron: /impresora|multifuncional|impresor|scanner|escaner|plotter/, token: '--icono-impresora' },
  { patron: /monitor|pantalla|proyector|display|videotarjeta/, token: '--icono-monitor' },
  { patron: /teclado|keyboard/, token: '--icono-teclado' },
  { patron: /mouse|mause|raton|ratita/, token: '--icono-mouse' },
  // `lapto` va explícito: «LAPTO» es lo que traen algunos equipos del Excel y
  // `/laptop/` no lo encuentra, así que antes salía con el icono genérico.
  { patron: /laptop|portatil|notebook|lapto/, token: '--icono-laptop' },
  { patron: /cpu|computadora|equipo|desktop|escritorio|\bpc\b/, token: '--icono-cpu' },
]

export function colorTipoEquipo(tipo?: string | null): string {
  const valor = (tipo ?? '').toLocaleLowerCase('es').normalize('NFD').replace(/[\u0300-\u036f]/g, '')
  const encontrado = REGlas.find((regla) => regla.patron.test(valor))
  return encontrado ? encontrado.token : '--icono-default'
}

