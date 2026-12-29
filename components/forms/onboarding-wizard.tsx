"use client";
import { useEffect, useId, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { useForm, useWatch } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { toast } from "sonner";
import { ArrowLeft, ArrowRight, Check } from "lucide-react";
import { authClient } from "@/lib/auth/client";
import { completeOnboarding } from "@/lib/actions/onboarding";
import { Alert } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Field, Input, Select, Textarea } from "@/components/ui/form";
import { cn } from "@/lib/utils";

const EDUCATION_LEVELS = ["Secondary school", "Diploma", "Bachelor's degree (in progress)", "Bachelor's degree", "Master's degree", "Doctorate", "Other"];
const EXPERIENCE_LEVELS = ["Student", "Fresh graduate", "Entry-level", "Intermediate", "Experienced professional"];
const INDUSTRIES = ["Finance and Accounting", "Technology", "Business and Management", "Other"];
const LANGUAGES = ["English", "Urdu", "Arabic", "French", "Spanish"];

const STEPS = [
  { title: "About you", description: "The basics we use to pitch assessments at the right level." },
  { title: "Direction", description: "Where you are now and the role you are working towards." },
  { title: "Preferences", description: "How you would like assessments delivered, and what you are aiming for." },
] as const;

const schema = z.object({
  name: z.string().trim().min(1, "Enter your full name.").max(100, "Use at most 100 characters."),
  educationLevel: z.string(),
  experienceLevel: z.string().min(1, "Select your experience level."),
  currentField: z.string().trim().max(120, "Use at most 120 characters."),
  targetRoleText: z.string().trim().max(120, "Use at most 120 characters."),
  preferredIndustry: z.string(),
  language: z.string(),
  objective: z.string().trim().max(600, "Use at most 600 characters."),
});
export type OnboardingValues = z.infer<typeof schema>;

const STEP_FIELDS: (keyof OnboardingValues)[][] = [
  ["name", "educationLevel", "experienceLevel"],
  ["currentField", "targetRoleText", "preferredIndustry"],
  ["language", "objective"],
];

const oneOf = (value: string, options: string[], fallback = "") => (options.includes(value) ? value : fallback);

