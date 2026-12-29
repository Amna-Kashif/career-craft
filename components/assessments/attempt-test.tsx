"use client";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { ArrowLeft, ArrowRight, Check, Clock, Eye, EyeOff, Flag, Loader2, Send, WifiOff } from "lucide-react";
import { toast } from "sonner";
import { Alert, Badge, Progress } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input, Textarea } from "@/components/ui/form";
import { Dialog, DialogContent } from "@/components/ui/overlay";
import { submitAttemptAction } from "@/lib/actions/assessments";
import { QUESTION_TYPE_LABEL, type QuestionType } from "@/lib/ai/schemas";
import type { AnswerValue } from "@/lib/db/schema";
import { cn } from "@/lib/utils";
import { fetchAttemptStatus } from "./attempt-status";

export type TakingQuestion = {
  id: string;
  position: number;
  type: QuestionType;
  text: string;
  context: string;
  competency: string;
  difficulty: number;
  maxMarks: number;
  estimatedSeconds: number;
  unit: string | null;
  options: { id: string; text: string }[];
};

type SaveState = "idle" | "saving" | "saved" | "offline";

const TEXT_LIMIT = 8000;
const sleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

function isAnswered(type: QuestionType, a: AnswerValue | undefined) {
  if (!a) return false;
  if (type === "mcq_single" || type === "mcq_multi") return (a.optionIds?.length ?? 0) > 0;
  if (type === "true_false") return typeof a.bool === "boolean";
  if (type === "numerical") return typeof a.number === "number";
  return (a.text ?? "").trim().length > 0;
}

