# Instalación institucional de Mesa de Ayuda TI

Esta guía distingue el ensayo de aceptación local de la puesta en servicio en la institución. El ensayo debe usar un nombre de proyecto, volúmenes, credenciales y datos ficticios propios. Consulta el [informe de rendimiento](evidencias/rendimiento-guia/README.md) y sus pendientes antes de usar una versión por primera vez.

## 1. Preparar el servidor

Reserva un equipo para la aplicación con SSD, UPS, red estable y espacio medido para MongoDB, adjuntos, firmas de antivirus, exportaciones temporales y respaldos. Reserva un segundo destino para los respaldos y un equipo o VM independiente para restaurarlos. Define una ventana de mantenimiento y una persona que pueda autorizar el retorno a la versión anterior. Los tamaños orientativos y las condiciones ensayadas aparecen en el informe.

En Linux, instala Docker Engine y el complemento Compose desde las instrucciones de tu distribución. En Windows, el ensayo usa Docker Desktop con WSL 2 y contenedores Linux. La documentación de Docker indica que Docker Desktop requiere suscripción para entidades gubernamentales. [Instalación de Docker Engine](https://docs.docker.com/engine/install/) · [Docker Desktop para Windows](https://docs.docker.com/desktop/setup/install/windows-install/) · [Licencia de Docker Desktop](https://docs.docker.com/subscription-billing/desktop-license/).

En PowerShell, comprueba las versiones. La primera orden debe mostrar una versión de servidor y la segunda una versión de Compose. Si solo aparece el cliente o hay un error de conexión al motor, inicia Docker y vuelve a comprobar.

```powershell
docker version --format '{{.Server.Version}}'
docker compose version
```

## 2. Descargar la versión aprobada y generar las credenciales

Descarga el ZIP de la versión aprobada o clona el repositorio autorizado en un directorio nuevo. Si usas Git, comprueba que `git rev-parse HEAD` coincide con el identificador que figura en el acta. Para el ZIP conserva ese identificador y el SHA-256 del artefacto de distribución.

En el ensayo de Windows, desde la raíz del proyecto, estos comandos generan una configuración nueva y protegen los archivos externos mediante NTFS. Python 3.11 o posterior se usa para las herramientas del ensayo. `preparar_laboratorio.py` rechaza carpetas existentes y al terminar imprime el nombre del proyecto. No copies esta configuración de laboratorio a producción.

```powershell
$secretos = Join-Path $env:TEMP ('helpdesk-rendimiento-' + [guid]::NewGuid().ToString('n'))
py tools/preparar_laboratorio.py $secretos
$identidad = [System.Security.Principal.WindowsIdentity]::GetCurrent().Name
icacls $secretos /inheritance:r /grant:r "${identidad}:(OI)(CI)F" 'SYSTEM:(OI)(CI)F'
py tools/laboratorio_rendimiento.py config
```

Para la instalación institucional, parte de `.env.example` y define `APP_ENV=production`, un `SECRET_KEY` nuevo de al menos 32 caracteres, un `INSTALACION_TOKEN` distinto de al menos 32 caracteres y la clave Fernet `LICENSE_ENCRYPTION_KEY`. Usa el generador criptográfico institucional. Asigna una contraseña aleatoria alfanumérica distinta a cada cuenta de MongoDB y a Redis, y prepara un keyFile Base64 de 64 a 1024 caracteres para la réplica. Guarda los cinco archivos externos como ASCII sin BOM ni CR, con LF al final, y asigna sus rutas a las variables `*_PATH` del [perfil de producción](PRODUCCION_LOCAL.md). Custodia también `.env` y `SECRET_KEY` fuera de Git. Protege las credenciales del perfil de respaldo según el procedimiento de recuperación.

## 3. Instalar y comprobar la pila por HTTPS local

El siguiente bloque corresponde a una instalación limpia de aceptación. La sobrescritura de red es exclusiva del laboratorio. Confirma que las subredes privadas están libres en ese host antes de usarla. `config --quiet` termina con código cero y `up --wait` espera los servicios saludables y las migraciones terminadas.

```powershell
$c = @('-p','helpdesk-rendimiento-ficticio','-f','docker-compose.yml','-f','compose.produccion.yml','-f','compose.publico.yml','-f','compose.rendimiento.yml')
docker compose @c config --quiet
docker compose @c up -d --build --wait --wait-timeout 360
docker compose @c ps -a
```

**Bloqueo observado en la compilación limpia:** el repositorio de paquetes de ClamAV actualizó libxml2 a `2.13.9-r3` y la construcción exige `2.13.9-r2`. Confirma la corrección y vuelve a probar la construcción completa en un entorno limpio antes de aprobar esta versión. El ensayo de rendimiento registra de qué imágenes partió. [Salida de compilación](evidencias/rendimiento-guia/01-arranque.txt).

Caddy emite un certificado local. La comprobación usa Python/OpenSSL, confía en la raíz pública que extrae del proxy y verifica el nombre `localhost`. Espera HTTP 200 y el estado `ok`. El cliente `curl.exe` de Windows estaba enlazado a Schannel y devolvió que desconocía el estado de revocación del certificado del laboratorio. [Prueba del cliente Windows](evidencias/rendimiento-guia/25-validacion-cierre.txt) · [Sonda con la raíz local](evidencias/rendimiento-guia/27-https-y-parada.txt).

```powershell
py tools/laboratorio_rendimiento.py salud $secretos
```

Abre la URL del laboratorio, completa el asistente de instalación con el token y registra una cuenta inicial con contraseña generada. Comprueba que el login abre el panel. La confirmación mediante API registra la solicitud de instalación, el inicio de sesión y las operaciones autenticadas. La cuenta web y las cuentas de MongoDB son distintas. [Creación del administrador](evidencias/rendimiento-guia/09-semilla.txt) · [Sondas y descargas](evidencias/rendimiento-guia/09c-semilla-final.txt).

## 4. Importar el inventario de prueba y preparar el dominio

En el panel abre la importación del inventario, descarga la plantilla y carga primero un CSV o Excel pequeño con equipos ficticios. Revisa la previsualización y el conteo de válidos, confirma y comprueba los equipos en la oficina correcta. Descarga una exportación para verificar también esa operación. Repite en el entorno de aceptación con una copia anonimizada y autorizada antes de importar datos institucionales. [Plantilla del inventario](PLANTILLA_INVENTARIO.md) · [Importación de prueba mediante API](evidencias/rendimiento-guia/16-importacion.txt).

Para producción acuerda con redes el nombre institucional, el DNS, cómo llega HTTPS a Caddy y dónde termina TLS. Define `PUBLIC_DOMAIN` sin protocolo ni rutas y usa un origen HTTPS que coincida con CORS y WebSocket. El perfil del laboratorio publica Caddy en `127.0.0.1`. Un dominio público requiere además una ruta de entrada aprobada y una prueba desde otra máquina. Comprueba el certificado, el login, WebSocket y las descargas con el dominio final. Conserva el volumen de Caddy. [HTTPS de Caddy](https://caddyserver.com/docs/automatic-https) · [Configuración del perfil](PRODUCCION_LOCAL.md).

## 5. Respaldo, actualización y vuelta atrás

Respalda MongoDB y los archivos de aplicación como un conjunto cifrado y controlado. Prueba la restauración en un proyecto distinto y comprueba el manifiesto, login, inventario, tickets, foto y adjunto. Conserva la configuración y las claves por el canal de custodia separado. La evidencia del simulacro de la fase de respaldos registra el comando, dos proyectos separados y la comparación de huellas. La restauración completa debe repetirse sobre la versión que se vaya a instalar. El procedimiento integral está en [Respaldos](RESPALDOS_FASE_A.md). Una exportación de datos se verifica por separado. El respaldo programado de MongoDB por sí solo deja fuera fotos y adjuntos. El comando de una sola ejecución del perfil de respaldo y su salida están en la evidencia del laboratorio. [Volcado autenticado](evidencias/rendimiento-guia/17-volcado-auth.txt).

Antes de actualizar, conserva el identificador de la versión y los archivos de despliegue. Haz un respaldo integral, verifica su restauración y prueba la nueva versión en una copia. Después de actualizar en la ventana aprobada comprueba salud, login, bandeja, PDF, exportaciones, adjuntos y cola. Si necesitas volver atrás después de una migración incompatible, usa la versión anterior junto con un respaldo restaurado en volúmenes nuevos. Verifica los datos antes de cambiar el tráfico. Documenta el punto de recuperación y los cambios posteriores que necesitarán reconciliación.

Ante un reinicio programado, registra el estado con `docker compose @c ps -a`, espera los servicios saludables y revisa la misma lista de comprobación. El reinicio físico se debe ensayar en el servidor reservado y registrar el tiempo hasta el primer login y la primera lectura de tickets.

## 6. Diagnosticar el arranque

| Mensaje observado | Comprobación |
| --- | --- |
| `all predefined address pools have been fully subnetted` | Revisa las subredes ya asignadas en Docker. En el laboratorio se asignaron subredes explícitas a datos y escaneo. |
| `Formato inválido del keyFile de MongoDB` o `Secreto inválido de Redis` | Comprueba bytes, longitud y LF sin imprimir el contenido. Recrea solo los contenedores del laboratorio para volver a montar el archivo corregido. |
| `No such image: helpdesk-rendimiento-ficticio-web:latest` | Completa la compilación o recupera el artefacto de versión aprobado antes de usar `--no-build`. |
| `SECRET_KEY no es segura para produccion` en el migrador | Comprueba que la clave generada llega al servicio de migración y a la aplicación. No la muestres en el diagnóstico. |
| `net/http: TLS handshake timeout` al compilar Caddy | Comprueba la conectividad de compilación con sum.golang.org y vuelve a intentar. La verificación de dependencias se conserva. |
| `HTTP 503` durante una interrupción de dependencias | Verifica MongoDB y Redis por separado. Repite salud y bandeja una vez levantados. Revisa los tiempos medidos en la evidencia de resiliencia. |

El ejercicio se hizo con volúmenes nuevos en un motor Docker Desktop compartido. La instalación de Docker en una máquina recién instalada, la publicación con el dominio y el reinicio físico requieren su propio registro.
