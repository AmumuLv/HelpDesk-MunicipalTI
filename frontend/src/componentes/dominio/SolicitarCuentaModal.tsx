import { Building2, CheckCircle2, KeyRound, MapPin, Send, UserPlus } from 'lucide-react'
import { useEffect, useMemo, useState } from 'react'

import { api, ErrorPeticion } from '../../api/cliente'
import { cn } from '../../lib/cn'
import { Button } from '../base/Button'
import { Input, Select } from '../base/Campo'
import { Nota } from '../base/Estructura'
import { DialogModal } from '../base/Sobreposiciones'

type ZonaPublica = { id: string; nombre: string }
type OficinaPublica = { id: string; nombre: string; zona_id?: string | null; zona_nombre?: string }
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
  const [celular, setCelular] = useState('')
  const [nombre, setNombre] = useState('')
  const [email, setEmail] = useState('')
  const [cargo, setCargo] = useState('')
  const [empresa, setEmpresa] = useState(institucion)
  const [zonaId, setZonaId] = useState('')
  const [oficinaId, setOficinaId] = useState('')
  const [oficinaOtra, setOficinaOtra] = useState('')
  const [sitioWeb, setSitioWeb] = useState('')
  const [zonas, setZonas] = useState<ZonaPublica[]>([])
  const [oficinas, setOficinas] = useState<OficinaPublica[]>([])
  const [enviando, setEnviando] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [enviado, setEnviado] = useState(false)

  useEffect(() => {
    if (!abierto) return
    setEmpresa((actual) => actual || institucion)
    let activo = true
    api
      .obtener<{ zonas?: ZonaPublica[]; items: OficinaPublica[] }>('/solicitudes-cuenta/oficinas')
      .then((res) => {
        if (!activo) return
        setZonas(res.zonas ?? [])
        setOficinas(res.items ?? [])
      })
      .catch(() => {
        if (!activo) return
        setZonas([])
        setOficinas([])
      })
    return () => {
      activo = false
    }
  }, [abierto, institucion])

  const oficinasFiltradas = useMemo(() => {
    if (!zonaId) return oficinas
    return oficinas.filter((o) => o.zona_id === zonaId)
  }, [oficinas, zonaId])

  function reiniciarYCerrar() {
    setTipo('cuenta_nueva')
    setCelular('')
    setNombre('')
    setEmail('')
    setCargo('')
    setEmpresa(institucion)
    setZonaId('')
    setOficinaId('')
    setOficinaOtra('')
    setSitioWeb('')
    setError(null)
    setEnviado(false)
    alCerrar()
  }

  function cambiarZona(nuevaZona: string) {
    setZonaId(nuevaZona)
    if (oficinaId && oficinaId !== '__otra__') {
      const actual = oficinas.find((o) => o.id === oficinaId)
      if (nuevaZona && actual?.zona_id !== nuevaZona) {
        setOficinaId('')
      }
    }
  }

  function cambiarOficina(nuevaOficina: string) {
    setOficinaId(nuevaOficina)
    if (nuevaOficina && nuevaOficina !== '__otra__') {
      const elegida = oficinas.find((o) => o.id === nuevaOficina)
      if (elegida?.zona_id) setZonaId(elegida.zona_id)
    }
  }

  async function enviar(evento: React.FormEvent) {
    evento.preventDefault()
    setError(null)
    const celLimpio = celular.replace(/\D+/g, '')
    if (nombre.trim().length < 3) {
      setError('Ingresa tu nombre completo.')
      return
    }
    if (!email.trim() || !email.includes('@')) {
      setError('Ingresa un correo electrónico válido.')
      return
    }
    if (celLimpio.length !== 9) {
      setError('Ingresa un número de celular válido de 9 dígitos.')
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
    if (zonas.length > 0 && !zonaId) {
      setError('Selecciona tu zona o sede.')
      return
    }
    const esOtra = oficinaId === '__otra__'
    if (!oficinaId) {
      setError('Selecciona tu oficina o área.')
      return
    }
    if (esOtra && oficinaOtra.trim().length < 2) {
      setError('Escribe el nombre de tu oficina o área.')
      return
    }

    setEnviando(true)
    try {
      await api.crear('/solicitudes-cuenta', {
        tipo,
        celular: celLimpio,
        nombre: nombre.trim(),
        email: email.trim().toLowerCase(),
        cargo: tipo === 'cuenta_nueva' ? cargo.trim() : '',
        empresa: tipo === 'cuenta_nueva' ? empresa.trim() : '',
        zona_id: zonaId || null,
        oficina_id: !esOtra ? oficinaId : null,
        oficina_nombre: esOtra ? oficinaOtra.trim() : undefined,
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
      descripcion="Todos los campos son obligatorios. OTIC verificará tus datos antes de atender tu solicitud."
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
              El Equipo TI verificará tus datos y se comunicará contigo a tu celular o correo cuando tu acceso esté listo.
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

          <Input
            etiqueta="Nombre completo"
            requerido
            placeholder="Ej. María Pérez López"
            value={nombre}
            onChange={(e) => setNombre(e.target.value)}
            autoComplete="name"
          />

          <div className="grid gap-3 sm:grid-cols-2">
            <Input
              etiqueta={tipo === 'cuenta_nueva' ? 'Correo electrónico' : 'Correo de tu cuenta'}
              requerido
              type="email"
              placeholder="Ej. mperez@municasma.gob.pe"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              autoComplete="email"
            />
            <Input
              etiqueta="Número de celular (9 dígitos)"
              requerido
              inputMode="numeric"
              maxLength={9}
              placeholder="Ej. 987654321"
              value={celular}
              onChange={(e) => setCelular(e.target.value.replace(/\D+/g, '').slice(0, 9))}
            />
          </div>

          {tipo === 'cuenta_nueva' ? (
            <div className="grid gap-3 sm:grid-cols-2">
              <Input
                etiqueta="Cargo"
                requerido
                placeholder="Ej. Asistente Administrativo"
                value={cargo}
                onChange={(e) => setCargo(e.target.value)}
              />
              <Input
                etiqueta="Empresa o entidad"
                requerido
                placeholder="Ej. Municipalidad Provincial de Casma"
                value={empresa}
                onChange={(e) => setEmpresa(e.target.value)}
              />
            </div>
          ) : null}

          {/* Bloque visual de Ubicación: Zona + Oficina filtrada */}
          <div className="space-y-3 rounded-xl border border-border bg-surface-2/50 p-3.5">
            <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-muted-foreground">
              <MapPin size={14} className="text-primary-strong" aria-hidden="true" />
              <span>Ubicación institucional</span>
            </div>

            <div className="grid gap-3 sm:grid-cols-2">
              <Select
                etiqueta="Zona / Sede"
                requerido
                placeholder="Seleccionar zona…"
                opciones={zonas.map((z) => ({ valor: z.id, etiqueta: z.nombre }))}
                value={zonaId}
                onChange={(e) => cambiarZona(e.target.value)}
              />

              <Select
                etiqueta="Oficina / Área"
                requerido
                placeholder={zonaId ? 'Seleccionar oficina…' : 'Primero elige una zona…'}
                opciones={[
                  ...oficinasFiltradas.map((o) => ({
                    valor: o.id,
                    etiqueta: !zonaId && o.zona_nombre ? `${o.nombre} · ${o.zona_nombre}` : o.nombre,
                  })),
                  { valor: '__otra__', etiqueta: 'Otra oficina / escribir manualmente' },
                ]}
                value={oficinaId}
                onChange={(e) => cambiarOficina(e.target.value)}
              />
            </div>

            {oficinaId === '__otra__' ? (
              <Input
                etiqueta="Nombre de tu oficina o área"
                requerido
                placeholder="Ej. Subgerencia de Rentas"
                value={oficinaOtra}
                onChange={(e) => setOficinaOtra(e.target.value)}
              />
            ) : null}

            <p className="flex items-center gap-1.5 text-[11px] text-muted-foreground">
              <Building2 size={12} className="shrink-0 text-primary-strong" aria-hidden="true" />
              Al elegir tu zona se filtran automáticamente las oficinas correspondientes.
            </p>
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
