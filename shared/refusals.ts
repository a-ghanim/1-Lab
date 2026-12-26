/**
 * The daily allowances and the words for a refusal: what ran out, when it returns, then what this person can do
 * about it. No imports, so the sentences can be tested without a database.
 */
export const SUPPORT = "1lab-support@googlegroups.com";

export const DAILY = {
  course: { account: 3, guest: 1, allGuests: 20 },
  module: { account: 6, guest: 2, allGuests: 30 },
  quick: { account: 25, guest: 10, allGuests: 100 },
  guest: { account: 30, guest: 30, allGuests: 300 },
  write: { account: 400, guest: 200, allGuests: 5000 },
} as const;

export type Allowance = keyof typeof DAILY;

// What Pro pays for: a larger allowance.
export const PRO_DAILY: Partial<Record<Allowance, number>> = {
  course: 5,
  module: 40,
  quick: 200,
  write: 2000,
};

/** The one thing a refusal can offer besides waiting: the Plan part of Settings, or signing in with Google. */
export type RefusalAction = "plan" | "signin";

export interface Refusal {
  message: string;
  action?: RefusalAction;
}

export interface Asker {
  signedIn: boolean;
  /** For a signed-in free account, what stands between it and Pro. "closed" for everybody else. */
  toPro: "open" | "paused" | "closed";
  /** Whether "Sign in with Google" is set up on this server. */
  google: boolean;
  /** Whether the free accounts' shared total for this is gone, so that signing in would not help. */
  freeAccountsFull: boolean;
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

// Saving is left out: the write allowance also covers opening checkout, so Plan can't be promised from it.
const PRO_MORE: Partial<Record<Allowance, string>> = {
  course: `Pro writes up to ${PRO_DAILY.course} a day: see Plan in Settings.`,
  module: `Pro rewrites up to ${PRO_DAILY.module} a day: see Plan in Settings.`,
  quick: `Pro gives up to ${PRO_DAILY.quick} AI answers a day: see Plan in Settings.`,
};

// Settings can't turn a paused subscription back on, so this sends the person to the address there.
const TURN_BACK_ON = "To turn it back on, email us: the address is under Plan in Settings.";

/** "in 5 hours" or "in 40 minutes": allowances start again at midnight UTC. */
export function untilReset(now: Date): string {
  const next = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() + 1);
  const minutes = Math.ceil((next - now.getTime()) / 60_000);
  if (minutes < 60) return `in ${minutes} minute${minutes === 1 ? "" : "s"}`;
  const hours = Math.ceil(minutes / 60);
  return `in ${hours} hour${hours === 1 ? "" : "s"}`;
}

/** The visitor's own allowance is used up. */
export function ownLimit(kind: Allowance, who: Asker, now: Date): Refusal {
  const base = `You've used ${WHAT[kind]}. You can ${AGAIN[kind]} ${untilReset(now)}.`;
  if (PRO_MORE[kind] && who.toPro === "open") return { message: `${base} ${PRO_MORE[kind]}`, action: "plan" };
  if (PRO_MORE[kind] && who.toPro === "paused") {
    return { message: `${base} Your Pro is paused. ${TURN_BACK_ON}`, action: "plan" };
  }
  if (!who.signedIn && kind !== "guest" && who.google && !who.freeAccountsFull) {
    const more = kind === "course" ? `${DAILY.course.account} a day` : "a larger allowance";
    return { message: `${base} Sign in with Google for ${more}.`, action: "signin" };
  }
  return { message: base };
}

/** A guest still has some of their own, but all guests together have used the day's total. */
export function guestsFull(kind: Allowance, who: Pick<Asker, "google" | "freeAccountsFull">, now: Date): Refusal {
  const again = `You can try again ${untilReset(now)}.`;
  // Said on the page that opens a guest workspace, which is plain text: no button goes with it.
  if (kind === "guest") {
    return {
      message: who.google
        ? "Guest access is full for today. Sign in with Google to keep going."
        : `Guest access is full for today. ${again}`,
    };
  }
  if (who.freeAccountsFull) return { message: `Guests and free accounts have used ${WHAT[kind]}. ${again}` };
  const base = `Guests have used today's allowance. ${again}`;
  if (!who.google) return { message: base };
  return { message: `${base} Sign in with Google to keep going now: your account gets its own.`, action: "signin" };
}

/** All free accounts together have used the day's total. The person may have used nothing themselves. */
export function freeAccountsFull(kind: Allowance, toPro: Asker["toPro"], now: Date): Refusal {
  const base = `Free accounts together have used ${WHAT[kind]}. You can try again ${untilReset(now)}.`;
  if (toPro === "open") return { message: `${base} Pro isn't part of that limit: see Plan in Settings.`, action: "plan" };
  if (toPro === "paused") {
    return { message: `${base} Pro isn't part of that limit, and yours is paused. ${TURN_BACK_ON}`, action: "plan" };
  }
  return { message: base };
}
