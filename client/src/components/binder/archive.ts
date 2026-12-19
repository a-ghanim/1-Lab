// The learner's own archive: their latest courses, one per section, with the notes, bookmarks and
// flashcards they kept, drawn as pieces of paper and laid out on the section's pages.

import { PAPER } from "@/components/landing/PaperObjects";
import {
  PAGE_W,
  SECTION_START,
  SIDE_COUNT,
  newId,
  setSectionNames,
  sidesOfSection,
  type LayoutSource,
  type Scrap,
} from "./model";
import { getDef, grain, listDefs, registerDef, rng, type ScrapDef } from "./scraps";

export interface ArchiveCourse {
  id: string;
  title: string;
  createdAt: string | number | null;
  modules: { id: string; title: string; completed: boolean }[];
  notes: { id: string; moduleId: string; content: string }[];
  bookmarks: { id: string; moduleId: string }[];
  flashcards: { id: string; moduleId: string; front: string; back: string }[];
}

export interface Archive {
  courses: ArchiveCourse[];
}

/** The signed-in learner's archive, or null when nobody is signed in or it can't be fetched. */
export async function fetchArchive(): Promise<Archive | null> {
  try {
    const res = await fetch("/api/archive", { credentials: "include" });
    if (!res.ok) return null;
    const data = (await res.json()) as Archive;
    return Array.isArray(data.courses) ? data : null;
  } catch {
    return null;
  }
}

const { sheet, ink, vermilion, cobalt } = PAPER;
const MONO = "ui-monospace, 'SFMono-Regular', Menlo, Consolas, monospace";
const SANS = "Inter, -apple-system, BlinkMacSystemFont, sans-serif";
const HAND = "'Bricolage Grotesque', Inter, sans-serif";

/** Splits text into at most `max` lines that fit `width`, ending in an ellipsis when it runs over. */
function wrap(ctx: CanvasRenderingContext2D, text: string, width: number, max: number): string[] {
  const words = text.replace(/\s+/g, " ").trim().split(" ");
  const lines: string[] = [];
  let line = "";
  for (let i = 0; i < words.length; i++) {
    const next = line ? `${line} ${words[i]}` : words[i];
    if (ctx.measureText(next).width <= width || !line) {
      line = next;
      continue;
    }
    lines.push(line);
    line = words[i];
    if (lines.length === max) {
      line = "";
      let last = lines[max - 1];
      while (last && ctx.measureText(`${last}…`).width > width) last = last.slice(0, -1);
      lines[max - 1] = `${last.trimEnd()}…`;
      return lines;
    }
  }
  if (line) lines.push(line);
  // A single word too long for the line is cut.
  return lines.map((l) => {
    if (ctx.measureText(l).width <= width) return l;
    let t = l;
    while (t && ctx.measureText(`${t}…`).width > width) t = t.slice(0, -1);
    return `${t}…`;
  });
}

function fitLine(ctx: CanvasRenderingContext2D, text: string, width: number) {
  return wrap(ctx, text, width, 1)[0] ?? "";
}

function formatDate(v: string | number | null) {
  if (v === null) return "";
  const d = new Date(typeof v === "number" && v < 1e12 ? v * 1000 : v);
  if (Number.isNaN(d.getTime())) return "";
  return d.toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" }).toUpperCase();
}

const two = (n: number) => String(n).padStart(2, "0");

// ---------- the pieces ----------

