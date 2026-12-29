"use client";
import { useId, useState, type ReactNode } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Plus, Trash2, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Alert, Card } from "@/components/ui/card";
import { Field, Input, Select, Textarea } from "@/components/ui/form";
import { confirmCvAction } from "@/lib/actions/cv";
import { cvProfileSchema, type CvProfile } from "@/lib/ai/schemas";

type Education = CvProfile["education"][number];
type Experience = CvProfile["experience"][number];
type Certification = CvProfile["certifications"][number];
type Project = CvProfile["projects"][number];

const blankEducation: Education = { institution: "", degree: "", field: "", startDate: "", endDate: "", details: "" };
const blankExperience: Experience = { title: "", organization: "", kind: "employment", startDate: "", endDate: "", bullets: [] };
const blankCertification: Certification = { name: "", issuer: "", date: "" };
const blankProject: Project = { name: "", description: "", technologies: [] };

const KINDS: { value: Experience["kind"]; label: string }[] = [
  { value: "employment", label: "Employment" },
  { value: "internship", label: "Internship" },
  { value: "freelance", label: "Freelance" },
  { value: "volunteer", label: "Volunteer" },
];

const SECTION_LABEL: Record<string, string> = {
  summary: "Summary",
  education: "Education",
  experience: "Experience",
  technicalSkills: "Technical skills",
  softSkills: "Soft skills",
  tools: "Tools",
  certifications: "Certifications",
  projects: "Projects",
  languages: "Languages",
  achievements: "Achievements",
};

function Section({ title, hint, count, children, onAdd, addLabel, canAdd = true }: { title: string; hint?: string; count?: number; children: ReactNode; onAdd?: () => void; addLabel?: string; canAdd?: boolean }) {
  return (
    <Card className="p-5 sm:p-6">
      <fieldset className="min-w-0">
        <legend className="float-left mb-4 w-full">
          <span className="flex flex-wrap items-baseline justify-between gap-2">
            <span className="font-serif text-xl font-medium tracking-tight">{title}</span>
            {count !== undefined && <span className="tnum text-xs text-muted-foreground">{count === 0 ? "None found" : `${count} item${count === 1 ? "" : "s"}`}</span>}
          </span>
          {hint && <span className="mt-1 block text-sm font-normal text-muted-foreground">{hint}</span>}
        </legend>
        <div className="clear-both space-y-4">{children}</div>
        {onAdd && (
          <Button variant="outline" size="sm" className="mt-4" onClick={onAdd} disabled={!canAdd}>
            <Plus aria-hidden /> {addLabel}
          </Button>
        )}
      </fieldset>
    </Card>
  );
}

function Row({ label, onRemove, children }: { label: string; onRemove: () => void; children: ReactNode }) {
  return (
    <div role="group" aria-label={label} className="rounded-md border border-border bg-muted/30 p-4">
      <div className="mb-3 flex items-center justify-between gap-3">
        <p className="eyebrow">{label}</p>
        <Button variant="ghost" size="sm" className="text-destructive hover:bg-destructive-soft hover:text-destructive" onClick={onRemove} aria-label={`Remove ${label}`}>
          <Trash2 aria-hidden /> Remove
        </Button>
      </div>
      <div className="grid gap-4 sm:grid-cols-2">{children}</div>
    </div>
  );
}

function TagEditor({ label, values, onChange, max, maxLen, placeholder }: { label: string; values: string[]; onChange: (v: string[]) => void; max: number; maxLen: number; placeholder?: string }) {
  const id = useId();
  const [draft, setDraft] = useState("");
  const add = (raw: string) => {
    const parts = raw
      .split(/[,\n;]/)
      .map((p) => p.trim().slice(0, maxLen))
      .filter(Boolean);
    if (parts.length === 0) return;
    const next = [...values];
    for (const p of parts) if (next.length < max && !next.some((v) => v.toLowerCase() === p.toLowerCase())) next.push(p);
    onChange(next);
    setDraft("");
  };
  return (
    <div className="space-y-2">
      <label htmlFor={id} className="text-[13px] font-semibold">
        {label} <span className="tnum font-normal text-muted-foreground">({values.length})</span>
      </label>
      {values.length > 0 && (
        <ul className="flex flex-wrap gap-1.5">
          {values.map((v, i) => (
            <li key={`${v}-${i}`} className="inline-flex items-center gap-1 rounded-sm border border-border bg-muted py-0.5 pr-0.5 pl-2 text-xs font-medium">
              <span className="break-all">{v}</span>
              <button type="button" onClick={() => onChange(values.filter((_, j) => j !== i))} aria-label={`Remove ${v}`} className="grid size-5 place-items-center rounded-sm text-muted-foreground hover:bg-card hover:text-destructive">
                <X className="size-3" aria-hidden />
              </button>
            </li>
          ))}
        </ul>
      )}
      <div className="flex gap-2">
        <Input
          id={id}
          value={draft}
          maxLength={maxLen}
          placeholder={placeholder ?? "Type and press Enter"}
          disabled={values.length >= max}
          onChange={(e) => (/[,;]$/.test(e.target.value) ? add(e.target.value) : setDraft(e.target.value))}
          onKeyDown={(e) => {
            if (e.key === "Enter") {
              e.preventDefault();
              add(draft);
            } else if (e.key === "Backspace" && draft === "" && values.length > 0) onChange(values.slice(0, -1));
          }}
          onPaste={(e) => {
            const text = e.clipboardData.getData("text");
            if (/[,\n;]/.test(text)) {
              e.preventDefault();
              add(text);
            }
          }}
          onBlur={() => add(draft)}
        />
        <Button variant="outline" onClick={() => add(draft)} disabled={!draft.trim() || values.length >= max}>
          Add
        </Button>
      </div>
      {values.length >= max && <p className="text-xs text-muted-foreground">Maximum of {max} reached.</p>}
    </div>
  );
}

