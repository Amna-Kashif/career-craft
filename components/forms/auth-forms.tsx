"use client";
import { useEffect, useId, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { toast } from "sonner";
import { Eye, EyeOff, MailCheck } from "lucide-react";
import { authClient } from "@/lib/auth/client";
import { Alert } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Checkbox, Field, Input } from "@/components/ui/form";

const PASSWORD_MIN = 10;
const PASSWORD_MAX = 128;
const GENERIC_ERROR = "Something went wrong. Please try again.";

const emailSchema = z.string().trim().min(1, "Enter your email address.").max(254, "That email address is too long.").pipe(z.email("Enter a valid email address."));
const newPasswordSchema = z
  .string()
  .min(PASSWORD_MIN, `Use at least ${PASSWORD_MIN} characters.`)
  .max(PASSWORD_MAX, `Use at most ${PASSWORD_MAX} characters.`);

type ClientError = { message?: string; code?: string; status?: number } | null | undefined;
const messageOf = (error: ClientError, fallback = GENERIC_ERROR) => (error?.message && error.message.trim() ? error.message : fallback);
const isUnverified = (error: ClientError) => error?.code === "EMAIL_NOT_VERIFIED" || (error?.status === 403 && /not verified/i.test(error?.message ?? ""));

/** Only same-origin absolute paths are accepted, which prevents open redirects through `?next=`. */
export function safeNextPath(next: string | undefined | null, fallback = "/dashboard") {
  if (!next || !next.startsWith("/") || next.startsWith("//") || next.includes("\\") || /[\u0000-\u001f]/.test(next)) return fallback;
  return next;
}

/* ───────────────────────────── Password input ───────────────────────────── */

// React 19 passes `ref` as a regular prop, so it reaches the underlying <input> through the spread.
function PasswordInput(props: Omit<React.ComponentProps<"input">, "type">) {
  const [visible, setVisible] = useState(false);
  return (
    <div className="relative">
      <Input {...props} type={visible ? "text" : "password"} className="pr-11" />
      <button
        type="button"
        onClick={() => setVisible((v) => !v)}
        aria-label={visible ? "Hide password" : "Show password"}
        aria-pressed={visible}
        className="absolute top-1/2 right-1 grid size-8 -translate-y-1/2 place-items-center rounded-md text-muted-foreground transition-colors hover:text-foreground"
      >
        {visible ? <EyeOff className="size-4" aria-hidden /> : <Eye className="size-4" aria-hidden />}
      </button>
    </div>
  );
}

function FormHeading({ eyebrow, title, children }: { eyebrow: string; title: string; children?: React.ReactNode }) {
  return (
    <div className="mb-8">
      <p className="eyebrow">{eyebrow}</p>
      <h1 className="display mt-3 text-[32px] sm:text-4xl">{title}</h1>
      {children && <p className="mt-3 text-[15px] leading-relaxed text-muted-foreground">{children}</p>}
    </div>
  );
}

const textLink = "font-semibold text-primary underline underline-offset-4 hover:no-underline";

/* ───────────────────────────── Sign up ───────────────────────────── */

const signUpSchema = z.object({
  name: z.string().trim().min(2, "Enter your full name.").max(100, "Use at most 100 characters."),
  email: emailSchema,
  password: newPasswordSchema,
  consent: z.boolean().refine((v) => v, "Please acknowledge the privacy notice to continue."),
});
type SignUpValues = z.infer<typeof signUpSchema>;

