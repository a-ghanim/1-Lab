import { LessonText } from "@/components/LessonText";
import { useEffect, useState } from "react";
import { Check, X, RefreshCw, ArrowLeft } from "lucide-react";
import { Button } from "@/components/ui/button";
import type { Module } from "@shared/schema";

type ModuleState = "ready" | "writing" | "failed";

export function getModuleState(module: Module): ModuleState {
  const content = module.content as any;
  if (content?.failed) return "failed";
  if (content?.loading === false || content?.overview) return "ready";
  return "writing";
}

function useElapsed(startedAt?: string | Date | null) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(id);
  }, []);
  if (!startedAt) return null;
  const seconds = Math.max(0, Math.floor((now - new Date(startedAt).getTime()) / 1000));
  return { seconds, label: `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}` };
}

// Typical end-to-end time for a six-module course on recent runs. The time-left estimate starts
// here and shifts to the actual pace once real progress comes in.
const EXPECTED_TOTAL_SECONDS = 85;
const OUTLINE_SECONDS = 8;
// Planning the outline counts for this share of the bar; writing the modules fills the rest.
const OUTLINE_SHARE = 0.1;

/** 0–1 for one module: streamed share while writing, 1 once it has landed (or failed). */
export function moduleProgress(module: Module): number {
  if (getModuleState(module) !== "writing") return 1;
  const progress = (module.content as any)?.progress;
  return typeof progress === "number" ? Math.min(1, Math.max(0, progress)) : 0;
}

function courseProgress(modules: Module[], elapsedSeconds: number): number {
  if (modules.length === 0) {
    // No modules until the outline lands: creep toward the outline share on time alone
    return Math.min(OUTLINE_SHARE * 0.95, (elapsedSeconds / OUTLINE_SECONDS) * OUTLINE_SHARE);
  }
  const written = modules.reduce((sum, m) => sum + moduleProgress(m), 0) / modules.length;
  return OUTLINE_SHARE + (1 - OUTLINE_SHARE) * written;
}

function timeLeftLabel(progress: number, elapsedSeconds: number): string {
  if (progress >= 0.995) return "done";
  // Blend from the typical total toward the pace actually observed as progress becomes meaningful
  const trust = Math.min(1, Math.max(0, (progress - 0.15) / 0.5));
  const projected = progress > 0 ? elapsedSeconds / progress : EXPECTED_TOTAL_SECONDS;
  const total = (1 - trust) * EXPECTED_TOTAL_SECONDS + trust * projected;
  let left = Math.max(0, total - elapsedSeconds);
  if (left <= 4) return "finishing up";
  // Coarser steps for longer waits so the number doesn't jitter every second
  left = left > 20 ? Math.round(left / 5) * 5 : Math.round(left);
  if (left < 60) return `about ${left} s left`;
  const min = Math.floor(left / 60);
  const sec = left % 60;
  return sec ? `about ${min} min ${sec} s left` : `about ${min} min left`;
}

/** Determinate bar for the whole course: real progress plus an honest time-left estimate. */
export function GenerationProgress({
  modules,
  startedAt,
  label = "Writing your course",
}: {
  modules: Module[];
  startedAt?: string | Date | null;
  label?: string;
}) {
  const elapsed = useElapsed(startedAt);
  const seconds = elapsed?.seconds ?? 0;
  const progress = courseProgress(modules, seconds);
  const percent = Math.round(progress * 100);
  return (
    <div>
      <div className="flex items-baseline justify-between gap-3 text-xs mb-2">
        <span className="text-foreground">
          {label} <span className="tabular-nums font-medium">{percent}%</span>
        </span>
        <span className="text-muted-foreground tabular-nums">{timeLeftLabel(progress, seconds)}</span>
      </div>
      <div
        className="h-1.5 bg-muted overflow-hidden"
        role="progressbar"
        aria-label={label}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={percent}
      >
        <div className="h-full bg-foreground transition-[width] duration-700 ease-out" style={{ width: `${percent}%` }} />
      </div>
    </div>
  );
}

