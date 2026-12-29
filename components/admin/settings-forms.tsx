"use client";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { toast } from "sonner";
import { ConfirmDialog } from "@/components/interview/confirm-dialog";
import { Alert } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Field, Input, Switch } from "@/components/ui/form";
import { resetScoringWeightsAction, saveAiModelOverrideAction, saveGenerationRulesAction, saveScoringWeightsAction, saveUsageLimitsAction } from "@/lib/actions/admin";
import type { ActionResult } from "@/lib/utils";
import { cn } from "@/lib/utils";

function useSave() {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const save = async (fn: () => Promise<ActionResult<unknown>>, success: string): Promise<boolean> => {
    setBusy(true);
    setError(null);
    try {
      const res = await fn();
      if (!res.ok) {
        setError(res.error);
        return false;
      }
      toast.success(success);
      router.refresh();
      return true;
    } catch {
      setError("The request did not reach the server. Check your connection and try again.");
      return false;
    } finally {
      setBusy(false);
    }
  };
  return { busy, error, save };
}

function numberError(value: string, min: number, max: number, integer: boolean): string | undefined {
  const n = Number(value);
  if (value.trim() === "" || !Number.isFinite(n) || n < min || n > max || (integer && !Number.isInteger(n))) return `Enter ${integer ? "a whole number" : "a number"} from ${min} to ${max}.`;
  return undefined;
}

function FormFooter({ busy, error, disabled, label, children }: { busy: boolean; error: string | null; disabled: boolean; label: string; children?: React.ReactNode }) {
  return (
    <div className="mt-5 flex flex-wrap items-center justify-end gap-2 border-t border-border pt-4">
      {error && (
        <p role="alert" className="mr-auto text-sm font-medium text-destructive">
          {error}
        </p>
      )}
      {children}
      <Button type="submit" loading={busy} disabled={disabled}>
        {label}
      </Button>
    </div>
  );
}

/* ───────────────────────────── Scoring weights ───────────────────────────── */

export type Weights = { cvRelevance: number; foundation: number; roleSkills: number; applied: number; interview: number; final: number };
const WEIGHT_FIELDS: { key: keyof Weights; label: string; hint: string }[] = [
  { key: "cvRelevance", label: "CV relevance", hint: "Match between the confirmed CV and the role requirements" },
  { key: "foundation", label: "Foundation knowledge", hint: "Best score in the Foundation stage" },
  { key: "roleSkills", label: "Role-specific skills", hint: "Best score in the Role-specific skills stage" },
  { key: "applied", label: "Applied problem-solving", hint: "Best score in the Applied problem-solving stage" },
  { key: "interview", label: "Interview readiness", hint: "Best score in the Interview readiness stage" },
  { key: "final", label: "Final assessment", hint: "Best score in the Final assessment stage" },
];

