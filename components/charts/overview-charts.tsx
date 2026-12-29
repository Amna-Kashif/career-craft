"use client";
import { Bar, BarChart, CartesianGrid, Line, LineChart, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";

const axis = { fontSize: 11, fill: "var(--muted-foreground)" } as const;
const tooltipStyle = {
  background: "var(--card)",
  border: "1px solid var(--border)",
  borderRadius: 6,
  fontSize: 12,
  color: "var(--foreground)",
  boxShadow: "none",
} as const;

export type TrendPoint = { label: string; score: number; stage: string; passed: boolean };

/** Scores of graded attempts for the active target role, oldest first. */
export function TrendChart({ data, passMark }: { data: TrendPoint[]; passMark?: number }) {
  return (
    <div className="h-56 w-full" role="img" aria-label={`Assessment scores over ${data.length} graded attempts. Latest score ${Math.round(data[data.length - 1]?.score ?? 0)} percent.`}>
      <ResponsiveContainer width="100%" height="100%">
        <LineChart data={data} margin={{ top: 8, right: 12, bottom: 0, left: -18 }}>
          <CartesianGrid stroke="var(--border)" strokeDasharray="2 4" vertical={false} />
          <XAxis dataKey="label" tick={axis} tickLine={false} axisLine={{ stroke: "var(--border)" }} minTickGap={24} />
          <YAxis domain={[0, 100]} ticks={[0, 25, 50, 75, 100]} tick={axis} tickLine={false} axisLine={false} />
          {passMark !== undefined && <ReferenceLine y={passMark} stroke="var(--chart-2)" strokeDasharray="4 4" />}
          <Tooltip
            cursor={{ stroke: "var(--border)" }}
            contentStyle={tooltipStyle}
            formatter={(value, _name, item) => [`${Number(value).toFixed(1)}%`, (item.payload as TrendPoint).stage]}
            labelStyle={{ color: "var(--muted-foreground)" }}
          />
          <Line type="monotone" dataKey="score" stroke="var(--chart-1)" strokeWidth={2} dot={{ r: 3, fill: "var(--card)", stroke: "var(--chart-1)", strokeWidth: 2 }} activeDot={{ r: 5 }} isAnimationActive={false} />
        </LineChart>
      </ResponsiveContainer>
    </div>
  );
}

export type WeeklyPoint = { label: string; minutes: number; tasks: number };

/** Minutes of completed roadmap tasks per week. */
export function WeeklyChart({ data }: { data: WeeklyPoint[] }) {
  const total = data.reduce((s, d) => s + d.minutes, 0);
  return (
    <div className="h-56 w-full" role="img" aria-label={`Learning minutes per week. ${total} minutes across ${data.length} weeks.`}>
      <ResponsiveContainer width="100%" height="100%">
        <BarChart data={data} margin={{ top: 8, right: 12, bottom: 0, left: -18 }}>
          <CartesianGrid stroke="var(--border)" strokeDasharray="2 4" vertical={false} />
          <XAxis dataKey="label" tick={axis} tickLine={false} axisLine={{ stroke: "var(--border)" }} />
          <YAxis allowDecimals={false} tick={axis} tickLine={false} axisLine={false} />
          <Tooltip
            cursor={{ fill: "var(--muted)" }}
            contentStyle={tooltipStyle}
            formatter={(value, _name, item) => [`${value} min · ${(item.payload as WeeklyPoint).tasks} task${(item.payload as WeeklyPoint).tasks === 1 ? "" : "s"}`, "Completed"]}
            labelFormatter={(l) => `Week of ${l}`}
            labelStyle={{ color: "var(--muted-foreground)" }}
          />
          <Bar dataKey="minutes" fill="var(--chart-3)" radius={[3, 3, 0, 0]} maxBarSize={36} isAnimationActive={false} />
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}
