import { index, sqliteTable, text, uniqueIndex } from "drizzle-orm/sqlite-core";
import { boolean, createdAt, id, json, timestamp } from "../columns";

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
  // A guest workspace: no sign-in of its own, deleted after 30 days. Cleared when a guest signs in.
  isGuest: boolean("is_guest").notNull().default(false),
  // What the account pays for: "free" or "pro". Set only by the Paddle webhook (server/billing).
  plan: text("plan").notNull().default("free"),
  // The Paddle customer for this user (ctm_…), made the first time they open checkout.
  billingCustomerId: text("billing_customer_id").unique(),
  lastSeenAt: timestamp("last_seen_at"),
  createdAt: createdAt("created_at"),
  updatedAt: createdAt("updated_at"),
});

// How a person signs in to a user: one row per provider account (Google today). Users keep their
// own ids, so a guest who signs in keeps everything, and a payments customer has one stable key.
export const authIdentities = sqliteTable(
  "auth_identities",
  {
    id: id(),
    userId: text("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
    provider: text("provider").notNull(),
    subject: text("subject").notNull(),
    email: text("email"),
    createdAt: createdAt("created_at"),
  },
  (table) => [
    uniqueIndex("auth_identities_provider_subject").on(table.provider, table.subject),
    index("auth_identities_user").on(table.userId),
  ],
);

export type AuthIdentity = typeof authIdentities.$inferSelect;

export type UpsertUser = typeof users.$inferInsert;
export type User = typeof users.$inferSelect;
