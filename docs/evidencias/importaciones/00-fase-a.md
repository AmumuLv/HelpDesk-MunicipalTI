# Importación de inventario · Fase A

Este documento conserva el diagnóstico inicial. Las decisiones y la corrección están en la [Fase B](00-fase-b.md).

La rama `integridad/importaciones` parte de `a40023e`, que incluye la línea base del Prompt 1 y el ensayo de recuperación del Prompt 2. Se usó un proyecto Compose exclusivo con MongoDB y Redis ficticios. El repositorio y los directorios superiores consultados no contenían `AGENTS.md`. [Línea base](01-linea-base.txt), [ensayo de recuperación](../respaldos/19-ensayo-final.txt).

## Hallazgos confirmados

MongoDB está definido como réplica `rs0` en los dos Compose. El laboratorio respondió como primario antes de ejecutar las pruebas. [Topología y primera reproducción](02-rollback-antes.txt).

Se provocó una excepción después de insertar el equipo, antes de completar su historial de asignación. La API informó un equipo creado, uno omitido y un error. En MongoDB aparecieron dos equipos y dos perfiles. En otro ensayo, al provocar el fallo antes de insertar los equipos, quedaron una oficina, un conjunto, un perfil y tres eventos de auditoría de las filas fallidas. La prueba de concurrencia obtuvo HTTP 409 para la segunda operación, pero comprobó que el estado persistido seguía siendo `previsualizado`. La excepción transitoria controlada tampoco volvió a ejecutar la fila. [Reproducciones directas](07-atomicidad-antes.txt), [repetición del fallo en el alta](09-rollback-alta-antes.txt).

| Escritura | Situación en la línea base | Unidad posible |
| --- | --- | --- |
| Equipo y metadatos de importación | `crear_activo` y `actualizar_activo` escriben su colección sin `session`. Las escrituras directas de metadatos también carecen de sesión. | Compartir la sesión con la confirmación de la fila. |
| Oficina | `oficina_por_nombre` llama a `crear_oficina` fuera de la sesión. El recuento de oficinas comprueba su existencia después de crearla, por lo que no registra el alta correctamente. | Leer y, cuando haga falta, crear dentro de la fila. |
| Responsable y conjunto | `cambiar_responsable`, `crear_conjunto` y el contador de componentes escriben fuera de la sesión. La sincronización del responsable común se ejecuta después del intento de confirmar el lote. | Incluir sus escrituras y la sincronización correspondiente en la fila. |
| Usuario | La creación de un perfil faltante ocurre antes del equipo y no recibe sesión. | Crear o reutilizar dentro de la fila. Construir un contexto nuevo en cada reintento. |
| Historial | `_registrar_historial_responsable` actualiza un tramo e inserta otro sin sesión. | Usar la misma sesión que el cambio de responsable. |
| Auditoría | `audit.registrar` inserta por separado y absorbe los errores de escritura. | Usar la sesión en el camino de importación y propagar los errores transaccionales para que MongoDB pueda reintentar. |
| Zona | `_resolucion_hoja` crea la zona desde la vista previa, antes de confirmar. | Decisión pendiente porque cambiar el momento del alta modifica el flujo observable. |
| Avisos | El servicio de sincronización lee el Change Stream de MongoDB y agrupa cambios antes de publicarlos en Redis. Las escrituras que se confirmen con la sesión serán visibles para el stream tras el commit. | Mantener agrupación después del commit, sin duplicar la publicación. |

**Riesgo posible.** Redis publica avisos sin cola persistente. Una caída después del commit y antes de publicar puede perder el aviso. Los datos confirmados siguen en MongoDB y aparecen al volver a consultar.

**Decisiones pendientes.** Falta fijar cuándo se crean las zonas de un lote, y confirmar la política de deshacer si alguien modificó equipos importados o si tienen tickets vinculados. Hoy se bloquea el lote completo en esos casos. La atomicidad de la fila, el estado de confirmación y el conteo final siguen pendientes. El archivo [pruebas-atomicidad-previas.py](pruebas-atomicidad-previas.py) conserva las reproducciones que fallaron y se pasó a evidencias hasta aplicar las correcciones.

## Cambios que ya pasaron las pruebas

- El límite de carga usa `MAX_UPLOAD_MB` (15 MiB de forma predeterminada). La lectura rechaza más de 20 000 filas por archivo, incluidas cabeceras, con el mismo criterio en CSV y Excel. El Excel oficial conserva las cadenas como texto literal. Las tablas protegen los valores y encabezados que podrían interpretarse como fórmulas. [Antes](03-formatos-antes.txt), [compatibilidad](06-formatos-y-compatibilidad.txt), [regresión ampliada](08-regresion-de-formatos.txt).
- Los registros nuevos conservan `omitidos`. Al leer un lote histórico se acepta también `omtidos`, dando prioridad a la clave vigente. Se verifica que MongoDB conserva intacto el documento histórico. El frontend consulta `omitidos` y los contadores del resumen. [Antes](05-compatibilidad-antes.txt), [después](06-formatos-y-compatibilidad.txt).

Se detuvieron MongoDB y Redis del laboratorio. [Cierre](10-cierre-laboratorio.txt).

La interfaz conserva su diseño. La integración en una instalación real queda **no verificada**.
