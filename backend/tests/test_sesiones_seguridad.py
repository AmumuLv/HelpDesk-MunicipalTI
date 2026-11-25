"""Regresiones de seguridad de sesiones (rama seguridad/sesiones).

Cubre los defectos corregidos:
- el refresh_token ya no viaja en el JSON de login/refresh/instalacion;
- /auth/refresh exige el header X-CSRF-Token (antes usaba la cookie como
  respaldo y se comparaba consigo misma);
- una SECRET_KEY debil rechaza el arranque en produccion;
- la reutilizacion de un refresh token ya rotado revoca la sesion completa y
  queda registrada en auditoria, sin castigar la carrera legitima entre dos
  pestanas del mismo navegador que renuevan a la vez;
- cerrar sesion, cambiar contrasena y cerrar un dispositivo ajeno invalidan
  tanto el refresh como el access token;
- el login con correo inexistente tarda lo mismo que con contrasena incorrecta
  (verificacion contra un hash falso).
"""

from __future__ import annotations

import time
from datetime import timedelta

import jwt
import pytest
from httpx import AsyncClient
from pydantic import ValidationError

from app.core.config import Settings, settings
from app.core.security import (
    cookie_nombre_csrf,
    cookie_nombre_refresh,
    verify_password,
)
from app.core.time import utcnow
from tests.conftest import PASSWORD, crear_admin

CORREO_ADMIN = "admin@prueba.local"
CORREO_FANTASMA = "fantasma@prueba.local"

# Valores débiles conocidos: la clave por defecto del código y la de ejemplo de
# .env.example. Se fijan aquí a propósito (es el contrato que debe rechazarse,
# no un detalle interno de config.py).
CLAVE_SECRETA_POR_DEFECTO = "desarrollo-clave-insegura-cambiar-en-produccion-32c"
CLAVE_SECRETA_DE_EJEMPLO = "cambia-esta-clave-por-una-de-al-menos-32-caracteres-aleatoria"


def cabeceras(acceso: dict) -> dict[str, str]:
    return {
        "Authorization": f"Bearer {acceso['access_token']}",
        "X-CSRF-Token": acceso["csrf_token"],
    }


async def entrar(api: AsyncClient, correo: str = CORREO_ADMIN, password: str = PASSWORD) -> dict:
    respuesta = await api.post("/api/auth/login", json={"correo": correo, "password": password})
    assert respuesta.status_code == 200, respuesta.text
    return respuesta.json()


# ── El refresh token solo vive en la cookie HttpOnly ─────────


async def test_login_no_devuelve_refresh_token_en_el_json(db, api):
    await crear_admin(db)
    respuesta = await api.post("/api/auth/login", json={"correo": CORREO_ADMIN, "password": PASSWORD})
    assert respuesta.status_code == 200, respuesta.text
    cuerpo = respuesta.json()
    assert cuerpo["access_token"]
    assert "refresh_token" not in cuerpo
    cookies = respuesta.headers.get_list("set-cookie")
    cookie_refresh = next(c for c in cookies if c.startswith(f"{cookie_nombre_refresh()}="))
    assert "httponly" in cookie_refresh.lower(), "la cookie de refresco debe ser HttpOnly"


async def test_refresh_rota_sin_refresh_token_en_el_json(db, api):
    await crear_admin(db)
    await entrar(api)
    token_en_cookie = api.cookies.get(cookie_nombre_refresh())
    respuesta = await api.post(
        "/api/auth/refresh",
        headers={"X-CSRF-Token": api.cookies.get(cookie_nombre_csrf())},
    )
    assert respuesta.status_code == 200, respuesta.text
    cuerpo = respuesta.json()
    assert cuerpo["access_token"]
    assert "refresh_token" not in cuerpo
    # La rotacion ocurrio de verdad: la cookie cambio.
    assert api.cookies.get(cookie_nombre_refresh()) != token_en_cookie


# ── CSRF obligatorio en /auth/refresh ────────────────────────


async def test_refresh_sin_header_csrf_rechazado(db, api):
    await crear_admin(db)
    await entrar(api)
    respuesta = await api.post("/api/auth/refresh")
    assert respuesta.status_code == 403, respuesta.text
    assert respuesta.json()["codigo"] == "csrf_invalido"
    # La sesion no se rotó: con el header correcto sigue funcionando.
    reintento = await api.post(
        "/api/auth/refresh",
        headers={"X-CSRF-Token": api.cookies.get(cookie_nombre_csrf())},
    )
    assert reintento.status_code == 200, reintento.text


