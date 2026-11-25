# Integración de la conservación de auditoría

La aplicación conserva los registros sin plazo por defecto. `AUDITORIA_PLAZO_REVISION_DIAS` permite señalar registros antiguos para revisión. La opción no borra ni archiva eventos. Se quitó el vaciado de auditoría del panel y de la API y se retiró la purga de auditoría del worker. Los filtros y la exportación mantienen el acceso de administrador. La navegación por fecha e identificador evita repetir eventos al recorrer páginas.

El archivo original de la migración `m022` permanece intacto. Si estaba pendiente, el ejecutor registra explícitamente su omisión para evitar que elimine auditoría durante el arranque. La migración `m028_conservacion_auditoria` retira el índice de 15 días solo cuando tiene la propiedad TTL y mantiene cualquier índice homónimo ordinario. Agrega dos índices de consulta. La cronología usa el identificador completo para admitir la futura migración de IA con el mismo prefijo numérico.

MongoDB puede haber eliminado eventos en una instalación que ya aplicó el TTL, ejecutó la purga o usó el vaciado. La recuperación de esos eventos requiere un respaldo que los contenga. Las pruebas se limitaron al laboratorio. La suite global y el rendimiento del candidato integrado con el conjunto de ramas pendientes quedan por verificar.

- [Estado inicial](00-linea-base.txt)
- [Regresiones antes y después](01-regresion.txt)
- [Frontend, rutas y navegador](02-frontend-y-contrato.txt)
