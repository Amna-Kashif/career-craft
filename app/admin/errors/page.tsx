import type { Metadata } from "next";
import { desc, eq } from "drizzle-orm";
import { CheckCircle2 } from "lucide-react";
import { SectionTitle, TableWrap, Td, Th, Tr } from "@/components/admin/table";
import { EmptyState, PageHeader } from "@/components/ui/card";
import { requireAdmin } from "@/lib/auth/session";
import { db } from "@/lib/db";
import { errorLogs, jobs } from "@/lib/db/schema";
import { formatDateTime } from "@/lib/utils";

export const metadata: Metadata = { title: "Errors" };

const JOB_LABEL: Record<string, string> = {
  "cv.parse": "CV parsing",
  "cv.analyze": "CV analysis",
  "attempt.generate": "Assessment generation",
  "attempt.grade": "Assessment grading",
  "roadmap.generate": "Roadmap generation",
  "target.match": "Role matching",
};

export default async function AdminErrorsPage() {
  await requireAdmin();
  const [errors, failedJobs] = await Promise.all([
    db.select({ id: errorLogs.id, source: errorLogs.source, message: errorLogs.message, createdAt: errorLogs.createdAt }).from(errorLogs).orderBy(desc(errorLogs.createdAt)).limit(100),
    // Payloads and user ids are left out: only what is needed to diagnose the failure is shown.
    db.select({ id: jobs.id, type: jobs.type, error: jobs.error, attempts: jobs.attempts, updatedAt: jobs.updatedAt }).from(jobs).where(eq(jobs.status, "failed")).orderBy(desc(jobs.updatedAt)).limit(50),
  ]);

  return (
    <>
      <PageHeader eyebrow="Administration" title="Errors" description="The latest unexpected errors recorded by the server, and background jobs that ended in failure." />

      <section>
        <SectionTitle title="Error log" description="Latest 100 entries, newest first." />
        {errors.length === 0 ? (
          <EmptyState icon={CheckCircle2} title="No errors recorded" description="Unexpected server errors and failed AI calls are logged here when they happen." />
        ) : (
          <TableWrap label="Error log">
            <thead>
              <tr>
                <Th>Time</Th>
                <Th>Source</Th>
                <Th>Message</Th>
              </tr>
            </thead>
            <tbody>
              {errors.map((e) => (
                <Tr key={e.id}>
                  <Td className="tnum whitespace-nowrap text-muted-foreground">
                    <time dateTime={e.createdAt.toISOString()}>{formatDateTime(e.createdAt)}</time>
                  </Td>
                  <Td className="font-mono text-[13px] whitespace-nowrap">{e.source}</Td>
                  <Td className="max-w-[640px] break-words">{e.message}</Td>
                </Tr>
              ))}
            </tbody>
          </TableWrap>
        )}
      </section>

      <section className="mt-10">
        <SectionTitle title="Failed background jobs" description="Latest 50 jobs whose final status is failed. Users see the failure in the app and can retry from there." />
        {failedJobs.length === 0 ? (
          <EmptyState icon={CheckCircle2} title="No failed jobs" description="CV parsing, analysis, question generation, grading and roadmap jobs that fail are listed here." />
        ) : (
          <TableWrap label="Failed background jobs">
            <thead>
              <tr>
                <Th>Time</Th>
                <Th>Job</Th>
                <Th className="text-right">Tries</Th>
                <Th>Error</Th>
              </tr>
            </thead>
            <tbody>
              {failedJobs.map((j) => (
                <Tr key={j.id}>
                  <Td className="tnum whitespace-nowrap text-muted-foreground">
                    <time dateTime={j.updatedAt.toISOString()}>{formatDateTime(j.updatedAt)}</time>
                  </Td>
                  <Td className="whitespace-nowrap">
                    <span className="font-semibold">{JOB_LABEL[j.type] ?? j.type}</span>
                    <span className="block font-mono text-xs text-muted-foreground">{j.type}</span>
                  </Td>
                  <Td className="tnum text-right">{j.attempts}</Td>
                  <Td className="max-w-[560px] break-words">{j.error || "No error message was recorded."}</Td>
                </Tr>
              ))}
            </tbody>
          </TableWrap>
        )}
      </section>
    </>
  );
}
