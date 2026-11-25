# Análisis de `.github/workflows/verificar.yml`

Fecha: 2026-11-14. Commit: `328e12d`. Rama: `estabilizacion/linea-base`.

## Qué ejecuta el workflow (versión confirmada en el commit)

### Job `backend` (ubuntu-22.04, timeout 45 min)

1. `docker compose -f compose.pruebas.yml run --build --rm tests` — suite completa de pytest
   del backend contra MongoDB con réplica (`rs0`) y Redis aislados (BD `helpdesk_test_suite`).
   Elige ubuntu-22.04 por el comentario del kernel de MongoDB 8.0 (SERVER-121912).
2. `npm ci` + `npx playwright install --with-deps chromium` (node 22).
3. Sube un perfil `navegador` con `docker compose -f compose.pruebas.yml --profile navegador up -d --wait`
   (API real en 127.0.0.1:18100 con BD `helpdesk_test_navegador`).
4. Playwright contra la API real: `flujos-combinados-roles`, `ia-aplicar-sugerencia`,
   `importacion-relevo`, `ticket-conjunto`, `ticket-laptop`, `analisis-ampliado-real`.
5. Si falla: vuelca `compose ps` y logs de mongo/mongo-init/redis/api.
6. Teardown `--profile '*' down -v --remove-orphans` siempre.

### Job `frontend` (ubuntu-latest, node 22, timeout 20 min)

1. `npm ci`
2. `npm run lint` (ESLint, `--max-warnings=0`)
3. `npm run verify:ai-texts` (textos de IA ≤ 100 caracteres)
4. `npm run verify:clases` (pruebas de `cn()` y pares de ejes)
5. `npm run build` (tsc -b + vite)
6. Playwright con API simulada: `portal-sencillo`, `analisis-ampliado`, `consultas-chat`,
   `chats-casos-adicionales`, `chats-fluidez`.

### Job `publicacion` (ubuntu-latest, python 3.12)

1. `python tools/revisar_publicacion.py`
2. `python tools/verificar_rutas.py`
3. `python tools/verificar_manuales.py`
4. `python -m unittest discover -s tools -p 'test_*.py'`

## Qué NO ejecuta el workflow (huecos)

- Sin lint del backend (no ruff/flake8/black/mypy ni equivalente). Los defectos de higiene
  (p. ej. claves duplicadas en diccionarios) no se detectan en CI.
- Sin auditoría de dependencias (`npm audit`, `pip-audit`/`safety` o equivalente).
- Sin análisis de secretos (no gitleaks/trufflehog/secret scanning).
- Sin verificación de TypeScript aislada en backend (no mypy/pyright).
- La protección de la rama principal y los permisos de push no los cubre este archivo.

## Diferencia entre el commit y el árbol de trabajo (sin confirmar)

El árbol tiene pendiente (de la tarea anterior `seguridad/rendimiento-asincrono`) añadir en ambos
jobs las pruebas del módulo de resultados explorables: `pruebas/resultados-explorables-real.spec.ts`
(job backend) y `pruebas/resultados-explorables.spec.ts` (job frontend). El commit `328e12d` no las
incluye, y sus archivos `.spec.ts` aún no están confirmados.

## Paridad local vs CI verificada el 2026-11-14 (commit 328e12d)

| Paso de CI | Local | Resultado | Evidencia |
|---|---|---|---|
| Suite pytest backend (compose) | ejecutándose | ver 02-backend-suite.txt | [02-backend-suite.txt](./02-backend-suite.txt) |
| `npm run lint` | ✔ | 0 advertencias, exit 0 | [03-frontend-lint.txt](./03-frontend-lint.txt) |
| `npm run verify:ai-texts` | ✔ | OK 4 textos, exit 0 | [14-verificadores-ci.txt](./14-verificadores-ci.txt) |
| `npm run verify:clases` | ✔ | 41/41, 132 archivos, exit 0 | [14-verificadores-ci.txt](./14-verificadores-ci.txt) |
| `npm run build` | ✖ (fallo de esbuild al limpiar temporal de Windows) | ver 15-frontend-build-reintento.txt | [15-frontend-build-reintento.txt](./15-frontend-build-reintento.txt) |
| `revisar_publicacion.py` | ✔ | 520 archivos, 0 problemas, exit 0 | [16-publicacion-tools.txt](./16-publicacion-tools.txt) |
| `verificar_rutas.py` | ✔ | 161 llamadas / 154 rutas OK, exit 0 | [16-publicacion-tools.txt](./16-publicacion-tools.txt) |
| `verificar_manuales.py` | ✔ | 16 guías, 56 enlaces OK, exit 0 | [16-publicacion-tools.txt](./16-publicacion-tools.txt) |
| `unittest discover tools` | ✔ | 21 tests OK (4.68 s), exit 0 | [16-publicacion-tools.txt](./16-publicacion-tools.txt) |
| Playwright (specs CI) | no ejecutado en esta tarea | requiere chromium + API de pruebas | — |

Corrección de registro: en un primer intento local, `unittest discover` informó «0 tests» por un
error de comillas del operador local (`-p ''test_*.py''`), **no** del proyecto. Repetido con
`-p "test_*.py"` descubre y aprueba 21 tests. No es un hallazgo contra el repositorio.

Versiones: CI usa node 22 / python 3.12; el anfitrión tiene node 20.20.2 / python 3.14.6.
Las pruebas de backend y los verificadores de publicación corren en contenedor/servicios, así que
la diferencia de versiones del anfitrión no afecta los resultados de backend ni de `tools`.
