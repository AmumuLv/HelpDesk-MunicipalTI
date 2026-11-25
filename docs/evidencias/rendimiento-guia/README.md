# Rendimiento y guía de instalación institucional

## 1. Diagnóstico y línea base

La rama local `infra/rendimiento-guia` parte de `da90981` (producción), que contiene `a40023e` (respaldos). Se incorporó `9a8063c` (sesiones, autorización y rendimiento asíncrono) antes de probar el conjunto. Se conservaron los cambios transaccionales de tickets en la integración. Se trabajó en un árbol Git nuevo con un proyecto Docker ficticio, volúmenes separados y puertos de loopback. No se encontró `AGENTS.md` aplicable. [Fase A](00-fase-a.txt).

### Condiciones de las mediciones

Windows 11 Pro 10.0.26200 con WSL 2, Intel Core i7-1165G7 de 4 núcleos físicos y 8 hilos, aproximadamente 16 GiB de RAM y SSD NVMe de 512 GB. Docker Desktop asignó 8 CPU lógicas y 8 221 052 928 bytes de RAM, aproximadamente 7,66 GiB. Docker Engine 29.8.1, Compose v5.5.1 y k6 v1.5.0. El motor tenía otros contenedores activos durante el ensayo. Las condiciones, versiones y huellas corresponden a todas las mediciones de este directorio. [Inventario de ejecución](10-condiciones.txt).

## 2. Hallazgos

| Clasificación | Hallazgo |
| --- | --- |
| **Confirmado** | 300 solicitudes medidas después del calentamiento, sin errores, repartidas entre la bandeja, la exportación Excel de tickets y la generación PDF individual. Se usaron credenciales reales del proyecto ficticio y HTTPS local. [Resultados](15-resultados.md) |
| **Confirmado** | Con 30 solicitudes concurrentes, p95 de 2,61 s para bandeja, 57,88 s para Excel y 8,72 s para PDF. El Excel es la operación más lenta de las tres medidas. [k6](11b-k6.txt) |
| **Confirmado** | ClamAV fue el mayor consumidor de RAM en reposo y bajo carga. Mediana en reposo de 1 019 MiB y pico muestreado bajo carga de 1 023 MiB. El pico de la API fue 839,5 MiB. Al reiniciar ClamAV con las firmas ya persistidas, el pico muestreado fue 946,2 MiB y la sonda pasó a saludable a los 42,94 s. La descarga inicial de firmas quedó fuera de ese muestreo. [CSV y tabla](15-resultados.md) |
| **Confirmado** | Una nueva compilación completa se bloquea porque apk actualiza libxml2 de `2.13.9-r2` a `2.13.9-r3` y el Dockerfile ClamAV exige la revisión anterior exacta. La compilación separada de Caddy se interrumpió al verificar una dependencia en `sum.golang.org` por tiempo de espera TLS. El laboratorio usó las imágenes locales de ClamAV, Caddy y MongoDB, y las imágenes de API, worker y web generadas en la prueba. [Compilación completa](01-arranque.txt) · [Web y Caddy](06-build-y-arranque.txt) · [Huellas](10-condiciones.txt) |
| **Confirmado y corregido** | Al integrar las ramas, `mongo-migrar` rechazó el arranque porque su configuración de producción carecía de `SECRET_KEY`. Se pasó la clave de la instalación al migrador y se conservó la validación de producción. MongoDB y Redis también rechazaron archivos de secreto con CRLF. El generador se corrigió para emitir LF. [Secretos](08-secretos-formato.txt) · [Arranque corregido](08c-migrador.txt) |
| **Riesgo posible** | Las ráfagas breves, una distribución de datos sencilla y dos iteraciones por cliente virtual limitan la interpretación de p99 y de capacidad sostenida. El volumen con uso real de adjuntos y una distribución distinta de tickets podrían cambiar el orden de costos. |
| **No verificable** | Instalación desde cero en un host o VM limpia, reinicio físico y dominio público. El motor local es compartido y la consulta a Hyper-V fue denegada. La compilación limpia también tiene los bloqueos anteriores. [Condiciones](10-condiciones.txt) |

## 3. Archivos modificados y motivo

