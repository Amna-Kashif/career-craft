"use client";
import Link from "next/link";
import { useMemo, useState } from "react";
import { Check, CheckCircle2, Download, FileText, PenLine, RotateCcw, ShieldCheck, X } from "lucide-react";
import { Alert, Badge, EmptyState } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Checkbox, Field, Input, Select, Textarea } from "@/components/ui/form";
import { getCvSuggestionsAction, saveImprovedCvAction } from "@/lib/actions/studio";
import type { CvSuggestion } from "@/lib/ai/schemas";
import { cn } from "@/lib/utils";
import { DiffText, wordDiff } from "./diff";

export type StudioVersion = { id: string; cvId: string; cvName: string; versionNo: number; source: "upload" | "studio"; isActiveCv: boolean };

type Kind = CvSuggestion["kind"];
type Decision = "pending" | "accepted" | "rejected";
type ItemState = { decision: Decision; text: string; confirmed: boolean; editing: boolean };

const GROUPS: { kind: Kind; title: string; description: string }[] = [
  { kind: "summary", title: "Professional summary", description: "A tighter rewording of the summary already in your CV." },
  { kind: "bullet", title: "Experience bullets", description: "Clearer, more specific wording for bullets you already have." },
  { kind: "keyword", title: "Keywords", description: "Skills the target role looks for. Add one only if you genuinely have it." },
  { kind: "achievement_prompt", title: "Achievement prompts", description: "Questions about results only you can answer. Your reply is added to your achievements as written." },
];

const PLACEHOLDER = /\[[^\]\n]{1,80}\]/;
const MAX_TEXT: Record<Kind, number> = { summary: 1500, bullet: 500, keyword: 80, achievement_prompt: 400 };

const initialState = (s: CvSuggestion): ItemState => ({ decision: "pending", text: s.kind === "achievement_prompt" ? "" : s.suggested, confirmed: false, editing: false });

/** Why a suggestion cannot be accepted yet, or null when it can. */
function blocker(s: CvSuggestion, st: ItemState): string | null {
  const text = st.text.trim();
  if (s.kind === "achievement_prompt") return text ? null : "Answer the question with a real detail from your own experience.";
  if (s.kind === "keyword") {
    if (!text) return "The keyword cannot be empty.";
    return st.confirmed ? null : "Tick the box to confirm you genuinely have this skill.";
  }
  if (!text) return "The wording cannot be empty.";
  if (PLACEHOLDER.test(text)) return "Replace the [bracketed placeholder] with your real detail.";
  if (s.needsUserInput && text === s.suggested.trim()) return "Edit the wording to include your real detail before accepting.";
  return null;
}

function toAccepted(s: CvSuggestion, st: ItemState) {
  const text = st.text.trim();
  if (s.kind === "achievement_prompt") return { suggestion: s, userText: text };
  if (s.kind === "keyword") return { suggestion: s, confirmedTrue: true, ...(text !== s.suggested.trim() ? { userText: text } : {}) };
  return { suggestion: s, ...(text !== s.suggested.trim() ? { userText: text } : {}) };
}

