# Verificación de seguridad de sesiones

## Base y alcance

Se retomó la rama seguridad/sesiones en 057e897, con el mismo ancestro 328e12d de la línea base de Prompt 1, registrada en estabilizacion/linea-base con dce0529. La rama ya incluía la retirada del refresh del JSON, el encabezado CSRF en refresh, bloqueo de claves conocidas y detección parcial de reutilización. Se trabajó en una copia Git y un proyecto Docker separados. No se encontró AGENTS.md en el repositorio ni en sus directorios superiores. [Estado de Git](08-linea-base-vigente.txt), [suite inicial](10-regresion-inicial.txt), [regresiones antes del cambio](11-regresion-antes-cambio.txt).

## Inventario verificado

| Elemento | Estado |
| --- | --- |
| Contraseñas | Argon2id. Parámetros por defecto 64 MiB, tres pasadas y paralelismo cuatro. La cuenta inexistente realiza una verificación del mismo costo y recibe el mismo 401 que una contraseña incorrecta. Las variantes de configuración generan un hash ficticio de costo equivalente al arrancar. |
| Access JWT | TTL por defecto de 15 minutos. Contiene sid. Cada petición autenticada consulta MongoDB por sesión, usuario y versión de credenciales. El cierre, cambio de contraseña, expulsión por límite y cierre remoto invalidan la sesión sin esperar 15 minutos. |
| Refresh JWT | TTL por defecto de 7 días. MongoDB guarda SHA-256 del token y una huella anterior. El escenario de segunda pestaña recompone el JWT con la firma del servidor y los metadatos de emisión, verifica que la huella corresponda y consume la gracia mediante una actualización atómica. No se escribe el JWT completo en MongoDB. |
| ma_refresh | HttpOnly, SameSite=lax y Path=/ por defecto. Secure depende de COOKIE_SECURE y el perfil público lo activa. |
| ma_csrf | Legible por el navegador para el doble envío. Igual SameSite, Path y configuración Secure. El valor se mantiene durante la renovación de una misma sesión y se vuelve a generar al iniciar una sesión diferente. |
| Contrato de respuesta | Login, renovación y alta inicial devuelven el access y los datos de sesión. El refresh se entrega únicamente en ma_refresh. OpenAPI documenta el modelo sin refresh y el frontend usa cookies con credenciales. |

## Cambios

- JWT_REFRESH_GRACE_SECONDS queda en 5 por decisión del usuario. Acepta de 0 a 30 segundos. Con 0, se desactiva la repetición. Dentro del plazo, solo la generación inmediatamente anterior se admite una vez y recibe la rotación vigente de la misma sesión. Las demás reutilizaciones de un refresh firmado y aún vigente provocan la revocación de su familia y un evento de auditoría sin credenciales. Los tokens caducados se rechazan antes de esa comprobación.
- Se conserva el doble envío del CSRF y la comparación contra la sesión. El cierre de sesión autenticado también exige encabezado. El cliente usa el CSRF de la cookie al recargar y serializa entre pestañas si el navegador ofrece Web Locks. Puede renovar antes de repetir un cierre de sesión cuando el access venció.
- Se mantuvo la validación previa de SECRET_KEY en producción y se ocultó la entrada en errores de configuración. No se necesita migrar claves guardadas ni cerrar todas las sesiones. Se admite el refresh vigente de las sesiones anteriores. La repetición de una rotación anterior a esta versión carece de metadatos para recuperar el token vigente.
- Los eventos de reutilización se guardan también para trabajadores. La ventana histórica y los filtros de visibilidad de la auditoría corresponden a su rama específica. El login conserva su diseño. Se ocultaron credenciales ficticias vencidas que aparecían en la salida heredada de la primera prueba.

## Hallazgos y límites

- **Confirmado.** El access está vinculado a una sesión en MongoDB. La revocación no requiere reducir su TTL ni incorporar una comprobación nueva en Redis. Se mantiene el límite de tres sesiones y el bloqueo de intentos.
- **Riesgo posible.** El arranque de Uvicorn confía en encabezados del proxy. La API utiliza la dirección de la petición, y el perfil público retira el puerto directo de la API. La prueba de aplicación comprueba que el encabezado enviado por el cliente no cambia el bloqueo. La confianza del proxy y el acceso de red requieren verificación en el despliegue de Prompt 9.
- **No verificable en este entorno.** La configuración efectiva del proxy y los atributos de la cookie recibida por el navegador con HTTPS y el dominio de la instalación definitiva.

