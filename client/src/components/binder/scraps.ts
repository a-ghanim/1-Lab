// The scrap library: every piece is drawn procedurally on a canvas, so the binder ships no images.
// Sizes are in binder units (a page is 1 wide and PAGE_H tall); drawing happens in pixels.

import { PAPER } from "@/components/landing/PaperObjects";

export const CATEGORIES = [
  { id: "photos", label: "photos" },
  { id: "prints", label: "prints" },
  { id: "films", label: "films" },
  { id: "tapes", label: "tapes" },
  { id: "tickets", label: "tickets & receipts" },
  { id: "envelopes", label: "envelopes" },
  { id: "stickers", label: "stickers" },
  { id: "fabric", label: "fabric" },
  { id: "notes", label: "your notes" },
] as const;

export type Category = (typeof CATEGORIES)[number]["id"];

type Draw = (ctx: CanvasRenderingContext2D, w: number, h: number) => void;

export interface ScrapDef {
  id: string;
  category: Category;
  /** Size in binder units. */
  w: number;
  h: number;
  draw: Draw;
  /** How the piece lifts off the page. Tape sits flat; paper lifts a little. */
  lift?: "paper" | "tape" | "sticker";
}

const { sheet, ink, vermilion, cobalt, marigold } = PAPER;
const KRAFT = "#c4a06c";

/** A paper colour at an opacity, for ink that has soaked in or worn. */
function tint(hex: string, a: number) {
  const n = parseInt(hex.slice(1), 16);
  return `rgba(${n >> 16},${(n >> 8) & 255},${n & 255},${a})`;
}
const CREAM = "#efe8d8";
const MONO = "ui-monospace, 'SFMono-Regular', Menlo, Consolas, monospace";
const SANS = "Inter, -apple-system, BlinkMacSystemFont, sans-serif";
const HAND = "'Bricolage Grotesque', Inter, sans-serif";
const SERIF = "Georgia, 'Times New Roman', serif";

// ---------- helpers ----------

export function rng(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function hash(s: string) {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  return h >>> 0;
}

let noiseCanvas: HTMLCanvasElement | null = null;
function noise(): HTMLCanvasElement {
  if (noiseCanvas) return noiseCanvas;
  const c = document.createElement("canvas");
  c.width = c.height = 128;
  const ctx = c.getContext("2d")!;
  const img = ctx.createImageData(128, 128);
  const r = rng(7);
  for (let i = 0; i < img.data.length; i += 4) {
    const v = Math.floor(r() * 255);
    img.data[i] = img.data[i + 1] = img.data[i + 2] = v;
    img.data[i + 3] = 255;
  }
  ctx.putImageData(img, 0, 0);
  noiseCanvas = c;
  return c;
}

let speckCanvas: HTMLCanvasElement | null = null;
/** Rubber-stamp wear: knocks small holes out of what is already drawn. */
function distress(ctx: CanvasRenderingContext2D, w: number, h: number) {
  if (!speckCanvas) {
    const c = document.createElement("canvas");
    c.width = c.height = 96;
    const cx = c.getContext("2d")!;
    const img = cx.createImageData(96, 96);
    const r = rng(13);
    for (let i = 0; i < img.data.length; i += 4) img.data[i + 3] = r() > 0.82 ? Math.floor(150 + r() * 105) : 0;
    cx.putImageData(img, 0, 0);
    speckCanvas = c;
  }
  ctx.save();
  ctx.globalCompositeOperation = "destination-out";
  ctx.fillStyle = ctx.createPattern(speckCanvas, "repeat")!;
  ctx.fillRect(0, 0, w, h);
  ctx.restore();
}

/** Film grain / paper tooth over whatever is already drawn. */
export function grain(ctx: CanvasRenderingContext2D, w: number, h: number, alpha = 0.08, mode: GlobalCompositeOperation = "overlay") {
  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.globalCompositeOperation = mode;
  ctx.fillStyle = ctx.createPattern(noise(), "repeat")!;
  ctx.fillRect(0, 0, w, h);
  ctx.restore();
}

function px(h: number, k: number) {
  return Math.max(1, h * k);
}

function font(size: number, family: string, weight = 500, style = "") {
  return `${style} ${weight} ${size}px ${family}`.trim();
}

function barcode(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, seed: number, color = ink) {
  const r = rng(seed);
  ctx.fillStyle = color;
  let cx = x;
  while (cx < x + w) {
    const bw = (r() < 0.5 ? 1 : r() < 0.7 ? 2 : 3) * (w / 110);
    if (r() > 0.35) ctx.fillRect(cx, y, Math.min(bw, x + w - cx), h);
    cx += bw + w / 140;
  }
}

function zigzagBottom(ctx: CanvasRenderingContext2D, w: number, h: number, tooth: number) {
  ctx.beginPath();
  ctx.moveTo(0, 0);
  ctx.lineTo(w, 0);
  ctx.lineTo(w, h - tooth);
  const n = Math.max(4, Math.round(w / (tooth * 2)));
  for (let i = n; i >= 0; i--) {
    const xx = (i / n) * w;
    ctx.lineTo(xx, i % 2 === 0 ? h - tooth : h);
  }
  ctx.closePath();
}

/** Pinked (zigzag) edge all round, for fabric. */
function pinkedRect(ctx: CanvasRenderingContext2D, w: number, h: number, t: number) {
  ctx.beginPath();
  const nx = Math.max(6, Math.round(w / (t * 2)));
  const ny = Math.max(6, Math.round(h / (t * 2)));
  for (let i = 0; i <= nx; i++) ctx.lineTo((i / nx) * w, i % 2 ? t : 0);
  for (let i = 0; i <= ny; i++) ctx.lineTo(i % 2 ? w - t : w, (i / ny) * h);
  for (let i = nx; i >= 0; i--) ctx.lineTo((i / nx) * w, i % 2 ? h - t : h);
  for (let i = ny; i >= 0; i--) ctx.lineTo(i % 2 ? t : 0, (i / ny) * h);
  ctx.closePath();
}

/** Torn short ends, for tape. */
function tornStrip(ctx: CanvasRenderingContext2D, w: number, h: number, seed: number) {
  const r = rng(seed);
  const j = h * 0.12;
  ctx.beginPath();
  ctx.moveTo(j, 0);
  ctx.lineTo(w - j, 0);
  for (let y = 0; y <= h; y += h / 8) ctx.lineTo(w - r() * j * 1.6, y);
  ctx.lineTo(w - j, h);
  ctx.lineTo(j, h);
  for (let y = h; y >= 0; y -= h / 8) ctx.lineTo(r() * j * 1.6, y);
  ctx.closePath();
}

function roundRect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, r);
}

// ---------- generative photographs ----------

type Scene = (ctx: CanvasRenderingContext2D, w: number, h: number) => void;

