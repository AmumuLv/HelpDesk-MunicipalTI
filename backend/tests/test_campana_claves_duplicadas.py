"""Regresión: sin claves duplicadas en los diccionarios de campana_service.

En Python, si un literal de diccionario repite una clave gana la última entrada
y la primera queda muerta, en silencio. Ocurría en `importar_excel` (resultado
"nuevo" de un item recargado): "activo_nombre" y "activo_codigo" se repetían y
los valores frescos de la fila subida tapaban a los del item. La prueba exige
una sola aparición por clave para que la intención quede explícita.
"""

from __future__ import annotations

import ast
from pathlib import Path

RUTA = Path(__file__).resolve().parents[1] / "app" / "services" / "campana_service.py"


def claves_duplicadas() -> list[str]:
    """Devuelve las claves repetidas dentro de cada literal de diccionario."""
    arbol = ast.parse(RUTA.read_text(encoding="utf-8"), filename=str(RUTA))
    hallazgos: list[str] = []
    for nodo in ast.walk(arbol):
        if not isinstance(nodo, ast.Dict):
            continue
        por_clave: dict[str, list[int]] = {}
        for clave in nodo.keys:
            if isinstance(clave, ast.Constant) and isinstance(clave.value, str):
                por_clave.setdefault(clave.value, []).append(clave.lineno)
        for nombre, lineas in por_clave.items():
            if len(lineas) > 1:
                hallazgos.append(f'clave "{nombre}" repetida en las líneas {lineas}')
    return hallazgos


def test_campana_service_sin_claves_duplicadas():
    hallazgos = claves_duplicadas()
    assert not hallazgos, "Diccionarios con claves duplicadas (la última tapa a la primera):\n" + "\n".join(hallazgos)
