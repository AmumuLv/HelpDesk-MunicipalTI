# Integración de tickets, commit 1

La rama `integracion/tickets-ia` parte de `infra/rendimiento-guia`, en `0a7d3e2`. Los cambios proceden del árbol local `tickets/flujo-y-conjuntos`. En los cruces se conservaron las transacciones de alta y adjuntos, la descarga autorizada y el escape de búsquedas de la base.

La regresión usa MongoDB en réplica y Redis del proyecto de pruebas `helpdesk-integracion-tickets`, con datos ficticios. Crea reportes con sesiones de trabajador, técnico y administrador; compara las vistas y verifica la categoría histórica, el cierre con fecha legada y el filtro combinado de sin categoría y sin asignar. El mismo archivo se ejecutó contra la base y el candidato.

- [Estado inicial](00-linea-base.txt)
- [Ejecución de la regresión antes y después](01-regresion.txt)
- [TypeScript, ESLint y rutas](02-contratos-y-frontend.txt)

## Resultado de la corrida ampliada de la base

La corrida de `test_integridad_tickets_inventario.py`, `test_flujos_combinados_roles.py` y `test_destinos_reales_ticket.py` terminó con código 1 y diez fallos antes de la integración. Siete corresponden a pruebas de roles que esperan poder crear la cuenta inicial sin configurar el token y reciben 503 o 429. Los otros tres corresponden a una reapertura con respuesta 401 y a dos verificaciones del directorio de adjuntos. Se conserva aquí el resumen de esa corrida. Queda pendiente repetirla con sus precondiciones en el candidato.

Este commit integra la bandeja y el contrato que usa. La unificación de conteos y la revisión del plazo de SLA aplicable a cada estado corresponden a las siguientes tareas.
