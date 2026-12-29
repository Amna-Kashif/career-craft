import "server-only";
import { sql } from "drizzle-orm";
import { db } from "@/lib/db";
import { usageLimits } from "@/lib/db/schema";

export class LimitError extends Error {
  constructor(message: string) {
    super(message);
  }
}

/** Fixed-window counter stored in Postgres so limits hold across serverless instances. */
export async function consumeLimit(userId: string, key: string, max: number, windowMs = 24 * 60 * 60 * 1000, friendly?: string) {
  const windowStart = new Date(Math.floor(Date.now() / windowMs) * windowMs);
  const [row] = await db
    .insert(usageLimits)
    .values({ userId, key, windowStart, count: 1 })
    .onConflictDoUpdate({ target: [usageLimits.userId, usageLimits.key, usageLimits.windowStart], set: { count: sql`${usageLimits.count} + 1` } })
    .returning({ count: usageLimits.count });
  if (row.count > max) {
    throw new LimitError(friendly ?? "You have reached the usage limit for this feature. Please try again later.");
  }
  return { used: row.count, max };
}

export async function getUsage(userId: string, key: string, windowMs = 24 * 60 * 60 * 1000) {
  const windowStart = new Date(Math.floor(Date.now() / windowMs) * windowMs);
  const row = await db.query.usageLimits.findFirst({
    where: (t, { and, eq }) => and(eq(t.userId, userId), eq(t.key, key), eq(t.windowStart, windowStart)),
  });
  return row?.count ?? 0;
}
