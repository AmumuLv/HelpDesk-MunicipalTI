import { useSugerenciasCampo } from '../../api/hooks'
import { Combobox } from '../base/Combobox'

export function CampoTecnicoSugerido({
  campo,
  etiqueta,
  valor,
  tipo,
  marca,
  disabled,
  ayudaPersonalizada,
  alCambiar,
}: {
  campo: string
  etiqueta: string
  valor: string
  tipo?: string | null
  marca?: string | null
  disabled?: boolean
  ayudaPersonalizada?: string
  alCambiar: (valor: string) => void
}) {
  const datos = useSugerenciasCampo(campo, marca ?? null, !disabled, tipo)
  const total = datos.data?.valores?.length ?? 0
  return (
    <Combobox
      etiqueta={etiqueta}
      valor={valor || null}
      disabled={disabled}
      alCambiar={v => alCambiar(v || '')}
      sugerencias={(datos.data?.valores ?? []).map(s => ({ valor: s.valor, frecuencia: s.frecuencia }))}
      ayuda={
        datos.isError
          ? 'No pudimos cargar las sugerencias. Puedes escribir un valor nuevo.'
          : ayudaPersonalizada ??
            (total > 0
              ? `Sugerencias reales de ${tipo ? `otros ${tipo}` : 'inventario'}; también puedes escribir otro.`
              : 'Puedes escribir un valor nuevo.')
      }
    />
  )
}
