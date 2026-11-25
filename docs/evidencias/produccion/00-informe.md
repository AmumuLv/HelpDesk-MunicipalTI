# Preparación y endurecimiento para producción

## 1. Diagnóstico y línea base

Rama `infra/produccion`, desde `bd47d35` de tickets e inventario. La rama incluye los requisitos `a40023e` de respaldos y `1b07727` de importaciones. La instalación operativa está en otro directorio. Se usaron proyectos Docker identificados como ficticios, con volúmenes separados y conexiones al proxy solo desde esta computadora. [Estado inicial, versiones y configuración](01-fase-a.txt).

Antes del cambio, MongoDB y Redis ya estaban en una red interna sin puertos publicados. MongoDB ya era `rs0`, con un miembro y transacciones. Las dos bases admitían acceso sin credenciales en su red. Caddy publicaba 80/TCP y 443/TCP/UDP en todas las interfaces. Uvicorn confiaba en encabezados reenviados por cualquier cliente. La CSP permitía `ws:` y `wss:` como esquemas completos. Los contenedores de API y ARQ ya descartaban capacidades. La imagen del backend ya tenía Python 3.12.16 fijado por digest y parches nativos comprobados durante la compilación.

## 2. Hallazgos por categoría

| Hallazgo | Clasificación y evidencia |
| --- | --- |
| MongoDB y Redis sin autenticación en la línea base | **Confirmado y corregido en el perfil.** La sonda comprueba rechazo anónimo y permisos de MongoDB limitados a `readWrite` sobre la base. [Prueba](10-contrato-y-reinicios.txt) |
| Una aplicación con solo `readWrite` falla al instalar el esquema | **Confirmado y corregido.** MongoDB rechazó `collMod`. El migrador de arranque usa permisos acotados a esa misma base y termina antes de iniciar API o ARQ. [Primer arranque](06-arranque.txt), [arranque corregido](07-arranque-con-migrador.txt) |
| Caddy y encabezados reenviados | **Confirmado y corregido en el perfil.** Uvicorn 0.54.0 admite CIDR y el servicio confía exclusivamente en la IP fija de Caddy. A través de Caddy, variar la dirección declarada por el cliente aún activa el bloqueo de inicio de sesión. [Prueba TLS y límite](21-proxy-limite.txt), [verificación CIDR](24-binarios-actuales.txt) |
| Cookies, CSP y CORS | **Confirmado.** La prueba local valida el certificado, las cookies Secure y HttpOnly, CORS con el origen exacto, HSTS y un solo CSP con `connect-src 'self' wss://localhost:18443`. [Prueba](10-contrato-y-reinicios.txt) |
| Reinicio y persistencia | **Confirmado por contenedor y por proyecto.** Se reiniciaron los siete servicios, se volvieron a abrir la foto y el adjunto y se conservó una clave de Redis tras detener y arrancar todo el proyecto en modo producción. ARQ ahora comprueba su pulso sin importar todos los trabajos. [Por servicio](10-contrato-y-reinicios.txt), [por proyecto](38-arranque-reinicio-final.txt) |
| Parches nativos | **Confirmado.** Se conservan las bases y los parches. La imagen reconstruida carga libxml2 2.9.14 y Expat 2.9.0, zlib identifica la compilación parcheada, ffprobe 9.0.2 lee un WAV válido y rechaza otro truncado. WeasyPrint genera PDF tanto con marcado válido como incompleto. [Construcción](08-build-api.txt), [prueba nativa](24-binarios-actuales.txt) |
| Verificación desde otro equipo y reinicio físico | **No verificado.** La inspección de Docker y el recorrido local verifican las interfaces publicadas. El motor está compartido con la instalación operativa. |

| Configuración | Puertos en el host |
| --- | --- |
| Compose base local | Caddy 80/TCP y 443/TCP/UDP, API 8000/TCP y Nginx 8080/TCP, todos en `127.0.0.1` |
| Perfil autenticado junto con el de HTTPS | Solo Caddy, con los mismos tres enlaces de loopback y puertos configurables |
| MongoDB, Mongo init, migrador, Redis, ARQ, ClamAV y respaldo | Ninguno |

Todos los servicios del perfil descartan `ALL`, limitan privilegios nuevos y usan raíz de solo lectura. Las escrituras van a volúmenes y `tmpfs` declarados. MongoDB, Redis, ClamAV, API, ARQ y Nginx corren con usuarios sin UID 0. Caddy conserva el usuario de la imagen para leer los certificados ya existentes, con capacidades descartadas. El respaldo opcional conserva el usuario de la imagen para escribir en su volumen. [Configuración y procedimiento](../../PRODUCCION_LOCAL.md).

## 3. Archivos modificados

