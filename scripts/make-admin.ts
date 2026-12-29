import "dotenv/config";
import { eq } from "drizzle-orm";
import { createDb } from "../lib/db/client";
import { users } from "../lib/db/schema";

async function main() {
  const email = process.argv[2]?.toLowerCase();
  if (!email) {
    console.error("Usage: npm run make-admin -- person@example.com");
    process.exit(1);
  }
  const db = createDb();
  const updated = await db.update(users).set({ role: "admin" }).where(eq(users.email, email)).returning({ id: users.id });
  console.log(updated.length ? `${email} is now an administrator.` : `No account found for ${email}. Register first, then run this again.`);
  process.exit(updated.length ? 0 : 1);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