export function ScoringForm({ initial, defaults }: { initial: Weights; defaults: Weights }) {
  const { busy, error, save } = useSave();
  const toStrings = (w: Weights) => Object.fromEntries(WEIGHT_FIELDS.map((f) => [f.key, String(w[f.key])])) as Record<keyof Weights, string>;
  const [form, setForm] = useState(() => toStrings(initial));
  const [saved, setSaved] = useState(() => toStrings(initial));
  const [confirmReset, setConfirmReset] = useState(false);

  const errors = Object.fromEntries(WEIGHT_FIELDS.map((f) => [f.key, numberError(form[f.key], 0, 100, true)])) as Record<keyof Weights, string | undefined>;
  const invalid = Object.values(errors).some(Boolean);
  const total = WEIGHT_FIELDS.reduce((s, f) => s + (Number(form[f.key]) || 0), 0);
  const dirty = JSON.stringify(form) !== JSON.stringify(saved);
  const isDefault = WEIGHT_FIELDS.every((f) => Number(saved[f.key]) === defaults[f.key]);

  return (
    <form
      noValidate
      className="rounded-lg border border-border bg-card p-5 shadow-soft sm:p-6"
      onSubmit={async (e) => {
        e.preventDefault();
        if (invalid || total <= 0) return;
        const values = Object.fromEntries(WEIGHT_FIELDS.map((f) => [f.key, Number(form[f.key])])) as Weights;
        if (await save(() => saveScoringWeightsAction(values), "Scoring weights saved.")) setSaved(form);
      }}
    >
      <ul className="divide-y divide-border">
        {WEIGHT_FIELDS.map((f) => {
          const value = Number(form[f.key]) || 0;
          const share = total > 0 && !errors[f.key] ? (value / total) * 100 : null;
          return (
            <li key={f.key} className="grid items-center gap-x-4 gap-y-2 py-3.5 sm:grid-cols-[minmax(0,1fr)_7rem_9rem]">
              <label htmlFor={`weight-${f.key}`} className="min-w-0">
                <span className="block text-sm font-semibold">{f.label}</span>
                <span className="block text-xs text-muted-foreground">{f.hint}</span>
                {errors[f.key] && (
                  <span role="alert" className="mt-1 block text-xs font-medium text-destructive">
                    {errors[f.key]}
                  </span>
                )}
              </label>
              <Input
                id={`weight-${f.key}`}
                type="number"
                inputMode="numeric"
                min={0}
                max={100}
                step={1}
                value={form[f.key]}
                onChange={(e) => setForm((s) => ({ ...s, [f.key]: e.target.value }))}
                aria-invalid={errors[f.key] ? true : undefined}
                className="tnum text-right"
              />
              <div>
                <p className={cn("tnum text-sm", value === 0 ? "text-muted-foreground" : "font-semibold")}>{value === 0 ? "Excluded" : share === null ? "—" : `${share.toFixed(1)}% of the score`}</p>
                <div aria-hidden className="mt-1 h-1.5 overflow-hidden rounded-full bg-muted">
                  <div className="h-full rounded-full bg-primary transition-[width]" style={{ width: `${share ?? 0}%` }} />
                </div>
              </div>
            </li>
          );
        })}
      </ul>

      <div className="mt-4 rounded-md border border-border bg-muted/50 p-4 text-sm">
        <p className="tnum font-semibold">
          Total weight: {total}
          {total !== 100 && total > 0 && <span className="font-normal text-muted-foreground"> — this does not need to be 100</span>}
        </p>
        <p className="mt-1 text-muted-foreground">
          Weights are normalised: each component counts for its weight divided by the total, so the shares on the right always add up to 100%. A weight of 0 removes the component from the readiness score. While some components are still pending, users see a
          provisional score normalised over the completed components only; a pending component is never counted as zero.
        </p>
        {total <= 0 && !invalid && (
          <p role="alert" className="mt-2 font-medium text-destructive">
            At least one component needs a weight above 0.
          </p>
        )}
      </div>

      <FormFooter busy={busy} error={error} disabled={!dirty || invalid || total <= 0} label="Save weights">
        <Button variant="outline" disabled={busy || (isDefault && !dirty)} onClick={() => setConfirmReset(true)}>
          Reset to defaults
        </Button>
      </FormFooter>

      <ConfirmDialog
        open={confirmReset}
        onOpenChange={setConfirmReset}
        title="Reset scoring weights?"
        description={`Weights return to the defaults: ${WEIGHT_FIELDS.map((f) => `${f.label} ${defaults[f.key]}`).join(", ")}. Readiness scores are recalculated with them the next time they are computed.`}
        confirmLabel="Reset to defaults"
        destructive={false}
        onConfirm={async () => {
          const res = await resetScoringWeightsAction();
          if (!res.ok) return res.error;
          const next = toStrings(res.data);
          setForm(next);
          setSaved(next);
          toast.success("Scoring weights reset to defaults.");
          return null;
        }}
      />
    </form>
  );
}

/* ───────────────────────────── Generation rules ───────────────────────────── */

export type Rules = { similarityThreshold: number; recentQuestionWindow: number; independentReview: boolean; minAcceptedRatio: number; practiceQuestionCount: number };

