import express, { type Express, type Request, type Response } from "express";
import { and, eq } from "drizzle-orm";
import { users } from "@shared/models/auth";
import { billingEvents, subscriptions } from "@shared/models/billing";
import { SUPPORT } from "@shared/refusals";
import { db } from "../db";
import { isAuthenticated, type SessionUser } from "../auth/oidcAuth";

/**
 * Payments through Paddle, which sells Pro as merchant of record: it takes the card, charges and
 * files sales tax and VAT everywhere, and handles refunds and disputes. No card details reach 1Lab.
 *
 * The person pays in Paddle's checkout (Paddle.js, opened on our page for a transaction made here)
 * and manages billing in Paddle's customer portal. Only the webhook changes what someone pays for:
 * it asks Paddle for the subscription's current state and writes users.plan from it.
 *
 * Needs PADDLE_API_KEY and PADDLE_WEBHOOK_SECRET (secrets), and PADDLE_PRICE_ID and
 * PADDLE_CLIENT_TOKEN (public; the token is meant for the browser). PADDLE_ENV is "sandbox" or
 * "production". Without all of them, Pro is simply not offered.
 */

export const PAID_PLAN = "pro";
// Statuses that keep the paid plan. past_due keeps it while Paddle retries the card.
const PAYING = new Set(["active", "trialing", "past_due"]);
// Statuses Paddle can still charge, so they are cancelled when the account is deleted.
const LIVE = new Set(["active", "trialing", "past_due", "paused"]);

const env = () => (process.env.PADDLE_ENV === "production" ? "production" : "sandbox");

export const billingConfigured = () =>
  !!process.env.PADDLE_API_KEY &&
  (!!process.env.PADDLE_WEBHOOK_SECRET || !!process.env.PADDLE_NOTIFICATION_SETTING_ID) &&
  !!process.env.PADDLE_PRICE_ID &&
  !!process.env.PADDLE_CLIENT_TOKEN;

class PaddleError extends Error {
  constructor(
    public status: number,
    public code: string,
    detail: string,
  ) {
    super(`Paddle ${status} ${code}: ${detail}`);
  }
}

/**
 * What stands between a free account and Pro, as checkout sees it: "open" (it can be bought), "paused" (there is a
 * paused subscription to turn back on, so checkout refuses a second one) or "closed" (there's no email to sell to).
 */
export function wayToPro(id: string): "open" | "paused" | "closed" {
  const paused = db
    .select({ id: subscriptions.id })
    .from(subscriptions)
    .where(and(eq(subscriptions.userId, id), eq(subscriptions.status, "paused")))
    .get();
  if (paused) return "paused";
  const user = db.select({ email: users.email, isGuest: users.isGuest }).from(users).where(eq(users.id, id)).get();
  return user?.email && !user.isGuest ? "open" : "closed";
}

