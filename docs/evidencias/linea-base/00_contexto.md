# Línea base — contexto

Fecha: 2026-11-13 (America/Lima)
Rama: `estabilizacion/linea-base`
Commit observado antes de la rama: `328e12d`

## Comando

```powershell
git rev-parse --short HEAD
git status --short --branch
py --version
node --version
npm --version
mongosh --version
redis-server --version
```

## Salida literal

```text
328e12d
## main...origin/main
 M .github/workflows/verificar.yml
 M backend/app/api/routes/admin.py
 M backend/app/schemas/admin.py
 M backend/app/services/analisis_conocimiento.py
 M backend/app/services/analisis_consultas.py
 M backend/app/services/analisis_inventario.py
 M backend/app/services/analisis_operacion.py
 M backend/app/services/analitica_chat.py
 M backend/app/services/horario_service.py
 M backend/tests/test_asistente_ampliado_flujo.py
 M backend/tests/test_consultas_ia_regresiones.py
 M backend/tests/test_ia_conocimiento_ampliado.py
 M backend/tests/test_ia_inventario_ampliado.py
 M backend/tests/test_ia_operacion_ampliada.py
 M docs/ANALISIS_IA.md
 M docs/IA_DEL_SISTEMA.md
 M docs/REGISTRO_DE_CAMBIOS.md
 M docs/manuales/TECNICO.md
 M docs/presentacion/Manuales_y_puesta_en_marcha_HelpDesk_MunicipalTI.docx
 M frontend/openapi.json
 M frontend/src/api/esquema-api.ts
 M frontend/src/componentes/dominio/AsistenteAnalisis.css
 M frontend/src/componentes/dominio/AsistenteAnalisis.tsx
?? backend/app/services/analisis_exploracion.py
?? backend/tests/test_analisis_exploracion.py
?? frontend/pruebas/resultados-explorables-real.spec.ts
?? frontend/pruebas/resultados-explorables.spec.ts
?? frontend/src/componentes/dominio/ResultadosConsulta.tsx
Python 3.14.6
v20.20.2
Node/npm inicialmente falló con EPERM al resolver C:\Users\Leyva Calderon.
mongosh: no reconocido
redis-server: no reconocido
```
