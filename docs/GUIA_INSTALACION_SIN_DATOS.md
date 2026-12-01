# Guía fácil: Instalar el sistema DESDE CERO (SIN DATOS) en otra PC servidor

Esta guía sirve cuando quieres instalar la Mesa de Ayuda **totalmente limpia** (sin usuarios, sin equipos y sin tickets anteriores) en una PC nueva que funcionará como servidor.

---

## Lo único que necesitas instalar primero

1. **Docker Desktop** → descárgalo de [docker.com](https://www.docker.com/products/docker-desktop/), instálalo (*Siguiente → Siguiente*), ábrelo y espera a que aparezca **Engine running**.
2. **Git** → descárgalo de [git-scm.com](https://git-scm.com/downloads) e instálalo (*Siguiente → Siguiente*).

---

## Paso 1: Descargar el sistema desde GitHub

Abre **PowerShell** (o Terminal) donde quieras guardar el proyecto y ejecuta:

```powershell
git clone https://github.com/AmumuLv/HelpDesk-MunicipalTI.git helpdesk-municipal
cd helpdesk-municipal
```

---

## Paso 2: Encender el sistema (en 1 clic en Windows)

### Opción A — La más fácil (Windows)
1. Abre la carpeta `helpdesk-municipal`.
2. Haz **doble clic** en el archivo **`iniciar.cmd`**.
3. Él solito crea el archivo `.env` con tus claves secretas seguras, construye las imágenes y enciende todo el sistema.

### Opción B — Con comandos (Windows, Linux o macOS)
1. Copia el archivo de configuración de ejemplo:
   ```powershell
   Copy-Item .env.example .env
   ```
   *(En Linux/macOS: `cp .env.example .env`)*
2. Abre `.env` con el Bloc de Notas y cambia `SECRET_KEY=` por una clave larga y aleatoria (cualquier texto largo de 40+ letras y números).
3. Enciende todo:
   ```powershell
   docker compose up -d --build
   ```

*(La primera vez demora 2–4 minutos mientras Docker descarga y arma los contenedores. Las siguientes veces prende en segundos).*

---

## Paso 3: Crear tu cuenta de Administrador Principal

1. Abre Chrome o Edge y entra a:
   - **`http://localhost`**
2. Como el sistema está limpio, te llevará solito a la pantalla de **Instalación inicial**.
3. Llena los datos de tu institución y crea tu cuenta de **Administrador Principal** (contraseña de mínimo 8 caracteres, 1 mayúscula y 1 número).
4. ¡Listo! Ya puedes empezar a crear zonas, oficinas, usuarios e importar tu inventario desde Excel.

---

## Paso 4: Compartirlo en la red de tu oficina

1. En la PC servidor, abre PowerShell y escribe `ipconfig`.
2. Mira el número **Dirección IPv4** (ejemplo: `192.168.1.50`).
3. Las demás computadoras y celulares conectados a la misma red solo abren su navegador y entran a **`http://192.168.1.50`**.
4. Si quieres publicarlo con dominio propio (`https://...`), conecta un túnel de Cloudflare apuntando a `http://localhost:80`.

---

## ¿Algo falló? Soluciones rápidas

- **«Docker no está corriendo»:** Abre **Docker Desktop** desde el menú Inicio y espera 30 segundos hasta que la ballena esté en verde.
- **«El puerto 80 está ocupado»:** Entra por **`http://localhost:8080`** o cierra otro servidor web (como IIS o XAMPP) que esté usando el puerto 80.
- **Ver el estado de los contenedores:** Ejecuta `docker compose ps`. Todos deben aparecer como `Up` o `healthy`.
