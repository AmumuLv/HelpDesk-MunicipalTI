import { Tag } from 'lucide-react'
import { useMemo, useState } from 'react'

import { agruparCategorias, estiloCategoria } from '../../dominio/categorias'
import { BuscadorMini, FiltroRicoPopover, OpcionFila } from './FiltrosRicos'

export function SelectorCategoriaRico({
  etiqueta = 'Categoría',
  valor,
  categorias,
  placeholder = 'Todas las categorías',
  incluirTodos = true,
  incluirSinClasificar = false,
  disabled,
  alCambiar,
}: {
  etiqueta?: string
  valor: string
  categorias: string[]
  placeholder?: string
  incluirTodos?: boolean
  incluirSinClasificar?: boolean
  disabled?: boolean
  alCambiar: (valor: string) => void
}) {
  const [abierto, setAbierto] = useState(false)
  const [buscar, setBuscar] = useState('')

  const listaCompleta = useMemo(() => {
    const base = [...categorias]
    if (valor && valor !== '__sin_categoria__' && !base.includes(valor)) {
      base.push(valor)
    }
    return base
  }, [categorias, valor])

  const grupos = useMemo(() => {
    const todos = agruparCategorias(listaCompleta, { incluirSinClasificar })
    const q = buscar.trim().toLowerCase()
    if (!q) return todos
    return todos
      .map((g) => ({
        ...g,
        opciones: g.opciones.filter(
          (o) => o.etiqueta.toLowerCase().includes(q) || g.etiqueta.toLowerCase().includes(q),
        ),
      }))
      .filter((g) => g.opciones.length > 0)
  }, [listaCompleta, incluirSinClasificar, buscar])

  const etiquetaActiva =
    valor === '__sin_categoria__' ? 'Sin clasificar' : valor
  const estiloActivo = valor ? estiloCategoria(valor) : null
  const IconoActivo = estiloActivo?.Icono

  return (
    <div className={disabled ? 'pointer-events-none opacity-60' : undefined}>
      <FiltroRicoPopover
        etiqueta={etiqueta}
        abierto={abierto}
        alCambiar={(e) => {
          setAbierto(e)
          if (!e) setBuscar('')
        }}
        ancho="w-80"
        activo={Boolean(valor)}
        contenidoDisparador={
          valor && IconoActivo && estiloActivo ? (
            <span className="flex min-w-0 items-center gap-2">
              <span className={`grid size-5 shrink-0 place-items-center rounded-md ${estiloActivo.iconoBox}`} aria-hidden>
                <IconoActivo size={12} />
              </span>
              <span className="truncate font-medium text-foreground">{etiquetaActiva}</span>
            </span>
          ) : (
            <span className="flex min-w-0 items-center gap-2">
              <Tag size={14} className="shrink-0 text-muted-foreground" aria-hidden />
              <span className="truncate">{placeholder}</span>
            </span>
          )
        }
      >
        <div className="space-y-2">
          {listaCompleta.length > 5 ? (
            <BuscadorMini valor={buscar} alCambiar={setBuscar} placeholder="Buscar categoría…" />
          ) : null}
          <div className="sin-barra max-h-72 space-y-2 overflow-y-auto pr-0.5">
            {incluirTodos && !buscar ? (
              <OpcionFila
                elegido={!valor}
                alElegir={() => {
                  alCambiar('')
                  setAbierto(false)
                }}
              >
                <span className="flex items-center gap-2">
                  <Tag size={13} className="shrink-0 text-muted-foreground" aria-hidden />
                  <span>{placeholder}</span>
                </span>
              </OpcionFila>
            ) : null}

            {grupos.map((grupo) => {
              const IconoGrupo = grupo.Icono
              return (
                <div key={grupo.id} className="space-y-0.5">
                  <div className="flex items-center justify-between gap-2 rounded-md bg-surface-2/80 px-2 py-1 text-[10.5px] font-bold uppercase tracking-wide text-muted-foreground">
                    <span className="flex min-w-0 items-center gap-1.5">
                      <IconoGrupo size={11} className={`shrink-0 ${grupo.tonoCabecera}`} aria-hidden />
                      <span className="truncate">{grupo.etiqueta}</span>
                    </span>
                    <span className="shrink-0 rounded-full bg-surface px-1.5 py-0.2 text-[10px] font-bold text-foreground">
                      {grupo.opciones.length}
                    </span>
                  </div>
                  {grupo.opciones.map((op) => {
                    const est = estiloCategoria(op.valor)
                    const Ico = est.Icono
                    return (
                      <OpcionFila
                        key={op.valor}
                        elegido={valor === op.valor}
                        alElegir={() => {
                          alCambiar(op.valor)
                          setAbierto(false)
                        }}
                      >
                        <span className="flex min-w-0 items-center gap-2">
                          <span className={`grid size-5 shrink-0 place-items-center rounded-md ${est.iconoBox}`} aria-hidden>
                            <Ico size={12} />
                          </span>
                          <span className="truncate">{op.etiqueta}</span>
                        </span>
                      </OpcionFila>
                    )
                  })}
                </div>
              )
            })}

            {grupos.length === 0 ? (
              <p className="px-2.5 py-2 text-xs text-muted-foreground">Sin coincidencias.</p>
            ) : null}
          </div>
        </div>
      </FiltroRicoPopover>
    </div>
  )
}