export function SignUpForm() {
  const router = useRouter();
  const id = useId();
  const [serverError, setServerError] = useState<string | null>(null);
  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<SignUpValues>({ resolver: zodResolver(signUpSchema), defaultValues: { name: "", email: "", password: "", consent: false } });

  const onSubmit = handleSubmit(async (values) => {
    setServerError(null);
    try {
      const { data, error } = await authClient.signUp.email({ name: values.name, email: values.email, password: values.password, callbackURL: "/onboarding" });
      if (error) {
        setServerError(messageOf(error, "We could not create your account. Please try again."));
        return;
      }
      // No session token means the server requires email verification before signing in.
      if (!data?.token) {
        router.push(`/verify-email?email=${encodeURIComponent(values.email)}`);
        return;
      }
      router.push("/onboarding");
      router.refresh();
    } catch {
      setServerError(GENERIC_ERROR);
    }
  });

  return (
    <div>
      <FormHeading eyebrow="Create account" title="Start with your CV.">
        Create an account to analyse your CV and begin your assessments.
      </FormHeading>
      <form onSubmit={onSubmit} noValidate className="space-y-5">
        {serverError && <Alert tone="danger" title={serverError} />}
        <Field label="Full name" htmlFor={`${id}-name`} error={errors.name?.message}>
          <Input id={`${id}-name`} autoComplete="name" aria-invalid={Boolean(errors.name)} {...register("name")} />
        </Field>
        <Field label="Email" htmlFor={`${id}-email`} error={errors.email?.message}>
          <Input id={`${id}-email`} type="email" inputMode="email" autoComplete="email" aria-invalid={Boolean(errors.email)} {...register("email")} />
        </Field>
        <Field label="Password" htmlFor={`${id}-password`} error={errors.password?.message} hint={`At least ${PASSWORD_MIN} characters.`}>
          <PasswordInput id={`${id}-password`} autoComplete="new-password" aria-invalid={Boolean(errors.password)} {...register("password")} />
        </Field>
        <div className="space-y-1.5">
          <label htmlFor={`${id}-consent`} className="flex cursor-pointer items-start gap-3 rounded-md border border-border bg-card p-3.5 text-[13px] leading-relaxed">
            <Checkbox id={`${id}-consent`} className="mt-0.5" aria-invalid={Boolean(errors.consent)} aria-describedby={errors.consent ? `${id}-consent-error` : undefined} {...register("consent")} />
            <span>I understand my CV will be processed by AI to produce analysis and assessments, and that I can delete my data at any time.</span>
          </label>
          {errors.consent && (
            <p id={`${id}-consent-error`} role="alert" className="text-xs font-medium text-destructive">
              {errors.consent.message}
            </p>
          )}
        </div>
        <Button type="submit" size="lg" className="w-full" loading={isSubmitting}>
          Create account
        </Button>
      </form>
      <p className="mt-6 text-sm text-muted-foreground">
        Already have an account?{" "}
        <Link href="/sign-in" className={textLink}>
          Sign in
        </Link>
      </p>
    </div>
  );
}

/* ───────────────────────────── Sign in ───────────────────────────── */

const signInSchema = z.object({
  email: emailSchema,
  password: z.string().min(1, "Enter your password.").max(PASSWORD_MAX, "That password is too long."),
});
type SignInValues = z.infer<typeof signInSchema>;

export function SignInForm({ next }: { next?: string }) {
  const router = useRouter();
  const id = useId();
  const destination = safeNextPath(next);
  const [serverError, setServerError] = useState<string | null>(null);
  const [unverifiedEmail, setUnverifiedEmail] = useState<string | null>(null);
  const [resending, setResending] = useState(false);
  const [resent, setResent] = useState(false);
  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<SignInValues>({ resolver: zodResolver(signInSchema), defaultValues: { email: "", password: "" } });

  const onSubmit = handleSubmit(async (values) => {
    setServerError(null);
    setUnverifiedEmail(null);
    setResent(false);
    try {
      const { error } = await authClient.signIn.email({ email: values.email, password: values.password });
      if (error) {
        if (isUnverified(error)) {
          setUnverifiedEmail(values.email);
          setServerError("Your email address has not been verified yet.");
        } else {
          setServerError(messageOf(error, "Incorrect email or password."));
        }
        return;
      }
      router.push(destination);
      router.refresh();
    } catch {
      setServerError(GENERIC_ERROR);
    }
  });

  const resend = async () => {
    if (!unverifiedEmail) return;
    setResending(true);
    try {
      const { error } = await authClient.sendVerificationEmail({ email: unverifiedEmail, callbackURL: destination });
      if (error) toast.error(messageOf(error, "We could not send the email. Please try again shortly."));
      else setResent(true);
    } catch {
      toast.error(GENERIC_ERROR);
    } finally {
      setResending(false);
    }
  };

  return (
    <div>
      <FormHeading eyebrow="Sign in" title="Welcome back.">
        Pick up where you left off.
      </FormHeading>
      <form onSubmit={onSubmit} noValidate className="space-y-5">
        {serverError && (
          <Alert tone="danger" title={serverError}>
            {unverifiedEmail &&
              (resent ? (
                <p>A new verification link has been sent. Check your inbox, then sign in again.</p>
              ) : (
                <div className="space-y-2">
                  <p>Open the verification link we emailed you, or request a new one.</p>
                  <Button type="button" variant="outline" size="sm" onClick={resend} loading={resending}>
                    Resend verification email
                  </Button>
                </div>
              ))}
          </Alert>
        )}
        <Field label="Email" htmlFor={`${id}-email`} error={errors.email?.message}>
          <Input id={`${id}-email`} type="email" inputMode="email" autoComplete="email" aria-invalid={Boolean(errors.email)} {...register("email")} />
        </Field>
        <div className="space-y-1.5">
          <Field label="Password" htmlFor={`${id}-password`} error={errors.password?.message}>
            <PasswordInput id={`${id}-password`} autoComplete="current-password" aria-invalid={Boolean(errors.password)} {...register("password")} />
          </Field>
          <p className="text-right text-[13px]">
            <Link href="/forgot-password" className={textLink}>
              Forgot your password?
            </Link>
          </p>
        </div>
        <Button type="submit" size="lg" className="w-full" loading={isSubmitting}>
          Sign in
        </Button>
      </form>
      <p className="mt-6 text-sm text-muted-foreground">
        New to CareerCraft AI?{" "}
        <Link href="/sign-up" className={textLink}>
          Create an account
        </Link>
      </p>
    </div>
  );
}

