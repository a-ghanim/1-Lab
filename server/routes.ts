import type { Express, NextFunction, Request, Response } from "express";
import { eq } from "drizzle-orm";
import { courses, modules } from "@shared/schema";
import { aiConfigured, generateJson, generateText } from "./ai";
import { isAuthenticated } from "./auth";
import { db } from "./db";
import { findResources } from "./furtherReading";
import { LimitReached, spend } from "./limits";
import { owns, ownsBodyRecords } from "./ownership";
import { parseInteractives } from "@shared/interactives";
import { CHECK_RULE, finishSketch, startSketch, WRITER_RULE } from "./interactives";
import { storage } from "./storage";

const COURSE_OUTLINE_PROMPT = `You are an expert curriculum designer. Generate a course OUTLINE only (no content yet).

Output Format: Valid JSON only, no markdown code blocks.
{
  "title": "Course title (concise, engaging)",
  "description": "2-3 sentence course description",
  "estimatedHours": number (total hours to complete),
  "modules": [
    { "title": "Module 1 title", "description": "Brief description", "order": 1 },
    { "title": "Module 2 title", "description": "Brief description", "order": 2 }
  ]
}

Rules:
1. Create 4-6 module outlines with progressive difficulty
2. Keep descriptions concise (1-2 sentences each)
3. Titles should be clear and engaging`;

const MODULE_CONTENT_PROMPT = `You are an expert educator creating comprehensive online course content. Generate COMPLETE, SUBSTANTIAL content for a single module.

Output Format: Valid JSON only, no markdown code blocks.
{
  "content": {
    "overview": "Comprehensive 3-4 paragraph introduction explaining the topic, its importance, and what the student will learn. Write like a textbook introduction.",
    "keyPoints": ["Key concept 1 with detailed explanation", "Key concept 2 with detailed explanation", "Key concept 3 with explanation", "Key concept 4 with explanation", "Key concept 5 with explanation"],
    "detailedExplanation": "In-depth 5-8 paragraph explanation of the core concepts. Include formulas, definitions, historical context, and real-world applications. This should be the main educational content - thorough and informative like a textbook chapter.",
    "examples": [
      { "title": "Example 1 title", "content": "Detailed worked example with step-by-step explanation" },
      { "title": "Example 2 title", "content": "Another practical example showing application" },
      { "title": "Example 3 title", "content": "Real-world case study or application" }
    ],
    "interactives": []
  },
  "estimatedMinutes": 45,
  "quizzes": [
    { "question": "Thoughtful question testing understanding", "options": ["Full text", "Full text", "Full text", "Full text"], "explanation": "Why the right option is right and the others are not", "correctAnswer": "EXACT full text of the right option" },
    { "question": "Second question on a different aspect", "options": ["...", "...", "...", "..."], "explanation": "...", "correctAnswer": "..." },
    { "question": "Third, an application question", "options": ["...", "...", "...", "..."], "explanation": "...", "correctAnswer": "..." }
  ],
  "resources": []
}

Rules:
1. Create 2-3 quizzes that test understanding. Work each question out before writing it: exactly one option is right, and explanation and correctAnswer agree. Every wrong option must be a mistake a real learner of this topic could make: same subject, same period, same kind of answer as the right one, and similar in length. No joke, absurd or off-topic options, and none that can be ruled out without knowing the material
2. Leave "resources" as an empty array
3. Content should be comprehensive like a university textbook
4. Include practical examples and real-world applications
${WRITER_RULE}`;

const FACT_CHECK_PROMPT = `You are a meticulous fact-checker for course material. You receive one module of a course as JSON. Check every factual claim: names, dates, places, numbers, attributions, quotations, definitions, formulas and causal claims. In each quiz, check that the correct answer really is correct, that every other option really is wrong, and that the explanation is accurate.

${CHECK_RULE}

Only report errors you are confident about. Do not report style, emphasis, omissions or matters of interpretation.

Return ONLY this JSON, no markdown:
{ "fixes": [{ "find": "exact wrong text, copied character for character from the module", "replace": "corrected text" }], "dropQuizzes": [], "dropInteractives": [] }

Each "find" must be a phrase of several words that appears only once in the module (a quiz option and its correctAnswer count as one place), never a bare name or date. A fix is skipped if its text appears anywhere else. Put in "dropQuizzes" the 0-based index of any quiz that cannot be fixed with a small edit. If everything is correct, return { "fixes": [], "dropQuizzes": [], "dropInteractives": [] }.`;

/** Every string inside a JSON value. */
function stringsIn(value: any): string[] {
  if (typeof value === "string") return [value];
  if (Array.isArray(value)) return value.flatMap(stringsIn);
  if (value && typeof value === "object") return Object.values(value).flatMap(stringsIn);
  return [];
}

/** Replaces text in every string inside a JSON value. */
function replaceEverywhere(value: any, find: string, replace: string): any {
  if (typeof value === "string") return value.split(find).join(replace);
  if (Array.isArray(value)) return value.map((item) => replaceEverywhere(item, find, replace));
  if (value && typeof value === "object") {
    return Object.fromEntries(Object.entries(value).map(([key, item]) => [key, replaceEverywhere(item, find, replace)]));
  }
  return value;
}

// Haiku writes the module; Sonnet checks its facts before anyone sees the saved version.
async function factCheck(courseTitle: string, moduleTitle: string, written: any) {
  const module = { content: written.content, quizzes: written.quizzes };
  const report = await generateJson({
    system: FACT_CHECK_PROMPT,
    prompt: `Course: "${courseTitle}"\nModule: "${moduleTitle}"\n\n${JSON.stringify(module)}`,
    tier: "check",
    maxTokens: 4000,
  });

  let checked: any = module;
  const fixes = Array.isArray(report?.fixes) ? report.fixes : [];
  let applied = 0;
  // Corrections that could not be applied. An interactive one of them may be about is not kept.
  const unplaced: string[] = [];
  for (const fix of fixes) {
    if (typeof fix?.find !== "string" || typeof fix?.replace !== "string" || !fix.find.trim()) continue;
    // A quiz's correctAnswer repeats one of its options, so it is not counted as a second place.
    // Interactives repeat the lesson's words, so they are counted apart: a phrase found once in the
    // text is corrected there and in any interactive that repeats it.
    const { interactives, ...text } = checked.content ?? {};
    const count = (value: any) => stringsIn(value).reduce((n, s) => n + s.split(fix.find).length - 1, 0);
    const inText = count({ content: text, quizzes: (checked.quizzes ?? []).map(({ correctAnswer, ...quiz }: any) => quiz) });
    const places = inText || count(interactives);
    if (places !== 1) {
      console.warn(`fact-check skipped a fix found in ${places} places:`, JSON.stringify(fix));
      unplaced.push(fix.find);
      continue;
    }
    checked = replaceEverywhere(checked, fix.find, fix.replace);
    applied++;
  }
  const drop = new Set(Array.isArray(report?.dropQuizzes) ? report.dropQuizzes : []);
  if (Array.isArray(checked.quizzes)) checked.quizzes = checked.quizzes.filter((_: any, i: number) => !drop.has(i));
  const dropInteractives = new Set(Array.isArray(report?.dropInteractives) ? report.dropInteractives : []);
  // A correction found nowhere in the text (a widget's number, say) could be about any interactive,
  // so then none is kept; one found in an interactive's settings takes that one with it.
  const whole = JSON.stringify(checked);
  const doubtful = (d: any) =>
    unplaced.some((find) => !whole.includes(find) || JSON.stringify(d).includes(find) || stringsIn(d).some((s) => s.includes(find)));
  const kept = parseInteractives(
    (checked.content?.interactives ?? []).filter((d: any, i: number) => !dropInteractives.has(i) && !doubtful(d)),
    { withCode: false },
  );
  console.log(
    `fact-check "${moduleTitle}": ${applied} of ${fixes.length} fixes applied, ${drop.size} quizzes and ${dropInteractives.size} interactives dropped`,
    JSON.stringify(fixes),
  );
  return { ...written, content: { ...checked.content, interactives: kept }, quizzes: checked.quizzes };
}

