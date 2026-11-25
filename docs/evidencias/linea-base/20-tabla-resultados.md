# Tabla de resultados — estabilizacion/linea-base

Fecha: 2026-11-14 (actualizada tras cada verificación). Commits: base `328e12d`, correcciones
`f9fd2fa` (campaña) y `3456b52` (importaciones). Todo se ejecutó sobre el árbol de trabajo "de
hoy", que conserva 23 archivos modificados + 6 sin seguimiento de la tarea anterior
(`seguridad/rendimiento-asincrono`); esos cambios no se tocaron ni se confirmaron.

| # | Verificación | Resultado | Evidencia / motivo |
|---|---|---|---|
| 1 | Línea base: commit, git status, versiones | APROBADO | [01-linea-base.md](./01-linea-base.md) |
| 2 | Suite backend compose (antes de corregir) | 689 passed, 44 subtests, **1 failed** | [02-backend-suite.txt](./02-backend-suite.txt) (cruda: [02-backend-suite-salida-cruda.txt](./02-backend-suite-salida-cruda.txt)); el fallo es del módulo IA en curso (fuera de alcance) |
| 3 | Regresión claves duplicadas campaña | FALLA antes → PASA después | [18-regresion-antes.txt](./18-regresion-antes.txt) / [19-regresion-despues.txt](./19-regresion-despues.txt) |
| 4 | Regresión clave "omtidos" | FALLA antes → PASA después | [18-regresion-antes.txt](./18-regresion-antes.txt) / [19-regresion-despues.txt](./19-regresion-despues.txt) |
| 5 | Suite backend compose (después de corregir) | **691 passed, 44 subtests, 1 failed** (18:59; exit 1 por el fallo preexistente ajeno) | [21-suite-post-correccion.txt](./21-suite-post-correccion.txt); mismo fallo del módulo IA en curso; las 2 regresiones nuevas pasan incluidas |
| 6 | TypeScript (`tsc -b`, parte de `npm run build` y `typecheck`) | APROBADO | [04-frontend-build.txt](./04-frontend-build.txt), [15-frontend-build-reintento.txt](./15-frontend-build-reintento.txt) |
| 7 | ESLint (`npm run lint`, `--max-warnings=0`) | APROBADO (0 errores/advertencias) | [03-frontend-lint.txt](./03-frontend-lint.txt) |
| 8 | `npm run build` completo (vite/esbuild) | NO EJECUTADO (ambiental) | esbuild no puede eliminar su temporal en el anfitrión Windows ("Acceso denegado") en 3 ubicaciones distintas; `tsc` aprueba; en CI (Linux) es paso obligatorio: [04-frontend-build.txt](./04-frontend-build.txt), [15-frontend-build-reintento.txt](./15-frontend-build-reintento.txt), [02-frontend.txt](./02-frontend.txt) |
| 9 | `npm run verify:ai-texts` | APROBADO | [14-verificadores-ci.txt](./14-verificadores-ci.txt) |
| 10 | `npm run verify:clases` | APROBADO (41/41, 132 archivos) | [14-verificadores-ci.txt](./14-verificadores-ci.txt) |
| 11 | `tools/revisar_publicacion.py` | APROBADO (520 archivos, 0 problemas) | [16-publicacion-tools.txt](./16-publicacion-tools.txt) |
| 12 | `tools/verificar_rutas.py` | APROBADO (161 llamadas / 154 rutas) | [16-publicacion-tools.txt](./16-publicacion-tools.txt) |
| 13 | `tools/verificar_manuales.py` | APROBADO (16 guías, 56 enlaces) | [16-publicacion-tools.txt](./16-publicacion-tools.txt) |
| 14 | `unittest discover tools` | APROBADO (21 tests) | [16-publicacion-tools.txt](./16-publicacion-tools.txt) (nota: el «0 tests» inicial fue error de comillas del operador) |
| 15 | Playwright frontend (6 specs CI) | NO EJECUTADO | Requiere chromium instalado y la API de pruebas levantada (perfil `navegador`); fuera de los pasos 2 del encargo. Pendiente. |
| 16 | Playwright contra API real (6 specs CI) | NO EJECUTADO | Requiere `--profile navegador` con API en 18100; fuera de los pasos 2 del encargo. Pendiente. |
| 17 | Lint del backend | OMITIDO | No existe paso en `verificar.yml` ([17-workflow-verificar.md](./17-workflow-verificar.md)) |
| 18 | Auditoría de dependencias (`npm audit`/pip-audit) | OMITIDO | No existe paso en `verificar.yml` |
| 19 | Análisis de secretos (gitleaks/trufflehog) | OMITIDO | No existe paso en `verificar.yml` |
| 20 | MongoDB/Redis CLI en el anfitrión | OMITIDO | `mongod`/`redis-server` no instalados fuera de Docker; versiones obtenidas de los contenedores ([01-linea-base.md](./01-linea-base.md)) |
| 21 | `AGENTS.md` | NO EXISTE | Búsqueda `**/AGENTS.md` sin resultados; se aplicaron las reglas del encargo |

## Cobertura

- Suite backend: 692 pruebas hoy (690 originales del árbol + 2 regresiones nuevas de esta tarea).
  Antes de corregir: 689 passed + 1 failed (690). Después de corregir: 691 passed + 1 failed
  (692). El único fallo corresponde a código sin confirmar de otra tarea (módulo IA, filas 2 y 5):
  determinista en ambas corridas; decisión código-vs-prueba abierta al usuario.
- Regresiones de esta tarea: 2/2 (fallan antes, pasan después).