function SuggestionCard({ s, st, update, disabled, id }: { s: CvSuggestion; st: ItemState; update: (patch: Partial<ItemState>) => void; disabled: boolean; id: string }) {
  const block = blocker(s, st);
  const rewrite = s.kind === "summary" || s.kind === "bullet";
  const diff = useMemo(() => (rewrite ? wordDiff(s.original, st.text) : null), [rewrite, s.original, st.text]);
  const locked = disabled || st.decision !== "pending";

  return (
    <li
      className={cn(
        "rounded-lg border bg-card p-4 shadow-soft transition-colors sm:p-5",
        st.decision === "accepted" ? "border-success/40" : st.decision === "rejected" ? "border-border opacity-70" : "border-border",
      )}
    >
      {rewrite && diff && (
        <div className="grid gap-4 md:grid-cols-2">
          <div className="min-w-0">
            <p className="eyebrow mb-2">Before · in your CV</p>
            <div className="rounded-md border border-border bg-muted/50 p-3">{s.original ? <DiffText parts={diff.before} side="before" /> : <p className="text-sm text-muted-foreground">No existing text.</p>}</div>
          </div>
          <div className="min-w-0">
            <div className="mb-2 flex items-center justify-between gap-2">
              <p className="eyebrow">After · suggested</p>
              {st.decision === "pending" && (
                <button type="button" disabled={disabled} onClick={() => update({ editing: !st.editing })} className="inline-flex items-center gap-1 text-xs font-semibold text-primary hover:underline disabled:opacity-50">
                  <PenLine className="size-3.5" aria-hidden /> {st.editing ? "Preview changes" : "Edit wording"}
                </button>
              )}
            </div>
            {st.editing && st.decision === "pending" ? (
              <>
                <label htmlFor={`${id}-text`} className="sr-only">
                  Suggested wording
                </label>
                <Textarea id={`${id}-text`} value={st.text} maxLength={MAX_TEXT[s.kind]} rows={s.kind === "summary" ? 7 : 4} disabled={disabled} onChange={(e) => update({ text: e.target.value })} />
                {st.text !== s.suggested && (
                  <button type="button" onClick={() => update({ text: s.suggested })} className="mt-1.5 inline-flex items-center gap-1 text-xs font-semibold text-muted-foreground hover:text-foreground">
                    <RotateCcw className="size-3" aria-hidden /> Restore the suggestion
                  </button>
                )}
              </>
            ) : (
              <div className="rounded-md border border-success/25 bg-success/5 p-3">
                <DiffText parts={diff.after} side="after" />
              </div>
            )}
          </div>
        </div>
      )}

      {s.kind === "keyword" && (
        <div className="space-y-3">
          <Field label="Keyword to add to your skills" htmlFor={`${id}-text`} hint={s.original ? `Related text in your CV: “${s.original}”` : "This keyword does not currently appear in your CV."}>
            <Input id={`${id}-text`} value={st.text} maxLength={MAX_TEXT.keyword} disabled={locked} onChange={(e) => update({ text: e.target.value })} className="max-w-sm" />
          </Field>
          <label className="flex items-start gap-2.5 text-sm font-medium">
            <Checkbox checked={st.confirmed} disabled={locked} onChange={(e) => update({ confirmed: e.target.checked })} className="mt-0.5" />
            <span>
              I genuinely have this skill
              <span className="block text-xs font-normal text-muted-foreground">Only confirm skills you could discuss or demonstrate in an interview.</span>
            </span>
          </label>
        </div>
      )}

      {s.kind === "achievement_prompt" && (
        <div className="space-y-3">
          <div className="rounded-md border border-gold/40 bg-gold-soft p-3">
            <p className="eyebrow mb-1">Question for you</p>
            <p className="text-sm font-medium">{s.needsUserInput || s.suggested}</p>
          </div>
          {s.original && <p className="text-xs text-muted-foreground">About this part of your CV: “{s.original}”</p>}
          <Field label="Your real detail" htmlFor={`${id}-text`} hint="Written by you, added to your achievements exactly as typed. Leave it and reject the prompt if it does not apply.">
            <Textarea id={`${id}-text`} value={st.text} maxLength={MAX_TEXT.achievement_prompt} rows={3} disabled={locked} placeholder="For example: what you achieved, and a figure you can stand behind" onChange={(e) => update({ text: e.target.value })} />
          </Field>
        </div>
      )}

      {rewrite && s.needsUserInput && (
        <div className="mt-4 rounded-md border border-gold/40 bg-gold-soft p-3">
          <p className="eyebrow mb-1">Needs a detail only you know</p>
          <p className="text-sm font-medium">{s.needsUserInput}</p>
          {st.decision === "pending" && (
            <p className="mt-1 text-xs text-muted-foreground">
              Choose “Edit wording” and put your real answer into the text. This suggestion cannot be accepted until you do.
            </p>
          )}
        </div>
      )}

      {s.rationale && (
        <p className="mt-4 text-sm text-muted-foreground">
          <span className="font-semibold text-foreground">Why: </span>
          {s.rationale}
        </p>
      )}

      <div className="mt-4 flex flex-wrap items-center gap-2 border-t border-border pt-4">
        {st.decision === "pending" ? (
          <>
            <Button size="sm" disabled={disabled || block !== null} onClick={() => update({ decision: "accepted", editing: false })}>
              <Check aria-hidden /> Accept
            </Button>
            <Button size="sm" variant="outline" disabled={disabled} onClick={() => update({ decision: "rejected", editing: false })}>
              <X aria-hidden /> Reject
            </Button>
            {block && <span className="text-xs text-muted-foreground">{block}</span>}
          </>
        ) : (
          <>
            <Badge tone={st.decision === "accepted" ? "success" : "neutral"}>{st.decision === "accepted" ? "Accepted" : "Rejected"}</Badge>
            <Button size="sm" variant="ghost" disabled={disabled} onClick={() => update({ decision: "pending" })}>
              Undo
            </Button>
          </>
        )}
      </div>
    </li>
  );
}