- `compose.produccion.yml` entrega la configuración requerida al migrador separado. `compose.rendimiento.yml` reserva subredes para el laboratorio cuando el pool del motor está agotado.
- `tools/preparar_laboratorio.py` genera secretos ficticios y una configuración aislada. `tools/laboratorio_rendimiento.py` registra una cuenta, prepara datos ficticios, verifica operaciones por HTTPS y toma muestras de Docker.
- `tools/carga_rendimiento.k6.js` y `tools/medir_rendimiento.py` ejecutan los nueve escenarios y recolectan latencias y errores. `tools/medir_consultas_rendimiento.py` calcula planes y compara un índice candidato. `tools/resiliencia_rendimiento.py` registra fallos controlados y recuperación.
- La migración `030_indice_antiguedad_tickets` incorpora el único índice elegido al finalizar el ensayo. Es compuesto y no declara unicidad.
- La [guía institucional](../../GUIA_INSTALACION_INSTITUCIONAL.md) describe instalación, importación, HTTPS, respaldos, actualización, reversión y diagnóstico. El README principal enlaza la guía.

## 4. Pruebas y evidencias

La semilla parte de un equipo y un ticket creados por API, utiliza un usuario ficticio con equipo asignado y añade documentos ficticios con claves y vínculos distintos. Se confirmaron 5 000 equipos y 1 000 tickets directamente en MongoDB con su cuenta de aplicación. Se descargó un Excel y un PDF y se verificaron sus firmas. Redis devolvió `NOAUTH` a la conexión anónima. k6 abrió una sesión nueva en cada escenario, validó el certificado local y calentó con tres solicitudes excluidas del conteo. Cada nivel de 5, 15 o 30 clientes virtuales hizo dos iteraciones por cliente, para 10, 30 y 60 solicitudes por celda. [Preparación](09b-semilla.txt) · [Verificación final de datos](09c-semilla-final.txt) · [Carga y CPU/RAM](15-resultados.md).

| Concurrencia de bandeja | p95 histórico del README | p95 de este ensayo |
| ---: | ---: | ---: |
| 5 | 1,19 s | 0,58 s |
| 15 | 5,76 s | 0,90 s |
| 30 | 9,16 s | 2,61 s |

Los valores históricos son referencias. El README registra 50, 150 y 300 lecturas por nivel en otra configuración. Cambian el número de iteraciones, datos y condiciones de ejecución. La diferencia entre cifras no mide la ganancia atribuible a un cambio concreto.

### Planes e índices

El plan de la bandeja original leyó 1 000 documentos y devolvió 25. El recuento separado leyó los mismos 1 000 documentos. El reporte Excel sin filtro leyó los 1 000 y los ordenó en MongoDB.

| Medición pareada en copias ficticias | Control | Índice por fecha e ID |
| --- | ---: | ---: |
| Documentos examinados para la primera página de 25 tickets, sobre 5 000 | 5 000 | 25 |
| Mediana de 12 lecturas de la primera página | 46,56 ms | 2,57 ms |
| Mediana de 12 lecturas del reporte completo | 251,62 ms | 233,89 ms |
| Mediana de inserción de 1 000 tickets, cuatro pares y orden alternado | 156,66 ms | 179,89 ms |

El candidato agrega un costo aproximado del 15 % en esa escritura por lotes. La primera ejecución usó orden fijo y sus tiempos de escritura se conservan como evidencia de un protocolo descartado. La ejecución pareada excluyó el calentamiento y alternó el orden de los lotes. [Primera ejecución](12-explain.txt) · [Lectura y escritura pareadas](18-explain-pareado.txt).

El migrador autenticado probó la revisión 030 con el archivo nuevo montado temporalmente en la imagen del laboratorio. Dos ejecuciones conservaron una entrada de migración. El plan real examinó 25 de 1 000 tickets, y se conservaron los 1 000 tickets y 5 001 equipos tras la importación. La primera verificación falló por intentar leer la colección con atributo iniciado en guion bajo. La consulta corregida mediante la clave de la colección pasó. [Migración](21-migracion-indice.txt) · [Comprobación de MongoDB y primera repetición HTTP](22-indice-comprobacion.txt).

La primera repetición HTTP con el índice dio p95 de 0,44 s, 3,90 s y 7,80 s con 5, 15 y 30 concurrentes, con 100 respuestas correctas. Las dos primeras series se ejecutaron antes y después de otros trabajos del laboratorio. En la serie alternada de 30 concurrentes, ambas ejecuciones con el índice oculto dieron p95 de 5,02 y 4,99 s. Con el índice visible dieron 4,23 y 3,82 s. Las cuatro ráfagas completaron 240 solicitudes sin errores. Se mantuvo el índice únicamente por el beneficio en la primera página y esta repetición de la bandeja. La generación del Excel no forma parte de esa mejora. [Medición alternada](24-http-alternado.txt).

