// The binder's shape and what is laid on its pages: geometry constants, the default arrangement,
// undo history and saving to this browser.

import { PAPER } from "@/components/landing/PaperObjects";
import { getDef, rng, type Category, listDefs } from "./scraps";

// ---------- geometry, in binder units (a page is 1 wide) ----------

export const PAGE_W = 1;
export const PAGE_H = 1.36;
/** Gap between the coil's axis and the page's inner edge. */
export const GUT = 0.01;
/** Coil radius: the holes sit on the coil, so a page turns around the coil's axis. */
export const RING_R = 0.034;
/** Spacing of the punched holes, and how far the coil rises in one turn. */
export const COIL_PITCH = 0.04;
/** Thickness of one sheet, and the height of the lowest stack above the table. */
export const DZ = 0.0026;
export const PIVOT_Z = 0.004;
/** Thickness of a cover board. */
export const COVER_T = 0.005;
/** Room around the paper for pieces that hang off it, and for the tabs. */
export const MARGIN = 0.17;
export const TAB_OUT = 0.13;
export const TAB_H = 0.16;

export const PAGE_COUNT = 8;
/** The covers sit this far above and below the coil's axis when the book is closed. */
export const COVER_D = (PIVOT_Z + (PAGE_COUNT + 1) * DZ + COVER_T) / 2;
/** First page of each section; a section's tab is on that page. */
export const SECTION_START = [0, 2, 4, 5, 7];
export const SECTION_NAMES: string[] = ["Optics", "Places", "Specimens", "Correspondence", "Loose ends"];

/** Names the sections after the learner's courses; a section without a course keeps a plain name. */
export function setSectionNames(names: string[]) {
  for (let i = 0; i < SECTION_NAMES.length; i++) {
    const n = names[i] ?? "Next course";
    SECTION_NAMES[i] = n.length > 34 ? `${n.slice(0, 33).trimEnd()}…` : n;
  }
}

/** Sides that belong to a section, in reading order. */
export function sidesOfSection(k: number): number[] {
  const first = SECTION_START[k];
  const end = k + 1 < SECTION_START.length ? SECTION_START[k + 1] : PAGE_COUNT;
  const out: number[] = [];
  for (let p = first; p < end; p++) out.push(1 + p * 2, 2 + p * 2);
  return out;
}
/** Kraft card: a paper stock, not an accent. */
export const KRAFT = "#c4a06c";
export const SECTION_COLORS: { fill: string; text: string }[] = [
  { fill: PAPER.marigold, text: PAPER.ink },
  { fill: PAPER.vermilion, text: PAPER.ink },
  { fill: PAPER.cobalt, text: PAPER.sheet },
  { fill: PAPER.sheet, text: PAPER.ink },
  { fill: KRAFT, text: PAPER.ink },
];
/** Paper per section: the archive changes stock between sections. */
export const SECTION_PAPER: { fill: string; rule: "grid" | "dots" | "plain" }[] = [
  { fill: "#f4f3ee", rule: "grid" },
  { fill: "#f6f2e8", rule: "plain" },
  { fill: "#dfe6ee", rule: "dots" },
  { fill: "#f0dfdc", rule: "plain" },
  { fill: "#f4f3ee", rule: "grid" },
];

/** Sides: 0 is the inside of the front cover, then each page's front and back, then the inside of the back cover. */
export const SIDE_COUNT = PAGE_COUNT * 2 + 2;

export function isLeftSide(side: number) {
  return side % 2 === 0;
}

export function pageOfSide(side: number): number | "front" | "back" {
  if (side === 0) return "front";
  if (side === SIDE_COUNT - 1) return "back";
  return Math.floor((side - 1) / 2);
}

export function sectionOfSide(side: number) {
  const p = pageOfSide(side);
  if (p === "front") return 0;
  if (p === "back") return SECTION_START.length - 1;
  let s = 0;
  SECTION_START.forEach((start, i) => {
    if (p >= start) s = i;
  });
  return s;
}

