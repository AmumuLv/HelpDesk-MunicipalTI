# Instalación aislada con autenticación y HTTPS

Esta guía usa el perfil `compose.produccion.yml` con el proyecto Docker en laboratorio. `compose.publico.yml` activa TLS y cookies seguras. Los únicos puertos publicados son los de Caddy, en `127.0.0.1`. En un equipo con Docker Desktop, el navegador de ese equipo abre la dirección local.

## Preparar archivos de secretos

1. Copia `.env.example` a `.env` dentro de una copia de trabajo aislada. Usa un nombre de proyecto Docker distinto de la instalación operativa y comprueba las etiquetas de sus volúmenes.
2. Genera claves aleatorias distintas de **32 o más caracteres alfanuméricos** para el administrador de MongoDB, el usuario de aplicación, el migrador y Redis. Usa archivos de una sola línea, UTF-8 sin BOM. El keyFile de la réplica es otro secreto, en Base64, de 64 a 1024 caracteres. MongoDB lo copia a un archivo temporal propio con permiso `0600`. Las contraseñas alfanuméricas permiten construir las URI de PyMongo y Redis sin ambigüedad de codificación.
3. Guarda los archivos en un directorio externo al repositorio y asigna sus rutas absolutas a las variables `*_PATH` de `.env.example`. En Compose local los secretos basados en archivo se montan como archivos del host. El motor debe poder leerlos y el UID del servicio debe poder leer cada archivo que reciba. En Linux, protege el directorio con `0700` y habilita lectura a los UIDs concretos mediante permisos o ACL del archivo. En Windows, restringe el acceso al directorio con permisos de NTFS. Comprueba dentro del servicio con `test -r`; evita comandos que impriman los archivos.
4. Conserva `SECRET_KEY` y otros secretos de aplicación por el canal separado de la guía de respaldos. El archivo `.env` se mantiene fuera de Git. Los secretos de las bases se entregan por archivo y las URI resultantes se construyen en memoria. Un administrador del host con acceso a Docker sigue teniendo acceso privilegiado.
5. Elige una subred Docker libre. `PROXY_SUBNET` y `CADDY_PROXY_IP` deben corresponder a la misma red. Para comprobar la IP efectiva de Caddy usa `docker inspect --format '{{json .NetworkSettings.Networks}}' <contenedor-proxy>`.

## Arranque limpio

Para un laboratorio local define `PUBLIC_DOMAIN=localhost`, `CADDY_TLS_DIRECTIVE="tls internal"` y, si usas el puerto 18443, `HTTPS_PORT=18443` y `PUBLIC_HTTPS_SUFFIX=:18443`. El sufijo hace coincidir el origen de CORS y WebSocket con la dirección del navegador. La red de datos no publica MongoDB ni Redis.

```powershell
docker compose -p helpdesk-produccion-lab -f docker-compose.yml -f compose.produccion.yml -f compose.publico.yml config --quiet
docker compose -p helpdesk-produccion-lab -f docker-compose.yml -f compose.produccion.yml -f compose.publico.yml up -d --build --wait
```

Comprueba `https://localhost:18443/healthz` y `https://localhost:18443/api/health` con el certificado raíz del laboratorio. Extrae la raíz pública desde `/data/caddy/pki/authorities/local/root.crt` en el contenedor Caddy y úsala con `curl --cacert` para esa prueba. El directorio `/data` de Caddy conserva el certificado y su clave privada al reiniciar. La primera cuenta administrativa de la web se crea por el procedimiento soportado por la versión de la aplicación. Esa cuenta es diferente de `helpdesk_admin`, que administra MongoDB.

MongoDB habilita la autenticación del conjunto y el bootstrap crea los usuarios de forma local. La API y ARQ reciben solo la cuenta `helpdesk_app`, con `readWrite` en `MONGO_DB`. `mongo-migrar` recibe la cuenta separada `helpdesk_migracion`, con `dbAdmin` y `readWrite` en esa base, y termina al aplicar el esquema. `helpdesk_admin` administra usuarios y supervisa la réplica. Los archivos de esa cuenta se montan solo en la inicialización. Si se cambian archivos de contraseñas en una instalación ya autenticada, primero se rotan las cuentas en MongoDB y luego se despliegan los archivos correspondientes. Una credencial discordante detiene el arranque. [Excepción localhost de MongoDB](https://www.mongodb.com/docs/manual/core/localhost-exception/).

## Ensayo de traslado a autenticación

1. Verifica el respaldo cifrado integral y su restauración en un proyecto nuevo. Emplea el procedimiento del Prompt 2, que compara documentos, archivos y referencias. Registra el punto de recuperación en el manifiesto.
2. Detén los escritores **del proyecto ficticio** y conserva intactos los volúmenes de origen. Usa copias apagadas de `mongo-data`, `mongo-config` y `api-data` en volúmenes separados, manteniendo propietario, permisos y estructura. Conserva el nombre lógico del miembro de réplica `mongo:27017`, la versión mayor del motor y el nombre de base. Si hay usuarios de Mongo preexistentes, valida las credenciales y prepara las cuentas del perfil con un administrador vigente antes de usar la copia. La excepción localhost solo se aplica si todavía no hay usuarios ni roles.
3. Prueba el arranque con esas copias y con archivos de credenciales nuevos. Comprueba colecciones, referencias, historial, inventario, foto y adjunto. Comprueba también login de TI y portal. Reúne evidencia antes de autorizar cualquier procedimiento sobre una instalación operativa.
4. Si la copia falla, detén solo el proyecto de destino. El proyecto de origen y su respaldo cifrado permiten volver al punto de recuperación verificado.

## Respaldo programado de MongoDB

El servicio opcional `backup` escribe únicamente un volcado de MongoDB. Para el perfil autenticado configura un archivo MongoDB Database Tools externo en `MONGO_BACKUP_CONFIG_PATH` con `uri` y `password` mediante JSON o YAML. Es preferible usar una cuenta exclusiva con el rol `backup`, en lugar de dar al planificador el secreto del administrador. La URI lleva al usuario de respaldo y a `authSource=admin`. El volcado autenticado usa `--oplog` y solo publica su archivo tras verificar que el gzip se pueda leer y contenga datos. El perfil conserva el historial de volúmenes con su opción de retención configurada.

El archivo del planificador se guarda **sin cifrar** y puede contener datos personales y hashes de autenticación. Se debe custodiar el volumen y usarlo según la autorización de la institución. La recuperación integral usa MongoDB y `api-data` como conjunto cifrado, con SHA-256 y verificación de documentos, fotos y adjuntos. El planificador y la exportación Excel cubren fines distintos. El ensayo de recuperación del Prompt 2 usa únicamente bases ficticias y, en esta fase, se ejecutó con `--conservar-volumenes`. [Restauración con MongoDB Database Tools](https://www.mongodb.com/docs/database-tools/mongorestore/).

## Reinicio y alcance

Caddy, Nginx, ClamAV, MongoDB, Redis, API y ARQ tienen comprobaciones de salud en este perfil. Los servicios permanentes usan `unless-stopped`. MongoDB y Redis guardan sus datos en sus propios volúmenes. Caddy mantiene su almacenamiento y configuración. ClamAV mantiene las firmas en su volumen. La API y ARQ comparten `api-data`.

El perfil está configurado para aprobar primero en la misma computadora. Cualquier publicación en otras interfaces requiere autorización escrita, revisión del destino, verificación de DNS y TLS y comprobación de conectividad desde una segunda máquina. Esta tarea se ejecutó en Docker Desktop con los contenedores del laboratorio aislados, sin reiniciar el host que comparte el motor con la instalación operativa.
