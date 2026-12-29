import type { Metadata } from "next";
import Link from "next/link";
import { Radar } from "lucide-react";
import { CATEGORY_LABEL, type MatrixCategoryKey } from "@/components/assessments/shared";
import { SkillRadarChart, type RadarDatum } from "@/components/charts/skill-radar-chart";
import { NoTargetState } from "@/components/no-target";
import { SkillGapExplorer, type GapRow } from "@/components/skill-gaps/skill-gap-explorer";
import { Alert, Card, CardContent, CardDescription, CardHeader, CardTitle, EmptyState, PageHeader } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { requireOnboardedUser } from "@/lib/auth/session";
import { getPathwayView } from "@/lib/services/assessments";
import { getSkillMatrix } from "@/lib/services/readiness";
import { getActiveTarget } from "@/lib/services/targets";
import { formatDate, truncate } from "@/lib/utils";

export const metadata: Metadata = { title: "Skill Gap Analysis" };

const SUMMARY: { key: MatrixCategoryKey; hint: string }[] = [
  { key: "priority", hint: "Well below the required level" },
  { key: "developing", hint: "Close to the required level" },
  { key: "strength", hint: "At or above the required level" },
  { key: "not_assessed", hint: "No assessment evidence yet" },
];

export default async function SkillGapsPage() {
  const user = await requireOnboardedUser();
  const target = await getActiveTarget(user.id);
  const header = <PageHeader eyebrow="Skill gap analysis" title="Required versus demonstrated" description="Each requirement of your target role, compared with what your CV claims and what your assessments have actually shown." />;
  if (!target) {
    return (
      <>
        {header}
        <NoTargetState purpose="Skill gaps are measured against the requirements of a specific role." />
      </>
    );
  }
  const [matrix, pathway] = await Promise.all([getSkillMatrix(user.id, target.id), getPathwayView(user.id, target.id)]);
  const nextStageTitle = pathway.find((s) => s.status === "available")?.title ?? null;
  if (!matrix || matrix.rows.length === 0) {
    return (
      <>
        {header}
        <EmptyState
          icon={Radar}
          title="No requirements to analyse"
          description={`${target.title} has no skill or tool requirements recorded, so there is nothing to compare against. Review the role or choose a different one.`}
          action={
            <Button asChild>
              <Link href="/dashboard/targets">Open Target Roles</Link>
            </Button>
          }
        />
      </>
    );
  }

  const rows: GapRow[] = matrix.rows.map((r) => ({
    requirementId: r.requirementId,
    name: r.name,
    kind: r.kind,
    essential: r.essential,
    importance: r.importance,
    requiredProficiency: r.requiredProficiency,
    cvStatus: r.cvStatus,
    cvEvidence: r.cvEvidence,
    assessed: r.assessed,
    gap: r.gap === null ? null : Math.round(r.gap * 10) / 10,
    category: r.category,
    whyItMatters: r.whyItMatters,
    evidence: r.evidence.map((e) => ({ stageKey: e.stageKey, percent: e.percent, awarded: e.awarded, possible: e.possible, avgDifficulty: e.avgDifficulty, dateLabel: formatDate(e.at), attemptId: e.attemptId })),
    suggestedActivity: r.suggestedActivity,
    effortHours: r.effortHours,
    practiceTopic: r.practiceTopic,
  }));
  const assessed = rows.filter((r) => r.assessed !== null);
  const unassessed = rows.filter((r) => r.assessed === null);
  const radar: RadarDatum[] = assessed.map((r) => ({ name: r.name, short: truncate(r.name, 18), required: r.requiredProficiency, assessed: r.assessed as number }));
  const totalEffort = rows.reduce((s, r) => s + (r.effortHours ?? 0), 0);

  return (
    <>
      <PageHeader eyebrow="Skill gap analysis" title="Required versus demonstrated" description={`Each requirement of ${target.title}, compared with what your CV claims and what your assessments have actually shown.`} />

      {!matrix.hasMatch && (
        <Alert tone="warning" title="Your CV has not been compared with this role yet" className="mb-6" action={<Button asChild size="sm" variant="outline"><Link href="/dashboard/targets">Open Target Roles</Link></Button>}>
          The “Claimed in CV” column stays empty until you run the CV-to-role comparison.
        </Alert>
      )}
      {!matrix.hasEvidence && (
        <Alert tone="info" title="No assessment evidence yet" className="mb-6" action={<Button asChild size="sm"><Link href="/dashboard/assessments">Open assessments</Link></Button>}>
          Assessed proficiency and gaps appear after your first graded stage or practice set. Nothing is estimated from your CV alone.
        </Alert>
      )}

      <dl className="mb-6 grid grid-cols-2 gap-px overflow-hidden rounded-lg border border-border bg-border lg:grid-cols-4">
        {SUMMARY.map((s) => (
          <div key={s.key} className="bg-card p-5">
            <dt className="eyebrow">{CATEGORY_LABEL[s.key]}</dt>
            <dd className="tnum mt-1.5 font-serif text-3xl font-medium tracking-tight">{rows.filter((r) => r.category === s.key).length}</dd>
            <dd className="mt-1 text-xs text-muted-foreground">{s.hint}</dd>
          </div>
        ))}
      </dl>

      <Card className="mb-6">
        <CardHeader>
          <CardTitle>Proficiency profile</CardTitle>
          <CardDescription>Required against assessed proficiency for every competency that has assessment evidence. Hover or tap a point for the figures; use the buttons to show or hide a series.</CardDescription>
        </CardHeader>
        <CardContent>
          {radar.length >= 3 ? (
            <SkillRadarChart data={radar} />
          ) : (
            <p className="rounded-md border border-dashed border-border px-4 py-10 text-center text-sm text-muted-foreground">
              {radar.length === 0
                ? "The radar chart appears once competencies have been assessed. Nothing is plotted from CV claims."
                : `A radar chart needs at least three assessed competencies; ${radar.length} ${radar.length === 1 ? "has" : "have"} been assessed so far. The bars below show ${radar.length === 1 ? "it" : "them"}.`}
            </p>
          )}
          {unassessed.length > 0 && (
            <p className="mt-4 border-t border-border pt-4 text-sm text-muted-foreground">
              <span className="font-semibold text-foreground">Not plotted because {unassessed.length === 1 ? "it has" : "they have"} not been assessed yet:</span> {unassessed.map((r) => r.name).join(", ")}.
            </p>
          )}
          {totalEffort > 0 && (
            <p className="mt-2 text-sm text-muted-foreground">
              Estimated effort to close the measured gaps: <span className="tnum font-semibold text-foreground">about {totalEffort} hours</span>. This is a rule-of-thumb estimate, not a guarantee.
            </p>
          )}
        </CardContent>
      </Card>

      <SkillGapExplorer rows={rows} nextStageTitle={nextStageTitle} />
    </>
  );
}
