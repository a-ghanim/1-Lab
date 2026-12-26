import { useEffect, useRef, useState, type ComponentType, type FormEvent } from "react";
import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import { ArrowRight, Check, X } from "lucide-react";
import { Logo } from "@/components/Logo";
import { signInWithGoogle, useProviders } from "@/hooks/use-auth";
import {
  PAPER,
  CraneCollage,
  ElephantCollage,
  MusicCollage,
  BlackHoleCollage,
  VaccineCollage,
  SourdoughCollage,
  BeeCollage,
  BlankSheet,
} from "@/components/landing/PaperObjects";

const DISPLAY = { fontFamily: "'Bricolage Grotesque', 'Inter', sans-serif" } as const;
const EASE_OUT = [0.16, 1, 0.3, 1] as const;

type Topic = {
  label: string;
  Art: ComponentType;
  field: string;
  /** Text colour on the field */
  on: string;
};

const TOPICS: Topic[] = [
  { label: "elephants", Art: ElephantCollage, field: PAPER.marigold, on: PAPER.ink },
  { label: "music theory", Art: MusicCollage, field: PAPER.vermilion, on: PAPER.ink },
  { label: "origami", Art: CraneCollage, field: PAPER.cobalt, on: PAPER.sheet },
  { label: "black holes", Art: BlackHoleCollage, field: PAPER.ink, on: PAPER.sheet },
  { label: "how vaccines work", Art: VaccineCollage, field: PAPER.marigold, on: PAPER.ink },
  { label: "sourdough", Art: SourdoughCollage, field: PAPER.vermilion, on: PAPER.ink },
  { label: "beekeeping", Art: BeeCollage, field: PAPER.cobalt, on: PAPER.sheet },
];

const MORE_TOPICS = [
  "Roman roads",
  "tide pools",
  "the Bauhaus",
  "how bonds work",
  "Japanese joinery",
  "the French Revolution",
  "mushrooms",
  "chess openings",
  "volcanoes",
  "color theory",
  "the Silk Road",
  "basic statistics",
];

// Generated from the prompt "basics of music theory".
const DEMO_COURSE = {
  prompt: "basics of music theory",
  title: "Music Theory Fundamentals",
  modules: [
    { title: "Sound, Notes, and the Staff", minutes: 50 },
    { title: "Rhythm, Meter, and Time Signatures", minutes: 50 },
    { title: "Scales and Key Signatures", minutes: 50 },
    { title: "Intervals and Chords", minutes: 50 },
    { title: "Chord Progressions and Harmony", minutes: 50 },
    { title: "Putting It All Together: Analyzing and Creating Music", minutes: 60 },
  ],
};

const DEMO_QUIZ = {
  question:
    "What is the main difference between how 3/4 and 6/8 are felt, even though both contain the equivalent of six eighth notes per measure?",
  options: [
    "3/4 is felt in three beats that divide into two, while 6/8 is felt in two beats that divide into three",
    "3/4 is always faster than 6/8",
    "6/8 has six equally strong beats while 3/4 has only three",
    "There is no difference; they sound identical",
  ],
  answer: 0,
  right: "Right. A waltz counts ONE-two-three; 6/8 rocks in two big beats, each split in three.",
  wrong: "Not quite. 3/4 is three beats split in two; 6/8 is two beats split in three.",
};

const PENDING_TOPIC_KEY = "1lab:pending-topic";

function startCourse(topic: string) {
  const trimmed = topic.trim();
  if (trimmed) {
    try {
      sessionStorage.setItem(PENDING_TOPIC_KEY, trimmed);
    } catch {
      // Storage can be unavailable; the visitor just types it again after signing in.
    }
  }
  window.location.href = "/api/login";
}

/** The topic inside the sentence: letters roll in, the colour block follows the topic. */
function RollingTopic({ topic, reduce }: { topic: Topic; reduce: boolean }) {
  const words = topic.label.split(" ");
  return (
    <span
      className="inline px-[0.12em] [box-decoration-break:clone] [-webkit-box-decoration-break:clone] transition-colors duration-500"
      style={{ backgroundColor: topic.field, color: topic.on }}
    >
      <AnimatePresence mode="wait" initial={false}>
        <motion.span key={topic.label} className="inline" exit={reduce ? undefined : { opacity: 0, transition: { duration: 0.15 } }}>
          {words.map((word, wi) => (
            <span key={wi} className="inline-block whitespace-nowrap">
              {Array.from(word).map((char, ci) => (
                <motion.span
                  key={ci}
                  className="inline-block"
                  initial={reduce ? false : { y: "0.55em", opacity: 0, fontVariationSettings: "'wdth' 100, 'wght' 400" }}
                  animate={{ y: 0, opacity: 1, fontVariationSettings: "'wdth' 100, 'wght' 700" }}
                  transition={{ duration: 0.5, ease: EASE_OUT, delay: (wi * 6 + ci) * 0.022 }}
                >
                  {char}
                </motion.span>
              ))}
              {wi < words.length - 1 && <span className="inline-block w-[0.26em]" />}
            </span>
          ))}
        </motion.span>
      </AnimatePresence>
    </span>
  );
}

