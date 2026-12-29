"use client";
import { useId, useState } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Alert } from "@/components/ui/card";
import { Field, Input, Select, Textarea } from "@/components/ui/form";
import { updateProfileAction } from "@/lib/actions/account";

const EDUCATION_LEVELS = ["Secondary school", "Diploma", "Bachelor's degree (in progress)", "Bachelor's degree", "Master's degree", "Doctorate", "Other"];
const EXPERIENCE_LEVELS = ["Student", "Fresh graduate", "Entry-level", "Intermediate", "Experienced professional"];
const LANGUAGES = ["English", "Urdu", "Arabic", "French", "Spanish"];

export type ProfileFormValues = {
  name: string;
  educationLevel: string;
  experienceLevel: string;
  currentField: string;
  targetRoleText: string;
  preferredIndustry: string;
  language: string;
  objective: string;
  interests: string;
  studyHoursPerWeek: number;
};

const withCurrent = (options: string[], current: string) => (current && !options.includes(current) ? [current, ...options] : options);

export function ProfileForm({ initial, industries }: { initial: ProfileFormValues; industries: string[] }) {
  const router = useRouter();
  const uid = useId();
  const [v, setV] = useState(initial);
  const [saved, setSaved] = useState(initial);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const set = <K extends keyof ProfileFormValues>(k: K, value: ProfileFormValues[K]) => setV((p) => ({ ...p, [k]: value }));
  const dirty = JSON.stringify(v) !== JSON.stringify(saved);
  const hoursValid = Number.isInteger(v.studyHoursPerWeek) && v.studyHoursPerWeek >= 1 && v.studyHoursPerWeek <= 40;

  const submit = async () => {
    setError(null);
    if (!v.name.trim()) return setError("Enter your name.");
    if (!hoursValid) return setError("Study hours per week must be a whole number between 1 and 40.");
    setSaving(true);
    const res = await updateProfileAction({ ...v, experienceLevel: v.experienceLevel || null });
    setSaving(false);
    if (!res.ok) return setError(res.error);
    setSaved(v);
    toast.success("Career profile saved.");
    router.refresh();
  };

  return (
    <form
      className="space-y-5"
      noValidate
      onSubmit={(e) => {
        e.preventDefault();
        void submit();
      }}
    >
      <div className="grid gap-5 sm:grid-cols-2">
        <Field label="Full name" htmlFor={`${uid}-name`}>
          <Input id={`${uid}-name`} value={v.name} maxLength={100} required autoComplete="name" onChange={(e) => set("name", e.target.value)} />
        </Field>
        <Field label="Education level" htmlFor={`${uid}-edu`} optional>
          <Select id={`${uid}-edu`} value={v.educationLevel} onChange={(e) => set("educationLevel", e.target.value)}>
            <option value="">Not specified</option>
            {withCurrent(EDUCATION_LEVELS, v.educationLevel).map((o) => (
              <option key={o}>{o}</option>
            ))}
          </Select>
        </Field>
        <Field label="Experience level" htmlFor={`${uid}-exp`} optional hint="Used to pitch assessment difficulty at the right starting level.">
          <Select id={`${uid}-exp`} value={v.experienceLevel} onChange={(e) => set("experienceLevel", e.target.value)}>
            <option value="">Not specified</option>
            {EXPERIENCE_LEVELS.map((o) => (
              <option key={o}>{o}</option>
            ))}
          </Select>
        </Field>
        <Field label="Current field" htmlFor={`${uid}-field`} optional hint="What you study or work in today.">
          <Input id={`${uid}-field`} value={v.currentField} maxLength={120} onChange={(e) => set("currentField", e.target.value)} />
        </Field>
        <Field label="Role you are aiming for" htmlFor={`${uid}-role`} optional hint="In your own words. Your assessed target role is set under Target Roles.">
          <Input id={`${uid}-role`} value={v.targetRoleText} maxLength={120} onChange={(e) => set("targetRoleText", e.target.value)} />
        </Field>
        <Field label="Preferred industry" htmlFor={`${uid}-ind`} optional>
          <Input id={`${uid}-ind`} value={v.preferredIndustry} maxLength={120} list={`${uid}-industries`} onChange={(e) => set("preferredIndustry", e.target.value)} />
          <datalist id={`${uid}-industries`}>
            {industries.map((i) => (
              <option key={i} value={i} />
            ))}
          </datalist>
        </Field>
        <Field label="Assessment language" htmlFor={`${uid}-lang`} hint="Questions and feedback are generated in this language.">
          <Select id={`${uid}-lang`} value={v.language} onChange={(e) => set("language", e.target.value)}>
            {withCurrent(LANGUAGES, v.language).map((o) => (
              <option key={o}>{o}</option>
            ))}
          </Select>
        </Field>
        <Field label="Study hours per week" htmlFor={`${uid}-hours`} hint="Your learning roadmap is paced to this. Between 1 and 40." error={hoursValid ? undefined : "Enter a whole number between 1 and 40."}>
          <Input id={`${uid}-hours`} type="number" inputMode="numeric" min={1} max={40} step={1} value={Number.isNaN(v.studyHoursPerWeek) ? "" : v.studyHoursPerWeek} aria-invalid={!hoursValid} onChange={(e) => set("studyHoursPerWeek", e.target.value === "" ? Number.NaN : Number(e.target.value))} />
        </Field>
      </div>
      <Field label="Career objective" htmlFor={`${uid}-obj`} optional hint={`${v.objective.length} / 600`}>
        <Textarea id={`${uid}-obj`} value={v.objective} maxLength={600} rows={3} onChange={(e) => set("objective", e.target.value)} />
      </Field>
      <Field label="Career interests" htmlFor={`${uid}-int`} optional hint={`Topics, industries or kinds of work that interest you. ${v.interests.length} / 600`}>
        <Textarea id={`${uid}-int`} value={v.interests} maxLength={600} rows={3} onChange={(e) => set("interests", e.target.value)} />
      </Field>

      {error && <Alert tone="danger" title="Not saved">{error}</Alert>}

      <div className="flex flex-wrap items-center justify-end gap-3">
        {dirty && <span className="text-xs text-muted-foreground">Unsaved changes</span>}
        <Button variant="ghost" disabled={!dirty || saving} onClick={() => { setV(saved); setError(null); }}>
          Reset
        </Button>
        <Button type="submit" loading={saving} disabled={!dirty}>
          Save profile
        </Button>
      </div>
    </form>
  );
}