/* ───────────────────────────── Forgot password ───────────────────────────── */

const forgotSchema = z.object({ email: emailSchema });
type ForgotValues = z.infer<typeof forgotSchema>;

export function ForgotPasswordForm() {
  const id = useId();
  const [sent, setSent] = useState(false);
  const [serverError, setServerError] = useState<string | null>(null);
  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<ForgotValues>({ resolver: zodResolver(forgotSchema), defaultValues: { email: "" } });

  const onSubmit = handleSubmit(async (values) => {
    setServerError(null);
    try {
      const { error } = await authClient.requestPasswordReset({ email: values.email, redirectTo: "/reset-password" });
      // Rate limiting is the only failure surfaced; anything else gets the same neutral reply so
      // the form never reveals whether an account exists.
      if (error?.status === 429) {
        setServerError("Too many requests. Please wait a minute and try again.");
        return;
      }
      setSent(true);
    } catch {
      setServerError("We could not reach the server. Check your connection and try again.");
    }
  });

  return (
    <div>
      <FormHeading eyebrow="Password reset" title="Forgot your password?">
        Enter the email address you signed up with and we will send you a link to choose a new one.
      </FormHeading>
      {sent ? (
        <Alert tone="success" title="Check your inbox">
          If an account exists for that address, a reset link is on its way.
        </Alert>
      ) : (
        <form onSubmit={onSubmit} noValidate className="space-y-5">
          {serverError && <Alert tone="danger" title={serverError} />}
          <Field label="Email" htmlFor={`${id}-email`} error={errors.email?.message}>
            <Input id={`${id}-email`} type="email" inputMode="email" autoComplete="email" aria-invalid={Boolean(errors.email)} {...register("email")} />
          </Field>
          <Button type="submit" size="lg" className="w-full" loading={isSubmitting}>
            Send reset link
          </Button>
        </form>
      )}
      <p className="mt-6 text-sm text-muted-foreground">
        Remembered it?{" "}
        <Link href="/sign-in" className={textLink}>
          Back to sign in
        </Link>
      </p>
    </div>
  );
}

/* ───────────────────────────── Reset password ───────────────────────────── */

const resetSchema = z
  .object({ password: newPasswordSchema, confirm: z.string().min(1, "Re-enter your new password.") })
  .refine((v) => v.password === v.confirm, { path: ["confirm"], message: "The passwords do not match." });
type ResetValues = z.infer<typeof resetSchema>;

