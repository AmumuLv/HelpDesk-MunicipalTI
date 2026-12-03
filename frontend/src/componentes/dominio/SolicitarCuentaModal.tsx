import { Building2, CheckCircle2, Send } from 'lucide-react'
import { useEffect, useState } from 'react'

import { api, ErrorPeticion } from '../../api/cliente'
import { Button } from '../base/Button'
import { Input, Select, Textarea } from '../base/Campo'
import { Nota } from '../base/Estructura'
import { DialogModal } from '../base/Sobreposiciones'

type OficinaPublica = { id: string; nombre: string }

export function SolicitarCuentaModal({
  abierto,
  institucion,
  alCerrar,
}: {
  abierto: boolean
  institucion: string
  alCerrar: () => void
}) {
  const [nombre, setNombre] = useState('')
  const [email, setEmail] = useState('')
  const [cargo, setCargo] = useState('')
  const [empresa, setEmpresa] = useState(institucion)
  const [oficinaId, setOficinaId] = useState('')
  const [oficinaOtra, setOficinaOtra] = useState('')
  const [observacion, setObservacion] = useState('')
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
    setNombre('')
    setEmail('')
    setCargo('')
    setEmpresa(institucion)
    setOficinaId('')
    setOficinaOtra('')
    setObservacion('')
    setError(null)
    setEnviado(false)
    alCerrar()
  }

  async function enviar(evento: React.FormEvent) {
    evento.preventDefault()
    setError(null)
    if (nombre.trim().length < 3) {
      setError('Ingresa tu nombre completo.')
      return
    }
    if (!email.trim() || !email.includes('@')) {
      setError('Ingresa un correo electrónico válido.')
      return
    }
    if (cargo.trim().length < 2) {
      setError('Indica tu cargo.')
      return
    }
    if (empresa.trim().length < 2) {
      setError('Indica tu empresa o entidad.')
      return
    }
    setEnviando(true)
    try {
      const esOtra = oficinaId === '__otra__'
      await api.crear('/solicitudes-cuenta', {
        nombre: nombre.trim(),
        email: email.trim().toLowerCase(),
        cargo: cargo.trim(),
        empresa: empresa.trim(),
        oficina_id: !esOtra && oficinaId ? oficinaId : null,
        oficina_nombre: esOtra ? oficinaOtra.trim() : undefined,
        observacion: observacion.trim() || undefined,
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
      titulo="Solicitar cuenta de acceso a OTIC"
      descripcion="Completa tus datos para que el Equipo TI cree tu cuenta sin necesidad de acudir presencialmente."
      tamano="md"
    >
      {enviado ? (
        <div className="space-y-4 py-2 text-center">
          <div className="mx-auto flex size-12 items-center justify-center rounded-2xl bg-success-soft text-success-strong">
            <CheckCircle2 size={26} aria-hidden="true" />
          </div>
          <div className="space-y-1">
            <h3 className="text-base font-bold text-foreground">Solicitud enviada a OTIC</h3>
            <p className="text-sm text-muted-foreground">
              Registramos tu pedido para <strong>{nombre}</strong> ({email}). El Equipo TI revisará tus datos y creará tu cuenta a la brevedad.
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
          {error ? <Nota tono="peligro">{error}</Nota> : null}

          <Input
            etiqueta="Nombre completo"
            required
            placeholder="Ej. María Pérez López"
            value={nombre}
            onChange={(e) => setNombre(e.target.value)}
            autoComplete="name"
          />

          <Input
            etiqueta="Correo electrónico"
            required
            type="email"
            placeholder="Ej. mperez@municasma.gob.pe"
            ayuda="Será tu usuario para ingresar a la Mesa de Ayuda TI."
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            autoComplete="email"
          />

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
            placeholder="Ej. Anexo telefónico o detalle breve para OTIC"
            value={observacion}
            onChange={(e) => setObservacion(e.target.value)}
          />

          <div className="flex items-center justify-between gap-3 rounded-xl border border-border bg-surface-2/60 px-3 py-2 text-xs text-muted-foreground">
            <span className="inline-flex items-center gap-1.5">
              <Building2 size={14} className="shrink-0 text-primary-strong" aria-hidden="true" />
              Tu solicitud llega directo al panel interno de OTIC.
            </span>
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
              Enviar solicitud a OTIC
            </Button>
          </div>
        </form>
      )}
    </DialogModal>
  )
}
