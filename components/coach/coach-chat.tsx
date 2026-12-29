"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import { ArrowUp, MessagesSquare, Plus, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { ConfirmDialog } from "@/components/interview/confirm-dialog";
import { Alert } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/form";
import { deleteConversationAction } from "@/lib/actions/studio";
import { cn, relativeTime } from "@/lib/utils";
import { CoachMarkdown } from "./markdown";

export type CoachConversation = { id: string; title: string; updatedAt: string };
export type CoachMessage = { id: string; role: "user" | "assistant"; content: string };

const SUGGESTED = [
  "What skills am I missing for this role?",
  "Why did I fail my assessment?",
  "What should I learn next?",
  "How can I improve my CV?",
  "Which topics should I revise?",
  "Can I attempt another mock interview?",
  "How has my readiness improved?",
];

const ERROR_MARK = "[[error]]";
const MAX_LEN = 2000;
export const COACH_NOTE = "The coach uses your stored profile and assessment results. It labels general advice as such and cannot guarantee hiring outcomes.";

let localId = 0;
const nextId = () => `local-${++localId}`;

export function CoachChat({
  conversations,
  activeId,
  initialMessages,
  usage,
}: {
  conversations: CoachConversation[];
  activeId: string | null;
  initialMessages: CoachMessage[];
  usage: { used: number; max: number };
}) {
  const router = useRouter();
  const [convId, setConvId] = useState<string | null>(activeId);
  const convIdRef = useRef<string | null>(activeId);
  const [messages, setMessages] = useState<CoachMessage[]>(initialMessages);
  const [input, setInput] = useState("");
  const [streaming, setStreaming] = useState(false);
  const [error, setError] = useState<{ message: string; retryText: string | null } | null>(null);
  // Messages sent since the server last reported usage; discarded as soon as a fresher count arrives.
  const [sent, setSent] = useState({ base: usage.used, n: 0 });
  const used = usage.used + (sent.base === usage.used ? sent.n : 0);
  const [pendingDelete, setPendingDelete] = useState<CoachConversation | null>(null);
  const scroller = useRef<HTMLDivElement>(null);
  const stickToBottom = useRef(true);
  const abort = useRef<AbortController | null>(null);

  // Switch threads only when the URL points at a different conversation than the one in view.
  useEffect(() => {
    if (activeId === convIdRef.current) return;
    abort.current?.abort();
    convIdRef.current = activeId;
    setConvId(activeId);
    setMessages(initialMessages);
    setError(null);
    setStreaming(false);
    stickToBottom.current = true;
    // eslint-disable-next-line react-hooks/exhaustive-deps -- initialMessages always changes together with activeId
  }, [activeId]);

  useEffect(() => () => abort.current?.abort(), []);

  useEffect(() => {
    const el = scroller.current;
    if (el && stickToBottom.current) el.scrollTop = el.scrollHeight;
  }, [messages, streaming, error]);

  const send = useCallback(
    async (raw: string) => {
      const text = raw.trim();
      if (!text || streaming) return;
      if (text.length > MAX_LEN) {
        setError({ message: `Keep your message under ${MAX_LEN.toLocaleString("en-GB")} characters.`, retryText: null });
        return;
      }
      setError(null);
      setStreaming(true);
      stickToBottom.current = true;
      const userMsg: CoachMessage = { id: nextId(), role: "user", content: text };
      const replyId = nextId();
      setMessages((m) => [...m, userMsg, { id: replyId, role: "assistant", content: "" }]);
      setInput("");
      const dropReply = () => setMessages((m) => m.filter((x) => x.id !== replyId));
      const controller = new AbortController();
      abort.current = controller;
      let created: string | null = null;

      try {
        const res = await fetch("/api/coach", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ conversationId: convIdRef.current, message: text }),
          signal: controller.signal,
        });
        if (!res.ok || !res.body) {
          const json = (await res.json().catch(() => null)) as { error?: string } | null;
          // The message was not stored: remove it from the thread and put it back in the box.
          setMessages((m) => m.filter((x) => x.id !== replyId && x.id !== userMsg.id));
          setInput(text);
          setError({ message: json?.error ?? "The coach could not be reached. Please try again.", retryText: text });
          return;
        }
        setSent((s) => (s.base === usage.used ? { base: s.base, n: s.n + 1 } : { base: usage.used, n: 1 }));
        const headerId = res.headers.get("x-conversation-id");
        if (headerId && headerId !== convIdRef.current) {
          created = headerId;
          convIdRef.current = headerId;
          setConvId(headerId);
        }

        const reader = res.body.getReader();
        const decoder = new TextDecoder();
        let full = "";
        for (;;) {
          const { done, value } = await reader.read();
          if (done) break;
          full += decoder.decode(value, { stream: true });
          // Hold back output while it could still turn out to be an error marker.
          if (full.startsWith(ERROR_MARK) || ERROR_MARK.startsWith(full)) continue;
          const shown = full;
          setMessages((m) => m.map((x) => (x.id === replyId ? { ...x, content: shown } : x)));
        }
        full += decoder.decode();
        if (full.startsWith(ERROR_MARK)) {
          dropReply();
          setError({ message: full.slice(ERROR_MARK.length).trim() || "The coach could not answer. Please try again.", retryText: text });
        } else if (!full.trim()) {
          dropReply();
          setError({ message: "The coach returned an empty reply. Please try again.", retryText: text });
        } else {
          setMessages((m) => m.map((x) => (x.id === replyId ? { ...x, content: full } : x)));
        }
      } catch (e) {
        if ((e as { name?: string })?.name === "AbortError") return;
        setMessages((m) => m.filter((x) => x.id !== replyId || x.content.trim() !== ""));
        setError({ message: "The connection was interrupted before the reply finished. Check your connection and try again.", retryText: text });
      } finally {
        if (abort.current === controller) abort.current = null;
        if (!controller.signal.aborted) {
          setStreaming(false);
          if (created) router.replace(`/dashboard/coach?c=${encodeURIComponent(created)}`, { scroll: false });
          else router.refresh();
          requestAnimationFrame(() => document.getElementById("coach-input")?.focus());
        }
      }
    },
    [router, streaming, usage.used],
  );

  const limitReached = used >= usage.max;
  const empty = messages.length === 0;

  return (
    <div className="grid gap-5 lg:grid-cols-[272px_minmax(0,1fr)]">
      <aside aria-label="Conversations" className="flex flex-col rounded-lg border border-border bg-card shadow-soft lg:h-[calc(100dvh-17rem)] lg:min-h-[480px]">
        <div className="border-b border-border p-3">
          <Button asChild variant={convId ? "outline" : "secondary"} className="w-full">
            <Link href="/dashboard/coach">
              <Plus aria-hidden /> New conversation
            </Link>
          </Button>
        </div>
        {conversations.length ? (
          <ul className="max-h-56 flex-1 overflow-y-auto p-2 lg:max-h-none">
            {conversations.map((c) => {
              const active = c.id === convId;
              return (
                <li key={c.id} className={cn("group flex items-center gap-1 rounded-md", active ? "bg-accent" : "hover:bg-muted")}>
                  <Link href={`/dashboard/coach?c=${encodeURIComponent(c.id)}`} aria-current={active ? "page" : undefined} className="min-w-0 flex-1 px-2.5 py-2">
                    <span className={cn("block truncate text-sm", active ? "font-semibold text-accent-foreground" : "font-medium")}>{c.title || "Conversation"}</span>
                    <span className="block text-xs text-muted-foreground">{relativeTime(c.updatedAt)}</span>
                  </Link>
                  <button
                    type="button"
                    onClick={() => setPendingDelete(c)}
                    aria-label={`Delete conversation: ${c.title}`}
                    className="mr-1 grid size-8 shrink-0 place-items-center rounded-md text-muted-foreground hover:bg-card hover:text-destructive"
                  >
                    <Trash2 className="size-4" aria-hidden />
                  </button>
                </li>
              );
            })}
          </ul>
        ) : (
          <p className="p-4 text-sm text-muted-foreground">Your conversations will be listed here once you ask the coach a question.</p>
        )}
      </aside>

      <section aria-label="Conversation" className="flex h-[calc(100dvh-13rem)] min-h-[480px] flex-col rounded-lg border border-border bg-card shadow-soft lg:h-[calc(100dvh-17rem)]">
        <div
          ref={scroller}
          onScroll={(e) => {
            const el = e.currentTarget;
            stickToBottom.current = el.scrollHeight - el.scrollTop - el.clientHeight < 80;
          }}
          className="flex-1 overflow-y-auto p-4 sm:p-6"
        >
          {empty && !error ? (
            <div className="mx-auto flex h-full max-w-xl flex-col justify-center py-6">
              <span className="mb-4 grid size-11 place-items-center rounded-md border border-border bg-muted text-primary">
                <MessagesSquare className="size-5" aria-hidden />
              </span>
              <h2 className="font-serif text-2xl font-medium tracking-tight">Ask about your own progress</h2>
              <p className="mt-1.5 text-sm text-muted-foreground">Answers draw on your confirmed profile, target role, assessment results and roadmap. Start with one of these, or write your own question.</p>
              <ul className="mt-5 grid gap-2 sm:grid-cols-2">
                {SUGGESTED.map((s) => (
                  <li key={s}>
                    <button
                      type="button"
                      disabled={streaming || limitReached}
                      onClick={() => send(s)}
                      className="w-full rounded-md border border-border px-3.5 py-2.5 text-left text-sm font-medium transition-colors hover:border-primary/40 hover:bg-accent disabled:cursor-not-allowed disabled:opacity-50"
                    >
                      {s}
                    </button>
                  </li>
                ))}
              </ul>
            </div>
          ) : (
            <ol className="mx-auto max-w-3xl space-y-5" aria-live="polite" aria-busy={streaming}>
              {messages.map((m) =>
                m.role === "user" ? (
                  <li key={m.id} className="flex justify-end">
                    <div className="max-w-[85%] rounded-lg rounded-br-sm bg-primary px-4 py-2.5 text-sm leading-relaxed whitespace-pre-wrap text-primary-foreground">
                      <span className="sr-only">You: </span>
                      {m.content}
                    </div>
                  </li>
                ) : (
                  <li key={m.id} className="flex gap-3">
                    <span aria-hidden className="mt-0.5 grid size-7 shrink-0 place-items-center rounded-md border border-border bg-muted font-serif text-xs font-medium text-primary">
                      C
                    </span>
                    <div className="max-w-[calc(100%-2.5rem)] min-w-0 flex-1 rounded-lg rounded-tl-sm border border-border bg-background px-4 py-3">
                      <span className="sr-only">Coach: </span>
                      {m.content ? (
                        <CoachMarkdown text={m.content} />
                      ) : (
                        <span role="status" className="flex items-center gap-1.5 py-1 text-sm text-muted-foreground">
                          <span className="flex gap-1" aria-hidden>
                            <span className="size-1.5 animate-pulse rounded-full bg-muted-foreground" />
                            <span className="size-1.5 animate-pulse rounded-full bg-muted-foreground [animation-delay:150ms]" />
                            <span className="size-1.5 animate-pulse rounded-full bg-muted-foreground [animation-delay:300ms]" />
                          </span>
                          Reading your results
                        </span>
                      )}
                    </div>
                  </li>
                ),
              )}
              {error && (
                <li>
                  <Alert
                    tone="danger"
                    title="The coach could not reply"
                    action={
                      error.retryText ? (
                        <Button
                          size="sm"
                          variant="outline"
                          disabled={streaming}
                          onClick={() => {
                            const retry = error.retryText!;
                            // Drop the unanswered copy of the question so the retry does not show it twice.
                            setMessages((m) => (m.length && m[m.length - 1].role === "user" && m[m.length - 1].content === retry ? m.slice(0, -1) : m));
                            send(retry);
                          }}
                        >
                          Try again
                        </Button>
                      ) : undefined
                    }
                  >
                    {error.message}
                  </Alert>
                </li>
              )}
            </ol>
          )}
        </div>

        <form
          className="border-t border-border p-3 sm:p-4"
          onSubmit={(e) => {
            e.preventDefault();
            send(input);
          }}
        >
          <div className="mx-auto max-w-3xl">
            <div className="flex items-end gap-2">
              <label htmlFor="coach-input" className="sr-only">
                Message the coach
              </label>
              <Textarea
                id="coach-input"
                value={input}
                onChange={(e) => setInput(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
                    e.preventDefault();
                    send(input);
                  }
                }}
                rows={2}
                maxLength={MAX_LEN}
                disabled={streaming || limitReached}
                placeholder={limitReached ? "Daily message limit reached. It resets tomorrow." : "Ask about your skills, results, CV or next steps"}
                className="max-h-40 min-h-[52px] resize-none"
              />
              <Button type="submit" size="icon" className="size-[52px] shrink-0" loading={streaming} disabled={!input.trim() || limitReached} aria-label="Send message">
                {!streaming && <ArrowUp aria-hidden />}
              </Button>
            </div>
            <div className="mt-2 flex flex-wrap items-center justify-between gap-x-4 gap-y-1 text-xs text-muted-foreground">
              <span>Enter to send · Shift+Enter for a new line</span>
              <span className={cn("tnum", limitReached && "font-semibold text-warning")}>
                {Math.min(used, usage.max)} of {usage.max} messages used today
              </span>
            </div>
            <p className="mt-2 text-xs text-muted-foreground">{COACH_NOTE}</p>
          </div>
        </form>
      </section>

      <ConfirmDialog
        open={pendingDelete !== null}
        onOpenChange={(o) => !o && setPendingDelete(null)}
        title="Delete this conversation?"
        description="Every message in this conversation will be permanently removed. This cannot be undone."
        confirmLabel="Delete conversation"
        onConfirm={async () => {
          if (!pendingDelete) return null;
          const res = await deleteConversationAction(pendingDelete.id);
          if (!res.ok) return res.error;
          toast.success("Conversation deleted.");
          if (pendingDelete.id === convIdRef.current) router.replace("/dashboard/coach");
          else router.refresh();
          return null;
        }}
      />
    </div>
  );
}
