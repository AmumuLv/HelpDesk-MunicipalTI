# Filtro de SLA y orden de la bandeja

La bandeja compara el plazo de primera atención para tickets nuevos y el de resolución para los demás casos abiertos. Un ticket sin el plazo aplicable figura sin configuración. Los cerrados quedan fuera de vencidos y mantienen su historial de cumplimiento. El filtro conserva el estado pedido, y la vista de críticos usa el mismo plazo para decidir si un caso está vencido.

Los encabezados envían el orden a la API y vuelven a la primera página. MongoDB ordena antes de aplicar el desplazamiento y el límite, usando el identificador como desempate. Esto estabiliza el orden para el mismo conjunto de registros. Una inserción o edición entre páginas todavía puede mover posiciones porque la bandeja usa paginación por desplazamiento.

- [Estado inicial](00-linea-base.txt)
- [Regresión antes y después](01-regresion.txt)
- [Frontend y contrato](02-frontend-y-contrato.txt)

Los reportes y las herramientas de IA se contrastarán con la bandeja en el commit de criterios compartidos.
