export const AYUDA_PASSWORD = 'Mínimo 8 caracteres, al menos una mayúscula y un número.'

export interface ValidacionPassword {
  valido: boolean
  largoOk: boolean
  mayusculaOk: boolean
  numeroOk: boolean
  error?: string
}

export function validarPassword(password: string): ValidacionPassword {
  const largoOk = password.length >= 8
  const mayusculaOk = /\p{Lu}/u.test(password)
  const numeroOk = /\d/.test(password)
  const valido = largoOk && mayusculaOk && numeroOk

  let error: string | undefined
  if (password.length > 0 && !valido) {
    if (!largoOk) {
      error = 'Debe tener al menos 8 caracteres.'
    } else if (!mayusculaOk) {
      error = 'Debe incluir al menos una letra mayúscula.'
    } else if (!numeroOk) {
      error = 'Debe incluir al menos un número.'
    }
  }

  return { valido, largoOk, mayusculaOk, numeroOk, error }
}
