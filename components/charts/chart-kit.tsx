"use client";
import type { ReactNode } from "react";

/** Shared styling for every Recharts chart so they read as one system in light and dark themes. */
export const AXIS_TICK = { fill: "var(--muted-foreground)", fontSize: 11 } as const;
export const GRID_PROPS = { stroke: "var(--border)", strokeDasharray: "3 3", vertical: false } as const;
export const AXIS_LINE = { stroke: "var(--border)" } as const;

export type TipRow = { label: string; value: string; color?: string };

/** Tooltip body. Each chart maps its own datum to rows, so values are always formatted the same way as the page. */
export function ChartTip({ title, rows, note }: { title: string; rows: TipRow[]; note?: string }) {
  return (
    <div className="max-w-64 rounded-md border border-border bg-card px-3 py-2 text-xs shadow-lift">
      <p className="mb-1 font-bold text-foreground">{title}</p>
      <ul className="space-y-0.5">
        {rows.map((r) => (
          <li key={r.label} className="flex items-center justify-between gap-4 text-muted-foreground">
            <span className="flex items-center gap-1.5">
              {r.color && <span className="size-2 rounded-full" style={{ background: r.color }} aria-hidden />}
              {r.label}
            </span>
            <span className="tnum font-semibold text-foreground">{r.value}</span>
          </li>
        ))}
      </ul>
      {note && <p className="mt-1 text-muted-foreground">{note}</p>}
    </div>
  );
}

type RawTip = { active?: boolean; payload?: ReadonlyArray<{ payload?: unknown }> };

/** Adapts Recharts' tooltip props to a typed datum renderer. */
export function tipFor<T>(render: (datum: T) => ReactNode) {
  return function Tip(props: unknown) {
    const p = props as RawTip;
    const datum = p.active ? (p.payload?.[0]?.payload as T | undefined) : undefined;
    return datum ? <>{render(datum)}</> : null;
  };
}

export function ChartFrame({ label, height = 260, children, className }: { label: string; height?: number; children: ReactNode; className?: string }) {
  return (
    <div role="img" aria-label={label} className={className} style={{ height, width: "100%" }}>
      {children}
    </div>
  );
}
