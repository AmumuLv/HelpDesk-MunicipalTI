# Centralización de Gestión de tickets

Laboratorio de la rama `diseno/propuestas-funcionales`, revisión de partida `8b07c14`.

## Navegación y criterios

- La entrada Tickets de la barra lateral abre `/panel/tickets` con todos los registros autorizados. Las tarjetas Total de tickets, Abiertos y Cerrados sustituyen a las pestañas que repetían esas consultas. Mis asignaciones, Más vistas y Vistas guardadas conservan su acceso.
- Las tarjetas calculan los estados de un mismo ámbito. Un cambio de vista conserva referencias, búsqueda, periodo de creación, orden y otras condiciones compatibles. Reinicia la página. Al elegir una vista se sustituye el criterio de estado. Los filtros específicos de cierre se retiran al pasar a una cola de casos abiertos y los SLA activos se retiran al pasar a Cerrados.
- `/panel/cerrados` mantiene compatibilidad con `tab=cerrados` y `tab=criticos`. `/panel/mis-asignaciones` mantiene su alcance personal. Esas rutas trasladan los parámetros al explorador mediante redirecciones con las guardas anteriores.
- Cerrados conserva las descargas de archivos existentes. La lista se carga cuando se abre Descargas, con permiso de exportación.
- Equipos y conjuntos abren sus incidencias en el explorador. Las oficinas y zonas lo abren por su identificador y las fichas de TI pueden abrir los tickets del técnico. El perfil de usuario usa el criterio Historial de persona y conserva las relaciones creados, afectado, terceros y asignados, además del patrimonio histórico en Todos los relacionados.
- La API del historial de usuario y el explorador reutilizan el mismo criterio de relación. El endpoint previo sigue disponible y conserva su permiso de lectura. El explorador exige `usuarios.ver` para un historial ajeno, igual que la ruta previa.

## Archivos principales

- `frontend/src/Rutas.tsx`, `ShellPanel.tsx`, `Bandeja.tsx` y `Bandeja.css`.
- `DescargasTickets.tsx`, `HistorialConjunto.tsx`, `TicketsUsuario.tsx` y los enlaces de inventario y organización.
- Las rutas, el esquema de filtros y los servicios de tickets y usuarios incorporan el historial contextual. OpenAPI y TypeScript reflejan ese contrato.

## Verificación

- [Compilación](01-compilacion.txt), [ESLint](02-lint.txt), [API con MongoDB aislado](03-api.txt) y [rutas OpenAPI](04-contrato.txt).
- [Navegación en Chromium](05-navegador.txt), [compatibilidad y permisos](05b-compatibilidad.txt), [paginación contextual](05c-paginacion.txt), [descargas individuales y en serie](05d-descargas.txt) y [revisión visual](06-visual.txt).
- La [primera ejecución de compatibilidad](05b-compatibilidad-inicial.txt) encontró un selector de prueba ambiguo entre la tarjeta móvil y la fila de escritorio. La prueba se acotó a la fila y la suite de compatibilidad se ejecutó de nuevo.
- La revisión visual abarcó el tema claro de escritorio, el tema oscuro de escritorio y móvil y el panel de descargas. Las capturas se guardan fuera del repositorio en la carpeta indicada en la salida. Se usaron datos de demostración.
