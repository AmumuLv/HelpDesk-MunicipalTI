# Integridad de tickets e inventario

La Fase A partió de `1b07727`, que incluye la corrección y la verificación de importaciones del Prompt 7. Se usó MongoDB 8.0.34 en una réplica Docker de un nodo, con datos ficticios. No se encontró un archivo `AGENTS.md` en el repositorio ni en los directorios superiores consultados. [Línea base](01-linea-base.txt), [requisito de importaciones](../importaciones/00-fase-b.md).

## Diagnóstico confirmado

- El código de ticket sale de un contador anual `tickets:<año>` en `contadores`. `find_one_and_update` aplica `$inc`, admite el alta del contador y devuelve el valor actualizado. Si el consecutivo ya existe en el historial, se busca otro, hasta el límite de cinco intentos. El índice único existente `uq_tickets_codigo` protege el código definitivo. Ocho altas independientes en paralelo terminaron con ocho códigos distintos.
- Repetir la asignación de la misma persona duplicaba avisos e historial. Volver a vincular el mismo equipo o conjunto duplicaba eventos. El reenvío con la misma clave de creación ya reutilizaba el ticket.
- Un fallo controlado al guardar el evento inicial dejaba el ticket y su adjunto vinculado, pese al error de la API. El mismo adjunto también podía dejar un segundo ticket creado sin el vínculo solicitado. El alta, su evento inicial, la auditoría y la vinculación del adjunto se escriben ahora en una transacción.
- El alta manual admitía un técnico inactivo. Un técnico sin permiso podía reabrir un caso ajeno, aunque la interfaz ya aplicaba la regla de permiso y asignación. Los controles de servidor coinciden con esa regla.
- Dos ediciones podían aceptar la misma versión base. El historial de dos cambios simultáneos de responsable también podía solaparse. La ficha envía la versión existente y el servidor rechaza la edición desactualizada con HTTP 409. La escritura del responsable y sus intervalos se confirman juntos.
- La copia inexistente podía dar un JSON que indicaba cero hallazgos. Ahora la ejecución de consola exige que existan las colecciones examinadas.

[Reproducción inicial](02-regresion-antes.txt), [Fase A con datos de prueba corregidos](04-fase-a-validada.txt), [reglas de asignación y reapertura](06-reglas-y-alta-manual-antes.txt), [vínculo de adjunto](09-vinculo-adjunto-antes.txt), [copia inexistente](12-copia-inexistente-antes.txt).

## Comportamiento comprobado

| Operación repetida | Resultado |
| --- | --- |
| Crear desde el portal o desde TI con la misma clave y datos | Se devuelve el mismo ticket. Tiene un solo código, evento de alta y aviso por destinatario. |
| Cambiar estado, asignar, reasignar o vincular equipo o conjunto | El segundo envío sin cambio efectivo reutiliza el estado vigente. Si choca con una escritura en curso puede recibir HTTP 409. Se registra un solo cambio. |
| Cerrar un caso que ya está cerrado | El mismo estado devuelve el ticket existente y conserva su solución. |
| Reabrir por TI | El asignado, un administrador o quien tiene el permiso delegado pueden reabrir. Un reintento sin cambio efectivo regresa el estado actual o recibe HTTP 409 por carrera. |
| Reabrir por el portal | El reportante o afectado con acceso puede solicitar la reapertura dentro de la ventana vigente. La repetición tras quedar abierto es rechazada y no añade un evento. |
| Subir un adjunto | La misma cuenta, ámbito, clave y contenido reutilizan el mismo registro. Una clave nueva permite otra carga intencional. Reusar la clave con datos distintos produce HTTP 409. |
| Vincular el mismo adjunto a dos tickets | El primer vínculo se guarda y el otro intento recibe HTTP 422. MongoDB conserva un solo ticket con ese archivo. |
| Guardar dos ediciones de equipo con la misma versión base | Una se aplica y la otra recibe HTTP 409. Los clientes anteriores pueden seguir enviando el cuerpo sin versión. |

La máquina de estados del equipo TI permite `nuevo → en_progreso, en_espera o cerrado`. Desde `en_progreso` se puede pasar a `nuevo, en_espera o cerrado`. Desde `en_espera` se puede pasar a `nuevo, en_progreso o cerrado`. Desde `cerrado` la transición válida es a `en_progreso` bajo la regla de reapertura. Cerrar un caso abierto exige solución y permiso de cierre o estar asignado. En el portal solo se habilita la reapertura de un caso propio o del que la persona es afectada, dentro de la ventana de 15 días que aplica el sistema. La asignación valida que la cuenta destino pertenezca al equipo TI y esté activa; los avisos de horario siguen vigentes.

## Consultas de inventario y propuesta de índices

Se capturaron las agregaciones de `inventario_service.listar` con su collation real y se ejecutó `explain` con `executionStats` sobre 5 000 equipos ficticios. Los milisegundos corresponden a una corrida de MongoDB y no representan la latencia de la pantalla. [Planes completos](04-fase-a-validada.txt).

