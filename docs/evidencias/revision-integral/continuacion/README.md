# Cierre de la revisión integral de HelpDesk-MunicipalTI

26 y 27 de noviembre de 2026, hora de Lima · Rama `diseno/nuevo-concepto`

## 1. Diagnóstico y línea base

El informe de [la primera entrega](../README.md) documenta el alta desde el portal y desde TI, los diagnósticos, la base de conocimiento, los roles y el historial. Esta continuación empezó en `92aeb98`, con el worktree limpio y un proyecto Docker independiente. La [primera ejecución completa](../03-pytest-base.txt) registró 813 aprobadas y 27 fallidas. Las pruebas posteriores usan una réplica de MongoDB y Redis del laboratorio con datos ficticios. [Estado de partida](01-base.txt) · [Versiones](../40-versiones.txt)

Los tickets viven en la colección `tickets`. Un caso se guarda una vez, con identificadores separados para reportante, afectado, técnico, quien lo cerró, oficina, zona, equipo y conjunto. `ticket_eventos`, `ticket_mensajes` y `notas_internas` complementan su historia. La bandeja aplica permisos y filtros antes de ordenar y paginar en MongoDB. El periodo de gestión usa la fecha de creación y excluye eliminados. Un vínculo de conjunto explícitamente vacío se conserva así. Para registros sin campo de conjunto, el sistema reconstruye la pertenencia únicamente cuando existe un intervalo fechado y comprobable.

## 2. Hallazgos y cambios

| Puntos del documento | Resultado | Evidencia |
| --- | --- | --- |
| 1–4, 8–10 y 23. Gestión de solicitudes y conteos | **Confirmado.** Se incorporó al Resumen el periodo visible con conteos por estado, zona, oficina, categoría, programa, equipo, tipo de componente, conjunto, reportante y afectado. Los indicadores enlazan a filtros equivalentes de la bandeja. El Ranking de conjuntos aplica los mismos intervalos históricos. Los inventarios enlazan por estado registrado. El promedio de atención muestra la cantidad de valoraciones. | [Conteos e historial](17-conteo-historico-entrega.txt), [recorrido](20-playwright.txt), [regresiones previas](../32-backend-entrega.txt) |
| 5–7. Registro y diagnóstico | **Confirmado.** El alta manual usa destino, descripción y atención, seguidos de una vista previa. TI puede registrar para una oficina sin indicar persona ni equipo, y elegir equipo, conjunto, programa o asignación según lo que se conoce. El diagnóstico conserva la descripción inicial y exige identificar un equipo para confirmar una falla física. | [Alta manual](20-playwright.txt), [regresión de backend](../32-backend-entrega.txt) |
| 11–14. Perfiles, disponibilidad, atención y bajas | **Confirmado.** Los perfiles distinguen reportes, incidencias y asignaciones. Se preserva el técnico responsable al cierre para valoraciones. Una baja de TI exige reasignar abiertos. Si se reabre un ticket cuyo técnico quedó inactivo, vuelve a la cola sin asignación y se conserva quién lo atendió al cierre. | [Bajas concurrentes](../31-bajas-focalizadas.txt), [reapertura antes](32-reapertura-antes-repeticion.txt), [reapertura después](09-regresiones-finales.txt), [roles en Chromium](20-playwright.txt) |
| 15. Fotografías | **Confirmado en laboratorio.** Conversaciones, notas e historial de TI aprovechan las fotos existentes. En el portal se usan la foto propia y la del técnico actualmente asignado por las rutas ya autorizadas. Se verificaron la subida, la lectura y el alcance por rol. | [Mensajes y notas](16-fotos-conversacion.txt), [persistencia y formatos](09-regresiones-finales.txt), [foto antes y después de reiniciar](28-foto-tras-reinicio.txt), [actualización entre cuentas](../38-fotos-navegador.txt) |
| 16–17. Portal y tema | **Confirmado.** Volver a las categorías conserva el borrador. La primera entrada usa el tema claro y la preferencia se guarda por cuenta en el navegador. Los accesos de ayuda preparan el formulario habitual. | [Chromium](20-playwright.txt), [entrega inicial](../41-chromium-compilado.txt) |
| 18. Auditoría | **Confirmado.** Migración y worker conservan los registros antiguos. El administrador principal puede seleccionar el año y abrir el listado completo. La vista habitual sigue priorizando movimientos importantes. La revisión anual consulta y conserva todos los registros. | [Retención](../17-atencion-despues.txt), [consulta anual y permisos](09-regresiones-finales.txt), [Chromium](20-playwright.txt) |
| 19. Conocimiento | **Confirmado.** El editor obtiene la visibilidad guardada. Hacer público un artículo reservado exige el PIN del principal y el permiso de edición. Se verificaron el límite de intentos y el registro de auditoría. | [Regresión de conocimiento](../18-regresiones-final.txt) |
| 20–22. IA local | **Confirmado en datos ficticios.** Se conservan las dos regresiones y la búsqueda KNN. LinearSVC compara reglas y clase mayoritaria usando confirmaciones de TI y validación temporal. DBSCAN agrupa coincidencias de varias oficinas, e Isolation Forest muestra aumentos atípicos por oficina. TI puede marcar la utilidad de alertas y coincidencias. Las sugerencias preservan los tickets y requieren criterio de TI. El pronóstico permite comparar el MAE de cada método por ventana histórica. | [Algoritmos y permisos](05-regresiones-gestion-ia.txt), [soluciones y señales](09-regresiones-finales.txt), [publicación ficticia](21-publicacion-svm.txt), [regresiones predictivas](24-regresiones-predictivas.txt), [comparación visual](27-navegador-mae.txt), [documentación de IA](../../../ANALISIS_IA.md) |
| 24–27. Límites y verificación | **Confirmado.** La política de contraseñas y los componentes visuales siguen vigentes. El nuevo contenido usa controles y componentes existentes. Se registraron consultas reales a MongoDB ficticio, validaciones de rutas y recorridos de Chromium. | [Compilación](23-compilacion-mae.txt), [rutas](13-inventario-rutas.txt), [roles](20-playwright.txt) |

