"use client";
import { useId, useState } from "react";
import { ArrowDownRight, ArrowUpRight, Minus } from "lucide-react";
import { Field, Select } from "@/components/ui/form";
import { cn } from "@/lib/utils";

export type ComparableAnalysis = {
  id: string;
  label: string;
  scores: { quality: number; ats: number; relevance: number; experience: number; education: number };
};

const METRICS: { key: keyof ComparableAnalysis["scores"]; label: string }[] = [
  { key: "quality", label: "CV quality" },
  { key: "ats", label: "ATS compatibility (estimate)" },
  { key: "relevance", label: "Role relevance" },
  { key: "experience", label: "Experience relevance" },
  { key: "education", label: "Education relevance" },
];

/** Side-by-side comparison of two stored analysis reports. `analyses` is newest first. */
export function CompareAnalyses({ analyses }: { analyses: ComparableAnalysis[] }) {
  const uid = useId();
  const [aId, setA] = useState(analyses[1]?.id ?? analyses[0]?.id ?? "");
  const [bId, setB] = useState(analyses[0]?.id ?? "");
  const a = analyses.find((x) => x.id === aId);
  const b = analyses.find((x) => x.id === bId);
  if (!a || !b) return null;

  return (
    <div className="space-y-5">
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Baseline" htmlFor={`${uid}-a`}>
          <Select id={`${uid}-a`} value={aId} onChange={(e) => setA(e.target.value)}>
            {analyses.map((x) => (
              <option key={x.id} value={x.id}>
                {x.label}
              </option>
            ))}
          </Select>
        </Field>
        <Field label="Compare with" htmlFor={`${uid}-b`}>
          <Select id={`${uid}-b`} value={bId} onChange={(e) => setB(e.target.value)}>
            {analyses.map((x) => (
              <option key={x.id} value={x.id}>
                {x.label}
              </option>
            ))}
          </Select>
        </Field>
      </div>

      {aId === bId ? (
        <p className="text-sm text-muted-foreground">Choose two different reports to see what changed.</p>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full min-w-[420px] text-sm">
            <caption className="sr-only">Score comparison between the two selected analysis reports</caption>
            <thead>
              <tr className="border-b border-border text-left">
                <th scope="col" className="eyebrow py-2.5 pr-3 font-bold">
                  Measure
                </th>
                <th scope="col" className="eyebrow px-3 py-2.5 text-right font-bold">
                  Baseline
                </th>
                <th scope="col" className="eyebrow px-3 py-2.5 text-right font-bold">
                  Compared
                </th>
                <th scope="col" className="eyebrow py-2.5 pl-3 text-right font-bold">
                  Change
                </th>
              </tr>
            </thead>
            <tbody className="tnum divide-y divide-border">
              {METRICS.map((m) => {
                const d = Math.round((b.scores[m.key] - a.scores[m.key]) * 10) / 10;
                const Icon = d > 0 ? ArrowUpRight : d < 0 ? ArrowDownRight : Minus;
                return (
                  <tr key={m.key}>
                    <th scope="row" className="py-3 pr-3 text-left font-semibold">
                      {m.label}
                    </th>
                    <td className="px-3 py-3 text-right text-muted-foreground">{Math.round(a.scores[m.key])}</td>
                    <td className="px-3 py-3 text-right font-semibold">{Math.round(b.scores[m.key])}</td>
                    <td className={cn("py-3 pl-3 text-right font-semibold", d > 0 ? "text-success" : d < 0 ? "text-destructive" : "text-muted-foreground")}>
                      <span className="inline-flex items-center justify-end gap-1">
                        <Icon className="size-3.5" aria-hidden />
                        {d > 0 ? "+" : ""}
                        {d === 0 ? "0" : d}
                        <span className="sr-only">{d > 0 ? " higher" : d < 0 ? " lower" : " no change"}</span>
                      </span>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
          <p className="mt-3 text-xs text-muted-foreground">Each report is a separate AI assessment of the document. Differences of a few points can come from the assessment itself rather than from your edits, and role relevance is only comparable when both reports were made against the same target role.</p>
        </div>
      )}
    </div>
  );
}