function clock(ms: number) {
  const total = Math.max(0, Math.ceil(ms / 1000));
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  return h > 0 ? `${h}:${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}` : `${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
}

/** One key per attempt, created once and kept for the tab's lifetime, so repeated submissions are recognised by the server. */
function submissionKeyFor(attemptId: string) {
  const name = `cc-submission-key:${attemptId}`;
  try {
    const existing = window.sessionStorage.getItem(name);
    if (existing) return existing;
    const key = crypto.randomUUID();
    window.sessionStorage.setItem(name, key);
    return key;
  } catch {
    return crypto.randomUUID();
  }
}

export function AttemptTest({
  attemptId,
  title,
  targetTitle,
  kind,
  questions,
  initialAnswers,
  initialFlagged,
  deadlineAt,
  serverNow,
}: {
  attemptId: string;
  title: string;
  targetTitle: string;
  kind: "stage" | "practice";
  questions: TakingQuestion[];
  initialAnswers: Record<string, AnswerValue>;
  initialFlagged: string[];
  deadlineAt: string | null;
  serverNow: string;
}) {
  const router = useRouter();
  const resultsHref = `/assessments/${attemptId}/results`;

  const [answers, setAnswers] = useState<Record<string, AnswerValue>>(initialAnswers);
  const [numText, setNumText] = useState<Record<string, string>>(() =>
    Object.fromEntries(questions.filter((q) => q.type === "numerical").map((q) => [q.id, typeof initialAnswers[q.id]?.number === "number" ? String(initialAnswers[q.id].number) : ""])),
  );
  const [flagged, setFlagged] = useState<Set<string>>(() => new Set(initialFlagged));
  const [index, setIndex] = useState(() => {
    const first = questions.findIndex((q) => !isAnswered(q.type, initialAnswers[q.id]));
    return first === -1 ? 0 : first;
  });
  const [save, setSave] = useState<SaveState>("idle");
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [showTimer, setShowTimer] = useState(true);
  const [remainingMs, setRemainingMs] = useState<number | null>(null);
  const [timeUp, setTimeUp] = useState(false);
  const [announce, setAnnounce] = useState("");

  const answersRef = useRef(answers);
  const flaggedRef = useRef(flagged);
  const dirty = useRef(new Set<string>());
  const version = useRef(new Map<string, number>());
  const timers = useRef(new Map<string, ReturnType<typeof setTimeout>>());
  const pumping = useRef(false);
  const closed = useRef(false);
  const authWarned = useRef(false);
  const submittingRef = useRef(false);
  const headingRef = useRef<HTMLHeadingElement>(null);
  const firstRender = useRef(true);

  /* ───────────── Autosave ───────────── */

  const leave = useCallback(
    (message?: string) => {
      if (closed.current) return;
      closed.current = true;
      for (const t of timers.current.values()) clearTimeout(t);
      timers.current.clear();
      dirty.current.clear();
      if (message) toast.message(message);
      router.replace(resultsHref);
    },
    [router, resultsHref],
  );

  const pump = useCallback(async () => {
    if (pumping.current) return;
    pumping.current = true;
    let failures = 0;
    while (dirty.current.size > 0 && !closed.current) {
      const qid = dirty.current.values().next().value as string;
      const v = version.current.get(qid) ?? 0;
      try {
        const res = await fetch(`/api/attempts/${attemptId}/answers`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ questionId: qid, answer: answersRef.current[qid] ?? {}, flagged: flaggedRef.current.has(qid) }),
        });
        const json = (await res.json().catch(() => null)) as { ok: boolean; error?: string } | null;
        if (json?.ok) {
          // Only clear the flag if nothing changed while the request was in flight.
          if ((version.current.get(qid) ?? 0) === v) dirty.current.delete(qid);
          if (failures > 0) setAnnounce("Connection restored. Your answers are being saved.");
          failures = 0;
          setSave("saving");
          continue;
        }
        if (res.status === 400) {
          // The server refused the answer. Ask it why: a closed attempt sends us to the results.
          const s = await fetchAttemptStatus(attemptId).catch(() => null);
          if (s && s.status !== "in_progress") {
            leave(json?.error ?? "This attempt has been submitted.");
            break;
          }
          if (s) {
            dirty.current.delete(qid);
            toast.error(json?.error ?? "That answer could not be saved.");
            continue;
          }
        }
        if (res.status === 401 && !authWarned.current) {
          authWarned.current = true;
          toast.error("Your session has expired. Sign in again in another tab; the answers on this page are kept and will be saved when you return.");
        }
        throw new Error("retry");
      } catch {
        failures += 1;
        if (failures === 1) setAnnounce("You appear to be offline. Your answers are kept on this page and saving will be retried.");
        setSave("offline");
        await sleep(Math.min(8000, 700 * 2 ** Math.min(failures, 4)));
      }
    }
    pumping.current = false;
    if (!closed.current) setSave(dirty.current.size > 0 || timers.current.size > 0 ? "saving" : "saved");
  }, [attemptId, leave]);

  /** Marks a question as changed. Text and numbers are debounced; choices are sent immediately. */
  const queue = useCallback(
    (qid: string, debounceMs = 0) => {
      version.current.set(qid, (version.current.get(qid) ?? 0) + 1);
      const pending = timers.current.get(qid);
      if (pending) clearTimeout(pending);
      timers.current.delete(qid);
      setSave((s) => (s === "offline" ? s : "saving"));
      if (debounceMs > 0) {
        timers.current.set(
          qid,
          setTimeout(() => {
            timers.current.delete(qid);
            dirty.current.add(qid);
            void pump();
          }, debounceMs),
        );
      } else {
        dirty.current.add(qid);
        void pump();
      }
    },
    [pump],
  );

  /** Sends everything that is pending and waits (bounded) until the server has it. */
  const flush = useCallback(
    async (timeoutMs: number) => {
      for (const [qid, t] of timers.current) {
        clearTimeout(t);
        dirty.current.add(qid);
      }
      timers.current.clear();
      void pump();
      const start = Date.now();
      while (dirty.current.size > 0 && !closed.current && Date.now() - start < timeoutMs) await sleep(120);
      return dirty.current.size === 0;
    },
    [pump],
  );

  const setAnswer = useCallback(
    (qid: string, value: AnswerValue, debounceMs = 0) => {
      answersRef.current = { ...answersRef.current, [qid]: value };
      setAnswers(answersRef.current);
      queue(qid, debounceMs);
    },
    [queue],
  );

  const toggleFlag = useCallback(
    (qid: string) => {
      const next = new Set(flaggedRef.current);
      if (next.has(qid)) next.delete(qid);
      else next.add(qid);
      flaggedRef.current = next;
      setFlagged(next);
      queue(qid);
    },
    [queue],
  );

  // Warn before leaving while anything is unsaved.
  useEffect(() => {
    const onBeforeUnload = (e: BeforeUnloadEvent) => {
      if (closed.current) return;
      if (dirty.current.size === 0 && timers.current.size === 0) return;
      e.preventDefault();
      e.returnValue = "";
    };
    // Best effort: push pending text to the server when the tab is hidden (mobile browsers rarely fire beforeunload).
    const onHide = () => {
      if (document.visibilityState === "hidden" && !closed.current) void flush(0);
    };
    window.addEventListener("beforeunload", onBeforeUnload);
    document.addEventListener("visibilitychange", onHide);
    const pendingTimers = timers.current;
    return () => {
      window.removeEventListener("beforeunload", onBeforeUnload);
      document.removeEventListener("visibilitychange", onHide);
      for (const t of pendingTimers.values()) clearTimeout(t);
    };
  }, [flush]);

  /* ───────────── Submission ───────────── */

  const submit = useCallback(
    async (auto: boolean) => {
      if (submittingRef.current || closed.current) return;
      submittingRef.current = true;
      setSubmitting(true);
      setSubmitError(null);
      const allSaved = await flush(auto ? 4000 : 12000);
      if (closed.current) return;
      if (!allSaved && !auto) {
        const n = dirty.current.size;
        setSubmitError(`${n} answer${n === 1 ? " has" : "s have"} not reached the server yet. Check your connection; saving is being retried. Submit again once the indicator shows “Saved”.`);
        submittingRef.current = false;
        setSubmitting(false);
        return;
      }
      const key = submissionKeyFor(attemptId);
      const tries = auto ? 4 : 1;
      for (let i = 0; i < tries; i++) {
        try {
          const res = await submitAttemptAction(attemptId, key);
          if (res.ok) return leave();
          // Not accepted: the server may already have submitted it (deadline) or another tab did.
          const s = await fetchAttemptStatus(attemptId).catch(() => null);
          if (s && s.status !== "in_progress") return leave();
          if (!auto) setSubmitError(res.error);
        } catch {
          if (!auto) setSubmitError("We could not reach the server. Your answers are saved; check your connection and submit again.");
        }
        if (i < tries - 1) await sleep(2000);
      }
      // On a timed-out attempt the server submits the saved answers itself; the results page resolves the final state.
      if (auto) return leave();
      submittingRef.current = false;
      setSubmitting(false);
    },
    [attemptId, flush, leave],
  );
  const submitRef = useRef(submit);
  useEffect(() => {
    submitRef.current = submit;
  }, [submit]);

  /* ───────────── Server-authoritative timer ───────────── */

  useEffect(() => {
    if (!deadlineAt) return;
    let deadline = new Date(deadlineAt).getTime();
    // Until the first sync returns this under-estimates server time slightly, which can only favour the candidate.
    let offset = new Date(serverNow).getTime() - Date.now();
    let prev: number | null = null;
    let stop = false;
    let fired = false;

    const sync = async () => {
      try {
        const t0 = Date.now();
        const s = await fetchAttemptStatus(attemptId);
        if (stop) return;
        offset = new Date(s.serverNow).getTime() - (t0 + Date.now()) / 2;
        if (s.deadlineAt) deadline = new Date(s.deadlineAt).getTime();
        if (s.status !== "in_progress") leave();
      } catch {
        /* keep the last known offset; the next sync will correct it */
      }
    };
    const tick = () => {
      const ms = deadline - (Date.now() + offset);
      setRemainingMs(Math.max(0, ms));
      if (prev !== null) {
        if (prev > 300_000 && ms <= 300_000 && ms > 60_000) {
          toast.warning("5 minutes remaining");
          setAnnounce("5 minutes remaining.");
        }
        if (prev > 60_000 && ms <= 60_000 && ms > 0) {
          toast.warning("1 minute remaining. Your saved answers will be submitted automatically.");
          setAnnounce("1 minute remaining. Your saved answers will be submitted automatically when time runs out.");
        }
      }
      prev = ms;
      if (ms <= 0 && !fired) {
        fired = true;
        setTimeUp(true);
        setConfirmOpen(false);
        setAnnounce("Time is up. Submitting your saved answers.");
        void submitRef.current(true);
      }
    };
    void sync();
    tick();
    const ticker = setInterval(tick, 1000);
    const syncer = setInterval(sync, 30_000);
    return () => {
      stop = true;
      clearInterval(ticker);
      clearInterval(syncer);
    };
  }, [attemptId, deadlineAt, serverNow, leave]);

  /* ───────────── Derived state ───────────── */

  const total = questions.length;
  const q = questions[Math.min(index, total - 1)];
  const answeredIds = useMemo(() => new Set(questions.filter((x) => isAnswered(x.type, answers[x.id])).map((x) => x.id)), [questions, answers]);
  const answeredCount = answeredIds.size;
  const unanswered = questions.filter((x) => !answeredIds.has(x.id));
  const flaggedList = questions.filter((x) => flagged.has(x.id));

  useEffect(() => {
    if (firstRender.current) {
      firstRender.current = false;
      return;
    }
    headingRef.current?.focus();
  }, [index]);

  if (total === 0 || !q) {
    return (
      <Alert tone="danger" title="This attempt has no questions">
        Something went wrong while loading this assessment. Return to your pathway and start a new attempt.
      </Alert>
    );
  }

  const a = answers[q.id] ?? {};
  const locked = timeUp || submitting;
  const low = remainingMs !== null && remainingMs <= 300_000;
  const critical = remainingMs !== null && remainingMs <= 60_000;
  const numericInvalid = q.type === "numerical" && (numText[q.id] ?? "").trim() !== "" && typeof a.number !== "number";

  const goto = (i: number) => setIndex(Math.max(0, Math.min(total - 1, i)));

  return (
    <div>
      <p className="sr-only" role="status" aria-live="assertive">
        {announce}
      </p>

      {/* Sticky status bar */}
      <div className="sticky top-0 z-30 -mx-4 mb-6 border-b border-border bg-background/95 px-4 py-3 backdrop-blur-sm sm:-mx-6 sm:px-6">
        <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-3">
          <div className="min-w-0">
            <p className="eyebrow">{kind === "practice" ? "Practice set" : targetTitle || "Assessment"}</p>
            <h1 className="truncate font-serif text-lg font-medium tracking-tight sm:text-xl">{title}</h1>
          </div>
          <div className="flex flex-wrap items-center gap-x-5 gap-y-2">
            <SaveIndicator state={save} />
            {deadlineAt && (
              <div className="flex items-center gap-1.5">
                <div
                  role="timer"
                  aria-live="off"
                  aria-label={remainingMs === null ? "Time remaining" : `Time remaining ${clock(remainingMs)}`}
                  className={cn(
                    "tnum inline-flex h-9 min-w-24 items-center justify-center gap-2 rounded-md border px-3 text-sm font-bold",
                    critical ? "border-destructive/40 bg-destructive-soft text-destructive" : low ? "border-warning/40 bg-warning/10 text-warning" : "border-border bg-card text-foreground",
                  )}
                >
                  <Clock className="size-4" aria-hidden />
                  {showTimer ? (remainingMs === null ? "--:--" : clock(remainingMs)) : <span className="text-xs font-semibold tracking-normal">{critical ? "Under 1 min" : low ? "Under 5 min" : "Hidden"}</span>}
                </div>
                <Button variant="ghost" size="icon" aria-pressed={!showTimer} aria-label={showTimer ? "Hide timer" : "Show timer"} title={showTimer ? "Hide timer" : "Show timer"} onClick={() => setShowTimer((v) => !v)}>
                  {showTimer ? <EyeOff aria-hidden /> : <Eye aria-hidden />}
                </Button>
              </div>
            )}
            <Button size="sm" onClick={() => setConfirmOpen(true)} disabled={locked}>
              <Send aria-hidden /> Submit
            </Button>
          </div>
        </div>
        <div className="mt-3 flex items-center gap-3">
          <Progress value={(answeredCount / total) * 100} label="Questions answered" />
          <p className="tnum shrink-0 text-xs font-semibold text-muted-foreground">
            {answeredCount} of {total} answered
          </p>
        </div>
      </div>

      {timeUp && (
        <Alert tone="warning" title="Time is up" className="mb-6">
          Your saved answers are being submitted. You will be taken to your results automatically.
        </Alert>
      )}
      {save === "offline" && !timeUp && (
        <Alert tone="warning" title="Offline — retrying" className="mb-6">
          Your latest changes have not reached the server yet. They are kept on this page and saving is retried automatically. Do not close this tab until the indicator shows “Saved”.
        </Alert>
      )}

      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_17rem]">
        {/* Question */}
        <section aria-labelledby="question-heading" className="min-w-0 rounded-lg border border-border bg-card shadow-soft">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border px-5 py-4 sm:px-7">
            <h2 id="question-heading" ref={headingRef} tabIndex={-1} className="eyebrow rounded-sm outline-offset-4">
              Question <span className="tnum">{index + 1}</span> of <span className="tnum">{total}</span>
            </h2>
            <div className="flex flex-wrap items-center gap-2">
              <Badge tone="primary">{q.competency}</Badge>
              <Badge>{QUESTION_TYPE_LABEL[q.type]}</Badge>
              <Badge tone="outline" className="tnum">
                {q.maxMarks} {q.maxMarks === 1 ? "mark" : "marks"}
              </Badge>
            </div>
          </div>

          <div className="space-y-5 px-5 py-6 sm:px-7 sm:py-7">
            {q.context && (
              <div>
                <p className="eyebrow mb-2">{q.type === "code_reading" ? "Code" : "Reference material"}</p>
                <pre tabIndex={0} aria-label="Reference material for this question" className="max-h-96 overflow-auto rounded-md border border-border bg-muted/60 p-4 font-mono text-[13px] leading-relaxed whitespace-pre-wrap text-foreground">
                  {q.context}
                </pre>
              </div>
            )}
            <p id={`q-${q.id}-text`} data-question-text className="text-[17px] leading-relaxed font-medium whitespace-pre-wrap">
              {q.text}
            </p>

            {(q.type === "mcq_single" || q.type === "mcq_multi") && (
              <fieldset disabled={locked} aria-describedby={`q-${q.id}-text`} className="space-y-2.5">
                <legend className="mb-3 text-sm font-semibold text-muted-foreground">{q.type === "mcq_multi" ? "Select all that apply" : "Select one answer"}</legend>
                {q.options.map((o, i) => {
                  const checked = a.optionIds?.includes(o.id) ?? false;
                  return (
                    <label
                      key={o.id}
                      className="flex cursor-pointer items-start gap-3 rounded-md border border-input bg-card p-3.5 text-[15px] leading-relaxed transition-colors hover:bg-accent/50 has-[:checked]:border-primary has-[:checked]:bg-accent has-[:disabled]:cursor-not-allowed has-[:disabled]:opacity-60 has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-ring"
                    >
                      <input
                        type={q.type === "mcq_multi" ? "checkbox" : "radio"}
                        name={`q-${q.id}`}
                        checked={checked}
                        onChange={(e) => {
                          if (q.type === "mcq_single") return setAnswer(q.id, { optionIds: [o.id] });
                          const cur = new Set(a.optionIds ?? []);
                          if (e.target.checked) cur.add(o.id);
                          else cur.delete(o.id);
                          setAnswer(q.id, { optionIds: q.options.map((x) => x.id).filter((id) => cur.has(id)) });
                        }}
                        className="mt-1 size-4 shrink-0 accent-[var(--primary)] outline-none"
                      />
                      <span className="tnum w-5 shrink-0 font-semibold text-muted-foreground" aria-hidden>
                        {String.fromCharCode(65 + i)}
                      </span>
                      <span className="min-w-0 whitespace-pre-wrap">{o.text}</span>
                    </label>
                  );
                })}
                {q.type === "mcq_multi" && <p className="pt-1 text-xs text-muted-foreground">Each wrong pick reduces the credit for this question, so select only the options you believe are correct.</p>}
              </fieldset>
            )}

            {q.type === "true_false" && (
              <fieldset disabled={locked} aria-describedby={`q-${q.id}-text`}>
                <legend className="mb-3 text-sm font-semibold text-muted-foreground">Is this statement true or false?</legend>
                <div className="grid max-w-md grid-cols-2 gap-3">
                  {[true, false].map((v) => (
                    <label
                      key={String(v)}
                      className="flex h-12 cursor-pointer items-center justify-center gap-2 rounded-md border border-input bg-card text-[15px] font-semibold transition-colors hover:bg-accent/50 has-[:checked]:border-primary has-[:checked]:bg-primary has-[:checked]:text-primary-foreground has-[:disabled]:cursor-not-allowed has-[:disabled]:opacity-60 has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-ring"
                    >
                      <input type="radio" name={`q-${q.id}`} className="sr-only" checked={a.bool === v} onChange={() => setAnswer(q.id, { bool: v })} />
                      {v ? "True" : "False"}
                    </label>
                  ))}
                </div>
              </fieldset>
            )}

            {q.type === "numerical" && (
              <div className="max-w-sm space-y-1.5">
                <label htmlFor={`q-${q.id}-num`} className="text-sm font-semibold text-muted-foreground">
                  Your answer{q.unit ? ` (in ${q.unit})` : ""}
                </label>
                <div className="flex items-center gap-2.5">
                  <Input
                    id={`q-${q.id}-num`}
                    inputMode="decimal"
                    autoComplete="off"
                    disabled={locked}
                    value={numText[q.id] ?? ""}
                    aria-invalid={numericInvalid}
                    aria-describedby={`q-${q.id}-text q-${q.id}-num-hint`}
                    onChange={(e) => {
                      const raw = e.target.value;
                      setNumText((m) => ({ ...m, [q.id]: raw }));
                      const cleaned = raw.trim().replace(/,/g, "");
                      const n = cleaned === "" ? NaN : Number(cleaned);
                      setAnswer(q.id, Number.isFinite(n) ? { number: n } : {}, 700);
                    }}
                    className="tnum h-11 text-base"
                    placeholder="Enter a number"
                  />
                  {q.unit && <span className="shrink-0 text-sm font-semibold text-muted-foreground">{q.unit}</span>}
                </div>
                <p id={`q-${q.id}-num-hint`} className={cn("text-xs", numericInvalid ? "font-medium text-destructive" : "text-muted-foreground")}>
                  {numericInvalid ? "Enter digits only, for example 1250 or 12.5. This entry is not saved as an answer." : "Enter a number only. A small rounding tolerance is applied."}
                </p>
              </div>
            )}

            {q.type !== "mcq_single" && q.type !== "mcq_multi" && q.type !== "true_false" && q.type !== "numerical" && (
              <div className="space-y-1.5">
                <label htmlFor={`q-${q.id}-text-input`} className="text-sm font-semibold text-muted-foreground">
                  Your answer
                </label>
                <Textarea
                  id={`q-${q.id}-text-input`}
                  rows={q.type === "short_answer" ? 6 : 11}
                  maxLength={TEXT_LIMIT}
                  disabled={locked}
                  value={a.text ?? ""}
                  aria-describedby={`q-${q.id}-text q-${q.id}-count`}
                  onChange={(e) => setAnswer(q.id, { text: e.target.value }, 700)}
                  onBlur={() => void flush(0)}
                  className={cn("text-[15px]", q.type === "code_reading" && "font-mono text-[13px]")}
                  placeholder="Write your answer here. It is evaluated against a rubric after you submit."
                />
                <p id={`q-${q.id}-count`} className="tnum text-right text-xs text-muted-foreground">
                  {(a.text ?? "").length.toLocaleString("en-GB")} / {TEXT_LIMIT.toLocaleString("en-GB")} characters
                </p>
              </div>
            )}
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-border px-5 py-4 sm:px-7">
            <div className="flex flex-wrap gap-2">
              <Button variant={flagged.has(q.id) ? "gold" : "outline"} size="sm" aria-pressed={flagged.has(q.id)} disabled={locked} onClick={() => toggleFlag(q.id)}>
                <Flag aria-hidden /> {flagged.has(q.id) ? "Flagged for review" : "Flag for review"}
              </Button>
              {(q.type === "mcq_single" || q.type === "mcq_multi" || q.type === "true_false") && answeredIds.has(q.id) && (
                <Button variant="ghost" size="sm" disabled={locked} onClick={() => setAnswer(q.id, {})}>
                  Clear answer
                </Button>
              )}
            </div>
            <div className="flex gap-2">
              <Button variant="outline" onClick={() => goto(index - 1)} disabled={index === 0}>
                <ArrowLeft aria-hidden /> Previous
              </Button>
              {index < total - 1 ? (
                <Button onClick={() => goto(index + 1)}>
                  Next <ArrowRight aria-hidden />
                </Button>
              ) : (
                <Button onClick={() => setConfirmOpen(true)} disabled={locked}>
                  Review and submit
                </Button>
              )}
            </div>
          </div>
        </section>

        {/* Navigator */}
        <nav aria-label="Question navigator" className="h-fit rounded-lg border border-border bg-card p-5 lg:sticky lg:top-32">
          <p className="eyebrow mb-3">Questions</p>
          <ol className="grid grid-cols-8 gap-1.5 sm:grid-cols-10 lg:grid-cols-5">
            {questions.map((x, i) => {
              const isCurrent = i === index;
              const done = answeredIds.has(x.id);
              const isFlagged = flagged.has(x.id);
              return (
                <li key={x.id}>
                  <button
                    type="button"
                    onClick={() => goto(i)}
                    aria-current={isCurrent ? "step" : undefined}
                    aria-label={`Question ${i + 1}, ${done ? "answered" : "not answered"}${isFlagged ? ", flagged for review" : ""}${isCurrent ? ", current question" : ""}`}
                    className={cn(
                      "tnum relative grid h-9 w-full place-items-center rounded-md border text-[13px] font-bold transition-colors",
                      done ? "border-primary/30 bg-accent text-accent-foreground" : "border-dashed border-input bg-transparent text-muted-foreground hover:bg-muted",
                      isCurrent && "border-solid border-primary bg-primary text-primary-foreground",
                    )}
                  >
                    {i + 1}
                    {isFlagged && <span className="absolute -top-1 -right-1 size-2.5 rounded-full border border-card bg-gold" aria-hidden />}
                  </button>
                </li>
              );
            })}
          </ol>
          <ul className="mt-5 space-y-2 border-t border-border pt-4 text-xs text-muted-foreground">
            <li className="flex items-center gap-2">
              <span className="size-3.5 rounded-sm border border-primary/30 bg-accent" aria-hidden /> Answered <span className="tnum ml-auto font-semibold text-foreground">{answeredCount}</span>
            </li>
            <li className="flex items-center gap-2">
              <span className="size-3.5 rounded-sm border border-dashed border-input" aria-hidden /> Not answered <span className="tnum ml-auto font-semibold text-foreground">{total - answeredCount}</span>
            </li>
            <li className="flex items-center gap-2">
              <span className="grid size-3.5 place-items-center" aria-hidden>
                <span className="size-2.5 rounded-full bg-gold" />
              </span>
              Flagged <span className="tnum ml-auto font-semibold text-foreground">{flaggedList.length}</span>
            </li>
            <li className="flex items-center gap-2">
              <span className="size-3.5 rounded-sm bg-primary" aria-hidden /> Current
            </li>
          </ul>
        </nav>
      </div>

      <Dialog
        open={confirmOpen}
        onOpenChange={(o) => {
          if (!submitting) setConfirmOpen(o);
        }}
      >
        <DialogContent title="Submit your answers?" description="Once submitted you cannot change your answers. Results, correct answers and feedback are shown next.">
          <dl className="grid grid-cols-3 gap-px overflow-hidden rounded-md border border-border bg-border text-center">
            {[
              { k: "Answered", v: answeredCount },
              { k: "Unanswered", v: unanswered.length },
              { k: "Flagged", v: flaggedList.length },
            ].map((s) => (
              <div key={s.k} className="bg-card px-2 py-3">
                <dt className="eyebrow">{s.k}</dt>
                <dd className="tnum mt-1 font-serif text-2xl font-medium">{s.v}</dd>
              </div>
            ))}
          </dl>

          {unanswered.length > 0 && <JumpList label={`Unanswered question${unanswered.length === 1 ? "" : "s"} score zero. Jump to:`} items={unanswered} questions={questions} onJump={(i) => (setConfirmOpen(false), goto(i))} />}
          {flaggedList.length > 0 && <JumpList label="Flagged for review. Jump to:" items={flaggedList} questions={questions} onJump={(i) => (setConfirmOpen(false), goto(i))} />}
          {unanswered.length === 0 && flaggedList.length === 0 && <p className="mt-4 text-sm text-muted-foreground">Every question has an answer and nothing is flagged.</p>}

          {submitError && (
            <Alert tone="danger" title="Not submitted" className="mt-4">
              {submitError}
            </Alert>
          )}

          <div className="mt-6 flex flex-wrap justify-end gap-2">
            <Button variant="outline" onClick={() => setConfirmOpen(false)} disabled={submitting}>
              Keep working
            </Button>
            <Button onClick={() => void submit(false)} loading={submitting}>
              Submit answers
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}

function JumpList({ label, items, questions, onJump }: { label: string; items: TakingQuestion[]; questions: TakingQuestion[]; onJump: (index: number) => void }) {
  return (
    <div className="mt-4">
      <p className="mb-2 text-sm text-muted-foreground">{label}</p>
      <ul className="flex flex-wrap gap-1.5">
        {items.map((x) => {
          const i = questions.findIndex((y) => y.id === x.id);
          return (
            <li key={x.id}>
              <button type="button" onClick={() => onJump(i)} aria-label={`Go to question ${i + 1}`} className="tnum grid h-8 min-w-8 place-items-center rounded-md border border-input px-2 text-xs font-bold hover:bg-accent">
                {i + 1}
              </button>
            </li>
          );
        })}
      </ul>
    </div>
  );
}

function SaveIndicator({ state }: { state: SaveState }) {
  const map = {
    idle: { icon: Check, text: "Answers save automatically", cls: "text-muted-foreground", spin: false },
    saving: { icon: Loader2, text: "Saving…", cls: "text-muted-foreground", spin: true },
    saved: { icon: Check, text: "Saved", cls: "text-success", spin: false },
    offline: { icon: WifiOff, text: "Offline — retrying", cls: "text-warning", spin: false },
  } as const;
  const s = map[state];
  const Icon = s.icon;
  return (
    <p className={cn("inline-flex items-center gap-1.5 text-xs font-semibold", s.cls)} data-save-state={state}>
      <Icon className={cn("size-3.5", s.spin && "animate-spin")} aria-hidden />
      {s.text}
    </p>
  );
}
