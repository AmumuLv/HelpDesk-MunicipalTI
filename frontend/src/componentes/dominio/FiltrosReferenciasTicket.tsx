import { useState } from 'react'
import { useBuscarEquipos, useBuscarUsuarios, useCatalogoEquipos } from '../../api/hooks'
import { useSesion } from '../../estado/useSesion'
import { Input, Select } from '../base/Campo'

export function FiltrosReferenciasTicket({ valores, cambiar }: {
  valores: URLSearchParams
  cambiar: (campo: string, valor: string) => void
}) {
  const sesion = useSesion()
  const puedeVerEquipos = sesion.puede('equipos.ver')
  const [nombrePersona, setNombrePersona] = useState('')
  const [nombreEquipo, setNombreEquipo] = useState('')
  const personas = useBuscarUsuarios(nombrePersona.trim(), true)
  const equipos = useBuscarEquipos({ texto: nombreEquipo.trim(), limite: 15, zona_id: valores.get('zona_id') ?? undefined },
    puedeVerEquipos && nombreEquipo.trim().length > 1)
  const catalogo = useCatalogoEquipos()
  const tipos = [...new Set([...(catalogo.data?.tipos_dispositivo ?? []).map(item => item.valor), valores.get('tipo_activo') ?? ''].filter(Boolean))]
  const seleccionables = (personas.data?.items ?? []).map(p => ({
    valor: p.id, etiqueta: [p.nombre, p.oficina_nombre].filter(Boolean).join(' · '),
  }))
  const opcionesEquipos = (equipos.data?.items ?? []).map(e => ({
    valor: e.id, etiqueta: [e.nombre, e.tipo, e.oficina_nombre, e.codigo_patrimonial].filter(Boolean).join(' · '),
  }))
  function opciones(campo: string, items: { valor: string; etiqueta: string }[], actual: string) {
    const id = valores.get(campo)
    return id && !items.some(item => item.valor === id) ? [{ valor: id, etiqueta: actual }, ...items] : items
  }
  return (
    <div className="mt-3 grid gap-3 border-t border-border pt-3 sm:grid-cols-2 xl:grid-cols-3">
      <Input etiqueta="Buscar persona" value={nombrePersona} maxLength={100}
        onChange={evento => setNombrePersona(evento.target.value)} />
      <Select etiqueta="Persona afectada" value={valores.get('afectado_id') ?? ''} placeholder="Todas"
        opciones={opciones('afectado_id', seleccionables, 'Persona del filtro actual')}
        onChange={evento => cambiar('afectado_id', evento.target.value)} />
      <Select etiqueta="Quién reportó" value={valores.get('reportante_id') ?? ''} placeholder="Todos"
        opciones={opciones('reportante_id', seleccionables, 'Reportante del filtro actual')}
        onChange={evento => cambiar('reportante_id', evento.target.value)} />
      {puedeVerEquipos ? <>
        <Input etiqueta="Buscar equipo" value={nombreEquipo} maxLength={120}
          onChange={evento => setNombreEquipo(evento.target.value)} />
        <Select etiqueta="Equipo específico" value={valores.get('activo_id') ?? ''} placeholder="Todos"
          opciones={opciones('activo_id', opcionesEquipos, 'Equipo del filtro actual')}
          onChange={evento => cambiar('activo_id', evento.target.value)} />
      </> : null}
      <Select etiqueta="Tipo de equipo" value={valores.get('tipo_activo') ?? ''} placeholder="Todos"
        opciones={tipos.map(valor => ({ valor, etiqueta: valor }))}
        onChange={evento => cambiar('tipo_activo', evento.target.value)} />
      <Input key={valores.get('sistema_afectado') ?? ''} etiqueta="Programa o sistema" maxLength={120}
        placeholder="Nombre registrado" defaultValue={valores.get('sistema_afectado') ?? ''}
        onBlur={evento => {
          if (evento.target.value.trim() !== (valores.get('sistema_afectado') ?? '')) {
            cambiar('sistema_afectado', evento.target.value.trim())
          }
        }}
        onKeyDown={evento => { if (evento.key === 'Enter') evento.currentTarget.blur() }} />
    </div>
  )
}
