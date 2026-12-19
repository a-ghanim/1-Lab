/**
 * Lesson diagrams. The writer puts them in a module's content as data, the fact-check verifies
 * them with the rest of the lesson, and the app draws them. Drawing code never adds a fact: it
 * shows only the labels, dates and numbers held here.
 *
 * parseDiagrams is the one gate. The server runs it on what the writer returns and again after the
 * check; the app runs it on what it loads. Anything malformed is dropped, never repaired.
 */

/** Where in the lesson a diagram sits: after this part of the content. */
export const DIAGRAM_SECTIONS = ["overview", "keyPoints", "detailedExplanation", "examples"] as const;
export type DiagramSection = (typeof DIAGRAM_SECTIONS)[number];

export interface Step {
  label: string;
  detail?: string;
}

interface Base {
  title: string;
  section: DiagramSection;
  /** Where chart figures come from. Required on charts. */
  source?: string;
}

export type Diagram = Base &
  (
    | { type: "flow"; steps: Step[] }
    | { type: "cycle"; steps: Step[] }
    | { type: "timeline"; events: (Step & { date: string })[] }
    | { type: "compare"; columns: string[]; rows: { label: string; values: string[] }[] }
    | { type: "chart"; kind: "bar" | "line"; unit?: string; points: { label: string; value: number }[]; source: string }
    | { type: "parts"; whole: string; parts: Step[] }
  );

export type DiagramType = Diagram["type"];

/** The most diagrams a lesson keeps. */
export const MAX_DIAGRAMS = 2;

const LABEL = 60;
const DETAIL = 240;
const TITLE = 90;

function text(value: unknown, max: number): string | null {
  if (typeof value !== "string") return null;
  const clean = value.replace(/\s+/g, " ").trim();
  return clean && clean.length <= max ? clean : null;
}

function optionalText(value: unknown, max: number): string | undefined | null {
  if (value === undefined || value === null || value === "") return undefined;
  return text(value, max);
}

/** Every item must parse, or the list is rejected: a diagram with a gap would misstate the subject. */
function list<T>(value: unknown, min: number, max: number, item: (raw: any) => T | null): T[] | null {
  if (!Array.isArray(value) || value.length < min || value.length > max) return null;
  const out: T[] = [];
  for (const raw of value) {
    const parsed = item(raw);
    if (parsed === null) return null;
    out.push(parsed);
  }
  return out;
}

function step(raw: any): Step | null {
  const label = text(raw?.label, LABEL);
  const detail = optionalText(raw?.detail, DETAIL);
  if (!label || detail === null) return null;
  return detail ? { label, detail } : { label };
}

export function parseDiagram(raw: any): Diagram | null {
  const title = text(raw?.title, TITLE);
  const section = DIAGRAM_SECTIONS.includes(raw?.section) ? (raw.section as DiagramSection) : "detailedExplanation";
  const source = optionalText(raw?.source, 160);
  if (!title || source === null) return null;
  const base: Base = source ? { title, section, source } : { title, section };

  switch (raw?.type) {
    case "flow": {
      const steps = list(raw.steps, 2, 8, step);
      return steps && { ...base, type: "flow", steps };
    }
    case "cycle": {
      const steps = list(raw.steps, 3, 8, step);
      return steps && { ...base, type: "cycle", steps };
    }
    case "timeline": {
      const events = list(raw.events, 2, 10, (e) => {
        const date = text(e?.date, 32);
        const rest = step(e);
        return date && rest ? { date, ...rest } : null;
      });
      return events && { ...base, type: "timeline", events };
    }
    case "compare": {
      const columns = list(raw.columns, 2, 4, (c) => text(c, LABEL));
      if (!columns) return null;
      const rows = list(raw.rows, 2, 8, (r) => {
        const label = text(r?.label, LABEL);
        const values = list(r?.values, columns.length, columns.length, (v) => text(v, 120));
        return label && values ? { label, values } : null;
      });
      return rows && { ...base, type: "compare", columns, rows };
    }
    case "chart": {
      // A chart without a source cannot be checked, so it is not drawn.
      if (!source) return null;
      const kind = raw.kind === "line" ? "line" : raw.kind === "bar" ? "bar" : null;
      const unit = optionalText(raw.unit, 24);
      const points = list(raw.points, 2, 12, (p) => {
        const label = text(p?.label, 32);
        const value = typeof p?.value === "number" && Number.isFinite(p.value) ? p.value : null;
        return label && value !== null ? { label, value } : null;
      });
      if (!kind || unit === null || !points) return null;
      return { ...base, source, type: "chart", kind, ...(unit ? { unit } : {}), points };
    }
    case "parts": {
      const whole = text(raw.whole, LABEL);
      const parts = list(raw.parts, 2, 10, step);
      return whole && parts ? { ...base, type: "parts", whole, parts } : null;
    }
    default:
      return null;
  }
}

export function parseDiagrams(raw: unknown): Diagram[] {
  if (!Array.isArray(raw)) return [];
  return raw.map(parseDiagram).filter((d): d is Diagram => d !== null).slice(0, MAX_DIAGRAMS);
}

/** "1,200 km" or "3.4%": a chart value as the reader sees it. */
export function formatValue(value: number, unit?: string): string {
  const number = value.toLocaleString("en-US", { maximumFractionDigits: 2 });
  if (!unit) return number;
  return /^[%°]/.test(unit) ? `${number}${unit}` : `${number} ${unit}`;
}
