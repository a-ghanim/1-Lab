import { useState, useEffect, useCallback, useRef } from "react";
import { useRoute, useLocation, useSearch } from "wouter";
import { motion, AnimatePresence, MotionConfig } from "framer-motion";
import { useToast } from "@/hooks/use-toast";
import { useQuery, useQueryClient, useMutation } from "@tanstack/react-query";
import { refused, type Refused } from "@/lib/queryClient";
import { dismissRefusal, refusalToast } from "@/lib/refusal-toast";
import { Layout } from "@/components/Layout";
import { FocusTimer } from "@/components/FocusTimer";
import { CoursePanel } from "@/components/CoursePanel";
import {
  CourseBuildStatus,
  CourseFailedState,
  ModuleFailedState,
  ModuleWritingState,
  GenerationProgress,
  GenerationTabTitle,
  ModuleProgressLine,
  getModuleState,
} from "@/components/GenerationStatus";
import { AudioPlayer } from "@/components/AudioPlayer";
import { ShareCourseDialog } from "@/components/ShareCourseDialog";
import { ExportPDFButton } from "@/components/ExportPDFButton";
import { Certificate } from "@/components/Certificate";
import { CustomQuizForm } from "@/components/CustomQuizForm";
import { CustomQuizList } from "@/components/CustomQuizList";
import { LessonText, LessonInline, stripLessonMarkdown } from "@/components/LessonText";
import { LessonInteractives } from "@/components/interactives";
import { NotesPanel } from "@/components/NotesPanel";
import { BookmarkButton } from "@/components/BookmarkButton";
import { Button } from "@/components/ui/button";
import { Progress } from "@/components/ui/progress";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible";
import {
  ArrowLeft,
  ArrowRight,
  CheckCircle,
  Loader2,
  Check,
  X,
  ExternalLink,
  MessageSquare,
  Plus,
  ChevronDown,
  Headphones,
  PanelLeftClose,
  PanelLeftOpen,
} from "lucide-react";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import type { Course, Module, Quiz, Resource, Progress as ProgressType, CustomQuiz } from "@shared/schema";

/** One multiple-choice question: the verdict is said in words, and focus stays on the option. */
function QuizQuestion({
  id,
  question,
  options,
  correctAnswer,
  explanation,
  picked,
  onPick,
  testId,
}: {
  id: string;
  question: string;
  options: string[];
  correctAnswer: string;
  explanation?: string | null;
  picked?: string;
  onPick: (option: string) => void;
  testId: string;
}) {
  const letters = ["A", "B", "C", "D"];
  const revealed = picked !== undefined;
  const correctIndex = options.indexOf(correctAnswer);
  const questionId = `question-${id}`;
  return (
    <div className="space-y-3">
      <p id={questionId} className="font-medium">
        {question}
      </p>
      <div role="group" aria-labelledby={questionId} className="grid grid-cols-1 gap-2">
        {options.map((opt, i) => {
          const selected = picked === opt;
          const correct = opt === correctAnswer;
          return (
            <button
              key={opt}
              onClick={() => !revealed && onPick(opt)}
              aria-disabled={revealed || undefined}
              className={`p-3 text-left text-sm border transition-colors focus-visible:outline focus-visible:outline-1 focus-visible:outline-offset-2 focus-visible:outline-foreground ${
                revealed
                  ? `cursor-default ${
                      correct
                        ? "border-foreground"
                        : selected
                          ? "border-destructive bg-destructive/5"
                          : "border-border/60 text-foreground/70"
                    }`
                  : "border-border hover:border-foreground/50"
              }`}
              data-testid={`${testId}-option-${i}`}
            >
              <span className="flex items-center gap-3">
                <span className="w-5 h-5 shrink-0 flex items-center justify-center text-xs text-muted-foreground" aria-hidden="true">
                  {letters[i]}
                </span>
                <span className="flex-1">{opt}</span>
                {revealed && correct && (
                  <span className="w-5 h-5 shrink-0 bg-primary text-primary-foreground flex items-center justify-center">
                    <Check className="w-3.5 h-3.5" strokeWidth={2} aria-hidden="true" />
                    <span className="sr-only">Right answer</span>
                  </span>
                )}
                {revealed && selected && !correct && (
                  <X className="w-4 h-4 shrink-0 text-destructive" aria-label="Your answer" />
                )}
              </span>
            </button>
          );
        })}
      </div>
      <div role="status" className="text-base leading-relaxed">
        {revealed && (
          <>
            <p className="font-medium">
              {picked === correctAnswer
                ? "Correct."
                : correctIndex >= 0
                  ? `Not quite. The answer is ${letters[correctIndex]}.`
                  : "Not quite."}
            </p>
            {explanation && <p className="mt-1 text-foreground/80">{explanation}</p>}
          </>
        )}
      </div>
    </div>
  );
}

/** Minutes to read a written module at 220 words a minute; null while it is still being written. */
function readMinutes(module: Module): number | null {
  if (getModuleState(module) !== "ready") return null;
  const c = module.content as any;
  const text = [
    c?.overview,
    c?.detailedExplanation,
    ...(Array.isArray(c?.keyPoints) ? c.keyPoints : []),
    ...(Array.isArray(c?.examples) ? c.examples.map((e: any) => e?.content) : []),
  ]
    .filter((t) => typeof t === "string")
    .join(" ");
  const words = text.split(/\s+/).filter(Boolean).length;
  return words < 50 ? null : Math.max(1, Math.round(words / 220));
}

