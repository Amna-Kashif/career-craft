"use client";
import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Play } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Checkbox, Field, Input, Select, Switch } from "@/components/ui/form";
import { cn } from "@/lib/utils";
import { startBankPracticeAction } from "@/lib/actions/assessments";

export type CatalogCategory = {
  slug: string;
  name: string;
  total: number;
  byLevel: Record<1 | 2 | 3, number>;
  subcategories: { slug: string; name: string; total: number; byLevel: Record<1 | 2 | 3, number> }[];
};

export type PracticeMode = "category" | "subcategory" | "random" | "weak";
export type PracticePreset = { mode: PracticeMode; categorySlug: string; subcategorySlug: string };

const MODES: { key: PracticeMode; label: string; hint: string }[] = [
  { key: "category", label: "By category", hint: "One subject area, all its topics." },
  { key: "subcategory", label: "By topic", hint: "A single topic inside a category." },
  { key: "random", label: "Mixed for my role", hint: "A blend chosen from your target role." },
  { key: "weak", label: "Weak areas", hint: "Topics where you scored below 70%." },
];
const LEVELS: { key: 1 | 2 | 3; label: string }[] = [
  { key: 1, label: "Beginner" },
  { key: 2, label: "Intermediate" },
  { key: 3, label: "Advanced" },
];
const PRESETS = [5, 10, 20, 30];

