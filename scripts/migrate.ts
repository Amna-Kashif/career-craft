import "dotenv/config";
import { createDb, runMigrations, usingPglite } from "../lib/db/client";
import { seedReferenceData } from "../lib/db/seed";

async function main() {
  const db = createDb();
  console.log(`Applying migrations to ${usingPglite() ? "embedded PGlite (.data/pglite)" : "PostgreSQL (DATABASE_URL)"}…`);
  await runMigrations(db);
  if (process.argv.includes("--seed")) {
    console.log("Seeding reference data (role frameworks, stages, achievements, resources)…");
    await seedReferenceData(db);
  }
  console.log("Done.");
  process.exit(0);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
