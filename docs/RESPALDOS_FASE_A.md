# Respaldos y recuperación · Fase A

El comando de esta fase reúne MongoDB, adjuntos y fotos en un conjunto cifrado. Su origen y destino son proyectos Docker ficticios del archivo compose.pruebas.yml. Para evitar cruces con instalaciones reales exige el perfil de restauración, los volúmenes del proyecto de prueba, una réplica privada y el nombre de base de datos de laboratorio.

## Cobertura comprobada

| Datos | Automático actual, perfil backup | Traslado actual, tools/trasladar.py | Manual cifrado de fase A |
| --- | --- | --- | --- |
| MongoDB | **Parcial.** Vuelca la base sin oplog, sin cifrado y sin comprobar el número de documentos. | **Parcial.** Vuelca la base activa con la API y el worker detenidos. No usa oplog. | **Cubierto.** Réplica dedicada, volcado íntegro con oplog, restauración con reproducción y comparación de documentos por colección. |
| Adjuntos y fotos de api-data | **No cubierto.** El volumen de archivos no está montado en el servicio automático. | **Parcial.** Copia uploads y guarda un SHA-256, sin cotejar todas las referencias de MongoDB. | **Cubierto.** Copia uploads durante la misma pausa y contrasta referencias, tamaños y hashes disponibles. Verifica de nuevo los archivos escritos en el destino. |
| Configuración y .env | **Parcial.** MongoDB conserva la configuración que vive en documentos. Los valores de entorno quedan fuera. | **Parcial.** La configuración de Mongo viaja con los datos. Un .env nuevo se genera por separado cuando falta. | **Parcial.** Conserva la configuración de Mongo y registra el commit y las versiones. Las claves y .env siguen un canal separado. |
| Modelos entrenados | **Parcial.** Conserva los datos de aprendizaje de MongoDB. | **Parcial.** Conserva los mismos datos de aprendizaje. | **Parcial.** Conserva los datos persistidos. En el commit revisado, el modelo de riesgo de scikit-learn se entrena en memoria y se vuelve a calcular. No se encontró un artefacto firmado de ese modelo para copiar. |
| Certificados y claves de Caddy | **No cubierto.** caddy-data es un volumen aparte. | **No cubierto.** El traslado solo copia MongoDB y uploads. | **No cubierto.** El laboratorio recupera la aplicación. La recuperación TLS y la custodia de sus claves requieren un procedimiento separado. |

[Respaldo automático](evidencias/respaldos/08-respaldo-automatico.txt), [traslado](evidencias/respaldos/09-traslado.txt) y [volúmenes, modelos y configuración](evidencias/respaldos/10-cobertura-codigo.txt). No se conserva la caché ni la cola efímera de Redis, archivos PDF o Excel ya generados en el directorio de exportaciones, respaldos anteriores ni firmas de antivirus. Los datos que originaron los reportes en MongoDB sí se recuperan.

El **respaldo automático actual** se activa con el perfil opcional y programa volcados de MongoDB. El **respaldo manual cifrado** se ejecuta bajo demanda y reúne la base y los archivos. La **exportación de reportes** entrega una vista de información, por ejemplo un Excel, y no permite reconstruir la instalación. El **traslado** es un procedimiento para mover datos a otro dispositivo y tiene su propio formato. No intercambies esos archivos entre herramientas.

## Punto de recuperación y cifrado

La herramienta pausa la API del laboratorio, inventaría documentos y referencias, ejecuta el volcado completo de la réplica con mongodump --oplog y copia el volumen de archivos. La API se reanuda al finalizar la ventana de captura, incluso si falla el respaldo. El comando bloquea operaciones simultáneas del mismo proyecto en el mismo directorio temporal. No puede haber otros escritores. Comparar el inventario antes y después detecta cambios observables, pero no reemplaza la pausa coordinada de todos los escritores. El punto recuperable es la hora de captura que figura en el manifiesto. La pérdida máxima esperada depende de la antigüedad de la última copia que se pueda restaurar.

