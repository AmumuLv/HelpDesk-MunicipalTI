# Guía clara: Cómo funciona la Auditoría del sistema

La **Auditoría** es la «caja negra» (libro de actas digital) de la Mesa de Ayuda. Guarda automáticamente **quién hizo cada cambio importante, cuándo lo hizo y qué cambió exactamente (`antes` → `después`)**.

---

## 1. ¿Se puede borrar o editar la Auditoría?

- **Desde la página web y la API: NO.**
- Por seguridad institucional, Auditoría es **solo lectura** (*append-only*): ningún técnico, ni administrador, ni administrador principal tiene botón o permiso en la web para modificar o borrar un registro.
- **Tampoco se borra sola:** actualmente no tiene fecha de vencimiento automática, por lo que todo el historial se conserva íntegro.
- **¿Alguien podría borrarla?** Únicamente una persona con acceso físico/administrativo directo al servidor y a la base de datos MongoDB (`mesa-ayuda-mongo-1`).

---

## 2. ¿Qué acciones se guardan automáticamente?

Cada vez que ocurre un cambio importante en el sistema, el servidor lo anota sin que nadie tenga que hacer nada:

- **Tickets:** creación, cambios de estado, asignaciones, ediciones, cierres, reaperturas y eliminaciones.
- **Equipos e inventario:** altas, ediciones, bajas, cambios masivos, cambios de responsable, componentes internos, conjuntos, importaciones de Excel y campañas anuales.
- **Usuarios y organización:** creación/edición de cuentas, activación/desactivación, cambios de contraseña, permisos delegables, zonas y oficinas.
- **Base de conocimiento y anuncios:** creación, edición o retiro de guías, respuestas rápidas, anuncios globales y configuración de PIN.
- **Seguridad y configuración:** inicios/cierres de sesión, intentos de acceso fallidos, bloqueos por intentos, cambios de configuración general e IA.

> **¿Por qué no se llena de basura?** Las acciones cotidianas exitosas que ya tienen su propio historial (como mensajes de chat o notas internas dentro de cada ticket) no se duplican en la vista normal de Auditoría, **pero sí se registran y resaltan siempre si ocurre un fallo, bloqueo o intento denegado**.

---

## 3. ¿Cómo protege la privacidad?

Antes de guardar cualquier registro (y también al mostrarlo en pantalla), el sistema limpia automáticamente datos privados:

- Nunca guarda contraseñas, tokens, cookies, claves de API, correos, teléfonos, IPs ni DNI/RUC dentro de Auditoría.
- Si algún texto contenía un dato sensible, lo reemplaza por **`[dato reservado]`**.
- Si alguien guarda un formulario sin cambiar nada real, no genera un registro vacío.

---

## 4. ¿Quién puede ver la Auditoría y cómo se consulta?

### A. Desde la web (forma normal)
1. Inicia sesión con una cuenta de **Administrador**.
2. En el menú lateral ve a **Más → Auditoría** (`/panel/auditoria`).
3. Puedes filtrar por:
   - **Rango de fechas** (hoy, últimos 7 días, últimos 30 días o fechas exactas).
   - **Acción** (ej. creación de ticket, cambio de permiso, baja de equipo, intento fallido).
   - **Entidad** (Tickets, Equipos, Usuarios, Zonas/Oficinas, Seguridad, Conocimiento, etc.).
   - **Usuario responsable** y **Resultado** (Correcto, Error, Denegado, Bloqueado).
4. Haz clic en **Ver detalle** en cualquier fila para ver exactamente el **Antes** y el **Después** del cambio.

### B. Revisión anual (solo Administrador Principal)
- El **Administrador Principal** cuenta además con la consulta de **Revisión anual** (`/api/auditoria/revision-anual?anio=2026`) y el modo completo (`incluir_cotidianos=true`), pensado para revisar todo el año de operación de punta a punta.

### C. Consultar directamente en el servidor (solo para soporte de servidor)
Si alguna vez necesitas saber cuántos registros hay o cuánto espacio ocupan en disco, ejecuta en PowerShell dentro de la carpeta del proyecto:

```powershell
docker exec mesa-ayuda-mongo-1 mongosh mesa_ayuda --quiet --eval "print('Registros:', db.auditoria.countDocuments()); print('Tamaño KB:', Math.round(db.auditoria.stats().storageSize / 1024))"
```

---

## 5. ¿Cuánto espacio ocupa en disco?

Muy poco. Cada registro comprimido en MongoDB pesa alrededor de **350 bytes** (menos que un mensaje corto de texto):

- **200 registros** ≈ **60 KB** (menos que una sola foto de celular).
- **30,000 registros (un año muy activo)** ≈ **10 a 15 MB**.

Por eso puedes conservar varios años de Auditoría íntegra sin preocuparte por el espacio del servidor.
