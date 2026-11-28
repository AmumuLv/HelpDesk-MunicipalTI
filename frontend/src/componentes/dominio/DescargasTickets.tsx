import { Download, FileSpreadsheet } from 'lucide-react'
import { useState } from 'react'
import { descargarDeLaApi, nombreDeArchivo } from '../../api/descarga'
import { useExportaciones } from '../../api/hooks'
import { Button } from '../base/Button'
import { EmptyState, ErrorState, SkeletonPanel } from '../base/Estructura'
import { Sheet } from '../base/Sobreposiciones'
import { fechaHora } from '../../dominio/formato'
import { useAvisos } from '../../estado/useAvisos'

export function DescargasTickets({ abierto, cerrar, restaurarFoco }: {
  abierto: boolean; cerrar: () => void; restaurarFoco: () => void
}) {
  const avisos = useAvisos()
  const exportaciones = useExportaciones(abierto)
  const [descargando, setDescargando] = useState<string | null>(null)
  const [bajandoTodas, setBajandoTodas] = useState(false)
  const [bajadas, setBajadas] = useState(0)

  const listos = (exportaciones.data?.items ?? []).filter((item) => item.estado === 'listo')

  /**
   * Baja todos los archivos uno detrás de otro.
   *
   * Van de uno en uno y no en paralelo a propósito: los navegadores preguntan
   * antes de permitir varias descargas seguidas y, si se lanzan a la vez, las
   * bloquean todas. Con una pausa entre archivos, la primera no dispara el aviso
   * y las demás pasan.
   */
  const bajarTodas = async () => {
    if (bajandoTodas || !listos.length) return
    setBajandoTodas(true)
    setBajadas(0)
    const fallidos: string[] = []
    try {
      for (const [indice, item] of listos.entries()) {
        try {
          await descargarDeLaApi(`/exportaciones/${item.id}/descargar`, nombreDeArchivo(item.nombre_archivo, 'exportacion'))
        } catch {
          fallidos.push(item.nombre_archivo)
        }
        setBajadas(indice + 1)
        if (indice < listos.length - 1) await new Promise((resolver) => window.setTimeout(resolver, 350))
      }
      if (fallidos.length) avisos.error('No se pudieron descargar algunos archivos', fallidos.join(', '))
    } finally {
      setBajandoTodas(false)
    }
  }

  /*
    La descarga va por el cliente de la API, no con un enlace.

    Con `<a href>` el navegador pedía la ruta sin la cabecera de sesión y recibía
    un 401: el botón se pulsaba y no bajaba nada. Es el fallo que hace pensar que
    «Exportaciones no sirve» cuando lo que no funcionaba era el botón de bajar.
  */
  const bajar = async (item: { id: string; nombre_archivo: string }) => {
    setDescargando(item.id)
    try {
      await descargarDeLaApi(`/exportaciones/${item.id}/descargar`, nombreDeArchivo(item.nombre_archivo, 'exportacion'))
    } catch (fallo) {
      avisos.desdeError(fallo)
    } finally {
      setDescargando(null)
    }
  }

  return <Sheet abierto={abierto} alCerrar={cerrar} restaurarFoco={restaurarFoco} className="right-0"
    titulo="Descargas de tickets" descripcion="Archivos generados en Reportes.">
    {exportaciones.isLoading ? (
        <SkeletonPanel filas={3} />
      ) : exportaciones.isError ? (
        <ErrorState
          compacto
          mensaje="No pudimos cargar las exportaciones."
          alReintentar={() => void exportaciones.refetch()}
        />
      ) : (exportaciones.data?.items.length ?? 0) === 0 ? (
        <EmptyState
          compacto
          icono={<FileSpreadsheet size={20} aria-hidden="true" />}
          titulo="Todavía no has generado ningún archivo"
          descripcion="Se crean desde Reportes, eligiendo el rango y el formato."
        />
      ) : (
        <>
          <ul className="divide-y divide-border">
            {exportaciones.data?.items.map((item) => (
              <li key={item.id} className="flex flex-wrap items-center gap-3 py-2.5">
                <div className="min-w-0 flex-1">
                  <p className="truncate font-medium">{item.nombre_archivo}</p>
                  <p className="text-sm text-muted-foreground">
                    {item.tipo} · {item.formato.toUpperCase()} · {fechaHora(item.creado_en)}
                    {item.usuario_nombre ? ` · ${item.usuario_nombre}` : ''}
                  </p>
                  {item.error ? (
                    <p className="text-sm font-semibold text-destructive-strong">{item.error}</p>
                  ) : null}
                </div>
                {item.estado === 'listo' ? (
                  <Button variante="secundario" tamano="sm" icono={<Download size={14} aria-hidden="true" />}
                    disabled={descargando === item.id} onClick={() => void bajar(item)}>
                    {descargando === item.id ? 'Descargando…' : 'Descargar'}
                  </Button>
                ) : (
                  <span className="text-sm font-semibold text-muted-foreground">{item.estado}</span>
                )}
              </li>
            ))}
          </ul>
          {listos.length > 1 ? (
            <div className="mt-4 flex flex-wrap items-center justify-between gap-3 border-t border-border pt-4">
              <p className="text-sm text-muted-foreground">
                {listos.length} archivos listos para bajar.
              </p>
              <Button
                variante="primario"
                tamano="sm"
                icono={<Download size={14} aria-hidden="true" />}
                disabled={bajandoTodas}
                onClick={() => void bajarTodas()}
              >
                {bajandoTodas ? `Descargando ${bajadas} de ${listos.length}…` : 'Descargar todos'}
              </Button>
            </div>
          ) : null}
        </>
      )}
  </Sheet>
}