| Consulta | Coincidencias | Documentos examinados | Claves examinadas | ms | Plan |
| --- | ---: | ---: | ---: | ---: | --- |
| Recientes | 4 545 | 5 000 | 0 | 14 | `COLLSCAN + SORT` |
| Oficina | 90 | 100 | 100 | 2 | `ix_activos_oficina` más ordenamiento |
| Responsable | 45 | 50 | 50 | 1 | `ix_activos_responsable` más ordenamiento |
| Conjunto | 18 | 20 | 20 | 0 | `ix_activos_conjunto` más ordenamiento |
| Faltantes por ubicación | 3 895 | 5 000 | 5 000 | 23 | Índice de orden por ubicación |
| Búsqueda libre | 91 | 5 000 | 0 | 26 | `COLLSCAN + SORT` |

Se propone una migración nueva con un índice **no único** de `{creado_en: -1, _id: -1}` para el listado reciente, con la misma collation española y orden numérico del listado. Puede eliminar el ordenamiento previo y debe medirse con el recuento total que usa `$facet`. Para faltantes, se propone medir en una copia un índice parcial **no único** con el orden existente por ubicación y filtro `faltantes_count > 0`. En estos datos, los índices actuales por oficina, responsable y conjunto examinaron pocas filas. Si esas consultas crecen, pueden evaluarse compuestos con el filtro de igualdad seguido por `creado_en` e `_id`. La búsqueda libre por texto parcial y sin distinción de mayúsculas requiere una evaluación aparte. Los índices y migraciones existentes se conservaron.

## Comprobador de solo lectura

Desde el entorno de backend, ejecutar sobre una copia restaurada con sus colecciones, usando una credencial de lectura y la URI de la copia configurada por separado en `MONGO_COPIA_URI`.

```text
python -m app.scripts.verificar_integridad --base-copia <nombre_de_la_copia>
```

Entrega JSON. Devuelve `0` con cero hallazgos, `1` con inconsistencias y `2` ante configuración inválida, copia incompleta o error de conexión. Reporta IDs y campos para revisar referencias y solapamientos. Los archivos pendientes de asociar y el historial de un equipo retirado son estados legítimos. Se verificó que la ejecución con inconsistencias dejara intactos los documentos ficticios.

## Archivos modificados

| Archivos | Motivo |
| --- | --- |
| `backend/app/api/routes/tickets.py`, `backend/app/services/ticket_service.py` y `adjuntos_service.py` | Validación de asignación y reapertura, alta transaccional, reintentos y asociación de archivos. |
| `backend/app/schemas/inventario.py` y `backend/app/services/inventario_service.py` | Control con la versión existente y escritura transaccional del responsable con su historial. |
| `frontend/src/paginas/panel/FichaEquipo.tsx`, `frontend/src/componentes/dominio/MultimediaChat.tsx`, OpenAPI y tipos del cliente | Envío de la versión del formulario y de la clave de cada carga. |
| `backend/app/scripts/verificar_integridad.py` | Comprobación de referencias e intervalos en una copia. |
| `backend/tests/test_integridad_tickets_inventario.py`, `test_comprobador_integridad.py` y `test_explain_tickets_inventario.py` | Regresiones, comprobación de la consola y mediciones del inventario. |


## Resultados y alcance

- **Confirmado.** Aprobaron 93 pruebas de regresión y 13 de destinos y presentación, con 18 subpruebas adicionales. Las pruebas parametrizadas secuenciales y concurrentes ejecutan el comprobador contra MongoDB al terminar cada escenario. En todos los escenarios válidos obtuvieron cero inconsistencias. [Regresión](10-regresion-final.txt), [destinos y presentación](11-destinos-y-presentacion.txt).
- **Confirmado.** Compilación con TypeScript y Vite y verificación con ESLint aprobadas. [Frontend](08-frontend.txt).
- **Confirmado.** La consola distingue una copia válida limpia, una copia con tres inconsistencias ficticias y una copia inexistente. [Comprobador final](13-comprobador-final.txt).
- **Riesgo posible.** Un fallo entre confirmar el alta y emitir un aviso puede dejar el ticket guardado sin que se publique ese aviso. El traspaso de estado y los avisos no comparten una transacción con Redis. La combinación de `Deshacer` una importación y vincular ese equipo desde otra solicitud no se verificó como una sola operación concurrente.
- **Riesgo posible.** El incremento es atómico sobre el documento del contador. El código definitivo tiene protección única. El esquema no impone unicidad sobre `contadores.clave`; la inicialización simultánea de un contador anual en despliegues múltiples no quedó cubierta por un ensayo repetido de arranque.
- **No verificado.** Datos reales, carga institucional y pruebas en navegador. La interfaz conserva sus estilos y navegación. [Cierre del laboratorio](14-cierre-laboratorio.txt).