export function ResetPasswordForm({ token, linkError }: { token?: string; linkError?: string }) {
  const router = useRouter();
  const id = useId();
  const [serverError, setServerError] = useState<string | null>(null);
  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<ResetValues>({ resolver: zodResolver(resetSchema), defaultValues: { password: "", confirm: "" } });

  const onSubmit = handleSubmit(async (values) => {
    if (!token) return;
    setServerError(null);
    try {
      const { error } = await authClient.resetPassword({ newPassword: values.password, token });
      if (error) {
        setServerError(messageOf(error, "This reset link is invalid or has expired. Request a new one."));
        return;
      }
      toast.success("Password updated. Sign in with your new password.");
      router.push("/sign-in");
    } catch {
      setServerError(GENERIC_ERROR);
    }
  });

  if (!token || linkError) {
    return (
      <div>
        <FormHeading eyebrow="Password reset" title="This link cannot be used." />
        <Alert tone="danger" title="The reset link is invalid or has expired.">
          Reset links work once and expire after an hour. Request a new one to continue.
        </Alert>
        <Button asChild size="lg" className="mt-6 w-full">
          <Link href="/forgot-password">Request a new link</Link>
        </Button>
      </div>
    );
  }

  return (
    <div>
      <FormHeading eyebrow="Password reset" title="Choose a new password.">
        You will be signed out of other devices once it is changed.
      </FormHeading>
      <form onSubmit={onSubmit} noValidate className="space-y-5">
        {serverError && (
          <Alert tone="danger" title={serverError}>
            <Link href="/forgot-password">Request a new reset link</Link>
          </Alert>
        )}
        <Field label="New password" htmlFor={`${id}-password`} error={errors.password?.message} hint={`At least ${PASSWORD_MIN} characters.`}>
          <PasswordInput id={`${id}-password`} autoComplete="new-password" aria-invalid={Boolean(errors.password)} {...register("password")} />
        </Field>
        <Field label="Confirm new password" htmlFor={`${id}-confirm`} error={errors.confirm?.message}>
          <PasswordInput id={`${id}-confirm`} autoComplete="new-password" aria-invalid={Boolean(errors.confirm)} {...register("confirm")} />
        </Field>
        <Button type="submit" size="lg" className="w-full" loading={isSubmitting}>
          Update password
        </Button>
      </form>
    </div>
  );
}

/* ───────────────────────────── Verify email ───────────────────────────── */

const RESEND_COOLDOWN = 60;
const verifySchema = z.object({ email: emailSchema });
type VerifyValues = z.infer<typeof verifySchema>;

export function VerifyEmailPanel({ email }: { email?: string }) {
  const id = useId();
  // Arriving with an address means an email was just sent, so the cooldown starts immediately.
  const [cooldown, setCooldown] = useState(email ? RESEND_COOLDOWN : 0);
  const [serverError, setServerError] = useState<string | null>(null);
  const [resent, setResent] = useState(false);
  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<VerifyValues>({ resolver: zodResolver(verifySchema), defaultValues: { email: email ?? "" } });

  const ticking = cooldown > 0;
  useEffect(() => {
    if (!ticking) return;
    const t = setInterval(() => setCooldown((s) => Math.max(0, s - 1)), 1000);
    return () => clearInterval(t);
  }, [ticking]);

  const onSubmit = handleSubmit(async (values) => {
    setServerError(null);
    setResent(false);
    try {
      const { error } = await authClient.sendVerificationEmail({ email: values.email, callbackURL: "/onboarding" });
      if (error) {
        setServerError(error.status === 429 ? "Too many requests. Please wait a minute and try again." : messageOf(error, "We could not send the email. Please try again shortly."));
        return;
      }
      setResent(true);
      setCooldown(RESEND_COOLDOWN);
    } catch {
      setServerError(GENERIC_ERROR);
    }
  });

  return (
    <div>
      <div className="mb-6 grid size-11 place-items-center rounded-md border border-border bg-card text-primary">
        <MailCheck className="size-5" aria-hidden />
      </div>
      <FormHeading eyebrow="One more step" title="Verify your email.">
        {email ? (
          <>
            We sent a verification link to <span className="font-semibold break-all text-foreground">{email}</span>. Open it to activate your account and continue
            to setup.
          </>
        ) : (
          "We sent a verification link to your email address. Open it to activate your account and continue to setup."
        )}
      </FormHeading>
      <form onSubmit={onSubmit} noValidate className="space-y-5">
        {serverError && <Alert tone="danger" title={serverError} />}
        {resent && !serverError && (
          <Alert tone="success" title="Verification email sent">
            It can take a minute to arrive. Check your spam folder if you do not see it.
          </Alert>
        )}
        {email ? (
          <input type="hidden" {...register("email")} />
        ) : (
          <Field label="Email" htmlFor={`${id}-email`} error={errors.email?.message} hint="Enter the address you signed up with to receive a new link.">
            <Input id={`${id}-email`} type="email" inputMode="email" autoComplete="email" aria-invalid={Boolean(errors.email)} {...register("email")} />
          </Field>
        )}
        <Button type="submit" variant="outline" size="lg" className="w-full" loading={isSubmitting} disabled={ticking}>
          {ticking ? <span className="tnum">Resend available in {cooldown}s</span> : "Resend verification email"}
        </Button>
      </form>
      <p className="mt-6 text-sm text-muted-foreground">
        Already verified?{" "}
        <Link href="/sign-in" className={textLink}>
          Sign in
        </Link>
      </p>
    </div>
  );
}