export function PracticeSetup({ catalog, preset }: { catalog: CatalogCategory[]; preset: PracticePreset }) {
  const router = useRouter();
  const [mode, setMode] = useState<PracticeMode>(preset.mode);
  const [categorySlug, setCategorySlug] = useState(preset.categorySlug || catalog[0]?.slug || "");
  const [subcategorySlug, setSubcategorySlug] = useState(preset.subcategorySlug);
  const [levels, setLevels] = useState<(1 | 2 | 3)[]>([]);
  const [count, setCount] = useState(10);
  const [timed, setTimed] = useState(false);
  const [loading, setLoading] = useState(false);

  const category = catalog.find((c) => c.slug === categorySlug) ?? catalog[0];
  const topics = category?.subcategories ?? [];
  const topic = topics.find((t) => t.slug === subcategorySlug) ?? topics[0];

  const available = useMemo(() => {
    const activeLevels = levels.length ? levels : ([1, 2, 3] as (1 | 2 | 3)[]);
    const sum = (by: Record<1 | 2 | 3, number>) => activeLevels.reduce((s, l) => s + by[l], 0);
    if (mode === "category") return category ? sum(category.byLevel) : 0;
    if (mode === "subcategory") return topic ? sum(topic.byLevel) : 0;
    if (mode === "random") return catalog.reduce((s, c) => s + sum(c.byLevel), 0);
    return null;
  }, [mode, category, topic, catalog, levels]);

  const countValid = Number.isInteger(count) && count >= 3 && count <= 40;

  async function start() {
    if (!countValid) return toast.error("Choose between 3 and 40 questions.");
    setLoading(true);
    try {
      const res = await startBankPracticeAction({
        mode,
        categorySlug: mode === "category" || mode === "subcategory" ? category?.slug : undefined,
        subcategorySlug: mode === "subcategory" ? topic?.slug : undefined,
        levels,
        count,
        timed,
      });
      if (res.ok) {
        if (res.data.note) toast.message(res.data.note);
        if (res.data.shortBy > 0) toast.message(`Only ${count - res.data.shortBy} questions were available for this selection, so your set is shorter than requested.`);
        router.push(`/assessments/${res.data.attemptId}`);
        return;
      }
      toast.error(res.error);
    } catch {
      toast.error("We could not reach the server. Check your connection and try again.");
    }
    setLoading(false);
  }

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        void start();
      }}
      className="space-y-6"
    >
      <fieldset>
        <legend className="mb-2 text-[13px] font-semibold">What do you want to practise?</legend>
        <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
          {MODES.map((m) => (
            <label
              key={m.key}
              className={cn("flex cursor-pointer flex-col gap-0.5 rounded-md border p-3 text-sm transition-colors focus-within:ring-2 focus-within:ring-ring", mode === m.key ? "border-primary bg-primary/5" : "border-input hover:bg-accent")}
            >
              <input type="radio" name="practice-mode" value={m.key} checked={mode === m.key} onChange={() => setMode(m.key)} className="sr-only" />
              <span className="font-semibold">{m.label}</span>
              <span className="text-xs text-muted-foreground">{m.hint}</span>
            </label>
          ))}
        </div>
      </fieldset>

      {(mode === "category" || mode === "subcategory") && (
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Category" htmlFor="practice-category">
            <Select
              id="practice-category"
              value={category?.slug ?? ""}
              onChange={(e) => {
                setCategorySlug(e.target.value);
                setSubcategorySlug("");
              }}
            >
              {catalog.map((c) => (
                <option key={c.slug} value={c.slug}>
                  {c.name}
                </option>
              ))}
            </Select>
          </Field>
          {mode === "subcategory" && (
            <Field label="Topic" htmlFor="practice-topic">
              <Select id="practice-topic" value={topic?.slug ?? ""} onChange={(e) => setSubcategorySlug(e.target.value)}>
                {topics.map((t) => (
                  <option key={t.slug} value={t.slug}>
                    {t.name}
                  </option>
                ))}
              </Select>
            </Field>
          )}
        </div>
      )}
      {mode === "random" && <p className="text-sm text-muted-foreground">Questions are drawn from the topics that match your target role&apos;s skills, with a few from related areas.</p>}
      {mode === "weak" && <p className="text-sm text-muted-foreground">Questions are drawn from the topics where your answered questions are below 70%. If you have no weak topics yet, you will get a mixed set for your role instead.</p>}

      <fieldset>
        <legend className="mb-2 text-[13px] font-semibold">Difficulty</legend>
        <div className="flex flex-wrap gap-x-6 gap-y-2">
          {LEVELS.map((l) => (
            <label key={l.key} className="flex items-center gap-2 text-sm">
              <Checkbox checked={levels.includes(l.key)} onChange={(e) => setLevels((cur) => (e.target.checked ? [...cur, l.key].sort() : cur.filter((x) => x !== l.key)))} />
              {l.label}
            </label>
          ))}
        </div>
        <p className="mt-2 text-xs text-muted-foreground">
          {levels.length === 0 ? "No level selected means all levels are included." : null}{" "}
          {available !== null ? (
            <span className="tnum font-semibold text-foreground" aria-live="polite">
              {available} question{available === 1 ? "" : "s"} in the bank for this selection.
            </span>
          ) : (
            "The number of questions depends on your weak topics when you start."
          )}
        </p>
      </fieldset>

      <div className="grid gap-6 sm:grid-cols-2">
        <Field label="Number of questions" htmlFor="practice-count" hint="Between 3 and 40." error={countValid ? undefined : "Enter a whole number from 3 to 40."}>
          <div className="flex flex-wrap items-center gap-2">
            <Input id="practice-count" type="number" inputMode="numeric" min={3} max={40} value={Number.isNaN(count) ? "" : count} onChange={(e) => setCount(e.target.value === "" ? NaN : Number(e.target.value))} className="w-24" />
            {PRESETS.map((p) => (
              <button
                key={p}
                type="button"
                aria-pressed={count === p}
                onClick={() => setCount(p)}
                className={cn("tnum h-9 rounded-md border px-3 text-xs font-semibold transition-colors", count === p ? "border-primary bg-primary text-primary-foreground" : "border-input text-muted-foreground hover:bg-accent hover:text-foreground")}
              >
                {p}
              </button>
            ))}
          </div>
        </Field>
        <div className="space-y-1.5">
          <div className="flex items-center justify-between gap-3">
            <span id="timed-label" className="text-[13px] font-semibold">
              Timed set
            </span>
            <Switch checked={timed} onCheckedChange={setTimed} label="Timed practice set" />
          </div>
          <p className="text-xs text-muted-foreground">{timed ? "A time limit is calculated from the questions in your set and the clock starts when you begin." : "Untimed: take as long as you need."}</p>
        </div>
      </div>

      <Button type="submit" loading={loading} disabled={!countValid || (available !== null && available === 0)}>
        <Play aria-hidden /> Start practice
      </Button>
    </form>
  );
}