export function OnboardingWizard({ initial }: { initial: OnboardingValues }) {
  const router = useRouter();
  const id = useId();
  const [step, setStep] = useState(0);
  const [serverError, setServerError] = useState<string | null>(null);
  const headingRef = useRef<HTMLHeadingElement>(null);
  const mounted = useRef(false);

  const {
    register,
    handleSubmit,
    trigger,
    control,
    formState: { errors, isSubmitting },
  } = useForm<OnboardingValues>({
    resolver: zodResolver(schema),
    defaultValues: {
      ...initial,
      educationLevel: oneOf(initial.educationLevel, EDUCATION_LEVELS),
      experienceLevel: oneOf(initial.experienceLevel, EXPERIENCE_LEVELS),
      preferredIndustry: oneOf(initial.preferredIndustry, INDUSTRIES),
      language: oneOf(initial.language, LANGUAGES, "English"),
    },
  });

  // Move focus to the step heading when the step changes so keyboard and screen-reader users follow along.
  useEffect(() => {
    if (!mounted.current) {
      mounted.current = true;
      return;
    }
    headingRef.current?.focus();
  }, [step]);

  const last = step === STEPS.length - 1;
  const objectiveLength = useWatch({ control, name: "objective" })?.length ?? 0;

  const submit = handleSubmit(
    async (values) => {
      setServerError(null);
      try {
        const result = await completeOnboarding(values);
        if (!result.ok) {
          setServerError(result.error);
          return;
        }
        toast.success("Profile saved. Next, upload your CV.");
        router.push(result.data.next);
        router.refresh();
      } catch {
        setServerError("We could not save your details. Check your connection and try again.");
      }
    },
    (invalid) => {
      // Send the user back to the first step that still has a problem.
      const first = STEP_FIELDS.findIndex((fields) => fields.some((f) => invalid[f]));
      if (first >= 0) setStep(first);
    },
  );

  const goNext = async () => {
    if (await trigger(STEP_FIELDS[step], { shouldFocus: true })) setStep((s) => Math.min(s + 1, STEPS.length - 1));
  };

  const onFormSubmit = (e: React.FormEvent<HTMLFormElement>) => {
    if (last) return submit(e);
    e.preventDefault();
    void goNext();
  };

  return (
    <div>
      <p className="eyebrow">Welcome to CareerCraft AI</p>
      <h1 className="display mt-3 text-[32px] sm:text-[40px]">Set up your profile.</h1>
      <p className="mt-3 max-w-xl text-[15px] leading-relaxed text-muted-foreground">
        Three short steps. Only your name and experience level are required, and you can update everything later in Career Profile.
      </p>

      <ol aria-label="Setup progress" className="mt-8 grid grid-cols-3 gap-2 sm:gap-3">
        {STEPS.map((s, i) => {
          const done = i < step;
          const current = i === step;
          return (
            <li key={s.title} aria-current={current ? "step" : undefined}>
              <span aria-hidden className={cn("block h-1 rounded-full transition-colors", done || current ? "bg-primary" : "bg-border")} />
              <span className="mt-3 flex items-center gap-2">
                <span
                  aria-hidden
                  className={cn(
                    "tnum grid size-6 shrink-0 place-items-center rounded-full border text-[11px] font-bold",
                    done && "border-primary bg-primary text-primary-foreground",
                    current && "border-primary text-foreground",
                    !done && !current && "border-border text-muted-foreground",
                  )}
                >
                  {done ? <Check className="size-3" /> : `0${i + 1}`.slice(-2)}
                </span>
                <span className={cn("truncate text-[13px] font-semibold", current || done ? "text-foreground" : "text-muted-foreground")}>
                  <span className="sr-only">
                    Step {i + 1} of {STEPS.length}:{" "}
                  </span>
                  {s.title}
                  {done && <span className="sr-only"> (completed)</span>}
                </span>
              </span>
            </li>
          );
        })}
      </ol>

      <form onSubmit={onFormSubmit} noValidate className="mt-8 rounded-lg border border-border bg-card shadow-soft">
        <div className="border-b border-border p-5 sm:p-7">
          <p className="eyebrow tnum">
            Step {step + 1} of {STEPS.length}
          </p>
          <h2 ref={headingRef} tabIndex={-1} className="mt-2 font-serif text-2xl font-medium tracking-tight outline-none">
            {STEPS[step].title}
          </h2>
          <p className="mt-1 text-sm text-muted-foreground">{STEPS[step].description}</p>
        </div>

        <div className="space-y-6 p-5 sm:p-7">
          {serverError && <Alert tone="danger" title={serverError} />}

          {/* Every step stays mounted so values persist; inactive steps are hidden from all users. */}
          <div hidden={step !== 0} className="space-y-6">
            <Field label="Full name" htmlFor={`${id}-name`} error={errors.name?.message}>
              <Input id={`${id}-name`} autoComplete="name" maxLength={100} aria-required aria-invalid={Boolean(errors.name)} {...register("name")} />
            </Field>
            <Field label="Current education level" htmlFor={`${id}-education`} optional>
              <Select id={`${id}-education`} {...register("educationLevel")}>
                <option value="">Select a level</option>
                {EDUCATION_LEVELS.map((o) => (
                  <option key={o} value={o}>
                    {o}
                  </option>
                ))}
              </Select>
            </Field>
            <fieldset aria-describedby={errors.experienceLevel ? `${id}-experience-error` : undefined}>
              <legend className="text-[13px] font-semibold text-foreground">Experience level</legend>
              <div className="mt-2 grid gap-2 sm:grid-cols-2">
                {EXPERIENCE_LEVELS.map((o) => (
                  <label
                    key={o}
                    className="flex cursor-pointer items-center gap-3 rounded-md border border-input bg-card px-3.5 py-3 text-sm font-medium transition-colors hover:bg-accent has-checked:border-primary has-checked:bg-accent has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-ring"
                  >
                    <input type="radio" value={o} className="size-4 shrink-0 accent-[var(--primary)] outline-none" {...register("experienceLevel")} />
                    {o}
                  </label>
                ))}
              </div>
              {errors.experienceLevel && (
                <p id={`${id}-experience-error`} role="alert" className="mt-1.5 text-xs font-medium text-destructive">
                  {errors.experienceLevel.message}
                </p>
              )}
            </fieldset>
          </div>

          <div hidden={step !== 1} className="space-y-6">
            <Field label="Current profession or field" htmlFor={`${id}-field`} optional error={errors.currentField?.message} hint="For example: Accounting student, Junior web developer.">
              <Input id={`${id}-field`} maxLength={120} autoComplete="organization-title" aria-invalid={Boolean(errors.currentField)} {...register("currentField")} />
            </Field>
            <Field
              label="Target job role"
              htmlFor={`${id}-role`}
              optional
              error={errors.targetRoleText?.message}
              hint="A working title is fine. You will choose a role or paste a job description after uploading your CV."
            >
              <Input id={`${id}-role`} maxLength={120} aria-invalid={Boolean(errors.targetRoleText)} {...register("targetRoleText")} />
            </Field>
            <Field label="Preferred industry" htmlFor={`${id}-industry`} optional>
              <Select id={`${id}-industry`} {...register("preferredIndustry")}>
                <option value="">Select an industry</option>
                {INDUSTRIES.map((o) => (
                  <option key={o} value={o}>
                    {o}
                  </option>
                ))}
              </Select>
            </Field>
          </div>

          <div hidden={step !== 2} className="space-y-6">
            <Field label="Preferred assessment language" htmlFor={`${id}-language`} optional hint="Defaults to English.">
              <Select id={`${id}-language`} {...register("language")}>
                {LANGUAGES.map((o) => (
                  <option key={o} value={o}>
                    {o}
                  </option>
                ))}
              </Select>
            </Field>
            <Field
              label="Career objective"
              htmlFor={`${id}-objective`}
              optional
              error={errors.objective?.message}
              hint={`What you want from your next role, in a sentence or two. ${objectiveLength}/600`}
            >
              <Textarea id={`${id}-objective`} rows={4} maxLength={600} aria-invalid={Boolean(errors.objective)} {...register("objective")} />
            </Field>
          </div>
        </div>

        <div className="flex flex-col-reverse gap-3 border-t border-border p-5 sm:flex-row sm:items-center sm:justify-between sm:px-7">
          <div>
            {step > 0 && (
              <Button type="button" variant="ghost" onClick={() => setStep((s) => Math.max(0, s - 1))} disabled={isSubmitting} className="w-full sm:w-auto">
                <ArrowLeft aria-hidden /> Back
              </Button>
            )}
          </div>
          <div className="flex flex-col-reverse gap-3 sm:flex-row sm:items-center">
            {step > 0 && !last && (
              <Button type="button" variant="outline" onClick={() => void submit()} disabled={isSubmitting}>
                Skip for now
              </Button>
            )}
            {last ? (
              <Button type="submit" loading={isSubmitting}>
                Finish setup
              </Button>
            ) : (
              <Button type="submit" disabled={isSubmitting}>
                Continue <ArrowRight aria-hidden />
              </Button>
            )}
          </div>
        </div>
      </form>

      <p className="mt-5 text-[13px] leading-relaxed text-muted-foreground">
        {step === 0
          ? "Name and experience level are required. Everything after this step is optional."
          : "Everything on this step is optional. “Skip for now” saves what you have entered so far, and you can complete the rest later in Career Profile."}
      </p>
    </div>
  );
}

export function SignOutLink() {
  const router = useRouter();
  const [pending, setPending] = useState(false);
  const signOut = async () => {
    setPending(true);
    try {
      await authClient.signOut();
      router.push("/");
      router.refresh();
    } catch {
      toast.error("We could not sign you out. Please try again.");
      setPending(false);
    }
  };
  return (
    <Button type="button" variant="ghost" size="sm" onClick={signOut} loading={pending}>
      Sign out
    </Button>
  );
}
