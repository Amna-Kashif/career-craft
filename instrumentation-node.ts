/**
 * With no DATABASE_URL the app runs on an embedded Postgres (PGlite) for local development.
 * Bring that database up to date before the first request so `npm run dev` works with zero setup.
 * Hosted databases are migrated explicitly with `npm run db:migrate`.
 *
 * The embedded database belongs to exactly one process, so local development runs Next.js in
 * webpack mode (single server process). See README → Troubleshooting.
 */
export async function prepareLocalDatabase() {
  if (process.env.DATABASE_URL?.trim()) return;
  const { db } = await import("@/lib/db");
  const { runMigrations } = await import("@/lib/db/client");
  const { seedReferenceData } = await import("@/lib/db/seed");
  await runMigrations(db);
  await seedReferenceData(db);
}