MongoDB exige un volcado completo de la réplica para usar --oplog. Por eso el laboratorio rechaza servidores con otra base de aplicación y utiliza un destino aislado y vacío con mongorestore --oplogReplay. Una réplica de un solo nodo sigue teniendo oplog. Una instancia independiente sin modo réplica carece de él. Para una copia coherente de esa modalidad se tendría que detener toda escritura durante el volcado y la captura de archivos. Esa modalidad no se ejecutó en esta fase. [Opciones de mongodump](https://www.mongodb.com/docs/database-tools/mongodump/), [opciones de mongorestore](https://www.mongodb.com/docs/database-tools/mongorestore/).

Se eligió **GPG con clave pública**. Basta instalar en el servidor la clave pública del destinatario, y la recuperación necesita el llavero privado. Valida la huella de la clave pública por un canal independiente. El hash exterior ayuda a comprobar la transferencia y los hashes internos verifican cada archivo. La autenticidad de la procedencia debe comprobarse mediante el control del repositorio de respaldos o un registro de huellas custodiado por separado. Cualquiera que tenga la clave pública podría cifrar otro archivo.

La custodia de la clave privada corresponde al responsable que designe la institución. Genera y guarda esa clave en un equipo de custodia o soporte autorizado separado del servidor y del destino de respaldos. Usa una frase de paso en operación real. Protege también los directorios temporales porque allí se ensamblan archivos antes de cifrarlos y se abren durante una recuperación. En el ensayo se usó una clave ficticia efímera en el mismo equipo con una carpeta separada para representar la custodia.

Conserva .env y SECRET_KEY por un canal institucional separado, con acceso restringido. Incluye cualquier clave de licencia o integración requerida por la instalación que se vaya a recuperar. Perder SECRET_KEY invalida las sesiones y las firmas de cualquier artefacto firmado con esa clave. En la versión evaluada el modelo revisado se entrena en memoria. El ensayo usa la misma clave que declara el Compose ficticio y crea sesiones nuevas para verificar el login.

**Anexo C.** La institución aún no ha definido requisitos de conservación, custodio ni destinos autorizados. La retención se activa solo si se indica en el comando. No se fija por defecto un plazo ni un destino externo.

## Ensayo reproducible con Docker

Necesitas Python 3.11 o posterior, GPG, Docker Compose, las imágenes de pruebas de compose.pruebas.yml y el puerto local 18101 libre. Ejecuta desde la rama infra/respaldos. En Windows con GPG de Git, pasa la ruta al ejecutable mediante --gpg antes del subcomando. El comprobador genera un origen nuevo y un destino nuevo con nombres aleatorios. MongoDB, Redis y los archivos son ficticios.

    python tools/verificar_restauracion.py

El ensayo crea cuentas, inventario, un ticket con conversación y eventos, una conversación de Análisis IA, un adjunto y una foto. Comprueba los rechazos antes de construir el respaldo válido, copia al segundo directorio, destruye los volúmenes del origen, crea el destino y restaura desde la copia. Después abre el adjunto y la foto por HTTP, comprueba sus hashes y compara las respuestas de la API anteriores y posteriores. La prueba adicional de disco lleno inyecta ENOSPC en la escritura de destino y verifica el aviso, la salida con error y la ausencia de un paquete publicado.

Para ejecutar el recorrido manual en un laboratorio, usa primero el perfil de restauración y siembra el origen ficticio. Mantén el .env operativo fuera de esta copia de trabajo.

    docker compose -p helpdesk-respaldo-a -f compose.pruebas.yml --profile restauracion up -d --no-build --wait api-restauracion
    python tools/respaldos.py respaldar --proyecto helpdesk-respaldo-a --destino RUTA_LOCAL_FUERA_DEL_REPO --clave-publica RUTA_PUBLICA

El destino externo opcional se recibe con --copia-externa y debe existir. Copia el paquete ya cifrado y compara su SHA-256. Una segunda carpeta en el mismo disco prueba el mecanismo de copia, pero no aporta recuperación frente a la pérdida del equipo. Si la institución aprueba un plazo, --retencion-dias elimina solo paquetes del programa más antiguos en el destino local después de un respaldo exitoso. La retención del destino externo se administra por separado.

En otro proyecto ficticio nuevo, crea primero MongoDB, Redis y el inicializador. Crea la API detenida para que el volumen esté disponible sin disparar migraciones.

    docker compose -p helpdesk-respaldo-b -f compose.pruebas.yml --profile restauracion up -d --no-build --wait mongo redis mongo-init
    docker compose -p helpdesk-respaldo-b -f compose.pruebas.yml --profile restauracion create --no-build api-restauracion
    python tools/respaldos.py restaurar --proyecto helpdesk-respaldo-b --origen ARCHIVO.helpdesk.gpg --llavero RUTA_DE_CUSTODIA
    docker compose -p helpdesk-respaldo-b -f compose.pruebas.yml --profile restauracion up -d --no-build --wait api-restauracion

El paquete contiene un manifiesto con hora UTC, commit, versiones, número de documentos por colección, referencias, tamaños en bytes y SHA-256. La restauración valida cada archivo antes de escribir y vuelve a leer los archivos del volumen. Ante un error después de empezar a escribir, conserva la copia y repite sobre otro destino ficticio vacío. En el ensayo automatizado, el tiempo de recuperación empieza al crear el destino y termina al completar las comprobaciones HTTP. No mide el tiempo de recuperar un servidor físico, instalar Docker o recuperar la clave privada.

## Repetición sobre la entrega de tickets e IA

El 26/11/2026 se repitió el ensayo con la rama `entrega/tickets-ia`. La
instalación inicial del laboratorio usa un token generado para esa ejecución.
Si Docker agotó sus rangos automáticos, indica una subred IPv4 libre con
`--subred`. El origen y el destino usan esa red en momentos distintos.

```powershell
py -u tools/verificar_restauracion.py --gpg 'C:/Program Files/Git/usr/bin/gpg.exe' --subred 10.244.122.0/24 --conservar-volumenes
```

Se verificaron los rechazos de volcado vacío y de un archivo faltante. La
copia ficticia cifrada tuvo 101 documentos y ocupó 15 887 bytes. El respaldo
tardó 12,54 s. La restauración tardó 39,05 s hasta comprobar login de TI y
portal, ticket e historial, inventario, conversaciones, adjunto y foto. El
comprobador verificó SHA-256 y recuentos de colecciones. La instalación
operativa requiere su propio respaldo y un procedimiento de recuperación
verificado antes de migrar sus datos.

## Ante un fallo

Conserva la última copia verificada. Revisa la salida de error, el espacio libre, los permisos, la disponibilidad de la réplica y el montaje del destino. Si falla la copia externa, el paquete local permanece disponible y el proceso termina con error. Si falta un archivo registrado o el volcado está vacío, corrige el origen y repite. Si se interrumpe una restauración, descarta únicamente el destino ficticio incompleto. Para producción, prepara y revisa la recuperación como parte de un cambio autorizado antes de mover datos.

La recomendación operativa **3-2-1** es conservar tres copias incluyendo los datos en uso, en dos medios distintos, con una copia fuera del local. La verificación completa exige restaurar periódicamente en un entorno aislado. Esta fase deja el procedimiento manual y el ensayo. La programación del cron real, el cambio de credenciales y los requisitos institucionales quedan pendientes.
## Resultado del 18/11/2026

Rama infra/respaldos creada desde dce0529, línea base del Prompt 1. La evidencia conserva el estado limpio de partida y las 21 pruebas de herramientas aprobadas antes de los cambios. No se encontró AGENTS.md en el repositorio ni en sus directorios superiores. [Estado de partida](evidencias/respaldos/00-git.txt), [línea base](evidencias/respaldos/01-linea-base.txt).

| Verificación | Resultado | Evidencia |
| --- | --- | --- |
| Ensayo integral del commit 206a953 | Aprobado. 89 documentos, tres archivos en el manifiesto, un adjunto y una foto. Coincidieron los conteos por colección, el historial y las respuestas comprobadas. Los hashes de la foto y del adjunto fueron distintos y cada uno coincidió con su original. | [Ensayo final](evidencias/respaldos/19-ensayo-final.txt) |
| Tiempo y espacio | Respaldo en 45,91 segundos. Cada copia cifrada ocupó 15.447 bytes. Recuperación en 116,69 segundos con una copia externa simulada. | [Medidas de laboratorio](evidencias/respaldos/19-ensayo-final.txt) |
| Fallos de volcado y archivos ausentes | Confirmado. La base ficticia sin usuarios y el adjunto ausente produjeron salida 1 sin publicar un paquete. Un gzip sin contenido falló la prueba de regresión antes de la corrección y la aprobó después. | [Ensayo](evidencias/respaldos/19-ensayo-final.txt), [regresión antes](evidencias/respaldos/16-volcado-vacio-antes.txt), [regresión después](evidencias/respaldos/17-volcado-vacio-despues.txt) |
| Publicación atómica y fallo de disco | La regresión de un parcial ajeno falló antes de usar temporales exclusivos y pasó después. Se inyectó ENOSPC sin llenar un disco y se verificó que no se publicara un archivo parcial. | [Antes](evidencias/respaldos/05-regresion-antes.txt), [después](evidencias/respaldos/18-herramientas-final.txt) |
| Pruebas de herramientas y comprobaciones estáticas | 29 pruebas aprobadas, cero omisiones. También aprobaron la compilación de Python, la verificación de manuales y la revisión de archivos publicables. | [Pruebas](evidencias/respaldos/18-herramientas-final.txt), [Python](evidencias/respaldos/22-python-final.txt), [manuales](evidencias/respaldos/20-manuales.txt), [publicación](evidencias/respaldos/21-verificacion-publicacion.txt) |
| Primeros intentos del ensayo | Fallaron antes de crear el paquete por la ruta de GPG en Windows y por una llamada HTTP anterior a la disponibilidad de la API reiniciada. Los reintentos esperaron a la API y usaron la ruta correcta. | [Inicio](evidencias/respaldos/04-ensayo.txt), [reintento](evidencias/respaldos/06-ensayo-reintento.txt), [primer ensayo completo](evidencias/respaldos/11-ensayo-api-lista.txt), [ensayo con dos imágenes distintas](evidencias/respaldos/12-ensayo-validado.txt) |
| Suite backend completa, TypeScript, ESLint y navegador | No ejecutados de nuevo en esta fase. El cambio está en herramientas y documentación. El ensayo usa el backend real de pruebas. | [Línea base del Prompt 1](evidencias/linea-base/44-informe-2026-11-18.md) |
| Validación operativa | No verificados un destino físico fuera del local, una recuperación con Caddy, un MongoDB independiente ni un plan de custodia real. | [Alcance y retiro del laboratorio](evidencias/respaldos/19-ensayo-final.txt) |

El ensayo retiró los proyectos y volúmenes de prueba. El diseño, las rutas y las reglas de la aplicación se conservaron. Los únicos cambios de código son la herramienta, sus pruebas y el comprobador del ensayo.
