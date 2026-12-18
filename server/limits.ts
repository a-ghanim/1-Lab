import type { Request } from "express";
import { sql } from "drizzle-orm";
import { usage, users } from "@shared/schema";
import { db } from "./db";
import { billingConfigured } from "./billing";

/**
 * The public demo pays for its AI and runs on free daily allowances for database writes and
 * storage. Each visitor gets a share, and the demo as a whole has a daily cap. Reading the
 * sample course and answering its quizzes keeps working when the AI share is spent.
 * "Visitor" is a signed-in account, or for guests an IP address (people on one network share it).
 */
const DAILY = {
  course: { visitor: 3, everyone: 60 },
  module: { visitor: 6, everyone: 30 },
  quick: { visitor: 25, everyone: 100 },
  guest: { visitor: 30, everyone: 300 },
  write: { visitor: 400, everyone: 5000 },
} as const;

// Guests are free to open from any address, so their courses come from a small pool of their own
// and can't use up what signed-in accounts share.
const GUEST_COURSE = { visitor: 1, everyone: 20 } as const;

// What Pro pays for: a larger share of each AI allowance, and no shared demo cap.
const PRO_DAILY: Partial<Record<keyof typeof DAILY, number>> = {
  course: 5,
  module: 40,
  quick: 200,
  write: 2000,
};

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

const PRO_MESSAGES: Record<Allowance, string> = {
  course: "You've written all 5 of today's courses. You can write more tomorrow.",
  module: "You've rewritten as many modules as you can today. Try again tomorrow.",
  quick: "You've used today's AI answers. Try again tomorrow.",
  guest: MESSAGES.guest[0],
  write: MESSAGES.write[0],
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

  // The plan is read from the database, not the session: the Paddle webhook can change it at any time.
  const signedIn = user?.claims?.sub && user.guest === false ? user.claims.sub : null;
  const everyone = kind === "course" && !signedIn ? "course-guest:*" : `${kind}:*`;
  const pro = !!signedIn && db.select({ plan: users.plan }).from(users).where(sql`${users.id} = ${signedIn}`).get()?.plan === "pro";
  const guestCourse = kind === "course" && !signedIn;
  const own = pro ? (PRO_DAILY[kind] ?? DAILY[kind].visitor) : guestCourse ? GUEST_COURSE.visitor : DAILY[kind].visitor;

  if (countFor(day, visitor) >= own) {
    if (pro) throw new LimitReached(PRO_MESSAGES[kind]);
    // Where paying would help, say so: a signed-in free account can upgrade; a guest must sign in first.
    const offer =
      kind === "course" && billingConfigured()
        ? signedIn
          ? " Pro writes up to 5 a day: upgrade in Settings."
          : " Sign in with Google to get your own allowance."
        : "";
    throw new LimitReached(MESSAGES[kind][0] + offer);
  }
  if (guestCourse && countFor(day, everyone) >= GUEST_COURSE.everyone) {
    throw new LimitReached("Guests have written all the courses they can today. Sign in with Google to write your own.");
  }
  if (!pro && !guestCourse && countFor(day, everyone) >= DAILY[kind].everyone) throw new LimitReached(MESSAGES[kind][1]);

  db.delete(usage).where(sql`${usage.day} < ${day}`).run();
  for (const scope of [visitor, everyone]) {
    db.insert(usage)
      .values({ day, scope, count: 1 })
      .onConflictDoUpdate({ target: [usage.day, usage.scope], set: { count: sql`${usage.count} + 1` } })
      .run();
  }
}
