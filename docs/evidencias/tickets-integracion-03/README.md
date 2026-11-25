# Conteos y vínculos históricos de tickets

Bandeja, exportación de tickets y herramientas de análisis reutilizan la consulta de tickets. Las fechas usan días completos de la zona horaria institucional. Los eliminados se excluyen y el estado se combina con los demás filtros. En el panel, las cifras por zona, oficina y conjunto abren el listado con el periodo aplicado. Los totales de análisis usan la fecha de creación. El reporte detallado permite elegir creación o cierre.

La oficina se agrupa por su identificador cuando existe. La selección de conjunto conserva la referencia guardada en el ticket, aunque el equipo tenga ahora otra ubicación. Un registro legado sin el campo se atribuye únicamente entre dos movimientos de inventario consistentes y fechados. La consulta conserva los vínculos registrados como nulos y los casos sin evidencia quedan sin conjunto en el ranking. Esta lectura usa la auditoría disponible y no reescribe tickets ni componentes.

La vista de reportados por mí cuenta quién registró el caso. Mis asignaciones y la cifra de asignados usan el técnico actual. Los avisos sin leer cuentan notificaciones, que pueden ser varias para el mismo ticket.

La prueba de SLA del panel conserva sus afirmaciones. Los datos de prueba ahora distinguen el plazo de respuesta en un caso nuevo del de resolución en uno en progreso para comprobar el criterio del commit 2.

- [Estado inicial](00-linea-base.txt)
- [Regresiones antes y después](01-regresion.txt)
- [Frontend y rutas](02-frontend-y-contrato.txt)

La conservación de auditoría se integra por separado. La evidencia histórica anterior puede depender del respaldo disponible.