const lines = (s: string) => s.split("\n");
const cleanList = (a: string[]) => a.map((x) => x.trim()).filter(Boolean);

function clean(p: CvProfile): CvProfile {
  const t = (s: string) => s.trim();
  return {
    summary: t(p.summary),
    education: p.education.map((e) => ({ institution: t(e.institution), degree: t(e.degree), field: t(e.field), startDate: t(e.startDate), endDate: t(e.endDate), details: t(e.details) })).filter((e) => e.institution || e.degree || e.field || e.details),
    experience: p.experience.map((e) => ({ ...e, title: t(e.title), organization: t(e.organization), startDate: t(e.startDate), endDate: t(e.endDate), bullets: cleanList(e.bullets) })).filter((e) => e.title || e.organization || e.bullets.length > 0),
    technicalSkills: cleanList(p.technicalSkills),
    softSkills: cleanList(p.softSkills),
    tools: cleanList(p.tools),
    certifications: p.certifications.map((c) => ({ name: t(c.name), issuer: t(c.issuer), date: t(c.date) })).filter((c) => c.name || c.issuer),
    projects: p.projects.map((x) => ({ name: t(x.name), description: t(x.description), technologies: cleanList(x.technologies) })).filter((x) => x.name || x.description),
    languages: cleanList(p.languages),
    achievements: cleanList(p.achievements),
  };
}

