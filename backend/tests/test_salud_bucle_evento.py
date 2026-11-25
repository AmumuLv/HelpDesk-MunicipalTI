"""Medición y regresión: el bucle de eventos no se congela con trabajo pesado.

Lanza carga real contra la aplicación completa y mide la latencia de
GET /api/health mientras corre la operación pesada:

- 20 logins concurrentes (Argon2: 64 MiB y 3 pasadas por verificación).
- Un PDF grande (WeasyPrint).

Para que el bloqueo no pase inadvertido entre muestras, cuatro muestreadores
concurrentes emiten peticiones a intervalos cortos. La medicion HTTP de
referencia desde otro contenedor complementa esta prueba dentro de ASGI.

Antes de mover esas operaciones a hilos, la operación pesada congela el bucle
de eventos y /api/health responde por encima del umbral de 1 segundo.
"""

from __future__ import annotations

import asyncio
import time
from typing import Any

import pytest

from tests.conftest import PASSWORD

UMBRAL_SEGUNDOS = 1.0
LOGINS_CONCURRENTES = 20
FILAS_PDF = 3000
MUESTREADORES = 4
PAUSA_MUESTREO_SEGUNDOS = 0.05
PDFS_CONCURRENTES = 2


async def _muestrear_salud(api: Any, tarea: "asyncio.Task[Any]") -> dict[str, float]:
    """Mide GET /api/health con muestreadores concurrentes hasta que `tarea` termine.

    Cada muestreador lanza peticiones una detrás de otra, sin pausa: así, cuando
    el bucle de eventos se congela, hay peticiones en vuelo que sufren el retardo.
    Devuelve ademas `maximo_en_segundo`: el instante (contado desde el inicio de
    la carga) en que arranco la peticion con mayor latencia, para ubicar el pico.
    """
    parar = asyncio.Event()
    t0 = time.perf_counter()

    async def _un_muestreador() -> list[tuple[float, float]]:
        muestras: list[tuple[float, float]] = []
        while not parar.is_set():
            inicio = time.perf_counter()
            respuesta = await api.get("/api/health")
            muestras.append((time.perf_counter() - inicio, inicio - t0))
            assert respuesta.status_code == 200, respuesta.text
            await asyncio.sleep(PAUSA_MUESTREO_SEGUNDOS)
        return muestras

    muestreadores = [asyncio.create_task(_un_muestreador()) for _ in range(MUESTREADORES)]
    await tarea
    parar.set()
    todas: list[tuple[float, float]] = []
    for muestreador in muestreadores:
        todas.extend(await muestreador)
    ordenadas = sorted(todas, key=lambda muestra: muestra[0])
    latencias = [muestra[0] for muestra in ordenadas]
    indice_p95 = max(0, min(len(latencias) - 1, int(len(latencias) * 0.95)))
    return {
        "muestras": float(len(latencias)),
        "maximo": latencias[-1] if latencias else 0.0,
        "p95": latencias[indice_p95],
        "mediana": latencias[len(latencias) // 2] if latencias else 0.0,
        "maximo_en_segundo": ordenadas[-1][1] if ordenadas else 0.0,
    }


def _mensaje(metrica: dict[str, float], contexto: str) -> str:
    return (
        f"{contexto}: GET /api/health tardo {metrica['maximo']:.2f}s como maximo "
        f"(p95 {metrica['p95']:.2f}s, mediana {metrica['mediana']:.2f}s en "
        f"{int(metrica['muestras'])} muestras). Umbral: {UMBRAL_SEGUNDOS:.1f}s. "
        "El bucle de eventos se congela con la operacion pesada."
    )


def _reporte(metrica: dict[str, float], carga: str) -> str:
    return (
        f"[medicion] carga={carga} latencia_salud_max={metrica['maximo']:.3f}s "
        f"p95={metrica['p95']:.3f}s mediana={metrica['mediana']:.3f}s muestras={int(metrica['muestras'])} "
        f"(pico inicio a los {metrica['maximo_en_segundo']:.2f}s de la carga)"
    )


@pytest.fixture
async def weasyprint_caliente():
    """El primer render de cada proceso del grupo construye su caché de fuentes
    (decenas de segundos) y ensuciaría la medición: se calientan ambos procesos
    por el mismo camino que usa la aplicación (grupo de procesos)."""
    from app.services import pdf_service

    async def _mini(indice: int) -> bytes:
        return await pdf_service._pagina_en_proceso(
            f"Calentamiento {indice}",
            "<p>Arranque del grupo de render</p>",
            subtitulo="Calentamiento",
        )

    await asyncio.gather(*(_mini(indice) for indice in range(2)))


async def test_veinte_logins_concurrentes_no_superan_1s_en_salud(api: Any, db: Any):
    from app.services import usuario_service

    correo = "rendimiento@prueba.local"
    await usuario_service.crear(
        {"nombre": "Admin Rendimiento", "email": correo, "password": PASSWORD, "rol": "administrador"},
        usuario={"nombre": "Pruebas", "rol": "sistema"},
        es_primer_admin=True,
    )
    inicial = await api.post("/api/auth/login", json={"correo": correo, "password": PASSWORD})
    assert inicial.status_code == 200, inicial.status_code

    t0 = time.perf_counter()

    async def _logins():
        return await asyncio.gather(
            *(
                api.post("/api/auth/login", json={"correo": correo, "password": PASSWORD})
                for _ in range(LOGINS_CONCURRENTES)
            )
        )

    tarea = asyncio.create_task(_logins())
    metrica = await _muestrear_salud(api, tarea)
    respuestas = await tarea
    duracion_logins = time.perf_counter() - t0
    fallidas = [r.status_code for r in respuestas if r.status_code != 200]
    assert not fallidas, f"logins fallidos: {fallidas[:5]}"
    print(_reporte(metrica, f"{LOGINS_CONCURRENTES}-logins-concurrentes"))
    print(f"[medicion] duracion_total_de_{LOGINS_CONCURRENTES}_logins={duracion_logins:.2f}s")
    assert metrica["maximo"] < UMBRAL_SEGUNDOS, _mensaje(metrica, f"con {LOGINS_CONCURRENTES} logins concurrentes")


async def test_pdf_grande_no_bloquea_salud(api: Any, db: Any, weasyprint_caliente: None):
    from app.services import pdf_service

    filas = [
        [f"PC-{numero:05d}", "Zona Centro / Oficina Unica", f"Persona {numero}", "Cerrado", "123 min"]
        for numero in range(FILAS_PDF)
    ]
    tablas = [
        {
            "titulo": "Casos del periodo",
            "cabeceras": ["Ticket", "Oficina", "Persona", "Estado", "Resolucion"],
            "filas": filas,
        }
    ]
    kpis = [("Tickets analizados", FILAS_PDF), ("Cerrados", FILAS_PDF)]

    async def _generar() -> bytes:
        return await pdf_service.informe_consolidado(
            titulo="Informe grande de regresion",
            subtitulo="Prueba de bloqueo del bucle de eventos",
            kpis=kpis,
            tablas=tablas,
            filtros_texto="",
            generado_por="Pruebas",
        )

    tarea = asyncio.create_task(_generar())
    metrica = await _muestrear_salud(api, tarea)
    contenido = await tarea
    assert contenido[:4] == b"%PDF" and len(contenido) > 10000, "el PDF dejo de ser un PDF valido"
    print(_reporte(metrica, f"pdf-{FILAS_PDF}-filas"))
    assert metrica["maximo"] < UMBRAL_SEGUNDOS, _mensaje(metrica, f"generando un PDF de {FILAS_PDF} filas")


async def test_varios_pdfs_en_procesos_producen_pdfs_validos(api: Any, db: Any, weasyprint_caliente: None):
    """WeasyPrint ahora corre en procesos del grupo: dos renders a la vez deben terminar bien."""
    from app.services import pdf_service

    async def _uno(indice: int) -> bytes:
        return await pdf_service.informe_consolidado(
            titulo=f"Informe concurrente {indice}",
            subtitulo="Dos renders a la vez",
            kpis=[("Tickets", indice)],
            tablas=[{"titulo": "Tabla", "cabeceras": ["A", "B"], "filas": [[str(i), str(i)] for i in range(50)]}],
            filtros_texto="",
            generado_por="Pruebas",
        )

    contenidos = await asyncio.gather(*(_uno(i) for i in range(1, PDFS_CONCURRENTES + 1)))
    for contenido in contenidos:
        assert contenido[:4] == b"%PDF", "un render concurrente no produjo un PDF valido"
