# Integración predictiva de Análisis IA

## Diagnóstico y cambios

**Confirmado.** La referencia `51d5c71` proyectaba con una historia breve y mostraba una banda calculada con residuos del entrenamiento. La probabilidad de equipos devolvía un valor heurístico aunque no hubiera un modelo publicado. Las dos regresiones reprodujeron ambos casos antes de integrar. [Ejecuciones](01-pruebas.txt).

Se reutilizaron el conjunto cronológico y la regresión logística de `ia/modelo-validado`. Las variables se construyen antes del corte. La etiqueta registra al menos un ticket de equipo en los 90 días siguientes. Se exige seguimiento completo y separación de 90 días entre el final de las etiquetas de entrenamiento y el tramo de evaluación. El estimador se compara con líneas base de equipo, tipo y clase mayoritaria. El entrenamiento, la evaluación, la publicación y la reversión quedan fuera de las consultas y usan versiones JSON. Una ficha sin estimación publicada conserva las alertas preventivas y el historial. El PDF usa el mismo estado. Los tickets por familia siguen disponibles como recuentos observados.

El pronóstico mantiene la regresión lineal y la compara con el último valor, el promedio histórico, el promedio móvil, la mediana móvil y una referencia anual cuando hay suficiente historia. Usa cuatro tramos futuros por horizonte y excluye el día en curso del ajuste y la evaluación. Conserva los días en cero y los picos reales. Calcula el MAE global y por día del horizonte. La consulta de tendencia conserva los filtros de tickets integrados previamente. El panel y el contrato mantienen el alcance del pronóstico y la ficha presenta probabilidades solo junto al estado de validación.

## Comparación retrospectiva

Las cifras corresponden a series ficticias con 300 días y cuatro ventanas. Los MAE seleccionados corresponden a los mismos tramos utilizados para elegir el método.

| Serie | Horizonte | MAE lineal anterior | MAE seleccionado | Método seleccionado |
| --- | ---: | ---: | ---: | --- |
| Tendencia | 7 días | 0,036 | 0,036 | Tendencia lineal |
| Tendencia | 14 días | 0 | 0 | Tendencia lineal |
| Tendencia | 30 días | 0 | 0 | Tendencia lineal |
| Intermitente con picos | 7 días | 1,429 | 0,321 | Mediana móvil |
| Intermitente con picos | 14 días | 3,696 | 2,554 | Último valor |
| Intermitente con picos | 30 días | 2,775 | 2,250 | Último valor, empatado con la mediana móvil |

**Riesgo posible.** La cobertura de la banda original cambió entre las series. Medirla en estos escenarios no calibra un intervalo para la Municipalidad. La versión integrada expone la proyección puntual, con límites nulos hasta validar un intervalo en tramos posteriores independientes. [Guion](evaluar-volumen.py) · [Resultados](02-medicion.txt).

**No verificado con datos institucionales.** La validación predictiva sigue pendiente. El laboratorio demuestra el comportamiento con datos insuficientes y los recorridos de entrenamiento, versiones y permisos con datos ficticios. La integración se mantuvo local. El alcance se limita a las dos regresiones, su contrato y su presentación. [Comprobaciones de frontend](03-frontend.txt).
