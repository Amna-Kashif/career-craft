"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useMemo, useState } from "react";
import { Trash2 } from "lucide-react";
import { toast } from "sonner";
import { BankToggleButton } from "@/components/admin/bank-toggle-button";
import { ConfirmDialog } from "@/components/interview/confirm-dialog";
import { Alert, Badge, Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Checkbox, Field, Input, Select, Switch, Textarea } from "@/components/ui/form";
import { deleteBankQuestionAction, saveBankQuestionAction } from "@/lib/actions/admin-bank";
import { BANK_KINDS, KIND_LABEL, LEVEL_LABEL } from "@/lib/question-bank/taxonomy";
import { cn } from "@/lib/utils";

export type FormTaxonomy = { slug: string; name: string; subcategories: { slug: string; name: string; isActive: boolean }[] }[];
export type FormRole = { slug: string; title: string };
export type FormInitial = {
  id?: string;
  categorySlug: string;
  subcategorySlug: string;
  text: string;
  context: string;
  kind: string;
  difficulty: number;
  options: string[];
  correct: number;
  explanation: string;
  skills: string[];
  roleSlugs: string[];
  marks: number | null;
  seconds: number | null;
  isActive: boolean;
};
export type FormUsage = { key: string | null; source: string; editedByAdmin: boolean; timesServed: number; timesCorrect: number; userReports: number };

const DEFAULT_MARKS = { 1: 1, 2: 1, 3: 2 } as const;
const DEFAULT_SECONDS = { 1: 45, 2: 75, 3: 110 } as const;
const LETTERS = ["A", "B", "C", "D"];
const SOURCE_LABEL: Record<string, string> = { seed: "Seeded question", admin: "Created by an administrator", import: "Imported question" };

