import { etiquetaPropiedad } from '../../dominio/propiedad'
/**
 * Equipos: el inventario.
 *
 * Tabla con filtros por zona, oficina, tipo, estado y texto libre. El buscador
 * por código patrimonial es propio: el backend lo resuelve por texto o código y
 * devuelve un solo equipo, así que va en su propia caja.
 *
 * El alta de equipos vive en un panel lateral (Sheet) con el asistente de
 * registro, para no sacar a nadie del contexto de la lista.
 */

import { Boxes, Building2, Download, FileBarChart2, Layers, Monitor, MoreHorizontal, Plus, UserRound, Wrench } from 'lucide-react'
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'

import { disponibilidadDe, type TonoUrgencia } from '../../dominio/estados'
import { useActivos, useZonas } from '../../api/hooks'
import { consulta } from '../../api/cliente'
import { descargarDeLaApi, nombreDeArchivo } from '../../api/descarga'
import { useAvisos } from '../../estado/useAvisos'
import type { ItemActivo, FiltrosActivos } from '../../api/tipos'
import { CompletitudBadge, DisponibilidadBadge, EstadoCampoBadge } from '../../componentes/dominio/Badge'
import { DataTable, Paginacion, CeldaVacia, type ColumnaTabla } from '../../componentes/dominio/DataTable'
import { FiltrosEquipos } from '../../componentes/dominio/FiltrosEquipos'
import { SelectorAgruparRico } from '../../componentes/dominio/FiltrosRicos'
import { RegistroEquipo } from '../../componentes/dominio/RegistroEquipo'
import { Button } from '../../componentes/base/Button'
import { PopoverSimple, Sheet } from '../../componentes/base/Sobreposiciones'
import { EmptyState, ErrorState, PageHeader } from '../../componentes/base/Estructura'
import { useSesion } from '../../estado/useSesion'
import { ZonaBadge } from '../../componentes/dominio/ZonaBadge'
import { EnlaceOficina } from '../../componentes/dominio/EnlaceOficina'
import { IconoTipoEquipo } from '../../componentes/dominio/IconoTipoEquipo'
import { AvatarTecnico } from '../../componentes/dominio/AvatarTecnico'
import { EquipoEnVistaRapida } from '../../componentes/dominio/EquipoEnVistaRapida'
import { UsuarioEnVistaRapida } from '../../componentes/dominio/UsuarioEnVistaRapida'
import { numero, plural } from '../../dominio/formato'

/**
 * Celda del equipo: siempre se ve **qué es**, aunque el nombre no lo diga.
 *
 * El Excel nombra las cosas como quiere: las computadoras traen el nombre del
 * equipo en la red («PULL-D-GV53JNV3») y los monitores, mouses y teclados traen
 * «Computadora N°03 - Monitor». Con el nombre arriba y el tipo en la tercera
 * línea, unas filas parecían nombres y otras parecían tipos.
 *
 *   1. El nombre, o el tipo si el equipo no tiene nombre.
 *   2. **El tipo siempre**, en negrita, seguido de marca, modelo y código.
 *   3. El conjunto como distintivo corto, no como otra línea de texto.
 *
 * Se probó la variante «discreta» —nombre en negrita, tipo en versalita pequeña y
 * el conjunto en un distintivo gris neutro— y no fue la que se quiso: en una tabla
 * de quince filas el tipo en negrita y el distintivo en color son los que dejaban
 * ver de un vistazo de qué equipo se trata. La discreción se queda para el
 * encabezado.
 */
