# Evidencias — tarea seguridad/sesiones

La revisión vigente de esta rama está en el [informe de seguridad de sesiones](08-informe.md). Lo que sigue corresponde a la primera entrega.


Rama: `seguridad/sesiones` (creada desde `328e12d`, la base compartida de las
tareas; **sin publicar ni fusionar**). Fecha: 2026-11-15.

Alcance: endurecimiento de sesiones conservando Argon2id, JWT, cookies y CSRF;
sin cambiar el diseño del login ni crear un sistema de autenticación nuevo.

| # | Archivo | Contenido | Resultado |
|---|---------|-----------|-----------|
| 01 | `01-pruebas-sesiones.txt` | `pytest tests/test_sesiones_seguridad.py tests/test_redisenio_general.py -v` dentro de compose | 19 aprobadas |
| 02 | `02-regresion-pruebas-afines.txt` | Regresión de los 6 archivos de pruebas que tocan autenticación | 57 aprobadas |
| 03 | `03-verificacion-frontend.txt` | `npm run typecheck` en `frontend/` | sin errores |
| 04 | `04-recorrido-login-renovacion-logout.md` | Recorrido de login, renovación (incluida la carrera entre pestañas) y logout | documentado; navegador marcado «no ejecutado» |
| 05 | — | Suite completa dentro de compose | **no ejecutada**: las tres corridas fueron interrumpidas por reinicios del servidor (la última quedó al 16 %); el respaldo son 01, 02 y 07 |
| 06 | `06-hallazgos.md` | Hallazgos clasificados CONFIRMADO / RIESGO POSIBLE / NO VERIFICABLE | — |
| 07 | `07-estado-antes.txt` | Las nuevas pruebas contra el código SIN corregir: 8 fallan, 7 pasan | demuestra que las pruebas detectan los defectos |

Comandos usados (todos dentro de `docker compose -f compose.pruebas.yml run --rm tests`,
porque el anfitrión no tiene pytest, MongoDB ni Redis):

```
python -m pytest tests/test_sesiones_seguridad.py tests/test_redisenio_general.py -v --tb=short -p no:cacheprovider
python -m pytest tests/test_seguridad_publicacion.py tests/test_portal_accesos.py tests/test_resiliencia_concurrencia.py tests/test_puesta_en_marcha.py tests/test_usuarios_flujos.py tests/test_jerarquia_cuentas.py -v --tb=short -p no:cacheprovider
npm run typecheck   # en frontend/
python -m pytest    # suite completa (no ejecutada; ver fila 05)
```

Nota: en los archivos de salida pueden verse líneas de estado de
`docker compose` (creación/arranque de contenedores): son parte literal de la
captura con redirección `> archivo 2>&1`.
