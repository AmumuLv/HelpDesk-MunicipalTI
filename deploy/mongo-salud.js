const { readFileSync } = require("node:fs");
const app = db.getSiblingDB(process.env.MONGO_DB);
app.auth("helpdesk_app", readFileSync("/run/secrets/mongo_app_password", "utf8").trim());
quit(app.hello().isWritablePrimary && app.runCommand({ connectionStatus: 1 }).authInfo.authenticatedUsers.length ? 0 : 1);