function CeldaEquipo({ equipo }: { equipo: ItemActivo }) {
  /* Antes ponía «Equipo» cuando faltaba el tipo, que es un tipo inventado: parece
     que el equipo es de una categoría llamada «Equipo» y no que falta el dato. Ahora
     se dice «Sin tipo», que es lo que se puede corregir. */
  const tipo = (equipo.tipo ?? '').trim()
  const marcaModelo = [equipo.marca, equipo.modelo].filter(Boolean).join(' ')
  const codigo = equipo.codigo_patrimonial || (equipo.propiedad?.trim().toLocaleLowerCase('es') === 'personal' ? 'No aplica' : 'Sin código')

  /*
    El conjunto solo se muestra cuando **aporta algo**. Con estos datos casi nunca
    lo hace: el equipo se llama «Computadora N°01 - Monitor» y su conjunto es
    «Computadora N°01». Poner el distintivo ahí era repetir el nombre con otras
    palabras, y de paso el nombre se cortaba: «Computadora N°01 -…».

    Es la misma regla que ya usa la columna EQUIPO de la bandeja: si el nombre
    empieza por el del conjunto, el conjunto ya está dicho.
  */
  const conjunto = (equipo.conjunto_nombre || '').trim()
  const conjuntoAporta =
    conjunto.length > 0 && !(equipo.nombre_equipo || '').trim().toLowerCase().startsWith(conjunto.toLowerCase())

  return (
    <span className="flex min-w-0 items-start gap-2">
      <span className="flex size-10 shrink-0 items-center justify-center rounded-full bg-muted">
        <IconoTipoEquipo tipo={equipo.tipo} tamano={24} />
      </span>
      <span className="min-w-0">
        {/*
          El distintivo del conjunto iba en una tercera línea, y eso hacía que las
          filas tuvieran dos alturas: **68 px sin conjunto y 87 px con él**. En la
          tabla se veía el salto: unas filas muy juntas y otras con un hueco debajo.

          Va en la **primera** línea, junto al nombre, y no en la segunda. Se
          probó en la segunda y era peor: al cerrarse el distintivo se comía el
          espacio y el **código patrimonial se cortaba** —«CPU · CYBERLINK CASE…» en
          vez de «CPU · CYBERLINK CASE · 740899500012»—. El código es lo que
          identifica el equipo —461 de 876 lo tienen y **ninguno está repetido**—,
          y el conjunto lo tiene **1 de 876**. No pueden competir por el mismo hueco.

          Así todas las filas miden 68 px y la segunda línea no se toca nunca.
        */}
        <span className="flex min-w-0 items-center gap-1.5">
          <span className="min-w-0 flex-1 truncate font-medium">{equipo.nombre_equipo || 'Equipo sin nombre'}</span>
          {conjuntoAporta ? (
            <span
              className="flex max-w-[8.5rem] shrink-0 items-center gap-1 rounded-full bg-primary-soft px-1.5 py-px text-2xs font-medium text-primary-strong"
              title={`Forma parte de ${conjunto}`}
            >
              <Boxes size={11} aria-hidden="true" className="shrink-0" />
              <span className="truncate">{conjunto}</span>
            </span>
          ) : null}
        </span>
        <span className="mt-0.5 block truncate text-2xs text-muted-foreground">
          <span className="font-semibold text-foreground">{tipo || 'Sin tipo'}</span>
          {marcaModelo ? ` · ${marcaModelo}` : ''} · {codigo}
        </span>
      </span>
    </span>
  )
}

/**
 * Franja lateral de la fila según el estado del equipo.
 *
 * Se saca del **mismo sitio que la insignia** —`disponibilidadDe`, que es quien
 * normaliza el vocabulario del Excel («inoperativa», «De Baja», «NO LOCALIZADO»
 *…) y decide el color—. Comparar el texto a mano fallaba: el teclado marcado como
 * «Dado de baja» traía otra clave desde la API, se leía bien el color y la fila
 * se quedaba sin franja. Con un solo lugar que decide, insignia y fila nunca
 * pueden contradecirse.
 */
function tonoDeFila(estado: string | null | undefined): TonoUrgencia {
  const tono = disponibilidadDe(estado ?? '').tono
  if (tono === 'destructive') return 'peligro'
  return tono === 'warning' ? 'aviso' : null
}

