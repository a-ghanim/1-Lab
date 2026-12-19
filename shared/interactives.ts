/**
 * Interactive pieces in a lesson. The writer picks a widget and its settings; the app computes
 * everything the widget shows (notes, plotted points, trajectories, shells, map shapes) from rules
 * and data it owns, so a widget can only be as wrong as its settings, and the fact-check checks
 * those. A "sketch" is the exception: a small program written for the lesson, reviewed before it
 * is kept, run in a sandbox, and labelled as an illustration.
 *
 * parseInteractives is the one gate. The server runs it on what the writer returns and after each
 * check; the app runs it on what it loads. Anything malformed is dropped, never repaired.
 */

import { COUNTRY_NAMES } from "./countries";
import { compile } from "./expr";
import { configuration, ELEMENTS, shells } from "./elements";
import {
  CHORD_NAMES,
  chordNotes,
  chordSymbol,
  KEY_MODES,
  numeralsAgree,
  pitchName,
  progressionChords,
  SCALE_NAMES,
  scaleNotes,
  type ChordName,
  type KeyMode,
  type ScaleName,
} from "./music";

export const SECTIONS = ["overview", "keyPoints", "detailedExplanation", "examples"] as const;
export type Section = (typeof SECTIONS)[number];

/** The most interactive pieces a lesson keeps, a sketch included. */
export const MAX_INTERACTIVES = 2;

interface Base {
  title: string;
  section: Section;
  /** One sentence on what to try. */
  prompt?: string;
}

export type Keyboard = Base & { widget: "keyboard" } & (
    | { show: "scale"; tonic: string; scale: ScaleName }
    | { show: "chord"; root: string; chord: ChordName }
    | { show: "progression"; tonic: string; mode: KeyMode; chords: string[] }
  );
export type Graph = Base & {
  widget: "graph";
  functions: { formula: string; label?: string }[];
  params: { name: string; min: number; max: number; value: number; step: number }[];
  x: [number, number];
  y?: [number, number];
};
export type Projectile = Base & { widget: "projectile"; speed: number; angle: number; gravity: number };
export type Pendulum = Base & { widget: "pendulum"; length: number; gravity: number };
export type Wave = Base & { widget: "wave"; amplitude: number; wavelength: number; frequency: number };
export type Circuit = Base & { widget: "circuit"; voltage: number; resistors: [number, number]; arrangement: "series" | "parallel" };
export type Atom = Base & { widget: "atom"; element: number };
export type MapWidget = Base & {
  widget: "map";
  countries: { name: string; note?: string }[];
  places: { name: string; lat: number; lon: number; note?: string }[];
};
export type Timeline = Base & { widget: "timeline"; events: { year: number; end?: number; label: string; detail?: string }[] };
export type Sketch = Base & { widget: "sketch"; brief: string; code: string };

export type Interactive = Keyboard | Graph | Projectile | Pendulum | Wave | Circuit | Atom | MapWidget | Timeline | Sketch;
export type WidgetName = Interactive["widget"];

const EARTH_G = 9.81;

function text(value: unknown, max: number): string | null {
  if (typeof value !== "string") return null;
  const clean = value.replace(/\s+/g, " ").trim();
  return clean && clean.length <= max ? clean : null;
}
function optionalText(value: unknown, max: number): string | undefined | null {
  if (value === undefined || value === null || value === "") return undefined;
  return text(value, max);
}
function num(value: unknown, min: number, max: number): number | null {
  return typeof value === "number" && Number.isFinite(value) && value >= min && value <= max ? value : null;
}
/** Every item must parse, or the list is rejected. */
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

/**
 * Parses one interactive. withCode: false accepts a sketch that has only its brief (the server's
 * first pass, before the sketch is written).
 */
