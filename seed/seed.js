const fs = require("fs");
const path = require("path");
const DATA = require("./data");
const BASEROW_URL = "http://localhost";
const EMAIL = process.env.BASEROW_ADMIN_EMAIL;
const PASSWORD = process.env.BASEROW_ADMIN_PASSWORD;

const opts = (...values) => values.map((value) => ({ value, color: "blue" }));
const CATEGORIES = opts("hardware", "access", "software", "network", "onboarding", "other");

// le 1er champ de chaque table = champ principal
const SCHEMA = {
  Collaborators: [
    { name: "email", type: "email" },
    { name: "last_name", type: "text" },
    { name: "first_name", type: "text" },
    { name: "team", type: "single_select", select_options: opts("production", "logistics", "quality", "engineering", "sales", "finance", "hr", "it") },
    { name: "site", type: "single_select", select_options: opts("lyon", "lille") },
    { name: "role", type: "single_select", select_options: opts("employee", "manager", "director") },
  ],
  Technicians: [
    { name: "email", type: "email" },
    { name: "last_name", type: "text" },
    { name: "first_name", type: "text" },
    { name: "skills", type: "multiple_select", select_options: opts("hardware", "access", "software", "network", "onboarding") },
    { name: "open_tickets", type: "number", number_decimal_places: 0 },
    { name: "available", type: "boolean" },
  ],
  KnowledgeBase: [
    { name: "title", type: "text" },
    { name: "category", type: "single_select", select_options: CATEGORIES },
    { name: "content", type: "long_text" },
    { name: "keywords", type: "text" },
    { name: "updated_at", type: "last_modified", date_include_time: true },
  ],
  Tickets: [
    { name: "reference", type: "text" },
    { name: "subject", type: "text" },
    { name: "description", type: "long_text" },
    { name: "category", type: "single_select", select_options: CATEGORIES },
    { name: "priority", type: "single_select", select_options: opts("P1", "P2", "P3", "P4") },
    { name: "status", type: "single_select", select_options: opts("new", "pending", "late", "closed") },
    { name: "tags", type: "multiple_select", select_options: opts("manual_review") },
    { name: "collaborator", type: "link_row", link_to: "Collaborators" },
    { name: "technician", type: "link_row", link_to: "Technicians" },
    { name: "created_at", type: "created_on", date_include_time: true },
    { name: "sla_due_at", type: "date", date_include_time: true },
  ],
  Replies: [
    { name: "reply_id", type: "autonumber" },
    { name: "ticket", type: "link_row", link_to: "Tickets" },
    { name: "content", type: "long_text" },
    { name: "status", type: "single_select", select_options: opts("draft", "approved", "rejected") },
    { name: "created_at", type: "created_on", date_include_time: true },
    { name: "validated_by", type: "link_row", link_to: "Technicians" },
  ],
  AuditLog: [
    { name: "log_id", type: "autonumber" },
    { name: "timestamp", type: "created_on", date_include_time: true },
    { name: "ticket", type: "link_row", link_to: "Tickets" },
    { name: "action", type: "single_select", select_options: opts("triaged", "reply_drafted", "reply_sent", "ai_error", "sla_reminder", "workflow_error") },
    { name: "details", type: "long_text" },
    { name: "outcome", type: "single_select", select_options: opts("success", "failure") },
  ],
  Reports: [
    { name: "week", type: "text" },
    { name: "period_start", type: "date" },
    { name: "period_end", type: "date" },
    { name: "total_tickets", type: "number", number_decimal_places: 0 },
    { name: "summary", type: "long_text" },
    { name: "stats", type: "long_text" },
    { name: "created_at", type: "created_on", date_include_time: true },
  ],
};

