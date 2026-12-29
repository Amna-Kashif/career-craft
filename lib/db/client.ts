import fs from "node:fs";
import path from "node:path";
import { Pool } from "@neondatabase/serverless";
import { PGlite } from "@electric-sql/pglite";
import { drizzle as drizzleNeon, type NeonDatabase } from "drizzle-orm/neon-serverless";
import { drizzle as drizzlePglite } from "drizzle-orm/pglite";
import { migrate as migrateNeon } from "drizzle-orm/neon-serverless/migrator";
import { migrate as migratePglite } from "drizzle-orm/pglite/migrator";
import * as schema from "./schema";

type Db = NeonDatabase<typeof schema>;

export function usingPglite() {
  return !process.env.DATABASE_URL?.trim();
}

export function createDb(): Db {
  const url = process.env.DATABASE_URL?.trim();
  if (url) {
    const pool = new Pool({ connectionString: url, max: 5 });
    return drizzleNeon(pool, { schema });
  }
  if (process.env.VERCEL) {
    throw new Error("DATABASE_URL is required in production. Set your Neon connection string.");
  }
  const dir = process.env.PGLITE_DATA_DIR?.trim() || "./.data/pglite";
  const client = dir === "memory" ? new PGlite() : (fs.mkdirSync(path.resolve(/*turbopackIgnore: true*/ dir), { recursive: true }), new PGlite(path.resolve(/*turbopackIgnore: true*/ dir)));
  // A failed start would otherwise surface as an anonymous unhandled rejection. Say where it came from.
  const created = new Error("embedded database created here").stack;
  client.waitReady.catch((e: unknown) => console.error(`[db] embedded database failed to start in pid ${process.pid} (${dir}): ${(e as Error)?.message}\n${created}`));
  // PGlite speaks the same Postgres dialect; the query API is identical.
  return drizzlePglite(client, { schema }) as unknown as Db;
}

export async function runMigrations(db: Db) {
  const migrationsFolder = path.resolve(/*turbopackIgnore: true*/ process.cwd(), "drizzle");
  if (usingPglite()) {
    await migratePglite(db as never, { migrationsFolder });
  } else {
    await migrateNeon(db, { migrationsFolder });
  }
}
