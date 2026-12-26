import { useEffect, type ReactNode } from "react";
import { Link } from "wouter";
import { Logo } from "@/components/Logo";

const UPDATED = "18 December 2026";

function Page({ title, updated = UPDATED, children }: { title: string; updated?: string; children: ReactNode }) {
  useEffect(() => {
    const previous = document.title;
    document.title = `${title} · 1Lab`;
    return () => {
      document.title = previous;
    };
  }, [title]);
  return (
    <div className="min-h-screen bg-background">
      <header className="page-shell flex items-center justify-between py-5">
        <Link href="/" aria-label="1Lab home">
          <Logo />
        </Link>
      </header>
      <main className="mx-auto max-w-2xl page-gutter pb-20 pt-6">
        <h1 className="text-[1.5rem] font-medium tracking-[-0.01em]">{title}</h1>
        <p className="mt-1 text-sm text-muted-foreground">Last updated {updated}</p>
        <div className="mt-8 space-y-6 text-[1rem] leading-relaxed [&_h2]:mt-10 [&_h2]:text-base [&_h2]:font-semibold [&_li]:ml-5 [&_li]:list-disc [&_a]:underline [&_a]:underline-offset-4">
          {children}
        </div>
        <p className="mt-12 text-sm text-muted-foreground">
          <Link href="/privacy">Privacy</Link> · <Link href="/terms">Terms</Link> · <Link href="/refunds">Refunds</Link> · <Link href="/pricing">Pricing</Link> ·{" "}
          <a href="mailto:1lab-support@googlegroups.com">Contact</a> · <Link href="/">1Lab</Link>
        </p>
      </main>
    </div>
  );
}

export function Privacy() {
  return (
    <Page title="Privacy" updated="26 December 2026">
      <p>
        1Lab writes courses on topics you choose. This page says what it keeps about you, why, and how to get it or delete it.
      </p>

      <h2>What 1Lab keeps</h2>
      <ul>
        <li>
          <strong>If you sign in with Google:</strong> your name, email address and profile picture, and an ID Google gives 1Lab for
          your account. 1Lab asks Google for nothing else: not your contacts, files, mail or calendar.
        </li>
        <li>
          <strong>What you make here:</strong> the topics you ask for, the courses written for you, your progress, quiz answers,
          notes, flashcards, bookmarks, goals, files you upload and conversations with the course assistant.
        </li>
        <li>
          <strong>A sign-in cookie</strong> that keeps you signed in for up to 30 days. 1Lab sets no advertising or tracking
          cookies and adds no analytics script to its pages.
        </li>
        <li>
          <strong>Counts of use per day</strong>, to keep the free service within its limits. If you sign in, they are kept
          under a code made from the ID Google gives 1Lab; for guests, under your network address, or only the first half of it
          if it is the newer, longer kind (IPv6). They are deleted the next day.
        </li>
        <li>
          <strong>Request logs:</strong> Cloudflare, which hosts 1Lab, keeps logs of requests, with their network addresses,
          for about a week. The person who runs 1Lab can see how many requests came from each network address, with its city,
          internet provider and the kind of browser and device used, and keeps the counts for 90 days.
        </li>
        <li>
          <strong>If you subscribe to Pro:</strong> the state of your subscription (whether it is active, when it renews or ends)
          and an ID for you at Paddle. 1Lab never sees or stores your card details.
        </li>
      </ul>

      <h2>Who else handles it</h2>
      <ul>
        <li>
          <strong>Anthropic</strong> writes the courses and answers the assistant. Your topic, the course text, files you upload and what you ask
          the assistant are sent to Anthropic's API to do that. Your name and email are not.
        </li>
        <li>
          <strong>Cloudflare</strong> hosts 1Lab and stores its database.
        </li>
        <li>
          <strong>Google</strong> handles signing in, and serves the fonts the site uses.
        </li>
        <li>
          <strong>Paddle</strong> sells Pro and takes its payments, as the seller of record. If you subscribe, your name,
          email, country and payment details go to Paddle, which handles them under its own privacy policy.
        </li>
      </ul>
      <p>1Lab does not sell your data or share it with anyone else.</p>

      <h2>Guests</h2>
      <p>
        If you start without signing in, your workspace is deleted 30 days after it was opened, with everything in it. Signing in
        with Google before then keeps it.
      </p>

      <h2>Your copy, and deleting it</h2>
      <p>
        In Settings you can download everything in your account as one file, sign out of every device, and delete your
        account. Deleting removes your account and everything in it from the database straight away, and cancels a Pro
        subscription first. One thing stays in the database: the count of what you used today, so that signing in again does
        not reset the day's allowance. It is kept without your name or email, under a code made from the ID Google gives
        1Lab or, for what you used as a guest, under the same network address. It is deleted the next day. The request logs
        and the counts by network address described above are kept for the times given there. Cloudflare keeps a history
        of the database, so what is deleted can still be recovered there for up to 30 days. Paddle keeps its own payment
        records, as the law requires.
      </p>

      <h2>Contact</h2>
      <p>
        Questions or requests go to{" "}
        <a href="mailto:1lab-support@googlegroups.com" className="whitespace-nowrap">
          1lab-support@googlegroups.com
        </a>
        .
      </p>
    </Page>
  );
}

