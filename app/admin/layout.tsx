import type { Metadata } from "next";
import { and, eq, isNull, sql } from "drizzle-orm";
import { AdminShell } from "@/components/admin/admin-shell";
import { requireAdmin } from "@/lib/auth/session";
import { db } from "@/lib/db";
import { generatedQuestions, userAnswers } from "@/lib/db/schema";

export const metadata: Metadata = { title: { default: "Admin", template: "%s · Admin · CareerCraft AI" }, robots: { index: false, follow: false } };

/** Role-protected administration area. Every page and action below re-checks the admin role itself. */
export default async function AdminLayout({ children }: { children: React.ReactNode }) {
  const admin = await requireAdmin();
  const [[disputes], [flagged]] = await Promise.all([
    db.select({ n: sql<number>`count(*)::int` }).from(userAnswers).where(eq(userAnswers.disputeStatus, "open")),
    db.select({ n: sql<number>`count(*)::int` }).from(generatedQuestions).where(and(eq(generatedQuestions.userFlagged, true), isNull(generatedQuestions.flagResolvedAt))),
  ]);
  return (
    <AdminShell admin={{ name: admin.name, email: admin.email }} badges={{ disputes: disputes.n, flagged: flagged.n }}>
      {children}
    </AdminShell>
  );
}
