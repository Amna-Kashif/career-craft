"use client";
import { useState } from "react";
import { PolarAngleAxis, PolarGrid, PolarRadiusAxis, Radar, RadarChart, ResponsiveContainer, Tooltip } from "recharts";
import { cn } from "@/lib/utils";
import { AXIS_TICK, ChartFrame, ChartTip, tipFor } from "./chart-kit";

export type RadarDatum = { name: string; short: string; required: number; assessed: number };

const Tip = tipFor<RadarDatum>((d) => (
  <ChartTip
    title={d.name}
    rows={[
      { label: "Assessed", value: `${d.assessed}%`, color: "var(--chart-1)" },
      { label: "Required", value: `${d.required}%`, color: "var(--chart-2)" },
      { label: "Gap", value: d.assessed >= d.required ? "None" : `${Math.round((d.required - d.assessed) * 10) / 10} pts` },
    ]}
  />
));

/** Required vs assessed proficiency. Only competencies with assessment evidence are plotted. */
export function SkillRadarChart({ data }: { data: RadarDatum[] }) {
  const [show, setShow] = useState({ required: true, assessed: true });
  const series = [
    { key: "assessed" as const, label: "Assessed proficiency", color: "var(--chart-1)" },
    { key: "required" as const, label: "Required proficiency", color: "var(--chart-2)" },
  ];
  return (
    <div>
      <ChartFrame height={360} label={`Radar chart comparing required and assessed proficiency for ${data.length} competencies: ${data.map((d) => `${d.name} assessed ${d.assessed}% of ${d.required}% required`).join("; ")}.`}>
        <ResponsiveContainer width="100%" height="100%">
          <RadarChart data={data} outerRadius="70%" margin={{ top: 8, right: 24, bottom: 8, left: 24 }}>
            <PolarGrid stroke="var(--border)" />
            <PolarAngleAxis dataKey="short" tick={AXIS_TICK} />
            <PolarRadiusAxis domain={[0, 100]} tickCount={5} angle={90} tick={{ ...AXIS_TICK, fontSize: 10 }} axisLine={false} />
            <Tooltip content={Tip} />
            {show.required && <Radar name="Required" dataKey="required" stroke="var(--chart-2)" strokeWidth={1.5} strokeDasharray="5 4" fill="var(--chart-2)" fillOpacity={0.08} isAnimationActive={false} />}
            {show.assessed && <Radar name="Assessed" dataKey="assessed" stroke="var(--chart-1)" strokeWidth={2} fill="var(--chart-1)" fillOpacity={0.22} dot={{ r: 3, fill: "var(--chart-1)" }} isAnimationActive={false} />}
          </RadarChart>
        </ResponsiveContainer>
      </ChartFrame>
      <div role="group" aria-label="Show or hide chart series" className="mt-2 flex flex-wrap justify-center gap-2">
        {series.map((s) => (
          <button
            key={s.key}
            type="button"
            aria-pressed={show[s.key]}
            onClick={() => setShow((v) => ({ ...v, [s.key]: !v[s.key] }))}
            className={cn("inline-flex h-8 items-center gap-2 rounded-md border px-3 text-xs font-semibold transition-colors", show[s.key] ? "border-input text-foreground" : "border-dashed border-input text-muted-foreground line-through")}
          >
            <span className="size-2.5 rounded-full" style={{ background: s.color, opacity: show[s.key] ? 1 : 0.35 }} aria-hidden />
            {s.label}
          </button>
        ))}
      </div>
    </div>
  );
}