export function Terms() {
  return (
    <Page title="Terms" updated="26 December 2026">
      <p>1Lab is run by Abdou Ghanim. By using 1Lab you agree to these terms.</p>

      <h2>What 1Lab is</h2>
      <p>
        1Lab uses AI to write courses on topics you choose. The courses are generated and checked automatically, but they can
        still be wrong or incomplete. Don't rely on them for medical, legal, financial or safety decisions, and check anything
        important against the sources each course lists.
      </p>

      <h2>Your account</h2>
      <ul>
        <li>You are responsible for what happens under your account.</li>
        <li>You keep the rights to what you write in 1Lab, such as notes. You may use the courses written for you as you like.</li>
        <li>You can delete your account at any time in Settings.</li>
      </ul>

      <h2>Fair use</h2>
      <ul>
        <li>Don't use 1Lab to produce content that is illegal or meant to harm people.</li>
        <li>Don't try to get around its daily limits, overload it, or reach other people's data.</li>
      </ul>
      <p>Accounts that break these rules may be suspended or deleted.</p>

      <h2>Pro</h2>
      <ul>
        <li>
          Pro is a subscription sold by Paddle, our reseller, which is the seller of record for your order and handles
          billing, tax and refund requests. Its price, with any tax, is shown before you pay, and it renews each period until
          you cancel.
        </li>
        <li>
          You can cancel at any time in Settings, under Plan. Pro then stays on until the end of the period you paid for, and
          you aren't charged again.
        </li>
        <li>
          You can get a full refund within 14 days of a payment. See <Link href="/refunds">Refunds</Link>.
        </li>
        <li>If a payment fails, Pro stays on for a short time while the card is retried, then the account returns to Free.</li>
        <li>Your courses stay yours whichever plan you are on.</li>
      </ul>

      <h2>The service</h2>
      <p>
        1Lab is offered as it is, without guarantees. It may change, have outages or stop. If a price changes, you'll be told
        before it applies to you.
      </p>

      <h2>Changes and contact</h2>
      <p>
        If these terms change, the date above changes with them. Questions go to{" "}
        <a href="mailto:1lab-support@googlegroups.com" className="whitespace-nowrap">
          1lab-support@googlegroups.com
        </a>
        .
      </p>
    </Page>
  );
}

export function Refunds() {
  return (
    <Page title="Refunds">
      <p>
        Pro costs $8 a month, plus any tax where you live. Paddle, our reseller, sells it and handles the payment, so refunds
        go through Paddle.
      </p>

      <h2>Within 14 days</h2>
      <p>
        If you ask within 14 days of a payment, you get that payment back in full, whatever the reason. It returns to the card
        or account you paid with, usually within 5 to 10 working days.
      </p>

      <h2>How to ask</h2>
      <ul>
        <li>
          Find the receipt Paddle emailed you and use its link, or go to <a href="https://paddle.net">paddle.net</a> and look up
          your order.
        </li>
        <li>
          Or write to{" "}
          <a href="mailto:1lab-support@googlegroups.com" className="whitespace-nowrap">
            1lab-support@googlegroups.com
          </a>{" "}
          with the email you paid with, and we'll pass it on.
        </li>
      </ul>

      <h2>After 14 days</h2>
      <p>
        Payments older than 14 days aren't refunded, but you can cancel any time in Settings, under Plan. Pro stays on until the
        end of the period you paid for and you aren't charged again. This doesn't limit any right to a refund that the law where
        you live gives you.
      </p>
    </Page>
  );
}

export function Pricing() {
  return (
    <Page title="Pricing" updated="26 December 2026">
      <h2>Free</h2>
      <ul>
        <li>$0</li>
        <li>Up to 3 courses a day. All free accounts share a daily total, so on a busy day it can run out sooner</li>
        <li>Sign in with Google. As a guest, without signing in, you can write 1 course a day</li>
      </ul>

      <h2>Pro</h2>
      <ul>
        <li>$8 a month, plus any tax where you live</li>
        <li>Up to 5 courses a day, plus more module rewrites and AI answers</li>
        <li>Renews monthly. Cancel any time in Settings, under Plan</li>
        <li>
          Full refund within 14 days of a payment. See <Link href="/refunds">Refunds</Link>
        </li>
      </ul>

      <p>
        Pro is sold by Paddle, our reseller and seller of record. To upgrade, sign in and open Settings.
      </p>
    </Page>
  );
}
