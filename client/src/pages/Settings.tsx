import { useEffect, useRef, useState, type KeyboardEvent, type ReactNode } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useSearch } from "wouter";
import { Layout } from "@/components/Layout";
import { signOut, useAuth, useProviders } from "@/hooks/use-auth";
import { useTheme, type ThemeChoice } from "@/hooks/use-theme";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogTitle } from "@/components/ui/dialog";
import { ContinueWithGoogle } from "@/components/ContinueWithGoogle";
import { PlanSection } from "@/components/PlanSection";
import { useToast } from "@/hooks/use-toast";
import { User } from "lucide-react";

const GUEST_DAYS = 30;
const dateFmt = new Intl.DateTimeFormat("en", { day: "numeric", month: "long", year: "numeric" });

/** One setting: what it is (and its current value) on the left, one action on the right. Stacks on phone. */
function Row({ label, detail, children }: { label: ReactNode; detail?: ReactNode; children?: ReactNode }) {
  return (
    <div className="flex flex-col gap-3 py-4 sm:flex-row sm:items-center sm:justify-between sm:gap-6">
      <div className="min-w-0">
        <div className="text-sm font-medium">{label}</div>
        {detail && <div className="mt-0.5 text-sm text-muted-foreground [overflow-wrap:anywhere]">{detail}</div>}
      </div>
      {children && <div className="flex shrink-0 flex-wrap gap-2 [&>*]:w-full sm:[&>*]:w-auto">{children}</div>}
    </div>
  );
}

function Group({ title, children }: { title: string; children: ReactNode }) {
  const id = `settings-${title.toLowerCase().replace(/\s+/g, "-")}`;
  return (
    <section aria-labelledby={id}>
      <h2 id={id} className="text-base font-semibold">
        {title}
      </h2>
      <div className="mt-2 divide-y divide-border border-y border-border">{children}</div>
    </section>
  );
}

/** "Saving…", then "Saved" for a moment, or the error, in its own line beside or under the button. */
function useSaveState() {
  const [state, setState] = useState<"idle" | "saving" | "saved" | "error">("idle");
  useEffect(() => {
    if (state !== "saved") return;
    const t = setTimeout(() => setState("idle"), 2500);
    return () => clearTimeout(t);
  }, [state]);
  return [state, setState] as const;
}

function SaveStatus({ state }: { state: ReturnType<typeof useSaveState>[0] }) {
  return (
    <p role="status" className="min-h-5 text-sm text-muted-foreground">
      {state === "saved" && "Saved"}
      {state === "error" && <span className="text-destructive">Couldn't save. Try again.</span>}
    </p>
  );
}

const THEMES: { value: ThemeChoice; label: string }[] = [
  { value: "light", label: "Light" },
  { value: "dark", label: "Dark" },
  { value: "system", label: "Match device" },
];

/** A radio group: Tab reaches the chosen option, the arrow keys move between them. */
function ThemePicker() {
  const { choice, setChoice } = useTheme();
  const refs = useRef<(HTMLButtonElement | null)[]>([]);
  const onKeyDown = (e: KeyboardEvent, i: number) => {
    const step = e.key === "ArrowRight" || e.key === "ArrowDown" ? 1 : e.key === "ArrowLeft" || e.key === "ArrowUp" ? -1 : 0;
    if (!step) return;
    e.preventDefault();
    const next = (i + step + THEMES.length) % THEMES.length;
    setChoice(THEMES[next].value);
    refs.current[next]?.focus();
  };
  return (
    <div role="radiogroup" aria-label="Theme" className="inline-flex border border-border">
      {THEMES.map((t, i) => (
        <button
          key={t.value}
          ref={(el) => {
            refs.current[i] = el;
          }}
          role="radio"
          aria-checked={choice === t.value}
          tabIndex={choice === t.value ? 0 : -1}
          onClick={() => setChoice(t.value)}
          onKeyDown={(e) => onKeyDown(e, i)}
          className={`relative min-h-9 flex-1 px-3 text-sm transition-colors focus-visible:z-10 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-foreground sm:flex-none ${
            choice === t.value ? "bg-foreground text-background" : "hover:bg-muted"
          }`}
        >
          {t.label}
        </button>
      ))}
    </div>
  );
}

function NameForm() {
  const { user } = useAuth();
  const queryClient = useQueryClient();
  const [first, setFirst] = useState(user?.firstName ?? "");
  const [last, setLast] = useState(user?.lastName ?? "");
  const [state, setState] = useSaveState();
  const changed = first.trim() !== (user?.firstName ?? "") || last.trim() !== (user?.lastName ?? "");

  const save = async () => {
    setState("saving");
    try {
      const res = await fetch("/api/auth/user", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify({ firstName: first, lastName: last }),
      });
      if (!res.ok) throw new Error();
      await queryClient.invalidateQueries({ queryKey: ["/api/auth/user"] });
      setState("saved");
    } catch {
      setState("error");
    }
  };

  return (
    <form
      className="grid gap-3 py-4"
      onSubmit={(e) => {
        e.preventDefault();
        if (changed) save();
      }}
    >
      <div className="grid gap-3 sm:grid-cols-2">
        <label className="grid gap-1 text-sm">
          <span className="font-medium">First name</span>
          <Input value={first} onChange={(e) => setFirst(e.target.value)} maxLength={80} autoComplete="given-name" className="rounded-none" />
        </label>
        <label className="grid gap-1 text-sm">
          <span className="font-medium">Last name</span>
          <Input value={last} onChange={(e) => setLast(e.target.value)} maxLength={80} autoComplete="family-name" className="rounded-none" />
        </label>
      </div>
      <div className="flex flex-col gap-1 sm:flex-row sm:items-center sm:gap-3">
        <Button type="submit" variant="outline" disabled={!changed || state === "saving"} className="w-full sm:w-auto">
          {state === "saving" ? "Saving…" : "Save name"}
        </Button>
        <SaveStatus state={state} />
      </div>
    </form>
  );
}