/** While a course is being written, show its progress in the browser tab title so it's visible from other tabs. */
export function GenerationTabTitle({
  modules,
  startedAt,
  courseTitle,
  active,
}: {
  modules: Module[];
  startedAt?: string | Date | null;
  courseTitle: string;
  active: boolean;
}) {
  const elapsed = useElapsed(startedAt);
  const percent = Math.round(courseProgress(modules, elapsed?.seconds ?? 0) * 100);
  useEffect(() => {
    if (!active) return;
    const previous = document.title;
    document.title = `${percent}% · Writing ${courseTitle}`;
    return () => {
      document.title = previous;
    };
  }, [active, percent, courseTitle]);
  return null;
}

/** Thin per-module bar for the module list. */
export function ModuleProgressLine({ module }: { module: Module }) {
  const percent = Math.round(moduleProgress(module) * 100);
  return (
    <span className="block h-0.5 mt-1.5 bg-border overflow-hidden" aria-hidden="true">
      <span className="block h-full bg-foreground transition-[width] duration-700 ease-out" style={{ width: `${percent}%` }} />
    </span>
  );
}

function StepMarker({ state }: { state: "done" | "active" | "pending" }) {
  if (state === "done") {
    return (
      <span className="w-5 h-5 shrink-0 flex items-center justify-center bg-foreground text-background">
        <Check className="w-3 h-3" strokeWidth={2.5} />
      </span>
    );
  }
  if (state === "active") {
    return (
      <span className="w-5 h-5 shrink-0 border border-foreground flex items-center justify-center">
        <span className="w-1.5 h-1.5 bg-foreground animate-pulse-soft" />
      </span>
    );
  }
  return <span className="w-5 h-5 shrink-0 border border-border" />;
}

/** Shown while a course is being built: the real steps, a progress bar and time left. */
export function CourseBuildStatus({
  prompt,
  startedAt,
  modules,
}: {
  prompt: string;
  startedAt?: string | Date | null;
  modules: Module[];
}) {
  const elapsed = useElapsed(startedAt);
  const states = modules.map(getModuleState);
  const ready = states.filter((st) => st === "ready").length;
  const outlineDone = modules.length > 0;
  const allDone = outlineDone && states.every((st) => st !== "writing");

  const steps = [
    {
      title: "Plan the course",
      detail: outlineDone ? `${modules.length} modules planned` : "Breaking the topic into modules",
      state: outlineDone ? "done" : "active",
    },
    {
      title: "Write the modules",
      detail: outlineDone
        ? `${ready} of ${modules.length} ready · written in parallel`
        : "Lessons, examples, quizzes and resources",
      state: allDone ? "done" : outlineDone ? "active" : "pending",
    },
  ] as const;

  return (
    <div className="border border-border bg-card">
      <p className="sr-only" role="status">
        {modules.length === 0 ? "Planning the course…" : `${modules.filter((m) => getModuleState(m) === "ready").length} of ${modules.length} modules written`}
      </p>
      <div className="flex items-start justify-between gap-4 px-5 py-4 border-b border-border">
        <div className="min-w-0">
          <p className="font-medium line-clamp-2">
            <span className="text-muted-foreground">Building </span>
            {prompt}
          </p>
        </div>
        {elapsed && (
          <span className="font-mono text-xs tabular-nums text-muted-foreground pt-0.5" aria-label="Elapsed time">
            {elapsed.label}
          </span>
        )}
      </div>

      <ol className="px-5 py-5 space-y-5">
        {steps.map((step) => (
          <li key={step.title} className="flex gap-3">
            <StepMarker state={step.state} />
            <div className="min-w-0 flex-1">
              <p className={`text-sm ${step.state === "pending" ? "text-muted-foreground" : "text-foreground"}`}>
                {step.title}
              </p>
              <p className="text-xs text-muted-foreground mt-0.5">{step.detail}</p>
            </div>
          </li>
        ))}
      </ol>

      <div className="px-5 pb-5">
        <GenerationProgress modules={modules} startedAt={startedAt} />
      </div>
    </div>
  );
}

