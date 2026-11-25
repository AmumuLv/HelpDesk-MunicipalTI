# Integración del contexto y las herramientas de Análisis IA

**Confirmado.** El cálculo de «mes anterior» devolvía el mes actual en la referencia `991dc91`. Se corrigió el cálculo y se añadieron pruebas del cambio de año y febrero bisiesto. [Línea base](00-linea-base.txt) · [Ejecuciones](01-pruebas.txt).

Se integraron los cambios de `ia/intenciones` e `ia/contexto-herramientas`. El asistente interpreta preguntas de seguimiento y guarda el contexto mínimo durante 30 días por cuenta. Comprueba los permisos vigentes al continuar, recuperar una respuesta y abrir el historial. Las herramientas de consulta usan reglas locales y un clasificador de TF‑IDF con regresión logística para resolver variantes. Las peticiones dudosas solicitan aclaración. Este paso no activó proveedores para Análisis IA.

Las consultas preventivas reutilizan el alcance de tickets de la bandeja, incluidos conjuntos históricos y categorías retiradas presentes en tickets visibles. Próximos vencimientos y vencidos usan el plazo de respuesta para tickets nuevos y el de resolución para tickets en atención. El orden por plazo se calcula antes de paginar. El resumen predictivo distingue historial, reglas y probabilidades de un modelo publicado. Las migraciones de conservación e índices comparten el prefijo 028 y se verifican por identificador completo.

La conversación ficticia conservó la oficina durante los seguimientos. MongoDB confirmó 2 tickets del mes anterior, 1 vencido, 2 equipos de la oficina y 1 ticket próximo a vencer. La prueba cotejó los documentos de tickets y equipos antes y después. [Consulta y planes](02-mongo.txt).

**Riesgo posible.** El clasificador aceptó 10 de 64 frases provisionales y acertó en 6. Las cifras describen el clasificador aislado. Las reglas explícitas siguen teniendo precedencia para reconocer consultas conocidas. [Evaluación provisional y matriz de confusión](03-intenciones-provisional.txt).

## Verificación

La primera ronda amplia aprobó 182 pruebas y 15 subpruebas. Cuatro casos fallaron, tres de ellos también en `991dc91`. Los cuatro pasaron en la repetición focalizada. Otro recorrido aprobó 13 casos de contexto, conteos de tickets y migraciones. Pasaron TypeScript, ESLint y un escenario de Chromium. [Resultados de pytest](01-pruebas.txt) · [Recorrido focal](05-pruebas-focales.txt).

**No verificado.** Evaluación independiente del clasificador, precisión con datos municipales y rendimiento en el servidor definitivo. El Chatbot TI externo conserva su implementación y se verificó con regresiones locales, sin llamadas a proveedores. La interfaz mantiene su distribución y añade etiquetas para las fuentes de las lecturas nuevas. [Verificación del frontend](04-frontend.txt).