async def test_csrf_exigido_en_post_patch_put_delete(db, api):
    await crear_admin(db)
    acceso = await entrar(api)
    sin_csrf = {"Authorization": f"Bearer {acceso['access_token']}"}
    casos = [
        ("post", "/api/auth/preferencia-ia", {"recomendaciones_ia": True}),
        ("patch", f"/api/usuarios/{acceso['id']}", {"nombre": "Nombre Editado"}),
        ("put", "/api/configuracion/catalogo", {"clave": "estados_ticket", "valores": []}),
        ("delete", "/api/auth/dispositivos/inventada", None),
    ]
    for metodo, ruta, cuerpo in casos:
        peticion = getattr(api, metodo)
        if cuerpo is None:
            respuesta = await peticion(ruta, headers=sin_csrf)
        else:
            respuesta = await peticion(ruta, headers=sin_csrf, json=cuerpo)
        assert respuesta.status_code == 403, f"{metodo.upper()} {ruta}: {respuesta.text}"
        assert respuesta.json()["codigo"] == "csrf_invalido"


# ── Access token expirado ────────────────────────────────────


async def test_access_token_expirado_rechazado(db, api):
    admin = await crear_admin(db)
    await entrar(api)
    pasado = utcnow() - timedelta(minutes=10)
    token_viejo = jwt.encode(
        {
            "sub": str(admin["_id"]),
            "rol": "administrador",
            "sid": "sesion-inventada",
            "tipo": "access",
            "iat": int((pasado - timedelta(minutes=5)).timestamp()),
            "exp": int(pasado.timestamp()),
            "jti": "prueba",
        },
        settings.secret_key,
        algorithm="HS256",
    )
    respuesta = await api.get("/api/auth/sesion", headers={"Authorization": f"Bearer {token_viejo}"})
    assert respuesta.status_code == 401, respuesta.text
    assert respuesta.json()["codigo"] == "token_expirado"


# ── Reutilizacion de tokens ya rotados ───────────────────────


async def test_reutilizacion_fuera_de_gracia_revoca_la_sesion_y_registra(db, api):
    admin = await crear_admin(db)
    acceso = await entrar(api)
    token_robado = api.cookies.get(cookie_nombre_refresh())
    # La pestaña legitima renueva: el token robado queda una generación atras.
    primera = await api.post(
        "/api/auth/refresh", headers={"X-CSRF-Token": api.cookies.get(cookie_nombre_csrf())}
    )
    assert primera.status_code == 200, primera.text
    access_legitimo = primera.json()["access_token"]
    # El token volvio fuera de la ventana de gracia: reutilizacion real.
    sesion_doc = await db["sesiones"].find_one({"usuario_id": admin["_id"], "revocado": False})
    await db["sesiones"].update_one(
        {"_id": sesion_doc["_id"]},
        {"$set": {"rotado_en": utcnow() - timedelta(seconds=120)}},
    )
    replay = await api.post(
        "/api/auth/refresh",
        cookies={
            cookie_nombre_refresh(): token_robado,
            cookie_nombre_csrf(): api.cookies.get(cookie_nombre_csrf()),
        },
        headers={"X-CSRF-Token": api.cookies.get(cookie_nombre_csrf())},
    )
    assert replay.status_code == 401, replay.text
    assert replay.json()["codigo"] == "refresh_reutilizado"
    # La sesion completa quedo revocada: el access de la pestaña legitima
    # tambien deja de servir.
    tras_reuso = await db["sesiones"].find_one({"_id": sesion_doc["_id"]})
    assert tras_reuso["revocado"] is True
    assert (
        await api.get("/api/auth/sesion", headers={"Authorization": f"Bearer {access_legitimo}"})
    ).status_code == 401
    # El evento quedó registrado en auditoria.
    evento = await db["auditoria"].find_one({"accion": "auth.refresh_reutilizado"})
    assert evento, "falta el evento de auditoria por reutilizacion"
    assert evento["resultado"] == "error"


