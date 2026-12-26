import { useCallback, useId, useRef, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { NotebookChat, chatKey, useChatMessages } from "@/components/NotebookChat";
import { SourcesPanel } from "@/components/SourcesPanel";

interface CoursePanelProps {
  courseId: string;
  moduleId?: string;
  moduleLabel?: string;
  moduleTitle?: string;
  hasNextModule?: boolean;
  moduleCount: number;
  generating?: boolean;
  moduleReady?: boolean;
  /** Given on phones, where the panel is a full-screen sheet. */
  onClose?: () => void;
}

const TABS = [
  { id: "assistant", label: "Assistant" },
  { id: "sources", label: "Sources" },
] as const;
type Tab = (typeof TABS)[number]["id"];

/** The course's right-hand panel: the assistant, with the learner's sources behind a tab. */
export function CoursePanel({ courseId, onClose, ...chat }: CoursePanelProps) {
  const [tab, setTab] = useState<Tab>("assistant");
  const [confirmClear, setConfirmClear] = useState(false);
  const [busy, setBusy] = useState(false);
  const ids = useId();
  const tabRefs = useRef<Record<Tab, HTMLButtonElement | null>>({ assistant: null, sources: null });
  const queryClient = useQueryClient();
  const { data: messages = [] } = useChatMessages(courseId);
  const { data: sources = [] } = useQuery<unknown[]>({
    queryKey: ["/api/sources", courseId],
    queryFn: async () => {
      const res = await fetch(`/api/sources/${courseId}`, { credentials: "include" });
      if (!res.ok) return [];
      return res.json();
    },
  });

  const clearChat = useMutation({
    mutationFn: async () => {
      const res = await fetch(`/api/chat/${courseId}`, { method: "DELETE", credentials: "include" });
      if (!res.ok) throw new Error("Failed to clear chat");
    },
    onSuccess: () => queryClient.setQueryData(chatKey(courseId), []),
    onSettled: () => {
      setConfirmClear(false);
      requestAnimationFrame(() => tabRefs.current.assistant?.focus());
    },
  });

  const select = (next: Tab) => {
    setTab(next);
    tabRefs.current[next]?.focus();
  };
  const onBusyChange = useCallback((value: boolean) => setBusy(value), []);

  return (
    <div className="flex h-full min-h-0 flex-col bg-card">
      <div className="flex h-12 shrink-0 items-center justify-between gap-2 border-b border-border pl-4 pr-2">
        {confirmClear ? (
          <div className="flex w-full items-center justify-between gap-2 text-sm">
            <span>Start a new chat? This one is deleted.</span>
            <span className="flex gap-1">
              <Button variant="ghost" size="sm" className="h-8" onClick={() => setConfirmClear(false)} autoFocus>
                Cancel
              </Button>
              <Button
                variant="outline"
                size="sm"
                className="h-8 text-destructive hover:text-destructive"
                disabled={clearChat.isPending}
                onClick={() => clearChat.mutate()}
              >
                New chat
              </Button>
            </span>
          </div>
        ) : (
          <>
            <div
              role="tablist"
              aria-label="Course panel"
              className="flex items-center gap-5"
              onKeyDown={(e) => {
                if (e.key === "ArrowRight" || e.key === "ArrowLeft") {
                  e.preventDefault();
                  select(tab === "assistant" ? "sources" : "assistant");
                }
              }}
            >
              {TABS.map(({ id, label }) => {
                const active = tab === id;
                return (
                  <button
                    key={id}
                    ref={(el) => {
                      tabRefs.current[id] = el;
                    }}
                    id={`${ids}-${id}-tab`}
                    role="tab"
                    aria-selected={active}
                    aria-controls={`${ids}-${id}-panel`}
                    tabIndex={active ? 0 : -1}
                    onClick={() => setTab(id)}
                    className={`relative h-12 px-1 text-sm transition-colors focus-visible:outline focus-visible:outline-1 focus-visible:-outline-offset-4 focus-visible:outline-foreground ${
                      active
                        ? "font-medium text-foreground after:absolute after:inset-x-0 after:bottom-0 after:h-0.5 after:bg-foreground"
                        : "text-muted-foreground hover:text-foreground"
                    }`}
                  >
                    {label}
                    {id === "sources" && sources.length > 0 && (
                      <span className="ml-1.5 tabular-nums text-muted-foreground">{sources.length}</span>
                    )}
                  </button>
                );
              })}
            </div>
            <div className="flex items-center">
              {tab === "assistant" && messages.length > 0 && !busy && (
                <Button variant="ghost" size="sm" className="h-8 px-2 text-muted-foreground" onClick={() => setConfirmClear(true)}>
                  New chat
                </Button>
              )}
              {onClose && (
                <Button variant="ghost" size="sm" className="h-8 w-8 p-0" onClick={onClose} aria-label="Close the assistant">
                  <X className="h-4 w-4" strokeWidth={1.5} />
                </Button>
              )}
            </div>
          </>
        )}
      </div>
      {/* Both stay mounted, so an answer being written survives a look at the sources. */}
      <div className="flex-1 min-h-0">
        <div
          id={`${ids}-assistant-panel`}
          role="tabpanel"
          aria-labelledby={`${ids}-assistant-tab`}
          className="h-full"
          hidden={tab !== "assistant"}
        >
          <NotebookChat key={courseId} notebookId={courseId} onShowSources={() => select("sources")} onBusyChange={onBusyChange} {...chat} />
        </div>
        <div
          id={`${ids}-sources-panel`}
          role="tabpanel"
          aria-labelledby={`${ids}-sources-tab`}
          className="h-full"
          hidden={tab !== "sources"}
        >
          <SourcesPanel notebookId={courseId} embedded />
        </div>
      </div>
    </div>
  );
}
