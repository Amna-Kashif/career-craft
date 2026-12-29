"use client";
import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Compass, Plus, RefreshCw } from "lucide-react";
import { JobProgress } from "@/components/job-progress";
import { Button } from "@/components/ui/button";
import { Alert, Badge, EmptyState } from "@/components/ui/card";
import { generateRecommendationsAction } from "@/lib/actions/studio";
import { addRoleTargetAction } from "@/lib/actions/targets";
import { formatDate } from "@/lib/utils";

export type RecommendationView = {
  roleSlug: string;
  roleId: string | null;
  title: string;
  industry: string | null;
  why: string;
  transferableSkills: string[];
  gaps: string[];
  preparationEffort: "low" | "moderate" | "substantial";
  estimatedWeeks: number;
  isTarget: boolean;
};

const EFFORT = { low: "Low preparation effort", moderate: "Moderate preparation effort", substantial: "Substantial preparation effort" } as const;

function Chips({ items }: { items: string[] }) {
  return (
    <ul className="flex flex-wrap gap-1.5">
      {items.map((s, i) => (
        <li key={i} className="rounded-sm border border-border bg-muted px-2 py-0.5 text-xs font-medium">
          {s}
        </li>
      ))}
    </ul>
  );
}

function RecommendationCard({ rec }: { rec: RecommendationView }) {
  const router = useRouter();
  const [adding, setAdding] = useState(false);
  const [jobId, setJobId] = useState<string | null>(null);
  const [added, setAdded] = useState(rec.isTarget);

  const add = async () => {
    if (!rec.roleId) return;
    setAdding(true);
    const res = await addRoleTargetAction(rec.roleId);
    setAdding(false);
    if (!res.ok) return void toast.error(res.error);
    setAdded(true);
    toast.success(`${rec.title} is now your active target role.`);
    if (res.data.jobId) setJobId(res.data.jobId);
    else router.refresh();
  };

  return (
    <li className="rounded-md border border-border p-5">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div className="min-w-0">
          <h3 className="font-serif text-xl font-medium tracking-tight">{rec.title}</h3>
          <div className="mt-1.5 flex flex-wrap items-center gap-2">
            {rec.industry && <Badge tone="outline">{rec.industry}</Badge>}
            <Badge tone={rec.preparationEffort === "low" ? "success" : rec.preparationEffort === "moderate" ? "neutral" : "warning"}>{EFFORT[rec.preparationEffort]}</Badge>
            <span className="tnum text-xs text-muted-foreground">about {rec.estimatedWeeks} week{rec.estimatedWeeks === 1 ? "" : "s"} of preparation (estimate)</span>
          </div>
        </div>
        <div className="shrink-0">
          {added ? (
            <Button asChild variant="outline" size="sm">
              <Link href="/dashboard/targets">In your target roles</Link>
            </Button>
          ) : rec.roleId ? (
            <Button size="sm" loading={adding} onClick={add}>
              {!adding && <Plus aria-hidden />} Add as target role
            </Button>
          ) : (
            <span className="text-xs text-muted-foreground">No longer in the role library</span>
          )}
        </div>
      </div>
      <p className="mt-4 text-sm">
        <span className="font-semibold">Why this role: </span>
        <span className="text-muted-foreground">{rec.why}</span>
      </p>
      <div className="mt-4 grid gap-4 sm:grid-cols-2">
        <div>
          <p className="eyebrow mb-2">Transferable skills</p>
          {rec.transferableSkills.length > 0 ? <Chips items={rec.transferableSkills} /> : <p className="text-sm text-muted-foreground">None identified.</p>}
        </div>
        <div>
          <p className="eyebrow mb-2">Gaps to close</p>
          {rec.gaps.length > 0 ? <Chips items={rec.gaps} /> : <p className="text-sm text-muted-foreground">None identified from your profile.</p>}
        </div>
      </div>
      {jobId && (
        <JobProgress
          jobId={jobId}
          label="Comparing your CV with the role"
          className="mt-4"
          onDone={(ok) => {
            if (ok) setJobId(null);
            router.refresh();
          }}
        />
      )}
    </li>
  );
}

export function Recommendations({ items, generatedAt, hasConfirmedProfile }: { items: RecommendationView[]; generatedAt: string | null; hasConfirmedProfile: boolean }) {
  const router = useRouter();
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const generate = async () => {
    setError(null);
    setLoading(true);
    const res = await generateRecommendationsAction();
    setLoading(false);
    if (!res.ok) return setError(res.error);
    toast.success("Recommendations updated.");
    router.refresh();
  };

  const button = (
    <Button variant={items.length > 0 ? "outline" : "primary"} loading={loading} onClick={generate}>
      {!loading && (items.length > 0 ? <RefreshCw aria-hidden /> : <Compass aria-hidden />)}
      {loading ? "Analysing your profile…" : items.length > 0 ? "Refresh recommendations" : "Generate recommendations"}
    </Button>
  );

  return (
    <div className="space-y-5">
      {error && (
        <Alert tone="danger" title="Recommendations could not be generated">
          {error}
        </Alert>
      )}
      {items.length === 0 ? (
        <EmptyState
          icon={Compass}
          title="No recommendations yet"
          description={hasConfirmedProfile ? "Generate role suggestions from your confirmed profile, interests and any assessment results. This takes up to half a minute." : "Recommendations are based on your real background, so they need a confirmed CV profile first. Upload a CV and confirm what was extracted."}
          action={
            hasConfirmedProfile ? (
              button
            ) : (
              <Button asChild>
                <Link href="/dashboard/cvs">Open My CVs</Link>
              </Button>
            )
          }
        />
      ) : (
        <>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <p className="text-sm text-muted-foreground">{generatedAt ? `Generated ${formatDate(generatedAt)}` : ""}</p>
            {button}
          </div>
          <ul className="space-y-4">
            {items.map((r) => (
              <RecommendationCard key={r.roleSlug} rec={r} />
            ))}
          </ul>
        </>
      )}
      <p className="text-sm text-muted-foreground">These are suggestions to explore, not verdicts. They are drawn from your profile and results so far, and a single low score is never a reason to abandon a goal you care about.</p>
    </div>
  );
}