## 3. Archivos y commits

- `a6d01f3` corrige los preparadores de importación y alinea la aserción del adjunto con el contrato vigente. La prueba todavía exige rechazo y conserva la comprobación de que el adjunto no cambia de propietario.
- `174578f` incorpora el resumen en `dashboard_service.py`, filtros y reaperturas en `ticket_service.py`, la revisión anual en `admin.py`, avatares restringidos al ámbito del ticket y las nuevas evaluaciones en `clasificacion_local.py`, `prevencion_local.py` y `similitud_incidencias.py`.
- `3abd389` actualiza componentes y páginas de Resumen, Bandeja, Equipos, Auditoría, Análisis y tickets. Regenera OpenAPI y TypeScript para las operaciones cambiadas.
- `b80c6db` comprueba la publicación controlada de LinearSVC y presenta la comparación del MAE por método y periodo.
- `1af9802` actualiza la regresión de acceso a artículos reservados. Comprueba que sin PIN la publicación se rechaza, que MongoDB conserva la visibilidad reservada y que el trabajador solo puede leer el artículo tras publicarlo con el PIN correcto. La aplicación conserva el comportamiento probado.

## 4. Ejecuciones y evidencias

| Comprobación | Resultado documentado |
| --- | --- |
| Línea base y diagnóstico | [813 aprobadas, 27 fallidas](../03-pytest-base.txt). |
| Importación y adjuntos | [8 aprobadas](02-regresiones-pendientes.txt). |
| Primera ronda de gestión e IA | [15 aprobadas y un fallo del dato ficticio](05-regresiones-gestion-ia.txt). La fila de reapertura empleaba `origin` en lugar de `origen`. La regresión se repitió con el campo correcto. |
| Gestión, IA, similitud, fotos y multimedia | [18 aprobadas](09-regresiones-finales.txt). |
| Avatares, mensajes, notas e historial por rol | [1 aprobada](16-fotos-conversacion.txt). |
| Conteos y vínculos históricos | [8 aprobadas](17-conteo-historico-entrega.txt). |
| Reapertura en el commit base | [Fallo reproducido](32-reapertura-antes-repeticion.txt). El ticket reabierto conservaba al técnico inactivo. El [primer intento](29-reapertura-antes.txt) se detuvo por un índice inválido del Redis de pruebas. |
| Artefacto de categorías, estado de publicación y conservación del modelo | [1 aprobada](21-publicacion-svm.txt). |
| Build TypeScript/Vite y ESLint | [Compilación](23-compilacion-mae.txt), [ESLint](22-eslint-entrega.txt), [reglas de clases y textos](30-verificadores-web.txt). |
| Regresiones temporal, pronóstico y herramientas | [25 aprobadas](24-regresiones-predictivas.txt). |
| Persistencia tras reiniciar la API del laboratorio | [54 tickets vigentes, 28 equipos y 36 mensajes conservados](26-persistencia-reinicio.txt). [Foto recuperada con SHA-256 idéntico](28-foto-tras-reinicio.txt). |
| Contratos | [Volcado vigente de la API](10-openapi.txt), [generación TypeScript](12-contrato-typescript.txt), [167 llamadas contra 162 rutas documentadas](13-inventario-rutas.txt). |
| Chromium con cuentas ficticias | [10 aprobadas](20-playwright.txt). Vite registró cierres de su proxy WebSocket después de algunos recorridos. [1 prueba adicional de comparación de MAE aprobada](27-navegador-mae.txt). |
| Firefox y WebKit | [6 aprobadas](31-firefox-webkit.txt). Consulta de gestión, auditoría anual y comparación de pronósticos en cada navegador. |
| Primera pasada de la suite completa | **860 aprobadas y 1 fallida**. [Grupo A, 325 aprobadas](34-suite-grupo-a.txt), [grupo B, 266 aprobadas](35-suite-grupo-b.txt) y [grupo C, 269 aprobadas y 1 fallida](36-suite-grupo-c.txt). [Descubrimiento](37-descubrimiento-suite.txt) y [comprobación de cobertura](38-cobertura-suite.txt). Los tres grupos cubren 107 archivos y 861 casos sin repetir archivos. Los intentos monolíticos [inicial](06-suite-completa.txt) y [posterior](18-suite-codigo-final.txt) se sustituyeron por estas ejecuciones. |
| Publicación de artículos reservados | [2 aprobadas tras corregir el contrato de la prueba](39-regresion-publicacion-kb.txt). El [grupo C repetido](40-suite-grupo-c-despues.txt) aprobó sus 270 casos. |
| Resultado consolidado | **861 aprobadas, 0 fallidas y 0 omitidas**. Los grupos A y B aprobaron con el mismo código de aplicación. Entre esa ejecución y la repetición de C solo cambió la prueba del PIN. [Validación del total y comparación de commits](44-resultado-consolidado.txt). |
| Vista local reanudada | [Arranque de la API del laboratorio](41-api-laboratorio-reanudada.txt) y [salud de la vista compilada](43-salud-vista-verificada.txt). La [primera comprobación](42-salud-vista-reanudada.txt) se ejecutó mientras arrancaba el API. |