export function GenerationRulesForm({ initial }: { initial: Rules }) {
  const { busy, error, save } = useSave();
  const toForm = (r: Rules) => ({
    similarityThreshold: String(r.similarityThreshold),
    recentQuestionWindow: String(r.recentQuestionWindow),
    independentReview: r.independentReview,
    minAcceptedRatio: String(r.minAcceptedRatio),
    practiceQuestionCount: String(r.practiceQuestionCount),
  });
  const [form, setForm] = useState(() => toForm(initial));
  const [saved, setSaved] = useState(() => toForm(initial));
  const errors = {
    similarityThreshold: numberError(form.similarityThreshold, 0.5, 0.95, false),
    recentQuestionWindow: numberError(form.recentQuestionWindow, 20, 500, true),
    minAcceptedRatio: numberError(form.minAcceptedRatio, 0.5, 1, false),
    practiceQuestionCount: numberError(form.practiceQuestionCount, 3, 10, true),
  };
  const invalid = Object.values(errors).some(Boolean);
  const dirty = JSON.stringify(form) !== JSON.stringify(saved);

  return (
    <form
      noValidate
      className="rounded-lg border border-border bg-card p-5 shadow-soft sm:p-6"
      onSubmit={async (e) => {
        e.preventDefault();
        if (invalid) return;
        const ok = await save(
          () =>
            saveGenerationRulesAction({
              similarityThreshold: Number(form.similarityThreshold),
              recentQuestionWindow: Number(form.recentQuestionWindow),
              independentReview: form.independentReview,
              minAcceptedRatio: Number(form.minAcceptedRatio),
              practiceQuestionCount: Number(form.practiceQuestionCount),
            }),
          "Generation rules saved.",
        );
        if (ok) setSaved(form);
      }}
    >
      <div className="grid gap-5 sm:grid-cols-2">
        <Field label="Similarity threshold" htmlFor="rule-similarity" error={errors.similarityThreshold} hint="0.5–0.95. A new question at or above this similarity to an earlier one is rejected as a duplicate. Lower is stricter.">
          <Input id="rule-similarity" type="number" inputMode="decimal" min={0.5} max={0.95} step={0.01} value={form.similarityThreshold} onChange={(e) => setForm((f) => ({ ...f, similarityThreshold: e.target.value }))} aria-invalid={errors.similarityThreshold ? true : undefined} />
        </Field>
        <Field label="Recent-question exclusion window" htmlFor="rule-window" error={errors.recentQuestionWindow} hint="20–500. How many of a user's most recent questions for the same role are checked for duplicates.">
          <Input id="rule-window" type="number" inputMode="numeric" min={20} max={500} step={1} value={form.recentQuestionWindow} onChange={(e) => setForm((f) => ({ ...f, recentQuestionWindow: e.target.value }))} aria-invalid={errors.recentQuestionWindow ? true : undefined} />
        </Field>
        <Field label="Minimum accepted ratio" htmlFor="rule-ratio" error={errors.minAcceptedRatio} hint="0.5–1. Share of the planned questions that must pass validation; below it, generation fails and the user can retry.">
          <Input id="rule-ratio" type="number" inputMode="decimal" min={0.5} max={1} step={0.05} value={form.minAcceptedRatio} onChange={(e) => setForm((f) => ({ ...f, minAcceptedRatio: e.target.value }))} aria-invalid={errors.minAcceptedRatio ? true : undefined} />
        </Field>
        <Field label="Practice question count" htmlFor="rule-practice" error={errors.practiceQuestionCount} hint="3–10. Questions in each Practice Center set.">
          <Input id="rule-practice" type="number" inputMode="numeric" min={3} max={10} step={1} value={form.practiceQuestionCount} onChange={(e) => setForm((f) => ({ ...f, practiceQuestionCount: e.target.value }))} aria-invalid={errors.practiceQuestionCount ? true : undefined} />
        </Field>
      </div>
      <div className="mt-5 flex items-start justify-between gap-4 rounded-md border border-border p-4">
        <div>
          <p className="text-sm font-semibold">Independent answer-key review</p>
          <p className="mt-0.5 text-sm text-muted-foreground">A second AI pass solves each generated question without seeing the answer key and rejects questions where the two disagree. Turning this off reduces cost and increases the risk of wrong keys.</p>
        </div>
        <Switch checked={form.independentReview} onCheckedChange={(v) => setForm((f) => ({ ...f, independentReview: v }))} label="Independent answer-key review" />
      </div>
      <FormFooter busy={busy} error={error} disabled={!dirty || invalid} label="Save generation rules" />
    </form>
  );
}

/* ───────────────────────────── Usage limits ───────────────────────────── */

