import { memo, useEffect, useId, useLayoutEffect, useRef, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Link } from "wouter";
import ReactMarkdown from "react-markdown";
import { ArrowDown, ArrowUp, ArrowUpRight, Check, Copy, RotateCcw, Square } from "lucide-react";
import { Button } from "@/components/ui/button";
import { signInWithGoogle } from "@/hooks/use-auth";
import { PLAN_LINK, chatRefusals, type TurnedAway } from "@/lib/refusal-toast";
import type { RefusalAction } from "@shared/refusals";

export interface ChatMessage {
  id: string;
  role: "user" | "assistant";
  content: string;
  createdAt: string;
}

/** The server ends an answer that was stopped part-way with this line. */
const STOPPED_MARK = "\n\n[stopped]";

/**
 * What is in each course's question box, until it is sent or the person clears it. It is kept in sessionStorage, so
 * closing the panel, reloading the page or signing in again in this tab doesn't lose it. The Map covers blocked storage.
 */
const drafts = new Map<string, string>();
const draftKey = (notebookId: string) => `1lab:chat-draft:${notebookId}`;

function readDraft(notebookId: string) {
  try {
    return drafts.get(notebookId) ?? sessionStorage.getItem(draftKey(notebookId)) ?? "";
  } catch {
    return drafts.get(notebookId) ?? "";
  }
}

function writeDraft(notebookId: string, value: string) {
  if (value) drafts.set(notebookId, value);
  else drafts.delete(notebookId);
  try {
    if (value) sessionStorage.setItem(draftKey(notebookId), value);
    else sessionStorage.removeItem(draftKey(notebookId));
  } catch {
    // Storage blocked or full: the draft lasts for this visit only.
  }
}

/** Whether a draft is this question, or has it on its own line above something newer. */
const holds = (draft: string, question: string) => draft === question || draft.startsWith(`${question}\n`);

/**
 * The question being answered now, or the last one that stopped or failed.
 * `base` is how many saved messages there were when it was asked, so the
 * saved list can tell what the server has kept since.
 */
type Pending = { question: string; base: number } & (
  | { state: "thinking" }
  | { state: "writing"; text: string }
  | { state: "stopped"; text: string; note: string }
  | { state: "error"; text: string; error: string; canRetry: boolean; action?: RefusalAction }
);

interface NotebookChatProps {
  notebookId: string;
  moduleId?: string;
  /** "Module 3" and its title, for the chip in the composer. */
  moduleLabel?: string;
  moduleTitle?: string;
  hasNextModule?: boolean;
  moduleCount: number;
  generating?: boolean;
  /** False while the open module is still being written: there is nothing to ask about yet. */
  moduleReady?: boolean;
  onShowSources: () => void;
  onBusyChange?: (busy: boolean) => void;
}

export function chatKey(notebookId: string) {
  return ["/api/chat", notebookId];
}

export function useChatMessages(notebookId: string) {
  return useQuery<ChatMessage[]>({
    queryKey: chatKey(notebookId),
    queryFn: async () => {
      const res = await fetch(`/api/chat/${notebookId}`, { credentials: "include" });
      // Thrown, not emptied: a failed reload keeps the conversation already on screen.
      if (!res.ok) {
        throw new Error(res.status === 401 ? "Your session ended. Reload the page to sign in again." : "Couldn't load the conversation.");
      }
      return res.json();
    },
    enabled: !!notebookId,
  });
}

function starters(moduleTitle: string | undefined, hasNextModule: boolean | undefined) {
  if (!moduleTitle) return [];
  return [
    `Summarise “${moduleTitle}” in five points`,
    "Quiz me on this module",
    "Explain the hardest idea in it more simply",
    hasNextModule ? "How does this module connect to the next one?" : "What should I review from the whole course?",
  ];
}

