import { index, sqliteTable, text } from "drizzle-orm/sqlite-core";
import { boolean, createdAt, timestamp } from "../columns";
import { users } from "./auth";

// A Paddle subscription, as Paddle last reported it. Only the webhook writes here (server/billing).
export const subscriptions = sqliteTable(
  "subscriptions",
  {
    // Paddle's subscription id (sub_…).
    id: text("id").primaryKey(),
    userId: text("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
    status: text("status").notNull(),
    priceId: text("price_id"),
    currentPeriodEnd: timestamp("current_period_end"),
    cancelAtPeriodEnd: boolean("cancel_at_period_end").notNull().default(false),
    updatedAt: createdAt("updated_at"),
  },
  (table) => [index("subscriptions_user").on(table.userId)],
);

// Paddle events already handled, so a retried delivery changes nothing twice.
export const billingEvents = sqliteTable("billing_events", {
  id: text("id").primaryKey(),
  createdAt: createdAt("created_at"),
});

export type Subscription = typeof subscriptions.$inferSelect;