type Profile = { level?: string; learningStyle?: string; goals?: string[] | null; weeklyHours?: number | null };

/** What the learner is aiming for, first set during onboarding. One goal per line. */
function LearningForm() {
  const queryClient = useQueryClient();
  const { data: profile, isLoading } = useQuery<Profile | null>({
    queryKey: ["/api/profile"],
    queryFn: async () => {
      const res = await fetch("/api/profile", { credentials: "include" });
      return res.ok ? res.json() : null;
    },
  });
  const savedGoals = (profile?.goals ?? []).join("\n");
  const savedHours = profile?.weeklyHours ?? 5;
  const [goals, setGoals] = useState("");
  const [hours, setHours] = useState(5);
  useEffect(() => {
    setGoals(savedGoals);
    setHours(savedHours);
  }, [savedGoals, savedHours]);
  const [state, setState] = useSaveState();
  const changed = goals.trim() !== savedGoals.trim() || hours !== savedHours;

  const save = async () => {
    setState("saving");
    try {
      const res = await fetch("/api/profile", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        // The server replaces the whole profile, so the fields this form doesn't show go back as they were.
        body: JSON.stringify({
          level: profile?.level,
          learningStyle: profile?.learningStyle,
          goals: goals
            .split("\n")
            .map((g) => g.trim())
            .filter(Boolean),
          weeklyHours: hours,
        }),
      });
      if (!res.ok) throw new Error();
      await queryClient.invalidateQueries({ queryKey: ["/api/profile"] });
      setState("saved");
    } catch {
      setState("error");
    }
  };

  if (isLoading) return <div className="my-4 h-24 animate-pulse bg-muted" aria-hidden="true" />;

  return (
    <form
      className="grid gap-4 py-4"
      onSubmit={(e) => {
        e.preventDefault();
        if (changed) save();
      }}
    >
      <label className="grid gap-1 text-sm">
        <span className="font-medium">Goals</span>
        <span className="text-muted-foreground">One per line. New courses lean toward them.</span>
        <textarea
          value={goals}
          onChange={(e) => setGoals(e.target.value)}
          rows={3}
          maxLength={600}
          className="mt-1 w-full resize-y border border-input bg-transparent px-3 py-2 text-sm focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring"
        />
      </label>
      <label className="grid gap-1 text-sm">
        <span className="font-medium">Time for learning</span>
        <span className="flex items-center gap-2">
          <Input
            type="number"
            min={1}
            max={40}
            value={hours}
            onChange={(e) => setHours(Math.min(40, Math.max(1, Number(e.target.value) || 1)))}
            className="w-20 rounded-none"
          />
          <span className="text-muted-foreground">hours a week</span>
        </span>
      </label>
      <div className="flex flex-col gap-1 sm:flex-row sm:items-center sm:gap-3">
        <Button type="submit" variant="outline" disabled={!changed || state === "saving"} className="w-full sm:w-auto">
          {state === "saving" ? "Saving…" : "Save goals"}
        </Button>
        <SaveStatus state={state} />
      </div>
    </form>
  );
}

