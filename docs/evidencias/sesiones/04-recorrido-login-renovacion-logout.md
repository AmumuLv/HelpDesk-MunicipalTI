# Recorrido de sesión: login, renovación y logout

Estado del entorno del recorrido: rama `seguridad/sesiones`, fecha 2026-11-15.
El recorrido a nivel de API está **ejecutado y verificado** por las pruebas de
`backend/tests/test_sesiones_seguridad.py` (19 aprobadas, ver `01-pruebas-sesiones.txt`).
El recorrido en navegador con Playwright quedó **no ejecutado**: la imagen de
pruebas no incluye Chromium y la suite de navegador usa el perfil
`--profile navegador` (pendiente de autorización/instalación, igual que en la
tarea anterior de rendimiento). En su lugar, el código del cliente se verificó
con `npm run typecheck` (`03-verificacion-frontend.txt`, sin errores) y el
camino se documenta aquí línea por línea.

## 1. Login (frontend `Sesion.tsx` → backend `auth.py`)

1. `ProveedorSesion.entrar()` (`frontend/src/estado/Sesion.tsx:78-91`) llama
   `api.crear<RespuestaLogin>('/auth/login', { correo, password, acceso })`.
2. `cliente.ts` añade `Authorization` si hay token en memoria (no lo hay) y no
   exige CSRF en el login (el backend lo protege con `limite_estricto` + bloqueo
   por intentos).
3. Backend `POST /auth/login` (`backend/app/api/routes/auth.py:68`):
   `auth_service.ingresar()` verifica con Argon2id (contra el hash falso
   `HASH_SOMBRA` si el correo no existe, para que el tiempo no delate cuentas),
   crea la sesión (máximo 3 por cuenta) y responde:
   - JSON: `access_token` + `csrf_token` + estado de sesión. **Ya no incluye
     `refresh_token`** (lo único que viaja es la cookie HttpOnly).
   - Cookies: `ma_refresh` (HttpOnly) y `ma_csrf` (legible por JS, es la mitad
     del doble envío).
4. El frontend guarda el access token en `sessionStorage` (`ma.acceso`, se
   pierde al cerrar la pestaña), fija el CSRF en memoria y muestra la sesión.

Verificado por: `test_login_no_devuelve_refresh_token_en_el_json`,
`test_limite_de_tres_sesiones`, `test_correo_inexistente_no_se_distingue_por_tiempo_de_respuesta`.

## 2. Renovación (cliente `cliente.ts` → backend `auth.py:refresh`)

1. Cuando una petición recibe 401 (token de acceso expirado), `peticion()`
   (`frontend/src/api/cliente.ts:189-198`) llama `renovar()` **una sola vez** y
   reintenta la petición original con el token nuevo. Nunca en paralelo
   (`renovando` deduplica).
2. `renovarDirecto()` envía `POST /auth/refresh` con el header
   **`X-CSRF-Token` obligatorio**: toma el valor de memoria (`csrf`) o, si esta
   pestaña no lo tiene (recién recargada), lo lee de la cookie `ma_csrf` —
   legible por JavaScript a propósito, es la mitad del doble envío. El backend
   compara el header contra la **sesión** (nunca la cookie consigo misma) y
   además `auth_service.refrescar` re-verifica contra el CSRF guardado.
3. El backend rota el refresh token (el anterior queda invalidado de inmediato)
   y responde con `access_token` + `csrf_token` nuevos **sin `refresh_token`**
   en el JSON; las cookies rotadas viajan en `Set-Cookie`.
4. **Carrera entre pestañas**: si otra pestaña renovó a la vez, el backend
   responde 401 `refresh_concurrente` **sin revocar la sesión** (ventana de
   gracia de 30 s sobre el token inmediatamente anterior). El cliente detecta
   ese código, relee el CSRF vigente con `GET /auth/sesion` (el access token de
   esta pestaña sigue válido) y reintenta la renovación **una sola vez** con el
   estado fresco — la pestaña perdedora se recupera sin cerrar la sesión.
5. Si el token que se presenta ya estaba rotado **fuera de la ventana de
   gracia** (o es de una generación anterior), el backend revoca la sesión
   completa, registra el evento `auth.refresh_reutilizado` en auditoría y el
   cliente termina la sesión local (`limpiarAcceso` + `alExpirar`).

Verificado por: `test_refresh_rota_sin_refresh_token_en_el_json`,
`test_refresh_sin_header_csrf_rechazado`,
`test_dos_pestanas_legitimas_que_renuevan_a_la_vez_no_cierran_la_sesion`,
`test_reutilizacion_fuera_de_gracia_revoca_la_sesion_y_registra`,
`test_reutilizacion_de_una_generacion_anterior_tambien_revoca`.

## 3. Logout (`Sesion.tsx` → `auth.py:logout`)

1. `salir()` (`frontend/src/estado/Sesion.tsx:93-103`) llama
   `api.crear('/auth/logout', {})`; si la sesión ya estaba cerrada, limpia
   igual.
2. Backend: `auth_service.cerrar()` revoca la fila de sesión, la quita de
   `sesiones_activas` y borra ambas cookies en la respuesta.
3. Efecto inmediato también para **otras pestañas** que conservaran el refresh
   token viejo: `refrescar` ya no encuentra la sesión (revocada) y el access
   token queda inservible porque `payload_sesion` exige una sesión viva.

Verificado por: `test_logout_invalida_refresh_y_access`.

## 4. Cambio de contraseña y cierre remoto de dispositivo

- `POST /auth/password`: sube `token_version`, revoca todas las sesiones y
  borra las cookies → refresh y access dejan de servir
  (`test_cambio_de_contrasena_invalida_refresh_y_access`).
- `DELETE /auth/dispositivos/{session_id}`: revoca esa sesión, la quita de la
  lista y su access/refresh dejan de servir al instante; el dispositivo que
  cerró sigue trabajando (`test_cierre_remoto_de_dispositivo_invalida_refresh_y_access`).
- CSRF cubierto en POST, PATCH, PUT y DELETE por `exigir_csrf`
  (`test_csrf_exigido_en_post_patch_put_delete`).
