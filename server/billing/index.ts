import express, { type Express, type Request, type Response } from "express";
import Stripe from "stripe";
import { eq } from "drizzle-orm";
import { users } from "@shared/models/auth";
import { stripeEvents, subscriptions } from "@shared/models/billing";
import { db } from "../db";
import { isAuthenticated, type SessionUser } from "../auth/oidcAuth";

/**
 * Payments, through Stripe's own pages: Checkout to subscribe and the customer portal to change
 * card, cancel or see invoices. No card details ever reach 1Lab.
 *
 * Only the webhook changes what someone pays for: it asks Stripe for the subscription's current
 * state and writes users.plan from it. The success redirect never grants anything.
 *
 * Needs STRIPE_SECRET_KEY, STRIPE_WEBHOOK_SECRET and STRIPE_PRICE_ID. Without them, billing is
 * simply not offered.
 */

export const PAID_PLAN = "pro";
// Statuses that keep the paid plan. past_due keeps it while Stripe retries the card.
const PAYING = new Set<Stripe.Subscription.Status>(["active", "trialing", "past_due"]);
// Statuses Stripe can still charge, so they are cancelled when the account is deleted.
const LIVE = ["active", "trialing", "past_due", "unpaid", "incomplete", "paused"];

export const billingConfigured = () =>
  !!process.env.STRIPE_SECRET_KEY && !!process.env.STRIPE_WEBHOOK_SECRET && !!process.env.STRIPE_PRICE_ID;

let client: Stripe | undefined;
function stripe() {
  // STRIPE_API_URL points at a stand-in for Stripe's API in local tests; production leaves it unset.
  const api = process.env.STRIPE_API_URL ? new URL(process.env.STRIPE_API_URL) : null;
  client ??= new Stripe(process.env.STRIPE_SECRET_KEY!, {
    // Workers have fetch, not Node's http module.
    httpClient: Stripe.createFetchHttpClient(),
    ...(api && { host: api.hostname, port: Number(api.port), protocol: api.protocol.replace(":", "") as "http" | "https" }),
  });
  return client;
}
const crypto = Stripe.createSubtleCryptoProvider();

const userId = (req: Request) => (req.user as SessionUser).claims.sub;
const origin = (req: Request) => process.env.APP_ORIGIN || `${req.protocol}://${req.get("host")}`;

/** The price shown in the app, read from Stripe once and kept. */
let priceCache: { amount: number; currency: string; interval: string } | null = null;
async function price() {
  if (priceCache) return priceCache;
  const p = await stripe().prices.retrieve(process.env.STRIPE_PRICE_ID!);
  priceCache = { amount: p.unit_amount ?? 0, currency: p.currency, interval: p.recurring?.interval ?? "month" };
  return priceCache;
}

/** Writes Stripe's current view of one subscription, then the plan that follows from all of the user's. */
export async function syncSubscription(subscriptionId: string, knownUserId?: string) {
  const sub = await stripe().subscriptions.retrieve(subscriptionId);
  const customerId = typeof sub.customer === "string" ? sub.customer : sub.customer.id;
  const owner =
    knownUserId ??
    sub.metadata?.userId ??
    db.select({ id: users.id }).from(users).where(eq(users.stripeCustomerId, customerId)).get()?.id;
  if (!owner || !db.select({ id: users.id }).from(users).where(eq(users.id, owner)).get()) {
    // The account was deleted, or this customer was never 1Lab's: nothing to grant.
    console.warn("Stripe subscription with no 1Lab user:", sub.id);
    return;
  }
  const item = sub.items.data[0];
  const row = {
    userId: owner,
    status: sub.status,
    priceId: item?.price.id ?? null,
    currentPeriodEnd: item?.current_period_end ? new Date(item.current_period_end * 1000) : null,
    cancelAtPeriodEnd: sub.cancel_at_period_end || !!sub.cancel_at,
    updatedAt: new Date(),
  };
  db.transaction((tx) => {
    tx.insert(subscriptions).values({ id: sub.id, ...row }).onConflictDoUpdate({ target: subscriptions.id, set: row }).run();
    const all = tx.select({ status: subscriptions.status }).from(subscriptions).where(eq(subscriptions.userId, owner)).all();
    const paying = all.some((s) => PAYING.has(s.status as Stripe.Subscription.Status));
    tx.update(users)
      .set({ plan: paying ? PAID_PLAN : "free", stripeCustomerId: customerId, updatedAt: new Date() })
      .where(eq(users.id, owner))
      .run();
  });
}

/** Stops every subscription Stripe could still charge, before an account is deleted. Throws if Stripe can't be reached. */
export async function cancelSubscriptionsFor(id: string) {
  const rows = db.select().from(subscriptions).where(eq(subscriptions.userId, id)).all();
  for (const s of rows) {
    if (!LIVE.includes(s.status)) continue;
    if (!billingConfigured()) throw new Error("Billing is not configured, so a live subscription can't be cancelled.");
    await stripe().subscriptions.cancel(s.id);
  }
}

