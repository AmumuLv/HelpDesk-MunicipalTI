# Guía fácil: Pasar TODO el sistema (CON DATOS) a otra PC servidor

Esta guía sirve cuando ya tienes usuarios, equipos, fotos y tickets guardados en tu PC actual y quieres mudarlo **todo igualito** a otra PC que funcionará como servidor.

> Piénsalo como mudarte de casa: guardas todas tus cosas en **una sola maleta** (el archivo de respaldo), la llevas en un USB a la nueva PC y la abres allá. ¡Listo!

---

## Antes de empezar (en la PC nueva / servidor)

Solo necesitas tener instalados estos 2 programas gratis en la PC nueva:

1. **Docker Desktop** (descárgalo de [docker.com](https://www.docker.com/products/docker-desktop/) e instálalo dando *Siguiente → Siguiente*). Cuando termine, ábrelo y espera a que el ícono de la ballena diga **Engine running**.
2. **Git** (descárgalo de [git-scm.com](https://git-scm.com/downloads) e instálalo dando *Siguiente → Siguiente*).

*(Si usas Windows, PowerShell ya viene instalado. No necesitas instalar Python ni Node ni MongoDB aparte: Docker se encarga de todo).*

---

## Paso 1: Hacer la «maleta» con tus datos (en tu PC actual)

1. Abre la carpeta del proyecto (`helpdesk-municipal`).
2. Haz clic derecho en un espacio vacío de la carpeta y elige **Abrir en Terminal** (o PowerShell).
3. Escribe este comando y presiona **Enter**:

```powershell
powershell -ExecutionPolicy Bypass -File tools\trasladar.ps1 respaldar respaldo-mesa-ayuda.tar.gz
```

*(En Linux o macOS usa: `python3 tools/trasladar.py respaldar respaldo-mesa-ayuda.tar.gz`)*

4. Espera unos segundos. Cuando termine verás que apareció un archivo nuevo llamado **`respaldo-mesa-ayuda.tar.gz`**. Ese archivo tiene **todos tus usuarios, tickets, inventario, fotos y auditoría**.

---

## Paso 2: Copiar 2 archivos a tu USB

Copia estos **2 únicos archivos** a un USB (o envíalos de forma privada a la PC nueva):

1. `respaldo-mesa-ayuda.tar.gz` *(tus datos y fotos)*.
2. `.env` *(tus claves secretas de seguridad y configuración; nunca se sube a GitHub)*.

> **Importante:** Nunca subas ni el `.env` ni el `respaldo-mesa-ayuda.tar.gz` a GitHub ni a grupos públicos.

---

## Paso 3: Descargar el sistema en la PC nueva (servidor)

En la PC nueva, abre **PowerShell** (o Terminal) en el Escritorio o donde quieras guardar el sistema y escribe:

```powershell
git clone https://github.com/AmumuLv/HelpDesk-MunicipalTI.git helpdesk-municipal
cd helpdesk-municipal
```

---

## Paso 4: Pegar tus 2 archivos y restaurar todo

1. Pega el archivo **`.env`** y el archivo **`respaldo-mesa-ayuda.tar.gz`** dentro de la carpeta `helpdesk-municipal` de la PC nueva.
2. En esa misma ventana de PowerShell, enciende el sistema:

```powershell
docker compose up -d --build
```

*(La primera vez tarda unos 2–4 minutos porque descarga y arma las piezas. Espera a que termine sin cerrar la ventana).*

3. Ahora abre la «maleta» y carga todos tus datos con **un solo comando**:

```powershell
powershell -ExecutionPolicy Bypass -File tools\trasladar.ps1 restaurar respaldo-mesa-ayuda.tar.gz
```

*(En Linux o macOS usa: `python3 tools/trasladar.py restaurar respaldo-mesa-ayuda.tar.gz`)*

---

## Paso 5: ¡Comprobar que todo funciona!

1. Abre el navegador (Chrome o Edge) en la PC servidor y entra a:
   - **`http://localhost`** (o `http://localhost:8080`)
2. Inicia sesión con tu cuenta de **Administrador** de siempre.
3. Verifica que aparezcan tus usuarios, tus equipos y tus tickets. ¡Ya terminaste!

---

## ¿Cómo entran las demás PCs y celulares de la oficina?

- **En la misma red local (Wi-Fi / cable de la municipalidad):**
  1. En la PC servidor, abre PowerShell y escribe `ipconfig`. Busca el número **Dirección IPv4** (por ejemplo `192.168.1.50`).
  2. Desde cualquier otra PC o celular de la oficina, abren el navegador y escriben: **`http://192.168.1.50`** (usando la IP de tu servidor).
  3. Si Windows Firewall pregunta si permites acceso a red, dale **Permitir**.

- **Con dominio en internet (ej. `https://otic.soporteticasma.com`):**
  - Apunta tu túnel de Cloudflare (Cloudflare Tunnel) hacia `http://localhost:80` (o `http://localhost:8080`) en la PC servidor y el sistema funcionará por internet con candado HTTPS automáticamente.

---

## Comandos rápidos del día a día (en la PC servidor)

| ¿Qué quiero hacer? | Comando en la carpeta `helpdesk-municipal` |
|---|---|
| **Encender el sistema** | `docker compose up -d` |
| **Apagar el sistema** | `docker compose stop` |
| **Ver si todo está prendido** | `docker compose ps` |
| **Actualizar con cambios nuevos de GitHub** | `git pull` y luego `docker compose up -d --build --no-deps api web` |
| **Sacar un respaldo nuevo** | `powershell -ExecutionPolicy Bypass -File tools\trasladar.ps1 respaldar respaldo.tar.gz` |
