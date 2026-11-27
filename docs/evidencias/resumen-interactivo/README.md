# Resumen ejecutivo interactivo

Referencia de partida `351af23`. Implementación en el laboratorio de la rama `diseno/propuestas-funcionales` con React, TypeScript, Tailwind CSS Grid, Recharts, Radix Dialog y TanStack Query. Los paquetes, el encabezado, la barra institucional, los roles y las rutas de trabajo del sistema se reutilizan.

## Diseño y alcance de los datos

- Cuadrícula adaptable de 12 columnas. El total está destacado en azul institucional y los estados de alerta usan el color en los iconos. Las tarjetas, las barras y los rankings abren el mismo panel lateral.
- Los totales principales, la proporción, los rankings y la satisfacción usan tickets **creados** en el periodo y en la ubicación elegida. Abiertos y cerrados reflejan el estado actual de ese grupo. La gráfica usa la fecha de cada evento, por lo que incluye cierres ocurridos durante el periodo de tickets creados anteriormente.
- La operación actual refleja los casos abiertos de la ubicación, incluidos los más antiguos que la ventana visible. El inventario refleja los equipos activos de la ubicación. La carga y la disponibilidad del Equipo TI abarcan toda la municipalidad.
- Para fallas confirmadas se cuenta un registro por equipo diagnosticado. El detalle usa un ticket de respaldo por equipo y mantiene acceso a todos los tickets de respaldo en la bandeja. Los códigos patrimoniales se incluyen cuando existen y la cuenta tiene permiso de inventario. Si dos equipos o conjuntos comparten nombre, ubicación y código, se muestra una referencia corta del identificador real para diferenciarlos.
- Las pestañas compactan oficinas y zonas, categorías y programas, así como personas afectadas y reportantes. Las barras del gráfico y su tabla accesible permiten abrir cada día. La escala de satisfacción representa el promedio con estrellas parciales y muestra el estado vacío si no hay valoraciones.
- La búsqueda del panel consulta la API con demora de 250 ms y páginas de diez registros. Cerrar devuelve el foco al indicador y conserva los filtros y la posición. Los filtros de ubicación y periodo también se guardan en la URL.

## Cambios de código

| Área | Archivos principales |
| --- | --- |
| Resumen y estilos | `frontend/src/paginas/panel/Resumen.tsx`, `Resumen.css`, `frontend/src/componentes/dominio/IndicadorResumen.tsx` y `ResumenGestion.tsx` |
| Detalle lateral | `frontend/src/componentes/dominio/DetalleResumen.tsx`, `frontend/src/componentes/base/Sobreposiciones.tsx` y `frontend/src/dominio/resumen.ts` |
| Consultas | `backend/app/services/dashboard_service.py`, `backend/app/services/ticket_service.py`, rutas de analítica y tickets, esquema de tickets, hooks, tipos y OpenAPI |
| Regresiones | `backend/tests/test_revision_gestion.py` y `frontend/pruebas/revision-integral.spec.ts` |

## Evidencias

- [Compilación final TypeScript y Vite](01e-build.txt). El [intento inicial](01-build.txt) detectó un tipo de consulta y una propiedad de entrada incompatibles. Se corrigieron en la integración de los componentes.
- [ESLint](02-lint.txt) y [verificación de rutas](03-rutas.txt).
- [Suite de gestión sobre MongoDB ficticio](05-api.txt) y [prueba final de conteo de diagnósticos](05b-diagnosticos.txt).
- [Recorridos con Chromium](06-navegador.txt). La [ejecución inicial](06a-navegador-inicial.txt) detectó un conteo temporalmente desactualizado tras cambiar de oficina y dos avisos simultáneos de carga. Se quitó la respuesta provisional de los indicadores y se mantuvo un único estado anunciado en el detalle. También se comprobó el anclaje contra el borde útil del documento, que ya reserva espacio para la barra de desplazamiento.
- [Matriz visual y accesibilidad](07-reticula.txt). La [primera revisión](07a-reticula-inicial.txt) detectó una etiqueta sin rol en la gráfica. Se corrigió antes de repetir la matriz. Las capturas viven en el directorio local configurado por `RESUMEN_CAPTURAS` y usan únicamente datos ficticios del laboratorio. Se generaron once PNG, incluidos escritorio en 1920 × 1080 y 1366 × 768 con ambos temas y estados del menú, móvil en ambos temas y un detalle de oficina que coincide con los 19 registros del ranking del laboratorio. El [guion de captura](capturar.cjs) se ejecuta desde `frontend` pasando su contenido UTF-8 por stdin a Node, con la cuenta ficticia en `RESUMEN_DEMO_CORREO` y `RESUMEN_DEMO_CLAVE`.
- [Respuesta HTTP del laboratorio y su API](08-laboratorio.txt).