export function ReviewForm({ cvId, versionId, initial, alreadyConfirmed, hasTarget }: { cvId: string; versionId: string; initial: CvProfile; alreadyConfirmed: boolean; hasTarget: boolean }) {
  const router = useRouter();
  const uid = useId();
  const [p, setP] = useState<CvProfile>(initial);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const set = <K extends keyof CvProfile>(key: K, value: CvProfile[K]) => setP((prev) => ({ ...prev, [key]: value }));
  type RowKey = "education" | "experience" | "certifications" | "projects";
  const patch = <K extends RowKey>(key: K, i: number, change: Partial<CvProfile[K][number]>) => setP((prev) => ({ ...prev, [key]: prev[key].map((row, j) => (j === i ? { ...row, ...change } : row)) }));
  const remove = (key: RowKey, i: number) => setP((prev) => ({ ...prev, [key]: prev[key].filter((_, j) => j !== i) }));

  const submit = async () => {
    setError(null);
    const cleaned = clean(p);
    const parsed = cvProfileSchema.safeParse(cleaned);
    if (!parsed.success) {
      const issue = parsed.error.issues[0];
      const section = SECTION_LABEL[String(issue?.path[0])] ?? "the form";
      const row = typeof issue?.path[1] === "number" ? ` (item ${issue.path[1] + 1})` : "";
      setError(`Something in ${section}${row} is too long or invalid. Shorten it and try again.`);
      return;
    }
    setSaving(true);
    const res = await confirmCvAction(versionId, parsed.data);
    if (!res.ok) {
      setSaving(false);
      setError(res.error);
      return;
    }
    toast.success(res.data.becameActive ? "Profile confirmed. This is now your active CV and its analysis has started." : "Profile confirmed. Analysis has started.");
    router.push(hasTarget ? `/dashboard/cvs/${cvId}?v=${versionId}` : "/dashboard/targets");
    router.refresh();
  };

  const f = (name: string, i?: number) => `${uid}-${name}${i === undefined ? "" : `-${i}`}`;

  return (
    <form
      className="space-y-6"
      onKeyDown={(e) => {
        // Enter inside a single-line field must not confirm the whole profile by accident.
        if (e.key === "Enter" && e.target instanceof HTMLInputElement) e.preventDefault();
      }}
      onSubmit={(e) => {
        e.preventDefault();
        void submit();
      }}
    >
      <Section title="Summary" hint="A short professional summary, if your CV has one.">
        <Field label="Professional summary" htmlFor={f("summary")} optional>
          <Textarea id={f("summary")} value={p.summary} maxLength={1500} rows={4} onChange={(e) => set("summary", e.target.value)} />
        </Field>
      </Section>

      <Section title="Education" count={p.education.length} onAdd={() => set("education", [...p.education, { ...blankEducation }])} addLabel="Add education" canAdd={p.education.length < 12}>
        {p.education.length === 0 && <p className="text-sm text-muted-foreground">No education entries were found in the CV. Add one if that is wrong.</p>}
        {p.education.map((e, i) => (
          <Row key={i} label={`Education ${i + 1}`} onRemove={() => remove("education", i)}>
            <Field label="Institution" htmlFor={f("edu-inst", i)}>
              <Input id={f("edu-inst", i)} value={e.institution} maxLength={200} onChange={(ev) => patch("education", i, { institution: ev.target.value })} />
            </Field>
            <Field label="Degree or qualification" htmlFor={f("edu-deg", i)}>
              <Input id={f("edu-deg", i)} value={e.degree} maxLength={200} onChange={(ev) => patch("education", i, { degree: ev.target.value })} />
            </Field>
            <Field label="Field of study" htmlFor={f("edu-field", i)}>
              <Input id={f("edu-field", i)} value={e.field} maxLength={200} onChange={(ev) => patch("education", i, { field: ev.target.value })} />
            </Field>
            <div className="grid grid-cols-2 gap-4">
              <Field label="Start" htmlFor={f("edu-start", i)}>
                <Input id={f("edu-start", i)} value={e.startDate} maxLength={40} placeholder="e.g. Sep 2021" onChange={(ev) => patch("education", i, { startDate: ev.target.value })} />
              </Field>
              <Field label="End" htmlFor={f("edu-end", i)}>
                <Input id={f("edu-end", i)} value={e.endDate} maxLength={40} placeholder="e.g. Present" onChange={(ev) => patch("education", i, { endDate: ev.target.value })} />
              </Field>
            </div>
            <Field label="Details" htmlFor={f("edu-details", i)} optional className="sm:col-span-2" hint="Grades, honours or relevant coursework.">
              <Textarea id={f("edu-details", i)} value={e.details} maxLength={600} rows={2} onChange={(ev) => patch("education", i, { details: ev.target.value })} />
            </Field>
          </Row>
        ))}
      </Section>

      <Section title="Experience" hint="Employment, internships, freelance and volunteer work." count={p.experience.length} onAdd={() => set("experience", [...p.experience, { ...blankExperience, bullets: [] }])} addLabel="Add experience" canAdd={p.experience.length < 20}>
        {p.experience.length === 0 && <p className="text-sm text-muted-foreground">No experience entries were found. That is fine if you have none yet.</p>}
        {p.experience.map((e, i) => (
          <Row key={i} label={`Experience ${i + 1}`} onRemove={() => remove("experience", i)}>
            <Field label="Job title" htmlFor={f("exp-title", i)}>
              <Input id={f("exp-title", i)} value={e.title} maxLength={200} onChange={(ev) => patch("experience", i, { title: ev.target.value })} />
            </Field>
            <Field label="Organisation" htmlFor={f("exp-org", i)}>
              <Input id={f("exp-org", i)} value={e.organization} maxLength={200} onChange={(ev) => patch("experience", i, { organization: ev.target.value })} />
            </Field>
            <Field label="Type" htmlFor={f("exp-kind", i)}>
              <Select id={f("exp-kind", i)} value={e.kind} onChange={(ev) => patch("experience", i, { kind: ev.target.value as Experience["kind"] })}>
                {KINDS.map((k) => (
                  <option key={k.value} value={k.value}>
                    {k.label}
                  </option>
                ))}
              </Select>
            </Field>
            <div className="grid grid-cols-2 gap-4">
              <Field label="Start" htmlFor={f("exp-start", i)}>
                <Input id={f("exp-start", i)} value={e.startDate} maxLength={40} onChange={(ev) => patch("experience", i, { startDate: ev.target.value })} />
              </Field>
              <Field label="End" htmlFor={f("exp-end", i)}>
                <Input id={f("exp-end", i)} value={e.endDate} maxLength={40} onChange={(ev) => patch("experience", i, { endDate: ev.target.value })} />
              </Field>
            </div>
            <Field label="Responsibilities and results" htmlFor={f("exp-bullets", i)} className="sm:col-span-2" hint="One bullet per line, up to 14.">
              <Textarea id={f("exp-bullets", i)} value={e.bullets.join("\n")} rows={Math.min(10, Math.max(3, e.bullets.length + 1))} onChange={(ev) => patch("experience", i, { bullets: lines(ev.target.value).slice(0, 14).map((b) => b.slice(0, 500)) })} />
            </Field>
          </Row>
        ))}
      </Section>

      <Section title="Skills" hint="Add or remove items. Press Enter or type a comma to add.">
        <TagEditor label="Technical skills" values={p.technicalSkills} onChange={(v) => set("technicalSkills", v)} max={60} maxLen={80} />
        <TagEditor label="Soft skills" values={p.softSkills} onChange={(v) => set("softSkills", v)} max={30} maxLen={80} />
        <TagEditor label="Tools and software" values={p.tools} onChange={(v) => set("tools", v)} max={60} maxLen={80} />
        <TagEditor label="Languages" values={p.languages} onChange={(v) => set("languages", v)} max={15} maxLen={60} placeholder="e.g. English (fluent)" />
      </Section>

      <Section title="Certifications" count={p.certifications.length} onAdd={() => set("certifications", [...p.certifications, { ...blankCertification }])} addLabel="Add certification" canAdd={p.certifications.length < 20}>
        {p.certifications.length === 0 && <p className="text-sm text-muted-foreground">No certifications were found.</p>}
        {p.certifications.map((c, i) => (
          <Row key={i} label={`Certification ${i + 1}`} onRemove={() => remove("certifications", i)}>
            <Field label="Name" htmlFor={f("cert-name", i)} className="sm:col-span-2">
              <Input id={f("cert-name", i)} value={c.name} maxLength={200} onChange={(ev) => patch("certifications", i, { name: ev.target.value })} />
            </Field>
            <Field label="Issuer" htmlFor={f("cert-issuer", i)}>
              <Input id={f("cert-issuer", i)} value={c.issuer} maxLength={200} onChange={(ev) => patch("certifications", i, { issuer: ev.target.value })} />
            </Field>
            <Field label="Date" htmlFor={f("cert-date", i)}>
              <Input id={f("cert-date", i)} value={c.date} maxLength={40} onChange={(ev) => patch("certifications", i, { date: ev.target.value })} />
            </Field>
          </Row>
        ))}
      </Section>

      <Section title="Projects" count={p.projects.length} onAdd={() => set("projects", [...p.projects, { ...blankProject, technologies: [] }])} addLabel="Add project" canAdd={p.projects.length < 15}>
        {p.projects.length === 0 && <p className="text-sm text-muted-foreground">No projects were found.</p>}
        {p.projects.map((x, i) => (
          <Row key={i} label={`Project ${i + 1}`} onRemove={() => remove("projects", i)}>
            <Field label="Project name" htmlFor={f("proj-name", i)} className="sm:col-span-2">
              <Input id={f("proj-name", i)} value={x.name} maxLength={200} onChange={(ev) => patch("projects", i, { name: ev.target.value })} />
            </Field>
            <Field label="Description" htmlFor={f("proj-desc", i)} className="sm:col-span-2">
              <Textarea id={f("proj-desc", i)} value={x.description} maxLength={800} rows={3} onChange={(ev) => patch("projects", i, { description: ev.target.value })} />
            </Field>
            <div className="sm:col-span-2">
              <TagEditor label="Technologies used" values={x.technologies} onChange={(v) => patch("projects", i, { technologies: v })} max={20} maxLen={60} />
            </div>
          </Row>
        ))}
      </Section>

      <Section title="Achievements" hint="Awards, publications or notable results. One per line, up to 20.">
        <Field label="Achievements" htmlFor={f("achievements")} optional>
          <Textarea id={f("achievements")} value={p.achievements.join("\n")} rows={Math.min(10, Math.max(3, p.achievements.length + 1))} onChange={(e) => set("achievements", lines(e.target.value).slice(0, 20).map((a) => a.slice(0, 400)))} />
        </Field>
      </Section>

      {error && (
        <Alert tone="danger" title="The profile was not confirmed">
          {error}
        </Alert>
      )}

      <div className="sticky bottom-0 z-10 -mx-4 flex flex-col gap-3 border-t border-border bg-background/95 px-4 py-4 sm:mx-0 sm:flex-row sm:items-center sm:justify-between sm:px-0">
        <p className="text-sm text-muted-foreground">By confirming, you are telling us this profile is accurate. It is what the role match, analysis and assessments are built from.</p>
        <div className="flex shrink-0 gap-2">
          <Button asChild variant="ghost">
            <Link href={`/dashboard/cvs/${cvId}`}>Cancel</Link>
          </Button>
          <Button type="submit" loading={saving}>
            {alreadyConfirmed ? "Save and re-confirm" : "Confirm profile"}
          </Button>
        </div>
      </div>
    </form>
  );
}
