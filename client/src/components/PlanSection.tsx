import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Link } from "wouter";
import { Button } from "@/components/ui/button";
import { Row } from "@/components/SettingsRow";
import { chatRefusals, dismissRefusal } from "@/lib/refusal-toast";
import { SUPPORT } from "@shared/refusals";

export interface Billing {
  plan: string;
  configured?: boolean;
  available: boolean;
  price: { amount: number; currency: string; interval: string } | null;
  checkout: {
    clientToken: string;
    environment: "sandbox" | "production";
  } | null;
  /** For a free account: whether Pro can be bought, has to be turned back on, or has no email to be sold to. */
  toPro?: "open" | "paused" | "closed" | null;
  subscription: {
    status: string;
    currentPeriodEnd: string | null;
    cancelAtPeriodEnd: boolean;
  } | null;
}

const dateFmt = new Intl.DateTimeFormat("en", {
  day: "numeric",
  month: "long",
  year: "numeric",
});
const FREE_ALLOWANCE =
  "Up to 3 courses a day. All free accounts share a daily total, so on a busy day it can run out sooner.";

function amount(p: NonNullable<Billing["price"]>) {
  return new Intl.NumberFormat("en", {
    style: "currency",
    currency: p.currency.toUpperCase(),
    minimumFractionDigits: p.amount % 100 ? 2 : 0,
  }).format(p.amount / 100);
}

export function formatPrice(p: Billing["price"]) {
  return p ? `${amount(p)} a ${p.interval}` : "";
}

export function useBilling() {
  return useQuery<Billing>({
    queryKey: ["/api/billing"],
    queryFn: async () => {
      const res = await fetch("/api/billing", { credentials: "include" });
      if (!res.ok) throw new Error(String(res.status));
      return res.json();
    },
  });
}

interface PaddleJs {
  Environment: { set(env: string): void };
  Initialize(options: { token: string; eventCallback?: (event: { name?: string }) => void }): void;
  Checkout: {
    open(options: { transactionId: string; settings?: { successUrl?: string } }): void;
  };
}

// What the open checkout reports back: that it was paid, and that it was closed.
const checkoutEvents = { completed: () => {}, closed: () => {} };

// Paddle.js, loaded only when someone opens checkout, and set up once.
let paddleReady: Promise<PaddleJs> | null = null;
function loadPaddle(config: NonNullable<Billing["checkout"]>) {
  paddleReady ??= new Promise<PaddleJs>((resolve, reject) => {
    const script = document.createElement("script");
    script.src = "https://cdn.paddle.com/paddle/v2/paddle.js";
    script.onload = () => {
      const Paddle = (window as unknown as { Paddle: PaddleJs }).Paddle;
      if (config.environment === "sandbox") Paddle.Environment.set("sandbox");
      Paddle.Initialize({
        token: config.clientToken,
        eventCallback: (event) => {
          if (event.name === "checkout.completed") checkoutEvents.completed();
          if (event.name === "checkout.closed") checkoutEvents.closed();
        },
      });
      resolve(Paddle);
    };
    script.onerror = () => {
      paddleReady = null;
      reject(new Error("Couldn't load checkout. Check your connection and try again."));
    };
    document.head.appendChild(script);
  });
  return paddleReady;
}

/** Opens Paddle's checkout over this page, or sends the person to Paddle's billing page. */
export async function openBilling(kind: "checkout" | "portal", config?: Billing["checkout"]) {
  const res = await fetch(`/api/billing/${kind}`, {
    method: "POST",
    credentials: "include",
  });
  const body = await res.json().catch(() => ({}));
  if (!res.ok) throw Object.assign(new Error(body.error || "Couldn't open billing. Try again."), { status: res.status });
  if (kind === "portal") {
    window.location.href = body.url;
    return;
  }
  if (!config || !body.transactionId) throw new Error("Couldn't open checkout. Try again.");
  const Paddle = await loadPaddle(config);
  Paddle.Checkout.open({
    transactionId: body.transactionId,
    settings: {
      successUrl: `${window.location.origin}/settings?billing=success`,
    },
  });
}

