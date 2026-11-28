import { useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { api } from '../../api/cliente'
import { Button } from '../base/Button'
import { Input } from '../base/Campo'
import { AvatarTecnico } from './AvatarTecnico'
import type { TecnicoResumen } from '../../api/tipos'

type DatosTecnico = { tecnico_id: string; etiqueta: string; carga_asignados: number }

export function SelectorTecnicoTicket({ tecnicos, valor, alCambiar }: {
  tecnicos: TecnicoResumen[]
  valor: string
  alCambiar: (id: string) => void
}) {
  const [texto, setTexto] = useState('')
  const [buscando, setBuscando] = useState(false)
  const estado = useQuery({
    queryKey: ['equipo-ti', 'asignacion'],
    queryFn: () => api.obtener<{ items: DatosTecnico[] }>('/equipo-ti/panel'),
    retry: false,
  })
  const coincidencias = tecnicos.filter(tecnico => tecnico.nombre.toLocaleLowerCase().includes(texto.trim().toLocaleLowerCase()))
  const seleccionado = tecnicos.find(tecnico => tecnico.id === valor)
  return <div className="space-y-2">
    <Input etiqueta="Buscar técnico" value={texto} placeholder="Nombre del integrante" onChange={evento => { setTexto(evento.target.value); setBuscando(true) }} onFocus={() => setBuscando(true)} />
    {seleccionado && !buscando ? <p className="text-sm font-medium" role="status">{seleccionado.nombre}</p> : null}
    {!seleccionado || buscando ? <ul aria-label="Integrantes disponibles para asignar" className="max-h-52 divide-y divide-border overflow-y-auto rounded-lg border border-border">
      {coincidencias.map(tecnico => {
        const datos = estado.data?.items.find(item => item.tecnico_id === tecnico.id)
        return <li key={tecnico.id}><Button variante="fantasma" className="h-auto w-full justify-start py-2 text-left" aria-pressed={valor === tecnico.id}
          onClick={() => { alCambiar(tecnico.id); setTexto(tecnico.nombre); setBuscando(false) }}>
          <AvatarTecnico id={tecnico.id} nombre={tecnico.nombre} tieneFoto={Boolean((tecnico as TecnicoResumen & { tiene_foto?: boolean }).tiene_foto)} tamano="sm" />
          <span className="min-w-0"><span className="block truncate">{tecnico.nombre}</span>{datos ? <small className="block text-muted-foreground">
            {datos.etiqueta} · {datos.carga_asignados} pendientes
          </small> : null}</span>
        </Button></li>
      })}
      {!coincidencias.length ? <li className="px-3 py-2 text-sm text-muted-foreground">Ningún integrante coincide.</li> : null}
    </ul> : null}
  </div>
}
