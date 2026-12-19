import { COUNTRY_NAMES } from "@shared/countries";
import { MAX_INTERACTIVES, parseInteractives, type Interactive } from "@shared/interactives";
import { CHORD_NAMES, SCALE_NAMES } from "@shared/music";
import { generateText } from "./ai";

/**
 * Interactive pieces for lessons: what the writer is told, what the fact-check is told, and the
 * sketch step. Widgets are computed by the app (shared/interactives.ts), so only their settings are
 * checked. A sketch is code, so it is written separately, then reviewed by the stronger model, and
 * kept only if the review passes.
 */

export const WRITER_RULE = `5. "interactives" holds 0 to ${MAX_INTERACTIVES} pieces the learner can use, not just look at. The app draws and computes each widget from your settings: you only choose the widget and its settings. Add one where exploring something teaches the lesson better than reading about it, and leave the array empty otherwise. Settings must be exactly what the lesson teaches and must be correct; a missing piece is fine, a wrong one is not. Every piece has "widget", "title" (what it shows), "prompt" (one sentence on what to try, e.g. "Change the angle and watch the range: which angle goes furthest?") and "section" (it sits after "overview", "keyPoints", "detailedExplanation" or "examples"). The widgets:
   { "widget": "keyboard", "show": "scale", "tonic": "G", "scale": one of ${SCALE_NAMES.map((s) => `"${s}"`).join(", ")} }
   { "widget": "keyboard", "show": "chord", "root": "D", "chord": one of ${CHORD_NAMES.map((s) => `"${s}"`).join(", ")} }
   { "widget": "keyboard", "show": "progression", "tonic": "C", "mode": "major" or "minor", "chords": ["I", "V", "vi", "IV"] }  (Roman numerals, upper case for major chords, lower for minor, ° for diminished, + for augmented, 7 for a seventh; minor keys use harmonic minor, so V is major)
   { "widget": "graph", "functions": [{ "formula": "a*x^2 + b", "label": "optional" }], "params": [{ "name": "a", "min": -3, "max": 3, "value": 1, "step": 0.1 }], "x": [-5, 5], "y": [-10, 10] }  (1-3 formulas in x with + - * / ^ ( ) sin cos tan sqrt abs exp ln log pi e; 0-3 one-letter params as sliders; "y" is optional)
   { "widget": "projectile", "speed": 20, "angle": 45, "gravity": 9.81 }  (m/s, degrees, m/s²; no air resistance)
   { "widget": "pendulum", "length": 1, "gravity": 9.81 }  (m, m/s²; small swings)
   { "widget": "wave", "amplitude": 1, "wavelength": 2, "frequency": 0.5 }  (m, m, Hz; frequency 0.1-5 so the motion can be seen)
   { "widget": "circuit", "voltage": 9, "resistors": [100, 220], "arrangement": "series" or "parallel" }  (V, Ω)
   { "widget": "atom", "element": 11 }  (atomic number 1-20, shell model)
   { "widget": "map", "countries": [{ "name": "France", "note": "optional, one sentence" }], "places": [{ "name": "Waterloo", "lat": 50.68, "lon": 4.41, "note": "optional" }] }  (the map shows TODAY's countries and borders, so never use it to show historical states or borders: for history, mark places with coordinates, and highlight a present-day country only where the lesson is about that country as it is now. Country names exactly as in this list: ${COUNTRY_NAMES.join("; ")}. Places with coordinates you are sure of to two decimals)
   { "widget": "timeline", "events": [{ "year": 1789, "end": 1799, "label": "French Revolution", "detail": "optional" }] }  (2-12 events; whole years, negative for BCE; "end" only for spans)
   { "widget": "sketch", "brief": "What the sketch shows and lets the learner do, with the facts it must get right" }  (only when no widget above fits and a small interactive drawing would help: a process, a mechanism, a structure. At most one. Another writer builds it from your brief)`;

export const CHECK_RULE = `The module may hold "interactives". The app computes what each widget shows, so check its settings as strictly as the text: that the scale, chord, progression, formula, physical values, element, countries, coordinates (within about 20 km) and years are correct, match what the lesson says, and show what the title and prompt claim. A map shows today's countries and borders: drop one that highlights present-day countries to stand for historical states or borders. For a sketch, check its brief. Put in "dropInteractives" the 0-based index of any piece that is wrong, misleading or that you cannot confirm. Numbers cannot be fixed, only dropped.`;