function courseCard(c: ArchiveCourse, k: number): ScrapDef {
  const w = 0.68;
  const h = 0.36;
  return {
    id: `a:course:${c.id}`,
    category: "notes",
    w,
    h,
    draw(ctx, W, H) {
      const u = W / w;
      ctx.fillStyle = "#fbf9f2";
      ctx.fillRect(0, 0, W, H);
      ctx.fillStyle = cobalt;
      ctx.fillRect(0, 0, W, 0.012 * u);
      const pad = 0.04 * u;
      ctx.fillStyle = "rgba(29,29,27,0.55)";
      ctx.font = `500 ${0.02 * u}px ${MONO}`;
      ctx.textBaseline = "top";
      ctx.fillText(`COURSE ${two(k + 1)}`, pad, pad);
      const date = formatDate(c.createdAt);
      if (date) {
        ctx.textAlign = "right";
        ctx.fillText(`STARTED ${date}`, W - pad, pad);
        ctx.textAlign = "left";
      }
      ctx.fillStyle = ink;
      ctx.font = `700 ${0.052 * u}px ${HAND}`;
      const lines = wrap(ctx, c.title, W - pad * 2, 3);
      lines.forEach((l, i) => ctx.fillText(l, pad, pad + 0.045 * u + i * 0.06 * u));
      // Progress: one box per module.
      const done = c.modules.filter((m) => m.completed).length;
      const total = c.modules.length;
      const y = H - pad - 0.03 * u;
      ctx.font = `500 ${0.022 * u}px ${SANS}`;
      ctx.fillStyle = "rgba(29,29,27,0.75)";
      ctx.textBaseline = "alphabetic";
      ctx.fillText(total ? `${done} of ${total} modules done` : "No modules yet", pad, y - 0.012 * u);
      const box = Math.min(0.028 * u, (W - pad * 2) / Math.max(total, 1) - 0.006 * u);
      c.modules.forEach((m, i) => {
        const x = pad + i * (box + 0.006 * u);
        ctx.strokeStyle = "rgba(29,29,27,0.6)";
        ctx.lineWidth = Math.max(1, 0.002 * u);
        ctx.strokeRect(x, y, box, box);
        if (m.completed) {
          ctx.fillStyle = ink;
          ctx.fillRect(x + box * 0.18, y + box * 0.18, box * 0.64, box * 0.64);
        }
      });
      grain(ctx, W, H, 0.05);
    },
  };
}

function contentsCard(c: ArchiveCourse): ScrapDef {
  const shown = c.modules.slice(0, 14);
  const w = 0.46;
  const h = 0.1 + 0.042 * Math.max(shown.length, 1);
  return {
    id: `a:contents:${c.id}`,
    category: "notes",
    w,
    h,
    draw(ctx, W, H) {
      const u = W / w;
      ctx.fillStyle = sheet;
      ctx.fillRect(0, 0, W, H);
      const pad = 0.035 * u;
      ctx.fillStyle = "rgba(29,29,27,0.55)";
      ctx.font = `600 ${0.02 * u}px ${MONO}`;
      ctx.textBaseline = "top";
      ctx.fillText("CONTENTS", pad, pad);
      ctx.font = `500 ${0.022 * u}px ${SANS}`;
      shown.forEach((m, i) => {
        const y = pad + 0.045 * u + i * 0.042 * u;
        ctx.strokeStyle = "rgba(29,29,27,0.6)";
        ctx.lineWidth = Math.max(1, 0.002 * u);
        const b = 0.018 * u;
        ctx.strokeRect(pad, y + 0.002 * u, b, b);
        if (m.completed) {
          ctx.strokeStyle = vermilion;
          ctx.lineWidth = 0.004 * u;
          ctx.beginPath();
          ctx.moveTo(pad + b * 0.15, y + b * 0.55);
          ctx.lineTo(pad + b * 0.45, y + b * 0.95);
          ctx.lineTo(pad + b * 1.1, y - b * 0.1);
          ctx.stroke();
        }
        ctx.fillStyle = m.completed ? "rgba(29,29,27,0.5)" : ink;
        ctx.fillText(fitLine(ctx, `${two(i + 1)}  ${m.title}`, W - pad * 2 - b * 1.6), pad + b * 1.6, y);
      });
      if (c.modules.length > shown.length) {
        ctx.fillStyle = "rgba(29,29,27,0.5)";
        ctx.fillText(`+ ${c.modules.length - shown.length} more`, pad, H - pad - 0.02 * u);
      }
      grain(ctx, W, H, 0.05);
    },
  };
}