type GenerationEvent = (type: string, data: Record<string, unknown>) => void;

// Typical length of a full module reply (lesson JSON plus quizzes).
// Used to turn streamed characters into a progress fraction.
const EXPECTED_MODULE_CHARS = 9500;

// Pulls the lesson overview out of a reply that is still streaming, so the page can show it as it's written.
function partialOverview(snapshot: string): string {
  const match = snapshot.match(/"overview"\s*:\s*"((?:[^"\\]|\\.)*)/);
  if (!match) return "";
  const raw = match[1].replace(/\\u[0-9a-fA-F]{0,3}$/, "").replace(/\\$/, "");
  try {
    return JSON.parse(`"${raw}"`);
  } catch {
    return "";
  }
}

// Saves a module's streaming progress at most every 700ms. close() drains pending writes and stops
// further ones, so a late progress write can never land on top of the finished content.
function moduleProgressWriter(moduleId: string) {
  let lastWrite = 0;
  let closed = false;
  let chain: Promise<unknown> = Promise.resolve();
  return {
    onText(snapshot: string) {
      const now = Date.now();
      if (closed || now - lastWrite < 700) return;
      lastWrite = now;
      const progress = Math.min(0.97, snapshot.length / EXPECTED_MODULE_CHARS);
      const partial = partialOverview(snapshot);
      chain = chain
        .then(() => (closed ? undefined : storage.updateModule(moduleId, { content: { loading: true, progress, partial } })))
        .catch((err) => console.error("Progress write failed:", err));
    },
    async close() {
      closed = true;
      await chain;
    },
  };
}