/** The webhook. Registered before express.json, because the signature covers the exact bytes. */
export function registerBillingWebhook(app: Express) {
  app.post("/api/billing/webhook", express.raw({ type: "*/*", limit: "1mb" }), async (req: Request, res: Response) => {
    if (!billingConfigured()) return res.status(503).json({ error: "Billing is not configured." });
    let event: Stripe.Event;
    try {
      event = await stripe().webhooks.constructEventAsync(
        req.body as Buffer,
        req.get("stripe-signature") ?? "",
        process.env.STRIPE_WEBHOOK_SECRET!,
        undefined,
        crypto,
      );
    } catch {
      return res.status(400).json({ error: "Bad signature" });
    }

    if (db.select().from(stripeEvents).where(eq(stripeEvents.id, event.id)).get()) return res.json({ received: true });

    try {
      switch (event.type) {
        case "checkout.session.completed": {
          const session = event.data.object;
          if (session.mode === "subscription" && session.subscription) {
            const subId = typeof session.subscription === "string" ? session.subscription : session.subscription.id;
            await syncSubscription(subId, session.client_reference_id ?? undefined);
          }
          break;
        }
        case "customer.subscription.created":
        case "customer.subscription.updated":
        case "customer.subscription.deleted":
        case "customer.subscription.paused":
        case "customer.subscription.resumed":
          await syncSubscription(event.data.object.id);
          break;
        default:
          break;
      }
      db.insert(stripeEvents).values({ id: event.id }).onConflictDoNothing().run();
      res.json({ received: true });
    } catch (error) {
      // Stripe retries a failed delivery, so a passing outage loses nothing.
      console.error("Stripe webhook failed:", event.type, error);
      res.status(500).json({ error: "Webhook handling failed" });
    }
  });
}

export function registerBillingRoutes(app: Express) {
  // What the account pays for, and what it could. `available` is false until Stripe is set up.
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
        console.error("Couldn't read the Stripe price:", error);
      }
    }
    res.json({
      plan: user.plan,
      available: !!offer,
      price: offer,
      subscription: sub
        ? { status: sub.status, currentPeriodEnd: sub.currentPeriodEnd, cancelAtPeriodEnd: sub.cancelAtPeriodEnd }
        : null,
    });
  });

  // Opens Stripe Checkout for the paid plan. Guests can't subscribe: their workspace is deleted after 30 days.
  app.post("/api/billing/checkout", isAuthenticated, async (req, res) => {
    if (!billingConfigured()) return res.status(503).json({ error: "Payments aren't open yet." });
    const user = db.select().from(users).where(eq(users.id, userId(req))).get();
    if (!user) return res.status(401).json({ error: "Unauthorized" });
    if (user.isGuest) return res.status(403).json({ error: "Sign in with Google before upgrading." });
    if (user.plan === PAID_PLAN) return res.status(409).json({ error: "You already have Pro." });
    try {
      let customer = user.stripeCustomerId;
      if (!customer) {
        const created = await stripe().customers.create(
          {
            email: user.email ?? undefined,
            name: [user.firstName, user.lastName].filter(Boolean).join(" ") || undefined,
            metadata: { userId: user.id },
          },
          // One customer per user, even if the button is pressed twice.
          { idempotencyKey: `customer-${user.id}` },
        );
        customer = created.id;
        db.update(users).set({ stripeCustomerId: customer }).where(eq(users.id, user.id)).run();
      }
      const session = await stripe().checkout.sessions.create({
        mode: "subscription",
        customer,
        client_reference_id: user.id,
        line_items: [{ price: process.env.STRIPE_PRICE_ID!, quantity: 1 }],
        subscription_data: { metadata: { userId: user.id } },
        allow_promotion_codes: true,
        success_url: `${origin(req)}/settings?billing=success`,
        cancel_url: `${origin(req)}/settings?billing=cancelled`,
      });
      res.json({ url: session.url });
    } catch (error) {
      console.error("Checkout failed:", error);
      res.status(502).json({ error: "Couldn't open checkout. Try again." });
    }
  });

  // Stripe's own page to change card, cancel, or download invoices.
  app.post("/api/billing/portal", isAuthenticated, async (req, res) => {
    if (!billingConfigured()) return res.status(503).json({ error: "Payments aren't open yet." });
    const user = db.select().from(users).where(eq(users.id, userId(req))).get();
    if (!user?.stripeCustomerId) return res.status(404).json({ error: "There's no billing for this account yet." });
    try {
      const session = await stripe().billingPortal.sessions.create({
        customer: user.stripeCustomerId,
        return_url: `${origin(req)}/settings`,
      });
      res.json({ url: session.url });
    } catch (error) {
      console.error("Billing portal failed:", error);
      res.status(502).json({ error: "Couldn't open billing. Try again." });
    }
  });
}