export function BankQuestionForm({ taxonomy, roles, initial, usage }: { taxonomy: FormTaxonomy; roles: FormRole[]; initial: FormInitial; usage?: FormUsage }) {
  const router = useRouter();
  const editing = Boolean(initial.id);
  const [categorySlug, setCategorySlug] = useState(initial.categorySlug || taxonomy[0]?.slug || "");
  const [subcategorySlug, setSubcategorySlug] = useState(initial.subcategorySlug);
  const [text, setText] = useState(initial.text);
  const [context, setContext] = useState(initial.context);
  const [kind, setKind] = useState(initial.kind);
  const [difficulty, setDifficulty] = useState(initial.difficulty);
  const [options, setOptions] = useState(initial.options);
  const [correct, setCorrect] = useState(initial.correct);
  const [explanation, setExplanation] = useState(initial.explanation);
  const [skills, setSkills] = useState(initial.skills.join(", "));
  const [roleSlugs, setRoleSlugs] = useState(() => new Set(initial.roleSlugs));
  const [roleSearch, setRoleSearch] = useState("");
  const [marks, setMarks] = useState(initial.marks === null ? "" : String(initial.marks));
  const [seconds, setSeconds] = useState(initial.seconds === null ? "" : String(initial.seconds));
  const [isActive, setIsActive] = useState(initial.isActive);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [warnings, setWarnings] = useState<string[]>([]);
  const [confirmDelete, setConfirmDelete] = useState(false);

  const topics = useMemo(() => taxonomy.find((c) => c.slug === categorySlug)?.subcategories ?? [], [taxonomy, categorySlug]);
  const level = (difficulty >= 3 ? 3 : difficulty <= 1 ? 1 : 2) as 1 | 2 | 3;
  const visibleRoles = roles.filter((r) => r.title.toLowerCase().includes(roleSearch.trim().toLowerCase()));

  const toggleRole = (slug: string) =>
    setRoleSlugs((prev) => {
      const next = new Set(prev);
      if (next.has(slug)) next.delete(slug);
      else next.add(slug);
      return next;
    });

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setWarnings([]);
    const m = marks.trim() === "" ? undefined : Number(marks);
    const s = seconds.trim() === "" ? undefined : Number(seconds);
    if ((m !== undefined && !Number.isFinite(m)) || (s !== undefined && !Number.isFinite(s))) {
      setError("Marks and seconds must be numbers, or left blank to use the defaults.");
      return;
    }
    if (!subcategorySlug) {
      setError("Choose a topic for this question.");
      return;
    }
    setSaving(true);
    try {
      const res = await saveBankQuestionAction({
        id: initial.id,
        categorySlug,
        subcategorySlug,
        text,
        context,
        kind,
        difficulty,
        options,
        correct,
        explanation,
        skills: skills.split(",").map((x) => x.trim()).filter(Boolean),
        roleSlugs: [...roleSlugs],
        marks: m,
        seconds: s,
        isActive,
      });
      if (!res.ok) {
        setError(res.error);
        return;
      }
      toast.success(editing ? "Question saved." : "Question created.");
      if (editing) {
        setWarnings(res.data.warnings);
        router.refresh();
      } else {
        res.data.warnings.forEach((w) => toast.warning(w));
        router.push(`/admin/question-bank/${res.data.id}`);
      }
    } catch {
      setError("The request did not reach the server. Check your connection and try again.");
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="grid gap-8 lg:grid-cols-[minmax(0,1fr)_380px]">
      <form onSubmit={submit} className="space-y-6" noValidate>
        {error && <Alert tone="danger" title="This question was not saved">{error}</Alert>}
        {warnings.length > 0 && (
          <Alert tone="warning" title="Saved, with suggestions">
            <ul className="list-disc space-y-0.5 pl-4">
              {warnings.map((w) => (
                <li key={w}>{w}</li>
              ))}
            </ul>
          </Alert>
        )}

        <Card>
          <CardHeader>
            <CardTitle>Subject</CardTitle>
          </CardHeader>
          <CardContent className="grid gap-4 sm:grid-cols-2">
            <Field label="Category" htmlFor="qf-category">
              <Select
                id="qf-category"
                value={categorySlug}
                onChange={(e) => {
                  setCategorySlug(e.target.value);
                  setSubcategorySlug("");
                }}
              >
                {taxonomy.map((c) => (
                  <option key={c.slug} value={c.slug}>
                    {c.name}
                  </option>
                ))}
              </Select>
            </Field>
            <Field label="Topic" htmlFor="qf-topic">
              <Select id="qf-topic" value={subcategorySlug} onChange={(e) => setSubcategorySlug(e.target.value)}>
                <option value="">Choose a topic</option>
                {topics.map((t) => (
                  <option key={t.slug} value={t.slug}>
                    {t.name}
                    {t.isActive ? "" : " (inactive)"}
                  </option>
                ))}
              </Select>
            </Field>
            <Field label="Kind" htmlFor="qf-kind" hint="A case study needs context of at least 40 characters.">
              <Select id="qf-kind" value={kind} onChange={(e) => setKind(e.target.value)}>
                {BANK_KINDS.map((k) => (
                  <option key={k} value={k}>
                    {KIND_LABEL[k]}
                  </option>
                ))}
              </Select>
            </Field>
            <Field label="Level" htmlFor="qf-level">
              <Select id="qf-level" value={String(level)} onChange={(e) => setDifficulty(Number(e.target.value))}>
                {([1, 2, 3] as const).map((l) => (
                  <option key={l} value={l}>
                    {LEVEL_LABEL[l]}
                  </option>
                ))}
              </Select>
            </Field>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Question</CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            <Field label="Question text" htmlFor="qf-text" hint="25 to 450 characters. One clear task, with everything needed to answer it.">
              <Textarea id="qf-text" value={text} onChange={(e) => setText(e.target.value)} maxLength={600} rows={3} />
            </Field>
            <Field label="Context" htmlFor="qf-context" optional hint="A short case, figures, or a spreadsheet layout as plain text (up to 900 characters). No images.">
              <Textarea id="qf-context" value={context} onChange={(e) => setContext(e.target.value)} maxLength={1200} rows={3} />
            </Field>

            <fieldset>
              <legend className="mb-1.5 text-[13px] font-semibold">Answer options</legend>
              <p className="mb-2 text-xs text-muted-foreground">Four distinct options. Select the radio button beside the correct one.</p>
              <div className="space-y-2">
                {options.map((o, i) => (
                  <div key={i} className="flex items-center gap-3">
                    <input type="radio" name="qf-correct" checked={correct === i} onChange={() => setCorrect(i)} aria-label={`Option ${LETTERS[i]} is correct`} className="size-4 shrink-0 accent-[var(--primary)]" />
                    <span className="w-4 text-sm font-bold text-muted-foreground" aria-hidden>
                      {LETTERS[i]}
                    </span>
                    <Input aria-label={`Option ${LETTERS[i]}`} value={o} maxLength={260} onChange={(e) => setOptions((prev) => prev.map((x, j) => (j === i ? e.target.value : x)))} />
                  </div>
                ))}
              </div>
            </fieldset>

            <Field label="Explanation" htmlFor="qf-explanation" hint="40 to 700 characters. Say why the answer is right and, where useful, the common mistake.">
              <Textarea id="qf-explanation" value={explanation} onChange={(e) => setExplanation(e.target.value)} maxLength={900} rows={4} />
            </Field>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Targeting and scoring</CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            <Field label="Skills" htmlFor="qf-skills" hint="Comma-separated tags, for example: vlookup, lookup-errors. Used to track weak areas.">
              <Input id="qf-skills" value={skills} onChange={(e) => setSkills(e.target.value)} placeholder="vlookup, exact-match" />
            </Field>

            <div>
              <div className="flex items-baseline justify-between gap-2">
                <p className="text-[13px] font-semibold" id="qf-roles-label">
                  Relevant roles
                </p>
                <span className="tnum text-xs text-muted-foreground">{roleSlugs.size} selected</span>
              </div>
              <p className="mb-2 text-xs text-muted-foreground">Tag every role that genuinely needs this knowledge, not all of them. Learners targeting a tagged role see it more often.</p>
              <Input aria-label="Search roles" value={roleSearch} onChange={(e) => setRoleSearch(e.target.value)} placeholder="Search roles" className="mb-2" />
              <ul aria-labelledby="qf-roles-label" className="max-h-56 divide-y divide-border overflow-y-auto rounded-md border border-border bg-card">
                {visibleRoles.length === 0 && <li className="px-3 py-3 text-sm text-muted-foreground">No roles match that search.</li>}
                {visibleRoles.map((r) => (
                  <li key={r.slug}>
                    <label className="flex cursor-pointer items-center gap-3 px-3 py-2 text-sm hover:bg-accent/50">
                      <Checkbox checked={roleSlugs.has(r.slug)} onChange={() => toggleRole(r.slug)} />
                      <span className="min-w-0 flex-1 truncate">{r.title}</span>
                      <span className="hidden text-[11px] text-muted-foreground sm:inline">{r.slug}</span>
                    </label>
                  </li>
                ))}
              </ul>
            </div>

            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="Marks" htmlFor="qf-marks" optional hint={`Blank uses the level default: ${DEFAULT_MARKS[1]} / ${DEFAULT_MARKS[2]} / ${DEFAULT_MARKS[3]} marks for beginner / intermediate / advanced.`}>
                <Input id="qf-marks" inputMode="decimal" value={marks} onChange={(e) => setMarks(e.target.value)} placeholder={String(DEFAULT_MARKS[level])} />
              </Field>
              <Field label="Seconds" htmlFor="qf-seconds" optional hint={`Blank uses the level default: ${DEFAULT_SECONDS[1]} / ${DEFAULT_SECONDS[2]} / ${DEFAULT_SECONDS[3]} seconds.`}>
                <Input id="qf-seconds" inputMode="numeric" value={seconds} onChange={(e) => setSeconds(e.target.value)} placeholder={String(DEFAULT_SECONDS[level])} />
              </Field>
            </div>

            <div className="flex items-center gap-3">
              <Switch checked={isActive} onCheckedChange={setIsActive} label="Question is active" />
              <div>
                <p className="text-sm font-semibold">{isActive ? "Active" : "Inactive"}</p>
                <p className="text-xs text-muted-foreground">Only active questions are served to learners.</p>
              </div>
            </div>
          </CardContent>
        </Card>

        <div className="flex flex-wrap items-center gap-2">
          <Button type="submit" loading={saving}>
            {editing ? "Save changes" : "Create question"}
          </Button>
          <Button asChild variant="outline">
            <Link href="/admin/question-bank">Back to question bank</Link>
          </Button>
        </div>
      </form>

      <aside className="space-y-6 lg:sticky lg:top-24 lg:self-start">
        {editing && usage && initial.id && (
          <Card>
            <CardHeader>
              <CardTitle>Usage</CardTitle>
            </CardHeader>
            <CardContent className="space-y-3 text-sm">
              <div className="flex flex-wrap gap-2">
                <Badge tone="outline">{SOURCE_LABEL[usage.source] ?? usage.source}</Badge>
                {usage.editedByAdmin && <Badge tone="gold">Edited by admin</Badge>}
                {usage.key && <Badge tone="neutral">{usage.key}</Badge>}
              </div>
              <dl className="grid grid-cols-3 gap-3">
                <div>
                  <dt className="eyebrow">Served</dt>
                  <dd className="tnum font-serif text-2xl">{usage.timesServed}</dd>
                </div>
                <div>
                  <dt className="eyebrow">Accuracy</dt>
                  <dd className="tnum font-serif text-2xl">{usage.timesServed > 0 ? `${Math.round((usage.timesCorrect / usage.timesServed) * 100)}%` : "—"}</dd>
                </div>
                <div>
                  <dt className="eyebrow">Reports</dt>
                  <dd className="tnum font-serif text-2xl">{usage.userReports}</dd>
                </div>
              </dl>
              <p className="text-xs text-muted-foreground">Edits never change attempts already taken: each attempt keeps its own copy of the question, options and answer key as the learner saw them.</p>
              <div className="flex flex-wrap gap-2 border-t border-border pt-3">
                <BankToggleButton id={initial.id} active={initial.isActive} variant="outline" />
                <Button size="sm" variant="ghost" className="text-destructive hover:text-destructive" onClick={() => setConfirmDelete(true)}>
                  <Trash2 aria-hidden /> Delete
                </Button>
              </div>
              <p className="text-xs text-muted-foreground">Deleting is only possible for questions never shown to users. Otherwise deactivate the question to keep learners&apos; history intact.</p>
            </CardContent>
          </Card>
        )}

        <div>
          <p className="eyebrow mb-2">Learner preview</p>
          <Card>
            <CardContent className="space-y-4 pt-5 sm:pt-6">
              <div className="flex flex-wrap items-center gap-2 text-[11px] text-muted-foreground">
                <Badge tone="primary">{KIND_LABEL[kind as keyof typeof KIND_LABEL] ?? kind}</Badge>
                <span>{LEVEL_LABEL[level]}</span>
                <span className="tnum">
                  · {marks.trim() && Number.isFinite(Number(marks)) ? marks : DEFAULT_MARKS[level]} {Number(marks.trim() || DEFAULT_MARKS[level]) === 1 ? "mark" : "marks"}
                </span>
              </div>
              {context.trim() && <p className="rounded-md border border-border bg-muted/50 p-3 text-sm whitespace-pre-wrap">{context}</p>}
              <p className="font-serif text-lg leading-snug">{text.trim() || <span className="text-muted-foreground">Your question appears here.</span>}</p>
              <ul className="space-y-2">
                {options.map((o, i) => (
                  <li key={i} className={cn("flex gap-3 rounded-md border px-3 py-2 text-sm", correct === i ? "border-primary/40 bg-accent" : "border-border")}>
                    <span className="font-bold text-muted-foreground">{LETTERS[i]}</span>
                    <span className="min-w-0 flex-1">{o.trim() || <span className="text-muted-foreground">Option {LETTERS[i]}</span>}</span>
                    {correct === i && <span className="sr-only">(correct answer)</span>}
                  </li>
                ))}
              </ul>
              <p className="text-[11px] text-muted-foreground">The highlighted option is the answer key. Learners do not see it while answering.</p>
            </CardContent>
          </Card>
        </div>
      </aside>

      {editing && initial.id && (
        <ConfirmDialog
          open={confirmDelete}
          onOpenChange={setConfirmDelete}
          title="Delete this question?"
          description="This permanently removes the question from the bank. It only works for questions that have never been shown to a user; otherwise deactivate it instead."
          confirmLabel="Delete question"
          onConfirm={async () => {
            const res = await deleteBankQuestionAction(initial.id!);
            if (!res.ok) return res.error;
            toast.success("Question deleted.");
            router.push("/admin/question-bank");
            return null;
          }}
        />
      )}
    </div>
  );
}
