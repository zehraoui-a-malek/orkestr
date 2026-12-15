/**
 * `npm run seed` — delete the JSON store and rebuild the curated seed.
 * Useful when a demo has been messed with and you want a clean slate.
 */
import fs from "node:fs";
import { getDB, DB_PATH } from "./store.js";

if (fs.existsSync(DB_PATH)) fs.unlinkSync(DB_PATH);
const db = await getDB();
// JSONFilePreset only *reads* the file (or falls back to the defaults in
// memory). Without an explicit write, `npm run seed` would report success and
// leave no db.json behind — the API would then serve the defaults until the
// first mutation, which is confusing when you open the file to inspect it.
await db.write();
console.log(`Seeded ${DB_PATH}`);
console.log(`  ${db.data.drivers.length} drivers, ${db.data.vehicles.length} vehicles, ${db.data.orders.length} orders, ${db.data.users.length} users`);
