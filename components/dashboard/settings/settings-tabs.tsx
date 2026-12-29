"use client";
import { useEffect, useId, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { toast } from "sonner";
import { Download, LogOut, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Alert, Badge, Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Field, Input, Switch } from "@/components/ui/form";
import { Dialog, DialogClose, DialogContent, Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/overlay";
import { deleteAccountAction, updateNotificationPrefsAction } from "@/lib/actions/account";
import { authClient } from "@/lib/auth/client";
import type { NotificationPrefs } from "@/lib/db/schema";
import { formatDateTime } from "@/lib/utils";

const TABS = ["account", "security", "notifications", "privacy", "danger"] as const;
type TabKey = (typeof TABS)[number];

const MIN_PASSWORD = 10;

/* ───────────────────────────── Account ───────────────────────────── */

function AccountTab({ user, emailConfigured }: { user: { name: string; email: string; emailVerified: boolean }; emailConfigured: boolean }) {
  const [sending, setSending] = useState(false);
  const resend = async () => {
    setSending(true);
    const { error } = await authClient.sendVerificationEmail({ email: user.email, callbackURL: "/dashboard/settings" });
    setSending(false);
    if (error) return void toast.error(error.message ?? "The verification email could not be sent.");
    toast.success(`Verification email sent to ${user.email}.`);
  };
  return (
    <Card>
      <CardHeader>
        <CardTitle>Account</CardTitle>
        <CardDescription>Your sign-in identity.</CardDescription>
      </CardHeader>
      <CardContent>
        <dl className="divide-y divide-border border-y border-border text-sm">
          <div className="flex flex-col gap-1 py-3.5 sm:flex-row sm:items-center sm:gap-6">
            <dt className="w-40 shrink-0 text-muted-foreground">Name</dt>
            <dd className="min-w-0 flex-1 font-semibold break-words">{user.name}</dd>
            <dd>
              <Link href="/dashboard/profile" className="text-sm font-semibold text-primary hover:underline">
                Edit in Career Profile
              </Link>
            </dd>
          </div>
          <div className="flex flex-col gap-1 py-3.5 sm:flex-row sm:items-center sm:gap-6">
            <dt className="w-40 shrink-0 text-muted-foreground">Email</dt>
            <dd className="min-w-0 flex-1 font-semibold break-all">{user.email}</dd>
            <dd className="text-xs text-muted-foreground">Cannot be changed here</dd>
          </div>
          <div className="flex flex-col gap-2 py-3.5 sm:flex-row sm:items-center sm:gap-6">
            <dt className="w-40 shrink-0 text-muted-foreground">Email verification</dt>
            <dd className="min-w-0 flex-1">{user.emailVerified ? <Badge tone="success">Verified</Badge> : <Badge tone="warning">Not verified</Badge>}</dd>
            {!user.emailVerified && emailConfigured && (
              <dd>
                <Button size="sm" variant="outline" loading={sending} onClick={resend}>
                  Send verification email
                </Button>
              </dd>
            )}
          </div>
        </dl>
        {!user.emailVerified && !emailConfigured && <p className="mt-3 text-sm text-muted-foreground">Email sending is not configured on this server, so a verification email cannot be sent. Your account works normally without it.</p>}
      </CardContent>
    </Card>
  );
}

/* ───────────────────────────── Security ───────────────────────────── */

type SessionRow = { id: string; token: string; createdAt: Date; userAgent?: string | null };

function describeAgent(ua?: string | null) {
  if (!ua) return "Unknown device";
  const browser = /Edg\//.test(ua) ? "Edge" : /OPR\//.test(ua) ? "Opera" : /Firefox\//.test(ua) ? "Firefox" : /Chrome\//.test(ua) ? "Chrome" : /Safari\//.test(ua) ? "Safari" : "Browser";
  const os = /Windows/.test(ua) ? "Windows" : /Android/.test(ua) ? "Android" : /iPhone|iPad/.test(ua) ? "iOS" : /Mac OS X/.test(ua) ? "macOS" : /Linux/.test(ua) ? "Linux" : "";
  return os ? `${browser} on ${os}` : browser;
}

function SecurityTab() {
  const uid = useId();
  const [current, setCurrent] = useState("");
  const [next, setNext] = useState("");
  const [confirm, setConfirm] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState(false);
  const [sessions, setSessions] = useState<SessionRow[] | null>(null);
  const [sessionsError, setSessionsError] = useState(false);
  const [currentToken, setCurrentToken] = useState<string | null>(null);
  const [revoking, setRevoking] = useState(false);

  const loadSessions = async () => {
    const [list, me] = await Promise.all([authClient.listSessions(), authClient.getSession()]);
    if (list.error || !list.data) return setSessionsError(true);
    setSessionsError(false);
    setSessions(list.data as SessionRow[]);
    setCurrentToken(me.data?.session.token ?? null);
  };
  useEffect(() => {
    // Loads the session list from the auth server on mount.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void loadSessions();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const change = async () => {
    setError(null);
    setDone(false);
    if (!current) return setError("Enter your current password.");
    if (next.length < MIN_PASSWORD) return setError(`Your new password must be at least ${MIN_PASSWORD} characters.`);
    if (next.length > 128) return setError("Your new password must be at most 128 characters.");
    if (next === current) return setError("Choose a new password that is different from the current one.");
    if (next !== confirm) return setError("The new password and its confirmation do not match.");
    setSaving(true);
    const res = await authClient.changePassword({ currentPassword: current, newPassword: next, revokeOtherSessions: true });
    setSaving(false);
    if (res.error) return setError(res.error.status === 429 ? "Too many attempts. Please wait a minute and try again." : (res.error.message ?? "Your password could not be changed. Check your current password."));
    setCurrent("");
    setNext("");
    setConfirm("");
    setDone(true);
    toast.success("Password changed. Other devices have been signed out.");
    void loadSessions();
  };

  const revokeOthers = async () => {
    setRevoking(true);
    const res = await authClient.revokeOtherSessions();
    setRevoking(false);
    if (res.error) return void toast.error(res.error.message ?? "Other sessions could not be signed out.");
    toast.success("All other sessions have been signed out.");
    void loadSessions();
  };

  const others = sessions ? sessions.filter((s) => s.token !== currentToken).length : 0;

  return (
    <div className="space-y-6">
      <Card>
        <CardHeader>
          <CardTitle>Change password</CardTitle>
          <CardDescription>Changing your password signs you out everywhere except this device.</CardDescription>
        </CardHeader>
        <CardContent>
          <form
            className="max-w-md space-y-4"
            onSubmit={(e) => {
              e.preventDefault();
              void change();
            }}
          >
            <Field label="Current password" htmlFor={`${uid}-cur`}>
              <Input id={`${uid}-cur`} type="password" autoComplete="current-password" value={current} onChange={(e) => setCurrent(e.target.value)} />
            </Field>
            <Field label="New password" htmlFor={`${uid}-new`} hint={`At least ${MIN_PASSWORD} characters.`}>
              <Input id={`${uid}-new`} type="password" autoComplete="new-password" minLength={MIN_PASSWORD} maxLength={128} value={next} onChange={(e) => setNext(e.target.value)} />
            </Field>
            <Field label="Confirm new password" htmlFor={`${uid}-conf`} error={confirm && next !== confirm ? "Does not match the new password." : undefined}>
              <Input id={`${uid}-conf`} type="password" autoComplete="new-password" maxLength={128} value={confirm} aria-invalid={Boolean(confirm) && next !== confirm} onChange={(e) => setConfirm(e.target.value)} />
            </Field>
            {error && <Alert tone="danger" title="Password not changed">{error}</Alert>}
            {done && <Alert tone="success" title="Password changed" />}
            <Button type="submit" loading={saving} disabled={!current || !next || !confirm}>
              Change password
            </Button>
          </form>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Active sessions</CardTitle>
          <CardDescription>Devices currently signed in to your account.</CardDescription>
        </CardHeader>
        <CardContent>
          {sessionsError ? (
            <Alert tone="warning" title="Sessions could not be loaded" action={<Button size="sm" variant="outline" onClick={() => void loadSessions()}>Retry</Button>}>
              You can still sign out other sessions below.
            </Alert>
          ) : sessions === null ? (
            <div className="space-y-2" aria-busy="true" aria-label="Loading sessions">
              <div className="skeleton h-12" />
              <div className="skeleton h-12" />
            </div>
          ) : (
            <ul className="divide-y divide-border border-y border-border text-sm">
              {sessions.map((s) => (
                <li key={s.id} className="flex flex-wrap items-center justify-between gap-2 py-3">
                  <div className="min-w-0">
                    <p className="font-semibold">{describeAgent(s.userAgent)}</p>
                    <p className="tnum text-xs text-muted-foreground">Signed in {formatDateTime(s.createdAt)}</p>
                  </div>
                  {s.token === currentToken && <Badge tone="primary">This device</Badge>}
                </li>
              ))}
            </ul>
          )}
          <div className="mt-4 flex flex-wrap items-center gap-3">
            <Button variant="outline" loading={revoking} disabled={!sessionsError && sessions !== null && others === 0} onClick={revokeOthers}>
              {!revoking && <LogOut aria-hidden />} Sign out other sessions
            </Button>
            {!sessionsError && sessions !== null && others === 0 && <span className="text-sm text-muted-foreground">No other sessions are active.</span>}
          </div>
        </CardContent>
      </Card>
    </div>
  );
}

/* ───────────────────────────── Notifications ───────────────────────────── */

const PREF_ROWS: { key: Exclude<keyof NotificationPrefs, "email">; label: string; hint: string }[] = [
  { key: "cvAnalysis", label: "CV analysis completed", hint: "When a CV has been analysed." },
  { key: "assessments", label: "Assessments and results", hint: "When an assessment is ready and when results are available." },
  { key: "stageUnlocked", label: "Stage unlocked", hint: "When passing a stage unlocks the next one." },
  { key: "learningReminders", label: "Learning reminders", hint: "Occasional reminders about open roadmap tasks." },
  { key: "roadmapUpdates", label: "Roadmap updates", hint: "When your learning roadmap is created or rebuilt." },
  { key: "achievements", label: "Achievements", hint: "When you earn a progress marker." },
];

function NotificationsTab({ initial, emailConfigured }: { initial: NotificationPrefs; emailConfigured: boolean }) {
  const router = useRouter();
  const [prefs, setPrefs] = useState(initial);
  const [saved, setSaved] = useState(initial);
  const [saving, setSaving] = useState(false);
  const dirty = JSON.stringify(prefs) !== JSON.stringify(saved);

  const save = async () => {
    setSaving(true);
    const res = await updateNotificationPrefsAction(prefs);
    setSaving(false);
    if (!res.ok) return void toast.error(res.error);
    setSaved(prefs);
    toast.success("Notification preferences saved.");
    router.refresh();
  };

  return (
    <Card>
      <CardHeader>
        <CardTitle>Notifications</CardTitle>
        <CardDescription>Choose what you are told about. Turning a type off stops new notifications of that type; existing ones stay in your list.</CardDescription>
      </CardHeader>
      <CardContent>
        <ul className="divide-y divide-border border-y border-border">
          {PREF_ROWS.map((r) => (
            <li key={r.key} className="flex items-center justify-between gap-4 py-3.5">
              <div className="min-w-0">
                <p className="text-sm font-semibold">{r.label}</p>
                <p className="text-sm text-muted-foreground">{r.hint}</p>
              </div>
              <Switch label={r.label} checked={prefs[r.key]} disabled={saving} onCheckedChange={(v) => setPrefs((p) => ({ ...p, [r.key]: v }))} />
            </li>
          ))}
          <li className="flex items-center justify-between gap-4 py-3.5">
            <div className="min-w-0">
              <p className="text-sm font-semibold">Email me these notifications</p>
              <p className="text-sm text-muted-foreground">
                Also send the types switched on above to your account email.
                {emailConfigured ? "" : " Email sending is not configured on this server at the moment, so nothing will be emailed until it is — your choice is still saved."}
              </p>
            </div>
            <Switch label="Email me these notifications" checked={prefs.email} disabled={saving} onCheckedChange={(v) => setPrefs((p) => ({ ...p, email: v }))} />
          </li>
        </ul>
        <div className="mt-5 flex flex-wrap items-center justify-end gap-3">
          {dirty && <span className="text-xs text-muted-foreground">Unsaved changes</span>}
          <Button variant="ghost" disabled={!dirty || saving} onClick={() => setPrefs(saved)}>
            Reset
          </Button>
          <Button loading={saving} disabled={!dirty} onClick={save}>
            Save preferences
          </Button>
        </div>
      </CardContent>
    </Card>
  );
}

/* ───────────────────────────── Privacy ───────────────────────────── */

function PrivacyTab() {
  return (
    <div className="space-y-6">
      <Card>
        <CardHeader>
          <CardTitle>Download my data</CardTitle>
          <CardDescription>A JSON file with everything stored for your account: profile, CV text and extracted profiles, analyses, target roles, assessment attempts, answers and results, roadmaps, interview practice and coach conversations.</CardDescription>
        </CardHeader>
        <CardContent>
          <Button asChild variant="outline">
            <a href="/api/account/export" download>
              <Download aria-hidden /> Download my data
            </a>
          </Button>
          <p className="mt-3 text-xs text-muted-foreground">Questions from assessments you have not finished are left out so answer keys are not revealed early. Original CV files can be downloaded from My CVs.</p>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>What is stored, and what is sent to the AI provider</CardTitle>
        </CardHeader>
        <CardContent>
          <div className="grid gap-6 text-sm md:grid-cols-2">
            <div>
              <h3 className="eyebrow mb-3">Stored by CareerCraft AI</h3>
              <ul className="list-disc space-y-2 pl-5 text-muted-foreground">
                <li>Your name, email address and a securely hashed password.</li>
                <li>The CV files you upload, in private storage that only you can download from, plus the text extracted from them.</li>
                <li>The profile you confirm, your target roles and any job descriptions you paste.</li>
                <li>Assessment questions generated for you, your answers, scores and feedback.</li>
                <li>Readiness reports, learning roadmaps, interview practice, coach conversations, achievements and notifications.</li>
              </ul>
            </div>
            <div>
              <h3 className="eyebrow mb-3">Sent to the AI provider</h3>
              <ul className="list-disc space-y-2 pl-5 text-muted-foreground">
                <li>CV text for analysis, after email addresses, phone numbers, links, ID numbers and dates of birth have been removed.</li>
                <li>Your confirmed profile (skills, education, experience) and target role requirements, to generate questions, matches and roadmaps.</li>
                <li>Job descriptions you paste, your written assessment and interview answers, and messages you send to the career coach.</li>
              </ul>
              <p className="mt-3 text-muted-foreground">Your account email and password are never included in these requests. Redaction is automatic and pattern-based and applies to CV and job description text: your name can still appear where it is written in your CV, and free-text answers and coach messages are sent as you typed them, so avoid putting personal details in them.</p>
            </div>
          </div>
          <p className="mt-6 border-t border-border pt-4 text-sm text-muted-foreground">
            You can delete any CV, with everything derived from it, from{" "}
            <Link href="/dashboard/cvs" className="font-semibold text-primary underline">
              My CVs
            </Link>
            , or delete your whole account under Danger zone.
          </p>
        </CardContent>
      </Card>
    </div>
  );
}

/* ───────────────────────────── Danger zone ───────────────────────────── */

function DangerTab({ email }: { email: string }) {
  const uid = useId();
  const [open, setOpen] = useState(false);
  const [typed, setTyped] = useState("");
  const [deleting, setDeleting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const matches = typed.trim().toLowerCase() === email.toLowerCase();

  const remove = async () => {
    setError(null);
    setDeleting(true);
    const res = await deleteAccountAction(typed);
    if (!res.ok) {
      setDeleting(false);
      return setError(res.error);
    }
    window.location.href = "/";
  };

  return (
    <Card className="border-destructive/30">
      <CardHeader>
        <CardTitle className="text-destructive">Delete account</CardTitle>
        <CardDescription>Permanently deletes your account, your uploaded CV files and everything derived from them: profiles, analyses, assessments, results, roadmaps, interview practice and conversations. This cannot be undone.</CardDescription>
      </CardHeader>
      <CardContent>
        <p className="mb-4 text-sm text-muted-foreground">
          If you want a copy first, use “Download my data” under Privacy &amp; data.
        </p>
        <Dialog
          open={open}
          onOpenChange={(o) => {
            if (deleting) return;
            setOpen(o);
            setTyped("");
            setError(null);
          }}
        >
          <Button variant="destructive" onClick={() => setOpen(true)}>
            <Trash2 aria-hidden /> Delete my account
          </Button>
          <DialogContent title="Delete your account?" description="This permanently removes your account and all of your data. It cannot be undone.">
            <form
              className="space-y-5"
              onSubmit={(e) => {
                e.preventDefault();
                if (matches) void remove();
              }}
            >
              <Field label="Type your account email to confirm" htmlFor={`${uid}-confirm`} hint={email}>
                <Input id={`${uid}-confirm`} type="email" autoComplete="off" autoCapitalize="none" spellCheck={false} value={typed} onChange={(e) => setTyped(e.target.value)} />
              </Field>
              {error && <Alert tone="danger" title="Account not deleted">{error}</Alert>}
              <div className="flex justify-end gap-2">
                <DialogClose asChild>
                  <Button variant="ghost" disabled={deleting}>
                    Cancel
                  </Button>
                </DialogClose>
                <Button type="submit" variant="destructive" loading={deleting} disabled={!matches}>
                  Delete account permanently
                </Button>
              </div>
            </form>
          </DialogContent>
        </Dialog>
      </CardContent>
    </Card>
  );
}

/* ───────────────────────────── Shell ───────────────────────────── */

export function SettingsTabs({ user, prefs, emailConfigured, initialTab }: { user: { name: string; email: string; emailVerified: boolean }; prefs: NotificationPrefs; emailConfigured: boolean; initialTab?: string }) {
  const router = useRouter();
  const pathname = usePathname();
  const [tab, setTab] = useState<TabKey>(TABS.includes(initialTab as TabKey) ? (initialTab as TabKey) : "account");
  return (
    <Tabs
      value={tab}
      onValueChange={(v) => {
        setTab(v as TabKey);
        router.replace(`${pathname}?tab=${v}`, { scroll: false });
      }}
    >
      <TabsList aria-label="Settings sections">
        <TabsTrigger value="account">Account</TabsTrigger>
        <TabsTrigger value="security">Security</TabsTrigger>
        <TabsTrigger value="notifications">Notifications</TabsTrigger>
        <TabsTrigger value="privacy">Privacy &amp; data</TabsTrigger>
        <TabsTrigger value="danger">Danger zone</TabsTrigger>
      </TabsList>
      <TabsContent value="account">
        <AccountTab user={user} emailConfigured={emailConfigured} />
      </TabsContent>
      <TabsContent value="security">
        <SecurityTab />
      </TabsContent>
      <TabsContent value="notifications">
        <NotificationsTab initial={prefs} emailConfigured={emailConfigured} />
      </TabsContent>
      <TabsContent value="privacy">
        <PrivacyTab />
      </TabsContent>
      <TabsContent value="danger">
        <DangerTab email={user.email} />
      </TabsContent>
    </Tabs>
  );
}
