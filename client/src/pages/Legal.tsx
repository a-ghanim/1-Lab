import { useEffect, type ReactNode } from "react";
import { Link } from "wouter";
import { Logo } from "@/components/Logo";

const CONTACT = "a.ghanim245@gmail.com";
const UPDATED = "18 December 2026";

function Page({ title, children }: { title: string; children: ReactNode }) {
  useEffect(() => {
    document.title = `${title} · 1Lab`;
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
        <p className="mt-1 text-sm text-muted-foreground">Last updated {UPDATED}</p>
        <div className="mt-8 space-y-6 text-[1rem] leading-relaxed [&_h2]:mt-10 [&_h2]:text-base [&_h2]:font-semibold [&_li]:ml-5 [&_li]:list-disc [&_a]:underline [&_a]:underline-offset-4">
          {children}
        </div>
        <p className="mt-12 text-sm text-muted-foreground">
          <Link href="/privacy">Privacy</Link> · <Link href="/terms">Terms</Link> · <Link href="/">1Lab</Link>
        </p>
      </main>
    </div>
  );
}

export function Privacy() {
  return (
    <Page title="Privacy">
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
          cookies and runs no analytics.
        </li>
        <li>
          <strong>Counts of use per day</strong>, keyed to your account or, for guests, your network address, to keep the free
          service within its limits.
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
      </ul>
      <p>1Lab does not sell your data or share it with anyone else.</p>

      <h2>Guests</h2>
      <p>
        If you start without signing in, your workspace is deleted 30 days after it was opened, with everything in it. Signing in
        with Google before then keeps it.
      </p>

      <h2>Your copy, and deleting it</h2>
      <p>
        In Settings you can download everything 1Lab holds about you as one file, sign out of every device, and delete your
        account. Deleting removes your account and everything in it from the database straight away.
      </p>

      <h2>Contact</h2>
      <p>
        Questions or requests: <a href={`mailto:${CONTACT}`}>{CONTACT}</a>.
      </p>
    </Page>
  );
}

export function Terms() {
  return (
    <Page title="Terms">
      <p>By using 1Lab you agree to these terms.</p>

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

      <h2>The service</h2>
      <p>
        1Lab is offered as it is, without guarantees. It may change, have outages or stop. If a paid plan is added, its price and
        terms will be shown before you pay.
      </p>

      <h2>Changes and contact</h2>
      <p>
        If these terms change, the date above changes with them. Questions: <a href={`mailto:${CONTACT}`}>{CONTACT}</a>.
      </p>
    </Page>
  );
}
