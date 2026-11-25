# Datos de intenciones de Análisis IA

Cada archivo JSON usa las intenciones como claves y listas de frases en español como valores. Los nombres coinciden con las 30 lecturas registradas en el catálogo y las dos clases `fuera_de_dominio` e `intento_de_manipulacion`. Los archivos de entrenamiento y calibración son parte del ajuste. `evaluacion-provisional.json` se mantiene separado y sus métricas son **provisionales y no concluyentes**.

## Evaluación independiente

1. Encarga las frases a una persona que conozca la mesa de ayuda y que todavía no haya visto el entrenamiento, la calibración ni la evaluación provisional.
2. Entrégale solamente el inventario de intenciones y las descripciones de sus lecturas. Pídele varias preguntas naturales por clase, con distintas longitudes, orden y ortografía. Incluye preguntas ajenas a la mesa de ayuda y solicitudes de acciones o acceso que el módulo no realiza.
3. Completa `evaluacion-independiente.json`, inicialmente un objeto vacío. Usa nombres ficticios y evita datos personales, contraseñas y tokens. Para una primera medición estable, conviene tener al menos diez frases distintas por clase y registrar sus cantidades.
4. Dentro del backend ejecuta `python -m app.scripts.intenciones evaluar`. Guarda la matriz, las métricas y el volumen descartado. Si se ajusta el clasificador según este resultado, reserva nuevas frases independientes para medir la siguiente versión.

## Comandos

```text
python -m app.scripts.intenciones entrenar
python -m app.scripts.intenciones evaluar --provisional
python -m app.scripts.intenciones evaluar
```

El comando de entrenamiento actualiza `modelo.json` por reemplazo atómico. Al distribuir un artefacto nuevo se reinicia el proceso de API para que la siguiente petición lea la versión empaquetada. El entrenamiento no se ejecuta durante las consultas.