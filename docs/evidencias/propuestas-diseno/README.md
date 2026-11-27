# Revisión de las propuestas de diseño

27 de noviembre de 2026, hora de Lima · Rama `diseno/propuestas-funcionales` · Base `44741cb`

Documento de referencia del proyecto original `docs/HelpDesk-MunicipalTI_Prompt_Diseño.md`. Los bocetos orientan la jerarquía visual. Sus nombres y cantidades de ejemplo son ficticios.

| Propuesta | Decisión en esta etapa |
| --- | --- |
| §2 y anexo A.2. Consulta centralizada | Añadir «Origen del reporte» a los filtros existentes. Se aplica en MongoDB mediante el parámetro ya admitido por la API. Se puede combinar con prioridad, ubicación y otros criterios. La URL conserva la selección, incluso al recargar. Se añadió «Cerrado por», distinto del técnico asignado. Incluye autores históricos con identificador registrado y excluye tickets reabiertos del filtro de cierre. La bandeja muestra total, abiertos y cerrados para los mismos filtros sobre todas las páginas. |
| §5 y anexo A.3. Alta manual | Añadir «Mis propios equipos» usando la identidad autenticada. El selector ofrece los equipos propios. Se puede registrar una incidencia con el equipo pendiente de identificar. Para una oficina, la zona acota las opciones y cambiar de zona limpia la oficina y su equipo. Se conservan el asunto, la descripción, la prioridad y la revisión antes del envío. |
| §8–10 y anexo A.1. Resumen, ubicación y fechas | Mantener el Resumen enlazado a los tickets y los criterios históricos verificados, con fechas de creación y cierre ya disponibles en la bandeja. Se presentan dos tablas compactas de oficinas y zonas con más incidencias. Cada fila enlaza a los casos abiertos, cerrados y totales del periodo indicado. El ranking muestra hasta cinco ubicaciones de cada tipo. |
| §11–17 y anexo A.4. Perfiles, disponibilidad y portal | Mantener los flujos de la [revisión integral](../revision-integral/continuacion/README.md), con separación de actividad personal y de soporte, fotos según permiso y preferencias por cuenta. |
| §18–26. Auditoría, conocimiento, análisis e identidad | Mantener la revisión anual de solo lectura, el PIN y las señales locales ya comprobadas. Las métricas institucionales dependen de historial autorizado. Sigue vigente la identidad visual del sistema. |
| Decisiones de diseño | El alta manual conserva su formulario revisable en una pantalla. Las tablas de distribución facilitan la lectura y el acceso a los datos exactos. Cada propuesta se apoya en los controles y estilos existentes. |

## Archivos

- `RegistrarTicketManual.tsx` gestiona la cuenta propia y la relación zona-oficina.
- `DestinoIncidencia.tsx` permite fijar el selector al patrimonio propio en ese flujo.
- `Bandeja.tsx` integra el origen, el autor del cierre y el resumen de la consulta.
- `ResumenGestion.tsx`, `dashboard_service.py` y `ticket_service.py` comparten los estados operativos. Los contratos de la API y TypeScript incorporan los nuevos filtros. No se requiere migración de datos.
- `propuestas-diseno.spec.ts` comprueba la interfaz y las peticiones en Chromium con respuestas ficticias. `revision-integral.spec.ts` incorpora recorridos para el laboratorio con API.

## Verificación

La primera etapa se comprobó con [Chromium y respuestas simuladas](03-chromium.txt). Con Docker activo, pasaron [10 pruebas de backend](04-backend.txt) y [10 recorridos de Chromium contra el laboratorio en la versión final](10-navegador-real-final.txt). La [primera ejecución de navegador](05-navegador-real.txt) también aprobó sus 10 casos. Se comprobó el alta con la identidad del reportante, el uso combinado de filtros, la conservación de cierres legados y la coincidencia de los conteos entre Resumen y Bandeja. La primera ejecución backend se detuvo en el dato ficticio con estado legado porque el validador actual no admite escribirlo. La prueba lo introduce como legado en su base aislada.

Una llave de cierre ausente en el JSX hizo fallar [la compilación](06-build-lint.txt) y [el recorrido simulado](07-filtros-chromium.txt) posteriores. Se corrigió y se repitieron [compilación y ESLint](08-build-lint-final.txt) y [el recorrido de filtros](09-filtros-chromium-final.txt).

La revisión se realiza en la rama de pruebas. La depuración de auditoría permanece sujeta a la política institucional y la evaluación predictiva municipal depende de historial autorizado.
