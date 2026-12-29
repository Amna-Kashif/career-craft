import type { Metadata } from "next";
import Link from "next/link";
import { and, asc, eq, gte, isNull, sql } from "drizzle-orm";
import { ClipboardCheck } from "lucide-react";
import { SectionTitle, TableWrap, Td, Th, Tr, int, usd } from "@/components/admin/table";
import { Card, CardContent, EmptyState, PageHeader, Progress, Stat } from "@/components/ui/card";
import { requireAdmin } from "@/lib/auth/session";
import { db } from "@/lib/db";
import { aiGenerationLogs, assessmentAttempts, assessmentResults, assessmentStages, assessments, errorLogs, generatedQuestions, userAnswers, users } from "@/lib/db/schema";
import { getBankStats, getQualityReport } from "@/lib/services/question-bank-admin";
import { pct } from "@/lib/utils";

export const metadata: Metadata = { title: "Overview" };

const DAY = 24 * 60 * 60 * 1000;
const count = sql<number>`count(*)::int`;
const nowMs = () => Date.now();

export default async function AdminOverviewPage() {
  await requireAdmin();
  const now = nowMs();
  const d7 = new Date(now - 7 * DAY);
  const d30 = new Date(now - 30 * DAY);
  const d1 = new Date(now - DAY);

  const [[userTotals], [attemptTotals], perStageAttempts, perStageResults, stages, [disputes], [flagged], [ai], [errors]] = await Promise.all([
    db.select({ total: count, recent: sql<number>`count(*) filter (where ${users.createdAt} >= ${d7.toISOString()}::timestamptz)::int`, disabled: sql<number>`count(*) filter (where ${users.disabled})::int` }).from(users),
    db
      .select({
        created: count,
        generated: sql<number>`count(*) filter (where ${assessmentAttempts.generatedAt} is not null)::int`,
        graded: sql<number>`count(*) filter (where ${assessmentAttempts.status} = 'graded')::int`,
        failedGeneration: sql<number>`count(*) filter (where ${assessmentAttempts.status} = 'generation_failed')::int`,
      })
      .from(assessmentAttempts),
    db
      .select({
        key: sql<string>`coalesce(${assessments.stageKey}, 'practice')`,
        created: count,
        graded: sql<number>`count(*) filter (where ${assessmentAttempts.status} = 'graded')::int`,
      })
      .from(assessmentAttempts)
      .leftJoin(assessments, eq(assessments.id, assessmentAttempts.assessmentId))
      .groupBy(sql`1`),
    db
      .select({ key: assessmentResults.stageKey, results: count, passed: sql<number>`count(*) filter (where ${assessmentResults.passed})::int`, avgScore: sql<number | null>`avg(${assessmentResults.score})::float` })
      .from(assessmentResults)
      .groupBy(assessmentResults.stageKey),
    db.select({ key: assessmentStages.key, title: assessmentStages.title, position: assessmentStages.position }).from(assessmentStages).orderBy(asc(assessmentStages.position)),
    db.select({ n: count }).from(userAnswers).where(eq(userAnswers.disputeStatus, "open")),
    db.select({ n: count }).from(generatedQuestions).where(and(eq(generatedQuestions.userFlagged, true), isNull(generatedQuestions.flagResolvedAt))),
    db
      .select({ calls: count, cost: sql<number>`coalesce(sum(${aiGenerationLogs.estimatedCostUsd}), 0)::float`, failed: sql<number>`count(*) filter (where ${aiGenerationLogs.status} = 'error')::int` })
      .from(aiGenerationLogs)
      .where(gte(aiGenerationLogs.createdAt, d30)),
    db.select({ week: count, day: sql<number>`count(*) filter (where ${errorLogs.createdAt} >= ${d1.toISOString()}::timestamptz)::int` }).from(errorLogs).where(gte(errorLogs.createdAt, d7)),
  ]);

  const [bankStats, bankQuality] = await Promise.all([getBankStats(), getQualityReport()]);
  const completionRate =attemptTotals.created ? (attemptTotals.graded / attemptTotals.created) * 100 : null;
  const stageRows = [...stages.filter((s) => s.key !== "profile_review").map((s) => ({ key: s.key as string, title: s.title })), { key: "practice", title: "Practice Center" }].map((s) => {
    const a = perStageAttempts.find((x) => x.key === s.key);
    const r = perStageResults.find((x) => x.key === s.key);
    return {
      ...s,
      created: a?.created ?? 0,
      graded: a?.graded ?? 0,
      completion: a?.created ? (a.graded / a.created) * 100 : null,
      results: r?.results ?? 0,
      passRate: r?.results ? (r.passed / r.results) * 100 : null,
      avgScore: r?.avgScore ?? null,
    };
  });

  return (
    <>
      <PageHeader eyebrow="Administration" title="Platform overview" description="Live counts from the database. Figures cover all time unless a period is stated." />

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Card>
          <CardContent className="pt-5 sm:pt-6">
            <Stat label="Users" value={int(userTotals.total)} hint={`${int(userTotals.recent)} joined in the last 7 days · ${int(userTotals.disabled)} disabled`} />
            <Link href="/admin/users" className="mt-3 inline-block text-xs font-semibold text-primary hover:underline">
              Manage users
            </Link>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="pt-5 sm:pt-6">
            <Stat label="Assessments generated" value={int(attemptTotals.generated)} hint={`${int(attemptTotals.created)} attempts created · ${int(attemptTotals.failedGeneration)} currently failed generation`} />
          </CardContent>
        </Card>
        <Card>
          <CardContent className="pt-5 sm:pt-6">
            <Stat label="Assessments completed" value={int(attemptTotals.graded)} hint={`Completion rate ${pct(completionRate, 1)} (graded ÷ created)`} />
            {completionRate !== null && <Progress value={completionRate} className="mt-3" label="Assessment completion rate" />}
          </CardContent>
        </Card>
        <Card>
          <CardContent className="pt-5 sm:pt-6">
            <Stat label="AI calls · 30 days" value={int(ai.calls)} hint={`Estimated cost ${usd(ai.cost)} · ${int(ai.failed)} failed`} />
            <Link href="/admin/ai" className="mt-3 inline-block text-xs font-semibold text-primary hover:underline">
              AI usage
            </Link>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="pt-5 sm:pt-6">
            <Stat label="Open disputes" value={int(disputes.n)} hint="Answers waiting for a human review" />
            <Link href="/admin/disputes" className="mt-3 inline-block text-xs font-semibold text-primary hover:underline">
              Review disputes
            </Link>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="pt-5 sm:pt-6">
            <Stat label="Flagged questions" value={int(flagged.n)} hint="Reported by users, not yet resolved" />
            <Link href="/admin/questions" className="mt-3 inline-block text-xs font-semibold text-primary hover:underline">
              Review flags
            </Link>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="pt-5 sm:pt-6">
            <Stat label="Question bank" value={int(bankStats.active)} hint={`Active questions · ${int(bankQuality.flagged)} ${bankQuality.flagged === 1 ? "needs" : "need"} review`} />
            <Link href="/admin/question-bank" className="mt-3 inline-block text-xs font-semibold text-primary hover:underline">
              Manage question bank
            </Link>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="pt-5 sm:pt-6">
            <Stat label="Errors · 7 days" value={int(errors.week)} hint={`${int(errors.day)} in the last 24 hours`} />
            <Link href="/admin/errors" className="mt-3 inline-block text-xs font-semibold text-primary hover:underline">
              Error log
            </Link>
          </CardContent>
        </Card>
      </div>

      <section className="mt-10">
        <SectionTitle title="Stages" description="Completion is graded attempts ÷ attempts created for the stage. Pass rate is passed results ÷ graded results." />
        {attemptTotals.created === 0 ? (
          <EmptyState icon={ClipboardCheck} title="No assessment attempts yet" description="Per-stage completion and pass rates appear once users start assessments." />
        ) : (
          <TableWrap label="Per-stage completion and pass rates">
            <thead>
              <tr>
                <Th>Stage</Th>
                <Th className="text-right">Attempts created</Th>
                <Th className="text-right">Graded</Th>
                <Th className="text-right">Completion</Th>
                <Th className="text-right">Pass rate</Th>
                <Th className="text-right">Average score</Th>
              </tr>
            </thead>
            <tbody>
              {stageRows.map((s) => (
                <Tr key={s.key}>
                  <Td className="font-semibold">{s.title}</Td>
                  <Td className="tnum text-right">{int(s.created)}</Td>
                  <Td className="tnum text-right">{int(s.graded)}</Td>
                  <Td className="tnum text-right">{pct(s.completion, 1)}</Td>
                  <Td className="tnum text-right">{pct(s.passRate, 1)}</Td>
                  <Td className="tnum text-right">{pct(s.avgScore, 1)}</Td>
                </Tr>
              ))}
            </tbody>
          </TableWrap>
        )}
      </section>
    </>
  );
}