async def test_reutilizacion_de_una_generacion_anterior_tambien_revoca(db, api):
    admin = await crear_admin(db)
    await entrar(api)
    token_generacion_cero = api.cookies.get(cookie_nombre_refresh())
    csrf = api.cookies.get(cookie_nombre_csrf())
    primera = await api.post("/api/auth/refresh", headers={"X-CSRF-Token": csrf})
    assert primera.status_code == 200, primera.text
    csrf = api.cookies.get(cookie_nombre_csrf())
    segunda = await api.post("/api/auth/refresh", headers={"X-CSRF-Token": csrf})
    assert segunda.status_code == 200, segunda.text
    # Reaparece el token de dos generaciones atras: revoca aunque la ventana
    # de gracia siga vigente para el inmediatamente anterior.
    replay = await api.post(
        "/api/auth/refresh",
        cookies={
            cookie_nombre_refresh(): token_generacion_cero,
            cookie_nombre_csrf(): csrf,
        },
        headers={"X-CSRF-Token": csrf},
    )
    assert replay.status_code == 401, replay.text
    assert replay.json()["codigo"] == "refresh_reutilizado"
    sesion_doc = await db["sesiones"].find_one({"usuario_id": admin["_id"]})
    assert sesion_doc["revocado"] is True


async def test_dos_pestanas_legitimas_que_renuevan_a_la_vez_no_cierran_la_sesion(db, api):
    admin = await crear_admin(db)
    await entrar(api)
    token_compartido = api.cookies.get(cookie_nombre_refresh())
    # Pestaña A renueva primero y gana la carrera.
    primera = await api.post(
        "/api/auth/refresh", headers={"X-CSRF-Token": api.cookies.get(cookie_nombre_csrf())}
    )
    assert primera.status_code == 200, primera.text
    access_pestaña_a = primera.json()["access_token"]
    csrf_actual = api.cookies.get(cookie_nombre_csrf())
    # Pestaña B, que salio con el mismo token, llega un instante despues:
    # dentro de la ventana de gracia NO revoca nada.
    replay = await api.post(
        "/api/auth/refresh",
        cookies={cookie_nombre_refresh(): token_compartido, cookie_nombre_csrf(): csrf_actual},
        headers={"X-CSRF-Token": csrf_actual},
    )
    assert replay.status_code == 200, replay.text
    assert "refresh_token" not in replay.json()
    sesion_doc = await db["sesiones"].find_one({"usuario_id": admin["_id"]})
    assert sesion_doc["revocado"] is False, "la carrera entre pestañas no debe revocar la sesion"
    # La pestaña A sigue trabajando.
    assert (
        await api.get("/api/auth/sesion", headers={"Authorization": f"Bearer {access_pestaña_a}"})
    ).status_code == 200
    # La segunda pestaña recibió el refresh vigente para siguientes renovaciones.
    recuperada = await api.post("/api/auth/refresh", headers={"X-CSRF-Token": csrf_actual})
    assert recuperada.status_code == 200, recuperada.text


# ── Invalidación por cierre, cambio de contraseña y límite ──


async def test_logout_invalida_refresh_y_access(db, api):
    await crear_admin(db)
    acceso = await entrar(api)
    token_original = api.cookies.get(cookie_nombre_refresh())
    csrf_original = acceso["csrf_token"]
    salida = await api.post("/api/auth/logout", headers=cabeceras(acceso))
    assert salida.status_code == 200, salida.text
    # Una pestaña que no se enteró del cierre: el refresh ya no sirve.
    respuesta = await api.post(
        "/api/auth/refresh",
        cookies={cookie_nombre_refresh(): token_original, cookie_nombre_csrf(): csrf_original},
        headers={"X-CSRF-Token": csrf_original},
    )
    assert respuesta.status_code == 401, respuesta.text
    assert (await api.get("/api/auth/sesion", headers=cabeceras(acceso))).status_code == 401


async def test_cambio_de_contrasena_invalida_refresh_y_access(db, api):
    await crear_admin(db)
    acceso = await entrar(api)
    token_original = api.cookies.get(cookie_nombre_refresh())
    csrf_original = acceso["csrf_token"]
    cambio = await api.post(
        "/api/auth/password",
        headers=cabeceras(acceso),
        json={"password_actual": PASSWORD, "password_nuevo": "ClaveNueva-2026#"},
    )
    assert cambio.status_code == 200, cambio.text
    respuesta = await api.post(
        "/api/auth/refresh",
        cookies={cookie_nombre_refresh(): token_original, cookie_nombre_csrf(): csrf_original},
        headers={"X-CSRF-Token": csrf_original},
    )
    assert respuesta.status_code == 401, respuesta.text
    assert (await api.get("/api/auth/sesion", headers=cabeceras(acceso))).status_code == 401


async def test_limite_de_tres_sesiones(db, api):
    await crear_admin(db)
    sesiones = [await entrar(api) for _ in range(4)]
    # La cuarta expulsa a la primera: su access token deja de servir.
    assert (await api.get("/api/auth/sesion", headers=cabeceras(sesiones[0]))).status_code == 401
    dispositivos = await api.get("/api/auth/dispositivos", headers=cabeceras(sesiones[3]))
    lista = dispositivos.json()
    assert lista["total"] == 3 and lista["limite"] == 3