function TopicForm({
  value,
  onChange,
  inverted = false,
  inputId,
}: {
  value: string;
  onChange: (v: string) => void;
  inverted?: boolean;
  inputId: string;
}) {
  const submit = (e: FormEvent) => {
    e.preventDefault();
    startCourse(value);
  };
  return (
    <form onSubmit={submit} className="flex flex-col sm:flex-row sm:items-end gap-4 sm:gap-5 w-full max-w-2xl">
      <label htmlFor={inputId} className="sr-only">
        Topic you want to learn about
      </label>
      <input
        id={inputId}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder="type any topic…"
        autoComplete="off"
        maxLength={140}
        className={`flex-1 min-w-0 bg-transparent border-0 border-b-2 rounded-none px-0 pb-2 text-2xl md:text-3xl focus:outline-none ${
          inverted
            ? "border-background/50 text-background placeholder:text-background/45 focus:border-background"
            : "border-foreground/30 text-foreground placeholder:text-foreground/35 focus:border-foreground"
        } transition-colors`}
        style={{ ...DISPLAY, fontWeight: 500 }}
        data-testid={`input-${inputId}`}
      />
      <button
        type="submit"
        className={`group inline-flex items-center justify-center gap-3 h-14 px-7 text-base font-medium shrink-0 transition-transform active:translate-y-px focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-offset-2 ${
          inverted
            ? "text-[#1d1d1b] focus-visible:ring-background focus-visible:ring-offset-foreground"
            : "bg-foreground text-background focus-visible:ring-foreground focus-visible:ring-offset-background"
        }`}
        style={inverted ? { backgroundColor: PAPER.marigold } : undefined}
        data-testid={`button-${inputId}`}
      >
        {value.trim() ? "Build my course" : "Start learning"}
        <ArrowRight className="w-5 h-5 transition-transform group-hover:translate-x-1" strokeWidth={1.75} />
      </button>
    </form>
  );
}

function QuizDemo() {
  const [picked, setPicked] = useState<number | null>(null);
  const revealed = picked !== null;
  return (
    <div
      className="p-6 md:p-8 -rotate-[0.8deg] shadow-[0_18px_40px_-20px_rgba(0,0,0,0.35)]"
      style={{ backgroundColor: PAPER.sheet, color: PAPER.ink }}
    >
      <p className="text-lg md:text-xl leading-snug mb-6" style={{ ...DISPLAY, fontWeight: 600 }}>
        {DEMO_QUIZ.question}
      </p>
      <div className="grid gap-2" role="radiogroup" aria-label="Answer options">
        {DEMO_QUIZ.options.map((option, i) => {
          const isAnswer = i === DEMO_QUIZ.answer;
          const isPicked = i === picked;
          const tone = !revealed
            ? "border-[rgba(29,29,27,0.18)] hover:border-[rgba(29,29,27,0.6)]"
            : isAnswer
              ? "border-transparent text-white"
              : isPicked
                ? "border-transparent"
                : "border-[rgba(29,29,27,0.12)] opacity-50";
          return (
            <button
              key={option}
              type="button"
              role="radio"
              aria-checked={isPicked}
              disabled={revealed}
              onClick={() => setPicked(i)}
              className={`flex items-start gap-3 p-3.5 text-left text-sm leading-snug border transition-colors ${tone}`}
              style={
                revealed && isAnswer
                  ? { backgroundColor: PAPER.cobalt }
                  : revealed && isPicked
                    ? { backgroundColor: PAPER.vermilion, color: PAPER.ink }
                    : undefined
              }
            >
              <span className="w-5 shrink-0 text-xs pt-0.5 tabular-nums opacity-70">{String.fromCharCode(65 + i)}</span>
              <span className="flex-1">{option}</span>
              {revealed && isAnswer && <Check className="w-4 h-4 shrink-0 mt-0.5" strokeWidth={2} />}
              {revealed && isPicked && !isAnswer && <X className="w-4 h-4 shrink-0 mt-0.5" strokeWidth={2} />}
            </button>
          );
        })}
      </div>
      <p className="text-sm opacity-70 mt-4 min-h-[1.25rem]" aria-live="polite">
        {revealed && (picked === DEMO_QUIZ.answer ? DEMO_QUIZ.right : DEMO_QUIZ.wrong)}
      </p>
    </div>
  );
}