| Archivo o grupo | Motivo |
| --- | --- |
| `compose.produccion.yml`, `docker-compose.yml`, `compose.publico.yml` y `.env.example` | Perfil aislado, dependencia de comprobaciones saludables, secretos por archivo, bucle local y configuración HTTPS. |
| `deploy/mongo-*.{js,sh}`, `deploy/redis-autenticado.sh` y `deploy/clamav-confinado.sh` | Inicialización autenticada, sondas y escritura temporal para el sistema de solo lectura. |
| `backend/app/core/config.py`, `backend/app/main.py` y `backend/Dockerfile` | Construcción de URI sin cargar claves al entorno de Docker, verificación de migraciones externas y eliminación de la confianza indiscriminada de proxy en el comando de inicio. |
| `deploy/Caddyfile` y `frontend/nginx-seguridad.inc` | Cabeceras, sonda de proxy y CSP. |
| `deploy/backup.sh`, `tools/verificar_restauracion.py`, `tools/verificar_produccion.py` y `backend/tests/test_config_produccion.py` | Autenticación del volcado, restauración sin borrar volúmenes, verificación del laboratorio y regresiones de configuración. |
| `.github/workflows/verificar.yml` y `docs/PRODUCCION_LOCAL.md` | Diagnósticos informativos en CI y procedimiento de puesta en marcha. |

## 4. Pruebas y evidencias

| Ejecución | Resultado |
| --- | --- |
| Arranque de siete servicios con datos ficticios, HTTPS y credenciales nuevas | **Aprobado en modo producción.** [Arranque limpio y reinicio](38-arranque-reinicio-final.txt), [primer arranque corregido](07-arranque-con-migrador.txt) |
| Contrato de autorización, certificados, cookies, consultas y reinicios individuales | **Aprobado.** [Salida](10-contrato-y-reinicios.txt) |
| Caddy y bloqueo de inicio de sesión | **Aprobado.** [Salida](21-proxy-limite.txt) |
| Actualización de firmas ClamAV como usuario sin privilegios | **Aprobada.** El proceso descargó y verificó las bases en un volumen ficticio, con la raíz de solo lectura. El proveedor informó que hay una revisión más reciente del motor. [Salida](42-clamav-firmas.txt) |
| Restauración integral con GPG, manifiesto y verificación HTTP del Prompt 2 | **Aprobado.** 12,09 s para producir el respaldo, 15 387 bytes por copia y recuperación medida en 38,23 s. La foto y el adjunto conservan SHA-256. [Salida](09-restauracion-prompt2.txt) |
| Activar autenticación sobre volúmenes copiados de aquella restauración | **Aprobado.** La copia registró las colecciones esperadas y la misma huella de los dos archivos. [Salida](19-migracion-final.txt) |
| `backup.sh --una-vez` con archivo de credencial y restauración de su oplog | **Aprobado.** El volcado de MongoDB se restauró en otra réplica. [Volcado](20-respaldo-autenticado.txt), [restauración](26-restaurar-volcado-autenticado.txt) |
| `pytest` de configuración, PDF y audio | **23 casos aprobados.** [Salida](13-config-y-binarios.txt) |
| `npm audit --omit=dev --json` y `npm audit --json` | **Cero avisos** en ambas ejecuciones. [Producción](02-npm-produccion.txt), [completo](03-npm-completo.txt) |
| `pip-audit` sobre las dependencias de la imagen | **Dos avisos**, `dnspython` 2.9.0 y `opentelemetry-api` 1.45.1. El análisis que resolvió desde cero las dependencias sin restricciones no reproduce lo instalado. [Imagen](22-auditoria-runtime.txt), [resolución inicial](04-pip-audit.txt) |
| Ruff 0.15.7 en backend y herramientas | **161 hallazgos en la ejecución registrada**. [Salida](11-ruff.txt) |
| Gitleaks con redacción | **Ocho detecciones de la regla genérica en ejemplos, pruebas y utilidades de diagnóstico del historial.** El uso operativo de esos valores no se ha verificado. [Salida](15-secretos-ci.txt), [metadatos redactados](40-secretos-metadatos.txt) |
| Trivy en las imágenes JavaScript y de servicios | **Escaneo completado** con base descargada de GHCR. [Salida completa](23-trivy-con-reintento.txt) |
| Herramientas, `python -m unittest discover -s tools -p test_*.py` | **29 casos aprobados.** [Salida](41-herramientas.txt) |
| Suite completa del backend | **725 aprobados y dos fallos reproducidos en la línea base.** Esta corrida comenzó antes del ajuste final de la sonda ARQ. El ajuste se verifica con la imagen reconstruida y el reinicio del proyecto. [Suite](25-suite.txt), [reinicio final](38-arranque-reinicio-final.txt) |

### Estado de los avisos de la revisión del 7 de noviembre

El informe anterior utilizó Docker Scout y la revisión actual usa Trivy. Los recuentos son detecciones por paquete o binario y dependen de la cobertura y la fecha. Un aviso del paquete de distribución puede seguir apareciendo para un binario que incluye un backport. Conserve los resultados brutos al evaluar el alcance de un aviso. [Revisión anterior](../../REVISION_INTEGRAL_2026_11_07.md), [escaneo](23-trivy-con-reintento.txt).