// A payment still waiting for Paddle's webhook survives a reload for ten minutes, so the page doesn't
// go back to offering Pro to someone who has just paid for it.
const PENDING_KEY = "1lab-pro-pending";
const PENDING_MS = 10 * 60 * 1000;
function pendingNow() {
  const t = Number(sessionStorage.getItem(PENDING_KEY));
  return !!t && Date.now() - t < PENDING_MS;
}
function markPending() {
  sessionStorage.setItem(PENDING_KEY, String(Date.now()));
}

const link = "underline underline-offset-4 hover:text-foreground";

const supportLink = (
  <a href={`mailto:${SUPPORT}`} className="whitespace-nowrap underline underline-offset-4 hover:text-foreground">
    {SUPPORT}
  </a>
);

/** A sentence from the server, with the address in it made a link. */
function withSupportLink(message: string) {
  const [before, after] = message.split(SUPPORT);
  return after === undefined ? (
    message
  ) : (
    <>
      {before}
      {supportLink}
      {after}
    </>
  );
}

// Focus first, then jump (no smooth scroll: a page that has just loaded has nothing to animate from, and focus would
// cancel it). `above` leaves room for the sticky header and whatever should stay in view over the element.
function bringIntoView(el: HTMLElement, above: number) {
  el.focus({ preventScroll: true });
  const top = el.getBoundingClientRect().top + window.scrollY - above;
  window.scrollTo({ top: Math.max(0, top), behavior: "instant" });
}

/**
 * The Plan group in Settings. `returned` is what Paddle sent the person back with: after a payment
 * the plan changes only when Paddle's webhook arrives, so this waits for it and says so.
 */
