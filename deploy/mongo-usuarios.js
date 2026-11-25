// Conexión al loopback del contenedor MongoDB, desde su espacio de red.
const { readFileSync } = require("node:fs");
function secreto(nombre) {
  const valor = readFileSync("/run/secrets/" + nombre, "utf8").trim();
  if (!/^[A-Za-z0-9]{32,}$/.test(valor) || valor.startsWith("CAMBIAR")) {
    throw Error("El secreto de MongoDB debe ser alfanumérico y de al menos 32 caracteres.");
  }
  return valor;
}
const base = process.env.MONGO_DB;
if (!/^[A-Za-z][A-Za-z0-9_-]*$/.test(base) || ["admin", "local", "config"].includes(base)) {
  throw Error("Nombre de base de MongoDB no válido.");
}
const passwordAdmin = secreto("mongo_admin_password");
const passwordApp = secreto("mongo_app_password");
const passwordMigracion = secreto("mongo_migracion_password");
if (new Set([passwordAdmin, passwordApp, passwordMigracion]).size !== 3) {
  throw Error("Las credenciales deben ser distintas.");
}
const admin = db.getSiblingDB("admin");
const app = db.getSiblingDB(base);

function autenticar(database, usuario, pwd) {
  try {
    return Boolean(database.auth(usuario, pwd));
  } catch {
    return false;
  }
}

if (!admin.hello().setName) {
  const estado = admin.runCommand({
    replSetInitiate: { _id: "rs0", members: [{ _id: 0, host: "mongo:27017" }] }
  });
  if (estado.ok !== 1) throw Error("No se pudo iniciar rs0.");
}
for (let i = 0; i < 60 && !admin.hello().isWritablePrimary; i++) sleep(1000);
if (!admin.hello().isWritablePrimary) throw Error("MongoDB no eligió un primario.");

if (!autenticar(admin, "helpdesk_admin", passwordAdmin)) {
  admin.createUser({
    user: "helpdesk_admin", pwd: passwordAdmin, roles: ["userAdminAnyDatabase", "clusterMonitor", "backup"]
  });
  if (!autenticar(admin, "helpdesk_admin", passwordAdmin)) throw Error("No se pudo autenticar el administrador de MongoDB.");
}
if (!app.getUser("helpdesk_app")) {
  app.createUser({ user: "helpdesk_app", pwd: passwordApp, roles: [{ role: "readWrite", db: base }] });
}
if (!app.getUser("helpdesk_migracion")) {
  app.createUser({
    user: "helpdesk_migracion", pwd: passwordMigracion,
    roles: [{ role: "readWrite", db: base }, { role: "dbAdmin", db: base }]
  });
}
if (!autenticar(app, "helpdesk_migracion", passwordMigracion)) {
  throw Error("El secreto del migrador no coincide con el usuario existente.");
}
if (!autenticar(app, "helpdesk_app", passwordApp)) {
  throw Error("El secreto de la aplicación no coincide con el usuario existente.");
}
print("Réplica autenticada y usuario de aplicación verificado.");