/** One call to Paddle's API. PADDLE_API_URL points at a stand-in in local tests only. */
async function paddle<T>(method: string, path: string, body?: unknown): Promise<T> {
  const base =
    process.env.PADDLE_API_URL || (env() === "production" ? "https://api.paddle.com" : "https://sandbox-api.paddle.com");
  const res = await fetch(base + path, {
    method,
    headers: {
      Authorization: `Bearer ${process.env.PADDLE_API_KEY}`,
      "Content-Type": "application/json",
    },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const json = (await res.json().catch(() => ({}))) as { data?: T; error?: { code?: string; detail?: string } };
  if (!res.ok) throw new PaddleError(res.status, json.error?.code ?? "unknown", json.error?.detail ?? res.statusText);
  return json.data as T;
}

interface PaddleSubscription {
  id: string;
  status: string;
  customer_id: string;
  current_billing_period?: { starts_at: string; ends_at: string } | null;
  scheduled_change?: { action: string; effective_at: string } | null;
  items: { price: { id: string } }[];
  custom_data?: { userId?: string } | null;
}

const userId = (req: Request) => (req.user as SessionUser).claims.sub;

/** The price shown in the app, read from Paddle once and kept. */
let priceCache: { amount: number; currency: string; interval: string } | null = null;
async function price() {
  if (priceCache) return priceCache;
  const p = await paddle<{ unit_price: { amount: string; currency_code: string }; billing_cycle?: { interval: string } | null }>(
    "GET",
    `/prices/${process.env.PADDLE_PRICE_ID}`,
  );
  priceCache = {
    amount: Number(p.unit_price.amount),
    currency: p.unit_price.currency_code,
    interval: p.billing_cycle?.interval ?? "month",
  };
  return priceCache;
}

/** Writes Paddle's current view of one subscription, then the plan that follows from all of the user's. */
export async function syncSubscription(subscriptionId: string) {
  const sub = await paddle<PaddleSubscription>("GET", `/subscriptions/${subscriptionId}`);
  const owner =
    sub.custom_data?.userId ??
    db.select({ id: users.id }).from(users).where(eq(users.billingCustomerId, sub.customer_id)).get()?.id;
  if (!owner || !db.select({ id: users.id }).from(users).where(eq(users.id, owner)).get()) {
    // The account was deleted, or this customer was never 1Lab's: nothing to grant.
    console.warn("Paddle subscription with no 1Lab user:", sub.id);
    return;
  }
  const row = {
    userId: owner,
    status: sub.status,
    priceId: sub.items[0]?.price.id ?? null,
    currentPeriodEnd: sub.current_billing_period?.ends_at ? new Date(sub.current_billing_period.ends_at) : null,
    cancelAtPeriodEnd: sub.scheduled_change?.action === "cancel",
    updatedAt: new Date(),
  };
  db.transaction((tx) => {
    tx.insert(subscriptions).values({ id: sub.id, ...row }).onConflictDoUpdate({ target: subscriptions.id, set: row }).run();
    const all = tx.select({ status: subscriptions.status }).from(subscriptions).where(eq(subscriptions.userId, owner)).all();
    tx.update(users)
      .set({
        plan: all.some((s) => PAYING.has(s.status)) ? PAID_PLAN : "free",
        billingCustomerId: sub.customer_id,
        updatedAt: new Date(),
      })
      .where(eq(users.id, owner))
      .run();
  });
}

/** Stops every subscription Paddle could still charge, before an account is deleted. Throws if Paddle can't be reached. */
export async function cancelSubscriptionsFor(id: string) {
  const rows = db.select().from(subscriptions).where(eq(subscriptions.userId, id)).all();
  for (const s of rows) {
    if (!LIVE.has(s.status)) continue;
    if (!billingConfigured()) throw new Error("Billing is not configured, so a live subscription can't be cancelled.");
    await paddle("POST", `/subscriptions/${s.id}/cancel`, { effective_from: "immediately" });
  }
}

/**
 * The webhook's signing secret. With PADDLE_NOTIFICATION_SETTING_ID set, it is read from Paddle with
 * the API key (and kept), so nobody has to copy it by hand; otherwise PADDLE_WEBHOOK_SECRET is used.
 */
let secretCache: string | null = null;
async function webhookSecret() {
  const id = process.env.PADDLE_NOTIFICATION_SETTING_ID;
  if (!id) return process.env.PADDLE_WEBHOOK_SECRET!.trim();
  secretCache ??= (await paddle<{ endpoint_secret_key: string }>("GET", `/notification-settings/${id}`)).endpoint_secret_key;
  return secretCache;
}

/** Checks Paddle-Signature ("ts=…;h1=…"): an HMAC-SHA256 of "ts:body" with the webhook's secret. */
async function signatureValid(raw: string, header: string, secret: string) {
  const parts = Object.fromEntries(header.split(";").map((p) => p.split("=", 2) as [string, string]));
  const ts = Number(parts.ts);
  if (!parts.h1 || !Number.isFinite(ts) || Math.abs(Date.now() / 1000 - ts) > 300) return false;
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const mac = new Uint8Array(await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(`${parts.ts}:${raw}`)));
  const hex = Array.from(mac, (b) => b.toString(16).padStart(2, "0")).join("");
  if (hex.length !== parts.h1.length) return false;
  let diff = 0;
  for (let i = 0; i < hex.length; i++) diff |= hex.charCodeAt(i) ^ parts.h1.charCodeAt(i);
  return diff === 0;
}

/** The webhook. Registered before express.json, because the signature covers the exact bytes. */
export function registerBillingWebhook(app: Express) {
  app.post("/api/billing/webhook", express.raw({ type: "*/*", limit: "1mb" }), async (req: Request, res: Response) => {
    if (!billingConfigured()) return res.status(503).json({ error: "Billing is not configured." });
    const raw = Buffer.isBuffer(req.body) ? req.body.toString("utf8") : "";
    const secret = await webhookSecret();
    const header = req.get("paddle-signature") ?? "";
    if (!(await signatureValid(raw, header, secret))) {
      // Enough to tell a wrong secret from a changed body, without logging either.
      console.warn("Paddle webhook: bad signature", { bodyBytes: raw.length, secretLength: secret.length });
      return res.status(400).json({ error: "Bad signature" });
    }
    let event: { event_id: string; event_type: string; data: { id: string; subscription_id?: string | null } };
    try {
      event = JSON.parse(raw);
    } catch {
      return res.status(400).json({ error: "Bad body" });
    }
    if (db.select().from(billingEvents).where(eq(billingEvents.id, event.event_id)).get()) return res.json({ received: true });

    try {
      if (event.event_type.startsWith("subscription.")) {
        await syncSubscription(event.data.id);
      } else if (event.event_type === "transaction.completed" && event.data.subscription_id) {
        await syncSubscription(event.data.subscription_id);
      }
      db.insert(billingEvents).values({ id: event.event_id }).onConflictDoNothing().run();
      res.json({ received: true });
    } catch (error) {
      // Paddle retries a failed delivery, so a passing outage loses nothing.
      console.error("Paddle webhook failed:", event.event_type, error);
      res.status(500).json({ error: "Webhook handling failed" });
    }
  });
}

/** The user's Paddle customer, made on first checkout. Paddle allows one customer per email. */
async function customerFor(user: typeof users.$inferSelect) {
  if (user.billingCustomerId) return user.billingCustomerId;
  let id: string;
  try {
    const name = [user.firstName, user.lastName].filter(Boolean).join(" ") || undefined;
    id = (await paddle<{ id: string }>("POST", "/customers", { email: user.email, name, custom_data: { userId: user.id } })).id;
  } catch (error) {
    if (!(error instanceof PaddleError) || error.code !== "customer_already_exists") throw error;
    const found = await paddle<{ id: string }[]>("GET", `/customers?email=${encodeURIComponent(user.email!)}`);
    if (!found[0]) throw error;
    id = found[0].id;
  }
  db.update(users).set({ billingCustomerId: id }).where(eq(users.id, user.id)).run();
  return id;
}

export function registerBillingRoutes(app: Express) {
  // What the account pays for, and what it could. `available` is false until Paddle is set up.
  app.get("/api/billing", isAuthenticated, async (req, res) => {
    const user = db.select().from(users).where(eq(users.id, userId(req))).get();
    if (!user) return res.status(401).json({ error: "Unauthorized" });
    const sub = db
      .select()
      .from(subscriptions)
      .where(eq(subscriptions.userId, user.id))
      .all()
      .sort((a, b) => (b.updatedAt?.getTime() ?? 0) - (a.updatedAt?.getTime() ?? 0))[0];
    let offer = null;
    if (billingConfigured()) {
      try {
        offer = await price();
      } catch (error) {
        console.error("Couldn't read the Paddle price:", error);
      }
    }
    res.json({
      plan: user.plan,
      toPro: user.plan === PAID_PLAN ? null : wayToPro(user.id),
      // configured without a price means Paddle didn't answer just now, not that Pro is closed.
      configured: billingConfigured(),
      available: !!offer,
      price: offer,
      checkout: offer ? { clientToken: process.env.PADDLE_CLIENT_TOKEN, environment: env() } : null,
      subscription: sub
        ? { status: sub.status, currentPeriodEnd: sub.currentPeriodEnd, cancelAtPeriodEnd: sub.cancelAtPeriodEnd }
        : null,
    });
  });

  // Makes the transaction Paddle's checkout opens. Guests can't subscribe: their workspace is deleted after 30 days.
  app.post("/api/billing/checkout", isAuthenticated, async (req, res) => {
    if (!billingConfigured()) return res.status(503).json({ error: "Payments aren't open yet." });
    const user = db.select().from(users).where(eq(users.id, userId(req))).get();
    if (!user) return res.status(401).json({ error: "Unauthorized" });
    if (user.isGuest) return res.status(403).json({ error: "Sign in with Google before upgrading." });
    if (!user.email) {
      return res.status(403).json({ error: `Pro needs an account with an email address, and this one has none. Email ${SUPPORT} and we'll help.` });
    }
    if (user.plan === PAID_PLAN) return res.status(409).json({ error: "You already have Pro." });
    try {
      const customer = await customerFor(user);
      // Paddle's webhook can lag the payment by a few seconds; ask Paddle itself before selling Pro twice.
      const open = await paddle<{ id: string; status: string }[]>(
        "GET",
        `/subscriptions?customer_id=${customer}&status=active,trialing,past_due,paused`,
      );
      const paused = open.find((s) => s.status === "paused");
      if (paused) {
        // Settings may not have heard yet: write it down now, so Plan shows the pause when it asks again.
        await syncSubscription(paused.id).catch((error) => console.error("Couldn't record the paused subscription:", error));
        return res.status(409).json({ error: `Your Pro is paused, so checkout didn't open. To turn it back on, email ${SUPPORT}.` });
      }
      if (open.length) {
        return res.status(409).json({ error: "You already have Pro. It can take a minute to show here." });
      }
      const tx = await paddle<{ id: string }>("POST", "/transactions", {
        items: [{ price_id: process.env.PADDLE_PRICE_ID, quantity: 1 }],
        customer_id: customer,
        custom_data: { userId: user.id },
      });
      res.json({ transactionId: tx.id });
    } catch (error) {
      console.error("Checkout failed:", error);
      res.status(502).json({ error: "Couldn't open checkout. Try again." });
    }
  });

  // Paddle's own page to change card, cancel, or download invoices.
  app.post("/api/billing/portal", isAuthenticated, async (req, res) => {
    if (!billingConfigured()) return res.status(503).json({ error: "Payments aren't open yet." });
    const user = db.select().from(users).where(eq(users.id, userId(req))).get();
    if (!user?.billingCustomerId) return res.status(404).json({ error: "There's no billing for this account yet." });
    try {
      const session = await paddle<{ urls: { general: { overview: string } } }>(
        "POST",
        `/customers/${user.billingCustomerId}/portal-sessions`,
        {},
      );
      res.json({ url: session.urls.general.overview });
    } catch (error) {
      console.error("Billing portal failed:", error);
      res.status(502).json({ error: "Couldn't open billing. Try again." });
    }
  });
}
