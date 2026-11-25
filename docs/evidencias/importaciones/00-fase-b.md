# Integridad de la importación · Fase B

La rama `integridad/importaciones` incorpora la línea base y el ensayo de restauración de los Prompts 1 y 2. La corrección se validó en MongoDB `rs0` de un nodo con datos ficticios. La vista previa ahora solo calcula la zona de destino. Una zona nueva se crea junto a la primera fila válida que llega a confirmarse. «Deshacer» mantiene el bloqueo del lote completo ante cambios posteriores o tickets vinculados. [Fase A](00-fase-a.md), [ensayo de recuperación](../respaldos/19-ensayo-final.txt).

## Confirmado

| Escritura | Cómo se guarda |
| --- | --- |
| Zona, oficina y conjunto | Se resuelven dentro de la transacción de la fila. Un alta y la numeración del equipo se revierten si la fila falla. |
| Perfil y responsable | El perfil faltante, los vínculos y el historial usan la misma sesión de MongoDB que el equipo. |
| Equipo y metadatos | La creación o actualización, sus sugerencias de catálogo, la auditoría y el registro de progreso se guardan juntos. |
| Responsable común del conjunto | Se reconcilia en una transacción por conjunto después de las filas confirmadas. Así, la primera fila no cambia por anticipado el responsable que heredaría otra. |
| Cierre del lote | Guarda los contadores y la auditoría final. Las filas inválidas y las excepciones de fila tienen detalle. Un lote con errores aparece como `confirmado_con_errores`. |
| Avisos Redis | El Change Stream agrupa y publica escrituras confirmadas. Se comprobó en MongoDB que el equipo de la fila abortada no apareció en el stream. |

La confirmación reserva el lote y pasa de `previsualizado` a `confirmando` con una condición atómica. La segunda solicitud concurrente recibe HTTP 409. Una fila ya confirmada se reconoce por el registro de progreso escrito en su misma transacción. Si se interrumpe el cierre, se puede repetir la solicitud con la misma opción de crear perfiles. Si se detiene abruptamente el proceso y no alcanza a liberar la reserva, el vencimiento existente de la reserva es de 30 minutos desde la última renovación. Si MongoDB devuelve un resultado de commit incierto después de sus reintentos, el servidor pide reintentar el cierre conservando el progreso.

Cada fila usa `with_transaction` con una lectura de instantánea y confirmación mayoritaria. Se configuraron 10 s de límite para el comando de confirmación. Los reintentos y la duración de transacciones siguen limitados por PyMongo y MongoDB. Las filas válidas conservan los IDs e historial durante una reimportación. Los registros antiguos con `omtidos` se leen sin migración.

«Deshacer» elimina únicamente los equipos nuevos del lote que todavía pertenecen a ese lote. Los equipos actualizados, los cambios posteriores por fecha o versión y los tickets vinculados bloquean la reversión completa. Se conserva el historial de asignaciones y auditoría, así como los perfiles, oficinas, zonas y conjuntos. Los nuevos contadores se verifican con consultas directas a las colecciones.

## Pruebas

- [Fallo reproducido al completar la asignación](02-rollback-antes.txt) y [fallo antes de crear el equipo](09-rollback-alta-antes.txt). Quedaban equipos, perfiles, oficinas o conjuntos sin que la API los contara como creados.
- [Reintento y reserva antes de la corrección](07-atomicidad-antes.txt), [vista previa, filas inválidas y reanudación antes de la corrección](12-decisiones-antes.txt) y [bloqueo por versión antes de la corrección](15-version-antes.txt).
- [Primer pase de 23 casos](11-atomicidad-despues-inicial.txt), ejecutado con los cambios locales de Fase B. La regresión final aprobó 75 casos en 4 min 24 s. [Regresión final](14-regresion-final.txt).
- [TypeScript, Vite y ESLint](13-frontend.txt), ejecutados con los cambios locales de la interfaz.
- [Cierre del laboratorio](16-cierre-fase-b.txt).

## Riesgos y alcance de verificación

- **Riesgo posible.** Si el proceso cae entre el commit y la publicación, puede perderse el aviso Redis. El dato confirmado sigue en MongoDB.
- **Riesgo posible.** Un ticket agregado por otro flujo exactamente entre la lectura de vínculos y el commit de «Deshacer» no comparte la sesión de esa reversión. La prueba cubre vínculos ya registrados y ediciones de los documentos de equipo.
- **No verificado.** Carga cercana al límite de BSON de un documento de MongoDB, acceso en un navegador institucional y despliegue sobre la base real.

La pantalla conserva su diseño. En el historial se distingue «con errores» y «en proceso». No se aplicaron migraciones, no se cambió la unicidad del código patrimonial y no se desplegó la rama.