const SKETCH_PROMPT = `You write one small, self-contained interactive illustration for an online lesson. It runs inside a sandboxed iframe with no network: no external scripts, styles, fonts, images or requests of any kind. Use plain HTML, CSS and JavaScript (Canvas or inline SVG), in one fragment that goes inside <body>.

It must be correct: every label, number, proportion, order and behaviour must match the brief and the lesson. Where it simplifies, say so in a short caption inside the sketch. Prefer showing a mechanism the learner can control (buttons, a slider, stepping through stages) over a decorative animation.

Style: the page sets CSS variables --background, --foreground, --card, --muted, --muted-foreground and --border; use only these colours (ink on paper, no other hues), square corners, 1px borders, 13-14px text. It must fit and work from 300px to 700px wide (size to the container, redraw on resize) and with touch. Height at most 480px. No alert, prompt, console output, localStorage or timers that never stop when nothing is moving.

Return ONLY the HTML fragment, no explanation, no markdown fences.`;

const SKETCH_REVIEW_PROMPT = `You review a small interactive illustration (an HTML fragment with JavaScript) written for an online lesson, before learners see it. You receive the lesson, the brief, and the code.

Read the code carefully and work out what it actually draws and does. Reject it if any of these hold:
- Anything it shows or does is factually wrong, misleading, or disagrees with the lesson: labels, numbers, proportions, order of stages, cause and effect, physical behaviour.
- It does not do what the brief asks.
- It would throw an error, show nothing, or not respond to its controls.
- It loads anything external, or uses alert, prompt, storage or network APIs.
- It is unreadable on a narrow screen.

Return ONLY this JSON, no markdown: { "ok": true or false, "problems": ["..."] }`;

function lessonText(content: any): string {
  return [content?.overview, ...(Array.isArray(content?.keyPoints) ? content.keyPoints : []), content?.detailedExplanation]
    .filter((s) => typeof s === "string")
    .join("\n\n")
    .slice(0, 9000);
}

function stripFences(code: string): string {
  return code.trim().replace(/^```(?:html)?\s*/i, "").replace(/```\s*$/, "").trim();
}

/** Writes and reviews one sketch; returns its code, or null if it shouldn't be shown. */
export async function writeSketch(courseTitle: string, moduleTitle: string, content: any, brief: string): Promise<string | null> {
  const context = `Course: "${courseTitle}"\nModule: "${moduleTitle}"\n\nLesson:\n${lessonText(content)}\n\nBrief: ${brief}`;
  const code = stripFences(await generateText({ system: SKETCH_PROMPT, prompt: context, tier: "write", maxTokens: 8000 }));
  // The sandbox blocks the network anyway; code that reaches for it was written wrong.
  if (!code || code.length > 30_000 || /(?:src|href)\s*=\s*["']?https?:|\bfetch\s*\(|XMLHttpRequest|localStorage|\balert\s*\(/i.test(code)) {
    console.warn(`sketch for "${moduleTitle}" rejected before review`);
    return null;
  }
  const review = await generateText({
    system: SKETCH_REVIEW_PROMPT,
    prompt: `${context}\n\nCode:\n${code}`,
    tier: "check",
    maxTokens: 2000,
  });
  let verdict: any;
  try {
    verdict = JSON.parse(review.trim().replace(/^```(?:json)?\s*/i, "").replace(/```\s*$/, ""));
  } catch {
    verdict = null;
  }
  if (verdict?.ok !== true) {
    console.warn(`sketch for "${moduleTitle}" rejected in review:`, JSON.stringify(verdict?.problems ?? review.slice(0, 300)));
    return null;
  }
  return code;
}

/** Starts writing the lesson's sketch, if it asks for one, alongside the fact-check. */
export function startSketch(courseTitle: string, moduleTitle: string, content: any): { brief: string; code: Promise<string | null> } | null {
  const sketch = parseInteractives(content?.interactives, { withCode: false }).find((d) => d.widget === "sketch");
  if (!sketch || sketch.widget !== "sketch") return null;
  const code = writeSketch(courseTitle, moduleTitle, content, sketch.brief).catch((error) => {
    console.error("Sketch failed:", error);
    return null;
  });
  return { brief: sketch.brief, code };
}

/**
 * Puts the reviewed code into the checked list. A sketch whose brief the check changed or dropped,
 * or whose code didn't pass review, is left out.
 */
export async function finishSketch(checked: Interactive[], pending: ReturnType<typeof startSketch>): Promise<Interactive[]> {
  const out: Interactive[] = [];
  for (const d of checked) {
    if (d.widget !== "sketch") {
      out.push(d);
      continue;
    }
    const code = pending && pending.brief === d.brief ? await pending.code : null;
    if (code) out.push({ ...d, code });
  }
  return out;
}
