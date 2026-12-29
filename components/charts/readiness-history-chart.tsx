"use client";
import { CartesianGrid, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { AXIS_LINE, AXIS_TICK, ChartFrame, ChartTip, GRID_PROPS, tipFor } from "./chart-kit";

export type ReadinessPoint = { id: string; label: string; short: string; score: number; final: boolean };

const Tip = tipFor<ReadinessPoint>((d) => <ChartTip title={d.label} rows={[{ label: d.final ? "Final readiness" : "Provisional readiness", value: `${d.score}%`, color: "var(--chart-1)" }]} note={d.final ? undefined : "Provisional: some components were still pending."} />);

/** Readiness after each graded attempt. Provisional and final snapshots share one line; the tooltip says which is which. */
export function ReadinessHistoryChart({ points, height = 260 }: { points: ReadinessPoint[]; height?: number }) {
  const first = points[0];
  const last = points[points.length - 1];
  return (
    <ChartFrame height={height} label={`Line chart of readiness score over time, from ${first.score}% on ${first.label} to ${last.score}% on ${last.label}, across ${points.length} snapshots.`}>
      <ResponsiveContainer width="100%" height="100%">
        <LineChart data={points} margin={{ top: 8, right: 12, bottom: 0, left: -18 }}>
          <CartesianGrid {...GRID_PROPS} />
          <XAxis dataKey="id" tickFormatter={(id: string) => points.find((p) => p.id === id)?.short ?? ""} tick={AXIS_TICK} axisLine={AXIS_LINE} tickLine={false} minTickGap={28} />
          <YAxis domain={[0, 100]} ticks={[0, 25, 50, 75, 100]} tick={AXIS_TICK} axisLine={false} tickLine={false} unit="%" />
          <Tooltip content={Tip} cursor={{ stroke: "var(--border)" }} />
          <Line type="monotone" dataKey="score" stroke="var(--chart-1)" strokeWidth={2} dot={{ r: 3, fill: "var(--card)", stroke: "var(--chart-1)", strokeWidth: 2 }} activeDot={{ r: 5 }} isAnimationActive={false} />
        </LineChart>
      </ResponsiveContainer>
    </ChartFrame>
  );
}
