import type { NextFunction, Request, Response } from "express";
import { eq } from "drizzle-orm";
import {
  courses, customQuizzes, flashcards, folders, modules, notes, sharedCourses, sources, studySessions,
} from "@shared/schema";
import { db } from "./db";

const OWNED = { course: courses, note: notes, source: sources, flashcard: flashcards, folder: folders, share: sharedCourses, quiz: customQuizzes, session: studySessions };

type Kind = keyof typeof OWNED | "module";

function ownerOf(kind: Kind, id: string): string | undefined {
  if (kind === "module") {
    const module = db.select({ courseId: modules.courseId }).from(modules).where(eq(modules.id, id)).get();
    return module && ownerOf("course", module.courseId);
  }
  const table = OWNED[kind];
  return db.select({ userId: table.userId }).from(table).where(eq(table.id, id)).get()?.userId;
}

const currentUser = (req: Request) => (req.user as any)?.claims?.sub as string | undefined;

/** Answers 404 unless the signed-in user owns the record named in the URL. */
export function owns(kind: Kind, param = "id") {
  return (req: Request, res: Response, next: NextFunction) => {
    if (ownerOf(kind, req.params[param] as string) === currentUser(req)) return next();
    res.status(404).json({ error: "Not found" });
  };
}

const BODY_KEYS: Record<string, Kind> = { courseId: "course", notebookId: "course", moduleId: "module", sessionId: "session" };

/** The same check for records named in a request body. */
export function ownsBodyRecords(req: Request, res: Response, next: NextFunction) {
  const user = currentUser(req);
  const foreign = user && Object.entries(BODY_KEYS).some(([key, kind]) => {
    const id = req.body?.[key];
    return id != null && ownerOf(kind, String(id)) !== user;
  });
  if (foreign) return res.status(404).json({ error: "Not found" });
  next();
}
