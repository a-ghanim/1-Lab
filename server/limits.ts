import type { Request } from "express";
import { sql } from "drizzle-orm";
import { usage } from "@shared/schema";
import { db } from "./db";

/**
 * The public demo pays for its AI and runs on free daily allowances for database writes and
 * storage. Each visitor gets a share, and the demo as a whole has a daily cap. Reading the
 * sample course and answering its quizzes keeps working when the AI share is spent.
 * "Visitor" is a signed-in account, or for guests an IP address (people on one network share it).
 */
const DAILY = {
  course: { visitor: 15, everyone: 60 },
  module: { visitor: 6, everyone: 30 },
  quick: { visitor: 25, everyone: 100 },
  guest: { visitor: 30, everyone: 300 },
  write: { visitor: 400, everyone: 5000 },
} as const;

export type Allowance = keyof typeof DAILY;

export class LimitReached extends Error {
  status = 429;
}

const MESSAGES: Record<Allowance, [visitor: string, everyone: string]> = {
  course: [
    "You've written all the courses you can today. The ones you have are still here, and you can write more tomorrow.",
    "The demo has written all the courses it can today. The sample course is still open, and new ones start again tomorrow.",
  ],
  module: [
    "You've rewritten as many modules as you can today. Try again tomorrow.",
    "The demo has used up today's writing. Try again tomorrow.",
  ],
  quick: [
    "You've used today's AI answers. Try again tomorrow.",
    "The demo has used up today's AI answers. Try again tomorrow.",
  ],
  guest: [
    "You've opened the demo many times today. Try again tomorrow.",
    "The demo is full for today. Try again tomorrow.",
  ],
  write: [
    "You've saved as much as you can today. Try again tomorrow.",
    "The demo has saved all it can today. Try again tomorrow.",
  ],
};

function countFor(day: string, scope: string): number {
  const row = db.select().from(usage).where(sql`${usage.day} = ${day} and ${usage.scope} = ${scope}`).get();
  return row?.count ?? 0;
}

/** Takes one from the visitor's and the demo's allowance, or throws LimitReached. */
export function spend(req: Request, kind: Allowance) {
  const day = new Date().toISOString().slice(0, 10);
  // A signed-in account has its own share, wherever it connects from; guests share by address
  // (a guest is free to open, so a per-guest share would be no limit at all).
  const user = req.user as { claims?: { sub?: string }; guest?: boolean } | undefined;
  const who = user?.claims?.sub && user.guest === false ? `user:${user.claims.sub}` : (req.headers["cf-connecting-ip"] ?? req.ip);
  const visitor = `${kind}:${who}`;
  const everyone = `${kind}:*`;

  if (countFor(day, visitor) >= DAILY[kind].visitor) throw new LimitReached(MESSAGES[kind][0]);
  if (countFor(day, everyone) >= DAILY[kind].everyone) throw new LimitReached(MESSAGES[kind][1]);

  db.delete(usage).where(sql`${usage.day} < ${day}`).run();
  for (const scope of [visitor, everyone]) {
    db.insert(usage)
      .values({ day, scope, count: 1 })
      .onConflictDoUpdate({ target: [usage.day, usage.scope], set: { count: sql`${usage.count} + 1` } })
      .run();
  }
}