## Pruebas ejecutadas

- La suite inicial pasó 19 casos. Las dos regresiones nuevas fallaron antes de la corrección, al buscar la renovación compartida y el CSRF en el cierre. [Suite inicial](10-regresion-inicial.txt), [regresiones iniciales](11-regresion-antes-cambio.txt).
- La prueba concurrente inició dos solicitudes con la misma sesión y ambas obtuvieron HTTP 200. La segunda devolvió la cookie vigente de la misma familia. Una presentación adicional recibió 401, revocó la sesión y quedó auditada. Un primer ensayo con HTTPX produjo dos cookies homónimas en la propia jarra del test. La repetición comparó las cookies de las respuestas y aprobó los cuatro casos nuevos. [Primer diagnóstico](15-diagnostico-gracia.txt), [pruebas nuevas](17-concurrencia-y-medicion.txt).
- Login inválido. En 25 solicitudes por grupo, la mediana fue 1.510,15 ms con cuenta existente y 1.307,71 ms con cuenta inexistente. Ambas rutas devolvieron exactamente el mismo 401. El laboratorio registró carga simultánea y el recorrido con cuenta existente todavía incluye una escritura adicional de auditoría. Las medianas del endpoint pueden diferir aunque el costo de Argon2 sea equivalente. [Salida de la medición](17-concurrencia-y-medicion.txt).
- En Chromium se ejecutó el cliente TypeScript real contra la API y MongoDB aislados. Se comprobó login, cookie HttpOnly, expiración real del access de prueba, renovación en dos pestañas y logout. También se verificaron las denegaciones sin CSRF en POST, PATCH, PUT, DELETE y refresh. El comando reproducible desde frontend es node ./tools/verificar-sesion-navegador.mjs con la API ficticia del laboratorio en 18100 y un access de un minuto. [Recorrido del cliente en Chromium](30-playwright-cliente-http-final.txt).
- TypeScript, ESLint, generación del contrato HTTP y verificación de rutas completados. [TypeScript](18-typescript.txt), [ESLint](19-eslint.txt), [OpenAPI](16-openapi.txt), [rutas](29-rutas.txt).
- La regresión ampliada aprobó 46 casos. Su único fallo fue la duplicación de cookies en el test concurrente, verificada y resuelta en la ejecución independiente. Con el ensayo adicional de bloqueo se aprobaron 50 casos distintos, incluidos expiración, reutilización, revocación al cambiar contraseña, cierre remoto, límite de tres conexiones y el contador de intentos ante encabezados variables en la aplicación. [Regresión ampliada](13-regresion-final.txt), [repetición independiente](17-concurrencia-y-medicion.txt).
- La compilación de producción pasó en Docker Linux. Los dos comandos de compilación en Windows fallaron por un archivo temporal bloqueado por esbuild. [Linux](24-build-linux.txt), [primer intento en Windows](22-build-previo.txt), [segundo intento en Windows](20-build.txt).

La interfaz compilada también pasó en Chromium. El recorrido parte de la pantalla de login, inspecciona la cookie y el JSON, comprueba los rechazos sin CSRF, deja vencer el access, recarga dos pestañas y cierra desde el menú de cuenta. Ambas pestañas pierden la sesión. Los intentos de desarrollo agotaron su tiempo de carga antes del login. [Recorrido de interfaz](27-playwright-linux.txt), [arranque de desarrollo](21-playwright-reintento.txt).

El ensayo adicional confirmó que un login válido se rechaza mientras sigue activo el bloqueo por intentos en Redis. [Bloqueo de cuenta](32-bloqueo-cuenta.txt).

La suite completa del repositorio y el despliegue definitivo siguen sin verificar.

El laboratorio se detuvo después de las pruebas y se conservaron sus volúmenes aislados. [API](33-detener-api-ficticia.txt), [MongoDB y Redis](34-detener-laboratorio.txt).
