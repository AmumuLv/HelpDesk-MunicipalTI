# Explorador universal de tickets

El trabajo se realizó en el laboratorio de la rama `diseno/propuestas-funcionales`, sobre la revisión `0d43b41`. Se conservaron la bandeja, los enlaces entrantes, la edición y la ficha completa. El explorador reutiliza React, Tailwind, Radix, TanStack Query y el servicio de tickets de FastAPI y MongoDB.

## Consulta y alcance

- El buscador presenta conjuntos, equipos, componentes, personas, oficinas, zonas y tickets en grupos separados. Los detalles de oficina, zona y patrimonio distinguen resultados similares. Una opción aplica su identificador; Enter sin una opción marcada envía texto. Las solicitudes de sugerencias esperan 250 ms y descartan respuestas de términos anteriores.
- Las vistas rápidas mantienen los filtros explícitos que siguen siendo compatibles. Los filtros progresivos, las etiquetas editables y las vistas guardadas comparten la URL. Limpiar conserva el contexto de Mis asignaciones.
- Los conteos de ámbito y las filas finales se distinguen. Por ejemplo, la vista Abiertos conserva el total y los cerrados de la oficina consultada en los indicadores. Las facetas aparecen bajo demanda y usan la consulta autorizada completa, con hasta doce valores por dimensión.
- Una selección repetida dentro del mismo criterio funciona como alternativa. Criterios distintos son simultáneos. Los rangos de creación y cierre son independientes, con compatibilidad de los antiguos enlaces de fecha.
- La vista rápida se puede cerrar con Escape con retorno de foco. Desde la ficha completa, Volver a la bandeja recupera la URL con búsqueda, orden, página y filtros, más la posición de desplazamiento.

## Campos históricos y criterios

| Criterio | Fuente y comportamiento |
| --- | --- |
| Oficina, zona, persona y activos | Identificadores guardados con el ticket. Los catálogos actuales priorizan sugerencias sin limitar el historial. |
| Conjunto | Identificador registrado. Si el campo falta en un ticket legado, el historial de movimientos inequívocos puede resolver el conjunto correspondiente a la fecha. El valor explícito vacío se respeta. |
| Técnico | Asignación registrada, reportante del registro manual, autor TI de un evento operativo, autor de evento de solución o responsable de cierre. Son criterios independientes. Un cierre antiguo sin autor de solución verificable queda fuera de este último filtro. |
| Diagnóstico e inventario | Falla física confirmada, causa documentada, identificación y vinculación registrada. El código patrimonial conserva el dato registrado en el ticket cuando existe. En ausencia de ese dato se consulta el código actual del equipo enlazado. |
| Clasificación | Categorías del catálogo y registradas históricamente. Programa, alcance, origen, destino del reporte, prioridad y SLA se filtran por su valor registrado. |
| Fechas y atención | Fechas guardadas. Los cierres legados usan la fecha de resolución cuando falta la de cierre. Los abiertos no muestran una fecha de cierre ficticia. |
| Valoraciones | Valoraciones numéricas y estrellas exactas en tickets cerrados. La opción Sin valoración consulta cerrados sin calificación registrada. |

## Archivos

- `frontend/src/paginas/panel/Bandeja.tsx` y `Bandeja.css` organizan las herramientas y la tabla.
- `frontend/src/componentes/dominio/ExploradorTickets.tsx` concentra sugerencias, filtros progresivos, facetas y la vista rápida.
- `frontend/src/dominio/exploradorTickets.ts` declara los criterios. Hooks, tipos y OpenAPI describen las consultas nuevas.
- `backend/app/services/ticket_service.py` amplía el criterio común y las agregaciones. `backend/app/services/explorador_ticket_service.py` reúne sugerencias acotadas. Las rutas de tickets y su esquema validan los parámetros y permisos.
- `TicketDetalle.tsx`, `DataTable.tsx` y `Sobreposiciones.tsx` incorporan opciones puntuales para regreso, selector de columnas y foco.

## Evidencias

- [Compilación](01-compilacion.txt), [ESLint](02-lint.txt) y [contratos](03-contrato.txt).
- Pasaron [19 pruebas de API en Docker aislado](04-api.txt) y [15 recorridos en Chromium](05-navegador.txt). En la [primera ejecución](05a-navegador-inicial.txt), una aserción buscaba el total detrás del panel modal mientras Radix lo ocultaba del árbol accesible. Se conservó la comparación y se comprobó al cerrar el panel.
- [Matriz visual y pruebas de accesibilidad](06-visual.txt). El [programa de captura](capturar.cjs) usa las cuentas ficticias del laboratorio y guarda catorce PNG fuera del repositorio. Se verificaron 1920 × 1080 y 1366 × 768 con ambos temas y el menú en los dos estados, 390 px en ambos temas y cuatro superficies interactivas. Axe no detectó infracciones serias ni críticas en las superficies revisadas.
- [Respuesta del explorador y de la API en el laboratorio](07-laboratorio.txt).
