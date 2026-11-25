# Línea base — tarea: estabilizacion/linea-base

- Fecha: 2026-11-14 20:22:41 -05:00
- Rama: `estabilizacion/linea-base`
- Commit base: `328e12d` "Corrige tickets de PC completas y amplia consultas IA verificadas"
- Remoto: `https://github.com/AmumuLv/HelpDesk-MunicipalTI.git` (fetch/push)

## Comandos

```
git branch --show-current
git log -1 --oneline
git status --short
```

## Versiones

| Herramienta | Versión | Dónde |
|---|---|---|
| Python (anfitrión) | 3.14.6 | `python --version` |
| Python (contenedor API/imagen de pruebas) | 3.12.16 | `docker exec mesa-ayuda-api-1 python --version` |
| Node | v20.20.2 | `node --version` |
| npm | 10.8.2 | `npm --version` |
| Docker Compose | v5.5.1 | `docker compose version` |
| MongoDB | v8.0.34 | `docker exec mesa-ayuda-mongo-1 mongod --version` (contenedor) |
| Redis | 7.4.11 | `docker exec mesa-ayuda-redis-1 redis-server --version` (contenedor) |

Nota: `mongod` y `redis-server` no están instalados en el anfitrión (Windows); MongoDB y Redis
solo están disponibles como contenedores Docker (`mesa-ayuda-mongo-1`, `mesa-ayuda-redis-1`).

## Estado de git al inicio (git status --short, literal)

```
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
?? docs/evidencias/
?? frontend/pruebas/resultados-explorables-real.spec.ts
?? frontend/pruebas/resultados-explorables.spec.ts
?? frontend/src/componentes/dominio/ResultadosConsulta.tsx
```

(29 líneas: 23 modificados + 6 sin seguimiento.)

**Advertencia registrada:** el árbol de trabajo contiene cambios sin confirmar pertenecientes a la
tarea anterior (`seguridad/rendimiento-asincrono`). Esta tarea de línea base ejecuta las
verificaciones sobre ese estado "de hoy" y se comprometen solo los archivos propios de esta tarea;
los cambios ajenos no se tocan ni se incluyen en los commits de esta rama.

## AGENTS.md

`AGENTS.md` no existe en el repositorio (raíz ni subdirectorios; búsqueda `**/AGENTS.md` sin
resultados). Se aplican como marco normativo las reglas del encargo de la tarea.