function failure(status: number, message: string, from: { limit?: boolean; action?: RefusalAction }) {
  if (!navigator.onLine) return { error: "You're offline. Check your connection and try again.", canRetry: true };
  if (status === 401) return { error: "Your session ended. Reload the page to sign in again.", canRetry: false };
  // A day's allowance: trying again today can't work. The per-minute limit, also a 429, is not marked as one.
  if (from.limit) return { error: message, canRetry: false, action: from.action };
  return { error: message, canRetry: true };
}

export function NotebookChat({
  notebookId,
  moduleId,
  moduleLabel,
  moduleTitle,
  hasNextModule,
  moduleCount,
  generating,
  moduleReady = true,
  onShowSources,
  onBusyChange,
}: NotebookChatProps) {
  const queryClient = useQueryClient();
  const inputId = useId();
  const [input, setDraft] = useState(() => readDraft(notebookId));
  const [refusal, showRefusal] = useState(() => chatRefusals.get(notebookId) ?? null);
  const setRefusal = (value: TurnedAway | null) => {
    if (value) chatRefusals.set(notebookId, value);
    else chatRefusals.delete(notebookId);
    showRefusal(value);
  };
  const setInput = (value: string) => {
    writeDraft(notebookId, value);
    setDraft(value);
    // Cleared by hand or sent: the reason it was turned away goes with it.
    if (!value) setRefusal(null);
  };
  const [pending, setPending] = useState<Pending | null>(null);
  const [status, setStatus] = useState("");
  const [atBottom, setAtBottom] = useState(true);
  const abortRef = useRef<AbortController | null>(null);
  const opened = useRef(false);
  const following = useRef(false);
  const threadRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const busy = pending?.state === "thinking" || pending?.state === "writing";

  const { data: messages = [], isLoading, error: loadError } = useChatMessages(notebookId);

  useEffect(() => onBusyChange?.(busy), [busy, onBusyChange]);

  // Closing the panel stops the answer; the server keeps what was written, marked as stopped.
  useEffect(() => () => abortRef.current?.abort("closed"), []);

  // A cleared conversation takes a stopped or failed answer with it.
  useEffect(() => {
    if (messages.length === 0 && pending && !busy) setPending(null);
  }, [messages.length]); // eslint-disable-line react-hooks/exhaustive-deps

  // "all": a panel closed while it was asking still has to learn what the server kept.
  const refresh = () => queryClient.invalidateQueries({ queryKey: chatKey(notebookId), refetchType: "all" });

  const ask = async (question: string, retry = false) => {
    if (abortRef.current) return;
    const controller = new AbortController();
    abortRef.current = controller;
    const base = (queryClient.getQueryData<ChatMessage[]>(chatKey(notebookId)) ?? messages).length;
    setPending({ state: "thinking", question, base });
    setRefusal(null);
    following.current = true;
    setStatus("Writing an answer…");
    setAtBottom(true);
    let text = "";
    let accepted = false;
    try {
      const res = await fetch("/api/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify({ notebookId, moduleId, message: question, retry }),
        signal: controller.signal,
      });
      if (!res.ok || !res.body) {
        const body = await res.json().catch(() => ({}));
        throw Object.assign(new Error(body.error || "The answer could not be written."), {
          status: res.status,
          limit: body.limit === true,
          action: body.action,
        });
      }
      // The server has it now (it saves the question first), so the box lets go of its copy.
      accepted = true;
      if (readDraft(notebookId) === question) setInput("");
      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      let buffer = "";
      let finished = false;
      for (;;) {
        const { value, done } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
        const events = buffer.split("\n\n");
        buffer = events.pop() ?? "";
        for (const event of events) {
          if (!event.startsWith("data: ")) continue;
          const data = JSON.parse(event.slice(6));
          if (data.type === "text") {
            text = data.text;
            setPending({ state: "writing", question, base, text });
          } else if (data.type === "done") {
            finished = true;
          } else if (data.type === "error") {
            throw new Error(data.message);
          }
        }
      }
      if (!finished) throw new Error("The connection dropped before the answer finished.");
      await refresh();
      setPending(null);
      setStatus("Answer ready.");
    } catch (error: any) {
      await refresh();
      const saved = (queryClient.getQueryData<ChatMessage[]>(chatKey(notebookId)) ?? []).slice(base);
      const stopped = controller.signal.aborted;
      const why = stopped
        ? { error: "Stopped before the answer began.", canRetry: true }
        : failure(error.status ?? 0, error.message, error);
      // Turned away before the server kept it: the question goes back in the box, above anything typed since, and
      // the reason waits with it there instead of under a bubble that looks sent.
      if (!accepted && !retry && !saved.some((m) => m.role === "user" && m.content === question)) {
        const now = readDraft(notebookId);
        if (!holds(now, question)) setInput(now ? `${question}\n${now}` : question);
        // Closing the panel is not a refusal: the question just waits in the box.
        if (controller.signal.reason !== "closed") setRefusal({ question, ...why });
        setPending(null);
        setStatus(stopped ? "Stopped." : `Couldn't answer. ${why.error}`);
        return;
      }
      if (stopped) {
        // The server saves a stopped answer a moment after the connection closes; wait for it,
        // so the next question can't push it out of the thread.
        if (text) {
          for (let tries = 0; tries < 5; tries++) {
            const saved = queryClient.getQueryData<ChatMessage[]>(chatKey(notebookId)) ?? [];
            if (saved.length > base && saved[saved.length - 1].role === "assistant") break;
            await new Promise((resolve) => setTimeout(resolve, 500));
            await refresh();
          }
        }
        setPending(
          text
            ? { state: "stopped", question, base, text, note: "Stopped" }
            : { state: "error", question, base, text, ...why },
        );
        setStatus("Stopped.");
      } else {
        setPending({ state: "error", question, base, text, ...why });
        setStatus(`Couldn't answer. ${why.error}`);
      }
    } finally {
      abortRef.current = null;
    }
  };

  // What the server has kept since the question was asked.
  const since = pending ? messages.slice(pending.base) : [];
  const questionSaved = since.some((m) => m.role === "user" && m.content === pending?.question);
  const answerSaved = since.some((m) => m.role === "assistant");
  const last = messages[messages.length - 1];
  // A question saved without an answer (the page was closed, or an earlier answer failed).
  const unanswered = !pending && last?.role === "user" ? last.content : null;

  // Opening the panel shows the end of the conversation. While an answer is written the
  // thread follows it down, but never scrolls the question out of sight.
  useLayoutEffect(() => {
    const thread = threadRef.current;
    if (!thread || isLoading) return;
    const bottom = thread.scrollHeight - thread.clientHeight;
    if (!opened.current) {
      opened.current = true;
      thread.scrollTop = bottom;
    } else if (following.current && atBottom) {
      const question = thread.querySelector<HTMLElement>("[data-latest-question]");
      thread.scrollTop = question ? Math.min(bottom, question.offsetTop - 16) : bottom;
    }
  }, [messages, pending, atBottom, isLoading]);

  // The refusal box takes height from the thread: keep the thread's end in sight.
  useLayoutEffect(() => {
    const thread = threadRef.current;
    if (thread && refusal && atBottom) thread.scrollTop = thread.scrollHeight;
  }, [refusal]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    const textarea = inputRef.current;
    if (!textarea) return;
    textarea.style.height = "auto";
    textarea.style.height = `${Math.min(textarea.scrollHeight, 160)}px`;
  }, [input]);

  const submit = (question = input) => {
    const text = question.trim();
    if (!text || busy || !moduleReady) return;
    // A starter question leaves whatever is in the box where it is.
    if (question === input) setInput("");
    inputRef.current?.focus();
    ask(text);
  };

  const askAgain = ({ question }: TurnedAway) => {
    const now = readDraft(notebookId);
    // Edited since it came back: what is in the box is what they mean to ask.
    if (!holds(now, question)) return submit();
    // As Send does: the box lets go of the question, and gets it back if it is turned away again.
    setInput(now.slice(question.length).replace(/^\n/, ""));
    inputRef.current?.focus();
    ask(question);
  };

  const empty = !isLoading && messages.length === 0 && !pending;
  // The latest question, saved or not, is the one the thread keeps in view.
  const latestQuestion = pending && !questionSaved ? -1 : messages.map((m) => m.role).lastIndexOf("user");

  return (
    <div className="flex h-full min-h-0 flex-col bg-card">
      <p className="sr-only" role="status" aria-live="polite">
        {status}
      </p>
      <div
        ref={threadRef}
        onScroll={(e) => {
          const el = e.currentTarget;
          setAtBottom(el.scrollHeight - el.scrollTop - el.clientHeight < 48);
        }}
        className="relative flex-1 min-h-0 overflow-y-auto"
      >
        {isLoading ? (
          <div className="space-y-3 p-4" role="status">
            <span className="sr-only">Loading the conversation</span>
            <div className="skeleton ml-auto h-4 w-2/3" />
            <div className="skeleton h-4 w-full" />
            <div className="skeleton h-4 w-5/6" />
          </div>
        ) : empty ? (
          <div className="flex min-h-full flex-col justify-end px-4 pb-2 pt-8">
            {loadError && <p className="mb-4 text-sm text-destructive">{(loadError as Error).message}</p>}
            <h2 className="text-base font-medium tracking-tight">Ask about this course</h2>
            <p className="mt-1 text-sm text-muted-foreground">
              {generating ? (
                "The course is still being written. Answers can only use the modules that are ready."
              ) : (
                <>
                  Answers come from the module you're reading and the rest of the course, or from{" "}
                  <button type="button" onClick={onShowSources} className="underline underline-offset-2 hover:text-foreground">
                    sources you add
                  </button>
                  .
                </>
              )}
            </p>
            {!generating && moduleReady && moduleCount > 0 && (
              <ul className="mt-4 border-t border-border">
                {starters(moduleTitle, hasNextModule).map((starter) => (
                  <li key={starter} className="border-b border-border">
                    <button
                      type="button"
                      onClick={() => submit(starter)}
                      className="group -mx-1 flex w-[calc(100%+0.5rem)] items-center justify-between gap-3 px-1 py-2.5 text-left text-sm hover:bg-muted/60 focus-visible:outline focus-visible:outline-1 focus-visible:-outline-offset-1 focus-visible:outline-foreground"
                    >
                      <span>{starter}</span>
                      <ArrowUpRight
                        className="h-4 w-4 shrink-0 text-muted-foreground transition-opacity [@media(hover:hover)]:opacity-0 group-hover:opacity-100 group-focus-visible:opacity-100"
                        strokeWidth={1.5}
                        aria-hidden
                      />
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>
        ) : (
          <div className="space-y-6 px-4 py-5">
            {loadError && <p className="text-sm text-destructive">{(loadError as Error).message}</p>}
            {messages.map((message, index) =>
              message.role === "user" ? (
                <Question key={message.id} text={message.content} latest={index === latestQuestion} />
              ) : (
                <Answer key={message.id} text={message.content} />
              ),
            )}
            {unanswered && (
              <Notice text="This question has no answer yet.">
                <Button variant="outline" size="sm" className="h-8 gap-1.5 px-2.5" onClick={() => ask(unanswered, true)}>
                  <RotateCcw className="h-3.5 w-3.5" strokeWidth={1.5} />
                  Answer it
                </Button>
              </Notice>
            )}
            {pending && (
              <>
                {!questionSaved && <Question text={pending.question} latest />}
                {pending.state === "thinking" && (
                  <p className="text-sm" aria-hidden>
                    <span className="sweep-text">Thinking…</span>
                  </p>
                )}
                {pending.state === "writing" && <Answer text={pending.text} writing />}
                {pending.state === "stopped" && !answerSaved && <Answer text={pending.text} note={pending.note} />}
                {pending.state === "error" && !answerSaved && (
                  <>
                    {pending.text && <Answer text={pending.text} note="Unfinished" />}
                    {/* Read out by the status line above, so this is not a second alert. */}
                    <Notice text={pending.error} title="Couldn't answer.">
                      <NextSteps
                        action={pending.action}
                        retry={
                          pending.canRetry
                            ? () => {
                                inputRef.current?.focus();
                                ask(pending.question, questionSaved);
                              }
                            : undefined
                        }
                      />
                    </Notice>
                  </>
                )}
              </>
            )}
          </div>
        )}
      </div>

      <div className="relative shrink-0 px-3 pb-3 pt-2">
        {!atBottom && !empty && (
          <Button
            variant="outline"
            size="sm"
            onClick={() => {
              const thread = threadRef.current;
              thread?.scrollTo({ top: thread.scrollHeight, behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
            }}
            className="absolute -top-10 left-1/2 h-8 -translate-x-1/2 gap-1.5 bg-card px-3 text-xs"
          >
            <ArrowDown className="h-3.5 w-3.5" strokeWidth={1.5} />
            Latest
          </Button>
        )}
        {refusal && !busy && (
          <div className="mb-2">
            {/* Read out by the status line above when it lands, so this is not a second alert. */}
            <Notice text={refusal.error} title="Couldn't answer.">
              <NextSteps action={refusal.action} retry={refusal.canRetry ? () => askAgain(refusal) : undefined} />
            </Notice>
          </div>
        )}
        <form
          onSubmit={(e) => {
            e.preventDefault();
            submit();
          }}
          className="border border-border bg-background transition-colors focus-within:border-foreground"
        >
          <label htmlFor={inputId} className="sr-only">
            {moduleTitle ? "Ask about this module" : "Ask about this course"}
          </label>
          <textarea
            id={inputId}
            ref={inputRef}
            rows={1}
            value={input}
            onChange={(e) => setInput(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
                e.preventDefault();
                submit();
              }
            }}
            disabled={!moduleReady}
            placeholder={
              !moduleReady
                ? "This module is still being written…"
                : busy
                  ? "Wait for the answer, or press Stop"
                  : moduleTitle
                    ? "Ask about this module…"
                    : "Ask about this course…"
            }
            className="block w-full resize-none bg-transparent px-3 pt-2.5 text-base leading-6 placeholder:text-muted-foreground focus:outline-none sm:text-sm"
            data-testid="input-chat-message"
          />
          <div className="flex items-center justify-between gap-2 px-2 pb-2 pt-1">
            {moduleTitle ? (
              <span className="min-w-0 truncate pl-1 text-xs text-muted-foreground" title={`${moduleLabel} · ${moduleTitle}`}>
                {moduleLabel} · {moduleTitle}
              </span>
            ) : (
              <span />
            )}
            {busy ? (
              <Button
                type="button"
                size="icon"
                onClick={() => abortRef.current?.abort()}
                className="h-8 w-8 shrink-0"
                aria-label="Stop answering"
                data-testid="button-stop-message"
              >
                <Square className="h-3 w-3 fill-current" />
              </Button>
            ) : (
              <Button
                type="submit"
                size="icon"
                disabled={!input.trim() || !moduleReady}
                className="h-8 w-8 shrink-0 disabled:bg-muted disabled:text-muted-foreground disabled:opacity-100"
                aria-label="Send"
                data-testid="button-send-message"
              >
                <ArrowUp className="h-4 w-4" strokeWidth={2} />
              </Button>
            )}
          </div>
        </form>
        <p className="mt-1.5 text-xs text-muted-foreground">Answers are written by AI and can be wrong.</p>
      </div>
    </div>
  );
}

function Question({ text, latest }: { text: string; latest?: boolean }) {
  return (
    <div className="flex justify-end" data-latest-question={latest ? "" : undefined}>
      <p className="max-w-[85%] whitespace-pre-wrap break-words bg-muted px-3 py-2 text-sm">{text}</p>
    </div>
  );
}

function Notice({ text, title, children }: { text: string; title?: string; children?: React.ReactNode }) {
  return (
    <div className="space-y-2.5 border border-border px-3 py-2.5 text-sm">
      <p>
        {title && <span className="font-medium">{title} </span>}
        <span className="text-muted-foreground">{text}</span>
      </p>
      {children}
    </div>
  );
}

/** What a failed answer offers: the one thing the server says can be done, and another try where one can work. */
function NextSteps({ action, retry }: { action?: RefusalAction; retry?: () => void }) {
  if (!action && !retry) return null;
  return (
    <div className="flex flex-wrap gap-2">
      {action === "plan" && (
        <Button asChild variant="outline" size="sm" className="h-8 px-2.5">
          <Link href={PLAN_LINK}>See Plan</Link>
        </Button>
      )}
      {action === "signin" && (
        <Button type="button" variant="outline" size="sm" className="h-8 px-2.5" onClick={signInWithGoogle}>
          Sign in
        </Button>
      )}
      {retry && (
        <Button type="button" variant="outline" size="sm" className="h-8 gap-1.5 px-2.5" onClick={retry}>
          <RotateCcw className="h-3.5 w-3.5" strokeWidth={1.5} />
          Try again
        </Button>
      )}
    </div>
  );
}

const Markdown = memo(function Markdown({ text }: { text: string }) {
  return (
    <ReactMarkdown
      components={{
        p: (props) => <p className="mb-3 last:mb-0" {...props} />,
        ul: (props) => <ul className="mb-3 list-disc space-y-1 pl-5 last:mb-0" {...props} />,
        ol: (props) => <ol className="mb-3 list-decimal space-y-1 pl-5 last:mb-0" {...props} />,
        strong: (props) => <strong className="font-semibold" {...props} />,
        h1: (props) => <p className="mb-2 font-semibold" {...props} />,
        h2: (props) => <p className="mb-2 font-semibold" {...props} />,
        h3: (props) => <p className="mb-2 font-semibold" {...props} />,
        code: (props) => <code className="bg-muted px-1 py-0.5 text-[13px]" {...props} />,
        pre: (props) => (
          <pre className="mb-3 overflow-x-auto bg-muted p-3 text-[13px] [&_code]:bg-transparent [&_code]:p-0" {...props} />
        ),
        a: (props) => <a className="underline underline-offset-2" target="_blank" rel="noreferrer" {...props} />,
      }}
    >
      {text}
    </ReactMarkdown>
  );
});

function Answer({ text, writing, note }: { text: string; writing?: boolean; note?: string }) {
  const [copy, setCopy] = useState<"idle" | "done" | "failed">("idle");
  const stopped = text.endsWith(STOPPED_MARK);
  const body = stopped ? text.slice(0, -STOPPED_MARK.length) : text;
  const label = note ?? (stopped ? "Stopped" : null);
  return (
    <div>
      <div className="break-words text-[15px] leading-[1.65]">
        <Markdown text={body} />
      </div>
      {!writing && (
        <div className="mt-1.5 flex items-center gap-3 text-xs text-muted-foreground">
          {label && <span>{label}</span>}
          <button
            type="button"
            onClick={() => {
              navigator.clipboard.writeText(body).then(
                () => setCopy("done"),
                () => setCopy("failed"),
              );
              setTimeout(() => setCopy("idle"), 2000);
            }}
            className="-mx-1.5 inline-flex min-h-8 items-center gap-1 px-1.5 hover:text-foreground focus-visible:outline focus-visible:outline-1 focus-visible:outline-foreground"
          >
            {copy === "done" ? <Check className="h-3.5 w-3.5" strokeWidth={1.5} /> : <Copy className="h-3.5 w-3.5" strokeWidth={1.5} />}
            <span aria-live="polite">{copy === "done" ? "Copied" : copy === "failed" ? "Couldn't copy" : "Copy"}</span>
          </button>
        </div>
      )}
    </div>
  );
}