export function PlanSection({ returned }: { returned: "success" | "cancelled" | null }) {
  const { data: billing, isLoading, isError, refetch, isFetching } = useBilling();
  const queryClient = useQueryClient();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<{ message: string; status?: number } | null>(null);
  const [closedUnpaid, setClosedUnpaid] = useState(returned === "cancelled");
  const [waited, setWaited] = useState(0);
  const [pending, setPending] = useState(() => {
    if (returned === "success") markPending();
    return pendingNow();
  });
  const actionRef = useRef<HTMLButtonElement>(null);
  const noticeRef = useRef<HTMLParagraphElement>(null);
  const pitchId = useId();

  const pro = billing?.plan === "pro";
  const waiting = pending && !!billing && !pro;
  const confirming = waiting && waited < 10;

  useEffect(() => {
    if (!pro) return;
    sessionStorage.removeItem(PENDING_KEY);
    // A refusal that was waiting was said to a free account.
    dismissRefusal();
    chatRefusals.clear();
  }, [pro]);

  // While waiting, ask again every two seconds (for up to 20 s) until the webhook has made it Pro.
  useEffect(() => {
    if (!confirming) return;
    const t = setTimeout(() => {
      setWaited((w) => w + 1);
      queryClient.invalidateQueries({ queryKey: ["/api/billing"] });
      queryClient.invalidateQueries({ queryKey: ["/api/auth/user"] });
    }, 2000);
    return () => clearTimeout(t);
  }, [confirming, waited, queryClient]);

  // Coming back from Paddle lands at the top of Settings: bring the outcome into view and focus it.
  const announced = useRef(false);
  useEffect(() => {
    if (announced.current || !returned || !billing || !noticeRef.current) return;
    const el = noticeRef.current;
    // After layout settles: the rest of Settings is still rendering in the same tick.
    const t = setTimeout(() => {
      announced.current = true;
      // Leave room for the sticky header and the group's heading above the notice.
      bringIntoView(el, 120);
    }, 100);
    return () => clearTimeout(t);
  }, [returned, billing]);

  // "See Plan" on a refusal lands on the Plan heading, once what is under it has loaded.
  const landed = useRef(false);
  useEffect(() => {
    if (landed.current || returned || isLoading || window.location.hash !== "#settings-plan") return;
    const t = setTimeout(() => {
      const heading = document.getElementById("settings-plan");
      if (!heading) return;
      landed.current = true;
      bringIntoView(heading, 80);
    }, 100);
    return () => clearTimeout(t);
  }, [returned, isLoading]);

  const restoreFocus = () => requestAnimationFrame(() => actionRef.current?.focus());

  const go = async (kind: "checkout" | "portal") => {
    setBusy(true);
    setError(null);
    setClosedUnpaid(false);
    let paid = false;
    checkoutEvents.completed = () => {
      paid = true;
      markPending();
      setWaited(0);
      setPending(true);
    };
    checkoutEvents.closed = () => {
      setBusy(false);
      if (!paid) setClosedUnpaid(true);
      restoreFocus();
    };
    try {
      await openBilling(kind, billing?.checkout);
      // The portal leaves the page; the checkout stays open over it until paid or closed.
    } catch (e) {
      const { message, status } = e as Error & { status?: number };
      setError({ message, status });
      // Checkout may know something the page doesn't yet, such as a paused subscription.
      if (status === 409) queryClient.invalidateQueries({ queryKey: ["/api/billing"] });
      setBusy(false);
      restoreFocus();
    }
  };

  const checkAgain = () => {
    setWaited(0);
    queryClient.invalidateQueries({ queryKey: ["/api/auth/user"] });
    refetch();
  };

  // The outcome of a checkout, above the row. The status element is in the page from the start, so
  // screen readers announce its text when it arrives.
  let notice: ReactNode = null;
  let strong = false;
  if (billing && returned === "success" && pro) {
    notice = "Pro is on. You can write up to 5 courses a day now.";
    strong = true;
  } else if (waiting) {
    notice = confirming
      ? "Payment received. Turning on Pro…"
      : "Payment received. Pro should turn on within a minute. Your receipt is in your email.";
    strong = true;
  } else if (billing && closedUnpaid && !pro) {
    notice = "Checkout closed, so nothing was charged.";
  }
  const noticeEl = (
    <p
      ref={noticeRef}
      role="status"
      tabIndex={-1}
      className={
        notice
          ? `mt-4 border px-4 py-3 text-sm outline-none ${strong ? "border-foreground" : "border-border"}`
          : "sr-only"
      }
    >
      {notice}
    </p>
  );

  let body: ReactNode;
  if (isLoading) {
    body = (
      <div className="min-h-36 py-4" role="status" aria-label="Loading plan">
        <div className="h-4 w-12 animate-pulse-soft bg-muted" />
        <div className="mt-2 h-4 w-48 animate-pulse-soft bg-muted" />
        <div className="mt-3 h-4 w-80 max-w-full animate-pulse-soft bg-muted" />
        <div className="mt-2 h-4 w-64 max-w-full animate-pulse-soft bg-muted" />
      </div>
    );
  } else if (isError || !billing) {
    body = (
      <Row
        label="Plan"
        detail={
          <span role="alert" className="text-destructive">
            Couldn't load your plan.
          </span>
        }
      >
        <Button variant="outline" onClick={() => refetch()} disabled={isFetching}>
          {isFetching ? "Trying…" : "Try again"}
        </Button>
      </Row>
    );
  } else {
    const sub = billing.subscription;
    const periodEnd = sub?.currentPeriodEnd ? dateFmt.format(new Date(sub.currentPeriodEnd)) : null;
    const priceWithTax = billing.price ? `${amount(billing.price)} plus any tax` : null;
    const onPaddle = "on Paddle's site";

    let label: ReactNode = pro ? "Pro" : "Free";
    let detail: ReactNode;
    let action: ReactNode = null;

    if (waiting) {
      label = confirming ? "Pro · Turning on" : "Pro · Not on yet";
      detail = "You're on Free until it turns on.";
      if (!confirming) {
        action = (
          <Button ref={actionRef} variant="outline" onClick={checkAgain} disabled={isFetching}>
            {isFetching ? "Checking…" : "Check again"}
          </Button>
        );
      }
    } else if (pro && sub?.status === "past_due") {
      label = "Pro · Payment failed";
      detail = (
        <span className="text-destructive">
          Your last payment didn't go through. Paddle will retry it for a short time; update your payment method to keep
          Pro.
          {sub.cancelAtPeriodEnd && periodEnd ? ` Pro ends on ${periodEnd} either way.` : ""}
        </span>
      );
      action = (
        <Button ref={actionRef} onClick={() => go("portal")} disabled={busy}>
          {busy ? "Opening Paddle…" : "Update payment method"}
        </Button>
      );
    } else if (pro) {
      const ending = !!sub?.cancelAtPeriodEnd;
      detail = (
        <>
          {ending ? (
            `Pro stays on until ${periodEnd ?? "the end of this period"}. You won't be charged again.`
          ) : periodEnd ? (
            <>
              Renews on {periodEnd}
              {priceWithTax && (
                <>
                  {" "}
                  at <span className="whitespace-nowrap">{priceWithTax}</span>
                </>
              )}
              .<span className="block">Up to 5 courses a day.</span>
            </>
          ) : (
            "Up to 5 courses a day."
          )}
          <span className="mt-1 block">
            {ending
              ? `Invoices are in Manage billing, ${onPaddle}.`
              : `Cancel, change your payment method or get invoices in Manage billing, ${onPaddle}.`}
          </span>
        </>
      );
      action = (
        <Button ref={actionRef} variant="outline" onClick={() => go("portal")} disabled={busy}>
          {busy ? "Opening Paddle…" : "Manage billing"}
        </Button>
      );
    } else if (billing.configured && billing.toPro === "paused") {
      // Checkout refuses a second subscription, and Paddle's billing page can't turn a paused one back on.
      label = "Pro · Paused";
      detail = (
        <>
          To turn Pro back on, email {supportLink}.
          <span className="mt-1 block">Invoices and cancelling are in Manage billing, {onPaddle}.</span>
          <span className="mt-2 block">You're on Free while Pro is paused. {FREE_ALLOWANCE}</span>
        </>
      );
      action = (
        <Button ref={actionRef} variant="outline" onClick={() => go("portal")} disabled={busy}>
          {busy ? "Opening Paddle…" : "Manage billing"}
        </Button>
      );
    } else if (billing.configured && billing.toPro === "closed") {
      detail = (
        <>
          {FREE_ALLOWANCE}
          <span className="mt-2 block">
            Pro needs an account with an email address, and this one has none. Email {supportLink} and we'll help.
          </span>
        </>
      );
    } else if (billing.available && billing.price) {
      detail = (
        <>
          {FREE_ALLOWANCE}
          <span id={pitchId} className="block">
            <span className="mt-2 block">
              Pro writes up to 5 courses a day, with more module rewrites and AI answers.
            </span>
            <span className="mt-2 block">
              {formatPrice(billing.price)} plus any tax. Cancel any time; full refund within 14 days. Paddle takes the
              payment.{" "}
              <span className="whitespace-nowrap">
                <Link href="/pricing" className={link}>
                  Pricing
                </Link>
                {" · "}
                <Link href="/refunds" className={link}>
                  Refunds
                </Link>
              </span>
            </span>
          </span>
        </>
      );
      action = (
        <Button ref={actionRef} onClick={() => go("checkout")} disabled={busy} aria-describedby={pitchId}>
          {busy ? (
            "Opening checkout…"
          ) : (
            <>
              Upgrade to Pro<span aria-hidden="true">·</span>
              <span className="sr-only">,</span>
              {formatPrice(billing.price)}
            </>
          )}
        </Button>
      );
    } else if (billing.configured) {
      detail = `${FREE_ALLOWANCE} Couldn't load Pro's price just now.`;
      action = (
        <Button ref={actionRef} variant="outline" onClick={() => refetch()} disabled={isFetching}>
          {isFetching ? "Trying…" : "Try again"}
        </Button>
      );
    } else {
      detail = `${FREE_ALLOWANCE} Pro isn't open yet.`;
    }

    body = (
      <>
        <Row label={label} detail={detail}>
          {action}
        </Row>
        {/* Once the paused row is showing, it says the same thing in full. */}
        {error && !(error.status === 409 && billing.toPro === "paused") && (
          <p role="alert" className="-mt-1 pb-4 text-sm text-destructive">
            {withSupportLink(error.message)}
            {/* A message that already gives the address is a settled state, not a passing fault. */}
            {!error.message.includes(SUPPORT) && <> If it keeps happening, email {supportLink}.</>}
          </p>
        )}
      </>
    );
  }

  // One child for the Group's divided list, so the notice and error don't get dividers of their own.
  return (
    <div>
      {noticeEl}
      {body}
    </div>
  );
}