// A model that notices its mistake halfway says so in the explanation but leaves the wrong
// answer in place, so a question that argues with itself is dropped.
function usableQuiz(quiz: any): boolean {
  const secondThoughts = /\bwait\b[,.]|let('s| me) (re-?\w+|correct|check)|self-correction/i;
  return (
    Array.isArray(quiz.options) &&
    quiz.options.includes(quiz.correctAnswer) &&
    !secondThoughts.test(quiz.explanation ?? "")
  );
}

// Writes one module's content, quizzes and resources. The content and the resource
// lookup are independent calls, so they run concurrently.
async function buildModule(
  courseId: string,
  courseTitle: string,
  module: { id: string; title: string; description: string | null },
  moduleNumber?: number,
) {
  const progress = moduleProgressWriter(module.id);
  let content: any;
  let furtherReading: any[];
  try {
    [content, furtherReading] = await Promise.all([
      generateJson({
        system: MODULE_CONTENT_PROMPT,
        prompt: `Generate complete content for this module:
Course: "${courseTitle}"
Module${moduleNumber ? ` ${moduleNumber}` : ""}: "${module.title}"
Description: "${module.description ?? ""}"

Return ONLY valid JSON.`,
        tier: "write",
        onText: progress.onText,
      }),
      findResources(courseTitle, module.title),
    ]);
  } finally {
    await progress.close();
  }
  // Anything malformed is dropped before the check sees it.
  if (content?.content) content.content.interactives = parseInteractives(content.content.interactives, { withCode: false });
  // A sketch is written alongside the check, and kept only if the check keeps its brief.
  const sketch = startSketch(courseTitle, module.title, content?.content);
  // The check improves a lesson; it is never a reason to lose one. If it fails, keep what was written,
  // except the interactives: one that wasn't checked is not shown.
  try {
    content = await factCheck(courseTitle, module.title, content);
    if (content?.content) content.content.interactives = await finishSketch(content.content.interactives, sketch);
  } catch (error) {
    console.error("Fact-check skipped:", error);
    if (content?.content) content.content.interactives = [];
  }

  const [existingQuizzes, existingResources] = await Promise.all([
    storage.getQuizzesByModule(module.id),
    storage.getResourcesByModule(module.id),
  ]);

  const quizzes: any[] = existingQuizzes.length === 0 && Array.isArray(content.quizzes)
    ? content.quizzes.filter(usableQuiz)
    : [];
  const resources: any[] = existingResources.length === 0 ? furtherReading : [];

  await Promise.all([
    ...quizzes.map((quiz, q) =>
      storage.createQuiz({
        moduleId: module.id,
        question: quiz.question || "",
        options: quiz.options || [],
        correctAnswer: quiz.correctAnswer || "",
        explanation: quiz.explanation || "",
        order: q + 1,
      }),
    ),
    ...resources.map((resource) =>
      storage.createResource({
        courseId,
        moduleId: module.id,
        type: resource.type || "article",
        title: resource.title || "Resource",
        author: resource.author || null,
        url: resource.url || null,
        summary: resource.summary || null,
      }),
    ),
  ]);

  // Content is saved last: loading:false is what tells the client the module is ready
  await storage.updateModule(module.id, {
    content: { ...(content.content || {}), loading: false },
    estimatedMinutes: content.estimatedMinutes || 30,
  });

  return { content, quizCount: quizzes.length, resourceCount: resources.length };
}

async function markModuleFailed(moduleId: string, error: unknown) {
  const message = error instanceof Error ? error.message : "Generation failed";
  await storage.updateModule(moduleId, { content: { loading: false, failed: true, error: message } });
}

// Outline first (fast), then every module in parallel. Progress is persisted on the
// course/module rows so the course page can poll it; `emit` mirrors it to an SSE stream.
async function generateCourseContent(courseId: string, prompt: string, emit: GenerationEvent = () => {}) {
  const startedAt = new Date().toISOString();
  await storage.updateCourse(courseId, { curriculum: { generating: true, startedAt } });
  emit("progress", { step: "outline", message: "Creating course outline..." });

  let outline: any;
  try {
    outline = await generateJson({
      system: COURSE_OUTLINE_PROMPT,
      prompt: `Create a course outline for: "${prompt}". Return ONLY valid JSON.`,
    });
    if (!Array.isArray(outline.modules) || outline.modules.length === 0) {
      throw new Error("The outline came back without any modules");
    }
    outline.modules = outline.modules.slice(0, 6);
  } catch (error) {
    const message = error instanceof Error ? error.message : "Generation failed";
    await storage.updateCourse(courseId, {
      curriculum: { generating: false, failed: true, error: message, startedAt },
    });
    throw error;
  }

  await storage.updateCourse(courseId, {
    title: outline.title || prompt,
    description: outline.description || "",
    curriculum: { ...outline, startedAt },
    totalModules: outline.modules.length,
    estimatedHours: outline.estimatedHours || 0,
  });
  emit("course_updated", {
    title: outline.title,
    description: outline.description,
    totalModules: outline.modules.length,
  });

  const moduleRecords = await Promise.all(
    outline.modules.map((mod: any, i: number) =>
      storage.createModule({
        courseId,
        title: mod.title || "Untitled",
        description: mod.description || "",
        order: mod.order || i + 1,
        content: { loading: true },
        estimatedMinutes: 30,
      }),
    ),
  );
  for (const moduleRecord of moduleRecords) {
    emit("module_created", {
      module: {
        id: moduleRecord.id,
        title: moduleRecord.title,
        description: moduleRecord.description,
        order: moduleRecord.order,
        loading: true,
      },
    });
  }

  await Promise.all(
    moduleRecords.map(async (moduleRecord, i) => {
      emit("module_generating", {
        moduleId: moduleRecord.id,
        moduleIndex: i,
        message: `Generating "${moduleRecord.title}"...`,
      });
      try {
        const result = await buildModule(courseId, outline.title || prompt, moduleRecord, i + 1);
        emit("module_complete", {
          moduleId: moduleRecord.id,
          moduleIndex: i,
          content: result.content.content,
          quizCount: result.quizCount,
          resourceCount: result.resourceCount,
        });
      } catch (moduleError: any) {
        console.error(`Module ${i} generation error:`, moduleError);
        await markModuleFailed(moduleRecord.id, moduleError);
        emit("module_error", { moduleId: moduleRecord.id, moduleIndex: i, message: moduleError.message });
      }
    }),
  );
}

// Generation runs in-process, so anything still marked as generating at startup was cut
// off by a restart. Mark it failed so the UI offers a retry instead of waiting forever.
// (Assumes a single server instance.)
async function failInterruptedGenerations() {
  const error = "Generation was interrupted. Try again.";
  for (const course of db.select({ id: courses.id, curriculum: courses.curriculum }).from(courses).all()) {
    if (!course.curriculum?.generating) continue;
    const curriculum = { generating: false, failed: true, error };
    db.update(courses).set({ curriculum }).where(eq(courses.id, course.id)).run();
  }
  for (const module of db.select({ id: modules.id, content: modules.content }).from(modules).all()) {
    if (!module.content?.loading) continue;
    const content = { loading: false, failed: true, error };
    db.update(modules).set({ content }).where(eq(modules.id, module.id)).run();
  }
}

/** Takes one from the visitor's daily allowance before a route that calls a model. */
function allowance(kind: "module" | "quick") {
  return (req: Request, res: Response, next: NextFunction) => {
    if (!aiConfigured()) return res.status(503).json({ error: "AI service not configured" });
    spend(req, kind);
    next();
  };
}

/** Refuses a chat request with no question, before anything is taken from an allowance. */
function hasQuestion(req: Request, res: Response, next: NextFunction) {
  const { notebookId, message } = req.body ?? {};
  if (typeof notebookId !== "string" || !notebookId || typeof message !== "string" || !message.trim()) {
    return res.status(400).json({ error: "A question is required" });
  }
  next();
}

export async function registerRoutes(app: Express) {
  app.use("/api", ownsBodyRecords);

  await failInterruptedGenerations();

  // Profile endpoints
  app.get("/api/profile", isAuthenticated, async (req: Request, res: Response) => {
    try {
      const user = req.user as any;
      const profile = await storage.getLearnerProfile(user.claims.sub);
      res.json(profile || null);
    } catch (error) {
      res.status(500).json({ error: "Failed to fetch profile" });
    }
  });

  app.post("/api/profile", isAuthenticated, async (req: Request, res: Response) => {
    try {
      const user = req.user as any;
      const { level, learningStyle, goals, weeklyHours } = req.body;
      
      const profile = await storage.upsertLearnerProfile({
        userId: user.claims.sub,
        level: level || "beginner",
        learningStyle: learningStyle || "visual",
        goals: goals || [],
        weeklyHours: weeklyHours || 5,
      });
      
      res.json(profile);
    } catch (error) {
      res.status(500).json({ error: "Failed to save profile" });
    }
  });

  // Course endpoints
  app.get("/api/courses", isAuthenticated, async (req: Request, res: Response) => {
    try {
      const user = req.user as any;
      const includeArchived = req.query.includeArchived === 'true';
      const courses = await storage.getCoursesByUser(user.claims.sub, includeArchived);
      res.json(courses);
    } catch (error) {
      res.status(500).json({ error: "Failed to fetch courses" });
    }
  });

  app.delete("/api/courses/:id", isAuthenticated, owns("course"), async (req: Request, res: Response) => {
    try {
      const user = req.user as any;
      const course = await storage.getCourse(req.params.id as string);
      
      if (!course) {
        return res.status(404).json({ error: "Course not found" });
      }
      
      if (course.userId !== user.claims.sub) {
        return res.status(403).json({ error: "Not authorized to delete this course" });
      }
      
      await storage.deleteCourse(req.params.id as string);
      res.json({ success: true });
    } catch (error) {
      console.error("Delete course error:", error);
      res.status(500).json({ error: "Failed to delete course" });
    }
  });

  app.post("/api/courses/:id/archive", isAuthenticated, owns("course"), async (req: Request, res: Response) => {
    try {
      const user = req.user as any;
      const { archived } = req.body;
      const course = await storage.getCourse(req.params.id as string);
      
      if (!course) {
        return res.status(404).json({ error: "Course not found" });
      }
      
      if (course.userId !== user.claims.sub) {
        return res.status(403).json({ error: "Not authorized to archive this course" });
      }
      
      const updatedCourse = await storage.archiveCourse(req.params.id as string, archived ?? true);
      res.json(updatedCourse);
    } catch (error) {
      console.error("Archive course error:", error);
      res.status(500).json({ error: "Failed to archive course" });
    }
  });

  // The Field Archive: the learner's latest courses with what they kept from each,
  // laid out as a scrapbook at /binder.
  app.get("/api/archive", isAuthenticated, async (req: Request, res: Response) => {
    try {
      const userId = (req.user as any).claims.sub as string;
      const ARCHIVE_COURSES = 5;
      const PER_COURSE = 12;
      const courses = (await storage.getCoursesByUser(userId)).slice(0, ARCHIVE_COURSES);
      const [notes, bookmarks, cards] = await Promise.all([
        storage.getNotesByUser(userId),
        storage.getBookmarksByUser(userId),
        storage.getFlashcardsByUser(userId),
      ]);
      const out = await Promise.all(
        courses.map(async (course) => {
          const [modules, progress] = await Promise.all([
            storage.getModulesByCourse(course.id),
            storage.getProgress(userId, course.id),
          ]);
          const done = new Set(progress.filter((p) => p.completed).map((p) => p.moduleId));
          return {
            id: course.id,
            title: course.title,
            createdAt: course.createdAt,
            modules: [...modules]
              .sort((a, b) => a.order - b.order)
              .map((m) => ({ id: m.id, title: m.title, completed: done.has(m.id) })),
            notes: notes
              .filter((n) => n.courseId === course.id)
              .slice(0, PER_COURSE)
              .map((n) => ({ id: n.id, moduleId: n.moduleId, content: n.content.slice(0, 600) })),
            bookmarks: bookmarks
              .filter((b) => b.courseId === course.id)
              .slice(0, PER_COURSE)
              .map((b) => ({ id: b.id, moduleId: b.moduleId })),
            flashcards: cards
              .filter((f) => f.courseId === course.id)
              .slice(0, PER_COURSE)
              .map((f) => ({ id: f.id, moduleId: f.moduleId, front: f.front.slice(0, 300), back: f.back.slice(0, 300) })),
          };
        }),
      );
      res.json({ courses: out });
    } catch (error) {
      console.error("Archive error:", error);
      res.status(500).json({ error: "Failed to load the archive" });
    }
  });

  app.get("/api/courses/:id", isAuthenticated, owns("course"), async (req: Request, res: Response) => {
    try {
      const course = await storage.getCourse(req.params.id as string);
      if (!course) {
        return res.status(404).json({ error: "Course not found" });
      }
      res.json(course);
    } catch (error) {
      res.status(500).json({ error: "Failed to fetch course" });
    }
  });

  app.get("/api/courses/:id/modules", isAuthenticated, owns("course"), async (req: Request, res: Response) => {
    try {
      const modules = await storage.getModulesByCourse(req.params.id as string);
      res.json(modules);
    } catch (error) {
      res.status(500).json({ error: "Failed to fetch modules" });
    }
  });

  // Fast course generation - creates course immediately, generates content in background
  app.post("/api/courses/generate-stream", isAuthenticated, async (req: Request, res: Response) => {
    const user = req.user as any;
    const prompt = typeof req.body.prompt === "string" ? req.body.prompt.trim().slice(0, 500) : "";

    res.setHeader('Content-Type', 'text/event-stream');
    res.setHeader('Cache-Control', 'no-cache');
    res.setHeader('Connection', 'keep-alive');
    res.flushHeaders();

    const sendEvent: GenerationEvent = (type, data) => {
      if (!res.writableEnded) res.write(`data: ${JSON.stringify({ type, ...data })}\n\n`);
    };

    if (!prompt) {
      sendEvent('error', { message: 'Prompt is required' });
      res.end();
      return;
    }

    if (!aiConfigured()) {
      sendEvent('error', { message: 'AI service not configured' });
      res.end();
      return;
    }

    try {
      spend(req, "course");

      // Create the course immediately so the client can navigate to it while content generates
      sendEvent('progress', { step: 'creating', message: 'Setting up your course...' });

      const course = await storage.createCourse({
        userId: user.claims.sub,
        title: prompt.slice(0, 100),
        description: "Generating course content...",
        prompt: prompt,
        curriculum: { generating: true },
        totalModules: 0,
        estimatedHours: 0,
      });

      sendEvent('course_created', { course, modules: [] });

      await generateCourseContent(course.id, prompt, sendEvent);
      sendEvent('complete', { courseId: course.id });
    } catch (error: any) {
      if (!(error instanceof LimitReached)) console.error("Streaming course generation error:", error);
      // The stream has already answered 200, so a day's limit says so here.
      const limit = error instanceof LimitReached && { limit: true, action: error.action };
      sendEvent('error', { message: error.message || 'Generation failed', ...limit });
    }
    res.end();
  });

  // Retry a course whose outline failed. Runs in the background; the course page polls.
  app.post("/api/courses/:id/retry", isAuthenticated, owns("course"), async (req: Request, res: Response) => {
    const user = req.user as any;
    const course = await storage.getCourse(req.params.id as string);
    if (!course || course.userId !== user.claims.sub) {
      return res.status(404).json({ error: "Course not found" });
    }
    // Failed, or stalled: no modules, not writing, started over three minutes ago (the page offers
    // a retry for both).
    const curriculum = course.curriculum as any;
    const startedMs = new Date(curriculum?.startedAt ?? course.createdAt ?? Date.now()).getTime();
    const stalled =
      curriculum?.generating !== true &&
      Date.now() - startedMs > 3 * 60 * 1000 &&
      (await storage.getModulesByCourse(course.id)).length === 0;
    if (!curriculum?.failed && !stalled) {
      return res.status(409).json({ error: "This course has changed since you opened it. Reload the page." });
    }
    if (!aiConfigured()) {
      return res.status(503).json({ error: "AI service not configured" });
    }

    spend(req, "course");
    const updated = await storage.updateCourse(course.id, { curriculum: { generating: true } });
    res.json(updated);

    generateCourseContent(course.id, course.prompt).catch((error) => {
      console.error("Course retry error:", error);
    });
  });

  // Module endpoints
  app.get("/api/modules/:id", isAuthenticated, owns("module"), async (req: Request, res: Response) => {
    try {
      const module = await storage.getModule(req.params.id as string);
      if (!module) {
        return res.status(404).json({ error: "Module not found" });
      }
      res.json(module);
    } catch (error) {
      res.status(500).json({ error: "Failed to fetch module" });
    }
  });

  app.get("/api/modules/:id/quizzes", isAuthenticated, owns("module"), async (req: Request, res: Response) => {
    try {
      const quizzes = await storage.getQuizzesByModule(req.params.id as string);
      res.json(quizzes);
    } catch (error) {
      res.status(500).json({ error: "Failed to fetch quizzes" });
    }
  });

  app.get("/api/modules/:id/resources", isAuthenticated, owns("module"), async (req: Request, res: Response) => {
    try {
      const resources = await storage.getResourcesByModule(req.params.id as string);
      res.json(resources);
    } catch (error) {
      res.status(500).json({ error: "Failed to fetch resources" });
    }
  });

  // Regenerate module content for stuck modules
  app.post("/api/modules/:id/regenerate", isAuthenticated, owns("module"), allowance("module"), async (req: Request, res: Response) => {
    try {
      const moduleId = req.params.id as string;
      const module = await storage.getModule(moduleId);
      
      if (!module) {
        return res.status(404).json({ error: "Module not found" });
      }

      // Get the course for context
      const course = await storage.getCourse(module.courseId);
      if (!course) {
        return res.status(404).json({ error: "Course not found" });
      }

      try {
        await storage.updateModule(moduleId, { content: { loading: true } });
        await buildModule(course.id, course.title, module);
      } catch (error) {
        await markModuleFailed(moduleId, error);
        throw error;
      }

      // Return updated module
      const updatedModule = await storage.getModule(moduleId);
      res.json(updatedModule);
    } catch (error: any) {
      console.error("Module regeneration error:", error);
      res.status(500).json({ error: error.message || "Failed to regenerate module" });
    }
  });

  // Streak endpoints
  app.get("/api/streak", isAuthenticated, async (req: Request, res: Response) => {
    try {
      const user = req.user as any;
      const streak = await storage.getStreak(user.claims.sub);
      res.json(streak || { currentStreak: 0, longestStreak: 0 });
    } catch (error) {
      res.status(500).json({ error: "Failed to fetch streak" });
    }
  });

  app.post("/api/streak/update", isAuthenticated, async (req: Request, res: Response) => {
    try {
      const user = req.user as any;
      await storage.updateStreak(user.claims.sub);
      const streak = await storage.getStreak(user.claims.sub);
      res.json(streak);
    } catch (error) {
      res.status(500).json({ error: "Failed to update streak" });
    }
  });

  // User stats endpoint
  app.get("/api/stats", isAuthenticated, async (req: Request, res: Response) => {
    try {
      const user = req.user as any;
      const stats = await storage.getUserStats(user.claims.sub);
      res.json(stats);
    } catch (error) {
      res.status(500).json({ error: "Failed to fetch stats" });
    }
  });

  // Progress endpoints
  app.post("/api/progress/update", isAuthenticated, async (req: Request, res: Response) => {
    try {
      const user = req.user as any;
      const { courseId, moduleId, completed, score, timeSpent } = req.body;
      
      const progress = await storage.updateProgress({
        userId: user.claims.sub,
        courseId,
        moduleId,
        completed,
        score,
        timeSpent,
      });
      
      if (completed) {
        await storage.updateStreak(user.claims.sub);
      }
      
      res.json(progress);
    } catch (error) {
      console.error('Progress update error:', error);
      res.status(500).json({ error: "Failed to update progress" });
    }
  });

  app.get("/api/progress/recent", isAuthenticated, async (req: Request, res: Response) => {
    try {
      const user = req.user as any;
      const recentProgress = await storage.getRecentProgress(user.claims.sub, 10);
      res.json(recentProgress);
    } catch (error) {
      res.status(500).json({ error: "Failed to fetch recent progress" });
    }
  });

  app.get("/api/progress/:courseId", isAuthenticated, async (req: Request, res: Response) => {
    try {
      const user = req.user as any;
      const courseId = req.params.courseId as string;
      const progress = await storage.getProgress(user.claims.sub, courseId);
      res.json(progress);
    } catch (error) {
      res.status(500).json({ error: "Failed to fetch progress" });
    }
  });

  // Study session endpoints (focus timer)
  app.post("/api/study-session/start", isAuthenticated, async (req: Request, res: Response) => {
    try {
      const user = req.user as any;
      const { courseId, moduleId, focusMode } = req.body;
      
      const existing = await storage.getActiveStudySession(user.claims.sub);
      if (existing) {
        const elapsed = Math.round((Date.now() - new Date(existing.startedAt!).getTime()) / 60000);
        await storage.endStudySession(existing.id, elapsed);
      }
      
      const session = await storage.createStudySession({
        userId: user.claims.sub,
        courseId,
        moduleId,
        focusMode: focusMode || false,
      });
      
      await storage.updateStreak(user.claims.sub);
      
      res.json(session);
    } catch (error) {
      console.error('Start session error:', error);
      res.status(500).json({ error: "Failed to start study session" });
    }
  });

  app.post("/api/study-session/end", isAuthenticated, async (req: Request, res: Response) => {
    try {
      const user = req.user as any;
      const { sessionId, durationMinutes } = req.body;
      
      if (sessionId) {
        const session = await storage.endStudySession(sessionId, durationMinutes || 0);
        res.json(session);
      } else {
        const active = await storage.getActiveStudySession(user.claims.sub);
        if (active) {
          const elapsed = durationMinutes || Math.round((Date.now() - new Date(active.startedAt!).getTime()) / 60000);
          const session = await storage.endStudySession(active.id, elapsed);
          res.json(session);
        } else {
          res.json({ message: "No active session" });
        }
      }
    } catch (error) {
      res.status(500).json({ error: "Failed to end study session" });
    }
  });

  app.get("/api/study-session/active", isAuthenticated, async (req: Request, res: Response) => {
    try {
      const user = req.user as any;
      const session = await storage.getActiveStudySession(user.claims.sub);
      res.json(session || null);
    } catch (error) {
      res.status(500).json({ error: "Failed to fetch active session" });
    }
  });

  // Source endpoints (NotebookLM style)
  app.get("/api/sources/:notebookId", isAuthenticated, owns("course", "notebookId"), async (req: Request, res: Response) => {
    try {
      const sources = await storage.getSourcesByNotebook(req.params.notebookId as string);
      res.json(sources);
    } catch (error) {
      res.status(500).json({ error: "Failed to fetch sources" });
    }
  });

  app.post("/api/sources", isAuthenticated, async (req: Request, res: Response) => {
    try {
      const user = req.user as any;
      const { notebookId, type, title, content, url } = req.body;
      
      const source = await storage.createSource({
        userId: user.claims.sub,
        notebookId,
        type,
        title,
        content,
        url,
        processed: true,
      });
      
      res.json(source);
    } catch (error) {
      console.error("Create source error:", error);
      res.status(500).json({ error: "Failed to create source" });
    }
  });

  app.delete("/api/sources/:id", isAuthenticated, owns("source"), async (req: Request, res: Response) => {
    try {
      await storage.deleteSource(req.params.id as string);
      res.json({ success: true });
    } catch (error) {
      res.status(500).json({ error: "Failed to delete source" });
    }
  });

  // Chat endpoints
  app.get("/api/chat/:notebookId", isAuthenticated, owns("course", "notebookId"), async (req: Request, res: Response) => {
    try {
      const messages = await storage.getChatMessages(req.params.notebookId as string);
      res.json(messages);
    } catch (error) {
      res.status(500).json({ error: "Failed to fetch chat messages" });
    }
  });

  /** Ends an answer that was stopped part-way; the client shows it as "Stopped". */
  const STOPPED_MARK = "\n\n[stopped]";

  // Answers stream as server-sent events: "text" with everything written so far, then "done"
  // with the saved reply, or "error". The question is saved first, so it is never lost.
  app.post("/api/chat", isAuthenticated, hasQuestion, allowance("quick"), async (req: Request, res: Response) => {
    const user = req.user as any;
    const notebookId: string = req.body.notebookId;
    const message: string = req.body.message.trim().slice(0, 4000);

    res.setHeader("Content-Type", "text/event-stream");
    res.setHeader("Cache-Control", "no-cache");
    res.setHeader("Connection", "keep-alive");
    res.flushHeaders();
    const send = (type: string, data: object) => {
      if (!res.writableEnded) res.write(`data: ${JSON.stringify({ type, ...data })}\n\n`);
    };
    const stopped = new AbortController();
    res.on("close", () => {
      if (!res.writableFinished) stopped.abort();
    });

    let written = "";
    try {
      let earlier = (await storage.getChatMessages(notebookId)).slice(-11);
      // Trying again after a failure: the question is already saved, so it isn't saved twice.
      const last = earlier[earlier.length - 1];
      if (req.body.retry === true && last?.role === "user" && last.content === message) {
        earlier = earlier.slice(0, -1);
      } else {
        await storage.createChatMessage({ userId: user.claims.sub, notebookId, role: "user", content: message });
      }
      earlier = earlier.slice(-10);

      // The open module is always read in full; sources, when the learner added any, come first.
      const sources = (await storage.getSourcesByNotebook(notebookId)).filter((s) => s.content);
      const sourceContext = sources
        .map((s) => `Source: ${s.title}\n${s.content}`)
        .join("\n\n---\n\n")
        .slice(0, 16_000);
      const lessons = await storage.getModulesByCourse(notebookId);
      const open = lessons.find((lesson) => lesson.id === req.body.moduleId);
      const openText = open ? String(open.content?.detailedExplanation ?? "") : "";
      const outline = lessons
        .filter((lesson) => lesson !== open)
        .map((lesson) => `Module ${lesson.order}: ${lesson.title}\n${String(lesson.content?.overview ?? "").slice(0, 1200)}`)
        .join("\n\n")
        .slice(0, sourceContext ? 6_000 : 14_000);

      const context = [
        "You are a tutor helping someone through a course. Name the module or source an answer comes from.",
        sourceContext &&
          `The learner added these sources. Prefer them; if the answer isn't in them or the course, say so, then help anyway.\n\nSOURCES:\n${sourceContext}`,
        open &&
          (openText
            ? `The learner is reading Module ${open.order}: "${open.title}". "This module" means this one.\n\nOPEN MODULE:\n${openText.slice(0, 12_000)}`
            : `The learner is reading Module ${open.order}: "${open.title}", which is still being written. Say so if they ask about it.`),
        outline && `OTHER MODULES:\n${outline}`,
      ]
        .filter(Boolean)
        .join("\n\n");
      const style =
        "\n\nAnswer plainly and briefly: at most 150 words unless asked for more. You may use short Markdown: paragraphs, bulleted or numbered lists, and bold for key terms. No headings, tables or emoji. When asked to quiz, ask one question at a time and wait for the answer.";
      const history = earlier.length
        ? `Conversation so far:\n${earlier.map((m) => `${m.role === "user" ? "Learner" : "Tutor"}: ${m.content}`).join("\n\n")}\n\nLearner's new message:\n`
        : "";

      const reply = await generateText({
        system: context + style,
        prompt: history + message,
        maxTokens: 2000,
        signal: stopped.signal,
        onText: (snapshot) => {
          written = snapshot;
          send("text", { text: snapshot });
        },
      });
      const saved = await storage.createChatMessage({ userId: user.claims.sub, notebookId, role: "assistant", content: reply.trim() });
      send("done", { message: saved });
    } catch (error: any) {
      // A stopped answer keeps what was written so far.
      if (stopped.signal.aborted && written.trim()) {
        await storage.createChatMessage({ userId: user.claims.sub, notebookId, role: "assistant", content: written.trim() + STOPPED_MARK });
      } else {
        console.error("Chat error:", error);
        send("error", { message: error?.message || "The answer could not be written." });
      }
    } finally {
      res.end();
    }
  });

  app.delete("/api/chat/:notebookId", isAuthenticated, owns("course", "notebookId"), async (req: Request, res: Response) => {
    try {
      await storage.clearChatHistory(req.params.notebookId as string);
      res.json({ success: true });
    } catch (error) {
      res.status(500).json({ error: "Failed to clear chat history" });
    }
  });

  // Notes endpoints
  app.get("/api/notes/:moduleId", isAuthenticated, async (req: Request, res: Response) => {
    try {
      const user = req.user as any;
      const notes = await storage.getNotesByModule(user.claims.sub, req.params.moduleId as string);
      res.json(notes);
    } catch (error) {
      res.status(500).json({ error: "Failed to fetch notes" });
    }
  });

  app.post("/api/notes", isAuthenticated, async (req: Request, res: Response) => {
    try {
      const user = req.user as any;
      const { moduleId, courseId, content } = req.body;
      
      if (!moduleId || !courseId || !content) {
        return res.status(400).json({ error: "moduleId, courseId, and content are required" });
      }
      
      const note = await storage.createNote({
        userId: user.claims.sub,
        moduleId,
        courseId,
        content,
      });
      
      res.json(note);
    } catch (error) {
      console.error("Create note error:", error);
      res.status(500).json({ error: "Failed to create note" });
    }
  });

  app.put("/api/notes/:id", isAuthenticated, owns("note"), async (req: Request, res: Response) => {
    try {
      const { content } = req.body;
      
      if (!content) {
        return res.status(400).json({ error: "content is required" });
      }
      
      const note = await storage.updateNote(req.params.id as string, content);
      res.json(note);
    } catch (error) {
      console.error("Update note error:", error);
      res.status(500).json({ error: "Failed to update note" });
    }
  });

  app.delete("/api/notes/:id", isAuthenticated, owns("note"), async (req: Request, res: Response) => {
    try {
      await storage.deleteNote(req.params.id as string);
      res.json({ success: true });
    } catch (error) {
      res.status(500).json({ error: "Failed to delete note" });
    }
  });

  // Bookmarks endpoints
  app.get("/api/bookmarks", isAuthenticated, async (req: Request, res: Response) => {
    try {
      const user = req.user as any;
      const bookmarks = await storage.getBookmarksByUser(user.claims.sub);
      res.json(bookmarks);
    } catch (error) {
      res.status(500).json({ error: "Failed to fetch bookmarks" });
    }
  });

  app.post("/api/bookmarks", isAuthenticated, async (req: Request, res: Response) => {
    try {
      const user = req.user as any;
      const { moduleId, courseId } = req.body;
      
      if (!moduleId || !courseId) {
        return res.status(400).json({ error: "moduleId and courseId are required" });
      }
      
      const isAlreadyBookmarked = await storage.isBookmarked(user.claims.sub, moduleId);
      if (isAlreadyBookmarked) {
        return res.status(400).json({ error: "Module is already bookmarked" });
      }
      
      const bookmark = await storage.createBookmark({
        userId: user.claims.sub,
        moduleId,
        courseId,
      });
      
      res.json(bookmark);
    } catch (error) {
      console.error("Create bookmark error:", error);
      res.status(500).json({ error: "Failed to create bookmark" });
    }
  });

  app.delete("/api/bookmarks/:moduleId", isAuthenticated, async (req: Request, res: Response) => {
    try {
      const user = req.user as any;
      await storage.deleteBookmark(user.claims.sub, req.params.moduleId as string);
      res.json({ success: true });
    } catch (error) {
      res.status(500).json({ error: "Failed to delete bookmark" });
    }
  });

  // Achievements endpoints
  app.get("/api/achievements", isAuthenticated, async (req: Request, res: Response) => {
    try {
      const user = req.user as any;
      const achievements = await storage.getAchievementsByUser(user.claims.sub);
      res.json(achievements);
    } catch (error) {
      res.status(500).json({ error: "Failed to fetch achievements" });
    }
  });

  // Learning goals endpoints
  app.get("/api/goals", isAuthenticated, async (req: Request, res: Response) => {
    try {
      const user = req.user as any;
      const goal = await storage.getCurrentGoal(user.claims.sub);
      res.json(goal);
    } catch (error) {
      res.status(500).json({ error: "Failed to fetch learning goal" });
    }
  });

  app.put("/api/goals", isAuthenticated, async (req: Request, res: Response) => {
    try {
      const user = req.user as any;
      const { weeklyModulesTarget, weeklyHoursTarget } = req.body;
      
      const goal = await storage.updateGoal(user.claims.sub, {
        weeklyModulesTarget,
        weeklyHoursTarget,
      });
      
      res.json(goal);
    } catch (error) {
      console.error("Update goal error:", error);
      res.status(500).json({ error: "Failed to update learning goal" });
    }
  });

  // Folders endpoints
  app.get("/api/folders", isAuthenticated, async (req: Request, res: Response) => {
    try {
      const user = req.user as any;
      const folders = await storage.getFoldersByUser(user.claims.sub);
      res.json(folders);
    } catch (error) {
      res.status(500).json({ error: "Failed to fetch folders" });
    }
  });

  app.post("/api/folders", isAuthenticated, async (req: Request, res: Response) => {
    try {
      const user = req.user as any;
      const { name, color } = req.body;
      
      if (!name) {
        return res.status(400).json({ error: "Folder name is required" });
      }
      
      const folder = await storage.createFolder({
        userId: user.claims.sub,
        name,
        color: color || "#6366f1",
      });
      
      res.json(folder);
    } catch (error) {
      console.error("Create folder error:", error);
      res.status(500).json({ error: "Failed to create folder" });
    }
  });

  app.put("/api/folders/:id", isAuthenticated, owns("folder"), async (req: Request, res: Response) => {
    try {
      const { name, color } = req.body;
      
      const folder = await storage.updateFolder(req.params.id as string, { name, color });
      res.json(folder);
    } catch (error) {
      console.error("Update folder error:", error);
      res.status(500).json({ error: "Failed to update folder" });
    }
  });

  app.delete("/api/folders/:id", isAuthenticated, owns("folder"), async (req: Request, res: Response) => {
    try {
      await storage.deleteFolder(req.params.id as string);
      res.json({ success: true });
    } catch (error) {
      res.status(500).json({ error: "Failed to delete folder" });
    }
  });

  app.post("/api/folders/:id/courses", isAuthenticated, owns("folder"), async (req: Request, res: Response) => {
    try {
      const { courseId } = req.body;
      
      if (!courseId) {
        return res.status(400).json({ error: "courseId is required" });
      }
      
      const courseFolder = await storage.addCourseToFolder(courseId, req.params.id as string);
      res.json(courseFolder);
    } catch (error) {
      console.error("Add course to folder error:", error);
      res.status(500).json({ error: "Failed to add course to folder" });
    }
  });

  app.delete("/api/folders/:id/courses/:courseId", isAuthenticated, owns("folder"), async (req: Request, res: Response) => {
    try {
      await storage.removeCourseFromFolder(req.params.courseId as string, req.params.id as string);
      res.json({ success: true });
    } catch (error) {
      res.status(500).json({ error: "Failed to remove course from folder" });
    }
  });

  app.get("/api/folders/:id/courses", isAuthenticated, owns("folder"), async (req: Request, res: Response) => {
    try {
      const courses = await storage.getCoursesByFolder(req.params.id as string);
      res.json(courses);
    } catch (error) {
      res.status(500).json({ error: "Failed to fetch courses in folder" });
    }
  });

  app.get("/api/course-folder-mappings", isAuthenticated, async (req: Request, res: Response) => {
    try {
      const user = req.user as any;
      const mappings = await storage.getCourseFolderMappings(user.claims.sub);
      res.json(mappings);
    } catch (error) {
      res.status(500).json({ error: "Failed to fetch course folder mappings" });
    }
  });

  app.delete("/api/user/clear-data", isAuthenticated, async (req: Request, res: Response) => {
    try {
      const user = req.user as { claims: { sub: string } };
      await storage.clearUserData(user.claims.sub);
      res.json({ success: true });
    } catch (error) {
      console.error("Clear data error:", error);
      res.status(500).json({ error: "Failed to clear user data" });
    }
  });

  // Flashcards - spaced repetition
  app.get("/api/flashcards/due", isAuthenticated, async (req: Request, res: Response) => {
    try {
      const user = req.user as any;
      const flashcards = await storage.getFlashcardsDueForReview(user.claims.sub);
      res.json(flashcards);
    } catch (error) {
      console.error("Get due flashcards error:", error);
      res.status(500).json({ error: "Failed to fetch due flashcards" });
    }
  });

  app.get("/api/flashcards/:moduleId", isAuthenticated, async (req: Request, res: Response) => {
    try {
      const user = req.user as any;
      const flashcards = await storage.getFlashcardsByModule(user.claims.sub, req.params.moduleId as string);
      res.json(flashcards);
    } catch (error) {
      console.error("Get flashcards error:", error);
      res.status(500).json({ error: "Failed to fetch flashcards" });
    }
  });

  app.post("/api/flashcards/generate/:moduleId", isAuthenticated, owns("module", "moduleId"), allowance("quick"), async (req: Request, res: Response) => {
    try {
      const user = req.user as any;
      const moduleId = req.params.moduleId as string;
      
      const module = await storage.getModule(moduleId);
      if (!module) {
        return res.status(404).json({ error: "Module not found" });
      }
      
      const course = await storage.getCourse(module.courseId);
      if (!course) {
        return res.status(404).json({ error: "Course not found" });
      }
      
      const content = module.content as any;
      const contentText = JSON.stringify({
        title: module.title,
        description: module.description,
        overview: content?.overview || "",
        keyPoints: content?.keyPoints || [],
        detailedExplanation: content?.detailedExplanation || "",
      });
      
      const prompt = `Generate 5-8 flashcards for studying this educational content. Return ONLY valid JSON:
[
  { "front": "Question or term", "back": "Answer or definition" }
]

Content:
${contentText}`;
      
      const flashcardsData = await generateJson({
        system: "You are an expert educator creating flashcards for spaced repetition learning. Create clear, concise question-answer pairs. Return ONLY valid JSON array.",
        prompt,
        maxTokens: 3000,
      });
      
      const createdFlashcards = [];
      for (const card of flashcardsData) {
        const flashcard = await storage.createFlashcard({
          userId: user.claims.sub,
          moduleId: moduleId,
          courseId: module.courseId,
          front: card.front,
          back: card.back,
        });
        createdFlashcards.push(flashcard);
      }
      
      res.json(createdFlashcards);
    } catch (error) {
      console.error("Generate flashcards error:", error);
      res.status(500).json({ error: "Failed to generate flashcards" });
    }
  });

  app.post("/api/flashcards/:id/review", isAuthenticated, owns("flashcard"), async (req: Request, res: Response) => {
    try {
      const { quality } = req.body;
      
      if (typeof quality !== 'number' || quality < 0 || quality > 5) {
        return res.status(400).json({ error: "Quality must be a number between 0 and 5" });
      }
      
      const flashcard = await storage.updateFlashcardAfterReview(req.params.id as string, quality);
      res.json(flashcard);
    } catch (error) {
      console.error("Review flashcard error:", error);
      res.status(500).json({ error: "Failed to update flashcard" });
    }
  });

  app.delete("/api/flashcards/:id", isAuthenticated, owns("flashcard"), async (req: Request, res: Response) => {
    try {
      await storage.deleteFlashcard(req.params.id as string);
      res.json({ success: true });
    } catch (error) {
      console.error("Delete flashcard error:", error);
      res.status(500).json({ error: "Failed to delete flashcard" });
    }
  });

  // Shared courses
  // The course's current link, if it has one, so the dialog shows it instead of making another.
  app.get("/api/courses/:id/share-status", isAuthenticated, owns("course"), async (req: Request, res: Response) => {
    try {
      const shares = await storage.getSharedCoursesForCourse(req.params.id as string);
      res.json(shares[0] ?? null);
    } catch (error) {
      console.error("Share status error:", error);
      res.status(500).json({ error: "Couldn't check the share link" });
    }
  });

  // Stop sharing: every link to the course stops working.
  app.delete("/api/courses/:id/share", isAuthenticated, owns("course"), async (req: Request, res: Response) => {
    try {
      const shares = await storage.getSharedCoursesForCourse(req.params.id as string);
      for (const share of shares) await storage.deleteSharedCourse(share.id);
      res.json({ success: true });
    } catch (error) {
      console.error("Stop sharing error:", error);
      res.status(500).json({ error: "Couldn't stop sharing" });
    }
  });

  app.post("/api/courses/:id/share", isAuthenticated, owns("course"), async (req: Request, res: Response) => {
    try {
      const user = req.user as any;
      const courseId = req.params.id as string;
      
      const course = await storage.getCourse(courseId);
      if (!course) {
        return res.status(404).json({ error: "Course not found" });
      }
      
      if (course.userId !== user.claims.sub) {
        return res.status(403).json({ error: "Not authorized to share this course" });
      }
      
      // One link per course: sharing again returns the link already out there.
      const [existing] = await storage.getSharedCoursesForCourse(courseId);
      res.json(existing ?? (await storage.createSharedCourse(courseId, user.claims.sub)));
    } catch (error) {
      console.error("Share course error:", error);
      res.status(500).json({ error: "Failed to share course" });
    }
  });

  app.get("/api/shared/:shareCode", async (req: Request, res: Response) => {
    try {
      const sharedCourse = await storage.getSharedCourse(req.params.shareCode as string);
      if (!sharedCourse) {
        return res.status(404).json({ error: "Shared course not found" });
      }
      
      const course = await storage.getCourse(sharedCourse.courseId);
      if (!course) {
        return res.status(404).json({ error: "Course not found" });
      }
      
      const modules = await storage.getModulesByCourse(course.id);
      
      // Only what the reader's page shows: no owner id, no prompt.
      res.json({
        sharedCourse: { shareCode: sharedCourse.shareCode, createdAt: sharedCourse.createdAt },
        course: {
          id: course.id,
          title: course.title,
          description: course.description,
          estimatedHours: course.estimatedHours,
          totalModules: course.totalModules,
        },
        modules: modules.map((m) => ({
          id: m.id,
          title: m.title,
          description: m.description,
          order: m.order,
          content: m.content,
          estimatedMinutes: m.estimatedMinutes,
        })),
      });
    } catch (error) {
      console.error("Get shared course error:", error);
      res.status(500).json({ error: "Failed to fetch shared course" });
    }
  });

  app.delete("/api/shared/:id", isAuthenticated, owns("share"), async (req: Request, res: Response) => {
    try {
      await storage.deleteSharedCourse(req.params.id as string);
      res.json({ success: true });
    } catch (error) {
      console.error("Delete shared course error:", error);
      res.status(500).json({ error: "Failed to delete share link" });
    }
  });

  // Certificates
  app.get("/api/certificates/:courseId", isAuthenticated, async (req: Request, res: Response) => {
    try {
      const user = req.user as any;
      const certificate = await storage.getCertificate(user.claims.sub, req.params.courseId as string);
      res.json(certificate || null);
    } catch (error) {
      console.error("Get certificate error:", error);
      res.status(500).json({ error: "Failed to fetch certificate" });
    }
  });

  app.post("/api/certificates/:courseId", isAuthenticated, owns("course", "courseId"), async (req: Request, res: Response) => {
    try {
      const user = req.user as any;
      const courseId = req.params.courseId as string;
      
      const course = await storage.getCourse(courseId);
      if (!course) {
        return res.status(404).json({ error: "Course not found" });
      }
      
      const certificate = await storage.createCertificate(user.claims.sub, courseId);
      res.json(certificate);
    } catch (error) {
      console.error("Create certificate error:", error);
      res.status(500).json({ error: "Failed to create certificate" });
    }
  });

  // Custom quizzes
  app.get("/api/custom-quizzes/:moduleId", isAuthenticated, async (req: Request, res: Response) => {
    try {
      const user = req.user as any;
      const quizzes = await storage.getCustomQuizzesByModule(user.claims.sub, req.params.moduleId as string);
      res.json(quizzes);
    } catch (error) {
      console.error("Get custom quizzes error:", error);
      res.status(500).json({ error: "Failed to fetch custom quizzes" });
    }
  });

  app.post("/api/custom-quizzes", isAuthenticated, async (req: Request, res: Response) => {
    try {
      const user = req.user as any;
      const { moduleId, question, options, correctAnswer, explanation } = req.body;
      
      if (!moduleId || !question || !options || !correctAnswer) {
        return res.status(400).json({ error: "moduleId, question, options, and correctAnswer are required" });
      }
      
      const quiz = await storage.createCustomQuiz({
        userId: user.claims.sub,
        moduleId,
        question,
        options,
        correctAnswer,
        explanation: explanation || null,
      });
      
      res.json(quiz);
    } catch (error) {
      console.error("Create custom quiz error:", error);
      res.status(500).json({ error: "Failed to create custom quiz" });
    }
  });

  app.delete("/api/custom-quizzes/:id", isAuthenticated, owns("quiz"), async (req: Request, res: Response) => {
    try {
      await storage.deleteCustomQuiz(req.params.id as string);
      res.json({ success: true });
    } catch (error) {
      console.error("Delete custom quiz error:", error);
      res.status(500).json({ error: "Failed to delete custom quiz" });
    }
  });

  app.get("/api/health", (req, res) => {
    res.json({ status: "ok", aiConfigured: aiConfigured() });
  });

}
