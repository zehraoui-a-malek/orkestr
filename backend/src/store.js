/**
 * JSON-file backed store.
 *
 * The brief explicitly rules out a real database for this MVP. lowdb gives us
 * a single JSON file with atomic writes, which is enough for a demo and keeps
 * the whole state inspectable with a text editor (very useful during a pitch:
 * you can open data/db.json and show the data is real).
 *
 * All writes go through `update()`, which serialises them through a promise
 * chain so two concurrent requests can never interleave a read-modify-write.
 */
import { JSONFilePreset } from "lowdb/node";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { buildSeedData } from "./seed.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));

/**
 * The demo runs on a JSON file. On a host with an ephemeral filesystem (most
 * free tiers) set `DATA_DIR` to a mounted persistent disk so a redeploy does
 * not silently reseed the fleet. `DB_PATH` overrides the file directly.
 */
const DATA_DIR = process.env.DATA_DIR
  ? path.resolve(process.env.DATA_DIR)
  : path.join(__dirname, "..", "data");

export const DB_PATH = process.env.DB_PATH
  ? path.resolve(process.env.DB_PATH)
  : path.join(DATA_DIR, "db.json");

let dbPromise = null;
let writeChain = Promise.resolve();

/** Load (and on first run, create + seed) the database. */
export async function getDB() {
  if (!dbPromise) {
    dbPromise = (async () => {
      await fs.promises.mkdir(path.dirname(DB_PATH), { recursive: true });
      const defaults = await buildSeedData();
      const db = await JSONFilePreset(DB_PATH, defaults);
      // lowdb keeps the defaults in memory until the first write; persist the
      // seed now so a redeploy does not depend on someone editing data first.
      if (!fs.existsSync(DB_PATH)) {
        try {
          await db.write();
        } catch (error) {
          console.warn(`[store] could not persist the initial seed: ${error.message}`);
        }
      }
      return db;
    })();
  }
  return dbPromise;
}

/** Read-only access to the whole dataset. */
export async function read() {
  const db = await getDB();
  return db.data;
}

/**
 * Mutate the dataset and persist it.
 * `mutator` receives the raw data object and may return a value.
 */
export async function update(mutator) {
  const run = async () => {
    const db = await getDB();
    const result = await mutator(db.data);
    await db.write();
    return result;
  };
  // Keep the chain alive even if a previous write failed.
  writeChain = writeChain.then(run, run);
  return writeChain;
}

/** Replace the entire dataset (used by the demo reset endpoint). */
export async function replaceAll(data) {
  return update((current) => {
    for (const key of Object.keys(current)) delete current[key];
    Object.assign(current, data);
  });
}

/**
 * Bump the data version. Every mutation calls this so the UI can tell whether
 * the currently displayed plan still matches the inputs ("inputs changed —
 * recalculate"). This is what makes regeneration visible in the pitch.
 */
export function touch(data) {
  data.meta = data.meta || {};
  data.meta.dataVersion = (data.meta.dataVersion || 0) + 1;
  data.meta.updatedAt = new Date().toISOString();
}
