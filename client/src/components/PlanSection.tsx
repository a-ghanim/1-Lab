import { useEffect, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Button } from "@/components/ui/button";

export interface Billing {
  plan: string;
  available: boolean;
  price: { amount: number; currency: string; interval: string } | null;
  subscription: { status: string; currentPeriodEnd: string | null; cancelAtPeriodEnd: boolean } | null;
}

const dateFmt = new Intl.DateTimeFormat("en", { day: "numeric", month: "long", year: "numeric" });

export function formatPrice(p: Billing["price"]) {
  if (!p) return "";
  const amount = new Intl.NumberFormat("en", {
    style: "currency",
    currency: p.currency.toUpperCase(),
    minimumFractionDigits: p.amount % 100 ? 2 : 0,
  }).format(p.amount / 100);
  return `${amount} a ${p.interval}`;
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

/** Opens Stripe's checkout or billing page. */
export async function openBilling(kind: "checkout" | "portal") {
  const res = await fetch(`/api/billing/${kind}`, { method: "POST", credentials: "include" });
  const body = await res.json().catch(() => ({}));
  if (!res.ok || !body.url) throw new Error(body.error || "Couldn't open billing. Try again.");
  window.location.href = body.url;
}

/**
 * The plan rows in Settings. `returned` is what Stripe sent the person back with: after a payment
 * the plan changes only when Stripe's webhook arrives, so this waits for it and says so.
 */
export function PlanSection({ returned }: { returned: "success" | "cancelled" | null }) {
  const { data: billing, isLoading } = useBilling();
  const queryClient = useQueryClient();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [waited, setWaited] = useState(0);

  const pro = billing?.plan === "pro";
  const confirming = returned === "success" && !pro && waited < 10;

  // After checkout, ask again every two seconds (for up to 20 s) until the webhook has made it Pro.
  useEffect(() => {
    if (!confirming) return;
    const t = setTimeout(() => {
      setWaited((w) => w + 1);
      queryClient.invalidateQueries({ queryKey: ["/api/billing"] });
      queryClient.invalidateQueries({ queryKey: ["/api/auth/user"] });
    }, 2000);
    return () => clearTimeout(t);
  }, [confirming, waited, queryClient]);

  const go = async (kind: "checkout" | "portal") => {
    setBusy(true);
    setError(null);
    try {
      await openBilling(kind);
    } catch (e) {
      setError((e as Error).message);
      setBusy(false);
    }
  };

  if (isLoading || !billing) return <div className="my-4 h-14 animate-pulse bg-muted" aria-hidden="true" />;

  const sub = billing.subscription;
  const periodEnd = sub?.currentPeriodEnd ? dateFmt.format(new Date(sub.currentPeriodEnd)) : null;
  let detail: string;
  if (pro && sub?.status === "past_due") detail = "Your last payment didn't go through. Update your card to keep Pro.";
  else if (pro && sub?.cancelAtPeriodEnd) detail = periodEnd ? `Ends on ${periodEnd}. You won't be charged again.` : "Ends at the close of this period.";
  else if (pro) detail = `Up to 50 courses a day.${periodEnd ? ` Renews on ${periodEnd}.` : ""}`;
  else detail = "Up to 15 courses a day.";

  return (
    <div className="py-4">
      {returned === "success" && (
        <p role="status" className="mb-4 border border-foreground px-4 py-3 text-sm">
          {pro ? "Thanks. Pro is on." : confirming ? "Payment received. Turning on Pro…" : "Payment received. Pro can take a minute to turn on; reload this page shortly."}
        </p>
      )}
      {returned === "cancelled" && (
        <p role="status" className="mb-4 border border-border px-4 py-3 text-sm">
          Checkout was cancelled, so nothing was charged.
        </p>
      )}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between sm:gap-6">
        <div className="min-w-0">
          <div className="text-sm font-medium">{pro ? "Pro" : "Free"}</div>
          <div className={`mt-0.5 text-sm ${pro && sub?.status === "past_due" ? "text-destructive" : "text-muted-foreground"}`}>{detail}</div>
        </div>
        <div className="flex shrink-0 [&>*]:w-full sm:[&>*]:w-auto">
          {pro ? (
            <Button variant="outline" onClick={() => go("portal")} disabled={busy}>
              {busy ? "Opening…" : sub?.status === "past_due" ? "Update card" : "Manage billing"}
            </Button>
          ) : billing.available ? (
            <Button onClick={() => go("checkout")} disabled={busy}>
              {busy ? "Opening checkout…" : `Upgrade to Pro · ${formatPrice(billing.price)}`}
            </Button>
          ) : (
            <span className="text-sm text-muted-foreground">Pro isn't open yet.</span>
          )}
        </div>
      </div>
      {!pro && billing.available && (
        <p className="mt-2 text-sm text-muted-foreground">Pro writes up to 50 courses a day, and keeps working when the free daily limit is full. Cancel any time.</p>
      )}
      {error && (
        <p role="alert" className="mt-2 text-sm text-destructive">
          {error}
        </p>
      )}
    </div>
  );
}
