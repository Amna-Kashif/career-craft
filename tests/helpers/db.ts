import { eq } from "drizzle-orm";
import { PDFDocument, StandardFonts } from "pdf-lib";
import { db } from "@/lib/db";
import { runMigrations } from "@/lib/db/client";
import { jobs, users } from "@/lib/db/schema";
import { seedReferenceData } from "@/lib/db/seed";
import { runJob } from "@/lib/jobs";

/** Each test file gets its own in-memory Postgres (PGLITE_DATA_DIR=memory). */
export async function setupDatabase() {
  await runMigrations(db);
  await seedReferenceData(db);
}

export async function createUser(name: string, role: "user" | "admin" = "user") {
  const id = crypto.randomUUID();
  await db.insert(users).values({ id, name, email: `${id}@example.test`, emailVerified: true, role, onboardedAt: new Date() });
  return id;
}

/** Runs a job to completion (whether or not the detached runner already picked it up) and returns its final row. */
export async function finishJob(jobId: string) {
  await runJob(jobId);
  for (let i = 0; i < 400; i++) {
    const [j] = await db.select().from(jobs).where(eq(jobs.id, jobId));
    if (j.status === "succeeded" || j.status === "failed") return j;
    await new Promise((r) => setTimeout(r, 25));
  }
  throw new Error(`Job ${jobId} did not finish`);
}

export async function finishJobsFor(userId: string) {
  for (let round = 0; round < 10; round++) {
    const open = (await db.select().from(jobs).where(eq(jobs.userId, userId))).filter((j) => j.status === "queued" || j.status === "running");
    if (open.length === 0) return;
    for (const j of open) await finishJob(j.id);
  }
}

export const CV_LINES = [
  "Entry-level finance graduate seeking a Financial Analyst role.",
  "Skills: Excel, SQL, Budgeting, Forecasting, Communication, Teamwork",
  "Education",
  "Bachelor of Business Administration, Finance",
  "Experience",
  "Finance Intern at a manufacturing company",
  "- Prepared monthly variance reports in Excel for the finance manager",
  "- Reconciled supplier statements and flagged discrepancies",
  "- Supported the annual budgeting cycle with data collection",
  "Languages: English",
];

export async function makeCvPdf(lines = CV_LINES): Promise<Uint8Array> {
  const pdf = await PDFDocument.create();
  const page = pdf.addPage();
  const font = await pdf.embedFont(StandardFonts.Helvetica);
  lines.forEach((line, i) => page.drawText(line, { x: 40, y: 760 - i * 20, size: 11, font }));
  return pdf.save();
}