/** The tab carried by a side, if its page starts a section (a tab shows on both faces of its page). */
export function tabOfSide(side: number): number | null {
  const p = pageOfSide(side);
  if (typeof p !== "number") return null;
  const k = SECTION_START.indexOf(p);
  return k >= 0 ? k : null;
}

export function tabTop(k: number) {
  return 0.1 + k * 0.23;
}

// ---------- what is laid on the pages ----------

export interface Scrap {
  id: string;
  kind: string;
  /** Centre, in page units seen from the front of the side: x from the visible left edge, y from the top. */
  x: number;
  y: number;
  rot: number;
  scale: number;
  z: number;
}

const POOLS: Category[][] = [
  ["prints", "photos", "films", "prints", "stickers", "tickets"],
  ["photos", "photos", "tickets", "films", "envelopes", "stickers"],
  ["photos", "envelopes", "tickets", "fabric", "stickers", "prints"],
  ["envelopes", "prints", "tickets", "photos", "stickers", "tickets"],
  ["fabric", "photos", "prints", "films", "stickers", "tickets"],
];

const PREFERRED: Record<number, string[]> = {
  0: ["print-prism", "print-blueprint", "photo-iris", "print-lattice", "film-strip", "sticker-check"],
  1: ["photo-horizon", "photo-dunes", "photo-blocks", "ticket-admit", "film-slide", "env-airmail", "photo-tide"],
  2: ["photo-leaf", "env-glassine", "ticket-tag", "sticker-specimen", "fabric-linen", "ticket-datedue"],
  3: ["env-airmail", "env-kraft", "ticket-receipt", "print-note", "ticket-barcode", "sticker-seal"],
  4: ["fabric-gingham", "fabric-ticking", "film-negative", "photo-moon", "print-grid", "print-theorem", "sticker-star", "sticker-bolt", "sticker-mark"],
};

const CELLS: [number, number][] = [
  [0.29, 0.3],
  [0.71, 0.32],
  [0.3, 0.7],
  [0.7, 0.71],
  [0.32, 1.06],
  [0.69, 1.07],
];

let idSeq = 0;
export function newId() {
  idSeq += 1;
  return `s${Date.now().toString(36)}${idSeq.toString(36)}${Math.floor(Math.random() * 1e4).toString(36)}`;
}

