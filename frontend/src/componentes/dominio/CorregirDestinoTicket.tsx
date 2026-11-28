import { useState } from 'react'
import { useBuscarUsuarios, useOficinas, useZonas } from '../../api/hooks'
import { Input, Select } from '../base/Campo'
import { Button } from '../base/Button'

export type DestinoCorregido = { afectado_id?: string; oficina_id?: string }

export function CorregirDestinoTicket({ alCambiar }: { alCambiar: (destino: DestinoCorregido | null) => void }) {
  const [modo, setModo] = useState('')
  const [texto, setTexto] = useState('')
  const [persona, setPersona] = useState('')
  const [zona, setZona] = useState('')
  const [oficina, setOficina] = useState('')
  const zonas = useZonas()
  const oficinas = useOficinas(zona ? { zona_id: zona } : {})
  const usuarios = useBuscarUsuarios(texto.trim(), modo === 'persona' && !persona && texto.trim().length >= 2)
  return <details className="rounded-lg border border-border px-3 py-2 text-sm">
    <summary className="cursor-pointer font-semibold">Corregir a quién afecta</summary>
    <div className="mt-2 space-y-2">
      <Select etiqueta="Destino de la incidencia" value={modo} opciones={[
        { valor: '', etiqueta: 'Conservar el destino actual' }, { valor: 'persona', etiqueta: 'Un trabajador' }, { valor: 'oficina', etiqueta: 'Una oficina' },
      ]} onChange={evento => { setModo(evento.target.value); setTexto(''); setPersona(''); setOficina(''); alCambiar(evento.target.value ? {} : null) }} />
      {modo === 'persona' ? <>
        <Input etiqueta="Buscar persona afectada" value={texto} onChange={evento => { setTexto(evento.target.value); setPersona(''); alCambiar({}) }} />
        {!persona && texto.trim().length >= 2 && usuarios.data?.items.length ? <ul className="max-h-44 overflow-y-auto divide-y divide-border">
          {usuarios.data.items.map(item => <li key={item.id}><Button variante="fantasma" className="justify-start" onClick={() => { setPersona(item.id); setTexto(item.nombre); alCambiar({ afectado_id: item.id }) }}>
            {item.nombre}{item.oficina_nombre ? ' · ' + item.oficina_nombre : ''}
          </Button></li>)}
        </ul> : null}
      </> : modo === 'oficina' ? <>
        <Select etiqueta="Zona de la oficina" value={zona} placeholder="Todas las zonas" opciones={(zonas.data?.items ?? []).map(item => ({ valor: item.id, etiqueta: item.nombre }))}
          onChange={evento => { setZona(evento.target.value); setOficina(''); alCambiar({}) }} />
        <Select etiqueta="Oficina afectada" value={oficina} placeholder="Seleccionar oficina" opciones={(oficinas.data?.items ?? []).map(item => ({ valor: item.id, etiqueta: item.nombre }))}
          onChange={evento => { setOficina(evento.target.value); alCambiar(evento.target.value ? { oficina_id: evento.target.value } : {}) }} />
      </> : null}
    </div>
  </details>
}
