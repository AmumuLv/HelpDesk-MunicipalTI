# Resultados de carga y recursos

El calentamiento queda fuera de la tabla. El p99 describe solo esta muestra corta.

| Operación | Concurrencia | Solicitudes | p50 ms | p95 ms | p99 ms | Errores |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| tickets | 5 | 10 | 400 | 584 | 608 | 0 (0.0%) |
| tickets | 15 | 30 | 792 | 902 | 923 | 0 (0.0%) |
| tickets | 30 | 60 | 1768 | 2611 | 2672 | 0 (0.0%) |
| excel | 5 | 10 | 6670 | 6780 | 6781 | 0 (0.0%) |
| excel | 15 | 30 | 19822 | 21256 | 21434 | 0 (0.0%) |
| excel | 30 | 60 | 48367 | 57879 | 58285 | 0 (0.0%) |
| pdf | 5 | 10 | 2415 | 5967 | 7299 | 0 (0.0%) |
| pdf | 15 | 30 | 4342 | 6538 | 6986 | 0 (0.0%) |
| pdf | 30 | 60 | 6954 | 8718 | 9409 | 0 (0.0%) |

| Servicio | Mediana en reposo, MiB | Pico muestreado bajo carga, MiB | Pico en el reinicio de ClamAV, MiB |
| --- | ---: | ---: | ---: |
| mongo | 257.5 | 428.5 | 407.0 |
| redis | 3.6 | 7.8 | 8.0 |
| api | 269.7 | 839.5 | 159.9 |
| worker | 135.5 | 166.9 | 150.6 |
| web | 8.0 | 8.2 | 7.8 |
| proxy | 17.3 | 26.1 | 14.1 |
| clamav | 1019.0 | 1023.0 | 946.2 |

Se excluyen muestras de contenedores detenidos que devuelven 0 B.
