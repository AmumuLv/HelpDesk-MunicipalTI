# Hallazgos de la tarea seguridad/sesiones

Clasificación: CONFIRMADO (verificado en código y/o con prueba ejecutada),
RIESGO POSIBLE (observado, no reproducido aquí) y NO VERIFICABLE (no se pudo
comprobar en este entorno).

## CONFIRMADO

1. **`refresh_token` viajaba en el JSON** de `POST /auth/login`,
   `POST /auth/refresh` y `POST /instalacion/administrador`: el JavaScript
   podía leerlo y la cookie HttpOnly no protegía nada.
   Corregido: el token de refresco solo viaja en la cookie `ma_refresh`
   (HttpOnly). Regresión: `test_login_no_devuelve_refresh_token_en_el_json`,
   `test_refresh_rota_sin_refresh_token_en_el_json`.
   El frontend nunca lo usaba (búsqueda `refresh_token|refreshToken` en
   `frontend/src`: cero coincidencias en código; solo aparecía en
   `openapi.json` generado, que no se tocó por contener trabajo sin confirmar
   de otra tarea).

2. **`/auth/refresh` comparaba la cookie consigo misma**: si faltaba el header
   `X-CSRF-Token`, el respaldo usaba el valor de la cookie, de modo que el
   control solo protegía mientras `SameSite=lax` bloqueara la cookie.
   Corregido: el header es obligatorio; el backend compara contra la **sesión**
   (`verificar_csrf` en la ruta y de nuevo en `auth_service.refrescar`).
   Regresión: `test_refresh_sin_header_csrf_rechazado`. Los métodos POST,
   PATCH, PUT y DELETE ya quedaban cubiertos por `exigir_csrf` a nivel global
   (compara contra el CSRF de la sesión); se añadió la prueba que lo verifica
   en los cuatro métodos.

3. **`SECRET_KEY` débil aceptada en producción**: ni la clave por defecto del
   código (`desarrollo-clave-insegura-...`) ni la de ejemplo de
   `.env.example` (`cambia-esta-clave-...`) provocaban rechazo al arranque.
   Corregido: validador en `app/core/config.py` que **rechaza el arranque** en
   `app_env=production` si la clave falta, mide menos de 32 caracteres o
   coincide con el valor por defecto o el de ejemplo; en desarrollo y prueba
   solo avisa (una vez por proceso). Regresión:
   `test_produccion_rechaza_claves_conocidas_o_cortas`,
   `test_desarrollo_y_prueba_solo_avisan_con_clave_debil`.

4. **Sin detección de reutilización del refresh token**: la rotación
   reemplazaba el `refresh_hash` del documento, de modo que reapresentar un
   token ya rotado era indistinguible de un token vencido y no provocaba
   ninguna reacción. Implementado en `auth_service.py`:
   - La rotación guarda `hash_previo` + `rotado_en` y las últimas 10
     generaciones (`hashes_previos`).
   - Reaparecer el token **inmediatamente anterior dentro de 30 s** se
     considera carrera legítima entre pestañas: responde 401
     `refresh_concurrente` **sin revocar nada** y registra
     `auth.refresh_concurrente` en auditoría.
   - Reaparecer fuera de la ventana (o una generación anterior) revoca la
     sesión completa, la quita de `sesiones_activas`, registra
     `auth.refresh_reutilizado` (resultado error) y responde 401
     `refresh_reutilizado`.
   Regresiones: `test_reutilizacion_fuera_de_gracia_revoca_la_sesion_y_registra`,
   `test_reutilizacion_de_una_generacion_anterior_tambien_revoca`,
   `test_dos_pestanas_legitimas_que_renuevan_a_la_vez_no_cierran_la_sesion`.

5. **Oráculo de tiempo en el login**: con un correo inexistente el sistema no
   ejecutaba Argon2 (respuesta en milisegundos), mientras que con contraseña
   incorrecta sí. Corregido con `HASH_SOMBRA` (hash Argon2id falso de
   parámetros idénticos, generado fuera del árbol y constante en el código):
   el camino de correo inexistente verifica contra él. Regresión:
   `test_correo_inexistente_no_se_distingue_por_tiempo_de_respuesta`
   (compara contra una verificación real medida en la misma máquina, sin
   umbrales absolutos, para no depender de la velocidad del entorno).

6. **Invalidación de credenciales ya existía y se verificó**: cerrar sesión,
   cambiar contraseña (`token_version` + revocación de todas las sesiones) y
   cerrar un dispositivo ajeno dejan inservibles el refresh **y** el access
   token. Regresiones: `test_logout_invalida_refresh_y_access`,
   `test_cambio_de_contrasena_invalida_refresh_y_access`,
   `test_cierre_remoto_de_dispositivo_invalida_refresh_y_access`,
   `test_limite_de_tres_sesiones`.

## RIESGO POSIBLE (documentado, no corregido)

7. **Ventana de gracia de 30 s**: un token presentado más de 30 s después de
   su rotación se trata como reutilización y revoca la sesión completa. Es la
   elección de diseño pedida por el requisito (fallar cerrado): una pestaña
   que duerma más de esa ventana y despierte con un token viejo cerraría la
   sesión de todas las pestañas. En navegador real la jarra de cookies
   compartida hace que la pestaña despierta presente el token vigente, así que
   el caso esperado es el de la petición en vuelo, cubierto por la ventana.

8. **La auditoría omite a los usuarios finales**: `audit.registrar` descarta
   eventos de cuentas con rol `usuario`, de modo que una reutilización contra
   un usuario final no dejaría rastro en la colección `auditoria`
   (limitación pre-existente del diseño de auditoría; cambiarla afectaría el
   diseño del registro y queda fuera del alcance de esta tarea).

9. **`/auth/logout` no exige CSRF** (usa `DependeUsuario`, no
   `DependeUsuarioCsrf`): un sitio malicioso podría cerrar la sesión de la
   víctima (molestia, no robo de credenciales). Comportamiento pre-existente
   que no se alteró en esta tarea.

10. **`openapi.json` generado sigue mostrando el campo** `refresh_token` en
    ejemplos: el archivo está sin confirmar como parte de otra tarea y no se
    editó. Se regenerará con el backend ya corregido cuando esa tarea se
    consolide.

## NO VERIFICABLE en este entorno

11. **Recorrido en navegador real (dos pestañas con Playwright)**: la imagen
    de pruebas no incluye Chromium y la suite de navegador requiere instalarlo
    más el perfil `--profile navegador`. La mecánica se verificó a nivel HTTP
    con cookies por petición (equivalente funcional de la jarra del
    navegador); queda pendiente la verificación visual.
