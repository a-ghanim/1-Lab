import { createHash } from "node:crypto";
import type { Request } from "express";
import { asc, eq, sql } from "drizzle-orm";
import { authIdentities, usage, users } from "@shared/schema";
import { db } from "./db";
import { billingConfigured, wayToPro } from "./billing";
import { networkKey } from "./network";

/**
 * Daily allowances. Each signed-in person has their own, counted by how they sign in, so deleting
 * the account and signing in again does not start a fresh one.
 * Guests need no account, so they count by network address (people on one network share it; see
 * networkKey), and all guests together draw from one site-wide pool, so opening guest sessions can't run up the bill.
 * Free accounts together draw from a pool of their own for the calls that cost money, so new
 * accounts can't run it up either. Pro is outside that pool: a paying person is never turned away
 * by what the free accounts used.
 * Reading courses and answering quizzes never counts.
 */
const DAILY = {
  course: { account: 3, guest: 1, allGuests: 20 },
  module: { account: 6, guest: 2, allGuests: 30 },
  quick: { account: 25, guest: 10, allGuests: 100 },
  guest: { account: 30, guest: 30, allGuests: 300 },
  write: { account: 400, guest: 200, allGuests: 5000 },
} as const;

// All free accounts together, a day. Only what calls a model: saving is never pooled, so one
// person cannot stop everybody else's notes. A course costs about $0.15, so this is about $9 a day.
const ALL_FREE_ACCOUNTS: Partial<Record<keyof typeof DAILY, number>> = {
  course: 60,
  module: 150,
  quick: 1500,
};

// What Pro pays for: a larger allowance.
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

const WHAT: Record<Allowance, string> = {
  course: "all of today's courses",
  module: "all of today's module rewrites",
  quick: "all of today's AI answers",
  guest: "the guest sessions allowed today from your network",
  write: "everything you can save today",
};

const AGAIN: Record<Allowance, string> = {
  course: "write more",
  module: "rewrite more",
  quick: "ask more",
  guest: "open more",
  write: "save more",
};

/** "in 5 hours" or "in 40 minutes": allowances start again at midnight UTC. */
function untilReset(now: Date): string {
  const next = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() + 1);
  const minutes = Math.ceil((next - now.getTime()) / 60_000);
  if (minutes < 60) return `in ${minutes} minute${minutes === 1 ? "" : "s"}`;
  const hours = Math.ceil(minutes / 60);
  return `in ${hours} hour${hours === 1 ? "" : "s"}`;
}

function countFor(day: string, scope: string): number {
  const row = db.select().from(usage).where(sql`${usage.day} = ${day} and ${usage.scope} = ${scope}`).get();
  return row?.count ?? 0;
}

/**
 * Who a signed-in person is across accounts: their first sign-in identity, hashed, so the day's
 * count outlives a deleted account without keeping anything that names them.
 */
function personKey(userId: string): string {
  const identity = db
    .select({ provider: authIdentities.provider, subject: authIdentities.subject })
    .from(authIdentities)
    .where(eq(authIdentities.userId, userId))
    .orderBy(asc(authIdentities.createdAt), asc(authIdentities.id))
    .get();
  if (!identity) return `user:${userId}`;
  return `person:${createHash("sha256").update(`${identity.provider}:${identity.subject}`).digest("hex").slice(0, 32)}`;
}

/** Removes the counts of earlier days. Run by each spend, and once a day by the Durable Object's alarm. */
export function forgetEarlierDays(day = new Date().toISOString().slice(0, 10)) {
  db.delete(usage).where(sql`${usage.day} < ${day}`).run();
}

/** Takes one from the allowance, or throws LimitReached with what to do next. */
export function spend(req: Request, kind: Allowance) {
  const now = new Date();
  const day = now.toISOString().slice(0, 10);
  const user = req.user as { claims?: { sub?: string }; guest?: boolean } | undefined;
  const signedIn = user?.claims?.sub && user.guest === false ? user.claims.sub : null;
  // The plan is read from the database, not the session: the Paddle webhook can change it at any time.
  const pro = !!signedIn && db.select({ plan: users.plan }).from(users).where(sql`${users.id} = ${signedIn}`).get()?.plan === "pro";

  const own = signedIn ? `${kind}:${personKey(signedIn)}` : `${kind}:${networkKey(String(req.headers["cf-connecting-ip"] ?? req.ip))}`;
  const limit = pro ? (PRO_DAILY[kind] ?? DAILY[kind].account) : signedIn ? DAILY[kind].account : DAILY[kind].guest;
  const scopes = [own];
  // Whether the free accounts' shared allowance for this is gone: a guest is then not told that signing in helps.
  const freeAccountsFull = ALL_FREE_ACCOUNTS[kind] !== undefined && countFor(day, `${kind}:accounts`) >= ALL_FREE_ACCOUNTS[kind];
  // What a refusal can truthfully offer: only a signed-in free account is told anything about Pro.
  const toPro = signedIn && !pro && billingConfigured() ? wayToPro(signedIn) : "closed";

  if (countFor(day, own) >= limit) {
    let next = `You can ${AGAIN[kind]} ${untilReset(now)}.`;
    if (kind === "course" && toPro === "open") {
      next = `Pro writes up to ${PRO_DAILY.course} a day: upgrade in Settings, or write more ${untilReset(now)}.`;
    } else if (kind === "course" && toPro === "paused") {
      next = `Your Pro is paused: see Plan in Settings to turn it back on, or write more ${untilReset(now)}.`;
    } else if (!signedIn && kind !== "guest" && !freeAccountsFull) {
      next =
        kind === "course" && billingConfigured()
          ? `Sign in with Google for ${DAILY.course.account} a day, or write more ${untilReset(now)}.`
          : `Sign in with Google for a larger allowance, or ${AGAIN[kind]} ${untilReset(now)}.`;
    }
    throw new LimitReached(`You've used ${WHAT[kind]}. ${next}`);
  }

  if (!signedIn) {
    const pool = `${kind}:guests`;
    if (countFor(day, pool) >= DAILY[kind].allGuests) {
      throw new LimitReached(
        kind === "guest"
          ? `Guest access is full for today. Sign in with Google to keep going.`
          : freeAccountsFull
            ? `Guests and free accounts have used ${WHAT[kind]}. You can try again ${untilReset(now)}.`
            : `Guests have used today's allowance. Sign in with Google to keep going: your account gets its own.`,
      );
    }
    scopes.push(pool);
  } else if (!pro && ALL_FREE_ACCOUNTS[kind] !== undefined) {
    // The person may have used nothing: say whose allowance ran out, and that it was not theirs alone.
    if (freeAccountsFull) {
      const next = {
        open: `Pro isn't part of that limit: upgrade in Settings, or try again ${untilReset(now)}.`,
        paused: `Pro isn't part of that limit, and yours is paused: see Plan in Settings to turn it back on, or try again ${untilReset(now)}.`,
        closed: `You can try again ${untilReset(now)}.`,
      }[toPro];
      throw new LimitReached(`Free accounts together have used ${WHAT[kind]}. ${next}`);
    }
    scopes.push(`${kind}:accounts`);
  }

  forgetEarlierDays(day);
  for (const scope of scopes) {
    db.insert(usage)
      .values({ day, scope, count: 1 })
      .onConflictDoUpdate({ target: [usage.day, usage.scope], set: { count: sql`${usage.count} + 1` } })
      .run();
  }
}
