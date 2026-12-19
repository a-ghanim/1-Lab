import { relations } from "drizzle-orm";
import { sqliteTable, text, index, primaryKey } from "drizzle-orm/sqlite-core";
import { boolean, createdAt, id, int, json, timestamp } from "./columns";

// Import users table first for foreign key references
import { users, sessions, authIdentities } from "./models/auth";

// Re-export auth models
export { users, sessions, authIdentities };
export type { UpsertUser, User, AuthIdentity } from "./models/auth";
export { subscriptions, billingEvents } from "./models/billing";
export type { Subscription } from "./models/billing";

// Learning profile for user preferences
export const learnerProfiles = sqliteTable("learner_profiles", {
  id: id(),
  userId: text("user_id").notNull().references(() => users.id, { onDelete: "cascade" }).unique(),
  level: text("level").notNull().default("beginner"),
  learningStyle: text("learning_style").notNull().default("visual"),
  goals: json<string[]>("goals"),
  weeklyHours: int("weekly_hours").default(5),
  preferredTopics: json<string[]>("preferred_topics"),
  createdAt: createdAt("created_at"),
  updatedAt: createdAt("updated_at"),
});

// Courses generated from prompts
export const courses = sqliteTable("courses", {
  id: id(),
  userId: text("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  title: text("title").notNull(),
  description: text("description"),
  prompt: text("prompt").notNull(),
  curriculum: json<Record<string, any>>("curriculum"),
  coverImage: text("cover_image"),
  totalModules: int("total_modules").default(0),
  estimatedHours: int("estimated_hours").default(0),
  archived: boolean("archived").default(false),
  createdAt: createdAt("created_at"),
  updatedAt: createdAt("updated_at"),
});

// Course modules (chapters/sections)
export const modules = sqliteTable("modules", {
  id: id(),
  courseId: text("course_id").notNull().references(() => courses.id, { onDelete: "cascade" }),
  title: text("title").notNull(),
  description: text("description"),
  order: int("order").notNull(),
  content: json<Record<string, any>>("content"),
  estimatedMinutes: int("estimated_minutes").default(30),
  createdAt: createdAt("created_at"),
});

// Sources (documents, URLs, text) - NotebookLM style
export const sources = sqliteTable("sources", {
  id: id(),
  userId: text("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  notebookId: text("notebook_id").references(() => courses.id, { onDelete: "cascade" }),
  type: text("type").notNull(), // 'pdf', 'url', 'text', 'youtube'
  title: text("title").notNull(),
  content: text("content"), // extracted text content
  url: text("url"),
  filename: text("filename"),
  mimeType: text("mime_type"),
  size: int("size"),
  metadata: json<any>("metadata"), // additional metadata
  processed: boolean("processed").default(false),
  createdAt: createdAt("created_at"),
});

// Chat messages for AI conversations
export const chatMessages = sqliteTable("chat_messages", {
  id: id(),
  userId: text("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  notebookId: text("notebook_id").references(() => courses.id, { onDelete: "cascade" }),
  role: text("role").notNull(), // 'user' or 'assistant'
  content: text("content").notNull(),
  citations: json<any>("citations"), // references to source content
  createdAt: createdAt("created_at"),
});

// User progress tracking
export const progress = sqliteTable("progress", {
  id: id(),
  userId: text("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  courseId: text("course_id").notNull().references(() => courses.id, { onDelete: "cascade" }),
  moduleId: text("module_id").references(() => modules.id, { onDelete: "cascade" }),
  completed: boolean("completed").default(false),
  score: int("score"),
  timeSpent: int("time_spent").default(0),
  lastAccessedAt: createdAt("last_accessed_at"),
  createdAt: createdAt("created_at"),
}, (table) => [
  index("progress_user_course_idx").on(table.userId, table.courseId),
]);

// Study sessions for focus timer
export const studySessions = sqliteTable("study_sessions", {
  id: id(),
  userId: text("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  courseId: text("course_id").references(() => courses.id, { onDelete: "cascade" }),
  moduleId: text("module_id").references(() => modules.id, { onDelete: "cascade" }),
  startedAt: createdAt("started_at"),
  endedAt: timestamp("ended_at"),
  durationMinutes: int("duration_minutes").default(0),
  focusMode: boolean("focus_mode").default(false),
  createdAt: createdAt("created_at"),
});

// Quiz questions
export const quizzes = sqliteTable("quizzes", {
  id: id(),
  moduleId: text("module_id").notNull().references(() => modules.id, { onDelete: "cascade" }),
  question: text("question").notNull(),
  options: json<any>("options").notNull(),
  correctAnswer: text("correct_answer").notNull(),
  explanation: text("explanation"),
  order: int("order").notNull(),
  createdAt: createdAt("created_at"),
});

// Learning resources (papers, lectures, books)
export const resources = sqliteTable("resources", {
  id: id(),
  courseId: text("course_id").references(() => courses.id, { onDelete: "cascade" }),
  moduleId: text("module_id").references(() => modules.id, { onDelete: "cascade" }),
  type: text("type").notNull(),
  title: text("title").notNull(),
  author: text("author"),
  url: text("url"),
  summary: text("summary"),
  annotations: json<any>("annotations"),
  isOpenSource: boolean("is_open_source").default(false),
  createdAt: createdAt("created_at"),
});

// User uploads (documents for AI processing)
export const uploads = sqliteTable("uploads", {
  id: id(),
  userId: text("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  courseId: text("course_id").references(() => courses.id, { onDelete: "cascade" }),
  filename: text("filename").notNull(),
  mimeType: text("mime_type").notNull(),
  size: int("size").notNull(),
  storagePath: text("storage_path").notNull(),
  summary: text("summary"),
  processed: boolean("processed").default(false),
  createdAt: createdAt("created_at"),
});

// User streaks for gamification
export const streaks = sqliteTable("streaks", {
  id: id(),
  userId: text("user_id").notNull().references(() => users.id, { onDelete: "cascade" }).unique(),
  currentStreak: int("current_streak").default(0),
  longestStreak: int("longest_streak").default(0),
  lastActivityDate: timestamp("last_activity_date"),
  createdAt: createdAt("created_at"),
  updatedAt: createdAt("updated_at"),
});

// User notes on modules
export const notes = sqliteTable("notes", {
  id: id(),
  userId: text("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  moduleId: text("module_id").notNull().references(() => modules.id, { onDelete: "cascade" }),
  courseId: text("course_id").notNull().references(() => courses.id, { onDelete: "cascade" }),
  content: text("content").notNull(),
  createdAt: createdAt("created_at"),
  updatedAt: createdAt("updated_at"),
});

// Bookmarks for quick access
export const bookmarks = sqliteTable("bookmarks", {
  id: id(),
  userId: text("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  moduleId: text("module_id").notNull().references(() => modules.id, { onDelete: "cascade" }),
  courseId: text("course_id").notNull().references(() => courses.id, { onDelete: "cascade" }),
  createdAt: createdAt("created_at"),
});

// Weekly learning goals
export const learningGoals = sqliteTable("learning_goals", {
  id: id(),
  userId: text("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  weeklyModulesTarget: int("weekly_modules_target").default(5),
  weeklyHoursTarget: int("weekly_hours_target").default(5),
  weekStart: timestamp("week_start").notNull(),
  modulesCompleted: int("modules_completed").default(0),
  hoursCompleted: int("hours_completed").default(0),
  createdAt: createdAt("created_at"),
  updatedAt: createdAt("updated_at"),
});

// User achievements/badges
export const achievements = sqliteTable("achievements", {
  id: id(),
  userId: text("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  type: text("type").notNull(), // 'first_course', 'streak_7', 'modules_10', etc.
  title: text("title").notNull(),
  description: text("description"),
  icon: text("icon"), // emoji or icon name
  unlockedAt: createdAt("unlocked_at"),
});

// Flashcards for spaced repetition
export const flashcards = sqliteTable("flashcards", {
  id: id(),
  userId: text("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  moduleId: text("module_id").notNull().references(() => modules.id, { onDelete: "cascade" }),
  courseId: text("course_id").notNull().references(() => courses.id, { onDelete: "cascade" }),
  front: text("front").notNull(),
  back: text("back").notNull(),
  nextReviewAt: createdAt("next_review_at"),
  interval: int("interval").default(1), // days until next review
  easeFactor: int("ease_factor").default(250), // 2.5 * 100 for precision
  repetitions: int("repetitions").default(0),
  createdAt: createdAt("created_at"),
});

// Course folders for organization
export const folders = sqliteTable("folders", {
  id: id(),
  userId: text("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  name: text("name").notNull(),
  color: text("color").default("#6366f1"),
  createdAt: createdAt("created_at"),
});

// Folder-course relationship
export const courseFolders = sqliteTable("course_folders", {
  id: id(),
  courseId: text("course_id").notNull().references(() => courses.id, { onDelete: "cascade" }),
  folderId: text("folder_id").notNull().references(() => folders.id, { onDelete: "cascade" }),
  createdAt: createdAt("created_at"),
});

// Shareable course links
export const sharedCourses = sqliteTable("shared_courses", {
  id: id(),
  courseId: text("course_id").notNull().references(() => courses.id, { onDelete: "cascade" }),
  userId: text("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  shareCode: text("share_code").notNull().unique(),
  isPublic: boolean("is_public").default(true),
  expiresAt: timestamp("expires_at"),
  createdAt: createdAt("created_at"),
});

// Course completion certificates
export const certificates = sqliteTable("certificates", {
  id: id(),
  userId: text("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  courseId: text("course_id").notNull().references(() => courses.id, { onDelete: "cascade" }),
  certificateCode: text("certificate_code").notNull().unique(),
  completedAt: createdAt("completed_at"),
  createdAt: createdAt("created_at"),
});

// Custom user-created quiz questions
export const customQuizzes = sqliteTable("custom_quizzes", {
  id: id(),
  userId: text("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  moduleId: text("module_id").notNull().references(() => modules.id, { onDelete: "cascade" }),
  question: text("question").notNull(),
  options: json<any>("options").notNull(),
  correctAnswer: text("correct_answer").notNull(),
  explanation: text("explanation"),
  createdAt: createdAt("created_at"),
});

// Relations
export const usersRelations = relations(users, ({ one, many }) => ({
  profile: one(learnerProfiles, {
    fields: [users.id],
    references: [learnerProfiles.userId],
  }),
  courses: many(courses),
  progress: many(progress),
  uploads: many(uploads),
  streak: one(streaks, {
    fields: [users.id],
    references: [streaks.userId],
  }),
}));

export const coursesRelations = relations(courses, ({ one, many }) => ({
  user: one(users, {
    fields: [courses.userId],
    references: [users.id],
  }),
  modules: many(modules),
  resources: many(resources),
}));

export const modulesRelations = relations(modules, ({ one, many }) => ({
  course: one(courses, {
    fields: [modules.courseId],
    references: [courses.id],
  }),
  quizzes: many(quizzes),
  resources: many(resources),
}));

// Types
export type LearnerProfile = typeof learnerProfiles.$inferSelect;
export type InsertLearnerProfile = Omit<typeof learnerProfiles.$inferInsert, "id" | "createdAt" | "updatedAt">;
export type Course = typeof courses.$inferSelect;
export type InsertCourse = Omit<typeof courses.$inferInsert, "id" | "createdAt" | "updatedAt">;
export type Module = typeof modules.$inferSelect;
export type InsertModule = Omit<typeof modules.$inferInsert, "id" | "createdAt">;
export type Progress = typeof progress.$inferSelect;
export type InsertProgress = Omit<typeof progress.$inferInsert, "id" | "createdAt">;
export type Quiz = typeof quizzes.$inferSelect;
export type InsertQuiz = Omit<typeof quizzes.$inferInsert, "id" | "createdAt">;
export type Resource = typeof resources.$inferSelect;
export type InsertResource = Omit<typeof resources.$inferInsert, "id" | "createdAt">;
export type Upload = typeof uploads.$inferSelect;
export type InsertUpload = Omit<typeof uploads.$inferInsert, "id" | "createdAt">;
export type StudySession = typeof studySessions.$inferSelect;
export type InsertStudySession = Omit<typeof studySessions.$inferInsert, "id" | "createdAt">;
export type Source = typeof sources.$inferSelect;
export type InsertSource = Omit<typeof sources.$inferInsert, "id" | "createdAt">;
export type ChatMessage = typeof chatMessages.$inferSelect;
export type InsertChatMessage = Omit<typeof chatMessages.$inferInsert, "id" | "createdAt">;
export type Note = typeof notes.$inferSelect;
export type InsertNote = Omit<typeof notes.$inferInsert, "id" | "createdAt" | "updatedAt">;
export type Bookmark = typeof bookmarks.$inferSelect;
export type InsertBookmark = Omit<typeof bookmarks.$inferInsert, "id" | "createdAt">;
export type LearningGoal = typeof learningGoals.$inferSelect;
export type InsertLearningGoal = Omit<typeof learningGoals.$inferInsert, "id" | "createdAt" | "updatedAt">;
export type Achievement = typeof achievements.$inferSelect;
export type InsertAchievement = Omit<typeof achievements.$inferInsert, "id" | "unlockedAt">;
export type Flashcard = typeof flashcards.$inferSelect;
export type InsertFlashcard = Omit<typeof flashcards.$inferInsert, "id" | "createdAt">;
export type Folder = typeof folders.$inferSelect;
export type InsertFolder = Omit<typeof folders.$inferInsert, "id" | "createdAt">;
export type CourseFolder = typeof courseFolders.$inferSelect;
export type InsertCourseFolder = Omit<typeof courseFolders.$inferInsert, "id" | "createdAt">;
export type SharedCourse = typeof sharedCourses.$inferSelect;
export type InsertSharedCourse = Omit<typeof sharedCourses.$inferInsert, "id" | "createdAt">;
export type Certificate = typeof certificates.$inferSelect;
export type InsertCertificate = Omit<typeof certificates.$inferInsert, "id" | "createdAt" | "completedAt">;
export type CustomQuiz = typeof customQuizzes.$inferSelect;
export type InsertCustomQuiz = Omit<typeof customQuizzes.$inferInsert, "id" | "createdAt">;

// Daily allowances per account, per guest address, and for all guests together (server/limits.ts)
export const usage = sqliteTable("usage", {
  day: text("day").notNull(),
  scope: text("scope").notNull(),
  count: int("count").notNull().default(0),
}, (table) => [primaryKey({ columns: [table.day, table.scope] })]);
