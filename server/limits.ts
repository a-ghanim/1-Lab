import { createHash } from "node:crypto";
import type { Request } from "express";
import { asc, eq, sql } from "drizzle-orm";
import { authIdentities, usage, users } from "@shared/schema";
import {
  DAILY,
  PRO_DAILY,
  freeAccountsFull,
  guestsFull,
  ownLimit,
  type Allowance,
  type Refusal,
  type RefusalAction,
} from "@shared/refusals";
import { db } from "./db";
import { googleConfigured } from "./auth/oidcAuth";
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
 * The numbers and the words for a refusal are in shared/refusals.ts.
 */

// All free accounts together, a day. Only what calls a model: saving is never pooled, so one
// person cannot stop everybody else's notes. A course costs about $0.15, so this is about $9 a day.
const ALL_FREE_ACCOUNTS: Partial<Record<Allowance, number>> = {
  course: 60,
  module: 150,
  quick: 1500,
};

export type { Allowance };

export class LimitReached extends Error {
  status = 429;

  constructor(
    message: string,
    /** What the person can do besides waiting, for the client to offer. */
    readonly action?: RefusalAction,
  ) {
    super(message);
  }
}

const refuse = ({ message, action }: Refusal) => new LimitReached(message, action);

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
  const accountsFull = ALL_FREE_ACCOUNTS[kind] !== undefined && countFor(day, `${kind}:accounts`) >= ALL_FREE_ACCOUNTS[kind];
  // What a refusal can truthfully offer: only a signed-in free account is told anything about Pro.
  const toPro = signedIn && !pro && billingConfigured() ? wayToPro(signedIn) : "closed";
  const asker = { signedIn: !!signedIn, toPro, google: googleConfigured(), freeAccountsFull: accountsFull };

  if (countFor(day, own) >= limit) throw refuse(ownLimit(kind, asker, now));

  if (!signedIn) {
    const pool = `${kind}:guests`;
    if (countFor(day, pool) >= DAILY[kind].allGuests) throw refuse(guestsFull(kind, asker, now));
    scopes.push(pool);
  } else if (!pro && ALL_FREE_ACCOUNTS[kind] !== undefined) {
    if (accountsFull) throw refuse(freeAccountsFull(kind, toPro, now));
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
