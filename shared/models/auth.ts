import { index, sqliteTable, text } from "drizzle-orm/sqlite-core";
import { createdAt, id, json, timestamp } from "../columns";

// Session storage table for express-session (server/auth/sessionStore.ts).
export const sessions = sqliteTable(
  "sessions",
  {
    sid: text("sid").primaryKey(),
    sess: json<any>("sess").notNull(),
    expire: timestamp("expire").notNull(),
  },
  (table) => [index("IDX_session_expire").on(table.expire)]
);

// Application user record, created on first sign-in, or when a guest opens the demo.
export const users = sqliteTable("users", {
  id: id(),
  email: text("email").unique(),
  firstName: text("first_name"),
  lastName: text("last_name"),
  profileImageUrl: text("profile_image_url"),
  createdAt: createdAt("created_at"),
  updatedAt: createdAt("updated_at"),
});

export type UpsertUser = typeof users.$inferInsert;
export type User = typeof users.$inferSelect;
