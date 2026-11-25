# Autorización del API

## Fase A

La rama seguridad/autorizacion se separó de 328e12d. Incorpora la línea base dce0529 y la rama de sesiones e128e79. Se trabajó en una copia Git y un proyecto Docker independientes. No se encontró AGENTS.md en el repositorio ni en sus directorios superiores. La topología anterior se obtuvo del API efectivo, incluida la expansión de routers de FastAPI. [Git](00-git.txt), [inventario previo](03-topologia-previa.txt), [comparación de rutas](02-rutas-previas.txt).

| Método y ruta | Situación confirmada | Ajuste |
| --- | --- | --- |
| GET /api/health | Sonda pública con entorno, zona horaria, configuración de IA y ClamAV. | Devuelve el estado general. Responde 503 si MongoDB o Redis no están disponibles. El detalle de configuración se consulta como administrador en GET /api/health/configuracion. |
| POST /api/instalacion/administrador | Alta pública sin token ni límite dedicado. El índice parcial existente ya protegía al administrador principal y podía generar conflicto si competían dos solicitudes. | Token privado de al menos 32 caracteres, cinco solicitudes por minuto y manejo explícito del conflicto. Se exige que Redis esté disponible para aplicar el límite. |
| GET /api/adjuntos/{id} | La autorización variaba por tipo y podía ejecutar dos lecturas completas del ticket. | Aplica una comprobación de acceso al ticket y limita los archivos al directorio de subidas. El navegador recibe la descarga con nombre saneado, MIME verificado y sin caché compartida. |
| GET /api/usuarios/buscar y búsquedas relacionadas | Tres búsquedas usaban texto en expresiones regulares sin escapar. Un término de solo puntuación también podía convertirse en una búsqueda vacía. | Texto literal en MongoDB y condición normalizada solo si hay caracteres que buscar. Se escapó además la categoría en sugerencias de conocimiento. |
| GET /api/activos, GET /api/activos/{id} y lecturas de inventario asociadas | Una sesión de trabajador podía consultar datos internos de equipos ajenos. | Se exige el permiso de inventario existente. El portal conserva Mis equipos y el reporte de equipos compartidos de su oficina. |
| POST /api/exportaciones | El tipo auditoria se podía exportar con permisos delegados aunque la consulta directa exigiera administrador. Los filtros llegaban como objetos libres. | Auditoría reservada a administradores por decisión del usuario. Se verifica también el listado y la descarga del archivo histórico. Los filtros expresan valores escalares y listas de texto. |
| DELETE /api/ia/asistente/conversaciones/{id} | El filtro de propietario protegía la conversación, pero la ruta confirmaba que la había eliminado aunque no coincidiera ningún documento. | Responde 404 cuando no se elimina una conversación propia. |
| WebSocket /api/ws/notificaciones | El canal común podía enviar identificadores de fotos ajenas y dominios internos al trabajador. | El trabajador recibe sus notificaciones y avisos generales de recarga para su portal, sin identificadores ajenos ni dominios internos. |
| Comando de datos de demostración | Permitía intentar cargar datos con credenciales de demostración en producción. | Comando y funciones de carga y eliminación rechazan producción. El arranque detecta la cuenta conocida y registra un aviso sin credenciales. |

## Rutas públicas y excepciones

La prueba recorre métodos HTTP efectivos, incluso los que no figuran en OpenAPI. La lista blanca contiene GET /, GET /api/salud, GET /api/health, GET /api/publico/configuracion, GET /api/instalacion, POST /api/instalacion/administrador, POST /api/auth/login y POST /api/auth/refresh. La configuración pública contiene los datos institucionales que usa el login. Refresh exige su cookie y CSRF. El alta inicial exige token y límite. La documentación interactiva existe solo fuera de producción. Los dos WebSocket verifican sesión antes de suscribirse o emitir y el de ticket aplica el acceso al caso. [Prueba de políticas](../../../backend/tests/test_politica_autorizacion.py).

## Descargas y reglas por rol