export function Equipos() {
  const sesion = useSesion()
  const [equipoRapido, setEquipoRapido] = useState<ItemActivo | undefined>(undefined)
  const [usuarioRapidoId, setUsuarioRapidoId] = useState<string | undefined>(undefined)
  const [parametros, cambiarParametros] = useSearchParams()
  const consultaActual = useRef(parametros)
  useLayoutEffect(() => { consultaActual.current = parametros }, [parametros])
  const texto = parametros.get('texto') ?? ''
  const zonaId = parametros.get('zona_id') ?? ''
  const oficinaId = parametros.get('oficina_id') ?? ''
  const tipo = parametros.get('tipo') ?? ''
  const estado = parametros.get('estado') ?? ''
  const marcaFiltro = (clave: string) => ['1', 'true'].includes(parametros.get(clave) ?? '')
  const soloUsoComun = marcaFiltro('solo_uso_comun')
  const soloFaltantes = marcaFiltro('solo_faltantes')
  const alcance = parametros.get('alcance_conjunto')
  const agrupamiento = parametros.get('agrupar')
  const agruparPor = agrupamiento === 'zona' || agrupamiento === 'ninguno' ? agrupamiento : 'oficina'
  const paginaUrl = Number(parametros.get('pagina'))
  const pagina = Number.isSafeInteger(paginaUrl) && paginaUrl > 0 ? paginaUrl : 1
  const [registrando, setRegistrando] = useState(false)
  const [textoBusqueda, setTextoBusqueda] = useState(texto.trim())
  const zonas = useZonas()
  const avisos = useAvisos()
  const volverInventario = '/panel/equipos' + (parametros.size ? '?' + parametros.toString() : '')

  useEffect(() => { document.title = 'Equipos \u00b7 Mesa de Ayuda TI' }, [])
  useEffect(() => {
    const temporizador = window.setTimeout(() => setTextoBusqueda(texto.trim()), 300)
    return () => window.clearTimeout(temporizador)
  }, [texto])

  function escribirConsulta(siguientes: URLSearchParams, reemplazar = false) {
    consultaActual.current = siguientes
    cambiarParametros(siguientes, { replace: reemplazar, preventScrollReset: true })
  }
  function actualizarFiltros(cambios: Record<string, string>, reemplazar = false) {
    const siguientes = new URLSearchParams(consultaActual.current)
    siguientes.delete('pagina')
    for (const [clave, valor] of Object.entries(cambios)) {
      if (valor) siguientes.set(clave, valor)
      else siguientes.delete(clave)
    }
    escribirConsulta(siguientes, reemplazar)
  }
  function setPagina(valor: number) {
    const siguientes = new URLSearchParams(consultaActual.current)
    if (valor > 1) siguientes.set('pagina', String(valor))
    else siguientes.delete('pagina')
    escribirConsulta(siguientes, true)
  }
  const leerPresencia = (clave: string): 'con' | 'sin' | undefined => {
    const val = parametros.get(clave)
    return val === 'con' || val === 'sin' ? val : undefined
  }
  const calidadRaw = parametros.get('calidad_datos')
  const calidadDatos: 'completos' | 'incompletos' | undefined =
    calidadRaw === 'completos' || calidadRaw === 'incompletos'
      ? calidadRaw
      : soloFaltantes
        ? 'incompletos'
        : undefined
  const filtros: FiltrosActivos = {
    zona_id: zonaId || undefined,
    oficina_id: oficinaId || undefined,
    responsable_id: parametros.get('responsable_id') || undefined,
    conjunto_id: parametros.get('conjunto_id') || undefined,
    alcance_conjunto: alcance === 'agrupados' || alcance === 'independientes' ? alcance : undefined,
    activo_id: parametros.get('activo_id') || undefined,
    propiedad: parametros.get('propiedad') || undefined,
    tipo: tipo || undefined,
    estado: estado || undefined,
    solo_uso_comun: soloUsoComun ? 'true' : undefined,
    solo_faltantes: soloFaltantes || undefined,
    calidad_datos: calidadDatos,
    tiene_responsable: leerPresencia('tiene_responsable'),
    tiene_patrimonial: leerPresencia('tiene_patrimonial'),
    tiene_mac: leerPresencia('tiene_mac'),
    tiene_ip: leerPresencia('tiene_ip'),
    tiene_marca_modelo: leerPresencia('tiene_marca_modelo'),
    tiene_tickets: leerPresencia('tiene_tickets'),
    responsables_pendientes: marcaFiltro('responsables_pendientes') || undefined,
    solo_con_tickets_abiertos: marcaFiltro('solo_con_tickets_abiertos') ? 'true' : undefined,
    texto: texto.trim() && textoBusqueda ? textoBusqueda : undefined,
    orden: 'creado_en',
    pagina,
    por_pagina: 25,
  }
  const activos = useActivos(filtros)

  const enlaceReportes = useMemo(() => {
    const p = new URLSearchParams()
    p.set('tipo', calidadDatos === 'incompletos' && !filtros.tiene_patrimonial && !filtros.tiene_mac && !filtros.tiene_ip && !filtros.tiene_marca_modelo && !filtros.tiene_responsable && !filtros.tiene_tickets && !filtros.solo_con_tickets_abiertos ? 'pendientes_calidad' : 'inventario')
    if (zonaId) p.set('zona_id', zonaId)
    if (oficinaId) p.set('oficina_id', oficinaId)
    if (tipo) p.set('tipo_activo', tipo)
    if (estado) p.set('estado', estado)
    if (filtros.propiedad) p.set('propiedad', filtros.propiedad)
    if (filtros.responsable_id) p.set('usuario_id', filtros.responsable_id)
    if (filtros.conjunto_id) p.set('conjunto_id', filtros.conjunto_id)
    if (filtros.alcance_conjunto) p.set('alcance_conjunto', filtros.alcance_conjunto)
    if (calidadDatos) p.set('calidad_datos', calidadDatos)
    if (soloUsoComun) p.set('solo_uso_comun', '1')
    if (filtros.tiene_responsable) p.set('tiene_responsable', filtros.tiene_responsable)
    if (filtros.tiene_patrimonial) p.set('tiene_patrimonial', filtros.tiene_patrimonial)
    if (filtros.tiene_mac) p.set('tiene_mac', filtros.tiene_mac)
    if (filtros.tiene_ip) p.set('tiene_ip', filtros.tiene_ip)
    if (filtros.tiene_marca_modelo) p.set('tiene_marca_modelo', filtros.tiene_marca_modelo)
    if (filtros.tiene_tickets) p.set('tiene_tickets', filtros.tiene_tickets)
    if (filtros.solo_con_tickets_abiertos) p.set('solo_con_tickets_abiertos', '1')
    return `/panel/reportes?${p.toString()}`
  }, [zonaId, oficinaId, tipo, estado, soloUsoComun, calidadDatos, filtros.propiedad, filtros.responsable_id, filtros.conjunto_id, filtros.alcance_conjunto, filtros.tiene_responsable, filtros.tiene_patrimonial, filtros.tiene_mac, filtros.tiene_ip, filtros.tiene_marca_modelo, filtros.tiene_tickets, filtros.solo_con_tickets_abiertos])

  /*
    Descargar el inventario en el Excel del municipio.

    Se manda **la consulta con la que se está viendo la pantalla**, no «todo el
    inventario»: si estás filtrando por una zona y descargas, esperas los equipos de
    esa zona. Y el archivo sale con una hoja por zona y las columnas de la plantilla
    oficial, de modo que se puede volver a subir tal cual —ida y vuelta—.

    La descarga puede tardar con 877 equipos: por eso el botón avisa mientras se arma
    en vez de parecer que no ha pasado nada.
  */
  const [descargando, setDescargando] = useState(false)
  const descargarExcel = async () => {
    setDescargando(true)
    try {
      const parametrosExcel = consulta({
        zona_id: zonaId || undefined,
        oficina_id: oficinaId || undefined,
        responsable_id: filtros.responsable_id,
        conjunto_id: filtros.conjunto_id,
        alcance_conjunto: filtros.alcance_conjunto,
        propiedad: filtros.propiedad,
        tipo: tipo || undefined,
        estado: estado || undefined,
        texto: textoBusqueda.trim() || undefined,
        solo_faltantes: soloFaltantes || undefined,
        calidad_datos: calidadDatos,
        solo_uso_comun: soloUsoComun || undefined,
        tiene_responsable: filtros.tiene_responsable,
        tiene_patrimonial: filtros.tiene_patrimonial,
        tiene_mac: filtros.tiene_mac,
        tiene_ip: filtros.tiene_ip,
        tiene_marca_modelo: filtros.tiene_marca_modelo,
        tiene_tickets: filtros.tiene_tickets,
        responsables_pendientes: filtros.responsables_pendientes,
        solo_con_tickets_abiertos: filtros.solo_con_tickets_abiertos,
      })
      const partes = ['inventario']
      const zonaNombre = zonas.data?.items.find((z) => z.id === zonaId)?.nombre
      if (zonaNombre) partes.push(zonaNombre.toLowerCase().replace(/\s+/g, '-'))
      await descargarDeLaApi(`/activos/excel${parametrosExcel}`, nombreDeArchivo(partes.join('-'), 'inventario') + '.xlsx')
      avisos.exito('Inventario descargado', 'El archivo tiene una hoja por zona y se puede volver a subir.')
    } catch (fallo) {
      avisos.desdeError(fallo)
    } finally {
      setDescargando(false)
    }
  }

  const hayFiltroPuesto = Object.entries(filtros).some(([clave, valor]) => !['pagina', 'por_pagina', 'orden'].includes(clave) && Boolean(valor))

  const columnas: ColumnaTabla<ItemActivo>[] = useMemo(
      () => [
        {
          accessorKey: 'nombre_equipo',
          header: 'Equipo',
          enableSorting: false,
          cell: ({ row }) => <CeldaEquipo equipo={row.original} />,
        },
        {
          accessorKey: 'oficina_nombre',
          header: 'Ubicación',
          enableSorting: false,
          // Sin recorte: la celda lleva la insignia de zona, y con el recorte de la
          // tabla quedaba partida por la mitad. Los textos de dentro ya se
          // recortan ellos solos con puntos suspensivos.
          meta: { celdaLibre: true },
          cell: ({ row }) => {
            const indice = zonas.data?.items.find((zona) => zona.id === row.original.zona_id)?.color_indice
            /*
              La raya de color de la zona la dibuja `EnlaceOficina`, en su propio
              canto. Antes la celda tenía además un `border-l-4` y la columna
              salía con **dos** rayas paralelas de la zona separadas por un hueco:
              parecía un carácter mal escrito, no un color.
            */
            return <span className="block min-w-0">
              {agruparPor === 'zona' ? (
                <>
                  <ZonaBadge id={row.original.zona_id} nombre={row.original.zona_nombre} colorIndice={indice} />
                  <span className="mt-1 block truncate"><EnlaceOficina id={row.original.oficina_id} nombre={row.original.oficina_nombre} zonaId={row.original.zona_id} colorIndice={indice} /></span>
                </>
              ) : agruparPor === 'oficina' ? (
                <>
                  <span className="block truncate"><EnlaceOficina id={row.original.oficina_id} nombre={row.original.oficina_nombre} zonaId={row.original.zona_id} colorIndice={indice} /></span>
                  <ZonaBadge id={row.original.zona_id} nombre={row.original.zona_nombre} colorIndice={indice} />
                </>
              ) : (
                <span className="block truncate">
                  <EnlaceOficina id={row.original.oficina_id} nombre={row.original.oficina_nombre} zonaId={row.original.zona_id} colorIndice={indice} /> · {row.original.zona_nombre || 'Sin zona'}
                </span>
              )}
            </span>
          },
        },
        {
          accessorKey: 'responsable_nombre',
          header: 'Responsable',
          enableSorting: false,
          meta: { celdaLibre: true },
          cell: ({ row }) =>
            row.original.responsable_id ? (
              <button
                type="button"
                onClick={(evento) => {
                  evento.stopPropagation()
                  setUsuarioRapidoId(row.original.responsable_id ?? undefined)
                }}
                className="inline-flex min-w-0 max-w-full items-center gap-2 font-medium text-info-strong hover:underline"
              >
                <AvatarTecnico
                  id={row.original.responsable_id}
                  nombre={row.original.responsable_nombre || 'Usuario'}
                  tieneFoto={row.original.responsable_tiene_foto}
                  tamano="sm"
                />
                <span className="truncate">{row.original.responsable_nombre || 'Ver perfil'}</span>
              </button>
            ) : (
              <span className="inline-flex items-center gap-1.5 rounded-full border border-cyan-500/30 bg-cyan-500/10 px-2.5 py-0.5 text-[12px] font-medium text-cyan-800 dark:border-cyan-400/35 dark:bg-cyan-500/15 dark:text-cyan-200">
                <Building2 size={12} className="shrink-0" aria-hidden="true" />
                <span>Uso común</span>
              </span>
            ),
        },
        {
          accessorKey: 'estado',
          header: 'Estado',
          enableSorting: false,
          // Sin recorte: aquí vive una insignia, y una insignia recortada aparece
          // partida por la mitad en vez de decir lo que dice.
          meta: { celdaLibre: true },
          cell: ({ row }) => <DisponibilidadBadge estado={row.original.estado} tamano="sm" />,
        },
        {
          accessorKey: 'completitud',
          header: 'Datos',
          enableSorting: false,
          meta: { celdaLibre: true },
          cell: ({ row }) => (
            <CompletitudBadge porcentaje={row.original.completitud} faltantes={row.original.faltantes} />
          ),
        },
        {
          accessorKey: 'tipo',
          header: 'Tipo',
          meta: { soloEscritorio: true },
          cell: ({ row }) =>
            row.original.tipo ? (
              <span className="inline-flex min-w-0 max-w-full items-center gap-1.5">
                <IconoTipoEquipo tipo={row.original.tipo} tamano={14} />
                <span className="truncate">{row.original.tipo}</span>
              </span>
            ) : (
              <CeldaVacia />
            ),
        },
        {
          accessorKey: 'conjunto_nombre',
          header: 'Conjunto',
          meta: { soloEscritorio: true },
          cell: ({ row }) =>
            row.original.conjunto_nombre ? (
              <span className="inline-flex min-w-0 max-w-full items-center gap-1.5">
                <Layers size={13} className="shrink-0 text-primary" aria-hidden="true" />
                <span className="truncate">{row.original.conjunto_nombre}</span>
              </span>
            ) : (
              <CeldaVacia texto="Este equipo no pertenece a ningún conjunto" />
            ),
        },
        {
          accessorKey: 'propiedad',
          header: 'Propiedad',
          meta: { soloEscritorio: true },
          cell: ({ row }) => {
            const prop = etiquetaPropiedad(row.original.propiedad || '')
            if (!prop) return <CeldaVacia />
            const esPersonal = (row.original.propiedad || '').trim().toLocaleLowerCase('es') === 'personal'
            return (
              <span className="inline-flex min-w-0 max-w-full items-center gap-1.5">
                {esPersonal ? (
                  <UserRound size={13} className="shrink-0 text-violet-600 dark:text-violet-400" aria-hidden="true" />
                ) : (
                  <Building2 size={13} className="shrink-0 text-primary" aria-hidden="true" />
                )}
                <span className="truncate">{prop}</span>
              </span>
            )
          },
        },
        { accessorKey: 'tamano_pantalla', header: 'Pantalla', meta: { soloEscritorio: true }, cell: ({ row }) => row.original.tamano_pantalla || <CeldaVacia /> },
        { accessorKey: 'procesador', header: 'Procesador', meta: { soloEscritorio: true }, cell: ({ row }) => row.original.procesador || <CeldaVacia /> },
        { accessorKey: 'memoria_ram', header: 'RAM', meta: { soloEscritorio: true }, cell: ({ row }) => row.original.memoria_ram || <CeldaVacia /> },
        { accessorKey: 'almacenamiento', header: 'Almacenamiento', meta: { soloEscritorio: true }, cell: ({ row }) => row.original.almacenamiento || <CeldaVacia /> },
        { accessorKey: 'direccion_ip', header: 'IP', meta: { soloEscritorio: true }, cell: ({ row }) => row.original.direccion_ip || <CeldaVacia /> },
        { accessorKey: 'direccion_mac', header: 'MAC', meta: { soloEscritorio: true }, cell: ({ row }) => row.original.direccion_mac || <CeldaVacia /> },
        { accessorKey: 'observaciones', header: 'Observaciones', meta: { soloEscritorio: true }, cell: ({ row }) => row.original.observaciones || <CeldaVacia texto="Sin observaciones" /> },
        {
          id: 'menu',
          header: () => <span title="Acciones disponibles para esta fila">Menú</span>,
          enableSorting: false,
          // El botón de acciones siempre está: si se oculta, la fila se queda
          // sin forma de abrirse. Por eso no sale en «Columnas visibles».
          enableHiding: false,
          /*
            Sin `ancho` esta columna era la que impedía que la tabla usara
            `table-fixed`: `conAnchosFijos` exige que **todas** las columnas
            visibles declaren uno, y al faltar este la tabla entera pasaba a
            reparto automático —midiendo 1.028 px dentro de 1.181 y dejando 153
            px de vacío. Con 68 px declarados cabe el botón y la tabla vuelve a
            repartirse igual en todas las vistas.
          */
          meta: { ancho: '68px' },
          cell: ({ row }) => <PopoverSimple
            disparador={<Button tamano="sm" soloIcono variante="fantasma" aria-label={`Acciones de ${row.original.nombre_equipo || row.original.tipo}`} onClick={(evento) => evento.stopPropagation()}><MoreHorizontal size={18} /></Button>}
            contenido={
              <div className="flex flex-col gap-0.5">
                <button
                  type="button"
                  onClick={(evento) => {
                    evento.stopPropagation()
                    setEquipoRapido(row.original)
                  }}
                  className="block w-full rounded px-2 py-1 text-left text-sm hover:bg-muted"
                >
                  Vista rápida
                </button>
                <Link
                  onClick={(evento) => evento.stopPropagation()}
                  className="block rounded px-2 py-1 text-sm hover:bg-muted"
                  to={`/panel/equipos/${row.original.id}`}
                  state={{ volverInventario }}
                >
                  Abrir ficha completa
                </Link>
              </div>
            }
          />,
        },
      ],
      [agruparPor, zonas.data, volverInventario],
    )

  return (
    <>
      <PageHeader
        titulo="Equipos"
        descripcion={
          soloFaltantes
            ? 'Solo los equipos que tienen algún dato sin escribir. Abre su ficha y rellena lo que falte.'
            : filtros.responsables_pendientes
              ? 'Equipos con un responsable nombrado en el Excel que todavía no está vinculado a una cuenta. Abre su ficha para asignarlo.'
              : 'Inventario OTIC: cada hoja del Excel corresponde a una zona y cada área a una oficina.'
        }
        acciones={
          <div className="flex flex-wrap items-center gap-2">
            {/*
              Descargar lo que se está viendo. Va antes de «Registrar equipo» y no
              es la acción principal: registrar es lo raro, descargar es lo que se
              hace al entregar el inventario o pasarlo a otra oficina.
            */}
            {sesion.puede('exportar') ? (
              <Button asChild variante="secundario">
                <Link to={enlaceReportes}>
                  <FileBarChart2 size={16} aria-hidden="true" />
                  Abrir en Reportes
                </Link>
              </Button>
            ) : null}
            {sesion.puede('equipos.editar') ? (
              <Button
                variante="secundario"
                icono={<Download size={16} aria-hidden="true" />}
                cargando={descargando}
                onClick={() => void descargarExcel()}
              >
                Descargar Excel
              </Button>
            ) : null}
            {sesion.puede('equipos.crear') ? (
              <Button variante="destacado" icono={<Plus size={16} aria-hidden="true" />} onClick={() => setRegistrando(true)}>
                Registrar equipo
              </Button>
            ) : null}
          </div>
        }
      />

      <FiltrosEquipos filtros={filtros} texto={texto} alTexto={valor => actualizarFiltros({ texto: valor }, true)}
        aplicar={actualizarFiltros}
        limpiar={() => {
          const agrupacion = consultaActual.current.get('agrupar')
          escribirConsulta(new URLSearchParams(agrupacion ? { agrupar: agrupacion } : {}))
        }}
        agrupamiento={
          <SelectorAgruparRico
            valor={agruparPor}
            alCambiar={valor => actualizarFiltros({ agrupar: valor === 'oficina' ? '' : valor })}
          />
        }
      />

      {activos.isError ? (
        <ErrorState
          mensaje="No pudimos cargar el inventario."
          detalle={activos.error instanceof Error ? activos.error.message : undefined}
          alReintentar={() => void activos.refetch()}
        />
      ) : (activos.data?.items.length ?? 0) === 0 && !activos.isLoading ? (
        /*
          Aquí faltaba una pregunta: **¿está vacío el inventario, o es que los
          filtros no dejan pasar nada?**

          No se preguntaba, y por eso al buscar «zzzznoexiste» salían **dos**
          estados vacíos a la vez: la franja de «0 coincidencias» y, debajo, este,
          que decía *«registra el primer equipo si el inventario está vacío»*.
          El inventario tiene 876 equipos. Faltaba exactamente el dato que
          distingue las dos cosas, y se daba una instrucción que no tocaba el
          problema: buscar otra cosa no se arregla registrando un equipo.
        */
        hayFiltroPuesto ? (
          <EmptyState
            icono={<Wrench size={20} aria-hidden="true" />}
            titulo="Ningún equipo sale con estos filtros"
            descripcion="Prueba a quitar alguno, o cambia la búsqueda."
          />
        ) : (
          <EmptyState
            icono={<Wrench size={20} aria-hidden="true" />}
            titulo="El inventario está vacío"
            descripcion="Registra el primer equipo para empezar."
            accion={
              sesion.puede('equipos.crear') ? (
                <Button variante="destacado" icono={<Plus size={16} aria-hidden="true" />} onClick={() => setRegistrando(true)}>
                  Registrar equipo
                </Button>
              ) : null
            }
          />
        )
      ) : (
        <>
          {typeof activos.data?.total === 'number' ? (
            <div className="mb-2 flex flex-wrap items-center justify-between gap-2 px-0.5 text-xs text-muted-foreground">
              <span className="inline-flex items-center gap-1.5">
                <Monitor size={13} className="text-primary" aria-hidden="true" />
                <span>
                  <strong className="font-bold text-foreground tabular-nums">{numero(activos.data.total)}</strong>{' '}
                  {hayFiltroPuesto
                    ? plural(activos.data.total, 'equipo encontrado', 'equipos encontrados').replace(/^\d+\s+/, '')
                    : plural(activos.data.total, 'equipo registrado', 'equipos registrados').replace(/^\d+\s+/, '')}
                </span>
              </span>
              {activos.data.total_paginas > 1 ? (
                <span className="tabular-nums">
                  Página {activos.data.pagina} de {activos.data.total_paginas}
                </span>
              ) : null}
            </div>
          ) : null}
          <DataTable
            columnas={columnas}
            datos={activos.data?.items ?? []}
            claveFila={(fila) => fila.id}
            cargando={activos.isLoading}
            columnasConfigurables
            columnasKey={`inventario-equipos:${sesion.usuario?.id ?? 'sin-sesion'}`}
            ocultasIniciales={['tipo', 'conjunto_nombre', 'propiedad', 'tamano_pantalla', 'procesador', 'memoria_ram', 'almacenamiento', 'direccion_ip', 'direccion_mac', 'observaciones']}
            permitirOrdenar={false}
            /*
              Franja roja en el canto izquierdo de las filas fuera de servicio.
              La insignia de estado ya lo dice con palabras, pero está en una
              columna a media tabla: quien va escaneando nombres la encuentra tarde.
              La franja se ve al entrar en la página y se lee sin leer nada. Las
              que están en reparación van en ámbar: también fuera de servicio,
              pero no son una baja.
            */
            tonoFila={(equipo) => tonoDeFila(equipo.estado)}
            alPulsarFila={(fila) => setEquipoRapido(fila)}
            etiquetaVacia="No hay equipos con estos filtros."
            tarjeta={(equipo) => (
              <>
                <p className="font-semibold">{equipo.nombre_equipo || equipo.tipo}</p>
                <p className="text-sm text-muted-foreground">
                  {equipo.marca} {equipo.modelo} · {equipo.oficina_nombre}
                </p>
                {equipo.responsable_id ? <Link to={`/panel/usuarios/${equipo.responsable_id}`} className="text-sm font-medium text-info-strong hover:underline">{equipo.responsable_nombre || 'Ver responsable'}</Link> : null}
                <div className="mt-2 flex flex-wrap items-center gap-1.5">
                  <DisponibilidadBadge estado={equipo.estado} tamano="sm" />
                  <CompletitudBadge porcentaje={equipo.completitud} faltantes={equipo.faltantes} />
                  <EstadoCampoBadge estado={equipo.campos_faltantes?.length ? 'pendiente' : 'completo'} tamano="sm" />
                </div>
              </>
            )}
          />
          <Paginacion
            pagina={activos.data?.pagina ?? 1}
            totalPaginas={activos.data?.total_paginas ?? 1}
            total={activos.data?.total ?? 0}
            porPagina={25}
            alCambiar={setPagina}
          />
        </>
      )}

      <EquipoEnVistaRapida
        equipo={equipoRapido}
        zonaColorIndice={zonas.data?.items.find((zona) => zona.id === equipoRapido?.zona_id)?.color_indice}
        volverInventario={volverInventario}
        cerrar={() => setEquipoRapido(undefined)}
      />

      <UsuarioEnVistaRapida
        id={usuarioRapidoId}
        cerrar={() => setUsuarioRapidoId(undefined)}
      />

      <Sheet abierto={registrando} alCerrar={() => setRegistrando(false)} titulo="Registrar equipo" ancho="md" cerrarFuera={false}>
        <RegistroEquipo
          alCerrar={() => setRegistrando(false)}
          alGuardar={() => {
            setRegistrando(false)
            void activos.refetch()
          }}
        />
      </Sheet>
    </>
  )
}
