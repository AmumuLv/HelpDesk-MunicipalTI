# Workflow y hallazgos estáticos

Fecha: 2026-11-13. Commit: 328e12d.

## Workflow

`.github/workflows/verificar.yml` ejecuta:

- Backend: `docker compose ... run --build --rm tests`, luego Playwright de cruces entre roles y limpieza de servicios.
- Frontend: `npm ci`, `npm run lint`, verificadores de textos/clases, `npm run build` y Playwright.
- Publicación: tres scripts Python y `unittest` de `tools`.

No se observa un paso explícito de lint backend, auditoría de dependencias (`npm audit`/equivalente) ni análisis de secretos.

## Hallazgos

- CONFIRMADO: [campana_service.py](../../../backend/app/services/campana_service.py), líneas 780 y 784, repite `"activo_nombre"` dentro del mismo diccionario. La segunda entrada prevalece en Python.
- CONFIRMADO: [import_service.py](../../../backend/app/services/import_service.py), líneas 438 y 1126, usa `"omtidos"`; el contrato del esquema, frontend y demás respuestas usa `"omitidos"`.
- RIESGO POSIBLE: ambos defectos pueden afectar datos de respuesta/persistencia, pero la suite backend no se pudo ejecutar por falta del daemon Docker.
- NO VERIFICABLE: no se determinó mediante prueba aislada el impacto de cada defecto.

No se corrigió ninguno: corregir `import_service.py` está expresamente fuera de alcance en esta tarea, y corregir la construcción de campaña cambia comportamiento; requiere decisión explícita y prueba backend disponible.
