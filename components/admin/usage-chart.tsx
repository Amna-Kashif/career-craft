"use client";
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";

export type DailyUsage = { date: string; label: string; calls: number; errors: number; cost: number };

const axis = { fontSize: 11, fill: "var(--muted-foreground)" } as const;
const tooltipStyle = { background: "var(--card)", border: "1px solid var(--border)", borderRadius: 6, fontSize: 12, color: "var(--foreground)", boxShadow: "none" } as const;

const money = (n: number) => `$${n >= 10 ? n.toFixed(2) : n >= 0.1 ? n.toFixed(3) : n.toFixed(4)}`;

/** One measure per chart (calls or estimated cost) so each has its own honest axis. */
export function DailyUsageChart({ data, measure }: { data: DailyUsage[]; measure: "calls" | "cost" }) {
  const total = data.reduce((s, d) => s + d[measure], 0);
  const summary = measure === "calls" ? `${total} AI calls` : `${money(total)} estimated cost`;
  return (
    <div className="h-52 w-full" role="img" aria-label={`${summary} over the last ${data.length} days, shown per day.`}>
      <ResponsiveContainer width="100%" height="100%">
        <BarChart data={data} margin={{ top: 8, right: 8, bottom: 0, left: measure === "cost" ? 4 : -14 }}>
          <CartesianGrid stroke="var(--border)" strokeDasharray="2 4" vertical={false} />
          <XAxis dataKey="label" tick={axis} tickLine={false} axisLine={{ stroke: "var(--border)" }} minTickGap={28} />
          <YAxis allowDecimals={measure === "cost"} tick={axis} tickLine={false} axisLine={false} width={measure === "cost" ? 52 : 40} tickFormatter={(v: number) => (measure === "cost" ? `$${v}` : String(v))} />
          <Tooltip
            cursor={{ fill: "var(--muted)", opacity: 0.6 }}
            contentStyle={tooltipStyle}
            labelStyle={{ color: "var(--muted-foreground)" }}
            formatter={(value, _name, item) => {
              const row = item.payload as DailyUsage;
              return measure === "calls" ? [`${Number(value)} (${row.errors} failed)`, "Calls"] : [money(Number(value)), "Estimated cost"];
            }}
          />
          <Bar dataKey={measure} fill={measure === "calls" ? "var(--chart-1)" : "var(--chart-2)"} radius={[2, 2, 0, 0]} maxBarSize={18} isAnimationActive={false} />
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}