Estas suites focalizadas comparten casos. Los totales por fila se presentan sin sumarlos entre sí.

## 5. Pendientes y riesgos

- **Importante — decisión institucional.** La depuración de auditoría queda pendiente de plazos autorizados, custodia, registro de aprobación, exclusiones por investigación y restauración verificada. La revisión anual permite identificar registros y mantiene la conservación. Una instalación que ya borró registros con el TTL antiguo solo los puede recuperar de un respaldo que los contenga.
- **Importante — falta historial autorizado.** La validación predictiva sigue pendiente. Las pruebas ficticias comprueban el algoritmo, medios de evaluación y publicación. La precisión municipal, la relevancia de coincidencias y la utilidad de señales dependen de datos y revisiones de TI. El pronóstico actual usa MAE retrospectivo y carece de intervalo de predicción validado.
- **Importante — entorno definitivo.** El dominio, el acceso desde otro equipo, el acceso a copias institucionales y las comprobaciones tras reiniciar el equipo final quedan pendientes.
- **Menor — inventario histórico.** Los estados salen del catálogo y del dato registrado. Una antigüedad alta o una ficha incompleta no acreditan obsolescencia ni una evaluación técnica. La atribución de valoraciones antiguas sin técnico guardado al cierre sigue dependiendo del dato que quedó registrado.

## 6. Actualización

Revisar estos commits en una copia aislada antes de integrarlos a la rama usada por la instalación. Verificar la restauración de MongoDB y de los volúmenes de adjuntos y fotos con el procedimiento de respaldo. Conservar la `SECRET_KEY` por el canal separado ya definido. Los campos de tickets nuevos son opcionales y no requieren reescribir historias antiguas. Después de aplicar sobre una copia, verificar nuevamente creación, filtros, cierre, reapertura, fotos y estados de los modelos. [Respaldos](../../../RESPALDOS_FASE_A.md) · [Traslado y reversión](../../../NUEVA_PC.md)

Los cambios usan el diseño institucional y sus temas existentes. El trabajo se realizó en la rama y los contenedores de pruebas, con el repositorio operativo y la base de la municipalidad fuera del alcance.