export function parseInteractive(raw: any, { withCode = true } = {}): Interactive | null {
  const title = text(raw?.title, 90);
  const prompt = optionalText(raw?.prompt, 200);
  if (!title || prompt === null) return null;
  const section: Section = SECTIONS.includes(raw?.section) ? raw.section : "detailedExplanation";
  const base: Base = prompt ? { title, section, prompt } : { title, section };

  switch (raw?.widget) {
    case "keyboard": {
      if (raw.show === "scale") {
        const tonic = pitchName(raw.tonic);
        const scale = SCALE_NAMES.includes(raw.scale) ? (raw.scale as ScaleName) : null;
        return tonic && scale && scaleNotes(tonic, scale) ? { ...base, widget: "keyboard", show: "scale", tonic, scale } : null;
      }
      if (raw.show === "chord") {
        const root = pitchName(raw.root);
        const chord = CHORD_NAMES.includes(raw.chord) ? (raw.chord as ChordName) : null;
        return root && chord && chordNotes(root, chord) ? { ...base, widget: "keyboard", show: "chord", root, chord } : null;
      }
      if (raw.show === "progression") {
        const tonic = pitchName(raw.tonic);
        const mode = raw.mode in KEY_MODES ? (raw.mode as KeyMode) : null;
        const chords = list(raw.chords, 2, 8, (c) => text(c, 6));
        if (!tonic || !mode || !chords) return null;
        const computed = progressionChords(tonic, mode, chords);
        // A numeral whose case or mark disagrees with the key (a "v" in C major) is a wrong claim.
        if (!computed || !numeralsAgree(chords, computed)) return null;
        return { ...base, widget: "keyboard", show: "progression", tonic, mode, chords: computed.map((c) => c.numeral) };
      }
      return null;
    }
    case "graph": {
      const x = list(raw.x, 2, 2, (v) => num(v, -1e6, 1e6));
      if (!x || x[0] >= x[1]) return null;
      const y = raw.y === undefined ? undefined : list(raw.y, 2, 2, (v) => num(v, -1e9, 1e9));
      if (y === null || (y && y[0] >= y[1])) return null;
      const params = list(raw.params ?? [], 0, 3, (p) => {
        const name = typeof p?.name === "string" && /^[a-wyzA-Z]$/.test(p.name) && p.name !== "e" ? p.name : null;
        const min = num(p?.min, -1e6, 1e6);
        const max = num(p?.max, -1e6, 1e6);
        if (!name || min === null || max === null || min >= max) return null;
        const value = num(p?.value, min, max);
        const step = num(p?.step ?? (max - min) / 100, 1e-9, max - min);
        return value === null || step === null ? null : { name, min, max, value, step };
      });
      if (!params || new Set(params.map((p) => p.name)).size !== params.length) return null;
      const names = params.map((p) => p.name);
      const functions = list(raw.functions, 1, 3, (f) => {
        const formula = text(f?.formula, 160);
        const label = optionalText(f?.label, 40);
        if (!formula || label === null) return null;
        const fn = compile(formula, names);
        if (!fn) return null;
        // It must plot: finite at most of the range with the starting values.
        const vars = Object.fromEntries(params.map((p) => [p.name, p.value]));
        let finite = 0;
        for (let i = 0; i <= 40; i++) if (Number.isFinite(fn({ ...vars, x: x[0] + ((x[1] - x[0]) * i) / 40 }))) finite++;
        if (finite < 20) return null;
        return label ? { formula, label } : { formula };
      });
      if (!functions) return null;
      return { ...base, widget: "graph", functions, params, x: [x[0], x[1]], ...(y ? { y: [y[0], y[1]] as [number, number] } : {}) };
    }
    case "projectile": {
      const speed = num(raw.speed, 1, 100);
      const angle = num(raw.angle, 1, 89);
      const gravity = raw.gravity === undefined ? EARTH_G : num(raw.gravity, 0.5, 30);
      return speed && angle && gravity ? { ...base, widget: "projectile", speed, angle, gravity } : null;
    }
    case "pendulum": {
      const length = num(raw.length, 0.1, 20);
      const gravity = raw.gravity === undefined ? EARTH_G : num(raw.gravity, 0.5, 30);
      return length && gravity ? { ...base, widget: "pendulum", length, gravity } : null;
    }
    case "wave": {
      const amplitude = num(raw.amplitude, 0.1, 10);
      const wavelength = num(raw.wavelength, 0.1, 10);
      const frequency = num(raw.frequency, 0.1, 5);
      return amplitude && wavelength && frequency ? { ...base, widget: "wave", amplitude, wavelength, frequency } : null;
    }
    case "circuit": {
      const voltage = num(raw.voltage, 0.5, 240);
      const resistors = list(raw.resistors, 2, 2, (r) => num(r, 1, 1e6));
      const arrangement = raw.arrangement === "series" || raw.arrangement === "parallel" ? raw.arrangement : null;
      return voltage && resistors && arrangement
        ? { ...base, widget: "circuit", voltage, resistors: [resistors[0], resistors[1]], arrangement }
        : null;
    }
    case "atom": {
      const element = typeof raw.element === "number" && Number.isInteger(raw.element) ? num(raw.element, 1, 20) : null;
      return element ? { ...base, widget: "atom", element } : null;
    }
    case "map": {
      const countries = list(raw.countries ?? [], 0, 30, (c) => {
        const name = COUNTRY_NAMES.includes(c?.name) ? (c.name as string) : null;
        const note = optionalText(c?.note, 160);
        return name && note !== null ? (note ? { name, note } : { name }) : null;
      });
      const places = list(raw.places ?? [], 0, 12, (p) => {
        const name = text(p?.name, 60);
        const lat = num(p?.lat, -90, 90);
        const lon = num(p?.lon, -180, 180);
        const note = optionalText(p?.note, 160);
        return name && lat !== null && lon !== null && note !== null ? { name, lat, lon, ...(note ? { note } : {}) } : null;
      });
      if (!countries || !places || countries.length + places.length === 0) return null;
      return { ...base, widget: "map", countries, places };
    }
    case "timeline": {
      const events = list(raw.events, 2, 12, (e) => {
        const year = typeof e?.year === "number" && Number.isInteger(e.year) ? num(e.year, -5000, 2100) : null;
        const end = e?.end === undefined ? undefined : typeof e.end === "number" && Number.isInteger(e.end) ? num(e.end, -5000, 2100) : null;
        const label = text(e?.label, 60);
        const detail = optionalText(e?.detail, 240);
        if (year === null || end === null || !label || detail === null || (end !== undefined && end < year)) return null;
        return { year, label, ...(end !== undefined ? { end } : {}), ...(detail ? { detail } : {}) };
      });
      if (!events) return null;
      events.sort((a, b) => a.year - b.year);
      return { ...base, widget: "timeline", events };
    }
    case "sketch": {
      const brief = text(raw.brief, 400);
      const code = typeof raw.code === "string" && raw.code.length > 0 && raw.code.length <= 30_000 ? raw.code : null;
      if (!brief || (withCode && !code)) return null;
      return { ...base, widget: "sketch", brief, code: code ?? "" };
    }
    default:
      return null;
  }
}

