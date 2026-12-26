import { test } from "node:test";
import assert from "node:assert/strict";
import { freeAccountsFull, guestsFull, ownLimit, untilReset, type Asker } from "../shared/refusals.ts";

// Seven and a half hours before the allowances start again.
const now = new Date("2026-12-26T16:30:00Z");

const free: Asker = { signedIn: true, toPro: "open", google: true, freeAccountsFull: false };
const paused: Asker = { ...free, toPro: "paused" };
/** Pro already, or an account with no email, or billing not set up. */
const noOffer: Asker = { ...free, toPro: "closed" };
const guest: Asker = { signedIn: false, toPro: "closed", google: true, freeAccountsFull: false };

test("the time left is said in hours, then minutes", () => {
  assert.equal(untilReset(now), "in 8 hours");
  assert.equal(untilReset(new Date("2026-12-26T23:20:00Z")), "in 40 minutes");
  assert.equal(untilReset(new Date("2026-12-26T23:59:30Z")), "in 1 minute");
});

test("own limit: what ran out, when it returns, then Pro, with a way to Plan", () => {
  assert.deepEqual(ownLimit("course", free, now), {
    message: "You've used all of today's courses. You can write more in 8 hours. Pro writes up to 5 a day: see Plan in Settings.",
    action: "plan",
  });
  assert.deepEqual(ownLimit("module", free, now), {
    message:
      "You've used all of today's module rewrites. You can rewrite more in 8 hours. Pro rewrites up to 40 a day: see Plan in Settings.",
    action: "plan",
  });
  assert.deepEqual(ownLimit("quick", free, now), {
    message:
      "You've used all of today's AI answers. You can ask more in 8 hours. Pro gives up to 200 AI answers a day: see Plan in Settings.",
    action: "plan",
  });
});

test("own limit, paused Pro: the time first, then the email", () => {
  assert.deepEqual(ownLimit("course", paused, now), {
    message:
      "You've used all of today's courses. You can write more in 8 hours. Your Pro is paused. To turn it back on, email us: the address is under Plan in Settings.",
    action: "plan",
  });
});

test("own limit with nothing to offer carries no action", () => {
  assert.deepEqual(ownLimit("course", noOffer, now), {
    message: "You've used all of today's courses. You can write more in 8 hours.",
  });
  // Saving never offers Pro: the same allowance covers opening checkout.
  assert.deepEqual(ownLimit("write", free, now), {
    message: "You've used everything you can save today. You can save more in 8 hours.",
  });
  assert.equal(ownLimit("write", paused, now).action, undefined);
});

test("own limit, guest: signing in is offered only where it helps", () => {
  assert.deepEqual(ownLimit("course", guest, now), {
    message: "You've used all of today's courses. You can write more in 8 hours. Sign in with Google for 3 a day.",
    action: "signin",
  });
  assert.deepEqual(ownLimit("quick", guest, now), {
    message: "You've used all of today's AI answers. You can ask more in 8 hours. Sign in with Google for a larger allowance.",
    action: "signin",
  });
  assert.equal(ownLimit("course", { ...guest, google: false }, now).action, undefined);
  assert.equal(ownLimit("course", { ...guest, freeAccountsFull: true }, now).action, undefined);
  assert.equal(ownLimit("guest", guest, now).action, undefined);
});

test("all guests together", () => {
  assert.deepEqual(guestsFull("course", guest, now), {
    message:
      "Guests have used today's allowance. You can try again in 8 hours. Sign in with Google to keep going now: your account gets its own.",
    action: "signin",
  });
  assert.deepEqual(guestsFull("course", { ...guest, google: false }, now), {
    message: "Guests have used today's allowance. You can try again in 8 hours.",
  });
  assert.deepEqual(guestsFull("course", { ...guest, freeAccountsFull: true }, now), {
    message: "Guests and free accounts have used all of today's courses. You can try again in 8 hours.",
  });
  assert.deepEqual(guestsFull("guest", guest, now), {
    message: "Guest access is full for today. Sign in with Google to keep going.",
  });
});

test("all free accounts together", () => {
  assert.deepEqual(freeAccountsFull("course", "open", now), {
    message:
      "Free accounts together have used all of today's courses. You can try again in 8 hours. Pro isn't part of that limit: see Plan in Settings.",
    action: "plan",
  });
  assert.deepEqual(freeAccountsFull("course", "paused", now), {
    message:
      "Free accounts together have used all of today's courses. You can try again in 8 hours. Pro isn't part of that limit, and yours is paused. To turn it back on, email us: the address is under Plan in Settings.",
    action: "plan",
  });
  assert.deepEqual(freeAccountsFull("course", "closed", now), {
    message: "Free accounts together have used all of today's courses. You can try again in 8 hours.",
  });
});