async def test_cierre_remoto_de_dispositivo_invalida_refresh_y_access(db, api):
    await crear_admin(db)
    principal = await entrar(api)
    # Segunda "pestaña" (sesion distinta): la jarra guarda su refresh.
    otro = await entrar(api)
    token_del_otro = api.cookies.get(cookie_nombre_refresh())
    csrf_del_otro = otro["csrf_token"]
    lista = (await api.get("/api/auth/dispositivos", headers=cabeceras(principal))).json()
    assert lista["total"] == 2
    ajeno = next(i for i in lista["items"] if not i["actual"])
    cierre = await api.delete(
        f"/api/auth/dispositivos/{ajeno['id']}", headers=cabeceras(principal)
    )
    assert cierre.status_code == 200, cierre.text
    # El access del dispositivo cerrado deja de servir de inmediato.
    assert (await api.get("/api/auth/sesion", headers=cabeceras(otro))).status_code == 401
    # Y su refresh tambien, aunque la pestaña conserve la cookie.
    respuesta = await api.post(
        "/api/auth/refresh",
        cookies={cookie_nombre_refresh(): token_del_otro, cookie_nombre_csrf(): csrf_del_otro},
        headers={"X-CSRF-Token": csrf_del_otro},
    )
    assert respuesta.status_code == 401, respuesta.text
    # El dispositivo que cerro sigue funcionando.
    assert (
        await api.get("/api/auth/sesion", headers=cabeceras(principal))
    ).status_code == 200


# ── Igualdad de tiempos: correo inexistente vs contrasena mala ──


async def test_correo_inexistente_no_se_distingue_por_tiempo_de_respuesta(db, api):
    admin = await crear_admin(db)
    # Referencia del trabajo que una verificacion argon2 cuesta EN ESTA
    # maquina: umbrales absolutos no sirven (cada entorno corre a otra velocidad).
    usuario_doc = await db["usuarios"].find_one({"_id": admin["_id"]})
    inicio = time.perf_counter()
    verify_password(PASSWORD, usuario_doc["password_hash"])
    t_verificacion = time.perf_counter() - inicio

    inicio = time.perf_counter()
    inexistente = await api.post(
        "/api/auth/login", json={"correo": CORREO_FANTASMA, "password": PASSWORD}
    )
    t_inexistente = time.perf_counter() - inicio
    inicio = time.perf_counter()
    equivocada = await api.post(
        "/api/auth/login", json={"correo": CORREO_ADMIN, "password": "ContrasenaEquivocada-1"}
    )
    t_real = time.perf_counter() - inicio
    assert inexistente.status_code == 401 and equivocada.status_code == 401
    # Antes del arreglo el correo inexistente respondia en milisegundos: no
    # ejecutaba argon2. Ahora hace la misma clase de trabajo que la cuenta real.
    assert t_inexistente >= t_verificacion * 0.5, (
        f"correo inexistente {t_inexistente:.3f}s frente a una verificacion real "
        f"de {t_verificacion:.3f}s: falta la verificacion contra el hash falso"
    )
    # Ambos caminos deben costar lo mismo (margen holgado para no volver la
    # prueba inestable, pero suficiente para detectar la ausencia del hash).
    assert t_inexistente >= t_real * 0.5, (
        f"tiempos dispares: inexistente {t_inexistente:.3f}s frente a real {t_real:.3f}s"
    )


# ── SECRET_KEY en produccion ─────────────────────────────────


def test_produccion_rechaza_claves_conocidas_o_cortas():
    with pytest.raises(ValidationError):
        Settings(app_env="production", secret_key=CLAVE_SECRETA_POR_DEFECTO)
    with pytest.raises(ValidationError):
        Settings(app_env="production", secret_key=CLAVE_SECRETA_DE_EJEMPLO)
    with pytest.raises(ValidationError):
        Settings(app_env="production", secret_key="muy-corta")
    aceptada = Settings(app_env="production", secret_key="k" * 40)
    assert aceptada.secret_key == "k" * 40


def test_desarrollo_y_prueba_solo_avisan_con_clave_debil():
    ajustes = Settings(app_env="development", secret_key=CLAVE_SECRETA_POR_DEFECTO)
    assert ajustes.app_env == "development"
    ajustes = Settings(app_env="test", secret_key=CLAVE_SECRETA_DE_EJEMPLO)
    assert ajustes.app_env == "test"
