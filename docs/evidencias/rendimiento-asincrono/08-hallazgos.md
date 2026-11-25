# Hallazgos clasificados — rendimiento asíncrono

Tarea: `seguridad/rendimiento-asincrono` · Fecha: 2026-11-15 · Rama: `seguridad/rendimiento-asincrono`

## CONFIRMADO (con medición o línea de código)

1. **Argon2 bloqueaba el bucle de eventos.** `verify_password` en `auth_service.ingresar` y `hash_password` en `fijar_password_inicial`, creación de usuarios, cambio y restablecimiento de contraseña (9 puntos en `auth_service.py` y `usuario_service.py`) corrían síncronos dentro de funciones async. Medición: con 20 logins concurrentes, GET /api/salud llegó a **1.939 s** (p95 1.426 s) — `02-medicion-antes.txt`. Corregido: hashing en grupo de hilos acotado; ahora **0.557 s** máx — `05-medicion-final.txt`.

2. **WeasyPrint bloqueaba el bucle de eventos.** `_pagina`/`_render` se invocaban síncronamente desde 5 funciones async de `pdf_service.py`. Medición: un informe de 3000 filas congeló la API **62.017 s** — `02-medicion-antes.txt`. Corregido con grupo de procesos: ahora **0.811 s** máx, mediana 0.042 s.

3. **Saturación de CPU por concurrencia ilimitada de Argon2.** Con Argon2 solo "en hilos" (sin tope), 20 logins × parallelism 4 = 80 hilos pesados sobre 8 núcleos: el bucle se queda sin CPU y la salud sigue en **1.900 s** — `03-medicion-despues-run1-hilos-sin-tope.txt`. Corregido con tope de concurrencia `CPU/4` (2 operaciones simultáneas; el resto espera en cola): **0.557 s**. Parámetros de Argon2 intactos (requisito de la tarea).

4. **Pausas del recolector de basura (GC) generacional 2.** Medidas con `gc.callbacks`: colecciones gen2 de **0.4–1.3 s** durante un render, reteniendo el GIL (todo el proceso se congela) — `04-diagnostico-gc.txt`. Con el render en hilo, la salud llegó a 2.546 s; `gc.freeze()` las reduce a la mitad (máx 797 ms) pero no garantiza el umbral. Corregido moviendo el render a procesos separados (decisión autorizada por el usuario): el GC del render ya no afecta al proceso API.

5. **openpyxl y operaciones de archivo en llamadores async.** `excel_service.leer_archivo` (openpyxl), `plantilla_oficial` y `escribir_tablas` se llamaban síncronamente desde `import_service`, `campana_service`, `inventario_anual_service`, `export_service`, `reportes_service` y la ruta `importacion/plantilla`; `export_service` hacía `write_bytes`, `exists` y `unlink` en el bucle. Corregido envolviendo los llamadores en `run_in_threadpool` (mismos resultados y contratos).

6. **Documentación imprecisa en `export_service.py`.** Su docstring dice «Los volumenes grandes se generan en segundo plano (worker ARQ)», pero `exportar()` genera en la propia petición; el worker ARQ (`app/worker/main.py`) solo ejecuta mantenimiento (SLA, limpieza, resúmenes, modelos). **No se tocó** (documentación; decisión del usuario pendiente de si se corrige el texto en otra tarea).

## RIESGO POSIBLE

1. **Exportaciones Excel muy grandes en hilos** aún pueden provocar pausas GC gen2 del propio proceso API bajo carga extrema sostenida (no hay prueba que lo mida; riesgo cualitativo). Mitigación futura posible: `gc.freeze()` en el arranque o mover Excel a procesos, si se llega a medir como problema real.

2. **Recursos del grupo de render:** hasta 2 procesos con WeasyPrint cargado (≈200–400 MB cada uno tras el primer render) y arranque `spawn` (≈2–4 s la primera vez por proceso). En equipos con poca RAM se puede bajar `_PROCESOS_RENDER` a 1 en `pdf_service.py`.

3. **Margen del umbral:** la medición final de salud bajo PDF dio máx **0.811 s** (el pico ocurre a los 67 s del render largo, atribuible a GC del propio proceso API por el tráfico del muestreo). En una máquina más lenta que esta el margen se reduce; el umbral de 1 s se cumple en la máquina de verificación.

## NO VERIFICABLE (fuera del alcance o no ejecutado)

1. Comportamiento bajo cuotas de CPU de Docker en producción (el contenedor de pruebas ve 8 CPUs reales; un despliegue con cuota menor puede necesitar recalibrar el tope de concurrencia, que se calcula con `os.cpu_count()` en tiempo de arranque).

2. Paridad completa con CI (Linux): la suite completa se ejecutó en el contenedor de pruebas (ver `06-suite-completa.txt`); los flujos Playwright de `verificar.yml` no se ejecutaron aquí.

## Requisitos de la tarea verificados

- Medición antes/después: ✔ (`02` vs `05`).
- Mover operaciones a hilos sin cambiar resultados ni contratos: ✔ (Argon2 y archivo/Excel en hilos; WeasyPrint en procesos, autorizado por el usuario; ninguna firma ni respuesta cambió; la suite completa lo verifica).
- No cambiar algoritmo ni parámetros de Argon2: ✔ (time_cost 3, memory_cost 65536, parallelism 4 intactos).
- Mantener límite de intentos y bloqueo: ✔ (no se tocó `ratelimit` ni el flujo de intentos fallidos).
- Prueba de regresión de salud < 1 s con PDF grande: ✔ (`test_pdf_grande_no_bloquea_salud`).
