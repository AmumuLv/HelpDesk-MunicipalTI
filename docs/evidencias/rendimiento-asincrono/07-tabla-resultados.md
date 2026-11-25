# Tabla de resultados — rendimiento asíncrono

Tarea: `seguridad/rendimiento-asincrono` · Rama: `seguridad/rendimiento-asincrono` · Fecha: 2026-11-15

## 1. Carga: 20 logins concurrentes (Argon2: 3 pasadas, 64 MiB, parallelism 4 — parámetros intactos)

| Métrica de GET /api/salud | ANTES del fix (02-medicion-antes.txt) | DESPUÉS (05-medicion-final.txt) |
|---|---|---|
| Latencia máxima | **1.939 s** (FAIL) | **0.557 s** (PASS) |
| p95 | 1.426 s | 0.391 s |
| Mediana | 0.204 s | 0.140 s |
| Muestras | 336 | 138 |
| Duración total de los 20 logins | (bloqueo secuencial del bucle) | 9.76 s con tope de 2 hashes simultáneos |

Umbral de aceptación: **< 1 s** (requisito de la tarea). Cumplido.

## 2. Carga: generación de un PDF grande (informe de 3000 filas, WeasyPrint)

| Métrica de GET /api/salud | ANTES (02-medicion-antes.txt) | Hilos solamente (03, run intermedio) | DESPUÉS: grupo de procesos (05-medicion-final.txt) |
|---|---|---|---|
| Latencia máxima | **62.017 s** (FAIL) | 2.546 s (FAIL) | **0.811 s** (PASS) |
| p95 | 62.017 s | 0.395 s | 0.190 s |
| Mediana | 61.962 s | 0.112 s | **0.042 s** |
| Muestras | 16 | 4928 | 2738 |

Umbral de aceptación: **< 1 s** (requisito de la tarea). Cumplido.

## 3. Pruebas de regresión creadas (`backend/tests/test_salud_bucle_evento.py`)

| Prueba | Antes del fix | Después del fix |
|---|---|---|
| `test_veinte_logins_concurrentes_no_superan_1s_en_salud` | FAIL (1.939 s) | PASS (0.557 s) |
| `test_pdf_grande_no_bloquea_salud` | FAIL (62.017 s) | PASS (0.811 s) |
| `test_varios_pdfs_en_procesos_producen_pdfs_validos` | — (safety check añadido con el pool) | PASS |

Ejecución final: `3 passed in 208.11s` (05-medicion-final.txt).

## 4. Iteraciones intermedias (transparencia)

| Corrida | Archivo | Resultado |
|---|---|---|
| v1 del muestreador (1 muestreador con pausa — no detectaba bloqueos entre muestras) | 01-medicion-antes-v1-muestreo-imperfecto.txt | logins FAIL 1.404 s; PDF no detectado (0.023 s, 1 muestra) |
| v2: 8 muestreadores sin pausa + calentamiento WeasyPrint | 02-medicion-antes.txt | Ambos FAIL: 1.939 s / 62.017 s — **evidencia "antes" definitiva** |
| Hilos Argon2 sin tope de concurrencia | 03-medicion-despues-run1-hilos-sin-tope.txt | Ambos FAIL: 1.900 s / 2.546 s — saturación de CPU (80 hilos Argon2 sobre 8 núcleos) |
| Hilos + tope de concurrencia Argon2 (CPU/4) | 03-medicion-despues.txt | logins PASS 0.663 s; PDF FAIL 1.983 s (pausas de GC gen2) |
| Diagnóstico GC | 04-diagnostico-gc.txt | Colecciones gen2 de 0.4–1.3 s reteniendo el GIL; con `gc.freeze()` máx 797 ms |
| Run con NameError (corrección a medias de la medición) | 05-run-previo-con-nameerror.txt | Logins FAIL por `NameError: t0`; PDF FAIL 1.219 s |
| **Final: Argon2 acotado + WeasyPrint en procesos + muestreo 4×50 ms** | 05-medicion-final.txt | **3 passed — ambos umbrales cumplidos** |

## 5. Cambios de código (sin cambios de contrato ni de parámetros)

- `app/core/security.py`: grupo acotado de hilos para Argon2 (`en_hilo_argon2`, tope `CPU/4`); parámetros Argon2 intactos.
- `app/services/auth_service.py`, `app/services/usuario_service.py`: 9 puntos de hash/verificación movidos fuera del bucle.
- `app/services/pdf_service.py`: render de WeasyPrint en grupo perezoso de 2 procesos `spawn` (`_pagina_en_proceso`); `_pagina`/`_render` intactos.
- `app/services/import_service.py`, `campana_service.py`, `inventario_anual_service.py`, `export_service.py`, `reportes_service.py`, `app/api/routes/importacion.py`: openpyxl y operaciones de archivo (write_bytes/exists/unlink) en hilos.
- `app/services/export_service.py::limpiar_antiguos`: extracción de `_borrar_del_disco` (mismo conteo y comportamiento, fuera del bucle).