export default function CourseView() {
  const [, params] = useRoute("/courses/:id");
  const [, navigate] = useLocation();
  const searchString = useSearch();
  const isStreaming = searchString.includes("streaming=true");
  const courseId = params?.id;
  const queryClient = useQueryClient();

  const [selectedModuleIndex, setSelectedModuleIndex] = useState(0);
  const [selectedAnswers, setSelectedAnswers] = useState<Record<number, string>>({});
  const [showFeedback, setShowFeedback] = useState<Record<number, boolean>>({});
  const [selectedCustomAnswers, setSelectedCustomAnswers] = useState<Record<string, string>>({});
  const [showCustomFeedback, setShowCustomFeedback] = useState<Record<string, boolean>>({});
  const [completedModules, setCompletedModules] = useState<Set<string>>(new Set());
  const [showChatPanel, setShowChatPanel] = useState(true);
  const [showMobileChat, setShowMobileChat] = useState(false);
  // Three columns (modules, lesson, assistant) only from 1280px; below that the modules and
  // the assistant open over the lesson.
  const [isDesktop, setIsDesktop] = useState(() => matchMedia("(min-width: 1280px)").matches);
  const [railHidden, setRailHidden] = useState(() => {
    try {
      return localStorage.getItem("1lab:rail-hidden") === "1";
    } catch {
      return false;
    }
  });
  const hideRail = (hidden: boolean) => {
    setRailHidden(hidden);
    try {
      localStorage.setItem("1lab:rail-hidden", hidden ? "1" : "0");
    } catch {
      // Storage blocked: the choice lasts for this visit only.
    }
    // The pressed button goes away; focus its counterpart.
    setTimeout(() => document.getElementById(hidden ? "show-modules" : "hide-modules")?.focus());
  };
  const { toast } = useToast();
  const [finished, setFinished] = useState(false);
  const [readFar, setReadFar] = useState(false);
  const headingRef = useRef<HTMLHeadingElement | null>(null);
  // Set when the title should take focus as it appears (after the old module has faded out).
  const focusHeading = useRef(false);
  const headingMounted = (el: HTMLHeadingElement | null) => {
    headingRef.current = el;
    if (el && focusHeading.current) {
      focusHeading.current = false;
      el.focus({ preventScroll: true });
    }
  };
  const firstModuleShown = useRef(true);
  const advancing = useRef(false);
  const [showModules, setShowModules] = useState(false);
  const [showAudio, setShowAudio] = useState(false);
  useEffect(() => {
    const query = matchMedia("(min-width: 1280px)");
    const change = () => {
      setIsDesktop(query.matches);
      // The sheet only exists below 1280px; don't leave it "open" (and the page inert) after a resize.
      if (query.matches) setShowMobileChat(false);
    };
    query.addEventListener("change", change);
    return () => query.removeEventListener("change", change);
  }, []);
  // The phone sheet is modal: focus moves into it, Escape closes it, and focus returns to its button.
  useEffect(() => {
    if (!showMobileChat) return;
    const opener = document.activeElement as HTMLElement | null;
    const frame = setTimeout(() =>
      document.querySelector<HTMLElement>('#assistant-sheet [role="tab"][tabindex="0"]')?.focus(),
    );
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setShowMobileChat(false);
    };
    document.addEventListener("keydown", onKey);
    // Everything behind the sheet is out of reach while it is open.
    const behind = Array.from(document.querySelectorAll<HTMLElement>("[data-course-page], header"));
    behind.forEach((el) => el.setAttribute("inert", ""));
    return () => {
      clearTimeout(frame);
      document.removeEventListener("keydown", onKey);
      behind.forEach((el) => el.removeAttribute("inert"));
      opener?.focus();
    };
  }, [showMobileChat]);
  // On a phone a waiting limit message would lie over the assistant's box and its Send button.
  useEffect(() => {
    if (showMobileChat) dismissRefusal();
  }, [showMobileChat]);
  const [showCustomQuizForm, setShowCustomQuizForm] = useState(false);
  const [showNotesPanel, setShowNotesPanel] = useState(false);
  const moduleStartTime = useRef<number>(Date.now());

  const { data: courseProgress } = useQuery<ProgressType[]>({
    queryKey: ["/api/progress", courseId],
    queryFn: async () => {
      const res = await fetch(`/api/progress/${courseId}`, { credentials: "include" });
      if (!res.ok) return [];
      return res.json();
    },
    enabled: !!courseId,
  });

  useEffect(() => {
    if (!courseProgress) return;
    setCompletedModules(new Set(courseProgress.filter((p) => p.completed).map((p) => p.moduleId || "")));
  }, [courseProgress]);

  useEffect(() => {
    moduleStartTime.current = Date.now();
  }, [selectedModuleIndex]);

  const markModuleComplete = useMutation({
    mutationFn: async ({ moduleId, timeSpent }: { moduleId: string; timeSpent: number }) => {
      const res = await fetch("/api/progress/update", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify({
          courseId,
          moduleId,
          completed: true,
          timeSpent: Math.round(timeSpent / 60),
        }),
      });
      if (!res.ok) throw new Error("Failed to update progress");
      return res.json();
    },
    onSuccess: (_, { moduleId }) => {
      setCompletedModules(prev => new Set(Array.from(prev).concat(moduleId)));
      queryClient.invalidateQueries({ queryKey: ["/api/progress", courseId] });
      queryClient.invalidateQueries({ queryKey: ["/api/stats"] });
      queryClient.invalidateQueries({ queryKey: ["/api/streak"] });
    },
  });

  const regenerateModule = useMutation({
    mutationFn: async (moduleId: string) => {
      const res = await fetch(`/api/modules/${moduleId}/regenerate`, {
        method: "POST",
        credentials: "include",
      }).catch(() => null);
      if (!res?.ok) {
        const error = await refused(res, "Couldn't rewrite this module. Try again.");
        throw Object.assign(error, { onThePage: res?.status === 500 });
      }
      return res.json();
    },
    onError: (error: Refused & { onThePage?: boolean }) => {
      // A rewrite that failed while it was being written is saved on the module, and the page says so there.
      queryClient.invalidateQueries({ queryKey: ["/api/courses", courseId, "modules"] });
      if (!error.onThePage) refusalToast(error);
    },
    onSuccess: () => {
      dismissRefusal();
      queryClient.invalidateQueries({ queryKey: ["/api/courses", courseId, "modules"] });
      queryClient.invalidateQueries({ queryKey: ["/api/modules", currentModule?.id, "quizzes"] });
      queryClient.invalidateQueries({ queryKey: ["/api/modules", currentModule?.id, "resources"] });
    },
  });

  const { data: course, isLoading: courseLoading } = useQuery<Course>({
    queryKey: ["/api/courses", courseId],
    queryFn: async () => {
      const res = await fetch(`/api/courses/${courseId}`, { credentials: "include" });
      if (!res.ok) throw new Error("Course not found");
      return res.json();
    },
    enabled: !!courseId,
    // Keep following a generation while the tab is in the background (the tab title shows progress)
    refetchIntervalInBackground: true,
    refetchInterval: (query) =>
      isStreaming || (query.state.data?.curriculum as any)?.generating ? 1500 : false,
  });

  const courseGenerating = (course?.curriculum as any)?.generating === true;

  const { data: modules = [], isLoading: modulesLoading } = useQuery<Module[]>({
    queryKey: ["/api/courses", courseId, "modules"],
    queryFn: async () => {
      const res = await fetch(`/api/courses/${courseId}/modules`, { credentials: "include" });
      // Throw rather than return [] so a failed poll keeps the last good list instead of blanking the course
      if (!res.ok) throw new Error(`Failed to load modules (${res.status})`);
      return res.json();
    },
    enabled: !!courseId,
    // Keep following a generation while the tab is in the background (the tab title shows progress)
    refetchIntervalInBackground: true,
    refetchInterval: (query) =>
      isStreaming || courseGenerating || query.state.data?.some((m) => getModuleState(m) === "writing")
        ? 1000
        : false,
  });

  const retryCourse = useMutation({
    mutationFn: async () => {
      const res = await fetch(`/api/courses/${courseId}/retry`, { method: "POST", credentials: "include" }).catch(() => null);
      if (!res?.ok) throw await refused(res, "Couldn't write this course. Try again.");
      return res.json();
    },
    onError: (error: Refused) => refusalToast(error),
    onSuccess: () => {
      dismissRefusal();
      queryClient.invalidateQueries({ queryKey: ["/api/courses", courseId] });
    },
  });

  const isModuleLoading = useCallback((module: Module) => getModuleState(module) === "writing", []);

  useEffect(() => {
    if (isStreaming && modules.length > 0) {
      const allLoaded = modules.every(m => !isModuleLoading(m));
      if (allLoaded) {
        navigate(`/courses/${courseId}`, { replace: true });
      }
    }
  }, [modules, isStreaming, courseId, navigate, isModuleLoading]);

  const curriculumGenerating =
    (course?.curriculum as any)?.generating === true || modules.some((m) => getModuleState(m) === "writing");
  // The tab names the module being read.
  useEffect(() => {
    const m = modules[selectedModuleIndex];
    if (!course?.title) return;
    // While the course is writing, GenerationTabTitle owns the tab title (it shows the progress).
    if (curriculumGenerating) return;
    const previous = document.title;
    document.title = finished ? `Finished · ${course.title}` : m ? `${m.title} · ${course.title}` : course.title;
    return () => {
      document.title = previous;
    };
  }, [course?.title, modules, selectedModuleIndex, finished, curriculumGenerating]);

  // Open on the module in the address (bookmarks link to it), else on the first one not done.
  const opened = useRef(false);
  // Read once: this page rewrites ?module= itself as the reader moves.
  const askedModule = useRef(new URLSearchParams(searchString).get("module"));
  useEffect(() => {
    if (opened.current || modules.length === 0 || courseProgress === undefined) return;
    opened.current = true;
    const asked = Number(askedModule.current ?? NaN);
    const done = new Set(courseProgress.filter((p) => p.completed).map((p) => p.moduleId));
    const start =
      Number.isInteger(asked) && asked >= 0 && asked < modules.length
        ? asked
        : Math.max(0, modules.findIndex((m) => !done.has(m.id)));
    // Opening on a module is not a move the reader made, so the title doesn't take focus.
    if (start !== selectedModuleIndex) {
      firstModuleShown.current = true;
      setSelectedModuleIndex(start);
    }
  }, [modules, courseProgress]);

  const currentModule = modules[selectedModuleIndex];

  const { data: quizzes = [] } = useQuery<Quiz[]>({
    queryKey: ["/api/modules", currentModule?.id, "quizzes"],
    queryFn: async () => {
      const res = await fetch(`/api/modules/${currentModule.id}/quizzes`, { credentials: "include" });
      if (!res.ok) return [];
      return res.json();
    },
    enabled: !!currentModule?.id,
  });

  const { data: resources = [] } = useQuery<Resource[]>({
    queryKey: ["/api/modules", currentModule?.id, "resources"],
    queryFn: async () => {
      const res = await fetch(`/api/modules/${currentModule.id}/resources`, { credentials: "include" });
      if (!res.ok) return [];
      return res.json();
    },
    enabled: !!currentModule?.id,
  });

  const { data: customQuizzes = [] } = useQuery<CustomQuiz[]>({
    queryKey: ["/api/custom-quizzes", currentModule?.id],
    queryFn: async () => {
      const res = await fetch(`/api/custom-quizzes/${currentModule.id}`, { credentials: "include" });
      if (!res.ok) return [];
      return res.json();
    },
    enabled: !!currentModule?.id,
  });

  useEffect(() => {
    setSelectedAnswers({});
    setShowFeedback({});
    setSelectedCustomAnswers({});
    setShowCustomFeedback({});
    setShowCustomQuizForm(false);
    setShowAudio(false);
    setReadFar(false);
    document.querySelector("[data-course-page]")?.scrollTo({ top: 0 });
    // Keep the module in the address, so a reload or a bookmark comes back to it.
    const url = new URL(window.location.href);
    url.searchParams.set("module", String(selectedModuleIndex));
    window.history.replaceState(window.history.state, "", url);
    // After the first module, a change moves focus to the new title so it is announced.
    if (firstModuleShown.current) firstModuleShown.current = false;
    else focusHeading.current = true;
  }, [selectedModuleIndex]);

  const checkAnswer = (qIndex: number, option: string) => {
    setSelectedAnswers(prev => ({ ...prev, [qIndex]: option }));
    setShowFeedback(prev => ({ ...prev, [qIndex]: true }));
  };

  const checkCustomAnswer = (quizId: string, option: string) => {
    setSelectedCustomAnswers(prev => ({ ...prev, [quizId]: option }));
    setShowCustomFeedback(prev => ({ ...prev, [quizId]: true }));
  };

  // Marks the open module done (if it isn't), and only then moves on. A second press within a
  // moment of moving is ignored, so a double click can't mark the next, unread module too.
  const markDone = async () => {
    if (!currentModule || completedModules.has(currentModule.id)) return true;
    try {
      await markModuleComplete.mutateAsync({
        moduleId: currentModule.id,
        timeSpent: Date.now() - moduleStartTime.current,
      });
      return true;
    } catch {
      toast({ title: "Couldn't save your progress. Try again.", variant: "destructive" });
      return false;
    }
  };

  const goToNextModule = async () => {
    if (advancing.current) return;
    advancing.current = true;
    try {
      if ((await markDone()) && selectedModuleIndex < modules.length - 1) {
        setSelectedModuleIndex(selectedModuleIndex + 1);
      }
    } finally {
      setTimeout(() => (advancing.current = false), 600);
    }
  };

  const skipToNextModule = () => {
    if (selectedModuleIndex < modules.length - 1) setSelectedModuleIndex(selectedModuleIndex + 1);
  };

  const goToPrevModule = () => {
    if (selectedModuleIndex > 0) {
      setSelectedModuleIndex(selectedModuleIndex - 1);
    }
  };

  // The last module: mark it done and stay, on a page that says the course is finished.
  const handleCompleteCourse = async () => {
    if (currentModule && getModuleState(currentModule) === "ready" && !(await markDone())) return;
    focusHeading.current = true;
    setFinished(true);
    document.querySelector("[data-course-page]")?.scrollTo({ top: 0 });
  };

  if (courseLoading || modulesLoading) {
    return (
      <Layout>
        <div className="min-h-screen flex items-center justify-center">
          <Loader2 className="w-8 h-8 animate-spin text-muted-foreground" />
        </div>
      </Layout>
    );
  }

  if (!course) {
    return (
      <Layout>
        <div className="min-h-screen flex flex-col items-center justify-center gap-4">
          <p className="text-muted-foreground">Course not found</p>
          <Button onClick={() => navigate("/dashboard")} variant="outline">
            <ArrowLeft className="w-4 h-4 mr-2" />
            All courses
          </Button>
        </div>
      </Layout>
    );
  }

  const curriculum = course.curriculum as any;
  // No modules, not writing, and started minutes ago: it won't arrive, so offer the retry.
  const startedMs = new Date(curriculum?.startedAt ?? course.createdAt ?? Date.now()).getTime();
  const stalled = curriculum?.generating !== true && Date.now() - startedMs > 3 * 60 * 1000;
  const courseFailed = (curriculum?.failed === true || stalled) && modules.length === 0;
  const isGenerating = !courseFailed && (curriculum?.generating === true || modules.length === 0);
  const generationStartedAt = curriculum?.startedAt ?? course.createdAt;
  const moduleContent = currentModule?.content as any;
  const panelProps = {
    moduleId: currentModule?.id,
    moduleLabel: currentModule ? `Module ${selectedModuleIndex + 1}` : undefined,
    moduleTitle: currentModule?.title,
    hasNextModule: selectedModuleIndex < modules.length - 1,
    moduleCount: modules.length,
    generating: isGenerating,
    moduleReady: !!currentModule && !isModuleLoading(currentModule),
  };

  const getFullContent = () => {
    if (!moduleContent) return "";
    const parts = [];
    if (moduleContent.overview) parts.push(stripLessonMarkdown(moduleContent.overview));
    if (moduleContent.detailedExplanation) parts.push(stripLessonMarkdown(moduleContent.detailedExplanation));
    if (moduleContent.keyPoints?.length) parts.push(stripLessonMarkdown(moduleContent.keyPoints.join(". ")));
    return parts.join("\n\n");
  };

  const railVisible = isDesktop && !railHidden;
  const doneCount = modules.filter((m) => completedModules.has(m.id)).length;
  const allDone = modules.length > 0 && doneCount === modules.length;
  const stillWriting = isGenerating || modules.some(isModuleLoading);
  const moduleNumber = selectedModuleIndex + 1;
  const currentMinutes = currentModule ? readMinutes(currentModule) : null;
  const currentState = currentModule ? getModuleState(currentModule) : null;
  const isLast = selectedModuleIndex >= modules.length - 1;

  const backLink = (
    <button
      onClick={() => navigate("/dashboard")}
      className="flex items-center gap-2 min-h-8 text-sm text-muted-foreground hover:text-foreground transition-colors focus-visible:outline focus-visible:outline-1 focus-visible:outline-foreground"
      data-testid="button-back-dashboard"
    >
      <ArrowLeft className="w-4 h-4" strokeWidth={1.5} />
      All courses
    </button>
  );

  const writingIndex = modules.findIndex(isModuleLoading);
  const progressBlock = isGenerating ? (
    <GenerationProgress modules={modules} startedAt={generationStartedAt} label="Writing" />
  ) : (
    <div>
      <p className="text-xs text-muted-foreground mb-2">
        {doneCount} of {modules.length} done
        {writingIndex >= 0 && ` · writing module ${writingIndex + 1}`}
      </p>
      <Progress
        value={modules.length > 0 ? (doneCount / modules.length) * 100 : 0}
        className="h-0.5"
        aria-label={`${doneCount} of ${modules.length} modules done`}
      />
    </div>
  );

  const moduleRows = (onPick?: () => void) =>
    isGenerating && modules.length === 0 ? (
      <div className="space-y-2 p-2" role="status">
        <span className="sr-only">Writing the modules…</span>
        {[1, 2, 3, 4].map((i) => (
          <div key={i} className="h-10 skeleton" />
        ))}
      </div>
    ) : (
      <ol className="space-y-px">
        {modules.map((module, idx) => {
          const loading = isModuleLoading(module);
          const failed = getModuleState(module) === "failed";
          const done = completedModules.has(module.id);
          const current = idx === selectedModuleIndex && !finished;
          const minutes = readMinutes(module);
          const detail = loading
            ? "Writing…"
            : failed
              ? "Couldn't write this module"
              : [done ? "Done" : null, minutes ? `${minutes} min read` : null].filter(Boolean).join(" · ");
          return (
            <li key={module.id}>
              <button
                onClick={() => {
                  setSelectedModuleIndex(idx);
                  onPick?.();
                }}
                aria-current={current ? "step" : undefined}
                className={`w-full flex items-start gap-3 px-3 py-2.5 min-h-11 text-left text-sm transition-colors focus-visible:outline focus-visible:outline-1 focus-visible:-outline-offset-1 focus-visible:outline-foreground ${
                  current
                    ? "bg-foreground/[0.06] text-foreground"
                    : "text-muted-foreground hover:text-foreground hover:bg-muted/60"
                }`}
                data-testid={`button-module-${idx}`}
              >
                <span
                  className={`w-5 h-5 mt-px shrink-0 flex items-center justify-center text-xs tabular-nums ${done || current ? "text-foreground" : ""}`}
                  aria-hidden="true"
                >
                  {loading ? (
                    <Loader2 className="w-3 h-3 animate-spin" />
                  ) : failed ? (
                    <X className="w-3 h-3 text-destructive" strokeWidth={2} />
                  ) : done ? (
                    <Check className="w-3.5 h-3.5" strokeWidth={2} />
                  ) : (
                    idx + 1
                  )}
                </span>
                <span className="flex-1 min-w-0">
                  <span className={`block leading-snug [overflow-wrap:anywhere] ${current ? "font-medium" : ""}`}>{module.title}</span>
                  {detail && <span className="block mt-0.5 text-xs text-muted-foreground">{detail}</span>}
                  {loading && <ModuleProgressLine module={module} />}
                </span>
              </button>
            </li>
          );
        })}
      </ol>
    );

  const openAssistant = () => (isDesktop ? setShowChatPanel(true) : setShowMobileChat(true));

  return (
    <Layout wide>
      <MotionConfig reducedMotion="user">
      <div className="flex h-[calc(100dvh-3.5rem)] bg-background">
        {/* Modules: a rail from 1280px unless hidden; a dialog otherwise */}
        {railVisible && (
          <aside className="flex w-72 shrink-0 flex-col border-r border-border" aria-label="Course">
            <div className="flex items-center justify-between px-5 pt-4">
              {backLink}
              <Button
                variant="ghost"
                size="sm"
                className="h-8 w-8 p-0 text-muted-foreground hover:text-foreground"
                onClick={() => hideRail(true)}
                aria-label="Hide modules"
                id="hide-modules"
              >
                <PanelLeftClose className="w-4 h-4" strokeWidth={1.5} />
              </Button>
            </div>
            <div className="px-5 pt-4 pb-4 border-b border-border">
              <p className="font-medium leading-snug line-clamp-3 [overflow-wrap:anywhere]" title={course.title}>
                {course.title}
              </p>
              <div className="mt-3">{progressBlock}</div>
            </div>
            <nav className="flex-1 overflow-y-auto p-2" aria-label="Modules">
              {moduleRows()}
            </nav>
            <div className="border-t border-border px-5 py-2">
              <FocusTimer inline courseId={courseId} moduleId={currentModule?.id} />
            </div>
          </aside>
        )}

        <Dialog open={showModules} onOpenChange={setShowModules}>
          <DialogContent
            onOpenAutoFocus={(e) => {
              // Start on the module being read, not the first in the list.
              const row = document.querySelector<HTMLElement>('[role="dialog"] [aria-current="step"]');
              if (row) {
                e.preventDefault();
                row.focus();
              }
            }}
            onCloseAutoFocus={(e) => {
              // The picker may have gone with the old module; land on the title instead.
              e.preventDefault();
              (document.querySelector<HTMLElement>("[data-testid=button-module-picker]") ?? headingRef.current)?.focus();
            }}
            className="p-0 gap-0 flex flex-col max-w-none translate-x-0 translate-y-0 left-0 top-auto bottom-0 w-full max-h-[85dvh] border-x-0 border-b-0 sm:rounded-none sm:top-14 sm:bottom-0 sm:max-h-none sm:w-80 sm:border-t-0 sm:border-r data-[state=open]:slide-in-from-left-0 data-[state=open]:slide-in-from-top-0 data-[state=closed]:slide-out-to-left-0 data-[state=closed]:slide-out-to-top-0 data-[state=open]:zoom-in-100 data-[state=closed]:zoom-out-100"
          >
            <div className="px-5 pt-5 pb-4 pr-12 border-b border-border">
              <DialogTitle className="text-base font-medium leading-snug">{course.title}</DialogTitle>
              <DialogDescription className="sr-only">Pick a module to read.</DialogDescription>
              <div className="mt-3">{progressBlock}</div>
            </div>
            <nav className="flex-1 min-h-0 overflow-y-auto p-2" aria-label="Modules">
              {moduleRows(() => setShowModules(false))}
            </nav>
            <div className="border-t border-border px-5 py-2">
              <FocusTimer inline courseId={courseId} moduleId={currentModule?.id} />
            </div>
          </DialogContent>
        </Dialog>

        <div
          className="flex-1 min-w-0 overflow-y-auto scroll-pb-24"
          data-course-page
          onScroll={(e) => {
            const el = e.currentTarget;
            if (!readFar && el.scrollTop + el.clientHeight > el.scrollHeight * 0.55) setReadFar(true);
          }}
        >
          <div className="mx-auto w-full max-w-[40rem] px-4 sm:px-6 pt-5 lg:pt-8">
            {(!railVisible || !isDesktop) && (
              <div className="flex items-center gap-2 mb-6">
                {isDesktop && railHidden && (
                  <Button
                    variant="ghost"
                    size="sm"
                    className="h-8 w-8 p-0 -ml-2 text-muted-foreground hover:text-foreground"
                    onClick={() => hideRail(false)}
                    aria-label="Show modules"
                    id="show-modules"
                  >
                    <PanelLeftOpen className="w-4 h-4" strokeWidth={1.5} />
                  </Button>
                )}
                {backLink}
                {/* A running focus timer stays in sight when the rail (its usual home) isn't. */}
                <div className="ml-auto">
                  <FocusTimer inline onlyWhenActive courseId={courseId} moduleId={currentModule?.id} />
                </div>
                {!isDesktop && courseId && (!currentModule || finished) && (
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => setShowMobileChat(true)}
                    className="gap-2"
                    aria-haspopup="dialog"
                    data-testid="button-toggle-chat"
                  >
                    <MessageSquare className="w-4 h-4" strokeWidth={1.5} />
                    Assistant
                  </Button>
                )}
              </div>
            )}

            <div>
                {/* Main Content */}
                <div className="flex-1 min-w-0">
                  <AnimatePresence mode="wait">
                    {finished ? (
                      <motion.section key="finished" initial={{ opacity: 0 }} animate={{ opacity: 1 }} aria-labelledby="finished-title">
                        <p className="text-sm text-muted-foreground mb-2">{course.title}</p>
                        <h1
                          id="finished-title"
                          ref={headingMounted}
                          tabIndex={-1}
                          className="text-[1.5rem] leading-[1.15] font-medium tracking-[-0.02em] focus:outline-none"
                        >
                          {allDone ? "Course finished" : "You reached the end"}
                        </h1>
                        {allDone ? (
                          <p className="mt-3 text-foreground/85">
                            You marked all {modules.length} modules done. Your certificate is ready.
                          </p>
                        ) : (
                          <div className="mt-3 text-foreground/85">
                            <p>
                              {modules.length - doneCount} of {modules.length} modules aren't marked done yet:
                            </p>
                            <ul className="mt-3 border-y border-border divide-y divide-border">
                              {modules.map((m, idx) =>
                                completedModules.has(m.id) ? null : (
                                  <li key={m.id}>
                                    <button
                                      onClick={() => {
                                        setFinished(false);
                                        setSelectedModuleIndex(idx);
                                      }}
                                      className="w-full flex items-center gap-3 py-3 min-h-11 text-left text-sm hover:bg-muted/50 focus-visible:outline focus-visible:outline-1 focus-visible:outline-foreground"
                                    >
                                      <span className="w-5 text-xs text-muted-foreground tabular-nums">{idx + 1}</span>
                                      <span className="flex-1">{m.title}</span>
                                      <ArrowRight className="w-4 h-4 text-muted-foreground" strokeWidth={1.5} aria-hidden="true" />
                                    </button>
                                  </li>
                                ),
                              )}
                            </ul>
                          </div>
                        )}
                        <div className="mt-6 flex flex-wrap items-center gap-2">
                          {courseId && allDone && (
                            <Certificate courseId={courseId} courseTitle={course.title} isComplete={allDone} />
                          )}
                          <Button variant="outline" size="sm" onClick={() => navigate("/dashboard")} className="gap-2">
                            <ArrowLeft className="w-4 h-4" strokeWidth={1.5} />
                            All courses
                          </Button>
                          {allDone && (
                            <Button variant="ghost" size="sm" onClick={() => setFinished(false)}>
                              Back to module {moduleNumber}
                            </Button>
                          )}
                        </div>
                      </motion.section>
                    ) : courseFailed ? (
                      <motion.div key="failed" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}>
                        <CourseFailedState
                          error={curriculum?.error}
                          onRetry={() => retryCourse.mutate()}
                          retrying={retryCourse.isPending}
                          onBack={() => navigate("/dashboard")}
                        />
                      </motion.div>
                    ) : isGenerating && !currentModule ? (
                      <motion.div key="generating" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}>
                        <CourseBuildStatus prompt={course.prompt} startedAt={generationStartedAt} modules={modules} />
                      </motion.div>
                    ) : currentModule ? (
                      <motion.div
                        key={currentModule.id}
                        initial={{ opacity: 0, y: 10 }}
                        animate={{ opacity: 1, y: 0 }}
                        exit={{ opacity: 0 }}
                        className="space-y-6"
                      >
                        {/* Where you are, the title, then quiet actions */}
                        <header>
                          <div className="flex flex-wrap items-center gap-x-2 text-sm text-muted-foreground mb-2">
                            {railVisible ? (
                              <span>Module {moduleNumber} of {modules.length}</span>
                            ) : (
                              <button
                                onClick={() => setShowModules(true)}
                                aria-haspopup="dialog"
                                className="inline-flex items-center gap-1 min-h-8 -mx-1 px-1 hover:text-foreground transition-colors focus-visible:outline focus-visible:outline-1 focus-visible:outline-foreground"
                                data-testid="button-module-picker"
                              >
                                Module {moduleNumber} of {modules.length}
                                <ChevronDown className="w-3.5 h-3.5" strokeWidth={1.5} aria-hidden="true" />
                                <span className="sr-only">, show all modules</span>
                              </button>
                            )}
                            {currentMinutes && (
                              <>
                                <span aria-hidden="true">·</span>
                                <span>{currentMinutes} min read</span>
                              </>
                            )}
                            <span aria-hidden="true">·</span>
                            <span>Written by AI</span>
                          </div>
                          <h1
                            ref={headingMounted}
                            tabIndex={-1}
                            className="text-[1.5rem] leading-[1.15] font-medium tracking-[-0.02em] [overflow-wrap:anywhere] focus:outline-none"
                          >
                            {currentModule.title}
                          </h1>
                          {currentState === "ready" && (
                            <div className="mt-4 -ml-2 flex flex-wrap items-center gap-1">
                              {moduleContent?.overview && "speechSynthesis" in window && (
                                <Button
                                  variant="ghost"
                                  size="sm"
                                  className="h-8 gap-1.5 px-2 text-muted-foreground hover:text-foreground"
                                  onClick={() => setShowAudio((v) => !v)}
                                  aria-expanded={showAudio}
                                  data-testid="button-listen"
                                >
                                  <Headphones className="w-4 h-4" strokeWidth={1.5} />
                                  {showAudio ? "Hide player" : "Listen"}
                                </Button>
                              )}
                              {courseId && (
                                <BookmarkButton
                                  moduleId={currentModule.id}
                                  courseId={courseId}
                                  moduleTitle={currentModule.title}
                                  courseTitle={course?.title || ""}
                                />
                              )}
                              {courseId && <ShareCourseDialog courseId={courseId} courseTitle={course?.title} />}
                              {courseId && (
                                <ExportPDFButton courseId={courseId} courseTitle={course.title} modules={modules} />
                              )}
                              {courseId && allDone && (
                                <Certificate courseId={courseId} courseTitle={course.title} isComplete={allDone} />
                              )}
                            </div>
                          )}
                          {showAudio && currentState === "ready" && moduleContent?.overview && (
                            <div className="mt-3">
                              <AudioPlayer content={getFullContent()} title="Listen to this module" autoPlay />
                            </div>
                          )}
                        </header>

                        {getModuleState(currentModule) === "failed" ? (
                          <ModuleFailedState
                            error={moduleContent?.error}
                            onRetry={() => regenerateModule.mutate(currentModule.id)}
                            retrying={regenerateModule.isPending}
                          />
                        ) : isModuleLoading(currentModule) ? (
                          <ModuleWritingState
                            module={currentModule}
                            modules={modules}
                            startedAt={generationStartedAt}
                            onRetry={() => regenerateModule.mutate(currentModule.id)}
                            retrying={regenerateModule.isPending}
                          />
                        ) : (
                          <>
                            {/* Main Content */}
                            <div className="max-w-none text-[1.0625rem] leading-[1.75]">
                              <h2 className="sr-only">Lesson</h2>
                              {moduleContent?.overview && (
                                <LessonText text={moduleContent.overview} className="text-foreground/90" />
                              )}
                              <LessonInteractives items={moduleContent?.interactives} section="overview" />

                              {moduleContent?.keyPoints?.length > 0 && (
                                <section className="my-10 p-5 md:p-6 bg-muted/40 border border-border" aria-labelledby="key-points">
                                  <h2 id="key-points" className="text-[1.05rem] font-semibold mb-4">Key points</h2>
                                  <ul className="space-y-3 text-[0.975rem] leading-relaxed text-foreground/85">
                                    {moduleContent.keyPoints.map((point: string, i: number) => (
                                      <li key={i} className="flex gap-3">
                                        <span aria-hidden="true" className="w-1.5 h-1.5 mt-[0.65em] shrink-0 bg-foreground/60" />
                                        <span className="min-w-0">
                                          <LessonInline text={point} leadIn />
                                        </span>
                                      </li>
                                    ))}
                                  </ul>
                                </section>
                              )}
                              <LessonInteractives items={moduleContent?.interactives} section="keyPoints" />

                              {moduleContent?.detailedExplanation && (
                                <LessonText text={moduleContent.detailedExplanation} className="text-foreground/85" />
                              )}
                              <LessonInteractives items={moduleContent?.interactives} section="detailedExplanation" />

                              {Array.isArray(moduleContent?.examples) && moduleContent.examples.length > 0 && (
                                <section className="mt-14" aria-labelledby="worked-examples">
                                  <h2 id="worked-examples" className="text-[1.25rem] font-semibold tracking-[-0.01em] mb-2">
                                    Worked examples
                                  </h2>
                                  <div className="divide-y divide-border border-y border-border">
                                    {moduleContent.examples.map((ex: { title?: string; content?: string }, i: number) => (
                                      <article key={i} className="py-7">
                                        {ex.title && (
                                          <h3 className="text-base leading-snug font-semibold mb-3">
                                            {ex.title.replace(/^Example\s+\d+\s*[:.-]\s*/i, "")}
                                          </h3>
                                        )}
                                        {ex.content && <LessonText text={ex.content} leadIn className="text-foreground/85" />}
                                      </article>
                                    ))}
                                  </div>
                                </section>
                              )}
                              <LessonInteractives items={moduleContent?.interactives} section="examples" />
                            </div>

                            {/* Quiz */}
                            {quizzes.length > 0 && (
                              <section className="pt-8 border-t border-border" aria-labelledby="check-understanding">
                                <h2 id="check-understanding" className="text-[1.25rem] font-semibold tracking-[-0.01em] mb-5">Check your understanding</h2>
                                <div className="space-y-6">
                                  {quizzes.map((quiz, idx) => {
                                    const options = (quiz.options as string[]) || [];
                                    const letters = ["A", "B", "C", "D"];
                                    const correctAnswer = letters.includes(quiz.correctAnswer)
                                      ? options[letters.indexOf(quiz.correctAnswer)]
                                      : quiz.correctAnswer;
                                    return (
                                      <QuizQuestion
                                        key={quiz.id}
                                        id={quiz.id}
                                        question={quiz.question}
                                        options={options}
                                        correctAnswer={correctAnswer}
                                        explanation={quiz.explanation}
                                        picked={showFeedback[idx] ? selectedAnswers[idx] : undefined}
                                        onPick={(opt) => checkAnswer(idx, opt)}
                                        testId={`button-quiz-${idx}`}
                                      />
                                    );
                                  })}
                                </div>
                              </section>
                            )}

                            {/* Custom Questions */}
                            <div className="pt-8 border-t border-border" data-testid="section-custom-questions">
                              <div className="flex items-center justify-between gap-3 mb-4">
                                <h2 className="text-base font-semibold tracking-[-0.01em]">Your own quiz questions</h2>
                                {!showCustomQuizForm && (
                                  <Button
                                    variant="outline"
                                    size="sm"
                                    onClick={() => setShowCustomQuizForm(true)}
                                    className="gap-2"
                                    data-testid="button-add-custom-question"
                                  >
                                    <Plus className="w-4 h-4" strokeWidth={1.5} />
                                    Write a question
                                  </Button>
                                )}
                              </div>

                              {showCustomQuizForm && currentModule && (
                                <div className="mb-6 p-4 border border-border bg-card/50">
                                  <CustomQuizForm
                                    moduleId={currentModule.id}
                                    onSuccess={() => setShowCustomQuizForm(false)}
                                    onCancel={() => setShowCustomQuizForm(false)}
                                  />
                                </div>
                              )}

                              {customQuizzes.length > 0 ? (
                                <div className="space-y-6">
                                  {customQuizzes.map((quiz) => (
                                    <QuizQuestion
                                      key={quiz.id}
                                      id={quiz.id}
                                      question={quiz.question}
                                      options={(quiz.options as string[]) || []}
                                      correctAnswer={quiz.correctAnswer}
                                      explanation={quiz.explanation}
                                      picked={showCustomFeedback[quiz.id] ? selectedCustomAnswers[quiz.id] : undefined}
                                      onPick={(opt) => checkCustomAnswer(quiz.id, opt)}
                                      testId={`button-custom-quiz-${quiz.id}`}
                                    />
                                  ))}
                                </div>
                              ) : !showCustomQuizForm && (
                                <p className="text-sm text-muted-foreground">Write questions to test yourself on this module.</p>
                              )}
                            </div>

                            {/* Resources */}
                            {resources.length > 0 && (
                              <div className="pt-8 border-t border-border">
                                <h2 className="text-base font-semibold tracking-[-0.01em] mb-4">Further reading</h2>
                                <div className="space-y-2">
                                  {resources.map((r) => (
                                    <a
                                      key={r.id}
                                      href={r.url || "#"}
                                      target="_blank"
                                      rel="noopener noreferrer"
                                      className="flex items-center gap-3 p-3 border border-border hover:border-foreground/30 transition-colors group"
                                    >
                                      <ExternalLink className="w-4 h-4 text-muted-foreground group-hover:text-foreground shrink-0" strokeWidth={1.5} />
                                      <div className="flex-1 min-w-0">
                                        <p className="text-sm font-medium truncate group-hover:text-foreground">{r.title}</p>
                                        {r.author && <p className="text-xs text-muted-foreground">{r.author}</p>}
                                      </div>
                                      <span className="text-xs text-muted-foreground capitalize">{r.type}</span>
                                    </a>
                                  ))}
                                </div>
                              </div>
                            )}

                            {/* Notes Panel */}
                            {courseId && currentModule && (
                              <Collapsible open={showNotesPanel} onOpenChange={setShowNotesPanel}>
                                <div className="pt-8 border-t border-border">
                                  <h2>
                                  <CollapsibleTrigger asChild>
                                    <button
                                      className="w-full flex items-center justify-between py-2 text-left hover:bg-muted/30 transition-colors -mx-2 px-2 focus-visible:outline focus-visible:outline-1 focus-visible:outline-foreground"
                                      data-testid="button-toggle-notes"
                                    >
                                      <span className="text-base font-semibold tracking-[-0.01em] text-foreground">Notes</span>
                                      <span className="ml-auto mr-3 text-sm font-normal text-muted-foreground">Only you see these</span>
                                      <ChevronDown
                                        className={`w-4 h-4 text-muted-foreground transition-transform duration-200 ${
                                          showNotesPanel ? "rotate-180" : ""
                                        }`}
                                        strokeWidth={1.5}
                                      />
                                    </button>
                                  </CollapsibleTrigger>
                                  </h2>
                                  <CollapsibleContent>
                                    <div className="mt-4 border border-border bg-card/50 overflow-hidden min-h-[200px]">
                                      <NotesPanel moduleId={currentModule.id} courseId={courseId} />
                                    </div>
                                  </CollapsibleContent>
                                </div>
                              </Collapsible>
                            )}

                            <p className="text-xs text-muted-foreground">
                              An AI model wrote this lesson and its quiz. Check anything you plan to rely on.
                            </p>

                          </>
                        )}
                      </motion.div>
                    ) : (
                      <div className="flex items-center justify-center py-20">
                        <p className="text-muted-foreground">Select a module</p>
                      </div>
                    )}
                  </AnimatePresence>
                </div>
            </div>

            {currentModule && !courseFailed && !finished ? (
              <div className="sticky bottom-0 z-10 mt-10 -mx-4 sm:-mx-6 px-4 sm:px-6 py-3 flex items-center gap-2 border-t border-border bg-background">
                {selectedModuleIndex > 0 && (
                  <Button variant="ghost" size="sm" onClick={goToPrevModule} className="gap-2 -ml-2 px-2 min-h-11 sm:min-h-8">
                    <ArrowLeft className="w-4 h-4" strokeWidth={1.5} />
                    <span className="hidden sm:inline">Previous</span>
                    <span className="sr-only sm:hidden">Previous module</span>
                  </Button>
                )}
                {!(isDesktop && showChatPanel) && courseId && (
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={openAssistant}
                    className="gap-2 px-2 min-h-11 sm:min-h-8"
                    aria-haspopup={isDesktop ? undefined : "dialog"}
                    id="ask-assistant"
                    data-testid="button-toggle-chat"
                  >
                    <MessageSquare className="w-4 h-4" strokeWidth={1.5} />
                    <span className="hidden sm:inline">Ask the assistant</span>
                    <span className="sm:hidden">Ask</span>
                  </Button>
                )}
                <span className="flex-1 min-w-0 text-right text-xs text-muted-foreground truncate">
                  {currentState === "writing" ? (
                    "Still being written"
                  ) : isLast ? (
                    <span className="hidden sm:inline">Last module</span>
                  ) : (
                    <span className="hidden xl:inline">Next: {modules[selectedModuleIndex + 1]?.title}</span>
                  )}
                  <span className="sm:hidden tabular-nums" aria-hidden="true">
                    {currentState === "writing" ? "" : `${moduleNumber} / ${modules.length}`}
                  </span>
                </span>
                {currentState !== "ready" ? (
                  isLast ? (
                    <Button size="sm" variant="outline" onClick={handleCompleteCourse} className="gap-2 min-h-11 sm:min-h-8">
                      <span className="hidden sm:inline">Skip and finish</span>
                      <span className="sm:hidden">Finish</span>
                    </Button>
                  ) : (
                    <Button size="sm" variant="outline" onClick={skipToNextModule} className="gap-2 min-h-11 sm:min-h-8">
                      <span className="hidden sm:inline">Next module</span>
                      <span className="sm:hidden">Next</span>
                      <ArrowRight className="w-4 h-4" strokeWidth={1.5} />
                    </Button>
                  )
                ) : (
                  (() => {
                    const done = completedModules.has(currentModule.id);
                    // Filled once the reader is well into the module; outlined before, so it doesn't
                    // invite marking a module done unread.
                    // A short module (two minutes or less) needs no scrolling to count as read.
                    const variant = done || readFar || (currentMinutes ?? 0) <= 2 ? "default" : "outline";
                    return isLast ? (
                      <Button size="sm" variant={variant} onClick={handleCompleteCourse} disabled={markModuleComplete.isPending} className="gap-2 min-h-11 sm:min-h-8">
                        <CheckCircle className="w-4 h-4" strokeWidth={1.5} />
                        <span className="hidden sm:inline">Finish course</span>
                        <span className="sm:hidden">Finish</span>
                      </Button>
                    ) : (
                      <Button size="sm" variant={variant} onClick={goToNextModule} disabled={markModuleComplete.isPending} className="gap-2 min-h-11 sm:min-h-8">
                        {done ? (
                          <>
                            <span className="hidden sm:inline">Next module</span>
                            <span className="sm:hidden">Next</span>
                          </>
                        ) : (
                          <>
                            <span className="hidden sm:inline">Mark done and continue</span>
                            <span className="sm:hidden">Done, next</span>
                          </>
                        )}
                        <ArrowRight className="w-4 h-4" strokeWidth={1.5} />
                      </Button>
                    );
                  })()
                )}
              </div>
            ) : (
              <div className="pb-16" />
            )}
          </div>
        </div>

        {/* Sources + chat: a side panel on large screens, a full-screen sheet below that */}
        <AnimatePresence>
          {showChatPanel && courseId && isDesktop && (
            <motion.aside
              aria-label="Assistant"
              initial={{ opacity: 0, x: 24 }}
              animate={{ opacity: 1, x: 0 }}
              exit={{ opacity: 0, x: 24 }}
              transition={{ duration: 0.2, ease: [0.16, 1, 0.3, 1] }}
              className="flex w-[clamp(20rem,26vw,28rem)] shrink-0 flex-col border-l border-border bg-card"
            >
              <CoursePanel
                courseId={courseId}
                {...panelProps}
                onClose={() => {
                  setShowChatPanel(false);
                  setTimeout(() => document.getElementById("ask-assistant")?.focus());
                }}
              />
            </motion.aside>
          )}
        </AnimatePresence>

        <AnimatePresence>
          {showMobileChat && courseId && !isDesktop && (
            <motion.div
              key="scrim"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              className="hidden sm:block fixed inset-x-0 bottom-0 top-14 z-[59] bg-foreground/20"
              onClick={() => setShowMobileChat(false)}
              aria-hidden="true"
            />
          )}
          {showMobileChat && courseId && !isDesktop && (
            <motion.div
              key="sheet"
              initial={{ opacity: 0, y: 16 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: 16 }}
              transition={{ duration: 0.2, ease: [0.16, 1, 0.3, 1] }}
              className="fixed right-0 bottom-0 top-14 z-[60] w-full sm:w-[28rem] flex flex-col bg-card sm:border-l border-border"
              role="dialog"
              aria-modal="true"
              aria-label="Assistant"
              id="assistant-sheet"
            >
              <CoursePanel courseId={courseId} {...panelProps} onClose={() => setShowMobileChat(false)} />
            </motion.div>
          )}
        </AnimatePresence>
      </div>
      </MotionConfig>
      <GenerationTabTitle
        modules={modules}
        startedAt={generationStartedAt}
        courseTitle={course.title}
        active={isGenerating || modules.some(isModuleLoading)}
      />
    </Layout>
  );
}