/** A module still being written: course progress, then the lesson text streaming in as it's written. */
export function ModuleWritingState({
  module,
  modules,
  startedAt,
  onRetry,
  retrying,
}: {
  module: Module;
  modules: Module[];
  startedAt?: string | Date | null;
  onRetry: () => void;
  retrying: boolean;
}) {
  const elapsed = useElapsed(startedAt);
  // A module normally lands well inside two minutes; only offer a retry after that
  const slow = (elapsed?.seconds ?? 0) > 120;
  const partial: string = (module.content as any)?.partial ?? "";

  const modulePercent = Math.round(moduleProgress(module) * 100);

  return (
    <div className="space-y-8">
      <div className="border-y border-border py-4">
        <GenerationProgress modules={modules} startedAt={startedAt} />
        <p className="mt-2 text-xs text-muted-foreground tabular-nums">
          {retrying ? "Rewriting this module" : "This module"} · {modulePercent}% written
        </p>
      </div>

      {partial.trim() ? (
        <LessonText
          text={partial}
          className="text-[1.0625rem] leading-[1.75] text-foreground/90"
          trailing={
            <span
              aria-hidden="true"
              className="inline-block w-[0.45em] h-[1.05em] ml-0.5 align-[-0.15em] bg-foreground animate-pulse-soft"
            />
          }
        />
      ) : (
        <div className="space-y-3" aria-hidden="true">
          {["w-full", "w-full", "w-11/12", "w-full", "w-3/5"].map((width, i) => (
            <div key={i} className={`h-3.5 skeleton ${width}`} />
          ))}
        </div>
      )}

      <div className="space-y-3" aria-hidden="true">
        {["w-full", "w-10/12", "w-2/3"].map((width, i) => (
          <div key={i} className={`h-3.5 skeleton ${width}`} />
        ))}
      </div>

      {slow && !retrying && (
        <div className="flex items-center justify-between gap-4 border border-border px-4 py-3">
          <p className="text-xs text-muted-foreground">This is taking longer than usual.</p>
          <Button variant="outline" size="sm" onClick={onRetry} className="gap-2" data-testid="button-retry-generate">
            <RefreshCw className="w-4 h-4" strokeWidth={1.5} />
            Retry
          </Button>
        </div>
      )}
    </div>
  );
}

/** A module whose generation failed, with a way to try again. */
export function ModuleFailedState({
  error,
  onRetry,
  retrying,
}: {
  error?: string;
  onRetry: () => void;
  retrying: boolean;
}) {
  return (
    <div className="border border-border bg-card px-5 py-6 flex flex-col items-start gap-3" role="alert">
      <span className="flex items-center gap-2 text-sm">
        <X className="w-4 h-4 text-destructive" strokeWidth={2} />
        This module couldn't be written
      </span>
      {error && <p className="text-xs text-muted-foreground font-mono break-words">{error}</p>}
      <Button variant="outline" size="sm" onClick={onRetry} disabled={retrying} className="gap-2 mt-1" data-testid="button-retry-generate">
        <RefreshCw className={`w-4 h-4 ${retrying ? "animate-spin" : ""}`} strokeWidth={1.5} />
        {retrying ? "Retrying..." : "Try again"}
      </Button>
    </div>
  );
}

/** The whole course failed before any module existed (usually the outline step). */
export function CourseFailedState({
  error,
  onRetry,
  retrying,
  onBack,
}: {
  error?: string;
  onRetry: () => void;
  retrying: boolean;
  onBack: () => void;
}) {
  return (
    <div className="border border-border bg-card px-5 py-6 flex flex-col items-start gap-3" role="alert">
      <p className="font-medium">We couldn't build this course</p>
      {error && <p className="text-xs text-muted-foreground font-mono break-words">{error}</p>}
      <div className="flex gap-2 mt-1">
        <Button size="sm" onClick={onRetry} disabled={retrying} className="gap-2" data-testid="button-retry-course">
          <RefreshCw className={`w-4 h-4 ${retrying ? "animate-spin" : ""}`} strokeWidth={1.5} />
          {retrying ? "Retrying..." : "Try again"}
        </Button>
        <Button size="sm" variant="outline" onClick={onBack} className="gap-2">
          <ArrowLeft className="w-4 h-4" strokeWidth={1.5} />
          Dashboard
        </Button>
      </div>
    </div>
  );
}
