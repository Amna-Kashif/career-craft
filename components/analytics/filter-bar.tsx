"use client";
import { useTransition } from "react";
import { usePathname, useRouter } from "next/navigation";
import { Loader2, RotateCcw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input, Label, Select } from "@/components/ui/form";

export type AnalyticsFilterState = { range: "30" | "90" | "365" | "all" | "custom"; from: string; to: string; target: string; kind: "" | "stage" | "practice"; category: "" | "skill" | "tool" };

/** Filters live in the URL so a filtered view can be bookmarked, shared and exported consistently. */
export function AnalyticsFilterBar({ state, targets }: { state: AnalyticsFilterState; targets: { id: string; title: string }[] }) {
  const router = useRouter();
  const pathname = usePathname();
  const [pending, startTransition] = useTransition();

  const apply = (patch: Partial<AnalyticsFilterState>) => {
    const next = { ...state, ...patch };
    const qs = new URLSearchParams();
    if (next.range !== "all") qs.set("range", next.range);
    if (next.range === "custom") {
      if (next.from) qs.set("from", next.from);
      if (next.to) qs.set("to", next.to);
    }
    if (next.target) qs.set("target", next.target);
    if (next.kind) qs.set("kind", next.kind);
    if (next.category) qs.set("category", next.category);
    const query = qs.toString();
    startTransition(() => router.replace(query ? `${pathname}?${query}` : pathname, { scroll: false }));
  };

  const filtered = state.range !== "all" || state.target !== "" || state.kind !== "" || state.category !== "";

  return (
    <form role="search" aria-label="Analytics filters" onSubmit={(e) => e.preventDefault()} className="mb-6 rounded-lg border border-border bg-card p-4 sm:p-5" aria-busy={pending}>
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <div className="space-y-1.5">
          <Label htmlFor="f-range">Date range</Label>
          <Select id="f-range" value={state.range} onChange={(e) => apply({ range: e.target.value as AnalyticsFilterState["range"] })}>
            <option value="30">Last 30 days</option>
            <option value="90">Last 90 days</option>
            <option value="365">Last 12 months</option>
            <option value="all">All time</option>
            <option value="custom">Custom range</option>
          </Select>
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="f-target">Target role</Label>
          <Select id="f-target" value={state.target} onChange={(e) => apply({ target: e.target.value })}>
            <option value="">All target roles</option>
            {targets.map((t) => (
              <option key={t.id} value={t.id}>
                {t.title}
              </option>
            ))}
          </Select>
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="f-kind">Assessment type</Label>
          <Select id="f-kind" value={state.kind} onChange={(e) => apply({ kind: e.target.value as AnalyticsFilterState["kind"] })}>
            <option value="">Stage and practice</option>
            <option value="stage">Stage assessments</option>
            <option value="practice">Practice sets</option>
          </Select>
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="f-category">Skill category</Label>
          <Select id="f-category" value={state.category} onChange={(e) => apply({ category: e.target.value as AnalyticsFilterState["category"] })}>
            <option value="">Skills and tools</option>
            <option value="skill">Skills</option>
            <option value="tool">Tools</option>
          </Select>
        </div>
        {state.range === "custom" && (
          <>
            <div className="space-y-1.5">
              <Label htmlFor="f-from">From</Label>
              <Input id="f-from" type="date" value={state.from} max={state.to || undefined} onChange={(e) => apply({ from: e.target.value })} />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="f-to">To</Label>
              <Input id="f-to" type="date" value={state.to} min={state.from || undefined} onChange={(e) => apply({ to: e.target.value })} />
            </div>
          </>
        )}
      </div>
      <div className="mt-4 flex min-h-8 flex-wrap items-center justify-between gap-3">
        <p className="flex items-center gap-2 text-xs text-muted-foreground" role="status" aria-live="polite">
          {pending ? (
            <>
              <Loader2 className="size-3.5 animate-spin" aria-hidden /> Updating…
            </>
          ) : (
            "The skill category filter applies to the competency sections."
          )}
        </p>
        {filtered && (
          <Button variant="ghost" size="sm" onClick={() => startTransition(() => router.replace(pathname, { scroll: false }))}>
            <RotateCcw aria-hidden /> Reset filters
          </Button>
        )}
      </div>
    </form>
  );
}
