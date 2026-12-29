"use client";
import { useId, useRef, useState } from "react";
import { motion, useReducedMotion } from "motion/react";
import { Check, Lock } from "lucide-react";
import { cn } from "@/lib/utils";

/* All values below are illustrative sample data for the public preview only. */
const SAMPLE = {
  role: "Financial Analyst",
  score: 74,
  classification: "Developing Readiness",
  components: [
    { label: "CV relevance", value: 81 },
    { label: "Foundation knowledge", value: 78 },
    { label: "Role-specific skills", value: 72 },
    { label: "Applied problem-solving", value: 66 },
    { label: "Interview readiness", value: 61 },
  ],
  skills: [
    { name: "Financial modelling", cv: "Stated", assessed: 82, status: "Verified" },
    { name: "Excel and spreadsheets", cv: "Stated", assessed: 88, status: "Verified" },
    { name: "Variance analysis", cv: "Stated", assessed: 58, status: "Gap" },
    { name: "Financial reporting", cv: "Partial", assessed: 71, status: "Developing" },
    { name: "SQL for analysis", cv: "Missing", assessed: 44, status: "Gap" },
  ],
  stages: [
    { n: "01", name: "CV and profile review", state: "passed", score: 81 },
    { n: "02", name: "Foundation assessment", state: "passed", score: 78 },
    { n: "03", name: "Role-specific skills", state: "passed", score: 72 },
    { n: "04", name: "Applied problem-solving", state: "current", score: null },
    { n: "05", name: "Interview readiness", state: "locked", score: null },
    { n: "06", name: "Final readiness assessment", state: "locked", score: null },
  ],
} as const;

const TABS = [
  { id: "readiness", label: "Readiness" },
  { id: "skills", label: "Skill analysis" },
  { id: "progress", label: "Assessment progress" },
] as const;
type TabId = (typeof TABS)[number]["id"];

export function ProductPreview() {
  const [tab, setTab] = useState<TabId>("readiness");
  const reduce = useReducedMotion();
  const uid = useId();
  const tabRefs = useRef<Record<string, HTMLButtonElement | null>>({});

  const onKeyDown = (e: React.KeyboardEvent) => {
    const i = TABS.findIndex((t) => t.id === tab);
    let next = i;
    if (e.key === "ArrowRight") next = (i + 1) % TABS.length;
    else if (e.key === "ArrowLeft") next = (i - 1 + TABS.length) % TABS.length;
    else if (e.key === "Home") next = 0;
    else if (e.key === "End") next = TABS.length - 1;
    else return;
    e.preventDefault();
    const id = TABS[next].id;
    setTab(id);
    tabRefs.current[id]?.focus();
  };

  return (
    <figure className="rounded-xl border border-border bg-card text-card-foreground shadow-lift">
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 border-b border-border px-5 py-3.5">
        <div className="min-w-0">
          <p className="eyebrow">Target role</p>
          <p className="truncate text-sm font-bold">{SAMPLE.role}</p>
        </div>
        <p className="rounded-sm border border-gold/40 bg-gold-soft px-2 py-1 text-[11px] font-bold tracking-[0.06em] text-gold uppercase">
          Sample data — demonstration only
        </p>
      </div>

      <div role="tablist" aria-label="Product preview" onKeyDown={onKeyDown} className="flex overflow-x-auto border-b border-border px-2">
        {TABS.map((t) => {
          const selected = t.id === tab;
          return (
            <button
              key={t.id}
              ref={(el) => {
                tabRefs.current[t.id] = el;
              }}
              type="button"
              role="tab"
              id={`${uid}-tab-${t.id}`}
              aria-selected={selected}
              aria-controls={`${uid}-panel-${t.id}`}
              tabIndex={selected ? 0 : -1}
              onClick={() => setTab(t.id)}
              className={cn(
                "-mb-px shrink-0 border-b-2 px-3 py-3 text-[13px] font-semibold whitespace-nowrap transition-colors",
                selected ? "border-primary text-foreground" : "border-transparent text-muted-foreground hover:text-foreground",
              )}
            >
              {t.label}
            </button>
          );
        })}
      </div>

      <motion.div
        key={tab}
        role="tabpanel"
        id={`${uid}-panel-${tab}`}
        aria-labelledby={`${uid}-tab-${tab}`}
        tabIndex={0}
        initial={reduce ? false : { opacity: 0, y: 6 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.28, ease: [0.22, 1, 0.36, 1] }}
        className="min-h-[348px] p-5 sm:p-6"
      >
        {tab === "readiness" && <ReadinessPanel />}
        {tab === "skills" && <SkillsPanel />}
        {tab === "progress" && <ProgressPanel />}
      </motion.div>

      <figcaption className="border-t border-border px-5 py-3 text-xs text-muted-foreground">
        An illustrative preview of the dashboard. Your own figures come only from your CV and your assessment answers.
      </figcaption>
    </figure>
  );
}

function ScoreRing({ value }: { value: number }) {
  const r = 52;
  const c = 2 * Math.PI * r;
  return (
    <div className="relative size-[132px] shrink-0">
      <svg viewBox="0 0 120 120" className="size-full -rotate-90" role="img" aria-label={`Sample readiness score ${value} out of 100`}>
        <circle cx="60" cy="60" r={r} fill="none" stroke="var(--muted)" strokeWidth="7" />
        <circle cx="60" cy="60" r={r} fill="none" stroke="var(--primary)" strokeWidth="7" strokeLinecap="round" strokeDasharray={c} strokeDashoffset={c * (1 - value / 100)} />
      </svg>
      <div className="absolute inset-0 grid place-items-center text-center" aria-hidden>
        <div>
          <p className="tnum font-serif text-[40px] leading-none font-medium tracking-tight">{value}</p>
          <p className="mt-1 text-[10px] font-bold tracking-[0.14em] text-muted-foreground uppercase">of 100</p>
        </div>
      </div>
    </div>
  );
}

