# Resumen ejecutivo de HelpDesk-MunicipalTI

Trabajo sobre `diseno/propuestas-funcionales` en el laboratorio local. Referencia previa `1fe4e70`. El Resumen del equipo TI usa los datos y estilos institucionales existentes.

## Diagnóstico y cambios

| Hallazgo | Cambio |
| --- | --- |
| El total y las fallas confirmadas tenían poco peso visual. | Total, abiertos, cerrados, críticos o vencidos, sin asignar y SLA en riesgo ocupan la primera fila. Fallas confirmadas, obsoletos, disponibilidad, tickets del periodo y satisfacción se muestran como indicadores ejecutivos. Mis asignaciones conserva su acceso directo. |
| El aviso de SLA en riesgo decía que los casos ya habían excedido el plazo. | La cola «Necesitan atención ya» distingue casos fuera de plazo y casos aún en riesgo. Muestra hasta seis incidencias ordenadas por urgencia por vista, con acceso a todos los resultados. |
| Los desgloses tenían como presentación principal listas y tablas de texto. | Los rankings de oficinas, zonas y categorías incorporan barras. La tendencia diaria abarca los últimos 30 días calendario según la zona horaria del sistema, incluidos los días sin tickets. Los equipos individuales y los conjuntos tienen rankings propios. |
| El inventario no distinguía a simple vista si existía un estado de obsolescencia. | El indicador usa los estados del catálogo y los registros actuales. Muestra un guion si el estado no está configurado ni registrado. La sección de inventario conserva el acceso a calidad y al detalle de estados. |
| La carga del equipo era difícil de comparar. | Filas ordenadas por carga, con disponibilidad, asignaciones, cupo diario, espera, aviso de apoyo, atención actual y valoraciones. La barra se dibuja hasta el 100 % y la etiqueta conserva el porcentaje real cuando se excede. |

Las cifras históricas de tickets y los desgloses del periodo indican alcances distintos. Las cifras por oficina, zona, categoría, equipo o conjunto abren Tickets con las fechas y filtros correspondientes. La satisfacción abre los tickets cerrados con valoración creados en el periodo. Los totales de inventario y los estados reconocidos abren Equipos. Una falla física confirmada conserva el acceso a los tickets que la respaldan.

## Archivos

- `frontend/src/paginas/panel/Resumen.tsx`, `frontend/src/componentes/dominio/IndicadorResumen.tsx` y `frontend/src/componentes/dominio/ResumenGestion.tsx` componen el tablero.
- `frontend/src/dominio/resumen.ts` resuelve fechas, enlaces y estados de inventario.
- `backend/app/services/dashboard_service.py` añade la serie diaria y consulta los estados configurados.
- `backend/app/schemas/tickets.py`, `backend/app/services/ticket_service.py`, `frontend/src/paginas/panel/Bandeja.tsx`, `frontend/src/api/tipos.ts`, `frontend/openapi.json` y `frontend/src/api/esquema-api.ts` incorporan el filtro aditivo de valoración.
- `backend/tests/test_revision_gestion.py` y `frontend/pruebas/revision-integral.spec.ts` cubren cifras y navegación.

## Verificaciones

- [ESLint](01-lint.txt).
- [Compilación de frontend](02b-compilacion.txt). El [primer intento](02-compilacion.txt) encontró el directorio de recursos en uso. La compilación final conservó el directorio de recursos durante la escritura del nuevo paquete.
- [Pytest contra MongoDB aislado](03-api.txt).
- [Comprobación de rutas OpenAPI](04-contrato.txt).
- [Recorridos Chromium con datos ficticios](05-navegador.txt).
- [Respuesta HTTP del laboratorio y paquete servido](06-laboratorio.txt).
- [Accesibilidad automática con axe](07-accesibilidad.txt). Se inspeccionó el Resumen en Chromium, tema claro y oscuro y ancho móvil de 390 px. Axe no detectó infracciones serias ni críticas en el contenido principal.
