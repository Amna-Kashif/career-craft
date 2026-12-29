"use client";
import { Fragment, useMemo, useState } from "react";
import Link from "next/link";
import { ChevronDown, Dumbbell } from "lucide-react";
import { CATEGORY_LABEL, CATEGORY_TONE, STAGE_LABEL, num, type MatrixCategoryKey } from "@/components/assessments/shared";
import { Badge, type BadgeTone } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

export type GapRow = {
  requirementId: string;
  name: string;
  kind: string;
  essential: boolean;
  importance: string;
  requiredProficiency: number;
  cvStatus: "matched" | "partial" | "missing" | "not_verifiable" | null;
  cvEvidence: string | null;
  assessed: number | null;
  gap: number | null;
  category: MatrixCategoryKey;
  whyItMatters: string;
  evidence: { stageKey: string; percent: number; awarded: number; possible: number; avgDifficulty: number; dateLabel: string; attemptId: string }[];
  suggestedActivity: string;
  effortHours: number | null;
  practiceTopic: { categorySlug: string; categoryName: string; subcategorySlug: string | null; subcategoryName: string | null } | null;
};

const CV_BADGE: Record<string, { label: string; tone: BadgeTone }> = {
  matched: { label: "Claimed", tone: "success" },
  partial: { label: "Partly claimed", tone: "warning" },
  missing: { label: "Not in CV", tone: "danger" },
  not_verifiable: { label: "Not verifiable", tone: "neutral" },
  none: { label: "Not compared", tone: "neutral" },
};

const BAR: Record<MatrixCategoryKey, string> = { strength: "bg-success", developing: "bg-warning", priority: "bg-destructive", not_assessed: "bg-muted" };
const ORDER: MatrixCategoryKey[] = ["priority", "developing", "not_assessed", "strength"];

