import type { Metadata } from "next";
import Link from "next/link";
import { Dumbbell, Target } from "lucide-react";
import { PracticeList, type PracticeCompetency } from "@/components/assessments/practice-list";
import { ATTEMPT_STATUS_LABEL, num } from "@/components/assessments/shared";
import { PracticeSetup, type PracticeMode, type PracticePreset } from "@/components/practice/practice-setup";
import { TopicPracticeButton } from "@/components/practice/topic-practice-button";
import { NoTargetState } from "@/components/no-target";
import { Alert, Badge, Card, CardContent, CardDescription, CardHeader, CardTitle, EmptyState, PageHeader } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { requireOnboardedUser } from "@/lib/auth/session";
import { listAttempts } from "@/lib/services/assessments";
import { getBankCatalog, getTopicPerformance } from "@/lib/services/question-bank";
import { getSkillMatrix } from "@/lib/services/readiness";
import { getActiveTarget } from "@/lib/services/targets";
import { formatDateTime, formatDuration } from "@/lib/utils";

export const metadata: Metadata = { title: "Practice Center" };

type SP = { competency?: string | string[]; category?: string | string[]; subcategory?: string | string[]; mode?: string | string[] };
const first = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v) ?? "";

export default async function PracticePage({ searchParams }: { searchParams: Promise<SP> }) {
  const sp = await searchParams;
  const user = await requireOnboardedUser();
  const target = await getActiveTarget(user.id);
  const header = <PageHeader eyebrow="Practice Center" title="Focused practice" description="Practice sets drawn from the stored question bank, by category, topic, difficulty or your weak areas. No waiting and no AI generation." />;
  if (!target) {
    return (
      <>
        {header}
        <NoTargetState purpose="Practice is tracked against your target role, and the Mixed and Weak area sets are built from it." />
      </>
    );
  }

  const [catalog, topicPerf, history, matrix] = await Promise.all([
    getBankCatalog(),
    getTopicPerformance(user.id),
    listAttempts(user.id, { kind: "practice", limit: 10 }),
    getSkillMatrix(user.id, target.id),
  ]);
  const rows = matrix?.rows ?? [];

  // Presets from the URL, validated against what the bank actually contains.
  const preset: PracticePreset = { mode: "category", categorySlug: catalog[0]?.slug ?? "", subcategorySlug: "" };
  let presetNotice: { tone: "info" | "warning"; text: string } | null = null;
  const reqCompetency = first(sp.competency);
  const reqCategory = first(sp.category);
  const reqSub = first(sp.subcategory);
  const reqMode = first(sp.mode);
  let highlight: string | null = null;
  if (reqCompetency) {
    const row = rows.find((r) => r.name === reqCompetency);
    if (!row) {
      presetNotice = { tone: "warning", text: `"${reqCompetency}" is not among the skills for ${target.title}. Choose a set below.` };
    } else if (!row.practiceTopic || !catalog.some((c) => c.slug === row.practiceTopic!.categorySlug)) {
      highlight = row.name;
      presetNotice = { tone: "warning", text: `The question bank does not cover "${row.name}" yet, so it cannot be practised here. You can still practise a related category below.` };
    } else {
      highlight = row.name;
      preset.categorySlug = row.practiceTopic.categorySlug;
      if (row.practiceTopic.subcategorySlug) {
        preset.mode = "subcategory";
        preset.subcategorySlug = row.practiceTopic.subcategorySlug;
      }
      presetNotice = { tone: "info", text: `Preselected for "${row.name}": ${row.practiceTopic.categoryName}${row.practiceTopic.subcategoryName ? `, ${row.practiceTopic.subcategoryName}` : ""}.` };
    }
  } else if (reqCategory) {
    const cat = catalog.find((c) => c.slug === reqCategory);
    if (cat) {
      preset.categorySlug = cat.slug;
      if (reqSub && cat.subcategories.some((s) => s.slug === reqSub)) {
        preset.mode = "subcategory";
        preset.subcategorySlug = reqSub;
      }
    }
  } else if (reqMode === "weak" || reqMode === "random") {
    preset.mode = reqMode as PracticeMode;
  }

  const weak = topicPerf.filter((t) => t.questions >= 3 && t.percent < 70);
  const competencies: PracticeCompetency[] = rows.map((r) => ({ name: r.name, kind: r.kind, essential: r.essential, requiredProficiency: r.requiredProficiency, assessed: r.assessed, category: r.category, practiceTopic: r.practiceTopic }));
  if (highlight) competencies.sort((a, b) => Number(b.name === highlight) - Number(a.name === highlight));

  return (
    <>
      {header}

      <Alert tone="info" title="How practice works" className="mb-6">
        Practice uses the same stored questions as your stage assessments, with fresh selections each time. It is tracked separately: explanations appear after you submit, and practice never changes your stage progress or your readiness score.
      </Alert>

      {presetNotice && (
        <Alert tone={presetNotice.tone} className="mb-6">
          {presetNotice.text}
        </Alert>
      )}

      <Card className="mb-8">
        <CardHeader>
          <CardTitle>Start a practice set</CardTitle>
          <CardDescription>Choose what to practise, how hard and how many questions.</CardDescription>
        </CardHeader>
        <CardContent>
          {catalog.length === 0 ? (
            <EmptyState icon={Dumbbell} title="The question bank is empty" description="No active questions are available yet. Please check back later." />
          ) : (
            <PracticeSetup key={JSON.stringify(preset)} catalog={catalog} preset={preset} />
          )}
        </CardContent>
      </Card>

      <section aria-labelledby="weak-heading" className="mb-8">
        <h2 id="weak-heading" className="mb-1 font-serif text-2xl font-medium tracking-tight">
          Weak areas
        </h2>
        <p className="mb-5 text-sm text-muted-foreground">Topics where you have answered at least 3 questions and scored below 70%.</p>
        {weak.length === 0 ? (
          <p className="rounded-md border border-dashed border-border px-4 py-8 text-center text-sm text-muted-foreground">
            {topicPerf.length === 0 ? "No topic data yet. Weak areas appear after you complete a practice set or an assessment." : "No weak areas found. Every topic with enough answers is at 70% or above."}
          </p>
        ) : (
          <ul className="grid gap-3 md:grid-cols-2">
            {weak.map((t) => (
              <li key={`${t.categorySlug}/${t.subcategorySlug}`} className="flex items-center justify-between gap-3 rounded-lg border border-border bg-card p-4 shadow-soft">
                <div className="min-w-0">
                  <p className="text-sm font-bold">{t.subcategoryName}</p>
                  <p className="text-xs text-muted-foreground">{t.categoryName}</p>
                  <p className="tnum mt-1 text-xs text-muted-foreground">
                    <span className="font-semibold text-destructive">{num(t.percent)}%</span> · {t.correct} of {t.questions} correct · {t.officialQuestions} assessment, {t.practiceQuestions} practice
                  </p>
                </div>
                <TopicPracticeButton categorySlug={t.categorySlug} subcategorySlug={t.subcategorySlug} label={`${t.subcategoryName} topic`} />
              </li>
            ))}
          </ul>
        )}
      </section>

      <section aria-labelledby="competencies-heading" className="mb-8">
        <h2 id="competencies-heading" className="mb-1 font-serif text-2xl font-medium tracking-tight">
          Your role&apos;s skills
        </h2>
        <p className="mb-5 text-sm text-muted-foreground">Skills required for {target.title}, with the level measured so far.</p>
        {competencies.length === 0 ? (
          <EmptyState
            icon={Target}
            title="No assessable skills yet"
            description="This target role has no skill or tool requirements. Open Target Roles to review the role or choose a different one."
            action={
              <Button asChild>
                <Link href="/dashboard/targets">Open Target Roles</Link>
              </Button>
            }
          />
        ) : (
          <PracticeList competencies={competencies} highlight={highlight} />
        )}
      </section>

      <Card>
        <CardHeader>
          <CardTitle>Practice history</CardTitle>
          <CardDescription>Your ten most recent practice sets.</CardDescription>
        </CardHeader>
        <CardContent>
          {history.length === 0 ? (
            <p className="rounded-md border border-dashed border-border px-4 py-8 text-center text-sm text-muted-foreground">You have not started a practice set yet. Use the form above to begin.</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[640px] text-left text-sm">
                <caption className="sr-only">Practice attempts</caption>
                <thead>
                  <tr className="border-b border-border">
                    {["Set", "Date", "Score", "Outcome", "Time taken", ""].map((h, i) => (
                      <th key={i} scope="col" className="eyebrow py-2.5 pr-4 font-bold">
                        {h || <span className="sr-only">Actions</span>}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {history.map((a) => {
                    const graded = a.status === "graded" && a.score !== null;
                    const label = a.practiceCompetency ?? "Practice";
                    return (
                      <tr key={a.id} className="border-b border-border last:border-0">
                        <th scope="row" className="py-3 pr-4 font-semibold">
                          {label} <span className="tnum font-normal text-muted-foreground">#{a.attemptNo}</span>
                        </th>
                        <td className="tnum py-3 pr-4 whitespace-nowrap text-muted-foreground">{formatDateTime(a.createdAt)}</td>
                        <td className="tnum py-3 pr-4 font-semibold">{graded ? `${num(a.score as number)}%` : "—"}</td>
                        <td className="py-3 pr-4">
                          {graded ? <Badge tone={a.passed ? "success" : "warning"}>{a.passed ? "Met 70%" : "Below 70%"}</Badge> : <Badge tone={a.status === "generation_failed" ? "danger" : "neutral"}>{ATTEMPT_STATUS_LABEL[a.status] ?? a.status}</Badge>}
                        </td>
                        <td className="tnum py-3 pr-4 text-muted-foreground">{graded && a.durationSeconds !== null ? formatDuration(a.durationSeconds) : "—"}</td>
                        <td className="py-3 text-right whitespace-nowrap">
                          <Link href={graded || a.status === "grading" ? `/assessments/${a.id}/results` : `/assessments/${a.id}`} className="font-semibold text-primary underline underline-offset-4 hover:no-underline">
                            {graded ? "View results" : a.status === "grading" ? "View progress" : a.status === "generation_failed" ? "Retry" : "Continue"}
                            <span className="sr-only">
                              {" "}
                              for {label} set {a.attemptNo}
                            </span>
                          </Link>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </CardContent>
      </Card>
    </>
  );
}
