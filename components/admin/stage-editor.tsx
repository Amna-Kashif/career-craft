"use client";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { toast } from "sonner";
import { Alert, Badge } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Field, Input, Textarea } from "@/components/ui/form";
import { updateStageAction } from "@/lib/actions/admin";
import { QUESTION_TYPE_LABEL, questionTypes, type QuestionType } from "@/lib/ai/schemas";
import { cn } from "@/lib/utils";

export type StageRow = {
  id: string;
  key: string;
  position: number;
  title: string;
  description: string;
  objectives: string[];
  passingScore: number;
  minEssentialScore: number;
  questionCount: number;
  timeLimitMinutes: number | null;
  baseDifficulty: number;
  questionMix: Partial<Record<QuestionType, number>>;
};

type FormState = {
  title: string;
  description: string;
  objectives: string;
  passingScore: string;
  minEssentialScore: string;
  questionCount: string;
  timeLimitMinutes: string;
  baseDifficulty: string;
  mix: Record<QuestionType, string>;
};

const toForm = (s: StageRow): FormState => ({
  title: s.title,
  description: s.description,
  objectives: s.objectives.join("\n"),
  passingScore: String(s.passingScore),
  minEssentialScore: String(s.minEssentialScore),
  questionCount: String(s.questionCount),
  timeLimitMinutes: s.timeLimitMinutes === null ? "" : String(s.timeLimitMinutes),
  baseDifficulty: String(s.baseDifficulty),
  mix: Object.fromEntries(questionTypes.map((t) => [t, String(s.questionMix[t] ?? 0)])) as Record<QuestionType, string>,
});

function intIn(value: string, min: number, max: number, label: string): string | undefined {
  const n = Number(value);
  return value.trim() === "" || !Number.isInteger(n) || n < min || n > max ? `${label} must be a whole number from ${min} to ${max}.` : undefined;
}

