# Continuación de Resumen en el laboratorio

Rama `diseno/filtros-equipos`, base `b0e8125`. Antigravity dejó cambios de indicadores, botones de atención, gráficos y panel de detalle. La compilación inicial de su sesión quedó interrumpida por un bloqueo de archivos en Windows. El laboratorio usa la base de pruebas.

- El periodo «Todo el tiempo» parte del primer ticket visible en el ámbito de zona y oficina. El historial completo agrupa creaciones y cierres por mes. Cada mes abre los tickets del rango correspondiente. Los periodos de 7, 30 y 90 días conservan el detalle diario.
- «Inoperativos» muestra el total del estado registrado y abre el listado de equipos filtrado cuando la cuenta puede consultarlo.
- Los colores de indicadores y gráficos se ajustaron en Resumen. La recomendación de una evaluación de obsolescencia sigue siendo una acción técnica del ticket.
- La compilación en uso conserva los activos anteriores mientras se generan los nuevos. La API del laboratorio se recargó por el parámetro de periodo.

## Evidencias

| Comprobación | Salida |
| --- | --- |
| Resumen y consultas de tickets con MongoDB ficticio, incluido un caso previo a 2020 | [Backend](28-antigravity-backend.txt) |
| Compilación y lint | [Compilación inicial](29-antigravity-build.txt) · [ESLint inicial](30-antigravity-lint.txt) |
| Actualización de la API local | [Reinicio](31-antigravity-api.txt) |
| Contrato de la API | [Verificación](32-antigravity-contrato.txt) |
| Compilación y lint sobre el compilado final | [Salida](33-antigravity-navegador.txt) |
| Cuatro recorridos del periodo, oficina, paginación, tema oscuro e inventario | [Chromium](34-antigravity-navegador-repeticion.txt) |
| Capturas del panel cargado y de la vista móvil oscura | [Recorrido visual](35-antigravity-capturas.txt) |

La primera pasada de Chromium encontró dos textos con el número 11 en el paginador. La repetición verifica el rango de registros mostrado y confirma el cambio y el reinicio de página.
