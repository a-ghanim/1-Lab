import { courses, flashcards, modules, quizzes, resources } from "@shared/schema";
import { db } from "./db";
import sample from "./sampleCourse.json";

/**
 * Gives a new guest a finished course, so the demo has something to read before anyone
 * writes a prompt. 1Lab wrote it from "basics of music theory"; the theory was then
 * proofread and corrected.
 */
export function addSampleCourse(userId: string) {
  const { modules: lessons, flashcards: cards, ...course } = sample;
  const courseId = crypto.randomUUID();
  db.insert(courses).values({ ...course, id: courseId, userId, totalModules: lessons.length, curriculum: {} }).run();

  lessons.forEach(({ content, quizzes: questions, resources: reading, ...lesson }, index) => {
    const moduleId = crypto.randomUUID();
    db.insert(modules).values({ ...lesson, id: moduleId, courseId, content: { ...content, loading: false } }).run();
    questions.forEach((question, i) => db.insert(quizzes).values({ ...question, moduleId, order: i + 1 }).run());
    reading.forEach((item) => db.insert(resources).values({ ...item, courseId, moduleId }).run());
    if (index === 0) {
      cards.forEach((card) => db.insert(flashcards).values({ ...card, userId, courseId, moduleId }).run());
    }
  });
}