export function SkillGapExplorer({ rows, nextStageTitle }: { rows: GapRow[]; nextStageTitle: string | null }) {
  const [filter, setFilter] = useState<"all" | MatrixCategoryKey>("all");
  const [essentialOnly, setEssentialOnly] = useState(false);
  const [open, setOpen] = useState<Set<string>>(() => new Set());

  const visible = useMemo(() => rows.filter((r) => (filter === "all" || r.category === filter) && (!essentialOnly || r.essential)), [rows, filter, essentialOnly]);
  const toggle = (id: string) =>
    setOpen((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });

  return (
    <div className="space-y-6">
      {/* Filter */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div role="group" aria-label="Filter by category" className="flex flex-wrap gap-1.5">
          {(["all", ...ORDER] as const).map((k) => {
            const count = k === "all" ? rows.length : rows.filter((r) => r.category === k).length;
            return (
              <button
                key={k}
                type="button"
                aria-pressed={filter === k}
                onClick={() => setFilter(k)}
                className={cn("tnum h-8 rounded-md border px-3 text-xs font-semibold transition-colors", filter === k ? "border-primary bg-primary text-primary-foreground" : "border-input text-muted-foreground hover:bg-accent hover:text-foreground")}
              >
                {k === "all" ? "All" : CATEGORY_LABEL[k]} ({count})
              </button>
            );
          })}
        </div>
        <label className="inline-flex cursor-pointer items-center gap-2 text-sm font-semibold">
          <input type="checkbox" checked={essentialOnly} onChange={(e) => setEssentialOnly(e.target.checked)} className="size-4 accent-[var(--primary)]" />
          Essential skills only
        </label>
      </div>
      <p className="sr-only" role="status" aria-live="polite">
        Showing {visible.length} of {rows.length} requirements.
      </p>

      {/* Bars */}
      <section aria-labelledby="bars-heading" className="rounded-lg border border-border bg-card p-5 shadow-soft sm:p-6">
        <h2 id="bars-heading" className="text-[15px] font-bold tracking-tight">
          Assessed against required
        </h2>
        <p className="mt-1 mb-5 text-sm text-muted-foreground">The bar is your assessed proficiency; the vertical marker is the level the role requires.</p>
        {visible.length === 0 ? (
          <p className="rounded-md border border-dashed border-border px-4 py-8 text-center text-sm text-muted-foreground">No requirements match this filter.</p>
        ) : (
          <ul className="space-y-4">
            {visible.map((r) => (
              <li key={r.requirementId} className="grid gap-x-4 gap-y-1.5 sm:grid-cols-[minmax(0,14rem)_minmax(0,1fr)_7.5rem] sm:items-center">
                <span className="min-w-0 truncate text-sm font-semibold" title={r.name}>
                  {r.name}
                  {r.essential && <span className="ml-1.5 text-xs font-bold text-gold">Essential</span>}
                </span>
                <div
                  role="img"
                  aria-label={r.assessed === null ? `${r.name}: not yet assessed, ${r.requiredProficiency}% required` : `${r.name}: assessed ${num(r.assessed)}%, ${r.requiredProficiency}% required`}
                  className={cn("relative h-2.5 rounded-full bg-muted", r.assessed === null && "border border-dashed border-input bg-transparent")}
                >
                  {r.assessed !== null && <div className={cn("h-full rounded-full", BAR[r.category])} style={{ width: `${Math.max(1, Math.min(100, r.assessed))}%` }} />}
                  <span className="absolute -top-1.5 h-5 w-0.5 bg-foreground" style={{ left: `${r.requiredProficiency}%` }} />
                </div>
                <span className="tnum text-xs text-muted-foreground sm:text-right">{r.assessed === null ? "Not yet assessed" : `${num(r.assessed)}% of ${r.requiredProficiency}%`}</span>
              </li>
            ))}
          </ul>
        )}
      </section>

      {/* Matrix */}
      <section aria-labelledby="matrix-heading" className="rounded-lg border border-border bg-card shadow-soft">
        <div className="p-5 pb-3 sm:p-6 sm:pb-3">
          <h2 id="matrix-heading" className="text-[15px] font-bold tracking-tight">
            Skill matrix
          </h2>
          <p className="mt-1 text-sm text-muted-foreground">What your CV claims next to what your assessments have demonstrated. Open a row for the evidence and a recommended next step.</p>
        </div>
        {visible.length === 0 ? (
          <p className="mx-5 mb-6 rounded-md border border-dashed border-border px-4 py-8 text-center text-sm text-muted-foreground sm:mx-6">No requirements match this filter.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[920px] text-left text-sm">
              <caption className="sr-only">Skill matrix: CV claims compared with assessed proficiency for each role requirement</caption>
              <thead>
                <tr className="border-y border-border bg-muted/40">
                  {["Requirement", "Essential", "Claimed in CV", "Demonstrated in assessments", "Required", "Assessed", "Remaining gap", "Category"].map((h, i) => (
                    <th key={h} scope="col" className={cn("eyebrow px-3 py-2.5 font-bold first:pl-5 last:pr-5 sm:first:pl-6 sm:last:pr-6", i >= 4 && i <= 6 && "text-right")}>
                      {h}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {visible.map((r) => {
                  const isOpen = open.has(r.requirementId);
                  const cv = CV_BADGE[r.cvStatus ?? "none"];
                  const panelId = `gap-detail-${r.requirementId}`;
                  return (
                    <Fragment key={r.requirementId}>
                      <tr className={cn("border-b border-border", isOpen && "border-b-0 bg-accent/40")}>
                        <th scope="row" className="px-3 py-3 pl-5 font-semibold sm:pl-6">
                          <button type="button" onClick={() => toggle(r.requirementId)} aria-expanded={isOpen} aria-controls={panelId} className="inline-flex items-center gap-2 rounded-sm text-left hover:text-primary">
                            <ChevronDown className={cn("size-4 shrink-0 text-muted-foreground transition-transform", isOpen && "rotate-180")} aria-hidden />
                            <span>{r.name}</span>
                          </button>
                          <span className="mt-0.5 block pl-6 text-xs font-normal text-muted-foreground">{r.kind === "tool" ? "Tool" : "Skill"}</span>
                        </th>
                        <td className="px-3 py-3">{r.essential ? <Badge tone="gold">Essential</Badge> : <span className="text-muted-foreground capitalize">{r.importance || "Optional"}</span>}</td>
                        <td className="px-3 py-3">
                          <Badge tone={cv.tone}>{cv.label}</Badge>
                        </td>
                        <td className="px-3 py-3">
                          {r.assessed === null ? (
                            <span className="text-muted-foreground">No evidence yet</span>
                          ) : (
                            <span>
                              {r.category === "strength" ? "Yes" : "Partly"}
                              <span className="tnum text-muted-foreground">
                                {" "}
                                · {r.evidence.length} result{r.evidence.length === 1 ? "" : "s"}
                              </span>
                            </span>
                          )}
                        </td>
                        <td className="tnum px-3 py-3 text-right">{r.requiredProficiency}%</td>
                        <td className="tnum px-3 py-3 text-right font-semibold">{r.assessed === null ? <span className="font-normal text-muted-foreground">—</span> : `${num(r.assessed)}%`}</td>
                        <td className="tnum px-3 py-3 text-right">{r.gap === null ? <span className="text-muted-foreground">—</span> : r.gap === 0 ? "None" : `${num(r.gap)} pts`}</td>
                        <td className="px-3 py-3 pr-5 sm:pr-6">
                          <Badge tone={CATEGORY_TONE[r.category]}>{CATEGORY_LABEL[r.category]}</Badge>
                        </td>
                      </tr>
                      {isOpen && (
                        <tr className="border-b border-border bg-accent/40">
                          <td colSpan={8} id={panelId} className="px-5 pt-1 pb-6 sm:px-6">
                            <GapDetail r={r} nextStageTitle={nextStageTitle} />
                          </td>
                        </tr>
                      )}
                    </Fragment>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}

function GapDetail({ r, nextStageTitle }: { r: GapRow; nextStageTitle: string | null }) {
  return (
    <div className="grid gap-6 rounded-md border border-border bg-card p-5 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.2fr)]">
      <div className="space-y-5">
        <div>
          <h3 className="eyebrow mb-1.5">Why this skill matters</h3>
          <p className="text-sm leading-relaxed">{r.whyItMatters}</p>
        </div>
        <div>
          <h3 className="eyebrow mb-1.5">What your CV shows</h3>
          <p className="text-sm leading-relaxed text-muted-foreground">
            {r.cvStatus === null ? (
              <>
                Your CV has not been compared with this role yet. <Link href="/dashboard/targets" className="font-semibold text-primary underline">Run the comparison in Target Roles</Link>.
              </>
            ) : (
              r.cvEvidence || (r.cvStatus === "missing" ? "No mention of this was found in your confirmed CV profile." : "No specific evidence was recorded.")
            )}
          </p>
        </div>
        <div>
          <h3 className="eyebrow mb-1.5">Suggested learning activity</h3>
          <p className="text-sm leading-relaxed">{r.suggestedActivity}</p>
        </div>
        <dl className="grid grid-cols-2 gap-px overflow-hidden rounded-md border border-border bg-border text-sm">
          <div className="bg-card p-3">
            <dt className="eyebrow">Estimated effort</dt>
            <dd className="tnum mt-1 font-semibold">{r.effortHours === null ? "Unknown until assessed" : r.effortHours === 0 ? "None needed" : `About ${r.effortHours} h`}</dd>
          </div>
          <div className="bg-card p-3">
            <dt className="eyebrow">Remaining gap</dt>
            <dd className="tnum mt-1 font-semibold">{r.gap === null ? "Not yet measured" : r.gap === 0 ? "None" : `${num(r.gap)} points`}</dd>
          </div>
        </dl>
        {r.effortHours !== null && r.effortHours > 0 && <p className="text-xs text-muted-foreground">Effort is an estimate from a simple rule of thumb (roughly 1.5 focused hours per 5 points of gap, minimum 2 hours), not a measured figure.</p>}
        <dl className="grid grid-cols-2 gap-px overflow-hidden rounded-md border border-border bg-border text-sm">
          <div className="bg-card p-3">
            <dt className="eyebrow">Required proficiency</dt>
            <dd className="tnum mt-1 font-semibold">{r.requiredProficiency}%</dd>
          </div>
          <div className="bg-card p-3">
            <dt className="eyebrow">Currently demonstrated</dt>
            <dd className="tnum mt-1 font-semibold">{r.assessed === null ? "Not assessed" : `${num(r.assessed)}%`}</dd>
          </div>
        </dl>
        <div>
          <h3 className="eyebrow mb-1.5">Suggested practice category</h3>
          {r.practiceTopic ? (
            <>
              <p className="mb-2 text-sm">
                {r.practiceTopic.categoryName}
                {r.practiceTopic.subcategoryName ? <span className="text-muted-foreground"> · {r.practiceTopic.subcategoryName}</span> : null}
              </p>
              <Button asChild size="sm" variant={r.category === "strength" ? "outline" : "primary"}>
                <Link href={`/dashboard/practice?competency=${encodeURIComponent(r.name)}`}>
                  <Dumbbell aria-hidden /> Practise {r.name}
                </Link>
              </Button>
            </>
          ) : (
            <p className="text-sm leading-relaxed text-muted-foreground">The question bank does not cover this skill yet, so it can only be demonstrated through other evidence, such as the written and applied stages or your interview practice.</p>
          )}
        </div>
        <div>
          <h3 className="eyebrow mb-1.5">Recommended next assessment</h3>
          {nextStageTitle ? (
            <p className="text-sm">
              {nextStageTitle}{" "}
              <Link href="/dashboard/assessments" className="font-semibold text-primary underline underline-offset-4">
                Open pathway
              </Link>
            </p>
          ) : (
            <p className="text-sm text-muted-foreground">No stage is available right now. Open your pathway to see what is next.</p>
          )}
        </div>
      </div>

      <div>
        <h3 className="eyebrow mb-2">Evidence from assessment results</h3>
        {r.evidence.length === 0 ? (
          <p className="rounded-md border border-dashed border-border px-4 py-6 text-sm text-muted-foreground">No assessment has tested this yet. A stage attempt or a practice set that covers it will add evidence here.</p>
        ) : (
          <>
            <div className="overflow-x-auto">
              <table className="w-full min-w-[420px] text-left text-sm">
                <caption className="sr-only">Assessment evidence for {r.name}</caption>
                <thead>
                  <tr className="border-b border-border">
                    {["Source", "Score", "Marks", "Difficulty", "Date", ""].map((h, i) => (
                      <th key={i} scope="col" className="eyebrow py-2 pr-3 font-bold">
                        {h || <span className="sr-only">Link</span>}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {r.evidence.map((e, i) => (
                    <tr key={`${e.attemptId}-${i}`} className="border-b border-border last:border-0">
                      <th scope="row" className="py-2.5 pr-3 font-medium">
                        {STAGE_LABEL[e.stageKey] ?? e.stageKey}
                      </th>
                      <td className="tnum py-2.5 pr-3 font-semibold">{num(e.percent)}%</td>
                      <td className="tnum py-2.5 pr-3 text-muted-foreground">
                        {num(e.awarded)} / {num(e.possible)}
                      </td>
                      <td className="tnum py-2.5 pr-3 text-muted-foreground">{num(e.avgDifficulty)} / 5</td>
                      <td className="tnum py-2.5 pr-3 whitespace-nowrap text-muted-foreground">{e.dateLabel}</td>
                      <td className="py-2.5 text-right">
                        <Link href={`/assessments/${e.attemptId}/results`} className="font-semibold whitespace-nowrap text-primary underline underline-offset-4">
                          View results
                        </Link>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <p className="mt-3 text-xs text-muted-foreground">Assessed proficiency is total marks earned divided by total marks available across these results (up to the three most recent).</p>
          </>
        )}
      </div>
    </div>
  );
}
