# Prompt 04 · Búsqueda y filtros de equipos

Rama `diseno/filtros-equipos`. Base `0602b80`. La aplicación de laboratorio se probó con registros ficticios.

## Cambios

| Archivo | Motivo |
| --- | --- |
| `Equipos.tsx` y `FiltrosEquipos.tsx` | Buscador general, sugerencias exactas, menú de criterios, accesos rápidos y etiquetas. La consulta, página y agrupamiento quedan en la URL. |
| `FichaEquipo.tsx` | El enlace Volver reutiliza la dirección de la consulta desde la que se abrió el equipo. |
| `inventario.py` (ruta y esquema), `inventario_service.py` y contrato API | Consultas por ID de equipo y conjunto, alcances agrupado e independiente, responsables reales por ubicación y opciones del inventario. El listado distingue uso común y responsable del Excel pendiente de vincular. |
| `identidadConjunto.ts`, `Reportes.tsx` y `explorador_ticket_service.py` | Etiquetas de conjuntos con ubicación y responsable, más ID en coincidencias que todavía resultan ambiguas. |
| `test_filtros_equipos.py` y `filtros-equipos.spec.ts` | Regresiones sobre MongoDB y navegador. |

Al cambiar de zona, oficina o responsable se conservan los criterios aplicados. Si la combinación es incompatible, se indica qué filtro editar o quitar. Al pulsar una sugerencia exacta el ID sustituye la búsqueda por texto. El alcance «Todos los conjuntos» se puede aplicar sin seleccionar oficina. El responsable es opcional.

La comparación antes y después conservó encabezados, campos del alta y valores y controles de edición. Las escrituras del inventario, los catálogos, el agrupamiento visual, los servicios de Excel y los componentes de presentación de resultados conservaron su implementación. En la ficha solo cambió el destino de Volver. La exportación de Excel conserva los criterios que ya reconocía antes del cambio.

## Barra compacta elegida

Los seis accesos rápidos y el menú «Añadir filtro» abren las opciones debajo de la barra, en el flujo de la página. El control seleccionado tiene una marca y el contexto del conjunto puede ocupar varias líneas. Escape cierra las opciones y devuelve el foco al botón que las abrió. La selección exacta, las etiquetas y la consulta en la URL conservan su funcionamiento.

[Verificación de la barra compacta](26-barra-compacta-final.txt). El recorrido incluye selección de conjuntos homónimos, Escape, recuperación del foco, combinaciones, regreso desde una ficha y la lectura del contexto en tema oscuro a 390 px.

## Calidad por zona

El panel «Por oficina» agrupa los resultados en pestañas de zona y muestra hasta ocho oficinas por página, ordenadas por cantidad de datos pendientes. Al cambiar de zona vuelve a la primera página. Cada oficina abre el inventario de pendientes de esa ubicación. [Compilación, ESLint y dos recorridos en Chromium](27-calidad-zonas.txt).

## Verificación

| Comprobación | Resultado |
| --- | --- |
| Alcances, conjunto exacto, zona, oficina, responsable, estado, tipo, propiedad, uso común, pendientes, texto y permisos | [14 pruebas de backend aprobadas](11-filtros-api.txt) |
| Edición y eliminación de etiquetas, limpieza, selección exacta, regreso con filtros, registro y edición de equipos | [2 recorridos de Chromium aprobados](22-filtros-navegador-final.txt) |
| Comparación del inventario, ficha y formularios con los dos compilados | [Comparación de encabezados y controles](23-filtros-comparacion-final.txt) |
| Contrato de las rutas de lectura | [175 llamadas revisadas contra 168 rutas](17-filtros-contrato-acotado.txt) |
| Compilación y lint | [Compilación](20-filtros-build-final.txt) · [ESLint](24-lint-entrega.txt) |

La primera prueba de navegador pulsó un enlace interno de zona de la tabla al hacer clic en el centro de una fila. La repetición abre el menú de acciones y selecciona «Abrir ficha». Esa repetición reveló que una escritura inmediata después de limpiar podía reponer los filtros anteriores. La [ejecución final](22-filtros-navegador-final.txt) confirmó la corrección. La comparación visual inicial incluía los IDs automáticos de React. La comparación final comprobó encabezados, campos, valores y disponibilidad de los controles.
