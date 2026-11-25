# Rendimiento asíncrono con sesiones y autorización

## Diagnóstico y línea base

La rama ya contenía la optimización y las pruebas históricas de Argon2 y PDF. Se comparó la revisión con los Prompts 4 y 5 (`9951b99`) con la integración de rendimiento (`1c5b45a`). La integración conserva el hash sombra, la rotación con gracia, CSRF, los controles de sesión y la autorización. La revisión de rendimiento añade la ejecución acotada de las verificaciones Argon2, incluso para cuentas inexistentes.

Docker vio 8 CPU lógicas y 7,66 GiB de RAM en un i7-1165G7. Se usó la misma imagen del API, un proceso Uvicorn por contenedor, proyectos Compose aislados y datos ficticios. El cliente midió por HTTP desde un contenedor separado, con cuatro sondeos a intervalos de 50 ms. El lote Excel llegó a la fase real de carga y análisis, con 12 000 filas. El PDF se generó con el servicio real de informes consolidados y una tabla sintética de 3 000 filas, tras dos renders pequeños de calentamiento.

## Hallazgos confirmados

| Operación | p50 salud (s) antes → después | p95 (s) antes → después | Máximo (s) antes → después | Duración de la carga (s) antes → después |
| --- | ---: | ---: | ---: | ---: |
| 20 inicios de sesión | 0,2333 → 0,0773 | 2,6448 → 0,1689 | 2,6448 → 0,9037 | 3,778 → 5,814 |
| Excel, 12 000 filas | 0,1057 → 0,0576 | 3,4582 → 0,1973 | 3,4582 → 0,4221 | 3,819 → 6,968 |
| PDF, 3 000 filas | 41,1424 → 0,0313 | 41,1540 → 0,0963 | 41,1540 → 0,2420 | 41,256 → 52,912 |

El bloqueo durante el PDF inicial dejó solo cuatro muestras de salud. Después hubo 2 226. Los 20 ingresos devolvieron HTTP 200 en ambas versiones. La validación de un archivo vacío y de un Excel inválido devolvió HTTP 422 antes y después.

El pico de RAM del contenedor API tras los 20 ingresos pasó de 211 a 275 MiB. Se fijó un tope de prueba de 384 MiB antes de ejecutar el candidato. El tope tiene margen sobre los aproximadamente 145 MiB de partida y los 128 MiB de dos ejecuciones Argon2 de 64 MiB. Es una aserción de regresión. El pico acumulado al terminar el PDF fue de 478 MiB antes y 615 MiB después, incluyendo los procesos de render. El pico acumulado tras el Excel fue el mismo que ya se había alcanzado con los inicios de sesión en ambas corridas. No se midió el pico aislado del Excel.

## Cambios

- `auth_service.py` y `core/security.py` integran el pool de Argon2 con las verificaciones real y de sombra. Con las 8 CPU del laboratorio, el pool admite dos operaciones simultáneas. Argon2id sigue con tres pasadas, 64 MiB y paralelismo 4.
- La implementación de rendimiento conserva la generación de PDF con WeasyPrint en dos procesos. En la medición histórica, el render en hilos superó 1 s en salud. El resultado del informe sigue disponible a través del mismo flujo.
- La lectura y escritura de Excel, la creación de la carpeta de exportaciones, la escritura del archivo y su limpieza se ejecutan fuera del bucle de eventos.
- La prueba de latencia apunta a la ruta pública vigente `/api/health`. El diseño y el flujo del login se conservaron.

## Evidencias y reproducción

- [09-linea-base-integrada.txt](09-linea-base-integrada.txt) registra el fallo esperado del umbral del PDF y la medición inicial con sesiones y autorización.
- [10-medicion-integrada.txt](10-medicion-integrada.txt) registra la medición posterior y el cumplimiento de los umbrales de PDF y memoria.
- [11-regresion-directorio-antes.txt](11-regresion-directorio-antes.txt) registra el fallo de la prueba que identifica el hilo donde se crea la carpeta.
- [12-regresion-integrada.txt](12-regresion-integrada.txt) registra la ejecución de 61 regresiones.
- [14-repeticion-fallos.txt](14-repeticion-fallos.txt) registra la repetición focalizada con el mismo umbral y el estado Redis aislado por cuenta.
- [15-validacion-http-final.txt](15-validacion-http-final.txt) registra la repetición HTTP con el último commit de código. El arranque inicial excedió el plazo de salud del contenedor. Se reintentó cuando la API quedó disponible.
- [16-estado-y-cierre-laboratorio.txt](16-estado-y-cierre-laboratorio.txt) registra el estado de MongoDB y el cierre del laboratorio.

La corrida de 61 casos registró 56 aprobados y cinco fallos. Dos correspondieron a picos de latencia en ASGI, con un máximo de 3,656 s durante los inicios de sesión y 1,020 s durante el PDF. Los otros tres compartían la misma cuenta ficticia y su contador Redis. Una prueba de medianas dejaba un intento y la prueba de bloqueo reutilizaba ese contador. Los casos de autorización siguientes recibían HTTP 403 de esa cuenta. La prueba de bloqueo ahora usa una cuenta propia y conserva todas sus aserciones.

La repetición focalizada validó la mediana de login inválido y los tres casos afectados por el contador compartido. Las dos pruebas de latencia conservaron el límite original y volvieron a fallar. Para login se midió un máximo de 1,334 s y p95 de 0,875 s. Para el PDF se midió un máximo de 1,264 s y p95 de 0,45 s. Quedaron 59 de 61 casos con ejecución aprobada entre la suite y la repetición.

La repetición HTTP aprobó 20 de 20 inicios, con un pico de RAM de 274 MiB, y aceptó las 12 000 filas del Excel. Los máximos de salud fueron 4,453 s durante login y 3,014 s durante Excel. La descarga del PDF agotó el tiempo de espera de lectura del cliente, de 240 s. Al revisar el laboratorio, MongoDB también excedía sus propios 5 s de espera de salud. Esta corrida registra un fallo de la verificación. Quedó sin determinar cuánto corresponde al render y cuánto a las condiciones del laboratorio.

El primer ensayo HTTP pasó el umbral estricto de 1 s para PDF y la repetición quedó sin una descarga válida. Para el ensayo adicional en ASGI, se propone evaluar p95 de hasta 0,5 s y máximo de hasta 1,5 s durante el PDF. Las dos muestras de ASGI quedan dentro de esos valores. Esta propuesta no se aplicó. La aceptación HTTP de 1 s queda pendiente de repetición en un entorno estable.

Para repetir la medición, usar `compose.pruebas.yml` y [compose.medicion.yml](compose.medicion.yml) en un proyecto Compose nuevo. Arrancar el perfil `navegador` y ejecutar [medir.py](medir.py) desde el servicio `tests`. Pasar por entorno `MEDICION_PASSWORD` con la contraseña de la cuenta ficticia sembrada por el entorno de pruebas y `MEDICION_LIMITE_RAM_BYTES=402653184` para comprobar el tope. El guion original usó la misma credencial ficticia como dato de prueba. La versión guardada la recibe por entorno.

## Riesgos y pendientes

- **RIESGO POSIBLE.** Los procesos PDF aumentan la memoria del contenedor. El consumo conjunto de hashes y varios informes grandes depende de la concurrencia, los datos y el número de procesos API.
- **NO VERIFICABLE.** El rendimiento en un i3, con cuotas de CPU distintas o en el servidor final queda sin medir.