const scenes: Record<string, Scene> = {
  horizon(ctx, w, h) {
    const g = ctx.createLinearGradient(0, 0, 0, h * 0.62);
    g.addColorStop(0, "#1f2f6b");
    g.addColorStop(0.55, "#d9583a");
    g.addColorStop(1, "#f6c35a");
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = "#fff2c4";
    ctx.beginPath();
    ctx.arc(w * 0.62, h * 0.6, h * 0.11, 0, Math.PI * 2);
    ctx.fill();
    const s = ctx.createLinearGradient(0, h * 0.62, 0, h);
    s.addColorStop(0, "#22324f");
    s.addColorStop(1, "#0c1220");
    ctx.fillStyle = s;
    ctx.fillRect(0, h * 0.62, w, h);
    ctx.globalAlpha = 0.5;
    ctx.fillStyle = "#f6c35a";
    for (let i = 0; i < 9; i++) ctx.fillRect(w * 0.62 - w * (0.12 - i * 0.008), h * (0.65 + i * 0.035), w * (0.24 - i * 0.016), h * 0.008);
    ctx.globalAlpha = 1;
  },
  dunes(ctx, w, h) {
    ctx.fillStyle = "#f3dcc0";
    ctx.fillRect(0, 0, w, h);
    const cols = ["#e7b98a", "#d99a64", "#c27a45", "#9c5a31"];
    cols.forEach((c, i) => {
      ctx.fillStyle = c;
      ctx.beginPath();
      const base = h * (0.42 + i * 0.15);
      ctx.moveTo(0, h);
      for (let x = 0; x <= w; x += w / 40) ctx.lineTo(x, base + Math.sin(x / w * 5 + i * 1.7) * h * 0.05 + Math.sin(x / w * 13 + i) * h * 0.015);
      ctx.lineTo(w, h);
      ctx.fill();
    });
  },
  moon(ctx, w, h) {
    ctx.fillStyle = "#07080c";
    ctx.fillRect(0, 0, w, h);
    const r = rng(3);
    ctx.fillStyle = "#fff";
    for (let i = 0; i < 70; i++) {
      ctx.globalAlpha = r() * 0.8;
      ctx.fillRect(r() * w, r() * h, 1.5, 1.5);
    }
    ctx.globalAlpha = 1;
    const g = ctx.createRadialGradient(w * 0.45, h * 0.42, h * 0.02, w * 0.5, h * 0.48, h * 0.3);
    g.addColorStop(0, "#f1efe6");
    g.addColorStop(1, "#8d8b84");
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(w * 0.5, h * 0.48, h * 0.28, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = "rgba(60,58,52,0.35)";
    [[0.42, 0.4, 0.05], [0.56, 0.55, 0.07], [0.5, 0.36, 0.03], [0.6, 0.42, 0.025]].forEach(([x, y, s]) => {
      ctx.beginPath();
      ctx.arc(w * x, h * y, h * s, 0, Math.PI * 2);
      ctx.fill();
    });
  },
  blocks(ctx, w, h) {
    const g = ctx.createLinearGradient(0, 0, 0, h);
    g.addColorStop(0, "#a9c3d9");
    g.addColorStop(1, "#e6edf2");
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, w, h);
    const r = rng(11);
    const shades = ["#7c7f83", "#9a9c9e", "#5f6266", "#b4b5b3"];
    for (let i = 0; i < 6; i++) {
      const bw = w * (0.18 + r() * 0.2);
      const bx = r() * w - bw * 0.3;
      const bh = h * (0.35 + r() * 0.5);
      ctx.fillStyle = shades[i % shades.length];
      ctx.fillRect(bx, h - bh, bw, bh);
      ctx.fillStyle = "rgba(20,24,30,0.55)";
      for (let y = h - bh + h * 0.04; y < h - h * 0.04; y += h * 0.06)
        for (let x = bx + bw * 0.1; x < bx + bw * 0.9; x += bw * 0.2) ctx.fillRect(x, y, bw * 0.1, h * 0.03);
    }
  },
  iris(ctx, w, h) {
    ctx.fillStyle = "#1b120c";
    ctx.fillRect(0, 0, w, h);
    const cx = w / 2;
    const cy = h / 2;
    const R = Math.min(w, h) * 0.46;
    const g = ctx.createRadialGradient(cx, cy, R * 0.2, cx, cy, R);
    g.addColorStop(0, "#f0b54a");
    g.addColorStop(0.5, "#8a6a3a");
    g.addColorStop(1, "#3b4a46");
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(cx, cy, R, 0, Math.PI * 2);
    ctx.fill();
    const r = rng(5);
    for (let i = 0; i < 260; i++) {
      const a = r() * Math.PI * 2;
      const r0 = R * (0.22 + r() * 0.1);
      const r1 = R * (0.6 + r() * 0.4);
      ctx.strokeStyle = r() > 0.5 ? "rgba(255,220,150,0.35)" : "rgba(40,30,20,0.35)";
      ctx.lineWidth = 1 + r() * 1.5;
      ctx.beginPath();
      ctx.moveTo(cx + Math.cos(a) * r0, cy + Math.sin(a) * r0);
      ctx.lineTo(cx + Math.cos(a + 0.05) * r1, cy + Math.sin(a + 0.05) * r1);
      ctx.stroke();
    }
    ctx.fillStyle = "#050302";
    ctx.beginPath();
    ctx.arc(cx, cy, R * 0.22, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = "rgba(255,255,255,0.85)";
    ctx.beginPath();
    ctx.arc(cx - R * 0.08, cy - R * 0.1, R * 0.05, 0, Math.PI * 2);
    ctx.fill();
  },
  tide(ctx, w, h) {
    const g = ctx.createLinearGradient(0, 0, w, h);
    g.addColorStop(0, "#2f6f72");
    g.addColorStop(1, "#163a44");
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, w, h);
    const r = rng(17);
    for (let i = 0; i < 22; i++) {
      const s = h * (0.03 + r() * 0.09);
      const gg = ctx.createRadialGradient(0, 0, 0, 0, 0, s);
      const tone = 120 + Math.floor(r() * 90);
      gg.addColorStop(0, `rgb(${tone},${tone - 10},${tone - 30})`);
      gg.addColorStop(1, `rgb(${tone - 60},${tone - 70},${tone - 80})`);
      ctx.save();
      ctx.translate(r() * w, r() * h);
      ctx.scale(1, 0.7 + r() * 0.3);
      ctx.fillStyle = gg;
      ctx.beginPath();
      ctx.arc(0, 0, s, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
    ctx.fillStyle = "rgba(255,120,80,0.9)";
    for (let i = 0; i < 5; i++) {
      ctx.save();
      ctx.translate(w * (0.2 + r() * 0.6), h * (0.2 + r() * 0.6));
      ctx.rotate(r() * 6);
      for (let k = 0; k < 5; k++) {
        ctx.rotate((Math.PI * 2) / 5);
        ctx.fillRect(0, -h * 0.008, h * 0.05, h * 0.016);
      }
      ctx.restore();
    }
  },
  leaf(ctx, w, h) {
    const g = ctx.createRadialGradient(w * 0.3, h * 0.3, 0, w * 0.5, h * 0.5, w);
    g.addColorStop(0, "#9fd36b");
    g.addColorStop(1, "#1f4a24");
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, w, h);
    ctx.strokeStyle = "rgba(230,255,200,0.55)";
    ctx.lineWidth = px(h, 0.012);
    ctx.beginPath();
    ctx.moveTo(-w * 0.1, h * 1.05);
    ctx.quadraticCurveTo(w * 0.5, h * 0.55, w * 1.1, -h * 0.05);
    ctx.stroke();
    ctx.lineWidth = px(h, 0.005);
    for (let i = 1; i < 9; i++) {
      const t = i / 9;
      const x = -w * 0.1 + t * w * 1.2;
      const y = h * 1.05 - t * h * 1.1;
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.quadraticCurveTo(x + w * 0.05, y - h * 0.2, x - w * 0.18, y - h * 0.32);
      ctx.moveTo(x, y);
      ctx.quadraticCurveTo(x + w * 0.2, y + h * 0.02, x + w * 0.3, y - h * 0.1);
      ctx.stroke();
    }
  },
};

function photoDef(id: string, scene: string, frame: "polaroid" | "print" | "bleed", w: number, h: number): ScrapDef {
  return {
    id,
    category: "photos",
    w,
    h,
    lift: "paper",
    draw(ctx, W, H) {
      const pad = frame === "bleed" ? 0 : W * 0.06;
      const bottom = frame === "polaroid" ? H * 0.2 : pad;
      ctx.fillStyle = frame === "polaroid" ? "#f8f6f0" : "#fbfaf6";
      ctx.fillRect(0, 0, W, H);
      ctx.save();
      ctx.translate(pad, pad);
      const iw = W - pad * 2;
      const ih = H - pad - bottom;
      ctx.beginPath();
      ctx.rect(0, 0, iw, ih);
      ctx.clip();
      scenes[scene](ctx, iw, ih);
      grain(ctx, iw, ih, 0.18);
      ctx.restore();
      if (frame === "polaroid") {
        ctx.fillStyle = "rgba(29,29,27,0.7)";
        ctx.font = font(H * 0.045, HAND, 500);
        ctx.fillText(scene, pad, H - bottom * 0.42);
      }
      grain(ctx, W, H, 0.05);
    },
  };
}

/** A photo from the visitor's own files, set as a white-bordered print. */
export function uploadDef(id: string, img: CanvasImageSource & { width: number; height: number }): ScrapDef {
  const aspect = img.width / img.height;
  const w = aspect >= 1 ? 0.42 : 0.42 * aspect + 0.04;
  const h = aspect >= 1 ? 0.42 / aspect + 0.04 : 0.46;
  return {
    id,
    category: "photos",
    w,
    h,
    lift: "paper",
    draw(ctx, W, H) {
      const pad = Math.min(W, H) * 0.05;
      ctx.fillStyle = "#fbfaf6";
      ctx.fillRect(0, 0, W, H);
      const iw = W - pad * 2;
      const ih = H - pad * 2;
      const s = Math.max(iw / img.width, ih / img.height);
      ctx.save();
      ctx.beginPath();
      ctx.rect(pad, pad, iw, ih);
      ctx.clip();
      ctx.drawImage(img, pad + (iw - img.width * s) / 2, pad + (ih - img.height * s) / 2, img.width * s, img.height * s);
      ctx.restore();
      grain(ctx, W, H, 0.06);
    },
  };
}

// ---------- the library ----------

const defs: ScrapDef[] = [
  photoDef("photo-horizon", "horizon", "polaroid", 0.36, 0.43),
  photoDef("photo-dunes", "dunes", "print", 0.42, 0.3),
  photoDef("photo-moon", "moon", "print", 0.3, 0.36),
  photoDef("photo-blocks", "blocks", "polaroid", 0.34, 0.41),
  photoDef("photo-iris", "iris", "print", 0.4, 0.3),
  photoDef("photo-tide", "tide", "bleed", 0.3, 0.38),
  photoDef("photo-leaf", "leaf", "polaroid", 0.3, 0.36),

  // prints
  {
    id: "print-prism",
    category: "prints",
    w: 0.46,
    h: 0.6,
    lift: "paper",
    draw(ctx, w, h) {
      ctx.fillStyle = "#f4efe2";
      ctx.fillRect(0, 0, w, h);
      const cx = w * 0.5;
      const cy = h * 0.52;
      const beams = [vermilion, marigold, cobalt, ink, vermilion, cobalt, marigold, "#3aa76d"];
      beams.forEach((c, i) => {
        const a = (i / beams.length) * Math.PI * 2 + 0.3;
        const spread = 0.17;
        ctx.fillStyle = c;
        ctx.beginPath();
        ctx.moveTo(cx, cy);
        ctx.lineTo(cx + Math.cos(a - spread) * w, cy + Math.sin(a - spread) * w);
        ctx.lineTo(cx + Math.cos(a + spread) * w, cy + Math.sin(a + spread) * w);
        ctx.closePath();
        ctx.fill();
      });
      ctx.strokeStyle = "rgba(29,29,27,0.55)";
      ctx.lineWidth = px(w, 0.003);
      [0.12, 0.22, 0.32].forEach((r) => {
        ctx.beginPath();
        ctx.arc(cx, cy, w * r, 0, Math.PI * 2);
        ctx.stroke();
      });
      ctx.fillStyle = "rgba(255,255,255,0.88)";
      ctx.strokeStyle = ink;
      ctx.lineWidth = px(w, 0.004);
      ctx.beginPath();
      ctx.moveTo(cx, cy - w * 0.12);
      ctx.lineTo(cx + w * 0.11, cy + w * 0.08);
      ctx.lineTo(cx - w * 0.11, cy + w * 0.08);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = "#f4efe2";
      ctx.fillRect(0, 0, w, h * 0.1);
      ctx.fillRect(0, h * 0.92, w, h * 0.08);
      ctx.fillStyle = ink;
      ctx.font = font(h * 0.028, SANS, 600);
      ctx.fillText("OPTICS / 01", w * 0.06, h * 0.065);
      ctx.textAlign = "right";
      ctx.font = font(h * 0.02, MONO, 400);
      ctx.fillText("dispersion, white → seven", w * 0.94, h * 0.965);
      grain(ctx, w, h, 0.08);
    },
  },
  {
    id: "print-blueprint",
    category: "prints",
    w: 0.36,
    h: 0.46,
    lift: "paper",
    draw(ctx, w, h) {
      ctx.fillStyle = cobalt;
      ctx.fillRect(0, 0, w, h);
      ctx.strokeStyle = "rgba(255,255,255,0.85)";
      ctx.lineWidth = px(w, 0.004);
      ctx.strokeRect(w * 0.06, w * 0.06, w * 0.88, h - w * 0.12);
      const cx = w / 2;
      const cy = h * 0.5;
      [0.08, 0.16, 0.24, 0.32].forEach((r) => {
        ctx.beginPath();
        ctx.arc(cx, cy, w * r, 0, Math.PI * 2);
        ctx.stroke();
      });
      ctx.beginPath();
      ctx.moveTo(cx - w * 0.38, cy);
      ctx.lineTo(cx + w * 0.38, cy);
      ctx.moveTo(cx, cy - w * 0.38);
      ctx.lineTo(cx, cy + w * 0.38);
      ctx.stroke();
      ctx.fillStyle = "#fff";
      ctx.font = font(h * 0.032, MONO, 500);
      ctx.fillText("FIELD TARGET // 1:50", w * 0.1, h * 0.12);
      ctx.font = font(h * 0.024, MONO, 400);
      ctx.fillText("f/2.8 — 35°", w * 0.1, h * 0.9);
      grain(ctx, w, h, 0.12);
    },
  },
  {
    id: "print-note",
    category: "prints",
    w: 0.4,
    h: 0.26,
    lift: "paper",
    draw(ctx, w, h) {
      ctx.fillStyle = "#fbf8ef";
      ctx.fillRect(0, 0, w, h);
      ctx.strokeStyle = tint(cobalt, 0.35);
      ctx.lineWidth = px(h, 0.006);
      for (let y = h * 0.3; y < h; y += h * 0.14) {
        ctx.beginPath();
        ctx.moveTo(0, y);
        ctx.lineTo(w, y);
        ctx.stroke();
      }
      ctx.strokeStyle = tint(vermilion, 0.6);
      ctx.beginPath();
      ctx.moveTo(0, h * 0.18);
      ctx.lineTo(w, h * 0.18);
      ctx.stroke();
      ctx.fillStyle = "rgba(29,29,27,0.45)";
      ctx.font = font(h * 0.06, MONO, 400);
      ctx.fillText("FIELD NOTE — 07", w * 0.05, h * 0.12);
      ctx.fillStyle = "#23285c";
      ctx.font = font(h * 0.13, SERIF, 400, "italic");
      ctx.fillText("keep the parts", w * 0.08, h * 0.42);
      ctx.fillText("that stuck.", w * 0.18, h * 0.69);
      grain(ctx, w, h, 0.05);
    },
  },
  {
    id: "print-lattice",
    category: "prints",
    w: 0.38,
    h: 0.34,
    lift: "paper",
    draw(ctx, w, h) {
      ctx.fillStyle = "#fdfcf8";
      ctx.fillRect(0, 0, w, h);
      const s = w * 0.17;
      const ox = w * 0.28;
      const oy = h * 0.32;
      const P = (x: number, y: number, z: number): [number, number] => [ox + x * s + z * s * 0.55, oy + y * s - z * s * 0.4];
      ctx.strokeStyle = ink;
      ctx.lineWidth = px(w, 0.004);
      const seg = (a: [number, number], b: [number, number]) => {
        ctx.beginPath();
        ctx.moveTo(...a);
        ctx.lineTo(...b);
        ctx.stroke();
      };
      for (let i = 0; i <= 2; i++)
        for (let j = 0; j <= 2; j++)
          for (let k = 0; k <= 1; k++) {
            if (i < 2) seg(P(i, j, k), P(i + 1, j, k));
            if (j < 2) seg(P(i, j, k), P(i, j + 1, k));
            if (k < 1) seg(P(i, j, k), P(i, j, k + 1));
          }
      ctx.fillStyle = "#fdfcf8";
      for (let i = 0; i <= 2; i++)
        for (let j = 0; j <= 2; j++)
          for (let k = 0; k <= 1; k++) {
            const [x, y] = P(i, j, k);
            ctx.fillRect(x - w * 0.012, y - w * 0.012, w * 0.024, w * 0.024);
            ctx.strokeRect(x - w * 0.012, y - w * 0.012, w * 0.024, w * 0.024);
          }
      ctx.fillStyle = ink;
      ctx.font = font(h * 0.045, MONO, 400);
      ctx.fillText("lattice, 3 × 3 × 2", w * 0.06, h * 0.93);
    },
  },
  {
    id: "print-grid",
    category: "prints",
    w: 0.34,
    h: 0.46,
    lift: "paper",
    draw(ctx, w, h) {
      ctx.fillStyle = "#f2efe6";
      ctx.fillRect(0, 0, w, h);
      ctx.fillStyle = vermilion;
      ctx.fillRect(w * 0.5, 0, w * 0.5, h * 0.55);
      ctx.fillStyle = ink;
      ctx.fillRect(0, h * 0.55, w * 0.5, h * 0.18);
      ctx.strokeStyle = "rgba(29,29,27,0.25)";
      ctx.lineWidth = 1;
      for (let i = 1; i < 6; i++) {
        ctx.beginPath();
        ctx.moveTo((w * i) / 6, 0);
        ctx.lineTo((w * i) / 6, h);
        ctx.stroke();
      }
      ctx.fillStyle = ink;
      ctx.font = font(h * 0.3, HAND, 700);
      ctx.fillText("7", w * 0.06, h * 0.42);
      ctx.font = font(h * 0.032, SANS, 600);
      ctx.fillText("SEVENTH STUDY", w * 0.06, h * 0.84);
      ctx.font = font(h * 0.024, SANS, 400);
      ctx.fillText("colour, weight, interval", w * 0.06, h * 0.89);
      grain(ctx, w, h, 0.07);
    },
  },
  {
    id: "print-theorem",
    category: "prints",
    w: 0.32,
    h: 0.3,
    lift: "paper",
    draw(ctx, w, h) {
      ctx.fillStyle = "#f6f1e3";
      ctx.fillRect(0, 0, w, h);
      ctx.strokeStyle = ink;
      ctx.lineWidth = px(w, 0.005);
      ctx.beginPath();
      ctx.moveTo(w * 0.15, h * 0.75);
      ctx.lineTo(w * 0.6, h * 0.75);
      ctx.lineTo(w * 0.15, h * 0.35);
      ctx.closePath();
      ctx.stroke();
      ctx.strokeRect(w * 0.15, h * 0.68, w * 0.05, h * 0.07);
      ctx.fillStyle = ink;
      ctx.font = font(h * 0.1, SERIF, 400, "italic");
      ctx.fillText("a² + b² = c²", w * 0.18, h * 0.22);
      ctx.font = font(h * 0.07, SERIF, 400, "italic");
      ctx.fillText("a", w * 0.06, h * 0.58);
      ctx.fillText("b", w * 0.36, h * 0.86);
      ctx.fillText("c", w * 0.42, h * 0.52);
      grain(ctx, w, h, 0.06);
    },
  },

  // films
  {
    id: "film-strip",
    category: "films",
    w: 0.62,
    h: 0.14,
    lift: "paper",
    draw(ctx, w, h) {
      ctx.fillStyle = "#141414";
      ctx.fillRect(0, 0, w, h);
      ctx.fillStyle = "#f2efe6";
      for (let x = h * 0.08; x < w; x += h * 0.16) {
        ctx.fillRect(x, h * 0.05, h * 0.08, h * 0.08);
        ctx.fillRect(x, h * 0.87, h * 0.08, h * 0.08);
      }
      const keys = Object.keys(scenes);
      const fw = (w - h * 0.2) / 5;
      for (let i = 0; i < 5; i++) {
        ctx.save();
        ctx.translate(h * 0.1 + i * fw + fw * 0.05, h * 0.2);
        ctx.beginPath();
        ctx.rect(0, 0, fw * 0.9, h * 0.6);
        ctx.clip();
        scenes[keys[(i + 2) % keys.length]](ctx, fw * 0.9, h * 0.6);
        ctx.restore();
      }
      ctx.fillStyle = "#e0a640";
      ctx.font = font(h * 0.07, MONO, 500);
      ctx.fillText("1LAB 400   ▸ 12      13      14      15      16", h * 0.3, h * 0.17);
      grain(ctx, w, h, 0.15);
    },
  },
  {
    id: "film-slide",
    category: "films",
    w: 0.2,
    h: 0.2,
    lift: "paper",
    draw(ctx, w, h) {
      ctx.fillStyle = "#f1eee6";
      roundRect(ctx, 0, 0, w, h, w * 0.06);
      ctx.fill();
      ctx.save();
      roundRect(ctx, w * 0.17, h * 0.24, w * 0.66, h * 0.52, w * 0.04);
      ctx.clip();
      scenes.dunes(ctx, w, h);
      ctx.restore();
      ctx.fillStyle = "rgba(29,29,27,0.6)";
      ctx.font = font(h * 0.07, MONO, 500);
      ctx.fillText("SLIDE 04", w * 0.17, h * 0.16);
      ctx.fillText("1977", w * 0.62, h * 0.9);
    },
  },
  {
    id: "film-negative",
    category: "films",
    w: 0.14,
    h: 0.5,
    lift: "paper",
    draw(ctx, w, h) {
      ctx.fillStyle = "#c8742f";
      ctx.fillRect(0, 0, w, h);
      ctx.fillStyle = "#2a1508";
      for (let y = w * 0.08; y < h; y += w * 0.16) {
        ctx.fillRect(w * 0.05, y, w * 0.08, w * 0.08);
        ctx.fillRect(w * 0.87, y, w * 0.08, w * 0.08);
      }
      const fh = (h - w * 0.2) / 3;
      const keys = ["moon", "blocks", "horizon"];
      for (let i = 0; i < 3; i++) {
        ctx.save();
        ctx.translate(w * 0.2, w * 0.1 + i * fh + fh * 0.05);
        ctx.beginPath();
        ctx.rect(0, 0, w * 0.6, fh * 0.9);
        ctx.clip();
        scenes[keys[i]](ctx, w * 0.6, fh * 0.9);
        ctx.globalCompositeOperation = "difference";
        ctx.fillStyle = "#ffffff";
        ctx.fillRect(0, 0, w, fh);
        ctx.globalCompositeOperation = "multiply";
        ctx.fillStyle = "#d9884a";
        ctx.fillRect(0, 0, w, fh);
        ctx.restore();
      }
      grain(ctx, w, h, 0.14);
    },
  },

  // tapes and fasteners
  ...(
    [
      ["tape-masking", "#e9dcb8", 0.8, "masking"],
      ["tape-duct", "#b9bcc0", 0.95, "duct"],
      ["tape-clear", "#ffffff", 0.32, "clear"],
      ["tape-gaffer", "#191919", 0.96, "gaffer"],
    ] as const
  ).map(
    ([id, color, alpha, kind]): ScrapDef => ({
      id,
      category: "tapes",
      w: 0.26,
      h: 0.075,
      lift: "tape",
      draw(ctx, w, h) {
        tornStrip(ctx, w, h, hash(id));
        ctx.save();
        ctx.clip();
        ctx.globalAlpha = alpha;
        ctx.fillStyle = color;
        ctx.fillRect(0, 0, w, h);
        if (kind === "duct") {
          ctx.strokeStyle = "rgba(255,255,255,0.25)";
          ctx.lineWidth = 1;
          for (let x = 0; x < w; x += h * 0.08) {
            ctx.beginPath();
            ctx.moveTo(x, 0);
            ctx.lineTo(x + h * 0.3, h);
            ctx.stroke();
          }
        }
        if (kind === "gaffer") {
          const r = rng(9);
          ctx.fillStyle = "rgba(255,255,255,0.8)";
          for (let i = 0; i < 90; i++) ctx.fillRect(r() * w, r() * h, 1 + r() * 2, 1 + r() * 2);
        }
        if (kind === "clear") {
          const g = ctx.createLinearGradient(0, 0, w, h);
          g.addColorStop(0.3, "rgba(255,255,255,0)");
          g.addColorStop(0.5, "rgba(255,255,255,0.9)");
          g.addColorStop(0.7, "rgba(255,255,255,0)");
          ctx.fillStyle = g;
          ctx.fillRect(0, 0, w, h);
        }
        ctx.globalAlpha = 1;
        grain(ctx, w, h, kind === "clear" ? 0.04 : 0.18);
        ctx.restore();
      },
    }),
  ),
  {
    id: "tape-washi-stripe",
    category: "tapes",
    w: 0.28,
    h: 0.07,
    lift: "tape",
    draw(ctx, w, h) {
      tornStrip(ctx, w, h, 31);
      ctx.save();
      ctx.clip();
      ctx.globalAlpha = 0.85;
      ctx.fillStyle = "#fbf4e8";
      ctx.fillRect(0, 0, w, h);
      ctx.fillStyle = vermilion;
      for (let x = -h; x < w + h; x += h * 0.5) {
        ctx.beginPath();
        ctx.moveTo(x, h);
        ctx.lineTo(x + h * 0.2, h);
        ctx.lineTo(x + h * 0.6, 0);
        ctx.lineTo(x + h * 0.4, 0);
        ctx.fill();
      }
      ctx.restore();
    },
  },
  {
    id: "tape-washi-dot",
    category: "tapes",
    w: 0.24,
    h: 0.07,
    lift: "tape",
    draw(ctx, w, h) {
      tornStrip(ctx, w, h, 37);
      ctx.save();
      ctx.clip();
      ctx.globalAlpha = 0.85;
      ctx.fillStyle = marigold;
      ctx.fillRect(0, 0, w, h);
      ctx.fillStyle = cobalt;
      for (let x = h * 0.2; x < w; x += h * 0.34)
        for (let y = h * 0.2; y < h; y += h * 0.34) {
          ctx.beginPath();
          ctx.arc(x + ((y / (h * 0.34)) % 2) * h * 0.17, y, h * 0.06, 0, Math.PI * 2);
          ctx.fill();
        }
      ctx.restore();
    },
  },
  {
    id: "clip-paper",
    category: "tapes",
    w: 0.05,
    h: 0.17,
    lift: "sticker",
    draw(ctx, w, h) {
      const g = ctx.createLinearGradient(0, 0, w, 0);
      g.addColorStop(0, "#8c9095");
      g.addColorStop(0.5, "#eef0f2");
      g.addColorStop(1, "#7d8186");
      ctx.strokeStyle = g;
      ctx.lineWidth = w * 0.09;
      ctx.lineCap = "round";
      const r1 = w * 0.42;
      const r2 = w * 0.28;
      ctx.beginPath();
      ctx.moveTo(w / 2 + r2, h * 0.3);
      ctx.lineTo(w / 2 + r2, h * 0.82);
      ctx.arc(w / 2, h * 0.82, r2, 0, Math.PI);
      ctx.lineTo(w / 2 - r2, h * 0.2);
      ctx.arc(w / 2, h * 0.2, r1 * 0.85 - w * 0.04, Math.PI, 0);
      ctx.lineTo(w / 2 + r1 * 0.85 - w * 0.04, h * 0.9);
      ctx.stroke();
    },
  },

  // tickets and receipts
  {
    id: "ticket-receipt",
    category: "tickets",
    w: 0.24,
    h: 0.46,
    lift: "paper",
    draw(ctx, w, h) {
      zigzagBottom(ctx, w, h, w * 0.025);
      ctx.fillStyle = "#fbfaf5";
      ctx.fill();
      ctx.save();
      ctx.clip();
      ctx.fillStyle = ink;
      ctx.textAlign = "center";
      ctx.font = font(w * 0.07, MONO, 700);
      ctx.fillText("1LAB ARCHIVE", w / 2, h * 0.07);
      ctx.font = font(w * 0.045, MONO, 400);
      ctx.fillText("READING ROOM · DESK 3", w / 2, h * 0.11);
      ctx.textAlign = "left";
      const rows: [string, string][] = [
        ["INDEX CARDS ×40", "2.40"],
        ["MASKING TAPE", "1.10"],
        ["FILM 400 ×2", "9.00"],
        ["GLASSINE ×10", "3.25"],
        ["PAPER CLIPS", "0.60"],
        ["STAMP PAD", "4.80"],
      ];
      ctx.font = font(w * 0.05, MONO, 400);
      rows.forEach(([a, b], i) => {
        const y = h * (0.2 + i * 0.055);
        ctx.fillText(a, w * 0.08, y);
        ctx.textAlign = "right";
        ctx.fillText(b, w * 0.92, y);
        ctx.textAlign = "left";
      });
      ctx.fillRect(w * 0.08, h * 0.55, w * 0.84, 1);
      ctx.font = font(w * 0.06, MONO, 700);
      ctx.fillText("TOTAL", w * 0.08, h * 0.6);
      ctx.textAlign = "right";
      ctx.fillText("21.15", w * 0.92, h * 0.6);
      ctx.textAlign = "center";
      ctx.font = font(w * 0.045, MONO, 400, "italic");
      ctx.fillText("thank you for keeping things", w / 2, h * 0.68);
      barcode(ctx, w * 0.1, h * 0.73, w * 0.8, h * 0.11, 42);
      ctx.font = font(w * 0.04, MONO, 400);
      ctx.fillText("0 4 2 1 9 7 7 0 3 1 8", w / 2, h * 0.88);
      grain(ctx, w, h, 0.05);
      ctx.restore();
    },
  },
  {
    id: "ticket-admit",
    category: "tickets",
    w: 0.36,
    h: 0.16,
    lift: "paper",
    draw(ctx, w, h) {
      ctx.fillStyle = vermilion;
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.lineTo(w, 0);
      ctx.lineTo(w, h * 0.4);
      ctx.arc(w, h * 0.5, h * 0.1, -Math.PI / 2, Math.PI / 2, true);
      ctx.lineTo(w, h);
      ctx.lineTo(0, h);
      ctx.lineTo(0, h * 0.6);
      ctx.arc(0, h * 0.5, h * 0.1, Math.PI / 2, -Math.PI / 2, true);
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = "rgba(29,29,27,0.5)";
      ctx.setLineDash([h * 0.04, h * 0.04]);
      ctx.beginPath();
      ctx.moveTo(w * 0.72, h * 0.06);
      ctx.lineTo(w * 0.72, h * 0.94);
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.fillStyle = ink;
      ctx.font = font(h * 0.12, SANS, 700);
      ctx.fillText("ADMIT ONE", w * 0.07, h * 0.3);
      ctx.font = font(h * 0.09, SANS, 500);
      ctx.fillText("READING ROOM — EVENING", w * 0.07, h * 0.5);
      ctx.font = font(h * 0.2, SERIF, 700);
      ctx.fillText("No. 042", w * 0.07, h * 0.82);
      ctx.save();
      ctx.translate(w * 0.86, h * 0.5);
      ctx.rotate(-Math.PI / 2);
      ctx.textAlign = "center";
      ctx.font = font(h * 0.1, MONO, 600);
      ctx.fillText("042", 0, h * 0.04);
      ctx.restore();
      grain(ctx, w, h, 0.12);
    },
  },
  {
    id: "ticket-tag",
    category: "tickets",
    w: 0.2,
    h: 0.38,
    lift: "paper",
    draw(ctx, w, h) {
      ctx.fillStyle = "#d6e8c9";
      ctx.beginPath();
      ctx.moveTo(w * 0.2, 0);
      ctx.lineTo(w * 0.8, 0);
      ctx.lineTo(w, h * 0.1);
      ctx.lineTo(w, h);
      ctx.lineTo(0, h);
      ctx.lineTo(0, h * 0.1);
      ctx.closePath();
      ctx.fill();
      ctx.globalCompositeOperation = "destination-out";
      ctx.beginPath();
      ctx.arc(w / 2, h * 0.07, w * 0.06, 0, Math.PI * 2);
      ctx.fill();
      ctx.globalCompositeOperation = "source-over";
      ctx.strokeStyle = "rgba(29,29,27,0.8)";
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.arc(w / 2, h * 0.07, w * 0.09, 0, Math.PI * 2);
      ctx.stroke();
      ctx.fillStyle = ink;
      ctx.font = font(w * 0.08, MONO, 700);
      ctx.fillText("LAB SPECIMEN", w * 0.1, h * 0.2);
      ctx.font = font(w * 0.06, MONO, 400);
      ["CLASS: OPTICS", "BATCH: 2026-11", "WEIGHT: 14 g", "KEPT: YES", "NOTES: ______"].forEach((t, i) =>
        ctx.fillText(t, w * 0.1, h * (0.3 + i * 0.07)),
      );
      barcode(ctx, w * 0.1, h * 0.7, w * 0.8, h * 0.16, 77);
      grain(ctx, w, h, 0.1);
    },
  },
  {
    id: "ticket-barcode",
    category: "tickets",
    w: 0.26,
    h: 0.12,
    lift: "paper",
    draw(ctx, w, h) {
      zigzagBottom(ctx, w, h, h * 0.06);
      ctx.fillStyle = "#fbfaf5";
      ctx.fill();
      barcode(ctx, w * 0.07, h * 0.12, w * 0.86, h * 0.55, 101);
      ctx.fillStyle = ink;
      ctx.textAlign = "center";
      ctx.font = font(h * 0.12, MONO, 400);
      ctx.fillText("ARCHIVE · 0042 · KEEP", w / 2, h * 0.8);
    },
  },
  {
    id: "ticket-datedue",
    category: "tickets",
    w: 0.26,
    h: 0.38,
    lift: "paper",
    draw(ctx, w, h) {
      ctx.fillStyle = CREAM;
      ctx.fillRect(0, 0, w, h);
      ctx.fillStyle = ink;
      ctx.textAlign = "center";
      ctx.font = font(h * 0.05, SANS, 700);
      ctx.fillText("DATE DUE", w / 2, h * 0.09);
      ctx.strokeStyle = "rgba(29,29,27,0.6)";
      ctx.lineWidth = 1;
      for (let i = 0; i < 9; i++) {
        ctx.beginPath();
        ctx.moveTo(w * 0.06, h * (0.14 + i * 0.09));
        ctx.lineTo(w * 0.94, h * (0.14 + i * 0.09));
        ctx.stroke();
      }
      ctx.beginPath();
      ctx.moveTo(w / 2, h * 0.14);
      ctx.lineTo(w / 2, h * 0.86);
      ctx.stroke();
      const stamps = ["MAR 12", "APR 02", "JUN 19", "SEP 30", "NOV 14"];
      ctx.font = font(h * 0.045, MONO, 700);
      stamps.forEach((s, i) => {
        ctx.fillStyle = i % 2 ? tint(cobalt, 0.8) : tint(vermilion, 0.8);
        ctx.save();
        ctx.translate(w * (i % 2 ? 0.74 : 0.27), h * (0.205 + i * 0.09 + (i % 2) * 0.09));
        ctx.rotate((i % 3) * 0.05 - 0.05);
        ctx.fillText(s, 0, 0);
        ctx.restore();
      });
      grain(ctx, w, h, 0.1);
    },
  },

  // envelopes
  {
    id: "env-airmail",
    category: "envelopes",
    w: 0.48,
    h: 0.28,
    lift: "paper",
    draw(ctx, w, h) {
      ctx.fillStyle = "#f7f6f1";
      ctx.fillRect(0, 0, w, h);
      const b = h * 0.06;
      ctx.save();
      ctx.beginPath();
      ctx.rect(0, 0, w, h);
      ctx.rect(b, b, w - b * 2, h - b * 2);
      ctx.clip("evenodd");
      for (let x = -h; x < w + h; x += b * 2.4) {
        ctx.fillStyle = Math.round(x / (b * 2.4)) % 2 ? cobalt : vermilion;
        ctx.beginPath();
        ctx.moveTo(x, 0);
        ctx.lineTo(x + b * 1.2, 0);
        ctx.lineTo(x + b * 1.2 + h, h);
        ctx.lineTo(x + h, h);
        ctx.fill();
      }
      ctx.restore();
      ctx.fillStyle = "#e7d7b0";
      ctx.fillRect(w * 0.8, h * 0.14, w * 0.12, h * 0.26);
      ctx.strokeStyle = vermilion;
      ctx.lineWidth = 1;
      ctx.strokeRect(w * 0.81, h * 0.16, w * 0.1, h * 0.22);
      ctx.fillStyle = ink;
      ctx.font = font(h * 0.06, SANS, 700);
      ctx.fillText("PAR AVION · BY AIR MAIL", w * 0.08, h * 0.22);
      ctx.strokeStyle = "rgba(29,29,27,0.35)";
      for (let i = 0; i < 3; i++) {
        ctx.beginPath();
        ctx.moveTo(w * 0.35, h * (0.55 + i * 0.12));
        ctx.lineTo(w * 0.85, h * (0.55 + i * 0.12));
        ctx.stroke();
      }
      ctx.fillStyle = "#23285c";
      ctx.font = font(h * 0.08, SERIF, 400, "italic");
      ctx.fillText("to whoever finds this", w * 0.36, h * 0.52);
      grain(ctx, w, h, 0.06);
    },
  },
  {
    id: "env-kraft",
    category: "envelopes",
    w: 0.36,
    h: 0.46,
    lift: "paper",
    draw(ctx, w, h) {
      ctx.fillStyle = KRAFT;
      ctx.fillRect(0, 0, w, h);
      ctx.fillStyle = "#b58f5c";
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.lineTo(w, 0);
      ctx.lineTo(w / 2, h * 0.32);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = "#e9e2d2";
      ctx.beginPath();
      ctx.arc(w / 2, h * 0.3, w * 0.05, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = "#e9e2d2";
      ctx.lineWidth = px(w, 0.006);
      ctx.beginPath();
      ctx.moveTo(w / 2, h * 0.3);
      ctx.bezierCurveTo(w * 0.7, h * 0.45, w * 0.3, h * 0.55, w * 0.55, h * 0.7);
      ctx.stroke();
      ctx.fillStyle = "#3b2a17";
      ctx.font = font(h * 0.04, MONO, 600);
      ctx.fillText("CONTENTS: NEGATIVES", w * 0.08, h * 0.86);
      ctx.fillText("DO NOT BEND", w * 0.08, h * 0.92);
      grain(ctx, w, h, 0.2);
    },
  },
  {
    id: "env-glassine",
    category: "envelopes",
    w: 0.3,
    h: 0.36,
    lift: "paper",
    draw(ctx, w, h) {
      ctx.save();
      ctx.beginPath();
      ctx.rect(w * 0.18, h * 0.2, w * 0.64, h * 0.5);
      ctx.clip();
      scenes.leaf(ctx, w, h);
      ctx.restore();
      ctx.fillStyle = "rgba(236,238,236,0.72)";
      ctx.fillRect(0, 0, w, h);
      ctx.strokeStyle = "rgba(255,255,255,0.9)";
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(0, h * 0.12);
      ctx.lineTo(w, h * 0.12);
      ctx.stroke();
      ctx.fillStyle = "rgba(29,29,27,0.7)";
      ctx.font = font(h * 0.045, MONO, 500);
      ctx.fillText("SPECIMEN 17 — PRESSED", w * 0.08, h * 0.92);
    },
  },

  // stickers
  {
    id: "sticker-star",
    category: "stickers",
    w: 0.16,
    h: 0.16,
    lift: "sticker",
    draw(ctx, w, h) {
      const star = (r1: number, r2: number) => {
        ctx.beginPath();
        for (let i = 0; i < 10; i++) {
          const a = (i / 10) * Math.PI * 2 - Math.PI / 2;
          const r = i % 2 ? r2 : r1;
          ctx.lineTo(w / 2 + Math.cos(a) * r, h / 2 + Math.sin(a) * r);
        }
        ctx.closePath();
      };
      star(w * 0.5, w * 0.25);
      ctx.fillStyle = "#fff";
      ctx.fill();
      star(w * 0.42, w * 0.2);
      ctx.fillStyle = marigold;
      ctx.fill();
    },
  },
  {
    id: "sticker-seal",
    category: "stickers",
    w: 0.2,
    h: 0.2,
    lift: "sticker",
    draw(ctx, w, h) {
      const c = w / 2;
      ctx.fillStyle = tint(vermilion, 0.92);
      ctx.strokeStyle = tint(vermilion, 0.92);
      ctx.lineWidth = w * 0.03;
      ctx.beginPath();
      ctx.arc(c, c, w * 0.46, 0, Math.PI * 2);
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(c, c, w * 0.3, 0, Math.PI * 2);
      ctx.stroke();
      const text = "FIELD ARCHIVE · KEPT BY HAND · ";
      ctx.font = font(w * 0.075, SANS, 700);
      ctx.textAlign = "center";
      for (let i = 0; i < text.length; i++) {
        const a = (i / text.length) * Math.PI * 2;
        ctx.save();
        ctx.translate(c + Math.cos(a - Math.PI / 2) * w * 0.38, c + Math.sin(a - Math.PI / 2) * w * 0.38);
        ctx.rotate(a);
        ctx.fillText(text[i], 0, w * 0.025);
        ctx.restore();
      }
      ctx.font = font(w * 0.16, HAND, 700);
      ctx.fillText("42", c, c + w * 0.06);
      distress(ctx, w, h);
    },
  },
  {
    id: "sticker-specimen",
    category: "stickers",
    w: 0.26,
    h: 0.08,
    lift: "sticker",
    draw(ctx, w, h) {
      ctx.strokeStyle = tint(vermilion, 0.9);
      ctx.fillStyle = tint(vermilion, 0.9);
      ctx.lineWidth = h * 0.07;
      ctx.strokeRect(h * 0.06, h * 0.06, w - h * 0.12, h - h * 0.12);
      ctx.textAlign = "center";
      ctx.font = font(h * 0.5, SANS, 800);
      ctx.fillText("SPECIMEN", w / 2, h * 0.68);
      distress(ctx, w, h);
    },
  },
  {
    id: "sticker-fieldcopy",
    category: "stickers",
    w: 0.24,
    h: 0.1,
    lift: "sticker",
    draw(ctx, w, h) {
      ctx.strokeStyle = tint(cobalt, 0.9);
      ctx.fillStyle = tint(cobalt, 0.9);
      ctx.lineWidth = h * 0.05;
      ctx.strokeRect(h * 0.06, h * 0.06, w - h * 0.12, h - h * 0.12);
      ctx.strokeRect(h * 0.14, h * 0.14, w - h * 0.28, h - h * 0.28);
      ctx.textAlign = "center";
      ctx.font = font(h * 0.34, MONO, 700);
      ctx.fillText("FIELD COPY", w / 2, h * 0.56);
      ctx.font = font(h * 0.14, MONO, 500);
      ctx.fillText("not for circulation", w / 2, h * 0.76);
      distress(ctx, w, h);
    },
  },
  {
    id: "sticker-mark",
    category: "stickers",
    w: 0.14,
    h: 0.14,
    lift: "sticker",
    draw(ctx, w, h) {
      const b = w * 0.08;
      ctx.fillStyle = "#fff";
      roundRect(ctx, 0, 0, w, h, b);
      ctx.fill();
      const s = (w - b * 2) / 32;
      ctx.save();
      ctx.translate(b, b);
      ctx.fillStyle = ink;
      ctx.fillRect(0, 0, 32 * s, 32 * s);
      ctx.fillStyle = sheet;
      ctx.fillRect(14 * s, 6 * s, 7 * s, 20 * s);
      ctx.fillStyle = vermilion;
      ctx.beginPath();
      ctx.moveTo(14 * s, 6 * s);
      ctx.lineTo(14 * s, 13.5 * s);
      ctx.lineTo(7.5 * s, 13.5 * s);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
    },
  },
  {
    id: "sticker-arrow",
    category: "stickers",
    w: 0.2,
    h: 0.1,
    lift: "sticker",
    draw(ctx, w, h) {
      const arrow = (inset: number) => {
        ctx.beginPath();
        ctx.moveTo(inset, h * 0.32 + inset * 0.4);
        ctx.lineTo(w * 0.62, h * 0.32 + inset * 0.4);
        ctx.lineTo(w * 0.62, inset);
        ctx.lineTo(w - inset * 1.4, h / 2);
        ctx.lineTo(w * 0.62, h - inset);
        ctx.lineTo(w * 0.62, h * 0.68 - inset * 0.4);
        ctx.lineTo(inset, h * 0.68 - inset * 0.4);
        ctx.closePath();
      };
      arrow(0);
      ctx.fillStyle = "#fff";
      ctx.fill();
      arrow(h * 0.08);
      ctx.fillStyle = cobalt;
      ctx.fill();
    },
  },
  {
    id: "sticker-check",
    category: "stickers",
    w: 0.12,
    h: 0.12,
    lift: "sticker",
    draw(ctx, w, h) {
      ctx.fillStyle = "#fff";
      ctx.beginPath();
      ctx.arc(w / 2, h / 2, w / 2, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = ink;
      ctx.beginPath();
      ctx.arc(w / 2, h / 2, w * 0.42, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = marigold;
      ctx.lineWidth = w * 0.09;
      ctx.lineCap = "round";
      ctx.lineJoin = "round";
      ctx.beginPath();
      ctx.moveTo(w * 0.3, h * 0.52);
      ctx.lineTo(w * 0.45, h * 0.66);
      ctx.lineTo(w * 0.72, h * 0.36);
      ctx.stroke();
    },
  },
  {
    id: "sticker-bolt",
    category: "stickers",
    w: 0.1,
    h: 0.18,
    lift: "sticker",
    draw(ctx, w, h) {
      const bolt = (k: number) => {
        ctx.beginPath();
        const pts = [
          [0.62, 0], [0.08, 0.58], [0.46, 0.58], [0.3, 1], [0.92, 0.38], [0.54, 0.38], [0.74, 0],
        ];
        pts.forEach(([x, y]) => ctx.lineTo(w / 2 + (x - 0.5) * w * k, h / 2 + (y - 0.5) * h * k));
        ctx.closePath();
      };
      bolt(1);
      ctx.fillStyle = "#fff";
      ctx.fill();
      bolt(0.78);
      ctx.fillStyle = vermilion;
      ctx.fill();
    },
  },

  // fabric
  {
    id: "fabric-gingham",
    category: "fabric",
    w: 0.34,
    h: 0.4,
    lift: "paper",
    draw(ctx, w, h) {
      pinkedRect(ctx, w, h, w * 0.015);
      ctx.save();
      ctx.clip();
      ctx.fillStyle = "#f4eee6";
      ctx.fillRect(0, 0, w, h);
      const s = w / 16;
      ctx.globalAlpha = 0.75;
      for (let i = 0; i < 30; i += 2) {
        ctx.fillStyle = cobalt;
        ctx.fillRect(i * s, 0, s, h);
        ctx.fillStyle = vermilion;
        ctx.fillRect(0, i * s, w, s);
      }
      ctx.globalAlpha = 1;
      grain(ctx, w, h, 0.25);
      ctx.restore();
    },
  },
  {
    id: "fabric-linen",
    category: "fabric",
    w: 0.3,
    h: 0.26,
    lift: "paper",
    draw(ctx, w, h) {
      pinkedRect(ctx, w, h, w * 0.015);
      ctx.save();
      ctx.clip();
      ctx.fillStyle = "#d9cfbd";
      ctx.fillRect(0, 0, w, h);
      const r = rng(21);
      ctx.lineWidth = 1;
      for (let x = 0; x < w; x += 2) {
        ctx.strokeStyle = `rgba(90,70,40,${0.05 + r() * 0.12})`;
        ctx.beginPath();
        ctx.moveTo(x, 0);
        ctx.lineTo(x, h);
        ctx.stroke();
      }
      for (let y = 0; y < h; y += 2) {
        ctx.strokeStyle = `rgba(255,250,240,${0.05 + r() * 0.12})`;
        ctx.beginPath();
        ctx.moveTo(0, y);
        ctx.lineTo(w, y);
        ctx.stroke();
      }
      ctx.restore();
    },
  },
  {
    id: "fabric-ticking",
    category: "fabric",
    w: 0.22,
    h: 0.44,
    lift: "paper",
    draw(ctx, w, h) {
      pinkedRect(ctx, w, h, w * 0.02);
      ctx.save();
      ctx.clip();
      ctx.fillStyle = "#efe9dc";
      ctx.fillRect(0, 0, w, h);
      ctx.fillStyle = ink;
      for (let x = w * 0.08; x < w; x += w * 0.22) {
        ctx.fillRect(x, 0, w * 0.04, h);
        ctx.fillRect(x + w * 0.07, 0, w * 0.015, h);
      }
      grain(ctx, w, h, 0.25);
      ctx.restore();
    },
  },
];

const registry = new Map<string, ScrapDef>(defs.map((d) => [d.id, d]));

export function getDef(id: string): ScrapDef | undefined {
  return registry.get(id);
}

export function registerDef(def: ScrapDef) {
  registry.set(def.id, def);
  spriteCache.forEach((_, key) => {
    if (key.startsWith(def.id + "@")) spriteCache.delete(key);
  });
}

export function listDefs(category?: Category): ScrapDef[] {
  const all = Array.from(registry.values());
  return category ? all.filter((d) => d.category === category) : all;
}

// ---------- sprites: a piece drawn once at a resolution, with its lift baked in ----------

export interface Sprite {
  canvas: HTMLCanvasElement;
  /** Pixels of padding around the piece, holding the shadow. */
  pad: number;
}

const spriteCache = new Map<string, Sprite>();

export function sprite(def: ScrapDef, pxPerUnit: number): Sprite {
  const key = `${def.id}@${pxPerUnit}`;
  const hit = spriteCache.get(key);
  if (hit) return hit;
  const w = Math.max(2, Math.round(def.w * pxPerUnit));
  const h = Math.max(2, Math.round(def.h * pxPerUnit));
  const art = document.createElement("canvas");
  art.width = w;
  art.height = h;
  def.draw(art.getContext("2d")!, w, h);

  const lift = def.lift ?? "paper";
  const blur = lift === "tape" ? 0.004 : lift === "sticker" ? 0.006 : 0.012;
  const pad = Math.ceil(pxPerUnit * (blur * 2 + 0.01));
  const out = document.createElement("canvas");
  out.width = w + pad * 2;
  out.height = h + pad * 2;
  const ctx = out.getContext("2d")!;
  ctx.shadowColor = lift === "tape" ? "rgba(0,0,0,0.12)" : "rgba(0,0,0,0.3)";
  ctx.shadowBlur = pxPerUnit * blur;
  ctx.shadowOffsetY = pxPerUnit * blur * 0.5;
  ctx.drawImage(art, pad, pad);
  const s = { canvas: out, pad };
  spriteCache.set(key, s);
  return s;
}

const thumbCache = new Map<string, string>();

/** A small image for the tray. */
export function thumbnail(def: ScrapDef): string {
  const hit = thumbCache.get(def.id);
  if (hit) return hit;
  const size = 96;
  const k = (size * 0.86) / Math.max(def.w, def.h);
  const s = sprite(def, Math.round(k));
  const c = document.createElement("canvas");
  c.width = c.height = size;
  const ctx = c.getContext("2d")!;
  const sw = s.canvas.width;
  const sh = s.canvas.height;
  const fit = Math.min(size / sw, size / sh);
  ctx.drawImage(s.canvas, (size - sw * fit) / 2, (size - sh * fit) / 2, sw * fit, sh * fit);
  const url = c.toDataURL("image/png");
  thumbCache.set(def.id, url);
  return url;
}

export function forgetThumbnail(id: string) {
  thumbCache.delete(id);
}