function ReadinessPanel() {
  return (
    <div>
      <div className="flex flex-col items-start gap-5 sm:flex-row sm:items-center">
        <ScoreRing value={SAMPLE.score} />
        <div>
          <p className="eyebrow">Readiness score</p>
          <p className="mt-1.5 font-serif text-2xl leading-tight font-medium tracking-tight">{SAMPLE.classification}</p>
          <p className="mt-2 max-w-xs text-[13px] leading-relaxed text-muted-foreground">
            Strong CV fit and fundamentals. Applied problem-solving and interview practice are holding the score back.
          </p>
        </div>
      </div>
      <ul className="mt-6 space-y-3 border-t border-border pt-5">
        {SAMPLE.components.map((c) => (
          <li key={c.label} className="grid grid-cols-[1fr_auto] items-center gap-x-4 gap-y-1.5 sm:grid-cols-[11rem_1fr_auto]">
            <span className="text-[13px] font-medium">{c.label}</span>
            <span className="tnum text-[13px] font-bold sm:order-3">{c.value}</span>
            <span className="col-span-2 h-1.5 overflow-hidden rounded-full bg-muted sm:order-2 sm:col-span-1" aria-hidden>
              <span className="block h-full rounded-full bg-primary" style={{ width: `${c.value}%` }} />
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
}

const statusClass: Record<string, string> = {
  Verified: "border-success/25 bg-success/10 text-success",
  Developing: "border-warning/30 bg-warning/10 text-warning",
  Gap: "border-destructive/25 bg-destructive-soft text-destructive",
};

function SkillsPanel() {
  return (
    <div>
      <p className="eyebrow">Skill matrix</p>
      <p className="mt-1.5 text-[13px] leading-relaxed text-muted-foreground">What the CV claims, set against what the assessments demonstrated.</p>
      <div className="mt-4 overflow-x-auto">
        <table className="w-full min-w-[420px] border-collapse text-left text-[13px]">
          <thead>
            <tr className="border-b border-border text-[11px] tracking-[0.08em] text-muted-foreground uppercase">
              <th scope="col" className="py-2 pr-3 font-bold">
                Skill
              </th>
              <th scope="col" className="px-3 py-2 font-bold">
                On CV
              </th>
              <th scope="col" className="px-3 py-2 text-right font-bold">
                Assessed
              </th>
              <th scope="col" className="py-2 pl-3 text-right font-bold">
                Status
              </th>
            </tr>
          </thead>
          <tbody>
            {SAMPLE.skills.map((s) => (
              <tr key={s.name} className="border-b border-border last:border-0">
                <th scope="row" className="py-3 pr-3 font-semibold">
                  {s.name}
                </th>
                <td className="px-3 py-3 text-muted-foreground">{s.cv}</td>
                <td className="tnum px-3 py-3 text-right font-bold">{s.assessed}%</td>
                <td className="py-3 pl-3 text-right">
                  <span className={cn("inline-block rounded-sm border px-2 py-0.5 text-[11px] font-bold tracking-[0.06em] uppercase", statusClass[s.status])}>
                    {s.status}
                  </span>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

function ProgressPanel() {
  const passed = SAMPLE.stages.filter((s) => s.state === "passed").length;
  return (
    <div>
      <div className="flex items-baseline justify-between gap-4">
        <p className="eyebrow">Assessment pathway</p>
        <p className="tnum text-[13px] font-semibold text-muted-foreground">
          {passed} of {SAMPLE.stages.length} stages passed
        </p>
      </div>
      <ol className="mt-4">
        {SAMPLE.stages.map((s, i) => {
          const last = i === SAMPLE.stages.length - 1;
          return (
            <li key={s.n} className="relative flex gap-4 pb-4 last:pb-0">
              {!last && <span aria-hidden className={cn("absolute top-7 bottom-0 left-[13px] w-px", s.state === "passed" ? "bg-primary" : "bg-border")} />}
              <span
                aria-hidden
                className={cn(
                  "relative grid size-7 shrink-0 place-items-center rounded-full border text-[11px] font-bold",
                  s.state === "passed" && "border-primary bg-primary text-primary-foreground",
                  s.state === "current" && "border-gold bg-gold-soft text-gold",
                  s.state === "locked" && "border-border bg-muted text-muted-foreground",
                )}
              >
                {s.state === "passed" ? <Check className="size-3.5" /> : s.state === "locked" ? <Lock className="size-3" /> : s.n}
              </span>
              <div className="flex min-w-0 flex-1 items-baseline justify-between gap-3 pt-0.5">
                <p className={cn("truncate text-[13px] font-semibold", s.state === "locked" && "text-muted-foreground")}>
                  <span className="tnum mr-2 text-muted-foreground">{s.n}</span>
                  {s.name}
                </p>
                <p className="tnum shrink-0 text-[12px] font-bold">
                  {s.state === "passed" && <span>{s.score}%</span>}
                  {s.state === "current" && <span className="text-gold">In progress</span>}
                  {s.state === "locked" && <span className="font-medium text-muted-foreground">Locked</span>}
                </p>
              </div>
            </li>
          );
        })}
      </ol>
      <p className="mt-4 border-t border-border pt-3 text-xs text-muted-foreground">Each stage unlocks when the previous one is passed at 70% or above.</p>
    </div>
  );
}
