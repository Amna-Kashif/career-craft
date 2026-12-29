import "server-only";
import type { NeonDatabase } from "drizzle-orm/neon-serverless";
import * as schema from "./schema";
import { createDb } from "./client";

export type Db = NeonDatabase<typeof schema>;
export type Tx = Parameters<Parameters<Db["transaction"]>[0]>[0];

const g = globalThis as unknown as { __ccDb?: Db };

function instance(): Db {
  return (g.__ccDb ??= createDb());
}

/**
 * Neon PostgreSQL when DATABASE_URL is set; otherwise an embedded Postgres (PGlite)
 * stored on disk so local development and tests need no credentials.
 *
 * The connection is opened lazily, on the first query. Next.js loads route modules in helper
 * processes while it builds and inspects routes; those must never open the embedded database,
 * which belongs to the one server process that actually handles requests.
 */
export const db: Db = new Proxy({} as Db, {
  get(_target, prop) {
    const real = instance();
    const value = Reflect.get(real as object, prop, real);
    return typeof value === "function" ? value.bind(real) : value;
  },
  has(_target, prop) {
    return Reflect.has(instance() as object, prop);
  },
});

export { schema };
