import { CheckCircle2, KeyRound, Send, ShieldCheck, UserPlus } from 'lucide-react'
import { useEffect, useState } from 'react'

import { api, ErrorPeticion } from '../../api/cliente'
import { cn } from '../../lib/cn'
import { Button } from '../base/Button'
import { Input, Select, Textarea } from '../base/Campo'
import { Nota } from '../base/Estructura'
import { DialogModal } from '../base/Sobreposiciones'

type OficinaPublica = { id: string; nombre: string }
type TipoSolicitud = 'cuenta_nueva' | 'restablecer_password'

export function SolicitarCuentaModal({
  abierto,
  institucion,
  alCerrar,
}: {
  abierto: boolean
  institucion: string
  alCerrar: () => void
}) {
  const [tipo, setTipo] = useState<TipoSolicitud>('cuenta_nueva')
  const [dni, setDni] = useState('')
  const [celular, setCelular] = useState('')
  const [nombre, setNombre] = useState('')
  const [email, setEmail] = useState('')
  const [cargo, setCargo] = useState('')
  const [empresa, setEmpresa] = useState(institucion)
  const [oficinaId, setOficinaId] = useState('')
  const [oficinaOtra, setOficinaOtra] = useState('')
  const [observacion, setObservacion] = useState('')
  const [sitioWeb, setSitioWeb] = useState('')
  const [oficinas, setOficinas] = useState<OficinaPublica[]>([])
  const [enviando, setEnviando] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [enviado, setEnviado] = useState(false)

  useEffect(() => {
    if (!abierto) return
    setEmpresa((actual) => actual || institucion)
    let activo = true
    api
      .obtener<{ items: OficinaPublica[] }>('/solicitudes-cuenta/oficinas')
      .then((res) => {
        if (activo) setOficinas(res.items ?? [])
      })
      .catch(() => {
        if (activo) setOficinas([])
      })
    return () => {
      activo = false
    }
  }, [abierto, institucion])

  function reiniciarYCerrar() {
    setTipo('cuenta_nueva')
    setDni('')
    setCelular('')
    setNombre('')
    setEmail('')
    setCargo('')
    setEmpresa(institucion)
    setOficinaId('')
    setOficinaOtra('')
    setObservacion('')
    setSitioWeb('')
    setError(null)
    setEnviado(false)
    alCerrar()
  }

  async function enviar(evento: React.FormEvent) {
    evento.preventDefault()
    setError(null)
    const dniLimpio = dni.replace(/\D+/g, '')
    const celLimpio = celular.replace(/\D+/g, '')
    if (dniLimpio.length !== 8) {
      setError('Ingresa tu DNI de 8 dígitos para que OTIC verifique tu identidad.')
      return
    }
    if (celLimpio.length !== 9) {
      setError('Ingresa un número de celular válido de 9 dígitos.')
      return
    }
    if (nombre.trim().length < 3) {
      setError('Ingresa tu nombre completo.')
      return
    }
    if (!email.trim() || !email.includes('@')) {
      setError('Ingresa un correo electrónico válido.')
      return
    }
    if (tipo === 'cuenta_nueva') {
      if (cargo.trim().length < 2) {
        setError('Indica tu cargo.')
        return
      }
      if (empresa.trim().length < 2) {
        setError('Indica tu empresa o entidad.')
        return
      }
    }
    setEnviando(true)
    try {
      const esOtra = oficinaId === '__otra__'
      await api.crear('/solicitudes-cuenta', {
        tipo,
        dni: dniLimpio,
        celular: celLimpio,
        nombre: nombre.trim(),
        email: email.trim().toLowerCase(),
        cargo: tipo === 'cuenta_nueva' ? cargo.trim() : '',
        empresa: tipo === 'cuenta_nueva' ? empresa.trim() : '',
        oficina_id: !esOtra && oficinaId ? oficinaId : null,
        oficina_nombre: esOtra ? oficinaOtra.trim() : undefined,
        observacion: observacion.trim() || undefined,
        sitio_web: sitioWeb || undefined,
      })
      setEnviado(true)
    } catch (e) {
      setError(e instanceof ErrorPeticion ? e.message : 'No se pudo enviar la solicitud. Intenta de nuevo.')
    } finally {
      setEnviando(false)
    }
  }

  return (
    <DialogModal
      abierto={abierto}
      alCerrar={reiniciarYCerrar}
      titulo="Solicitar cuenta o cambiar clave"
      descripcion="OTIC verificará tus datos antes de crear tu cuenta o restablecer tu contraseña."
      tamano="md"
    >
      {enviado ? (
        <div className="space-y-4 py-2 text-center">
          <div className="mx-auto flex size-12 items-center justify-center rounded-2xl bg-success-soft text-success-strong">
            <CheckCircle2 size={26} aria-hidden="true" />
          </div>
          <div className="space-y-1">
            <h3 className="text-base font-bold text-foreground">Solicitud recibida por OTIC</h3>
            <p className="text-sm text-muted-foreground">
              El Equipo TI verificará tu identidad con los datos proporcionados y se comunicará contigo por celular o correo cuando esté lista.
            </p>
          </div>
          <div className="pt-2">
            <Button variante="primario" onClick={reiniciarYCerrar}>
              Entendido
            </Button>
          </div>
        </div>
      ) : (
        <form onSubmit={enviar} className="space-y-3.5" noValidate>
          <div className="grid grid-cols-2 gap-1.5 rounded-xl border border-border bg-surface-2 p-1" role="tablist" aria-label="Tipo de solicitud">
            <button
              type="button"
              role="tab"
              aria-selected={tipo === 'cuenta_nueva'}
              onClick={() => { setTipo('cuenta_nueva'); setError(null) }}
              className={cn(
                'inline-flex cursor-pointer items-center justify-center gap-1.5 rounded-lg px-3 py-2 text-xs font-bold transition-colors',
                tipo === 'cuenta_nueva'
                  ? 'bg-primary-strong text-primary-foreground shadow-xs'
                  : 'text-foreground hover:bg-surface',
              )}
            >
              <UserPlus size={14} aria-hidden="true" />
              <span>Cuenta nueva</span>
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={tipo === 'restablecer_password'}
              onClick={() => { setTipo('restablecer_password'); setError(null) }}
              className={cn(
                'inline-flex cursor-pointer items-center justify-center gap-1.5 rounded-lg px-3 py-2 text-xs font-bold transition-colors',
                tipo === 'restablecer_password'
                  ? 'bg-primary-strong text-primary-foreground shadow-xs'
                  : 'text-foreground hover:bg-surface',
              )}
            >
              <KeyRound size={14} aria-hidden="true" />
              <span>Cambiar contraseña</span>
            </button>
          </div>

          {error ? <Nota tono="peligro">{error}</Nota> : null}

          {/* Campo trampa invisible anti-bots */}
          <div className="sr-only" aria-hidden="true">
            <label>
              Sitio web
              <input
                type="text"
                tabIndex={-1}
                autoComplete="off"
                value={sitioWeb}
                onChange={(e) => setSitioWeb(e.target.value)}
              />
            </label>
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <Input
              etiqueta="DNI (8 dígitos)"
              required
              inputMode="numeric"
              maxLength={8}
              placeholder="Ej. 74125896"
              ayuda="Solo para verificación de OTIC; no se muestra en tu perfil."
              value={dni}
              onChange={(e) => setDni(e.target.value.replace(/\D+/g, '').slice(0, 8))}
            />
            <Input
              etiqueta="Número de celular (9 dígitos)"
              required
              inputMode="numeric"
              maxLength={9}
              placeholder="Ej. 987654321"
              ayuda="Obligatorio para validar y entregarte tu acceso."
              value={celular}
              onChange={(e) => setCelular(e.target.value.replace(/\D+/g, '').slice(0, 9))}
            />
          </div>

          <Input
            etiqueta="Nombre completo"
            required
            placeholder="Ej. María Pérez López"
            value={nombre}
            onChange={(e) => setNombre(e.target.value)}
            autoComplete="name"
          />

          <Input
            etiqueta={tipo === 'cuenta_nueva' ? 'Correo electrónico' : 'Correo de tu cuenta'}
            required
            type="email"
            placeholder="Ej. mperez@municasma.gob.pe"
            ayuda={tipo === 'cuenta_nueva' ? 'Será tu usuario para ingresar a la Mesa de Ayuda TI.' : 'Indica el correo con el que ingresabas al sistema.'}
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            autoComplete="email"
          />

          {tipo === 'cuenta_nueva' ? (
            <div className="grid gap-3 sm:grid-cols-2">
              <Input
                etiqueta="Cargo"
                required
                placeholder="Ej. Asistente Administrativo"
                value={cargo}
                onChange={(e) => setCargo(e.target.value)}
              />
              <Input
                etiqueta="Empresa o entidad"
                required
                placeholder="Ej. Municipalidad Provincial de Casma"
                value={empresa}
                onChange={(e) => setEmpresa(e.target.value)}
              />
            </div>
          ) : null}

          <Select
            etiqueta="Oficina / Área"
            value={oficinaId}
            onChange={(e) => setOficinaId(e.target.value)}
          >
            <option value="">Seleccionar oficina (opcional)</option>
            {oficinas.map((o) => (
              <option key={o.id} value={o.id}>
                {o.nombre}
              </option>
            ))}
            <option value="__otra__">Otra oficina / escribir manualmente</option>
          </Select>

          {oficinaId === '__otra__' ? (
            <Input
              etiqueta="Nombre de tu oficina o área"
              placeholder="Ej. Subgerencia de Rentas"
              value={oficinaOtra}
              onChange={(e) => setOficinaOtra(e.target.value)}
            />
          ) : null}

          <Textarea
            etiqueta="Observación adicional (opcional)"
            filas={2}
            placeholder={tipo === 'cuenta_nueva' ? 'Ej. Anexo telefónico o detalle breve para OTIC' : 'Ej. Olvidé mi clave o cambié de equipo'}
            value={observacion}
            onChange={(e) => setObservacion(e.target.value)}
          />

          <div className="flex items-center gap-2 rounded-xl border border-border bg-surface-2/60 px-3 py-2 text-xs text-muted-foreground">
            <ShieldCheck size={15} className="shrink-0 text-primary-strong" aria-hidden="true" />
            <span>Tu DNI se usa solo para verificar tu identidad en OTIC y nunca aparece en tu perfil.</span>
          </div>

          <div className="flex flex-wrap justify-end gap-2 pt-1">
            <Button type="button" variante="secundario" onClick={reiniciarYCerrar} disabled={enviando}>
              Cancelar
            </Button>
            <Button
              type="submit"
              variante="primario"
              cargando={enviando}
              icono={enviando ? undefined : <Send size={15} aria-hidden="true" />}
            >
              {tipo === 'cuenta_nueva' ? 'Enviar solicitud a OTIC' : 'Solicitar cambio de clave'}
            </Button>
          </div>
        </form>
      )}
    </DialogModal>
  )
}
