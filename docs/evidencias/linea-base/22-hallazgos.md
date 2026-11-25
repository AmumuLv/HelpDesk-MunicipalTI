# Hallazgos — tarea estabilizacion/linea-base

Fecha: 2026-11-14. Commit base: `328e12d`; commits de corrección: `f9fd2fa`, `3456b52`.

## Clasificación

### CONFIRMADOS (con prueba o línea de código)

1. **Claves duplicadas en `importar_excel` (campana_service.py).** El dict del resultado
   "nuevo" de un item recargado repetía `"activo_nombre"` (780/784) y `"activo_codigo"`
   (781/785). En Python gana la última: los valores frescos de la fila del Excel tapaban a los
   del item; la intención (según el comentario 756-761) era mostrar los valores recién subidos.
   **Corregido** en `f9fd2fa` eliminando las líneas muertas 780-781, sin cambio de
   comportamiento, con prueba `tests/test_campana_claves_duplicadas.py` (falla antes, pasa
   después: 18-regresion-antes.txt / 19-regresion-despues.txt).
2. **Clave mal escrita `"omtidos"` en import_service.py (líneas 438 y 1126).** El lote de
   importación guardaba la lista de filas omitidas bajo `"omtidos"`, mientras el contrato usa
   `"omitidos"` (`resumen.omitidos`, respuesta de confirmar, frontend). Sin lectores de
   `"omtidos"` en backend, frontend ni pruebas (búsqueda en todo el repositorio). **Corregido**
   en `3456b52` con prueba `tests/test_importacion_omitidos.py` (falla antes, pasa después).
3. **La suite del backend falla hoy** (1 failed, 689 passed, 44 subtests; 02-backend-suite*.txt):
   `tests/test_catalogo_analisis.py::test_cada_sugerencia_nueva_consulta_su_herramienta_sin_modelo[¿Qué equipos están sin responsable?-responsables_inventario-Equipos]`
   → `KeyError: 'indicadores'` en `analisis_exploracion.py:48` (vía `analitica_chat.py:769`).
   **Fuera del alcance de esta tarea:** `analisis_exploracion.py` es un archivo sin seguimiento
   de la tarea anterior en curso (`seguridad/rendimiento-asincrono`) y `analitica_chat.py` es el
   módulo de IA (prohibido aquí). Queda pendiente la decisión de si el código o la prueba está
   equivocado; se consulta al usuario en el informe final.
4. **Compilación del frontend falla solo en el anfitrión Windows (ambiental).** `tsc -b` aprueba;
   `vite build` muere al eliminar su directorio temporal de esbuild ("Acceso denegado") en 3
   ubicaciones temporales distintas (2 hoy: 04-frontend-build.txt y 15-frontend-build-reintento.txt;
   1 del 2026-11-13: 02-frontend.txt). En CI (Linux) el build es paso obligatorio. Clasificado
   ambiental (patrón de antivirus/EDR sobre temporales), no defecto del repositorio. En el
   anfitrión queda NO EJECUTADO por entorno.
5. **`verificar.yml` no ejecuta:** lint del backend, auditoría de dependencias ni análisis de
   secretos (17-workflow-verificar.md). También: el delta sin confirmar del workflow añade specs
   de Playwright (`resultados-explorables*`) cuyos archivos fuente aún no están confirmados; si
   se empujara el workflow sin sus specs, CI fallaría.
6. **`AGENTS.md` no existe** en el repositorio (búsqueda `**/AGENTS.md` sin resultados). Se
   aplicaron las reglas del encargo de la tarea.

### Descartados (error del operador, no del repositorio)

- Un primer `python -m unittest discover -s tools -p 'test_*.py'` local reportó «0 tests»: fue un
  error de comillas del operador local. Repetido correctamente descubre y aprueba 21 tests
  (16-publicacion-tools.txt).

### Notas de higiene

- La corrida de `tools/` imprimió «.env creado con una clave aleatoria»: el archivo `.env` (4182
  bytes) quedó en la raíz pero `.gitignore` (línea 2) lo excluye; no entró en ningún commit.
- Las evidencias `03`, `04`, `14`, `15`, `16` y `02` fueron reescritas en UTF-8 limpio porque el
  primer tee (Tee-Object de PowerShell) mezcló UTF-8 con UTF-16; la salida completa sin retoque de
  la suite quedó preservada en `02-backend-suite-salida-cruda.txt` (20.122 bytes, 0 bytes NUL).

## Documentación vs comportamiento

Sin contradicciones adicionales detectadas en el alcance revisado (workflow, verificadores de
rutas/manuales/publicación aprobados). No se hizo un barrido completo de toda la documentación
contra cada comportamiento: NO VERIFICABLE en este alcance, pendiente de una tarea dedicada.