// requête POST sans token (connexion / création de compte)
async function post(path, body) {
  const res = await fetch(`${BASEROW_URL}${path}`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  return { status: res.status, data: await res.json() };
}

// connexion, ou création du compte si Baserow est tout neuf
async function login() {
  const auth = await post("/api/user/token-auth/", { email: EMAIL, password: PASSWORD });
  if (auth.status === 200) {
    console.log("Connexion OK");
    return auth.data.access_token;
  }

  console.log("Pas de compte, création...");
  const signup = await post("/api/user/", {
    name: "Admin",
    email: EMAIL,
    password: PASSWORD,
  });
  if (signup.status !== 200) {
    console.error("Impossible de créer le compte :", signup.data);
    process.exit(1); // on arrête tout
  }
  console.log("Compte créé");
  return signup.data.access_token;
}

// requête avec le token (GET, POST, PATCH…)
async function api(method, path, token, body) {
  const res = await fetch(`${BASEROW_URL}${path}`, {
    method,
    headers: {
      "Content-Type": "application/json",
      Authorization: `JWT ${token}`,
    },
    body: body ? JSON.stringify(body) : undefined,
  });
  const data = await res.json();
  if (!res.ok) {
    console.error(`Erreur ${res.status} sur ${method} ${path} :`, data);
    process.exit(1);
  }
  return data;
}

// prend le premier workspace, ou en crée un
async function getWorkspace(token) {
  const workspaces = await api("GET", "/api/workspaces/", token);
  if (workspaces.length > 0) {
    console.log("Workspace trouvé :", workspaces[0].name);
    return workspaces[0].id;
  }
  const created = await api("POST", "/api/workspaces/", token, { name: "Northwind" });
  console.log("Workspace créé");
  return created.id;
}

// cherche la database, la crée si elle n'existe pas
async function getDatabase(token, workspaceId) {
  const apps = await api("GET", `/api/applications/workspace/${workspaceId}/`, token);
  const existing = apps.find((a) => a.type === "database" && a.name === "northwind_helpdesk");
  if (existing) {
    console.log("Database trouvée");
    return existing.id;
  }
  const created = await api("POST", `/api/applications/workspace/${workspaceId}/`, token, {
    type: "database",
    name: "northwind_helpdesk",
  });
  console.log("Database créée");
  return created.id;
}
// création des tables si elles n'existent pas encore
async function ensureTables(token, databaseId) {
  const existing = await api("GET", `/api/database/tables/database/${databaseId}/`, token);
  const tableIds = {};

  for (const [tableName, fields] of Object.entries(SCHEMA)) {
    const found = existing.find((t) => t.name === tableName);
    if (found) {
      console.log(`Table ${tableName} : déjà là`);
      tableIds[tableName] = found.id;
      continue;
    }
    // création de la table avec seulement son champ principal (sans ligne)
    const created = await api("POST", `/api/database/tables/database/${databaseId}/`, token, {
      name: tableName,
      data: [[fields[0].name]],
      first_row_header: true,
    });
    console.log(`Table ${tableName} : créée`);
    tableIds[tableName] = created.id;
  }
  return tableIds;
}

// écrit les ids des tables dans config/baserow.env, pour que n8n les lise avec $env
function writeTableIds(tableIds) {
  const lines = Object.entries(tableIds).map(
    ([tableName, id]) => `BASEROW_TABLE_${tableName.toUpperCase()}=${id}`
  );
  const file = path.join(__dirname, "..", "config", "baserow.env");
  fs.writeFileSync(file, lines.join("\n") + "\n");
  console.log("Ids des tables écrits dans config/baserow.env");
}

// remplace link_to par l'id de la table cible
function toBaserowField(field, tableIds) {
  if (field.type !== "link_row") return field;
  const { link_to, ...rest } = field;
  return {
    ...rest,
    link_row_table_id: tableIds[link_to],
    has_related_field: true,
    link_row_multiple_relationships: false,
  };
}

// création des champs manquants dans chaque table
async function ensureFields(token, tableIds) {
  for (const [tableName, fields] of Object.entries(SCHEMA)) {
    const tableId = tableIds[tableName];
    const existing = await api("GET", `/api/database/fields/table/${tableId}/`, token);

    for (const field of fields) {
      const body = toBaserowField(field, tableIds);
      const found = existing.find((f) => f.name === field.name);

      if (found && found.primary && found.type !== field.type) {
        await api("PATCH", `/api/database/fields/${found.id}/`, token, body);
        console.log(`  ${tableName}.${field.name} : type corrigé`);
      } else if (found) {
        if (field.select_options) {
          const current = found.select_options.map((o) => o.value);
          const missingOpts = field.select_options.filter((o) => !current.includes(o.value));
          if (missingOpts.length > 0) {
            // on renvoie les anciennes options (avec leur id) + les nouvelles
            await api("PATCH", `/api/database/fields/${found.id}/`, token, {
              select_options: [...found.select_options, ...missingOpts],
            });
            console.log(`  ${tableName}.${field.name} : ${missingOpts.length} option(s) ajoutée(s)`);
          }
        }
        continue; 
      } else {
        await api("POST", `/api/database/fields/table/${tableId}/`, token, body);
        console.log(`  ${tableName}.${field.name} : créé`);
      }
    }
  }
}

// convertit les valeurs texte des selects en id d'options Baserow
function resolveSelects(row, fields) {
  const result = { ...row };
  for (const field of fields) {
    const value = row[field.name];
    if (value === undefined) continue;
    const findId = (v) => {
      const id = field.select_options.find((o) => o.value === v)?.id;
      if (!id) console.warn(`  Option "${v}" introuvable dans ${field.name}`);
      return id;
    };
    if (field.type === "single_select") result[field.name] = findId(value);
    if (field.type === "multiple_select") result[field.name] = value.map(findId);
  }
  return result;
}

// ajoute les lignes qui manquent (clé = 1er champ du schéma)
async function seedRows(token, tableIds) {
  for (const [tableName, rows] of Object.entries(DATA)) {
    const tableId = tableIds[tableName];
    const key = SCHEMA[tableName][0].name; // email ou title
    const fields = await api("GET", `/api/database/fields/table/${tableId}/`, token);
    const existing = await api("GET", `/api/database/rows/table/${tableId}/?user_field_names=true&size=200`, token);
    const existingKeys = existing.results.map((r) => r[key]);

    const missing = rows.filter((r) => !existingKeys.includes(r[key]));
    if (missing.length === 0) {
      console.log(`${tableName} : déjà rempli`);
      continue;
    }
    await api("POST", `/api/database/rows/table/${tableId}/batch/?user_field_names=true`, token, {
      items: missing.map((r) => resolveSelects(r, fields)),
    });
    console.log(`${tableName} : ${missing.length} ligne(s) ajoutée(s)`);
  }
}

async function main() {
  const token = await login();
  const workspaceId = await getWorkspace(token);
  const databaseId = await getDatabase(token, workspaceId);
  const tableIds = await ensureTables(token, databaseId);
  writeTableIds(tableIds);
  await ensureFields(token, tableIds);
  await seedRows(token, tableIds);
  console.log("Seed OK");
}

main();