export function parseInteractives(raw: unknown, options?: { withCode?: boolean }): Interactive[] {
  if (!Array.isArray(raw)) return [];
  const out = raw.map((r) => parseInteractive(r, options)).filter((d): d is Interactive => d !== null);
  // One sketch at most: they cost the most to write and to check.
  const firstSketch = out.findIndex((d) => d.widget === "sketch");
  return out.filter((d, i) => d.widget !== "sketch" || i === firstSketch).slice(0, MAX_INTERACTIVES);
}

export function formatNumber(value: number, digits = 2): string {
  return value.toLocaleString("en-US", { maximumFractionDigits: digits });
}

export function formatYear(year: number): string {
  return year < 0 ? `${-year} BCE` : year < 1000 ? `${year} CE` : String(year);
}

/**
 * What a piece shows, as plain lines: the PDF export prints these, and they describe the piece to
 * anyone who can't use it. Every value is computed the same way the widget computes it.
 */
export function describeInteractive(d: Interactive): string[] {
  switch (d.widget) {
    case "keyboard": {
      if (d.show === "scale") return [`${d.tonic} ${d.scale}: ${scaleNotes(d.tonic, d.scale)!.map((n) => n.name).join(" ")}`];
      if (d.show === "chord") return [`${chordSymbol(d.root, d.chord)} (${d.root} ${d.chord}): ${chordNotes(d.root, d.chord)!.map((n) => n.name).join(" ")}`];
      const chords = progressionChords(d.tonic, d.mode, d.chords)!;
      return [`${d.tonic} ${d.mode}: ${chords.map((c) => `${c.numeral} (${c.symbol})`).join(", ")}`];
    }
    case "graph":
      return [
        ...d.functions.map((f) => `${f.label ? `${f.label}: ` : ""}y = ${f.formula}`),
        ...d.params.map((p) => `${p.name} from ${formatNumber(p.min)} to ${formatNumber(p.max)}, starting at ${formatNumber(p.value)}`),
      ];
    case "projectile": {
      const { range, height, time } = projectile(d.speed, d.angle, d.gravity);
      return [
        `Launched at ${formatNumber(d.speed)} m/s and ${formatNumber(d.angle)}°, with g = ${formatNumber(d.gravity)} m/s² and no air resistance:`,
        `range ${formatNumber(range, 1)} m, highest point ${formatNumber(height, 1)} m, time in the air ${formatNumber(time, 2)} s.`,
      ];
    }
    case "pendulum":
      return [`A ${formatNumber(d.length)} m pendulum with g = ${formatNumber(d.gravity)} m/s² swings with a period of ${formatNumber(pendulumPeriod(d.length, d.gravity), 2)} s (small swings).`];
    case "wave":
      return [
        `Amplitude ${formatNumber(d.amplitude)} m, wavelength ${formatNumber(d.wavelength)} m, frequency ${formatNumber(d.frequency)} Hz:`,
        `speed ${formatNumber(d.wavelength * d.frequency)} m/s, period ${formatNumber(1 / d.frequency, 3)} s.`,
      ];
    case "circuit": {
      const c = circuit(d.voltage, d.resistors, d.arrangement);
      return [
        `${formatNumber(d.voltage)} V across ${formatNumber(d.resistors[0])} Ω and ${formatNumber(d.resistors[1])} Ω in ${d.arrangement}:`,
        `total resistance ${formatNumber(c.total)} Ω, current from the source ${formatNumber(c.current, 4)} A.`,
      ];
    }
    case "atom": {
      const e = ELEMENTS[d.element - 1];
      return [`${e.name} (${e.symbol}), atomic number ${e.z}: shells ${shells(e.z).join(", ")}; ${configuration(e.z)}.`];
    }
    case "map":
      return [
        ...d.countries.map((c) => (c.note ? `${c.name}: ${c.note}` : c.name)),
        ...d.places.map((p) => `${p.name} (${formatNumber(Math.abs(p.lat), 2)}°${p.lat >= 0 ? "N" : "S"}, ${formatNumber(Math.abs(p.lon), 2)}°${p.lon >= 0 ? "E" : "W"})${p.note ? `: ${p.note}` : ""}`),
      ];
    case "timeline":
      return d.events.map((e) => `${formatYear(e.year)}${e.end !== undefined ? `–${formatYear(e.end)}` : ""}: ${e.label}${e.detail ? `. ${e.detail}` : ""}`);
    case "sketch":
      return [d.brief];
  }
}

export function projectile(speed: number, angleDeg: number, g: number) {
  const a = (angleDeg * Math.PI) / 180;
  const time = (2 * speed * Math.sin(a)) / g;
  return { time, range: (speed * speed * Math.sin(2 * a)) / g, height: (speed * Math.sin(a)) ** 2 / (2 * g) };
}

export function pendulumPeriod(length: number, g: number): number {
  return 2 * Math.PI * Math.sqrt(length / g);
}

export function circuit(voltage: number, [r1, r2]: [number, number], arrangement: "series" | "parallel") {
  if (arrangement === "series") {
    const total = r1 + r2;
    const current = voltage / total;
    return { total, current, branch: [current, current], drop: [current * r1, current * r2] };
  }
  const total = (r1 * r2) / (r1 + r2);
  return { total, current: voltage / total, branch: [voltage / r1, voltage / r2], drop: [voltage, voltage] };
}
