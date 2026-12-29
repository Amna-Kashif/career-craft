"use client";
import { Bar, BarChart, CartesianGrid, Cell, Line, LineChart, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { AXIS_LINE, AXIS_TICK, ChartFrame, ChartTip, GRID_PROPS, tipFor } from "./chart-kit";

/* ───────────── Assessment score history ───────────── */

export type ScorePoint = { id: string; label: string; short: string; score: number; stage: string; kind: "stage" | "practice"; passed: boolean; attemptNo: number };

const ScoreTip = tipFor<ScorePoint>((d) => (
  <ChartTip
    title={d.stage}
    rows={[
      { label: "Score", value: `${d.score}%`, color: d.kind === "practice" ? "var(--chart-2)" : "var(--chart-1)" },
      { label: "Attempt", value: `#${d.attemptNo}` },
      { label: "Outcome", value: d.kind === "practice" ? "Practice" : d.passed ? "Passed" : "Not passed" },
    ]}
    note={d.label}
  />
));

type DotProps = { cx?: number; cy?: number; payload?: ScorePoint };

function ScoreDot({ cx, cy, payload }: DotProps) {
  if (cx === undefined || cy === undefined || !payload) return null;
  const color = payload.kind === "practice" ? "var(--chart-2)" : "var(--chart-1)";
  // Stage attempts are filled circles (hollow when not passed); practice sets are diamonds, so colour is never the only cue.
  return payload.kind === "practice" ? (
    <rect x={cx - 3.5} y={cy - 3.5} width={7} height={7} transform={`rotate(45 ${cx} ${cy})`} fill={color} stroke="var(--card)" strokeWidth={1} />
  ) : (
    <circle cx={cx} cy={cy} r={4} fill={payload.passed ? color : "var(--card)"} stroke={color} strokeWidth={2} />
  );
}

export function ScoreHistoryChart({ points }: { points: ScorePoint[] }) {
  const best = Math.max(...points.map((p) => p.score));
  return (
    <div>
      <ChartFrame height={280} label={`Line chart of ${points.length} assessment scores in date order, from ${points[0].score}% to ${points[points.length - 1].score}%. Highest score ${best}%.`}>
        <ResponsiveContainer width="100%" height="100%">
          <LineChart data={points} margin={{ top: 8, right: 12, bottom: 0, left: -18 }}>
            <CartesianGrid {...GRID_PROPS} />
            <XAxis dataKey="id" tickFormatter={(id: string) => points.find((p) => p.id === id)?.short ?? ""} tick={AXIS_TICK} axisLine={AXIS_LINE} tickLine={false} minTickGap={28} />
            <YAxis domain={[0, 100]} ticks={[0, 25, 50, 75, 100]} tick={AXIS_TICK} axisLine={false} tickLine={false} unit="%" />
            <Tooltip content={ScoreTip} cursor={{ stroke: "var(--border)" }} />
            <Line type="linear" dataKey="score" stroke="var(--chart-4)" strokeWidth={1.5} dot={(p) => {
                const d = p as unknown as DotProps & { index?: number };
                return <ScoreDot key={d.payload?.id ?? d.index} cx={d.cx} cy={d.cy} payload={d.payload} />;
              }} activeDot={false} isAnimationActive={false} />
          </LineChart>
        </ResponsiveContainer>
      </ChartFrame>
      <ul className="mt-3 flex flex-wrap justify-center gap-x-5 gap-y-1 text-xs text-muted-foreground" aria-hidden>
        <li className="flex items-center gap-1.5">
          <span className="size-2.5 rounded-full" style={{ background: "var(--chart-1)" }} /> Stage, passed
        </li>
        <li className="flex items-center gap-1.5">
          <span className="size-2.5 rounded-full border-2" style={{ borderColor: "var(--chart-1)" }} /> Stage, not passed
        </li>
        <li className="flex items-center gap-1.5">
          <span className="size-2 rotate-45" style={{ background: "var(--chart-2)" }} /> Practice set
        </li>
      </ul>
    </div>
  );
}

/* ───────────── Performance by competency ───────────── */

export type CompetencyBar = { name: string; short: string; percent: number; attempts: number; change: number };

const CompetencyTip = tipFor<CompetencyBar>((d) => (
  <ChartTip
    title={d.name}
    rows={[
      { label: "Average", value: `${d.percent}%`, color: "var(--chart-1)" },
      { label: "Results", value: String(d.attempts) },
      { label: "First to latest", value: d.attempts > 1 ? `${d.change > 0 ? "+" : ""}${d.change} pts` : "—" },
    ]}
  />
));

export function CompetencyBarsChart({ data }: { data: CompetencyBar[] }) {
  return (
    <ChartFrame height={Math.max(160, data.length * 34 + 36)} label={`Horizontal bar chart of average score by competency: ${data.map((d) => `${d.name} ${d.percent}%`).join("; ")}.`}>
      <ResponsiveContainer width="100%" height="100%">
        <BarChart data={data} layout="vertical" margin={{ top: 0, right: 36, bottom: 0, left: 8 }} barCategoryGap={8}>
          <CartesianGrid stroke="var(--border)" strokeDasharray="3 3" horizontal={false} />
          <XAxis type="number" domain={[0, 100]} ticks={[0, 25, 50, 75, 100]} tick={AXIS_TICK} axisLine={AXIS_LINE} tickLine={false} unit="%" />
          <YAxis type="category" dataKey="short" width={132} tick={AXIS_TICK} axisLine={false} tickLine={false} interval={0} />
          <Tooltip content={CompetencyTip} cursor={{ fill: "var(--muted)", opacity: 0.6 }} />
          <ReferenceLine x={70} stroke="var(--muted-foreground)" strokeDasharray="4 4" />
          <Bar dataKey="percent" radius={[0, 3, 3, 0]} maxBarSize={18} isAnimationActive={false} label={{ position: "right", fill: "var(--muted-foreground)", fontSize: 11, formatter: (v: unknown) => `${v}%` }}>
            {data.map((d) => (
              <Cell key={d.name} fill={d.percent >= 70 ? "var(--chart-1)" : d.percent >= 50 ? "var(--chart-3)" : "var(--chart-2)"} />
            ))}
          </Bar>
        </BarChart>
      </ResponsiveContainer>
    </ChartFrame>
  );
}

/* ───────────── Difficulty progression ───────────── */

export type DifficultyPoint = { id: string; label: string; short: string; difficulty: number; stage: string; score: number };

const DifficultyTip = tipFor<DifficultyPoint>((d) => (
  <ChartTip
    title={d.stage}
    rows={[
      { label: "Difficulty target", value: `${d.difficulty} / 5`, color: "var(--chart-2)" },
      { label: "Score", value: `${d.score}%` },
    ]}
    note={d.label}
  />
));

export function DifficultyChart({ points }: { points: DifficultyPoint[] }) {
  return (
    <ChartFrame height={220} label={`Step chart of the difficulty target of each attempt in date order, from ${points[0].difficulty} to ${points[points.length - 1].difficulty} on a scale of 1 to 5.`}>
      <ResponsiveContainer width="100%" height="100%">
        <LineChart data={points} margin={{ top: 8, right: 12, bottom: 0, left: -28 }}>
          <CartesianGrid {...GRID_PROPS} />
          <XAxis dataKey="id" tickFormatter={(id: string) => points.find((p) => p.id === id)?.short ?? ""} tick={AXIS_TICK} axisLine={AXIS_LINE} tickLine={false} minTickGap={28} />
          <YAxis domain={[1, 5]} ticks={[1, 2, 3, 4, 5]} tick={AXIS_TICK} axisLine={false} tickLine={false} />
          <Tooltip content={DifficultyTip} cursor={{ stroke: "var(--border)" }} />
          <Line type="stepAfter" dataKey="difficulty" stroke="var(--chart-2)" strokeWidth={2} dot={{ r: 3, fill: "var(--card)", stroke: "var(--chart-2)", strokeWidth: 2 }} activeDot={{ r: 5 }} isAnimationActive={false} />
        </LineChart>
      </ResponsiveContainer>
    </ChartFrame>
  );
}
