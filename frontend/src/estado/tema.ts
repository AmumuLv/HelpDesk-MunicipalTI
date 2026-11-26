/** Preferencia de tema por cuenta en este navegador. */
const CLAVE_TEMA = 'ma.tema'
let cuentaActual: string | null = null

export type Tema = 'claro' | 'oscuro'

function claveTema(): string {
  return cuentaActual ? `${CLAVE_TEMA}.${cuentaActual}` : CLAVE_TEMA
}

function leerTemaGuardado(): Tema {
  try {
    return localStorage.getItem(claveTema()) === 'oscuro' ? 'oscuro' : 'claro'
  } catch {
    return 'claro'
  }
}

export function temaActual(): Tema {
  return document.documentElement.dataset.tema === 'oscuro' ? 'oscuro' : 'claro'
}

function aplicarTema(tema: Tema): void {
  document.documentElement.dataset.tema = tema
  document.querySelector('meta[name="color-scheme"]')?.setAttribute('content', tema === 'oscuro' ? 'dark' : 'light')
}

export function seleccionarTemaDeCuenta(id: string | null): void {
  cuentaActual = id
  aplicarTema(leerTemaGuardado())
}

export function alternarTema(): Tema {
  const siguiente = temaActual() === 'oscuro' ? 'claro' : 'oscuro'
  aplicarTema(siguiente)
  try {
    localStorage.setItem(claveTema(), siguiente)
  } catch {
    // Sin almacenamiento local la elección solo dura esta pestaña.
  }
  return siguiente
}