export type Limits = { coachMessagesPerDay: number; generationsPerDay: number; interviewSessionsPerDay: number; cvAnalysesPerDay: number };
const LIMIT_FIELDS: { key: keyof Limits; label: string; hint: string }[] = [
  { key: "coachMessagesPerDay", label: "Coach messages per day", hint: "Messages a user can send to the AI Career Coach" },
  { key: "generationsPerDay", label: "Assessment generations per day", hint: "Stage attempts and practice sets a user can start" },
  { key: "interviewSessionsPerDay", label: "Interview sessions per day", hint: "New Interview Studio sessions" },
  { key: "cvAnalysesPerDay", label: "CV analyses per day", hint: "CV analyses, CV Studio suggestions and role recommendations" },
];

export function UsageLimitsForm({ initial }: { initial: Limits }) {
  const { busy, error, save } = useSave();
  const toForm = (l: Limits) => Object.fromEntries(LIMIT_FIELDS.map((f) => [f.key, String(l[f.key])])) as Record<keyof Limits, string>;
  const [form, setForm] = useState(() => toForm(initial));
  const [saved, setSaved] = useState(() => toForm(initial));
  const errors = Object.fromEntries(LIMIT_FIELDS.map((f) => [f.key, numberError(form[f.key], 1, 1000, true)])) as Record<keyof Limits, string | undefined>;
  const invalid = Object.values(errors).some(Boolean);
  const dirty = JSON.stringify(form) !== JSON.stringify(saved);

  return (
    <form
      noValidate
      className="rounded-lg border border-border bg-card p-5 shadow-soft sm:p-6"
      onSubmit={async (e) => {
        e.preventDefault();
        if (invalid) return;
        const values = Object.fromEntries(LIMIT_FIELDS.map((f) => [f.key, Number(form[f.key])])) as Limits;
        if (await save(() => saveUsageLimitsAction(values), "Usage limits saved.")) setSaved(form);
      }}
    >
      <div className="grid gap-5 sm:grid-cols-2">
        {LIMIT_FIELDS.map((f) => (
          <Field key={f.key} label={f.label} htmlFor={`limit-${f.key}`} hint={f.hint} error={errors[f.key]}>
            <Input id={`limit-${f.key}`} type="number" inputMode="numeric" min={1} max={1000} step={1} value={form[f.key]} onChange={(e) => setForm((s) => ({ ...s, [f.key]: e.target.value }))} aria-invalid={errors[f.key] ? true : undefined} />
          </Field>
        ))}
      </div>
      <p className="mt-4 text-xs text-muted-foreground">Limits are per user and reset every 24 hours (UTC). They take effect on the next request.</p>
      <FormFooter busy={busy} error={error} disabled={!dirty || invalid} label="Save usage limits" />
    </form>
  );
}

/* ───────────────────────────── AI model override ───────────────────────────── */

export function ModelOverrideForm({ initial, environmentDefault }: { initial: string; environmentDefault: string | null }) {
  const { busy, error, save } = useSave();
  const [value, setValue] = useState(initial);
  const [saved, setSaved] = useState(initial);
  const clean = value.trim();
  const formatError = clean && !/^[A-Za-z0-9][A-Za-z0-9._:/@-]*$/.test(clean) ? "Use only letters, numbers and . _ : / @ -" : undefined;

  return (
    <form
      noValidate
      className="rounded-lg border border-border bg-card p-5 shadow-soft sm:p-6"
      onSubmit={async (e) => {
        e.preventDefault();
        if (formatError) return;
        if (await save(() => saveAiModelOverrideAction(clean), clean ? "Model override saved." : "Model override cleared.")) {
          setSaved(clean);
          setValue(clean);
        }
      }}
    >
      <Field
        label="Model override"
        htmlFor="ai-model"
        optional
        error={formatError}
        hint={`Blank = use the environment default${environmentDefault ? ` (${environmentDefault})` : ""}. The override applies to the primary provider only; the fallback provider keeps its own model.`}
      >
        <Input id="ai-model" value={value} maxLength={100} onChange={(e) => setValue(e.target.value)} placeholder={environmentDefault ?? "Provider default"} autoComplete="off" spellCheck={false} aria-invalid={formatError ? true : undefined} className="max-w-md font-mono" />
      </Field>
      <Alert className="mt-4">API keys are managed only through environment variables. They cannot be viewed or changed here, and they are never sent to the browser.</Alert>
      <FormFooter busy={busy} error={error} disabled={clean === saved || Boolean(formatError)} label="Save model override">
        {saved && (
          <Button variant="outline" disabled={busy} onClick={() => setValue("")}>
            Clear
          </Button>
        )}
      </FormFooter>
    </form>
  );
}