export function CvStudio({ versions, initialVersionId, targetTitle }: { versions: StudioVersion[]; initialVersionId: string; targetTitle: string | null }) {
  const [versionId, setVersionId] = useState(initialVersionId);
  const [suggestions, setSuggestions] = useState<CvSuggestion[] | null>(null);
  const [items, setItems] = useState<ItemState[]>([]);
  const [loading, setLoading] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [saved, setSaved] = useState<{ versionId: string; cvId: string; versionNo: number; count: number } | null>(null);

  const version = versions.find((v) => v.id === versionId) ?? versions[0];
  const acceptedCount = items.filter((i) => i.decision === "accepted").length;
  const pendingCount = items.filter((i) => i.decision === "pending").length;
  const hasDecisions = items.some((i) => i.decision !== "pending" || i.editing);

  const suggest = async () => {
    setLoading(true);
    setLoadError(null);
    setSaveError(null);
    setSaved(null);
    try {
      const res = await getCvSuggestionsAction(version.id);
      if (!res.ok) {
        setLoadError(res.error);
        return;
      }
      setSuggestions(res.data);
      setItems(res.data.map(initialState));
    } catch {
      setLoadError("Suggestions could not be requested. Check your connection and try again.");
    } finally {
      setLoading(false);
    }
  };

  const save = async () => {
    if (!suggestions || acceptedCount === 0) return;
    setSaving(true);
    setSaveError(null);
    try {
      const accepted = suggestions.flatMap((s, i) => (items[i].decision === "accepted" && blocker(s, { ...items[i], decision: "pending" }) === null ? [toAccepted(s, items[i])] : []));
      const res = await saveImprovedCvAction(version.id, accepted);
      if (!res.ok) {
        setSaveError(res.error);
        return;
      }
      setSaved({ ...res.data, count: accepted.length });
      setSuggestions(null);
      setItems([]);
    } catch {
      setSaveError("The new version could not be saved. Check your connection and try again. Your choices are still here.");
    } finally {
      setSaving(false);
    }
  };

  const changeVersion = (id: string) => {
    if (id === versionId) return;
    if (suggestions && hasDecisions && !window.confirm("Switching CV version discards the suggestions and choices on this page. Continue?")) return;
    setVersionId(id);
    setSuggestions(null);
    setItems([]);
    setLoadError(null);
    setSaveError(null);
    setSaved(null);
  };

  return (
    <div className="space-y-6">
      <div className="flex gap-3 rounded-lg border border-primary/25 bg-accent p-4 text-accent-foreground sm:p-5">
        <ShieldCheck className="mt-0.5 size-5 shrink-0" aria-hidden />
        <div>
          <p className="font-serif text-lg leading-snug font-medium">Suggestions only reword what is already in your CV. Nothing is added unless you confirm it is true.</p>
          <p className="mt-1 text-sm opacity-80">You review every change. Rejected and undecided suggestions are never applied, and your current version stays untouched.</p>
        </div>
      </div>

      <section className="rounded-lg border border-border bg-card p-4 shadow-soft sm:p-5">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-end">
          <Field label="CV version to improve" htmlFor="studio-version" className="min-w-0 flex-1" hint={targetTitle ? `Suggestions are tailored to your target role: ${targetTitle}.` : "No target role is selected, so suggestions focus on general clarity."}>
            <Select id="studio-version" value={version.id} disabled={loading || saving} onChange={(e) => changeVersion(e.target.value)}>
              {versions.map((v) => (
                <option key={v.id} value={v.id}>
                  {v.cvName} · version {v.versionNo}
                  {v.source === "studio" ? " (studio)" : ""}
                  {v.isActiveCv ? " · active CV" : ""}
                </option>
              ))}
            </Select>
          </Field>
          <Button onClick={suggest} loading={loading} disabled={saving} className="sm:mb-[22px]">
            {loading ? "Reading your CV" : suggestions ? "Suggest again" : "Suggest improvements"}
          </Button>
        </div>
        {loading && (
          <p role="status" aria-live="polite" className="mt-3 text-sm text-muted-foreground">
            Comparing your confirmed CV with the role requirements. This can take up to a minute.
          </p>
        )}
        {loadError && (
          <Alert
            tone="danger"
            title="Suggestions could not be generated"
            className="mt-4"
            action={
              <Button size="sm" variant="outline" onClick={suggest} disabled={loading}>
                Try again
              </Button>
            }
          >
            {loadError}
          </Alert>
        )}
      </section>

      {saved && (
        <section role="status" className="rounded-lg border border-success/30 bg-success/10 p-5 sm:p-6">
          <div className="flex gap-3">
            <CheckCircle2 className="mt-0.5 size-5 shrink-0 text-success" aria-hidden />
            <div className="min-w-0">
              <h2 className="font-serif text-xl font-medium tracking-tight">Saved as version {saved.versionNo}</h2>
              <p className="mt-1 text-sm text-muted-foreground">
                {saved.count} accepted {saved.count === 1 ? "change was" : "changes were"} applied to a new version. The version you started from has not been changed.
              </p>
              <div className="mt-4 flex flex-wrap gap-2">
                <Button asChild>
                  <Link href={`/dashboard/cvs/${saved.cvId}`}>
                    <FileText aria-hidden /> Open the CV page
                  </Link>
                </Button>
                <Button asChild variant="outline">
                  <a href={`/api/cv/${saved.versionId}?format=pdf`} download>
                    <Download aria-hidden /> Export PDF
                  </a>
                </Button>
              </div>
            </div>
          </div>
        </section>
      )}

      {suggestions && suggestions.length === 0 && (
        <EmptyState icon={CheckCircle2} title="No changes suggested" description="The review found nothing in this version that it could improve without adding new facts. You can try again after updating your CV or choosing a different target role." />
      )}

      {suggestions && suggestions.length > 0 && (
        <>
          {GROUPS.map((g) => {
            const indexes = suggestions.map((s, i) => (s.kind === g.kind ? i : -1)).filter((i) => i >= 0);
            if (!indexes.length) return null;
            return (
              <section key={g.kind} aria-labelledby={`group-${g.kind}`}>
                <div className="mb-3 flex flex-wrap items-baseline justify-between gap-2">
                  <div>
                    <h2 id={`group-${g.kind}`} className="font-serif text-xl font-medium tracking-tight">
                      {g.title}
                    </h2>
                    <p className="text-sm text-muted-foreground">{g.description}</p>
                  </div>
                  <span className="eyebrow tnum">
                    {indexes.length} {indexes.length === 1 ? "suggestion" : "suggestions"}
                  </span>
                </div>
                <ul className="space-y-3">
                  {indexes.map((i) => (
                    <SuggestionCard key={i} id={`sug-${i}`} s={suggestions[i]} st={items[i]} disabled={saving} update={(patch) => setItems((prev) => prev.map((it, j) => (j === i ? { ...it, ...patch } : it)))} />
                  ))}
                </ul>
              </section>
            );
          })}

          <div className="sticky bottom-3 z-10 rounded-lg border border-border bg-card p-4 shadow-lift">
            {saveError && (
              <Alert tone="danger" className="mb-3">
                {saveError}
              </Alert>
            )}
            <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
              <p className="tnum text-sm">
                <span className="font-semibold">{acceptedCount} accepted</span>
                <span className="text-muted-foreground">
                  {" "}
                  · {pendingCount} undecided · {items.length - acceptedCount - pendingCount} rejected
                </span>
                <span className="block text-xs text-muted-foreground">Only accepted suggestions are written to the new version.</span>
              </p>
              <Button onClick={save} loading={saving} disabled={acceptedCount === 0}>
                Save as new CV version
              </Button>
            </div>
          </div>
        </>
      )}
    </div>
  );
}