function defaultSide(side: number): Scrap[] {
  const r = rng(side * 977 + 13);
  const section = sectionOfSide(side);
  const left = isLeftSide(side);
  const preferred = PREFERRED[section];
  const pool = POOLS[section];
  const out: Scrap[] = [];
  let z = 1;
  const used = new Set<string>();

  const order = [...preferred].sort(() => r() - 0.5);
  const pick = (i: number): string => {
    const fromPreferred = order[i % order.length];
    if (!used.has(fromPreferred) && !fromPreferred.startsWith("sticker") && !fromPreferred.startsWith("tape")) return fromPreferred;
    const cat = pool[(side + i) % pool.length];
    const options = listDefs(cat).filter((d) => !used.has(d.id) && !d.id.startsWith("upload"));
    return options.length ? options[Math.floor(r() * options.length)].id : fromPreferred;
  };

  const cells = [...CELLS].sort(() => r() - 0.5);
  const mainCount = 4 + (r() > 0.5 ? 1 : 0);
  for (let i = 0; i < mainCount; i++) {
    const kind = pick(i);
    const def = getDef(kind);
    if (!def || def.category === "stickers" || def.category === "tapes") continue;
    used.add(kind);
    const [cx, cy] = cells[i];
    const fit = Math.min(1.05, 0.5 / def.w, 0.42 / def.h);
    const scrap: Scrap = {
      id: newId(),
      kind,
      x: cx + (r() - 0.5) * 0.08,
      y: cy + (r() - 0.5) * 0.08,
      rot: (r() - 0.5) * 0.16,
      scale: fit * (0.86 + r() * 0.18),
      z: z++,
    };
    out.push(scrap);
    // Tape the larger paper pieces down at the top edge.
    if ((def.category === "photos" || def.category === "prints") && r() > 0.35) {
      const tapes = ["tape-masking", "tape-clear", "tape-washi-stripe", "tape-duct", "tape-gaffer", "tape-washi-dot"];
      const t = tapes[Math.floor(r() * tapes.length)];
      const dy = (def.h * scrap.scale) / 2;
      out.push({
        id: newId(),
        kind: t,
        x: scrap.x + Math.sin(scrap.rot) * dy + (r() - 0.5) * 0.06,
        y: scrap.y - Math.cos(scrap.rot) * dy,
        rot: scrap.rot + (r() - 0.5) * 0.5,
        scale: 0.7 + r() * 0.2,
        z: z++,
      });
    }
  }

  // A piece hanging off the bottom edge, as in a well-used binder. (Never the outer edge: it would hide the tabs.)
  if (r() > 0.45) {
    const hangers = ["fabric-gingham", "ticket-receipt", "ticket-barcode", "fabric-ticking", "ticket-admit", "film-strip"];
    const kind = hangers[(side + Math.floor(r() * 3)) % hangers.length];
    const def = getDef(kind)!;
    out.push({
      id: newId(),
      kind,
      x: left ? 0.2 + r() * 0.45 : 0.35 + r() * 0.45,
      y: 1.3,
      rot: (r() - 0.5) * 0.3,
      scale: Math.min(1, 0.5 / Math.max(def.w, def.h)) * 1.1,
      z: z++,
    });
  }

  // One or two stickers on top.
  const stickers = listDefs("stickers");
  const n = 1 + (r() > 0.6 ? 1 : 0);
  for (let i = 0; i < n; i++) {
    const def = stickers[(side * 5 + i * 3) % stickers.length];
    out.push({
      id: newId(),
      kind: def.id,
      x: 0.15 + r() * 0.7,
      y: 0.15 + r() * 1.05,
      rot: (r() - 0.5) * 0.6,
      scale: 1,
      z: z++,
    });
  }

  if (r() > 0.6) {
    const host = out[0];
    out.push({
      id: newId(),
      kind: "clip-paper",
      x: host.x - 0.08,
      y: host.y - (getDef(host.kind)!.h * host.scale) / 2 + 0.03,
      rot: host.rot,
      scale: 1,
      z: z++,
    });
  }
  return out;
}

export function defaultLayout(): Scrap[][] {
  return Array.from({ length: SIDE_COUNT }, (_, side) => defaultSide(side));
}

// ---------- store ----------

const LAYOUT_KEY = "1lab:binder:layout:v1";
const UPLOADS_KEY = "1lab:binder:uploads:v1";
const HISTORY_LIMIT = 60;

export type Change = number[] | "all";

/** Where a store keeps its arrangement and how it lays the pages out fresh. */
export interface LayoutSource {
  key: string;
  build: () => Scrap[][];
}

export class BinderStore {
  sides: Scrap[][];
  private history: string[] = [];
  private listeners = new Set<(c: Change) => void>();
  private saveTimer: number | undefined;
  private source: LayoutSource;

  constructor(source: LayoutSource = { key: LAYOUT_KEY, build: defaultLayout }) {
    this.source = source;
    this.sides = this.load() ?? source.build();
  }

  private load(): Scrap[][] | null {
    try {
      const raw = localStorage.getItem(this.source.key);
      if (!raw) return null;
      const parsed = JSON.parse(raw) as { sides?: Scrap[][] };
      if (!Array.isArray(parsed.sides) || parsed.sides.length !== SIDE_COUNT) return null;
      // Pieces whose source is gone (a deleted note, say) drop out; new ones join where a fresh layout puts them.
      const sides = parsed.sides.map((side) => side.filter((s) => getDef(s.kind)));
      const have = new Set(sides.flat().map((s) => s.kind));
      this.source.build().forEach((fresh, side) => {
        for (const s of fresh) {
          if (s.kind.startsWith("a:") && !have.has(s.kind)) sides[side].push({ ...s, z: sides[side].length + 1 });
        }
      });
      return sides;
    } catch {
      return null;
    }
  }

  private persist() {
    window.clearTimeout(this.saveTimer);
    this.saveTimer = window.setTimeout(() => {
      try {
        localStorage.setItem(this.source.key, JSON.stringify({ sides: this.sides }));
      } catch {
        // Storage full or blocked: the binder keeps working for this visit.
      }
    }, 300);
  }

