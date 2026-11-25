# Evidencias — tarea `seguridad/rendimiento-asincrono`

Rama: `seguridad/rendimiento-asincrono` (base `328e12d`) · Fecha de verificación: 2026-11-14/15

Todas las corridas se ejecutaron en el contenedor de pruebas:
`docker compose -f compose.pruebas.yml run --rm tests ...` (MongoDB con replica set `rs0` + Redis aislados).

| # | Archivo | Contenido |
|---|---|---|
| 01 | `01-medicion-antes-v1-muestreo-imperfecto.txt` | Primera medición «antes» (muestreador único con pausa: no detecta bloqueos entre muestras). Logins FAIL 1.404 s; PDF no detectado. Se conserva como lección de diseño del instrumento. |
| 02 | `02-medicion-antes.txt` | Medición «antes» definitiva (8 muestreadores sin pausa + calentamiento WeasyPrint). Logins FAIL **1.939 s**; PDF FAIL **62.017 s**. |
| 03 | `03-medicion-despues-run1-hilos-sin-tope.txt` | Después de mover Argon2/WeasyPrint a hilos SIN tope de concurrencia: logins FAIL 1.900 s (saturación CPU: 80 hilos Argon2 / 8 núcleos); PDF FAIL 2.546 s. |
| 03b | `03-medicion-despues.txt` | Con tope de concurrencia Argon2 (CPU/4): logins PASS 0.663 s; PDF FAIL 1.983 s (pausas de GC). |
| 04 | `04-diagnostico-gc.txt` | Diagnóstico con `gc.callbacks`: colecciones gen2 de 0.4–1.3 s reteniendo el GIL durante el render; con `gc.freeze()` máx 797 ms. Justifica el grupo de procesos. |
| 04b | `05-run-previo-con-nameerror.txt` | Corrida con bug de medición (`NameError: t0`) — se conserva por transparencia; el pico de PDF a los 101 s evidenció el coste de spawn+caché de fuentes fría en los hijos. |
| 05 | `05-medicion-final.txt` | **Medición final: 3 passed.** Logins salud máx 0.557 s (duración total 9.76 s); PDF salud máx 0.811 s, mediana 0.042 s. |
| 06 | `06-suite-completa.txt` | Suite completa tras los cambios (comando por defecto del servicio `tests`). |
| 07 | `07-tabla-resultados.md` | Tabla antes/después y resumen de cambios. |
| 08 | `08-hallazgos.md` | Hallazgos clasificados (CONFIRMADO / RIESGO POSIBLE / NO VERIFICABLE) y verificación de los requisitos de la tarea. |

Cada archivo de corrida incluye: comando literal, fecha, commit, rama y salida completa, más el código de salida.


## Actualización con los Prompts 4 y 5

La medición posterior a la integración añade Excel, memoria y regresiones de los controles de sesión y autorización. Consulta el [informe integrado](13-informe-integrado.md).