function DownloadButton({ label = "Download" }: { label?: string }) {
  const { toast } = useToast();
  const [busy, setBusy] = useState(false);
  const run = async () => {
    setBusy(true);
    try {
      const res = await fetch("/api/auth/export", { credentials: "include" });
      if (!res.ok) throw new Error();
      const blob = await res.blob();
      const a = document.createElement("a");
      a.href = URL.createObjectURL(blob);
      a.download = `1lab-export-${new Date().toISOString().slice(0, 10)}.json`;
      a.click();
      URL.revokeObjectURL(a.href);
    } catch {
      toast({ title: "Couldn't download your data. Try again.", variant: "destructive" });
    } finally {
      setBusy(false);
    }
  };
  return (
    <Button variant="outline" onClick={run} disabled={busy} type="button">
      {busy ? "Preparing…" : label}
    </Button>
  );
}

function DeleteDialog({ open, onOpenChange }: { open: boolean; onOpenChange: (open: boolean) => void }) {
  const { user, isGuest } = useAuth();
  const { data: courses } = useQuery<unknown[]>({
    queryKey: ["/api/courses"],
    queryFn: async () => {
      const res = await fetch("/api/courses", { credentials: "include" });
      return res.ok ? res.json() : [];
    },
    enabled: open,
  });
  const expected = isGuest ? "delete" : (user?.email ?? "delete");
  const [typed, setTyped] = useState("");
  const [state, setState] = useState<"idle" | "deleting" | "error">("idle");
  useEffect(() => {
    if (!open) {
      setTyped("");
      setState("idle");
    }
  }, [open]);
  const count = courses?.length;
  const what = isGuest ? "workspace" : "account";
  const matches = typed.trim().toLowerCase() === expected.toLowerCase();

  const remove = async () => {
    setState("deleting");
    try {
      const res = await fetch("/api/auth/user", {
        method: "DELETE",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify({ confirm: typed }),
      });
      if (!res.ok) throw new Error();
      window.location.href = "/";
    } catch {
      setState("error");
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="rounded-none sm:max-w-md">
        <form
          className="grid gap-4"
          onSubmit={(e) => {
            e.preventDefault();
            if (matches && state !== "deleting") remove();
          }}
        >
          <DialogTitle>Delete this {what}?</DialogTitle>
          <DialogDescription>
            This deletes {count === undefined ? "your courses" : count === 1 ? "your 1 course" : `your ${count} courses`} and
            everything in them: progress, notes, flashcards, bookmarks and certificates. You'll be signed out everywhere. It can't be
            undone.
          </DialogDescription>
          <div className="flex items-center justify-between gap-3 border-y border-border py-3 text-sm">
            <span>Want a copy first?</span>
            <DownloadButton label="Download your data" />
          </div>
          <label className="grid gap-1 text-sm">
            <span>
              Type <span className="font-medium text-foreground [overflow-wrap:anywhere]">{expected}</span> to confirm
            </span>
            <Input value={typed} onChange={(e) => setTyped(e.target.value)} autoComplete="off" spellCheck={false} className="rounded-none" />
          </label>
          {state === "error" && (
            <p role="alert" className="text-sm text-destructive">
              Couldn't delete the {what}. Try again.
            </p>
          )}
          <DialogFooter className="gap-2">
            <Button type="button" variant="ghost" onClick={() => onOpenChange(false)}>
              Keep it
            </Button>
            <Button type="submit" variant="destructive" disabled={!matches || state === "deleting"}>
              {state === "deleting" ? "Deleting…" : `Delete ${what}`}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

function SettingsSkeleton() {
  return (
    <div className="mt-8 space-y-10" aria-busy="true" aria-label="Loading settings">
      {[3, 1, 2].map((rows, g) => (
        <div key={g}>
          <div className="h-5 w-28 bg-muted" />
          <div className="mt-2 divide-y divide-border border-y border-border">
            {Array.from({ length: rows }).map((_, r) => (
              <div key={r} className="py-4">
                <div className="h-4 w-24 animate-pulse bg-muted" />
                <div className="mt-2 h-4 w-56 animate-pulse bg-muted" />
              </div>
            ))}
          </div>
        </div>
      ))}
    </div>
  );
}

export default function Settings() {
  const { user, isGuest, isLoading } = useAuth();
  const { data: providers } = useProviders();
  const { toast } = useToast();
  const search = useSearch();
  const [deleting, setDeleting] = useState(false);
  const [confirmGuestSignOut, setConfirmGuestSignOut] = useState(false);
  const [leavingEverywhere, setLeavingEverywhere] = useState(false);
  const signOutRef = useRef<HTMLButtonElement>(null);
  // Read once: the address is cleaned up below, and the message should stay.
  const [signInFailed] = useState(() => new URLSearchParams(search).get("signin") === "failed");
  // Where Paddle sent the person back from, read once like the sign-in result.
  const [billingReturn] = useState<"success" | "cancelled" | null>(() => {
    const b = new URLSearchParams(search).get("billing");
    return b === "success" || b === "cancelled" ? b : null;
  });
  const google = providers?.google === true;
  const googleIdentity = user?.identities?.find((i) => i.provider === "google");

  const expires = user?.createdAt ? new Date(new Date(user.createdAt).getTime() + GUEST_DAYS * 86400000) : null;
  const daysLeft = expires ? Math.max(0, Math.ceil((expires.getTime() - Date.now()) / 86400000)) : null;

  useEffect(() => {
    document.title = "Settings · 1Lab";
  }, []);

  // The header menu's guest "Sign out…" comes here with ?leave=1 to show the warning first. Then the
  // address is cleaned, so a reload doesn't show the warning (or a sign-in failure) again.
  useEffect(() => {
    const params = new URLSearchParams(search);
    if (params.get("leave") === "1") setConfirmGuestSignOut(true);
    if (params.has("leave") || params.has("signin") || params.has("billing")) {
      const url = new URL(window.location.href);
      url.searchParams.delete("leave");
      url.searchParams.delete("signin");
      url.searchParams.delete("billing");
      window.history.replaceState(window.history.state, "", url);
    }
  }, [search]);

  const signOutEverywhere = async () => {
    setLeavingEverywhere(true);
    const res = await fetch("/api/auth/sign-out-everywhere", { method: "POST", credentials: "include" }).catch(() => null);
    if (res?.ok) window.location.href = "/";
    else {
      setLeavingEverywhere(false);
      toast({ title: "Couldn't sign out other devices. Try again.", variant: "destructive" });
    }
  };

  const name = [user?.firstName, user?.lastName].filter(Boolean).join(" ");

  return (
    <Layout>
      <div className="mx-auto max-w-2xl page-gutter py-8 md:py-12">
        <h1 className="text-[1.5rem] font-medium tracking-[-0.01em]">Settings</h1>

        {signInFailed && (
          <p role="alert" className="mt-4 border border-destructive px-4 py-3 text-sm">
            Signing in with Google didn't finish, so nothing changed. Try again.
          </p>
        )}

        {isLoading || !user ? (
          <SettingsSkeleton />
        ) : (
          <div className="mt-8 space-y-10">
            {isGuest ? (
              <section aria-labelledby="settings-guest" className="border border-foreground px-4 py-4 sm:px-5">
                <h2 id="settings-guest" className="font-medium">
                  Guest workspace{expires && `, deleted on ${dateFmt.format(expires)}`}
                </h2>
                <p className="mt-1 text-sm text-muted-foreground">
                  {daysLeft} {daysLeft === 1 ? "day" : "days"} left.{" "}
                  {google
                    ? "Sign in to keep your courses and progress for good."
                    : "Accounts aren't open yet. To keep a copy of your courses, download your data."}
                </p>
                {google && (
                  <p className="mt-2 text-sm text-muted-foreground">
                    If that Google account already has 1Lab courses, you'll be signed in to those instead and this workspace's
                    courses won't move over. Download them first if you want them.
                  </p>
                )}
                <div className="mt-4 flex flex-col gap-2 sm:flex-row">
                  {google && <ContinueWithGoogle primary />}
                  <DownloadButton label="Download your data" />
                </div>
              </section>
            ) : (
              <Group title="Account">
                <div className="flex items-center gap-4 py-4">
                  <div className="flex h-12 w-12 shrink-0 items-center justify-center overflow-hidden bg-muted">
                    {user.profileImageUrl ? (
                      <img src={user.profileImageUrl} alt="" className="h-full w-full object-cover" referrerPolicy="no-referrer" />
                    ) : (
                      <User className="h-5 w-5 text-muted-foreground" aria-hidden="true" />
                    )}
                  </div>
                  <div className="min-w-0">
                    <p className="font-medium [overflow-wrap:anywhere]">{name || "No name yet"}</p>
                    <p className="text-sm text-muted-foreground">
                      {googleIdentity ? "Signed in with Google" : "Signed in"}
                    </p>
                  </div>
                </div>
                <Row label="Email" detail={user.email ?? "None"} />
                <NameForm />
              </Group>
            )}

            {!isGuest && (
              <Group title="Plan">
                <PlanSection returned={billingReturn} />
              </Group>
            )}

            <Group title="Appearance">
              <Row label="Theme" detail="Match device follows your device's setting.">
                <ThemePicker />
              </Row>
            </Group>

            <Group title="Learning">
              <LearningForm />
            </Group>

            {!isGuest && (
              <Group title="Your data">
                <Row
                  label="Download your data"
                  detail="Everything in your account: courses, progress, notes, flashcards and the rest, as one JSON file."
                >
                  <DownloadButton />
                </Row>
              </Group>
            )}

            <Group title="Sign out">
              {!isGuest && (
                <Row label="All devices" detail="Ends every session, including this one.">
                  <Button variant="outline" onClick={signOutEverywhere} disabled={leavingEverywhere}>
                    {leavingEverywhere ? "Signing out…" : "Sign out everywhere"}
                  </Button>
                </Row>
              )}
              <Row label="This device" detail={isGuest ? "A guest workspace can't be opened again after signing out." : undefined}>
                <Button ref={signOutRef} variant="outline" onClick={() => (isGuest ? setConfirmGuestSignOut(true) : signOut())}>
                  Sign out
                </Button>
              </Row>
            </Group>

            <section aria-labelledby="settings-delete" className="border border-destructive px-4 sm:px-5">
              <h2 id="settings-delete" className="sr-only">
                Delete
              </h2>
              <Row
                label={<span className="text-destructive">{isGuest ? "Delete this workspace" : "Delete account"}</span>}
                detail="Deletes every course and everything in it. It can't be undone."
              >
                <Button
                  variant="outline"
                  className="border-destructive text-destructive hover:bg-destructive/5 hover:text-destructive"
                  onClick={() => setDeleting(true)}
                >
                  {isGuest ? "Delete workspace" : "Delete account"}
                </Button>
              </Row>
            </section>
          </div>
        )}
      </div>

      <DeleteDialog open={deleting} onOpenChange={setDeleting} />

      <Dialog open={confirmGuestSignOut} onOpenChange={setConfirmGuestSignOut}>
        <DialogContent
          className="rounded-none sm:max-w-md"
          onCloseAutoFocus={(e) => {
            if (!signOutRef.current) return;
            e.preventDefault();
            signOutRef.current.focus();
          }}
        >
          <DialogTitle>Sign out of this guest workspace?</DialogTitle>
          <DialogDescription>
            A guest workspace has no sign-in, so you won't be able to open it again. Its courses are deleted on{" "}
            {expires ? dateFmt.format(expires) : "schedule"}.
          </DialogDescription>
          <div className="flex flex-col gap-2 border-y border-border py-3 sm:flex-row">
            {google && <ContinueWithGoogle />}
            <DownloadButton label="Download your data" />
          </div>
          <DialogFooter className="gap-2">
            <Button variant="ghost" onClick={() => setConfirmGuestSignOut(false)}>
              Stay
            </Button>
            <Button variant="destructive" onClick={() => signOut()}>
              Sign out
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </Layout>
  );
}
