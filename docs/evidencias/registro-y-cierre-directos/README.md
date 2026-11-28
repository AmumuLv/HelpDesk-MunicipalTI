# Registro y cierre directo de tickets

Trabajo en el laboratorio local con datos ficticios. Rama `diseno/registro-y-cierre-directos`, base `32e0920`.

- En el registro TI, la selección de una persona, una oficina o la cuenta propia carga las tarjetas del inventario correspondiente. Se ofrecen conjuntos completos, componentes y equipos individuales. La incidencia general o el equipo por identificar es una opción explícita.
- El paso Describir tiene un selector de categoría con los grupos existentes y un botón para cargar y quitar evidencias. El paso de asignación muestra disponibilidad, pendientes y la atención actual. El alta exitosa abre el ticket guardado.
- Finalizar muestra qué pasará con el ticket y, cuando corresponda, con el equipo. El diagnóstico técnico es opcional en el cierre ordinario. El seguimiento se guarda desde Finalizar y mantiene el estado del ticket. El cierre sin solución conserva un resultado explícito en la ficha.
- Inoperativo conserva el equipo en Inventario. La baja desde un cierre sin solución exige confirmación, permisos de inventario y ausencia de otros tickets abiertos que vinculen el mismo equipo. Se registran el cierre, la baja y la auditoría en la misma transacción.

El catálogo de estados incorpora `Inoperativo` mediante la migración `m031_estado_inoperativo`. El laboratorio responde en el puerto 18180 y la API de pruebas en el 18100.

## Vista de impacto elegida

El cierre presenta el resultado a la izquierda y las consecuencias sobre el ticket y el inventario a la derecha. En móvil el resumen se muestra debajo. Los iconos usan verde para solución, azul para reemplazo, ámbar para pendientes y rojo para cierre sin solución. La ficha muestra la descripción directamente y conserva el origen del reporte con un icono de color.

TypeScript, compilación y ESLint pasaron. La [prueba con el frontend compilado](10-vista-impacto-compilado.txt) verificó la distribución en escritorio, el diálogo en 390 px y el ciclo de mantener abierto y cerrar. La [primera ejecución con Vite en desarrollo](09-vista-impacto.txt) agotó la espera en la pantalla Resumen antes de llegar al registro.

## Evidencias

| Comprobación | Evidencia |
| --- | --- |
| Contrato del API, 174 llamadas del frontend comparadas con 167 rutas documentadas | [Salida del contrato](01-contrato.txt) |
| TypeScript y compilación de producción | [Salida de compilación](02-compilacion.txt) |
| ESLint | [Salida de lint](03-lint.txt) |
| Baja, permisos, confirmación, inventario y auditoría con MongoDB de pruebas | [Regresión de baja](04-api.txt) |
| Primera ejecución en Chromium | [Salida inicial](05-navegador.txt) |
| Reinicio de API en el laboratorio | [Salida de Docker](06-repeticion-api.txt) |
| Recorridos en Chromium con los controles nuevos | [Repetición de navegador](07-navegador-repeticion.txt) |
| Suite de ciclo de tickets en MongoDB de pruebas | [Resultado de pytest](08-ciclo-api.txt) |

La ejecución inicial conservó localizadores de la pantalla anterior y algunas comprobaciones leían el contenido antes de cargar la ficha. Las repeticiones ubican los controles por sus etiquetas actuales y esperan que aparezcan los datos guardados. Pasaron los nueve recorridos de la repetición. Ocho recorridos habían pasado en la primera ejecución y se conservaron sus resultados. La suite de ciclo del backend pasó sus cuatro casos. Se revisaron visualmente el registro y la asignación en claro, el cierre en oscuro y la ficha final en móvil. Axe no halló problemas graves ni críticos en el diálogo probado.

Los escenarios de sugerencia automática y disponibilidad simulada verifican la interfaz con datos ficticios. La prueba de baja usa MongoDB de pruebas y consulta el estado guardado después de cada operación.