export default function Landing() {
  const reduce = useReducedMotion() ?? false;
  const [index, setIndex] = useState(0);
  const [draft, setDraft] = useState("");
  const { data: providers } = useProviders();
  const google = providers?.google === true;
  const signInFailed = typeof window !== "undefined" && new URLSearchParams(window.location.search).get("signin") === "failed";
  const typing = draft.trim().length > 0;
  const topic = TOPICS[index];
  const heroInputRef = useRef<HTMLDivElement>(null);

  // The rotating word holds still while the pointer or focus is in the hero (WCAG 2.2.2).
  const [held, setHeld] = useState(false);
  useEffect(() => {
    if (reduce || typing || held) return;
    const id = window.setInterval(() => {
      if (document.visibilityState === "visible") setIndex((i) => (i + 1) % TOPICS.length);
    }, 2800);
    return () => window.clearInterval(id);
  }, [reduce, typing, held]);

  const pickTopic = (t: string) => {
    setDraft(t);
    heroInputRef.current?.scrollIntoView({ behavior: reduce ? "auto" : "smooth", block: "center" });
    window.setTimeout(() => document.getElementById("hero-topic")?.focus({ preventScroll: true }), reduce ? 0 : 400);
  };

  const Art = topic.Art;

  return (
    <div className="min-h-screen bg-background text-foreground overflow-x-hidden">
      <header className="page-shell flex items-center justify-between h-16">
        <a href="/" className="flex items-center" aria-label="1Lab home">
          <Logo />
        </a>
        <div className="flex items-center gap-1">
          {google && (
            <button onClick={signInWithGoogle} className="text-sm px-3 py-2 hover:bg-muted transition-colors">
              Sign in
            </button>
          )}
          <button
            onClick={() => startCourse("")}
            className="text-sm px-3 py-2 hover:bg-muted transition-colors"
            data-testid="button-login-header"
          >
            Open 1Lab
          </button>
        </div>
      </header>
      {signInFailed && (
        <p role="alert" className="page-shell text-sm text-destructive">
          Signing in with Google didn't finish. Try again, or start without an account.
        </p>
      )}

      {/* First viewport: the sentence that never finishes */}
      <section
        className="page-shell grid lg:grid-cols-12 gap-10 lg:gap-12 items-center pt-6 pb-16 lg:pt-10 lg:pb-24 lg:min-h-[calc(100svh-9.5rem)]"
        onPointerEnter={() => setHeld(true)}
        onPointerLeave={() => setHeld(false)}
        onFocus={() => setHeld(true)}
        onBlur={(e) => !e.currentTarget.contains(e.relatedTarget as Node) && setHeld(false)}
      >
        <div className="lg:col-span-7 min-w-0">
          <h1
            className="text-[clamp(2.4rem,5.4vw,5rem)] leading-[1.04] tracking-[-0.015em] text-balance"
            style={{ ...DISPLAY, fontWeight: 700, fontVariationSettings: "'wdth' 100" }}
          >
            <span className="block text-foreground/90">What do you want to learn about</span>
            <span className="block mt-[0.08em]">
              {typing ? (
                <span className="px-[0.12em] bg-foreground text-background [box-decoration-break:clone] [-webkit-box-decoration-break:clone] break-words">
                  {draft.trim()}
                </span>
              ) : (
                <RollingTopic topic={topic} reduce={reduce} />
              )}
              <span>?</span>
            </span>
          </h1>

          <p className="mt-7 lg:mt-9 text-lg md:text-xl text-muted-foreground max-w-xl leading-relaxed">
            Type it. 1Lab writes you a course on it: modules, lessons, worked examples, quizzes and further reading, in about a
            minute.
          </p>

          <div ref={heroInputRef} className="mt-8 lg:mt-10">
            <TopicForm value={draft} onChange={setDraft} inputId="hero-topic" />
            <p className="mt-4 text-sm text-muted-foreground">
              No account needed to start.
              {google && (
                <>
                  {" "}
                  <button onClick={signInWithGoogle} className="underline underline-offset-4 hover:text-foreground">
                    Continue with Google
                  </button>{" "}
                  to keep your courses.
                </>
              )}
            </p>
          </div>
        </div>

        <div className="lg:col-span-5 w-full max-w-md lg:max-w-none mx-auto">
          <div
            className="relative aspect-square w-full overflow-hidden transition-colors duration-700"
            style={{ backgroundColor: typing ? PAPER.marigold : topic.field }}
          >
            <AnimatePresence mode="wait" initial={false}>
              <motion.div
                key={typing ? "sheet" : topic.label}
                className="absolute inset-[7%]"
                initial={reduce ? false : { opacity: 0, scale: 0.86, rotate: -6, y: 18 }}
                animate={{ opacity: 1, scale: 1, rotate: 0, y: 0 }}
                exit={reduce ? undefined : { opacity: 0, scale: 0.94, rotate: 4, y: -10 }}
                transition={{ type: "spring", stiffness: 260, damping: 22 }}
              >
                {typing ? <BlankSheet text={draft.trim()} /> : <Art />}
              </motion.div>
            </AnimatePresence>
          </div>
        </div>
      </section>

      {/* A strip of more topics: tap one to drop it into the sentence */}
      <section aria-label="More topics to try" className="border-y border-border py-5 overflow-hidden">
        <div className={`flex gap-3 w-max ${reduce ? "flex-wrap px-4" : "animate-[topic-drift_60s_linear_infinite] hover:[animation-play-state:paused]"}`}>
          {[...MORE_TOPICS, ...(reduce ? [] : MORE_TOPICS)].map((t, i) => (
            <button
              key={`${t}-${i}`}
              type="button"
              onClick={() => pickTopic(t)}
              tabIndex={i >= MORE_TOPICS.length ? -1 : 0}
              aria-hidden={i >= MORE_TOPICS.length ? true : undefined}
              className="shrink-0 px-4 py-2 text-base border border-border hover:bg-foreground hover:text-background hover:border-foreground transition-colors"
              style={{ ...DISPLAY, fontWeight: 500 }}
            >
              {t}
            </button>
          ))}
        </div>
      </section>

      {/* One sentence in, a whole course out */}
      <section className="page-shell py-20 lg:py-32 grid lg:grid-cols-12 gap-12 lg:gap-12 items-start">
        <div className="lg:col-span-5 lg:sticky lg:top-24">
          <h2
            className="text-[clamp(2.2rem,4.4vw,4rem)] leading-[1.05] tracking-[-0.01em]"
            style={{ ...DISPLAY, fontWeight: 680, fontVariationSettings: "'wdth' 100" }}
          >
            One line in.
            <br />A course out.
          </h2>
          <p className="mt-6 text-lg text-muted-foreground leading-relaxed max-w-md">
            Four words go in. The outline comes back in seconds, then every module is written side by side, so the whole course is
            ready in about a minute.
          </p>
          <div
            className="mt-10 inline-block px-6 py-5 -rotate-2 shadow-[0_6px_14px_-6px_rgba(0,0,0,0.35)]"
            style={{ backgroundColor: PAPER.marigold, color: PAPER.ink }}
          >
            <p className="text-2xl md:text-3xl" style={{ ...DISPLAY, fontWeight: 650 }}>
              {DEMO_COURSE.prompt}
            </p>
          </div>
        </div>

        <div className="lg:col-span-7 relative">
          <div
            className="relative p-7 md:p-10 rotate-[0.6deg] shadow-[0_18px_40px_-20px_rgba(0,0,0,0.35)]"
            style={{ backgroundColor: PAPER.sheet, color: PAPER.ink }}
          >
            <h3 className="text-2xl md:text-3xl leading-tight pr-24 md:pr-36" style={{ ...DISPLAY, fontWeight: 700 }}>
              {DEMO_COURSE.title}
            </h3>
            <ol className="mt-8 border-t" style={{ borderColor: "rgba(29,29,27,0.15)" }}>
              {DEMO_COURSE.modules.map((m, i) => (
                <motion.li
                  key={m.title}
                  className="flex items-baseline gap-4 py-4 border-b"
                  style={{ borderColor: "rgba(29,29,27,0.15)" }}
                  initial={reduce ? false : { opacity: 0, x: -12 }}
                  whileInView={{ opacity: 1, x: 0 }}
                  viewport={{ once: true, margin: "-10% 0px" }}
                  transition={{ duration: 0.5, ease: EASE_OUT, delay: i * 0.08 }}
                >
                  <span className="w-6 shrink-0 text-sm tabular-nums opacity-50">{i + 1}</span>
                  <span className="flex-1 text-base md:text-lg leading-snug">{m.title}</span>
                  <span className="shrink-0 text-sm tabular-nums opacity-60">{m.minutes} min</span>
                </motion.li>
              ))}
            </ol>
          </div>
          {/* stamp */}
          <div
            aria-hidden="true"
            className="absolute -top-10 right-3 md:right-6 w-28 h-28 md:w-32 md:h-32 rounded-full flex flex-col items-center justify-center rotate-12 shadow-[0_8px_18px_-8px_rgba(0,0,0,0.45)]"
            style={{ backgroundColor: PAPER.vermilion, color: PAPER.ink }}
          >
            <span className="text-3xl md:text-4xl leading-none tabular-nums" style={{ ...DISPLAY, fontWeight: 800 }}>
              6
            </span>
            <span className="text-[11px] uppercase tracking-[0.16em] mt-1">modules</span>
          </div>
        </div>
      </section>

      {/* Then it teaches: lesson text and a quiz from the same course */}
      <section className="border-t border-border">
        <div className="page-shell py-20 lg:py-32 grid lg:grid-cols-12 gap-12">
          <div className="lg:col-span-6 xl:col-span-5">
            <h2
              className="text-[clamp(2.2rem,4.4vw,4rem)] leading-[1.05] tracking-[-0.01em]"
              style={{ ...DISPLAY, fontWeight: 680, fontVariationSettings: "'wdth' 100" }}
            >
              Then it teaches.
            </h2>
            <div className="mt-10 max-w-[38rem]">
              <p className="text-xs text-muted-foreground mb-3">Module 2 · Rhythm, Meter, and Time Signatures</p>
              <div className="space-y-5 text-[1.0625rem] leading-[1.7] text-foreground/85">
                <p>
                  Rhythm is the organization of music in time. While melody and harmony describe which pitches we hear, rhythm
                  describes when those sounds occur and how long they last. A melody played with different rhythms can become an
                  entirely different piece: the same notes can sound like a lullaby or a march depending solely on rhythmic treatment.
                </p>
                <p>
                  In this module, you will learn the written language of rhythm: note values, their corresponding rests, and the
                  system of dots and ties that extends or combines durations.
                </p>
              </div>
              <p className="mt-8 text-sm text-muted-foreground">
                Further reading it found for this module: Time signature (Wikipedia) · Fundamentals of Music Theory (Coursera) ·
                Metre (Wikipedia)
              </p>
            </div>
          </div>
          <div className="lg:col-span-6 xl:col-span-6 xl:col-start-7 lg:pt-24">
            <QuizDemo />
          </div>
        </div>
      </section>

      {/* Close: the sentence again, inked */}
      <section className="bg-foreground text-background">
        <div className="page-shell py-24 lg:py-36">
          <h2
            className="text-[clamp(2.2rem,5vw,4.75rem)] leading-[1.04] tracking-[-0.015em] max-w-5xl"
            style={{ ...DISPLAY, fontWeight: 700, fontVariationSettings: "'wdth' 100" }}
          >
            So. What do you want to learn about?
          </h2>
          <div className="mt-12">
            <TopicForm value={draft} onChange={setDraft} inverted inputId="closing-topic" />
          </div>
          <p className="mt-6 text-sm text-background/60">
            Free: up to 3 courses a day (1 as a guest). All free accounts share a daily total, so on a busy day it can run
            out sooner. Pro: up to 5 a day, $8 a month plus any tax.
          </p>
        </div>
        <footer className="page-shell flex items-start justify-between gap-6 py-6 border-t border-background/15 text-sm text-background/60">
          <Logo inverted className="text-background shrink-0" />
          <span className="flex flex-wrap justify-end gap-x-4 gap-y-2 whitespace-nowrap">
            <a href="/privacy" className="hover:text-background">Privacy</a>
            <a href="/terms" className="hover:text-background">Terms</a>
            <a href="/binder" className="hover:text-background">Field Archive</a>
            <a href="/pricing" className="hover:text-background">Pricing</a>
            <a href="/refunds" className="hover:text-background">Refunds</a>
            <a href="mailto:1lab-support@googlegroups.com" className="hover:text-background">Contact</a>
            <a href="https://abdou-ghanim.pages.dev" className="whitespace-normal hover:text-background">Made by Abdou Ghanim</a>
            <span>&copy; {new Date().getFullYear()} 1Lab</span>
          </span>
        </footer>
      </section>
    </div>
  );
}