| Ámbito | Regla |
| --- | --- |
| ticket | Sin vínculo, descarga quien lo subió. Vinculado, el trabajador necesita acceso al ticket y el personal TI conserva su acceso operativo. |
| nota o nota interna vinculada | Solo personal TI. Si el archivo aún está sin vincular, descarga quien lo subió. |
| kb | Cualquier sesión puede leer un adjunto compartido de conocimiento. Si tiene vínculo a un ticket se aplica también su autorización. |
| Ámbito histórico ausente | Se trata como ticket. El vínculo conserva el acceso al caso. Si no hay vínculo, solo descarga quien lo subió. |

La matriz utiliza dos oficinas y roles de administrador, dos técnicos, dos trabajadores y una petición sin sesión. Comprueba tickets, adjuntos, equipos, usuarios, ambas IA, reportes, exportaciones y auditoría. Los técnicos conservan acceso a tickets de otras oficinas. El cargo de administrador no habilita conversaciones ajenas. Un trabajador puede editar datos propios admitidos sin elevar su rol, permisos o privilegios. Los identificadores de ruta inválidos se validan antes de consultar documentos. [Matriz](../../../backend/tests/test_autorizacion_matriz.py).

## Riesgos y límites

- **Confirmado.** La rama conserva los permisos delegables y la jerarquía principal, con la restricción de auditoría que autorizó el usuario. El token de instalación se genera al iniciar una instalación nueva con el script. Para una instalación vacía cuyo archivo de entorno ya existe debe configurarse el token en el servidor.
- **Riesgo posible.** Los adjuntos de conocimiento compartidos no tienen vínculo directo con la visibilidad de un artículo. Vincularlos a borradores o artículos privados necesitaría definir esa relación de datos y revisar los archivos que ya existen. El arranque advierte de una cuenta demo preexistente. Su revisión en un despliegue real corresponde a quien administra las cuentas.
- **No verificable en este laboratorio.** La política de encabezados en el proxy definitivo y la suite completa del repositorio. La evidencia se obtuvo con bases y cuentas ficticias.

## Resultados

- Aprobadas 10 pruebas de la ejecución conjunta. Se verificaron 197 operaciones HTTP, dos WebSocket y 62 combinaciones de método, recurso y rol. Se incluyeron carreras de instalación, validación de filtros, descarga segura, campos de cuenta no permitidos y reportes históricos de auditoría. [Ejecución final](20-matriz-y-politica-final.txt), [revisión de expresiones y consultas](19-regex-y-filtros.txt).
- La primera ejecución de la matriz detectó que el borrado remoto de una conversación de Análisis IA devolvía éxito aunque no la borraba. La corrección comprobó que el dueño conserva su conversación. Los otros desacuerdos de estado iniciales correspondían a denegaciones existentes con HTTP 403 o 404. [Primera matriz](06-matriz-y-websocket.txt), [repetición](12-matriz-reintento.txt).
- La API aislada quedó saludable con la misma sonda HTTP que usa Compose. En una segunda instancia aislada configurada como producción, el arranque avisó sobre la cuenta demo, el comando de carga fue rechazado con código 2 y la documentación interactiva respondió 404. [Salud Docker](08-health-docker.txt), [cuerpo HTTP](09-salud-http.txt), [aviso](14-aviso-demo-arranque.txt), [comando demo](15-comando-demo-produccion.txt), [documentación](21-docs-produccion.txt).
- Aprobados TypeScript, ESLint y la comprobación de rutas del frontend. El contrato OpenAPI refleja el encabezado de instalación, la sonda y los filtros de exportación. [TypeScript](22-typescript-final.txt), [ESLint](23-eslint-final.txt), [rutas](18-verifica-rutas.txt), [OpenAPI](11-openapi.txt).

Aprobaron además 69 pruebas y seis subpruebas de diagnóstico, jerarquía, instalación, adjuntos, tickets y reportes. Esta ejecución comparte algunos casos con la matriz final. [Regresiones cercanas](10-regresiones-cercanas.txt).

El laboratorio se detuvo sin eliminar sus volúmenes. [Detención](25-detener-laboratorio.txt).
