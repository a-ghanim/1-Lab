import { useState, useEffect, useCallback, useRef } from "react";
import { useRoute, useLocation, useSearch } from "wouter";
import { motion, AnimatePresence } from "framer-motion";
import { useQuery, useQueryClient, useMutation } from "@tanstack/react-query";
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
import { NotesPanel } from "@/components/NotesPanel";
import { BookmarkButton } from "@/components/BookmarkButton";
import { Button } from "@/components/ui/button";
import { Progress } from "@/components/ui/progress";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible";
import {
  ArrowLeft,
  ArrowRight,
  BookOpen,
  CheckCircle,
  Clock,
  Loader2,
  Check,
  X,
  Sparkles,
  ExternalLink,
  MessageSquare,
  RefreshCw,
  Plus,
  HelpCircle,
  FileText,
  ChevronDown,
} from "lucide-react";
import type { Course, Module, Quiz, Resource, Progress as ProgressType, CustomQuiz } from "@shared/schema";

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
  // One assistant at a time: the side panel from 1024px, the sheet below that.
  const [isDesktop, setIsDesktop] = useState(() => matchMedia("(min-width: 1024px)").matches);
  useEffect(() => {
    const query = matchMedia("(min-width: 1024px)");
    const change = () => setIsDesktop(query.matches);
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
    const behind = document.querySelector<HTMLElement>("[data-course-page]");
    behind?.setAttribute("inert", "");
    return () => {
      clearTimeout(frame);
      document.removeEventListener("keydown", onKey);
      behind?.removeAttribute("inert");
      opener?.focus();
    };
  }, [showMobileChat]);
  const [showCustomQuizForm, setShowCustomQuizForm] = useState(false);
  const [showNotesPanel, setShowNotesPanel] = useState(false);
  const moduleStartTime = useRef<number>(Date.now());

  const { data: courseProgress = [] } = useQuery<ProgressType[]>({
    queryKey: ["/api/progress", courseId],
    queryFn: async () => {
      const res = await fetch(`/api/progress/${courseId}`, { credentials: "include" });
      if (!res.ok) return [];
      return res.json();
    },
    enabled: !!courseId,
  });

  useEffect(() => {
    const completed = new Set(
      courseProgress.filter(p => p.completed).map(p => p.moduleId || '')
    );
    setCompletedModules(completed);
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
      });
      if (!res.ok) throw new Error("Failed to regenerate module");
      return res.json();
    },
    onSuccess: () => {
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
      const res = await fetch(`/api/courses/${courseId}/retry`, { method: "POST", credentials: "include" });
      if (!res.ok) throw new Error("Failed to retry course");
      return res.json();
    },
    onSuccess: () => {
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
  }, [selectedModuleIndex]);

  const checkAnswer = (qIndex: number, option: string) => {
    setSelectedAnswers(prev => ({ ...prev, [qIndex]: option }));
    setShowFeedback(prev => ({ ...prev, [qIndex]: true }));
  };

  const checkCustomAnswer = (quizId: string, option: string) => {
    setSelectedCustomAnswers(prev => ({ ...prev, [quizId]: option }));
    setShowCustomFeedback(prev => ({ ...prev, [quizId]: true }));
  };

  const goToNextModule = () => {
    if (currentModule && !completedModules.has(currentModule.id)) {
      const timeSpent = Date.now() - moduleStartTime.current;
      markModuleComplete.mutate({ moduleId: currentModule.id, timeSpent });
    }
    if (selectedModuleIndex < modules.length - 1) {
      setSelectedModuleIndex(selectedModuleIndex + 1);
    }
  };

  const goToPrevModule = () => {
    if (selectedModuleIndex > 0) {
      setSelectedModuleIndex(selectedModuleIndex - 1);
    }
  };

  const handleCompleteCourse = () => {
    if (currentModule && !completedModules.has(currentModule.id)) {
      const timeSpent = Date.now() - moduleStartTime.current;
      markModuleComplete.mutate({ moduleId: currentModule.id, timeSpent });
    }
    navigate("/dashboard");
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
            Back to Dashboard
          </Button>
        </div>
      </Layout>
    );
  }

  const curriculum = course.curriculum as any;
  const courseFailed = curriculum?.failed === true && modules.length === 0;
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

  const backLink = (
    <button
      onClick={() => navigate("/dashboard")}
      className="flex items-center gap-2 text-sm text-muted-foreground hover:text-foreground transition-colors"
      data-testid="button-back-dashboard"
    >
      <ArrowLeft className="w-4 h-4" strokeWidth={1.5} />
      Back
    </button>
  );

  const courseNav = (
    <div className="space-y-4">
      <div className="p-4 bg-card border border-border">
        <h1 className="font-medium mb-2 line-clamp-2">{course.title}</h1>
        <div className="flex items-center gap-3 text-xs text-muted-foreground mb-3">
          <span className="flex items-center gap-1">
            <BookOpen className="w-3 h-3" strokeWidth={1.5} />
            {modules.length}
          </span>
          <span className="flex items-center gap-1">
            <Clock className="w-3 h-3" strokeWidth={1.5} />
            {course.estimatedHours || 0}h
          </span>
        </div>
        {isGenerating || modules.some(isModuleLoading) ? (
          <GenerationProgress modules={modules} startedAt={generationStartedAt} label="Writing" />
        ) : (
          <Progress
            value={modules.length > 0 ? (completedModules.size / modules.length) * 100 : 0}
            className="h-1"
          />
        )}
      </div>

      <div className="bg-card border border-border">
        <div className="flex items-center justify-between px-4 py-3 border-b border-border">
          <span className="text-xs font-medium uppercase tracking-wide text-muted-foreground">Modules</span>
          {(isGenerating || modules.some(isModuleLoading)) && (
            <Sparkles className="w-3 h-3 text-accent animate-pulse" />
          )}
        </div>
        <div className="p-2">
          {isGenerating && modules.length === 0 ? (
            <div className="space-y-2 p-2">
              {[1, 2, 3, 4].map((i) => (
                <div key={i} className="h-8 skeleton" />
              ))}
            </div>
          ) : (
            modules.map((module, idx) => {
              const loading = isModuleLoading(module);
              const failed = getModuleState(module) === "failed";
              const done = completedModules.has(module.id);
              return (
                <button
                  key={module.id}
                  onClick={() => setSelectedModuleIndex(idx)}
                  className={`w-full flex items-start gap-2 px-3 py-2 text-left text-sm transition-colors ${
                    idx === selectedModuleIndex
                      ? "bg-foreground/5 text-foreground"
                      : done
                        ? "text-muted-foreground"
                        : "text-muted-foreground hover:text-foreground hover:bg-muted/50"
                  }`}
                  data-testid={`button-module-${idx}`}
                >
                  <span className={`w-5 h-5 flex items-center justify-center text-xs ${
                    done ? "text-foreground" : ""
                  }`}>
                    {loading ? (
                      <Loader2 className="w-3 h-3 animate-spin" />
                    ) : failed ? (
                      <X className="w-3 h-3 text-destructive" strokeWidth={2} />
                    ) : done ? (
                      <Check className="w-3 h-3" strokeWidth={2} />
                    ) : (
                      <span className="opacity-50">{idx + 1}</span>
                    )}
                  </span>
                  <span className="flex-1 min-w-0">
                    <span className="line-clamp-2 leading-snug">{module.title}</span>
                    {loading && <ModuleProgressLine module={module} />}
                  </span>
                </button>
              );
            })
          )}
        </div>
      </div>
    </div>
  );

  return (
    <Layout wide>
      <div className="flex h-[calc(100dvh-3.5rem)] bg-background">
        {/* Module rail: full height on large screens */}
        <aside className="hidden lg:flex w-72 xl:w-80 shrink-0 flex-col border-r border-border overflow-y-auto">
          <div className="p-4 xl:p-5 space-y-5">
            {backLink}
            {courseNav}
          </div>
        </aside>

        <div className="flex-1 min-w-0 overflow-y-auto" data-course-page>
          <div className="mx-auto w-full max-w-[38rem] px-4 sm:px-6 pt-6 pb-28 lg:py-10">
            <div className="flex items-center gap-2 mb-6 lg:mb-8">
              <div className="lg:hidden">{backLink}</div>
              <div className="ml-auto flex items-center gap-2">
                {courseId && (
                  <ShareCourseDialog courseId={courseId} courseTitle={course?.title} />
                )}
                {courseId && course && modules.length > 0 && (
                  <ExportPDFButton 
                    courseId={courseId} 
                    courseTitle={course.title} 
                    modules={modules} 
                  />
                )}
                {courseId && course && modules.length > 0 && (
                  <Certificate 
                    courseId={courseId} 
                    courseTitle={course.title}
                    isComplete={modules.length > 0 && completedModules.size === modules.length}
                  />
                )}
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => setShowMobileChat(true)}
                  className="gap-2 lg:hidden"
                  aria-label="Open the assistant"
                  data-testid="button-toggle-chat"
                >
                  <MessageSquare className="w-4 h-4" strokeWidth={1.5} />
                </Button>
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => setShowChatPanel(!showChatPanel)}
                  className="hidden lg:inline-flex"
                  aria-label={showChatPanel ? "Hide the assistant" : "Show the assistant"}
                  aria-pressed={showChatPanel}
                >
                  <MessageSquare className="w-4 h-4" strokeWidth={1.5} />
                </Button>
              </div>
            </div>

            <div className="lg:hidden mb-8">{courseNav}</div>

            <div>
                {/* Main Content */}
                <main className="flex-1 min-w-0">
                  <AnimatePresence mode="wait">
                    {courseFailed ? (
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
                        {/* Module Header */}
                        <div>
                          <div className="flex items-center gap-2">
                            <h2 className="text-2xl font-medium">{currentModule.title}</h2>
                            {courseId && (
                              <BookmarkButton
                                moduleId={currentModule.id}
                                courseId={courseId}
                                moduleTitle={currentModule.title}
                                courseTitle={course?.title || ""}
                              />
                            )}
                          </div>
                        </div>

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
                            {/* Audio Player */}
                            {moduleContent?.overview && (
                              <AudioPlayer 
                                content={getFullContent()} 
                                title={currentModule.title}
                              />
                            )}

                            {/* Main Content */}
                            <div className="max-w-none text-[1.0625rem] leading-[1.75]">
                              {moduleContent?.overview && (
                                <LessonText text={moduleContent.overview} className="text-foreground/90" />
                              )}

                              {moduleContent?.keyPoints?.length > 0 && (
                                <section className="my-10 p-5 md:p-6 bg-muted/40 border border-border" aria-labelledby="key-points">
                                  <h3 id="key-points" className="text-[1.05rem] font-semibold mb-4">Key points</h3>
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

                              {moduleContent?.detailedExplanation && (
                                <LessonText text={moduleContent.detailedExplanation} className="text-foreground/85" />
                              )}

                              {Array.isArray(moduleContent?.examples) && moduleContent.examples.length > 0 && (
                                <section className="mt-14" aria-labelledby="worked-examples">
                                  <h2 id="worked-examples" className="text-[1.35rem] font-semibold tracking-[-0.01em] mb-2">
                                    Worked examples
                                  </h2>
                                  <div className="divide-y divide-border border-y border-border">
                                    {moduleContent.examples.map((ex: { title?: string; content?: string }, i: number) => (
                                      <article key={i} className="py-7">
                                        {ex.title && (
                                          <h3 className="text-[1.1rem] leading-snug font-semibold mb-3">
                                            {ex.title.replace(/^Example\s+\d+\s*[:.-]\s*/i, "")}
                                          </h3>
                                        )}
                                        {ex.content && <LessonText text={ex.content} leadIn className="text-foreground/85" />}
                                      </article>
                                    ))}
                                  </div>
                                </section>
                              )}
                            </div>

                            {/* Notes Panel */}
                            {courseId && currentModule && (
                              <Collapsible open={showNotesPanel} onOpenChange={setShowNotesPanel}>
                                <div className="pt-6 border-t border-border">
                                  <CollapsibleTrigger asChild>
                                    <button
                                      className="w-full flex items-center justify-between py-2 text-left hover:bg-muted/30 transition-colors -mx-2 px-2"
                                      data-testid="button-toggle-notes"
                                    >
                                      <span className="text-xs font-medium uppercase tracking-wide text-muted-foreground flex items-center gap-2">
                                        <FileText className="w-3 h-3" strokeWidth={1.5} />
                                        Notes
                                      </span>
                                      <ChevronDown
                                        className={`w-4 h-4 text-muted-foreground transition-transform duration-200 ${
                                          showNotesPanel ? "rotate-180" : ""
                                        }`}
                                        strokeWidth={1.5}
                                      />
                                    </button>
                                  </CollapsibleTrigger>
                                  <CollapsibleContent>
                                    <div className="mt-4 border border-border bg-card/50 overflow-hidden min-h-[200px]">
                                      <NotesPanel moduleId={currentModule.id} courseId={courseId} />
                                    </div>
                                  </CollapsibleContent>
                                </div>
                              </Collapsible>
                            )}

                            {/* Quiz */}
                            {quizzes.length > 0 && (
                              <div className="pt-6 border-t border-border">
                                <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground mb-4">Check your understanding</p>
                                <div className="space-y-6">
                                  {quizzes.map((quiz, idx) => {
                                    const options = (quiz.options as string[]) || [];
                                    const letters = ['A', 'B', 'C', 'D'];
                                    const correctAnswer = letters.includes(quiz.correctAnswer)
                                      ? options[letters.indexOf(quiz.correctAnswer)]
                                      : quiz.correctAnswer;
                                    
                                    return (
                                      <div key={quiz.id} className="space-y-3">
                                        <p className="font-medium text-sm">{quiz.question}</p>
                                        <div className="grid grid-cols-1 gap-2">
                                          {options.map((opt: string, optIdx: number) => {
                                            const selected = selectedAnswers[idx] === opt;
                                            const revealed = showFeedback[idx];
                                            const correct = opt === correctAnswer;

                                            return (
                                              <button
                                                key={opt}
                                                onClick={() => !revealed && checkAnswer(idx, opt)}
                                                disabled={revealed}
                                                className={`p-3 text-left text-sm border transition-colors ${
                                                  revealed
                                                    ? correct
                                                      ? "border-foreground"
                                                      : selected
                                                        ? "border-destructive bg-destructive/5"
                                                        : "border-border opacity-50"
                                                    : selected
                                                      ? "border-foreground bg-foreground/5"
                                                      : "border-border hover:border-foreground/50"
                                                }`}
                                                data-testid={`button-quiz-${idx}-option-${optIdx}`}
                                              >
                                                <span className="flex items-center gap-3">
                                                  <span className="w-5 h-5 flex items-center justify-center text-xs text-muted-foreground">
                                                    {letters[optIdx]}
                                                  </span>
                                                  <span className="flex-1">{opt}</span>
                                                  {revealed && correct && (
                                                    <span className="w-5 h-5 bg-primary text-primary-foreground flex items-center justify-center">
                                                      <Check className="w-3.5 h-3.5" strokeWidth={2} />
                                                    </span>
                                                  )}
                                                  {revealed && selected && !correct && <X className="w-4 h-4 text-destructive" />}
                                                </span>
                                              </button>
                                            );
                                          })}
                                        </div>
                                        {showFeedback[idx] && quiz.explanation && (
                                          <p className="text-xs text-muted-foreground pl-8">
                                            {quiz.explanation}
                                          </p>
                                        )}
                                      </div>
                                    );
                                  })}
                                </div>
                              </div>
                            )}

                            {/* Custom Questions */}
                            <div className="pt-6 border-t border-border" data-testid="section-custom-questions">
                              <div className="flex items-center justify-between mb-4">
                                <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground flex items-center gap-2">
                                  <HelpCircle className="w-3 h-3" strokeWidth={1.5} />
                                  Custom Questions
                                </p>
                                {!showCustomQuizForm && (
                                  <Button
                                    variant="outline"
                                    size="sm"
                                    onClick={() => setShowCustomQuizForm(true)}
                                    className="gap-2"
                                    data-testid="button-add-custom-question"
                                  >
                                    <Plus className="w-4 h-4" strokeWidth={1.5} />
                                    Add Question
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
                                  {customQuizzes.map((quiz) => {
                                    const options = (quiz.options as string[]) || [];
                                    const letters = ['A', 'B', 'C', 'D'];

                                    return (
                                      <div key={quiz.id} className="space-y-3" data-testid={`custom-quiz-answer-${quiz.id}`}>
                                        <p className="font-medium text-sm">{quiz.question}</p>
                                        <div className="grid grid-cols-1 gap-2">
                                          {options.map((opt: string, optIdx: number) => {
                                            const selected = selectedCustomAnswers[quiz.id] === opt;
                                            const revealed = showCustomFeedback[quiz.id];
                                            const correct = opt === quiz.correctAnswer;

                                            return (
                                              <button
                                                key={opt}
                                                onClick={() => !revealed && checkCustomAnswer(quiz.id, opt)}
                                                disabled={revealed}
                                                className={`p-3 text-left text-sm border transition-colors ${
                                                  revealed
                                                    ? correct
                                                      ? "border-foreground"
                                                      : selected
                                                        ? "border-destructive bg-destructive/5"
                                                        : "border-border opacity-50"
                                                    : selected
                                                      ? "border-foreground bg-foreground/5"
                                                      : "border-border hover:border-foreground/50"
                                                }`}
                                                data-testid={`button-custom-quiz-${quiz.id}-option-${optIdx}`}
                                              >
                                                <span className="flex items-center gap-3">
                                                  <span className="w-5 h-5 flex items-center justify-center text-xs text-muted-foreground">
                                                    {letters[optIdx]}
                                                  </span>
                                                  <span className="flex-1">{opt}</span>
                                                  {revealed && correct && (
                                                    <span className="w-5 h-5 bg-primary text-primary-foreground flex items-center justify-center">
                                                      <Check className="w-3.5 h-3.5" strokeWidth={2} />
                                                    </span>
                                                  )}
                                                  {revealed && selected && !correct && <X className="w-4 h-4 text-destructive" />}
                                                </span>
                                              </button>
                                            );
                                          })}
                                        </div>
                                        {showCustomFeedback[quiz.id] && quiz.explanation && (
                                          <p className="text-xs text-muted-foreground pl-8">
                                            {quiz.explanation}
                                          </p>
                                        )}
                                      </div>
                                    );
                                  })}
                                </div>
                              ) : !showCustomQuizForm && (
                                <div className="text-center py-4">
                                  <p className="text-sm text-muted-foreground">
                                    Create your own questions to test your understanding
                                  </p>
                                </div>
                              )}
                            </div>

                            {/* Resources */}
                            {resources.length > 0 && (
                              <div className="pt-6 border-t border-border">
                                <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground mb-3">Further reading</p>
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

                            <p className="text-xs text-muted-foreground">
                              An AI model wrote this lesson and its quiz. Check anything you plan to rely on.
                            </p>

                            {/* Navigation */}
                            <div className="flex items-center justify-between pt-6 border-t border-border">
                              <Button
                                onClick={goToPrevModule}
                                disabled={selectedModuleIndex === 0}
                                variant="outline"
                                size="sm"
                                className="gap-2"
                              >
                                <ArrowLeft className="w-4 h-4" strokeWidth={1.5} />
                                Previous
                              </Button>
                              
                              {selectedModuleIndex < modules.length - 1 ? (
                                <Button
                                  onClick={goToNextModule}
                                  size="sm"
                                  className="gap-2"
                                  disabled={markModuleComplete.isPending}
                                >
                                  {completedModules.has(currentModule?.id || '') ? 'Next' : 'Complete'}
                                  <ArrowRight className="w-4 h-4" strokeWidth={1.5} />
                                </Button>
                              ) : (
                                <Button
                                  onClick={handleCompleteCourse}
                                  size="sm"
                                  className="gap-2"
                                  disabled={markModuleComplete.isPending}
                                >
                                  <CheckCircle className="w-4 h-4" strokeWidth={1.5} />
                                  Finish
                                </Button>
                              )}
                            </div>
                          </>
                        )}
                      </motion.div>
                    ) : (
                      <div className="flex items-center justify-center py-20">
                        <p className="text-muted-foreground">Select a module</p>
                      </div>
                    )}
                  </AnimatePresence>
                </main>
            </div>
          </div>
        </div>

        {/* Sources + chat: a side panel on large screens, a full-screen sheet below that */}
        <AnimatePresence>
          {showChatPanel && courseId && isDesktop && (
            <motion.aside
              initial={{ opacity: 0, x: 24 }}
              animate={{ opacity: 1, x: 0 }}
              exit={{ opacity: 0, x: 24 }}
              transition={{ duration: 0.2, ease: [0.16, 1, 0.3, 1] }}
              className="hidden lg:flex w-[clamp(20rem,26vw,28rem)] shrink-0 flex-col border-l border-border bg-card"
            >
              <CoursePanel courseId={courseId} {...panelProps} />
            </motion.aside>
          )}
        </AnimatePresence>

        <AnimatePresence>
          {showMobileChat && courseId && !isDesktop && (
            <motion.div
              initial={{ opacity: 0, y: 16 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: 16 }}
              transition={{ duration: 0.2, ease: [0.16, 1, 0.3, 1] }}
              className="lg:hidden fixed inset-x-0 bottom-0 top-14 z-[60] flex flex-col bg-card"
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
      <GenerationTabTitle
        modules={modules}
        startedAt={generationStartedAt}
        courseTitle={course.title}
        active={isGenerating || modules.some(isModuleLoading)}
      />
      <FocusTimer courseId={courseId} moduleId={currentModule?.id} />
    </Layout>
  );
}
