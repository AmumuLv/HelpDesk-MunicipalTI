# Ciclo de tickets de TI

Trabajo realizado en `diseno/ciclo-tickets`, en el laboratorio local de `127.0.0.1:18180`. Base de código `b252c59`. Los datos de verificación son ficticios.

| Operación | Implementación |
| --- | --- |
| Registro | Identificar, Describir y Registrar. Catálogo activo, selector de patrimonio, evidencias mediante el servicio de adjuntos y clave de idempotencia. |
| Edición | Panel lateral precargado con control de versión, corrección de destino y conservación del reporte original. |
| Atención | Acciones directas de inicio y reanudación, espera con motivo y reasignación contextual. |
| IA local | Clasificador publicado o reglas del catálogo, según disponibilidad. Sugerencia discreta con espera de escritura y descarte por contenido. Soluciones similares bajo demanda. |
| Inventario | Intervención y modificación del activo individual en una transacción de MongoDB. Se registra el equipo, el estado anterior, el nuevo estado y el ticket. |
| Finalización | Guarda un avance o cierra con resultado documentado. La reparación pendiente admite cierre cuando se documenta el reemplazo que restableció el servicio. |
| Obsolescencia | Recomendación técnica en el historial. La evaluación patrimonial sigue su trámite. |

## Archivos y reutilización

- `RegistrarTicketManual.tsx`, `TicketDetalle.tsx` y los componentes de `dominio` reutilizan los campos, superposiciones, avatares y estados del panel. `TicketUsuario.tsx` explica la espera y conserva el resultado de atención.
- `ticket_service.py` mantiene la máquina de estados, la aceptación, los participantes y la resolución. `vinculo_ticket_service.py` e `historial_inventario_service.py` validan los equipos y su pertenencia. El servicio de inventario sigue siendo el responsable del estado del activo.
- `ia_service.py` reutiliza `clasificacion_local.py` y `similitud_incidencias.py`. El simulador de la prueba visual reproduce respuestas bajo control. La recomendación guardada es una señal de uso, independiente de las evaluaciones de precisión.
- El laboratorio tiene doce categorías activas y representa Sin clasificar mediante el valor vacío. El formulario ofrece ese rótulo junto al catálogo, sin cambiar los valores históricos. El resumen distingue los estados del inventario de una futura evaluación confirmada de obsolescencia.

## Evidencias

La matriz de backend pasó 43 pruebas y la comprobación adicional del componente causante pasó por separado. En Chromium pasaron 15 escenarios y, tras el último ajuste al selector de equipo, se repitieron cinco recorridos con éxito. Se comprobó el foco por teclado, el colapso del menú y el diálogo de finalización con axe. La vista local y la sonda de la API devolvieron HTTP 200.

- [TypeScript y compilación](01f-compilacion-final.txt), [ESLint](02e-lint-final.txt) y [contrato de rutas](04c-contrato-final.txt).
- [Ciclo en MongoDB aislado](03c-ciclo-final.txt) y [matriz de regresiones](03d-matriz-final.txt) y [validación del causante dentro del conjunto](03e-causante.txt). La prueba incluye adjuntos, reintento de alta, intervención simultánea, reversión ante fallo, reparación, cierre, reapertura y privacidad.
- [Quince recorridos en Chromium](05d-navegador-validado.txt) y [comprobación final de los formularios y capturas](05e-visual-final.txt). Los registros de [la primera matriz](05b-navegador-final.txt) y [la repetición intermedia](05c-recorridos.txt) describen los fallos detectados durante la revisión. Las capturas se guardan fuera del árbol en `HelpDesk-MunicipalTI/evidencias/ciclo-tickets/capturas`, dentro de LocalAppData.
- La [primera prueba visual](05-navegador.txt) detectó que el rótulo Sin clasificar no estaba expuesto. La [primera matriz ampliada](03b-regresiones.txt) confirmó que el servidor normaliza las evidencias de imagen a WebP. La prueba de la descarga comprueba que el archivo normalizado se abre y conserva las dimensiones. La primera pasada amplia de Chromium expuso un cruce entre reanudación y edición. Las demás correcciones de esa pasada ajustaron los selectores al nuevo paso visible o a la ubicación del dato.

## Alcance de la revisión

La vista previa muestra el texto que se publicará como resultado de atención. El diagnóstico, los avances y el motivo interno de pausa quedan en la ficha de TI. El navegador usó un simulador puntual para mostrar una recomendación y una coincidencia reproducibles, y la API recibió datos de prueba propios. Las pruebas no miden la precisión del clasificador municipal ni garantizan entrega de notificaciones en la infraestructura definitiva.

El proxy Vite registró un cierre de WebSocket durante la suite amplia. El recorrido con las tres sesiones abiertas terminó y verificó la actualización de los tickets y avisos.

La recomendación de obsolescencia conserva el estado operativo. Para una futura evaluación patrimonial confirmada se propone un registro independiente por equipo con criterio técnico, evaluador, fecha, resolución y vínculo a la incidencia. El cierre ordinario sigue requiriendo un resultado y cuenta con una opción para servicio restablecido mediante reemplazo. El reemplazo físico se registra en Inventario con el procedimiento existente.