function noteCard(id: string, moduleTitle: string, content: string): ScrapDef {
  const w = 0.44;
  const h = 0.3;
  return {
    id: `a:note:${id}`,
    category: "notes",
    w,
    h,
    draw(ctx, W, H) {
      const u = W / w;
      ctx.fillStyle = "#fdfcf7";
      ctx.fillRect(0, 0, W, H);
      // Index-card rules: a red head line and blue lines below.
      const first = 0.07 * u;
      const gap = 0.034 * u;
      ctx.strokeStyle = "rgba(205,70,60,0.55)";
      ctx.lineWidth = Math.max(1, 0.0018 * u);
      ctx.beginPath();
      ctx.moveTo(0, first);
      ctx.lineTo(W, first);
      ctx.stroke();
      ctx.strokeStyle = "rgba(60,110,190,0.22)";
      for (let y = first + gap; y < H - 0.01 * u; y += gap) {
        ctx.beginPath();
        ctx.moveTo(0, y);
        ctx.lineTo(W, y);
        ctx.stroke();
      }
      const pad = 0.025 * u;
      ctx.fillStyle = "rgba(29,29,27,0.55)";
      ctx.font = `500 ${0.017 * u}px ${MONO}`;
      ctx.textBaseline = "alphabetic";
      ctx.fillText(fitLine(ctx, `NOTE · ${moduleTitle.toUpperCase()}`, W - pad * 2), pad, first - 0.014 * u);
      ctx.fillStyle = "#26324a";
      ctx.font = `500 ${0.024 * u}px ${HAND}`;
      const lines = wrap(ctx, content, W - pad * 2, Math.floor((H - first - 0.015 * u) / gap));
      lines.forEach((l, i) => ctx.fillText(l, pad, first + gap * (i + 1) - 0.007 * u));
      grain(ctx, W, H, 0.04);
    },
  };
}