| Aviso | Componente | Estado actual |
| --- | --- | --- |
| CVE-2026-102010 | GCC / libstdc++ | **No verificable** en toda la superficie del componente. El binario sigue en libstdc++ 14.2.0-19. |
| CVE-2026-95619 | libstdc++ | **No verificable** en todas las rutas. La revisión anterior comprobó casos de asignación y esta mantiene la versión instalada. |
| CVE-2026-86140 | libxml2 | **Resuelto por backport en el binario probado** de API y ClamAV. Trivy sigue marcando metadatos de la distribución en API. |
| CVE-2026-117610 | Expat | **Resuelto por backport** de la inicialización con entrada vacía, también en pyexpat. [Debian](https://security-tracker.debian.org/tracker/CVE-2026-117610) |
| CVE-2026-118370 | Expat | **Resuelto por backport** del contador de atributos. [Debian](https://security-tracker.debian.org/tracker/CVE-2026-118370) |
| CVE-2026-76844 | zlib | **Resuelto por backport** en backend. [Debian](https://security-tracker.debian.org/tracker/CVE-2026-76844) |
| CVE-2026-85091 | zlib | **Resuelto por backport** en backend. |
| CVE-2026-74860 | libxml2 Python SAX | **Resuelto por exclusión del componente afectado** en backend. El chequeo nativo verifica la ausencia de los bindings. [Debian](https://security-tracker.debian.org/tracker/CVE-2026-74860) |
| CVE-2026-107891 | musl de Alpine | **Resuelto** para la rama Alpine 3.24 con musl 1.2.6-r3 o posterior. [Alpine](https://security.alpinelinux.org/vuln/CVE-2026-107891) |
| CVE-2026-4738 | zlib de Alpine | **Resuelto** con zlib 1.4-r0 en Nginx, Caddy y ClamAV. |
| CVE-2026-109518 | apt de MongoDB | **Resuelto** con apt 2.8.4ubuntu0.1. |
| CVE-2026-78661 | x/net | **Resuelto** para utilidades Mongo y Caddy por fijación a 0.62.0 y comprobación del escaneo actual. |
| CVE-2026-116591 | klauspost/compress | **Resuelto** para utilidades Mongo y Caddy por fijación a 1.20.2 y comprobación del escaneo actual. |

**Hallazgos nuevos confirmados en versiones empaquetadas.** Trivy marcó 125 detecciones en la imagen de API de referencia (124 altas y una crítica), seis en Nginx (dos altas y cuatro críticas según Trivy), dos en el binario Caddy y avisos repetidos en utilidades Go de MongoDB. ClamAV y Redis tuvieron cero detecciones altas/críticas de las que el escaneo cubrió. La evaluación de módulos instalados, configuración y alcance queda pendiente. Nginx identifica 1.30.7 como versión corregida de los seis avisos reportados para 1.30.6. Debian confirma que el paquete libxml2 de Trixie instalado sigue afectado por CVE-2026-6653, con valoración de urgencia distinta a Trivy. [Avisos de Nginx](https://nginx.org/en/security_advisories.html), [registro Debian](https://security-tracker.debian.org/tracker/CVE-2026-6653).

## 5. Pendientes y criterio de CI

- Actualizar las simulaciones de importación que ya fallaban en la línea base, conservando sus aserciones y verificando sus escenarios con datos reales de prueba. La suite general permanece en rojo por esos dos casos.
- Verificar acceso desde una segunda máquina y reinicio físico del host reservado. Las pruebas HTTPS locales usaron la raíz de certificación del laboratorio.
- Revisar la aplicabilidad y las correcciones de los nuevos avisos, en particular Nginx y libxml2. Cualquier cambio de base o parche requiere la decisión del usuario y una nueva construcción.
- Ejecutar el flujo de CI remoto cuando haya autorización de envío. Tras clasificar las detecciones de Gitleaks, bloquear nuevas detecciones confirmadas. Para Ruff, fijar una línea base y exigir resultado limpio en los archivos intervenidos. Para dependencias, bloquear nuevos avisos altos/críticos confirmados y con arreglo disponible. Diferenciar error de herramienta, discrepancia de escáner y aviso aplicable.

## 6. Riesgos

El respaldo programado es un volcado de MongoDB sin cifrar en un volumen privado. Su prueba es independiente de la recuperación integral cifrada. Los requisitos de conservación y custodia institucional siguen pendientes de definición. La fase cubre la recuperación de un respaldo legado y la migración autenticada de su copia. La validación de un paquete integral nuevo generado directamente con el perfil autenticado queda pendiente.

Los avisos actuales de seguridad requieren evaluación previa a publicación. No se modificaron servidores reales ni se eliminaron volúmenes de datos. La ejecución se mantuvo local al host. [Cierre del laboratorio](43-cierre.txt).

## 7. Diseño

La interfaz conserva sus colores, estilos, distribución y navegación. El cambio del frontend se limita a su cabecera Content-Security-Policy.
