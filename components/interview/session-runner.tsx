"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react";
import { ArrowLeft, ArrowRight, Check, Mic, Square } from "lucide-react";
import { Alert, Badge, Progress } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Label, Textarea } from "@/components/ui/form";
import { Dialog, DialogContent } from "@/components/ui/overlay";
import { answerInterviewAction } from "@/lib/actions/studio";
import type { InterviewFeedback, InterviewQuestion } from "@/lib/ai/schemas";
import { cn } from "@/lib/utils";
import { FEEDBACK_SCOPE_NOTE, FeedbackPanel } from "./feedback-panel";

type InputMode = "text" | "voice_dictation";
export type StoredResponse = { questionIndex: number; answerText: string; inputMode: InputMode; feedback: InterviewFeedback | null; score: number | null };

const MIN_CHARS = 20;
const MAX_CHARS = 6000;

const CATEGORY_LABEL: Record<InterviewQuestion["category"], string> = {
  hr: "HR",
  technical: "Technical",
  behavioral: "Behavioral",
  role_specific: "Role-specific",
  situational: "Situational",
};

/* Minimal Web Speech API typings (not part of the standard DOM lib). */
type RecognitionResultEvent = { resultIndex: number; results: ArrayLike<{ isFinal: boolean; 0: { transcript: string } }> };
type Recognition = {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  onresult: ((e: RecognitionResultEvent) => void) | null;
  onerror: ((e: { error: string }) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
  abort: () => void;
};
type RecognitionCtor = new () => Recognition;

function getRecognitionCtor(): RecognitionCtor | null {
  if (typeof window === "undefined") return null;
  const w = window as unknown as { SpeechRecognition?: RecognitionCtor; webkitSpeechRecognition?: RecognitionCtor };
  return w.SpeechRecognition ?? w.webkitSpeechRecognition ?? null;
}

const subscribeNever = () => () => {};

const DICTATION_ERRORS: Record<string, string> = {
  "not-allowed": "Microphone access was blocked. Allow it in your browser's site settings to dictate, or type your answer instead.",
  "service-not-allowed": "Speech recognition is not permitted in this browser. Type your answer instead.",
  "audio-capture": "No microphone was found. Connect one, or type your answer instead.",
  network: "Speech recognition needs a network connection in this browser. Type your answer instead.",
};

export function SessionRunner({
  sessionId,
  questions,
  initialResponses,
}: {
  sessionId: string;
  questions: InterviewQuestion[];
  initialResponses: StoredResponse[];
}) {
  const router = useRouter();
  const [responses, setResponses] = useState<Record<number, StoredResponse>>(() => Object.fromEntries(initialResponses.filter((r) => r.feedback).map((r) => [r.questionIndex, r])));
  const firstOpen = questions.findIndex((_, i) => !responses[i]);
  const [index, setIndex] = useState(firstOpen === -1 ? 0 : firstOpen);
  const [drafts, setDrafts] = useState<Record<number, string>>({});
  const [voiceUsed, setVoiceUsed] = useState<Record<number, boolean>>({});
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // False on the server and during hydration, so the button only appears where the browser supports it.
  const dictationSupported = useSyncExternalStore(subscribeNever, () => getRecognitionCtor() !== null, () => false);
  const [consentOpen, setConsentOpen] = useState(false);
  const [consented, setConsented] = useState(false);
  const [listening, setListening] = useState(false);
  const [dictationError, setDictationError] = useState<string | null>(null);
  const recognition = useRef<Recognition | null>(null);
  const topRef = useRef<HTMLDivElement>(null);

  useEffect(() => () => recognition.current?.abort(), []);

  const stopDictation = useCallback(() => {
    recognition.current?.stop();
    setListening(false);
  }, []);

  const startDictation = useCallback((target: number) => {
    const Ctor = getRecognitionCtor();
    if (!Ctor) return;
    setDictationError(null);
    const rec = new Ctor();
    rec.lang = navigator.language || "en-US";
    rec.continuous = true;
    rec.interimResults = false;
    rec.onresult = (e) => {
      let spoken = "";
      for (let i = e.resultIndex; i < e.results.length; i++) {
        if (e.results[i].isFinal) spoken += e.results[i][0].transcript;
      }
      spoken = spoken.trim();
      if (!spoken) return;
      setDrafts((d) => {
        const current = d[target] ?? "";
        const joined = current && !/\s$/.test(current) ? `${current} ${spoken}` : `${current}${spoken}`;
        return { ...d, [target]: joined.slice(0, MAX_CHARS) };
      });
      setVoiceUsed((v) => ({ ...v, [target]: true }));
    };
    rec.onerror = (e) => {
      if (e.error !== "aborted" && e.error !== "no-speech") setDictationError(DICTATION_ERRORS[e.error] ?? "Dictation stopped unexpectedly. You can try again or type your answer.");
    };
    rec.onend = () => {
      setListening(false);
      recognition.current = null;
    };
    recognition.current = rec;
    try {
      rec.start();
      setListening(true);
    } catch {
      setDictationError("Dictation could not be started. Type your answer instead.");
    }
  }, []);

  const goTo = (i: number) => {
    if (listening) stopDictation();
    setError(null);
    setDictationError(null);
    setIndex(i);
    topRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
  };

  const total = questions.length;
  const answeredCount = Object.keys(responses).length;
  const completed = answeredCount >= total;
  const question = questions[index];
  const stored = responses[index];
  const draft = drafts[index] ?? "";
  const trimmedLength = draft.trim().length;
  const nextOpen = questions.findIndex((_, i) => !responses[i]);

  const scores = Object.values(responses)
    .map((r) => r.score)
    .filter((s): s is number => s !== null);
  const overall = completed && scores.length ? Math.round(scores.reduce((a, b) => a + b, 0) / scores.length) : null;

  const submit = async () => {
    if (trimmedLength < MIN_CHARS || submitting) return;
    if (listening) stopDictation();
    setSubmitting(true);
    setError(null);
    const target = index;
    const mode: InputMode = voiceUsed[target] ? "voice_dictation" : "text";
    try {
      const res = await answerInterviewAction(sessionId, target, draft, mode);
      if (!res.ok) {
        setError(res.error);
        return;
      }
      setResponses((r) => ({ ...r, [target]: { questionIndex: target, answerText: draft.trim(), inputMode: mode, feedback: res.data.feedback, score: res.data.score } }));
      router.refresh();
    } catch {
      setError("Your answer could not be sent. Check your connection and try again. Your text is still here.");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div ref={topRef} className="scroll-mt-24 space-y-6">
      {completed && overall !== null && (
        <section aria-label="Session summary" className="rounded-lg border border-border bg-card p-5 shadow-soft sm:p-6">
          <div className="flex flex-col gap-5 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <p className="eyebrow">Session complete</p>
              <h2 className="mt-1 font-serif text-2xl font-medium tracking-tight">Overall summary</h2>
              <p className="mt-1.5 max-w-xl text-sm text-muted-foreground">
                The overall score is the average of your {total} answer scores. Each answer score is the average of its six dimension scores. Open any question below to re-read its feedback.
              </p>
            </div>
            <div className="sm:text-right">
              <p className="eyebrow">Overall score</p>
              <p className="tnum font-serif text-5xl font-medium">{overall}%</p>
            </div>
          </div>
          <ol className="mt-5 grid gap-2 border-t border-border pt-5 sm:grid-cols-2">
            {questions.map((q, i) => (
              <li key={i}>
                <button type="button" onClick={() => goTo(i)} className="flex w-full items-center gap-3 rounded-md border border-border p-3 text-left transition-colors hover:bg-accent">
                  <span className="tnum eyebrow shrink-0">Q{i + 1}</span>
                  <span className="min-w-0 flex-1 truncate text-sm">{q.question}</span>
                  <span className="tnum shrink-0 text-sm font-semibold">{responses[i]?.score != null ? `${Math.round(responses[i].score as number)}%` : "—"}</span>
                </button>
              </li>
            ))}
          </ol>
          <div className="mt-5 flex flex-wrap gap-2">
            <Button asChild>
              <Link href="/interview-studio">Start another session</Link>
            </Button>
            <Button asChild variant="outline">
              <Link href="/dashboard/coach">Discuss with the coach</Link>
            </Button>
          </div>
        </section>
      )}

      <div>
        <div className="mb-2 flex items-center justify-between gap-3 text-sm">
          <span className="font-semibold">
            Question <span className="tnum">{index + 1}</span> of <span className="tnum">{total}</span>
          </span>
          <span className="tnum text-muted-foreground">
            {answeredCount} of {total} answered
          </span>
        </div>
        <Progress value={(answeredCount / total) * 100} label={`${answeredCount} of ${total} questions answered`} />
        <ol className="mt-3 flex flex-wrap gap-1.5" aria-label="Questions">
          {questions.map((_, i) => {
            const isDone = Boolean(responses[i]);
            return (
              <li key={i}>
                <button
                  type="button"
                  onClick={() => goTo(i)}
                  aria-current={i === index ? "step" : undefined}
                  aria-label={`Question ${i + 1}${isDone ? ", answered" : ", not answered"}`}
                  className={cn(
                    "tnum grid size-8 place-items-center rounded-md border text-xs font-bold transition-colors",
                    i === index ? "border-primary bg-primary text-primary-foreground" : isDone ? "border-success/30 bg-success/10 text-success hover:bg-success/20" : "border-border bg-card text-muted-foreground hover:bg-accent",
                  )}
                >
                  {isDone && i !== index ? <Check className="size-3.5" aria-hidden /> : i + 1}
                </button>
              </li>
            );
          })}
        </ol>
      </div>

      <article className="rounded-lg border border-border bg-card p-5 shadow-soft sm:p-7">
        <div className="mb-3 flex flex-wrap items-center gap-2">
          <Badge tone="primary">{CATEGORY_LABEL[question.category] ?? question.category}</Badge>
          {question.focus && <span className="text-xs text-muted-foreground">Focus: {question.focus}</span>}
        </div>
        <h2 className="font-serif text-[22px] leading-snug font-medium tracking-tight sm:text-2xl">{question.question}</h2>

        {stored ? (
          <div className="mt-6">
            <div className="mb-2 flex flex-wrap items-center gap-2">
              <p className="eyebrow">Your answer</p>
              {stored.inputMode === "voice_dictation" && <Badge>Dictated</Badge>}
            </div>
            <p className="rounded-md border border-border bg-muted/50 p-4 text-sm leading-relaxed whitespace-pre-wrap">{stored.answerText}</p>
          </div>
        ) : (
          <form
            className="mt-6 space-y-3"
            onSubmit={(e) => {
              e.preventDefault();
              submit();
            }}
          >
            <div className="flex flex-wrap items-end justify-between gap-2">
              <Label htmlFor="interview-answer">Your answer</Label>
              {dictationSupported && (
                <Button
                  size="sm"
                  variant={listening ? "destructive" : "outline"}
                  disabled={submitting}
                  aria-pressed={listening}
                  onClick={() => {
                    if (listening) stopDictation();
                    else if (consented) startDictation(index);
                    else setConsentOpen(true);
                  }}
                >
                  {listening ? <Square aria-hidden /> : <Mic aria-hidden />}
                  {listening ? "Stop dictation" : "Dictate answer"}
                </Button>
              )}
            </div>
            <Textarea
              id="interview-answer"
              value={draft}
              onChange={(e) => setDrafts((d) => ({ ...d, [index]: e.target.value }))}
              maxLength={MAX_CHARS}
              rows={9}
              disabled={submitting}
              placeholder="Answer as you would in the interview. Specific examples from your own experience make feedback more useful."
              aria-describedby="interview-answer-hint"
              className="min-h-52"
            />
            <div id="interview-answer-hint" className="flex flex-wrap items-center justify-between gap-2 text-xs text-muted-foreground">
              <span>{trimmedLength < MIN_CHARS ? `Write at least ${MIN_CHARS} characters to get feedback.` : "Answers are evaluated once; you cannot edit after submitting."}</span>
              <span className="tnum">
                {draft.length.toLocaleString("en-GB")} / {MAX_CHARS.toLocaleString("en-GB")}
              </span>
            </div>
            {listening && (
              <p role="status" aria-live="polite" className="flex items-center gap-2 text-sm font-medium text-destructive">
                <span aria-hidden className="size-2 animate-pulse rounded-full bg-destructive" />
                Listening. Your words are added to the answer as text when you pause.
              </p>
            )}
            {dictationError && <Alert tone="warning">{dictationError}</Alert>}
            {error && (
              <Alert
                tone="danger"
                title="Feedback could not be generated"
                action={
                  <Button size="sm" variant="outline" onClick={submit} disabled={submitting || trimmedLength < MIN_CHARS}>
                    Try again
                  </Button>
                }
              >
                {error}
              </Alert>
            )}
            <div className="flex flex-wrap items-center gap-3 pt-1">
              <Button type="submit" loading={submitting} disabled={trimmedLength < MIN_CHARS}>
                {submitting ? "Evaluating your answer" : "Submit for feedback"}
              </Button>
              {submitting && (
                <span role="status" aria-live="polite" className="text-sm text-muted-foreground">
                  This usually takes 10–20 seconds.
                </span>
              )}
            </div>
            <p className="text-xs text-muted-foreground">{FEEDBACK_SCOPE_NOTE}</p>
          </form>
        )}
      </article>

      {stored?.feedback && <FeedbackPanel feedback={stored.feedback} score={stored.score} whatGoodLooksLike={question.whatGoodLooksLike} />}

      <nav aria-label="Question navigation" className="flex flex-wrap items-center justify-between gap-3">
        <Button variant="outline" onClick={() => goTo(index - 1)} disabled={index === 0 || submitting}>
          <ArrowLeft aria-hidden /> Previous
        </Button>
        {stored && nextOpen !== -1 ? (
          <Button onClick={() => goTo(nextOpen)}>
            Next unanswered question <ArrowRight aria-hidden />
          </Button>
        ) : (
          <Button variant="outline" onClick={() => goTo(index + 1)} disabled={index >= total - 1 || submitting}>
            Next <ArrowRight aria-hidden />
          </Button>
        )}
      </nav>

      <Dialog open={consentOpen} onOpenChange={setConsentOpen}>
        <DialogContent title="Before you dictate" description="Dictation is optional. You can always type your answer instead.">
          <div className="space-y-3 text-sm">
            <p>Your browser will ask for microphone access. Speech is converted to text on your device/browser; CareerCraft AI stores only the text. Your voice is never analysed.</p>
            <ul className="list-disc space-y-1.5 pl-5 text-muted-foreground">
              <li>No audio is recorded, uploaded or kept by CareerCraft AI.</li>
              <li>The transcript is added to the answer box, where you can correct it before submitting.</li>
              <li>Depending on your browser, its own speech service may process audio to produce the text.</li>
            </ul>
          </div>
          <div className="mt-6 flex flex-wrap justify-end gap-2">
            <Button variant="outline" onClick={() => setConsentOpen(false)}>
              Type instead
            </Button>
            <Button
              onClick={() => {
                setConsented(true);
                setConsentOpen(false);
                startDictation(index);
              }}
            >
              <Mic aria-hidden /> Continue and allow microphone
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}