function flashCard(id: string, front: string, back: string): ScrapDef {
  const w = 0.4;
  const h = 0.26;
  return {
    id: `a:card:${id}`,
    category: "notes",
    w,
    h,
    draw(ctx, W, H) {
      const u = W / w;
      ctx.fillStyle = "#fff8e2";
      ctx.fillRect(0, 0, W, H);
      const pad = 0.025 * u;
      // A "Q" in a circle.
      ctx.fillStyle = ink;
      ctx.beginPath();
      ctx.arc(pad + 0.018 * u, pad + 0.018 * u, 0.018 * u, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = "#fff8e2";
      ctx.font = `700 ${0.022 * u}px ${SANS}`;
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText("Q", pad + 0.018 * u, pad + 0.019 * u);
      ctx.textAlign = "left";
      ctx.fillStyle = "rgba(29,29,27,0.5)";
      ctx.font = `500 ${0.016 * u}px ${MONO}`;
      ctx.fillText("FLASHCARD", pad + 0.048 * u, pad + 0.019 * u);
      ctx.fillStyle = ink;
      ctx.font = `600 ${0.026 * u}px ${SANS}`;
      ctx.textBaseline = "top";
      const q = wrap(ctx, front, W - pad * 2, 3);
      q.forEach((l, i) => ctx.fillText(l, pad, pad + 0.05 * u + i * 0.032 * u));
      // The answer, below a fold line.
      const fold = H - 0.075 * u;
      ctx.setLineDash([0.008 * u, 0.006 * u]);
      ctx.strokeStyle = "rgba(29,29,27,0.3)";
      ctx.lineWidth = Math.max(1, 0.0015 * u);
      ctx.beginPath();
      ctx.moveTo(pad, fold);
      ctx.lineTo(W - pad, fold);
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.fillStyle = "rgba(29,29,27,0.7)";
      ctx.font = `500 ${0.019 * u}px ${SANS}`;
      wrap(ctx, `A: ${back}`, W - pad * 2, 2).forEach((l, i) => ctx.fillText(l, pad, fold + 0.012 * u + i * 0.024 * u));
      grain(ctx, W, H, 0.04);
    },
  };
}

function bookmarkRibbon(id: string, moduleTitle: string): ScrapDef {
  const w = 0.42;
  const h = 0.07;
  return {
    id: `a:mark:${id}`,
    category: "notes",
    w,
    h,
    lift: "sticker",
    draw(ctx, W, H) {
      const u = W / w;
      ctx.fillStyle = vermilion;
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.lineTo(W, 0);
      ctx.lineTo(W - H * 0.45, H / 2);
      ctx.lineTo(W, H);
      ctx.lineTo(0, H);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = ink;
      ctx.font = `600 ${0.018 * u}px ${MONO}`;
      ctx.textBaseline = "middle";
      ctx.fillText("BOOKMARK", 0.02 * u, H / 2);
      ctx.font = `600 ${0.022 * u}px ${SANS}`;
      const x = 0.13 * u;
      ctx.fillText(fitLine(ctx, moduleTitle, W - x - H * 0.6), x, H / 2);
      grain(ctx, W, H, 0.05);
    },
  };
}

function plainCard(id: string, title: string, body: string, w = 0.5, h = 0.3, fill = "#e9dcc2"): ScrapDef {
  return {
    id,
    category: "notes",
    w,
    h,
    draw(ctx, W, H) {
      const u = W / w;
      ctx.fillStyle = fill;
      ctx.fillRect(0, 0, W, H);
      const pad = 0.035 * u;
      ctx.fillStyle = ink;
      ctx.textBaseline = "top";
      ctx.font = `700 ${0.034 * u}px ${HAND}`;
      const t = wrap(ctx, title, W - pad * 2, 2);
      t.forEach((l, i) => ctx.fillText(l, pad, pad + i * 0.042 * u));
      ctx.fillStyle = "rgba(29,29,27,0.72)";
      ctx.font = `500 ${0.02 * u}px ${SANS}`;
      const top = pad + t.length * 0.042 * u + 0.016 * u;
      wrap(ctx, body, W - pad * 2, Math.floor((H - top - pad) / (0.028 * u))).forEach((l, i) =>
        ctx.fillText(l, pad, top + i * 0.028 * u),
      );
      grain(ctx, W, H, 0.06);
    },
  };
}

// ---------- links back into 1Lab ----------

const links = new Map<string, string>();

/** Where a piece of the archive leads in 1Lab, if anywhere. */
export function archiveLink(kind: string): string | null {
  return links.get(kind) ?? null;
}

// ---------- layout ----------

const SLOTS: [number, number][] = [
  [0.29, 0.29],
  [0.71, 0.31],
  [0.3, 0.68],
  [0.7, 0.7],
  [0.31, 1.06],
  [0.69, 1.08],
];

/**
 * Registers a piece for everything in the archive, names the sections after the courses and
 * returns how to lay the pages out. Pages for sections with no course hold an invitation instead.
 */
export function prepareArchive(archive: Archive): LayoutSource {
  links.clear();
  const courses = archive.courses.slice(0, SECTION_START.length);
  setSectionNames(courses.map((c) => c.title));

  const intro = plainCard(
    "a:intro",
    "Your field archive",
    "Your latest courses, one per tab: the notes you wrote, the modules you bookmarked and your flashcards. Rearrange them in stick mode. Select a piece and press open to go back to it.",
    0.62,
    0.34,
    "#efe6d2",
  );
  registerDef(intro);

  const plans = courses.map((c, k) => {
    const moduleIndex = new Map(c.modules.map((m, i) => [m.id, i]));
    const moduleTitle = (id: string) => c.modules.find((m) => m.id === id)?.title ?? "Module";
    const at = (moduleId: string) => {
      const i = moduleIndex.get(moduleId);
      return i === undefined ? `/courses/${c.id}` : `/courses/${c.id}?module=${i}`;
    };
    const head = [courseCard(c, k), contentsCard(c)];
    head.forEach((d) => links.set(d.id, `/courses/${c.id}`));
    const items: ScrapDef[] = [];
    for (const n of c.notes) {
      const d = noteCard(n.id, moduleTitle(n.moduleId), n.content);
      links.set(d.id, at(n.moduleId));
      items.push(d);
    }
    for (const f of c.flashcards) {
      const d = flashCard(f.id, f.front, f.back);
      links.set(d.id, at(f.moduleId));
      items.push(d);
    }
    for (const b of c.bookmarks) {
      const d = bookmarkRibbon(b.id, moduleTitle(b.moduleId));
      links.set(d.id, at(b.moduleId));
      items.push(d);
    }
    [...head, ...items].forEach(registerDef);
    return { head, items };
  });

  const empties = Array.from({ length: SECTION_START.length - courses.length }, (_, i) => {
    const d = plainCard(
      `a:empty:${courses.length + i}`,
      "Room for your next course",
      "Make a course in 1Lab and it gets a tab here, with your notes, bookmarks and flashcards from it.",
    );
    registerDef(d);
    return d;
  });

  const build = (): Scrap[][] => {
    const sides: Scrap[][] = Array.from({ length: SIDE_COUNT }, () => []);
    const stickers = listDefs("stickers");
    const place = (side: number, kind: string, x: number, y: number, r: () => number, box: [number, number] = [0.44, 0.34]) => {
      const def = getDef(kind);
      if (!def) return;
      const scale = Math.min(1, box[0] / def.w, box[1] / def.h);
      sides[side].push({
        id: newId(),
        kind,
        x: x + (r() - 0.5) * 0.03,
        y: y + (r() - 0.5) * 0.03,
        rot: (r() - 0.5) * 0.09,
        scale,
        z: sides[side].length + 1,
      });
    };
    const decorate = (side: number, r: () => number) => {
      const s = stickers[Math.floor(r() * stickers.length)];
      if (s && r() > 0.35) place(side, s.id, 0.15 + r() * 0.7, 1.22 + r() * 0.06, r);
    };

    const r0 = rng(7);
    place(0, intro.id, PAGE_W / 2, 0.36, r0, [0.7, 0.4]);
    sides[0].push({ id: newId(), kind: "tape-masking", x: 0.5, y: 0.19, rot: 0.04, scale: 0.8, z: 9 });

    for (let k = 0; k < SECTION_START.length; k++) {
      const sectionSides = sidesOfSection(k);
      const plan = plans[k];
      if (!plan) {
        const r = rng(k * 131 + 3);
        place(sectionSides[0], empties[k - plans.length].id, 0.5, 0.5, r, [0.6, 0.4]);
        continue;
      }
      const [card, contents] = plan.head;
      const queue = [...plan.items];
      sectionSides.forEach((side, i) => {
        const r = rng(side * 977 + 41);
        let slots = SLOTS;
        if (i === 0) {
          place(side, card.id, 0.5, 0.25, r, [0.7, 0.38]);
          sides[side].push({ id: newId(), kind: "tape-clear", x: 0.5 + (r() - 0.5) * 0.1, y: 0.07, rot: (r() - 0.5) * 0.2, scale: 0.75, z: 99 });
          place(side, contents.id, 0.3, 0.85, r, [0.44, 0.62]);
          slots = [SLOTS[3], SLOTS[5]];
        }
        for (const [x, y] of slots) {
          const next = queue.shift();
          if (!next) break;
          place(side, next.id, x, y, r);
        }
        decorate(side, r);
      });
      // Whatever did not fit stays in the tray under "your notes".
    }
    return sides;
  };

  return { key: `1lab:binder:archive:v1:${courses.map((c) => c.id).join(",")}`, build };
}
