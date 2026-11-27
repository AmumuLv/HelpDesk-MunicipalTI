# Revisión de las propuestas de diseño

27 de noviembre de 2026, hora de Lima · Rama `diseno/propuestas-funcionales` · Base `44741cb`

Documento de referencia del proyecto original `docs/HelpDesk-MunicipalTI_Prompt_Diseño.md`. Los bocetos orientan la jerarquía visual. Sus nombres y cantidades de ejemplo son ficticios.

| Propuesta | Decisión en esta etapa |
| --- | --- |
| §2 y anexo A.2. Consulta centralizada | Añadir «Origen del reporte» a los filtros existentes. Se aplica en MongoDB mediante el parámetro ya admitido por la API. Se puede combinar con prioridad, ubicación y otros criterios. La URL conserva la selección, incluso al recargar. |
| §5 y anexo A.3. Alta manual | Añadir «Mis propios equipos» usando la identidad autenticada. El selector ofrece los equipos propios. Se puede registrar una incidencia con el equipo pendiente de identificar. Para una oficina, la zona acota las opciones y cambiar de zona limpia la oficina y su equipo. Se conservan el asunto, la descripción, la prioridad y la revisión antes del envío. |
| §8–10 y anexo A.1. Resumen, ubicación y fechas | Mantener el Resumen enlazado a los tickets y los criterios históricos verificados, con fechas de creación y cierre ya disponibles en la bandeja. Los bocetos de gráfica y distribución quedan como opciones de presentación. |
| §11–17 y anexo A.4. Perfiles, disponibilidad y portal | Mantener los flujos de la [revisión integral](../revision-integral/continuacion/README.md), con separación de actividad personal y de soporte, fotos según permiso y preferencias por cuenta. |
| §18–26. Auditoría, conocimiento, análisis e identidad | Mantener la revisión anual de solo lectura, el PIN y las señales locales ya comprobadas. Las métricas institucionales dependen de historial autorizado. Sigue vigente la identidad visual del sistema. |
| Diferencias respecto al boceto de consulta | El filtro por responsable del cierre y los tres totales del mismo conjunto filtrado no se implementaron en esta etapa. Necesitan verificar su coherencia con reaperturas, cierres antiguos y filtros combinados. |

## Archivos

- `RegistrarTicketManual.tsx` gestiona la cuenta propia y la relación zona-oficina.
- `DestinoIncidencia.tsx` permite fijar el selector al patrimonio propio en ese flujo.
- `Bandeja.tsx` integra el origen con los filtros y las vistas.
- `propuestas-diseno.spec.ts` comprueba la interfaz y las peticiones en Chromium con respuestas ficticias. `revision-integral.spec.ts` incorpora recorridos para el laboratorio con API.

## Verificación

Pasaron [la compilación](01-build.txt), TypeScript, [ESLint](02-lint.txt) y [el recorrido simulado en Chromium](03-chromium.txt). Docker Desktop no estaba activo cuando se intentó arrancar la API aislada. La prueba de navegador simulada comprueba la interacción y el cuerpo de la solicitud. La persistencia de la nueva interacción en MongoDB queda pendiente de repetir el recorrido con el laboratorio disponible.

Los cambios reutilizan los servicios, validaciones y permisos vigentes. El alcance de esta etapa es el frontend de la rama de pruebas.