Para repetir las mediciones en el laboratorio, ejecuta `py tools/laboratorio_rendimiento.py sembrar $secretos` y luego `py tools/medir_rendimiento.py $secretos docs/evidencias/rendimiento-guia` desde una copia nueva. El generador de tablas lee las salidas de k6 y los CSV sin descartar las salidas completas.

### Resiliencia

| Escenario | Durante el fallo | Recuperación medida |
| --- | --- | --- |
| MongoDB detenido | Salud HTTP 503 en 17,28 s. Bandeja HTTP 500 genérico en 17,54 s. | 6,14 s desde el arranque del contenedor hasta salud y bandeja correctos. |
| Redis detenido | Salud HTTP 503 en 11,95 s. La bandeja autenticada siguió en HTTP 200. | 7,03 s desde el arranque hasta recuperar ambas respuestas. |
| Worker detenido y Redis reiniciado | Bandeja HTTP 200. Una tarea diferida permaneció en la cola después de reiniciar Redis. | Al volver ARQ, la tarea salió de cola y registró resultado. |
| Siete contenedores detenidos y arrancados | Interrupción planificada del proyecto ficticio. | 92,01 s desde la orden de arranque hasta salud y bandeja correctos. |

El 500 de MongoDB incluye «Ocurrio un error inesperado. Intenta de nuevo o contacta al administrador.». El error se presentó dentro del tiempo de la sonda. La tarea de ARQ prueba un caso de persistencia. Tras el reinicio se conservaron los conteos de 5 000 equipos y 1 000 tickets y se reabrió el ticket de muestra. [Salida de resiliencia](13-resiliencia.txt) · [Muestreo de reinicio de ClamAV](14-reinicio-clamav.txt).

La prueba de importación descargó la plantilla XLSX, cargó un CSV ficticio y confirmó una fila válida como equipo nuevo. El perfil de respaldo autenticado produjo un volcado MongoDB de 368 KiB, según la unidad mostrada por la utilidad. [Importación CSV](16-importacion.txt) · [Volcado autenticado](17-volcado-auth.txt).

El cliente Schannel rechazó el certificado interno porque desconocía su estado de revocación. La guía usa la sonda de Python/OpenSSL con la CA local, verificación de nombre y parada exclusiva del proyecto. [Primer cliente Windows](25-validacion-cierre.txt) · [Sonda TLS y cierre](27-https-y-parada.txt).

## 5. Pendientes

- Validar ClamAV con una revisión compatible y ensayar la compilación completa con Caddy en una VM o equipo recién instalado.
- Repetir la restauración integral y una actualización con reversión en la versión aprobada. El prompt 2 y la fase de producción documentan sus ensayos previos por separado. [Respaldo y restauración previos](../../RESPALDOS_FASE_A.md) · [Validación previa del perfil](../produccion/00-informe.md).
- Probar el arranque después de un reinicio físico y el acceso HTTPS desde otro equipo con el dominio institucional. No se reinició el host compartido ni se publicó el laboratorio en Internet.

## 6. Estimaciones del servidor

| Nivel orientativo | CPU y RAM estimadas | Almacenamiento operativo |
| --- | --- | --- |
| Mínimo para un piloto que se medirá en el destino | 4 núcleos físicos modernos y 16 GiB de RAM del host. Con virtualización, partir de 8 GiB asignados al motor. | SSD. Presupuestar por separado sistema, imágenes, MongoDB, archivos y temporales. |
| Recomendado para validar carga sostenida y reportes | 8 núcleos físicos modernos y 32 GiB de RAM del host. Con virtualización, partir de 16 GiB para el motor. | SSD NVMe con margen para crecimiento y un destino de respaldo separado. |

El mínimo se aproxima al equipo del ensayo. El recomendado deja más margen para el tiempo de CPU de las exportaciones y para picos de memoria como los medidos en ClamAV y la API. Ambas cifras son estimaciones. Los volúmenes de trabajo medidos tras el reinicio ocuparon unos 217 MiB en MongoDB, 167 MiB en firmas y 12 MiB en datos de API. Para dimensionar disco, mide la carga de archivos retenidos, las imágenes, los temporales y la tasa de crecimiento institucional. [Medición de volúmenes](14-reinicio-clamav.txt). Usa UPS, monitorización de espacio y una ventana de mantenimiento. Un i3 de 8 GB queda sin validar. Los niveles 5, 15 y 30 son solicitudes concurrentes observadas.

## 7. Diseño

El diseño funcional de la aplicación se conserva. El trabajo modifica la integración de infraestructura, el laboratorio y la documentación.