export function StageEditor({ stage }: { stage: StageRow }) {
  const router = useRouter();
  const [form, setForm] = useState<FormState>(() => toForm(stage));
  const [saved, setSaved] = useState<FormState>(() => toForm(stage));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const textOnly = stage.key === "profile_review";
  const set = (patch: Partial<FormState>) => setForm((f) => ({ ...f, ...patch }));

  const objectives = form.objectives
    .split("\n")
    .map((o) => o.trim())
    .filter(Boolean);
  const mixTotal = questionTypes.reduce((sum, t) => sum + (Number(form.mix[t]) || 0), 0);

  const errors = {
    title: form.title.trim().length < 3 ? "Enter a title of at least 3 characters." : undefined,
    description: form.description.trim().length < 1 ? "Enter a description." : undefined,
    objectives: objectives.length > 10 ? "Use at most 10 objectives." : objectives.some((o) => o.length > 240) ? "Keep each objective under 240 characters." : undefined,
    passingScore: textOnly ? undefined : intIn(form.passingScore, 1, 100, "Passing score"),
    minEssentialScore: textOnly ? undefined : intIn(form.minEssentialScore, 0, 100, "Minimum essential-skill score"),
    questionCount: textOnly ? undefined : intIn(form.questionCount, 3, 30, "Question count"),
    timeLimitMinutes: textOnly || form.timeLimitMinutes.trim() === "" ? undefined : intIn(form.timeLimitMinutes, 5, 240, "Time limit"),
    baseDifficulty: textOnly ? undefined : intIn(form.baseDifficulty, 1, 5, "Base difficulty"),
    mix: textOnly
      ? undefined
      : questionTypes.some((t) => intIn(form.mix[t], 0, 30, "Each count") !== undefined)
        ? "Each question type needs a whole number from 0 to 30."
        : mixTotal !== Number(form.questionCount)
          ? `The mix adds up to ${mixTotal}; it must equal the question count (${form.questionCount || "—"}).`
          : undefined,
  };
  const invalid = Object.values(errors).some(Boolean);
  const dirty = JSON.stringify(form) !== JSON.stringify(saved);

  const save = async () => {
    if (invalid) return;
    setBusy(true);
    setError(null);
    try {
      const res = await updateStageAction(stage.id, {
        title: form.title,
        description: form.description,
        objectives,
        passingScore: textOnly ? stage.passingScore : Number(form.passingScore),
        minEssentialScore: textOnly ? stage.minEssentialScore : Number(form.minEssentialScore),
        questionCount: textOnly ? Math.max(3, stage.questionCount) : Number(form.questionCount),
        timeLimitMinutes: textOnly || form.timeLimitMinutes.trim() === "" ? null : Number(form.timeLimitMinutes),
        baseDifficulty: textOnly ? stage.baseDifficulty : Number(form.baseDifficulty),
        questionMix: textOnly ? {} : Object.fromEntries(questionTypes.map((t) => [t, Number(form.mix[t]) || 0])),
      });
      if (!res.ok) {
        setError(res.error);
        return;
      }
      setSaved(form);
      toast.success(`${form.title.trim()} saved.`);
      router.refresh();
    } catch {
      setError("The request did not reach the server. Check your connection and try again.");
    } finally {
      setBusy(false);
    }
  };

  const id = (name: string) => `stage-${stage.key}-${name}`;

  return (
    <form
      className="rounded-lg border border-border bg-card shadow-soft"
      onSubmit={(e) => {
        e.preventDefault();
        save();
      }}
      noValidate
    >
      <div className="flex flex-wrap items-center gap-3 border-b border-border px-5 py-4">
        <span className="tnum grid size-8 place-items-center rounded-md border border-border bg-muted font-serif text-sm font-medium">{stage.position}</span>
        <div className="min-w-0 flex-1">
          <h2 className="truncate font-serif text-xl font-medium tracking-tight">{saved.title}</h2>
          <p className="font-mono text-xs text-muted-foreground">{stage.key}</p>
        </div>
        {textOnly && <Badge>No questions</Badge>}
        {dirty && <Badge tone="warning">Unsaved changes</Badge>}
      </div>

      <div className="grid gap-5 p-5 lg:grid-cols-2">
        <div className="space-y-4">
          <Field label="Title" htmlFor={id("title")} error={errors.title}>
            <Input id={id("title")} value={form.title} maxLength={120} onChange={(e) => set({ title: e.target.value })} aria-invalid={errors.title ? true : undefined} />
          </Field>
          <Field label="Description" htmlFor={id("description")} error={errors.description}>
            <Textarea id={id("description")} value={form.description} maxLength={800} rows={3} onChange={(e) => set({ description: e.target.value })} aria-invalid={errors.description ? true : undefined} />
          </Field>
          <Field label="Objectives" htmlFor={id("objectives")} hint={`One per line · ${objectives.length} of 10`} error={errors.objectives}>
            <Textarea id={id("objectives")} value={form.objectives} rows={5} onChange={(e) => set({ objectives: e.target.value })} aria-invalid={errors.objectives ? true : undefined} />
          </Field>
        </div>

        {textOnly ? (
          <Alert className="self-start">Profile review is completed by confirming a CV profile and choosing a target role. It has no questions, score or time limit, so only its text can be edited.</Alert>
        ) : (
          <div className="space-y-4">
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="Passing score (%)" htmlFor={id("pass")} error={errors.passingScore} hint="Default 70">
                <Input id={id("pass")} type="number" inputMode="numeric" min={1} max={100} value={form.passingScore} onChange={(e) => set({ passingScore: e.target.value })} aria-invalid={errors.passingScore ? true : undefined} />
              </Field>
              <Field label="Minimum essential-skill score (%)" htmlFor={id("essential")} error={errors.minEssentialScore} hint="Each essential skill must reach this">
                <Input id={id("essential")} type="number" inputMode="numeric" min={0} max={100} value={form.minEssentialScore} onChange={(e) => set({ minEssentialScore: e.target.value })} aria-invalid={errors.minEssentialScore ? true : undefined} />
              </Field>
              <Field label="Question count" htmlFor={id("count")} error={errors.questionCount} hint="3–30">
                <Input id={id("count")} type="number" inputMode="numeric" min={3} max={30} value={form.questionCount} onChange={(e) => set({ questionCount: e.target.value })} aria-invalid={errors.questionCount ? true : undefined} />
              </Field>
              <Field label="Time limit (minutes)" htmlFor={id("time")} error={errors.timeLimitMinutes} hint="Blank = untimed">
                <Input id={id("time")} type="number" inputMode="numeric" min={5} max={240} value={form.timeLimitMinutes} placeholder="Untimed" onChange={(e) => set({ timeLimitMinutes: e.target.value })} aria-invalid={errors.timeLimitMinutes ? true : undefined} />
              </Field>
              <Field label="Base difficulty" htmlFor={id("difficulty")} error={errors.baseDifficulty} hint="1 (introductory) to 5 (expert)">
                <Input id={id("difficulty")} type="number" inputMode="numeric" min={1} max={5} value={form.baseDifficulty} onChange={(e) => set({ baseDifficulty: e.target.value })} aria-invalid={errors.baseDifficulty ? true : undefined} />
              </Field>
            </div>

            <fieldset>
              <legend className="mb-2 flex w-full items-baseline justify-between gap-2 text-[13px] font-semibold">
                <span>Question mix</span>
                <span className={cn("tnum text-xs font-medium", errors.mix ? "text-destructive" : "text-muted-foreground")}>
                  {mixTotal} of {form.questionCount || "—"} assigned
                </span>
              </legend>
              <div className="grid grid-cols-2 gap-x-4 gap-y-2 sm:grid-cols-3">
                {questionTypes.map((t) => (
                  <label key={t} className="flex items-center justify-between gap-2 text-sm">
                    <span className="min-w-0 truncate">{QUESTION_TYPE_LABEL[t]}</span>
                    <Input
                      type="number"
                      inputMode="numeric"
                      min={0}
                      max={30}
                      value={form.mix[t]}
                      onChange={(e) => set({ mix: { ...form.mix, [t]: e.target.value } })}
                      className="tnum h-9 w-16 shrink-0 px-2 text-right"
                    />
                  </label>
                ))}
              </div>
              {errors.mix && (
                <p role="alert" className="mt-2 text-xs font-medium text-destructive">
                  {errors.mix}
                </p>
              )}
            </fieldset>
          </div>
        )}
      </div>

      <div className="flex flex-wrap items-center justify-end gap-2 border-t border-border px-5 py-3">
        {error && (
          <p role="alert" className="mr-auto text-sm font-medium text-destructive">
            {error}
          </p>
        )}
        <Button variant="ghost" disabled={!dirty || busy} onClick={() => setForm(saved)}>
          Discard changes
        </Button>
        <Button type="submit" loading={busy} disabled={!dirty || invalid}>
          Save stage
        </Button>
      </div>
    </form>
  );
}
