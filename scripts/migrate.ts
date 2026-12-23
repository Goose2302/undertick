import { openDb } from "../src/server/db.ts";
const url = process.env.DATABASE_URL;
if (!url) { console.error("Imposta DATABASE_URL. Con PGlite le migrazioni partono da sole."); process.exit(1); }
const db = await openDb({ url });
const rows = await db.query<{ name: string }>("SELECT name FROM schema_migrations ORDER BY name");
console.log("Migrazioni attive:", rows.map((r) => r.name).join(", "));
await db.close();