  subscribe(fn: (c: Change) => void) {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }

  private emit(c: Change) {
    this.listeners.forEach((fn) => fn(c));
    this.persist();
  }

  get canUndo() {
    return this.history.length > 0;
  }

  /** Call before a change the visitor may want to undo. */
  checkpoint() {
    this.history.push(JSON.stringify(this.sides));
    if (this.history.length > HISTORY_LIMIT) this.history.shift();
  }

  undo() {
    const prev = this.history.pop();
    if (!prev) return;
    this.sides = JSON.parse(prev);
    this.emit("all");
  }

  reset() {
    this.checkpoint();
    this.sides = this.source.build();
    this.emit("all");
  }

  find(id: string): { side: number; scrap: Scrap } | null {
    for (let side = 0; side < this.sides.length; side++) {
      const scrap = this.sides[side].find((s) => s.id === id);
      if (scrap) return { side, scrap };
    }
    return null;
  }

  topZ(side: number) {
    return this.sides[side].reduce((m, s) => Math.max(m, s.z), 0);
  }

  add(side: number, scrap: Scrap) {
    this.sides[side] = [...this.sides[side], scrap];
    this.emit([side]);
  }

  update(id: string, patch: Partial<Scrap>) {
    const hit = this.find(id);
    if (!hit) return;
    Object.assign(hit.scrap, patch);
    this.emit([hit.side]);
  }

  moveToSide(id: string, toSide: number) {
    const hit = this.find(id);
    if (!hit || hit.side === toSide) return;
    this.sides[hit.side] = this.sides[hit.side].filter((s) => s.id !== id);
    hit.scrap.z = this.topZ(toSide) + 1;
    this.sides[toSide] = [...this.sides[toSide], hit.scrap];
    this.emit([hit.side, toSide]);
  }

  remove(id: string) {
    const hit = this.find(id);
    if (!hit) return;
    this.sides[hit.side] = this.sides[hit.side].filter((s) => s.id !== id);
    this.emit([hit.side]);
  }

  /** Swap with the next piece above (dir 1) or below (dir -1). */
  restack(id: string, dir: 1 | -1) {
    const hit = this.find(id);
    if (!hit) return;
    const sorted = [...this.sides[hit.side]].sort((a, b) => a.z - b.z);
    const i = sorted.findIndex((s) => s.id === id);
    const j = i + dir;
    if (j < 0 || j >= sorted.length) return;
    const z = sorted[i].z;
    sorted[i].z = sorted[j].z;
    sorted[j].z = z;
    if (sorted[i].z === sorted[j].z) sorted[i].z += dir;
    this.emit([hit.side]);
  }
}

// ---------- the visitor's own photos ----------

export interface Upload {
  id: string;
  url: string;
}

export function loadUploads(): Upload[] {
  try {
    const raw = localStorage.getItem(UPLOADS_KEY);
    return raw ? (JSON.parse(raw) as Upload[]) : [];
  } catch {
    return [];
  }
}

/** Returns false when the browser has no room left to keep the photo. */
export function saveUploads(list: Upload[]): boolean {
  try {
    localStorage.setItem(UPLOADS_KEY, JSON.stringify(list));
    return true;
  } catch {
    return false;
  }
}

/** Shrinks a picked file to a JPEG small enough to keep in the browser. */
export async function fileToUpload(file: File): Promise<Upload> {
  const bitmap = await createImageBitmap(file);
  const max = 900;
  const k = Math.min(1, max / Math.max(bitmap.width, bitmap.height));
  const c = document.createElement("canvas");
  c.width = Math.round(bitmap.width * k);
  c.height = Math.round(bitmap.height * k);
  c.getContext("2d")!.drawImage(bitmap, 0, 0, c.width, c.height);
  bitmap.close();
  return { id: `upload-${newId()}`, url: c.toDataURL("image/jpeg", 0.82) };
}

export function loadImage(url: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = reject;
    img.src = url;
  });
}
