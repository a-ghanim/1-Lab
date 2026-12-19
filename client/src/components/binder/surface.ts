// Draws one side of a page (or a cover lining) to a canvas: paper, coil holes, tab, and every
// piece laid on it. Pieces are part of the texture, so they bend with the page as it turns.

import {
  COIL_PITCH,
  COVER_D,
  GUT,
  MARGIN,
  PAGE_H,
  PAGE_W,
  RING_R,
  SECTION_COLORS,
  SECTION_NAMES,
  SECTION_PAPER,
  SIDE_COUNT,
  TAB_H,
  TAB_OUT,
  isLeftSide,
  pageOfSide,
  sectionOfSide,
  tabOfSide,
  tabTop,
  type Scrap,
} from "./model";
import { PAPER } from "@/components/landing/PaperObjects";
import { getDef, grain, rng, sprite } from "./scraps";

/** Hole centres, measured down from the paper's top edge: one per turn of the coil. */
export const HOLE_YS: number[] = (() => {
  const n = Math.floor((PAGE_H - 0.06) / COIL_PITCH) + 1;
  const first = (PAGE_H - (n - 1) * COIL_PITCH) / 2;
  return Array.from({ length: n }, (_, i) => first + i * COIL_PITCH);
})();
const HOLE_R = 0.008;
/** How far in from the paper's inner edge the holes are punched. The covers sit off the coil's
 * axis, so their holes come in a little closer to where the wire crosses them. */
export const PAGE_HOLE_IN = RING_R - GUT;
export const COVER_HOLE_IN = Math.sqrt(RING_R * RING_R - COVER_D * COVER_D) - GUT;
const SANS = "Inter, -apple-system, BlinkMacSystemFont, sans-serif";

export const SURFACE_W = PAGE_W + MARGIN;
export const SURFACE_H = PAGE_H + MARGIN * 2;

/** Where the paper's top-left corner sits on the canvas, in binder units. */
function paperOrigin(side: number) {
  return { ox: isLeftSide(side) ? MARGIN : 0, oy: MARGIN };
}

export type Hit = { kind: "scrap"; id: string } | { kind: "tab"; section: number } | { kind: "paper" };

/** What is under a point given in the side's own units (x from the visible left edge, y from the top). */
export function hitTest(side: number, scraps: Scrap[], x: number, y: number): Hit | null {
  const sorted = [...scraps].sort((a, b) => b.z - a.z);
  for (const s of sorted) {
    const def = getDef(s.kind);
    if (!def) continue;
    const dx = x - s.x;
    const dy = y - s.y;
    const c = Math.cos(-s.rot);
    const n = Math.sin(-s.rot);
    const lx = (dx * c - dy * n) / s.scale;
    const ly = (dx * n + dy * c) / s.scale;
    if (Math.abs(lx) <= def.w / 2 && Math.abs(ly) <= def.h / 2) return { kind: "scrap", id: s.id };
  }
  const tab = tabOfSide(side);
  if (tab !== null) {
    const top = tabTop(tab);
    const inX = isLeftSide(side) ? x >= -TAB_OUT && x <= 0 : x >= PAGE_W && x <= PAGE_W + TAB_OUT;
    if (inX && y >= top && y <= top + TAB_H) return { kind: "tab", section: tab };
  }
  if (x >= 0 && x <= PAGE_W && y >= 0 && y <= PAGE_H) return { kind: "paper" };
  return null;
}

/** A mesh uv (u from the inner edge outward, v up) to the side's own units. */
export function uvToSide(side: number, u: number, v: number) {
  const cu = isLeftSide(side) ? 1 - u : u;
  const { ox, oy } = paperOrigin(side);
  return { x: cu * SURFACE_W - ox, y: (1 - v) * SURFACE_H - oy };
}

/** Low-frequency tone variation: no sheet of paper is one flat colour. */
function mottle(seed: number): HTMLCanvasElement {
  const c = document.createElement("canvas");
  c.width = 14;
  c.height = 19;
  const ctx = c.getContext("2d")!;
  const img = ctx.createImageData(c.width, c.height);
  const r = rng(seed);
  for (let i = 0; i < img.data.length; i += 4) {
    const v = 214 + Math.floor(r() * 41);
    img.data[i] = v;
    img.data[i + 1] = v - 2;
    img.data[i + 2] = v - 6;
    img.data[i + 3] = 255;
  }
  ctx.putImageData(img, 0, 0);
  return c;
}

export class Surface {
  readonly canvas: HTMLCanvasElement;
  private ctx: CanvasRenderingContext2D;
  private through: HTMLCanvasElement | null = null;
  private tone: HTMLCanvasElement;

  constructor(
    readonly side: number,
    readonly ppu: number,
  ) {
    this.canvas = document.createElement("canvas");
    this.canvas.width = Math.round(SURFACE_W * ppu);
    this.canvas.height = Math.round(SURFACE_H * ppu);
    this.ctx = this.canvas.getContext("2d")!;
    this.tone = mottle(side * 31 + 5);
  }

  /** The other face's pieces, mirrored and soft, as they show through the sheet. */
  private drawThrough(pieces: Scrap[], ox: number, oy: number) {
    const { ppu: P } = this;
    if (!this.through) {
      this.through = document.createElement("canvas");
      this.through.width = this.canvas.width;
      this.through.height = this.canvas.height;
    }
    const tctx = this.through.getContext("2d")!;
    tctx.clearRect(0, 0, this.through.width, this.through.height);
    for (const s of [...pieces].sort((a, b) => a.z - b.z)) {
      const def = getDef(s.kind);
      if (!def) continue;
      const sp = sprite(def, P);
      tctx.save();
      // The same spot on the other face is mirrored across the sheet.
      tctx.translate((ox + PAGE_W - s.x) * P, (oy + s.y) * P);
      tctx.rotate(-s.rot);
      tctx.scale(-s.scale, s.scale);
      tctx.drawImage(sp.canvas, -sp.canvas.width / 2, -sp.canvas.height / 2);
      tctx.restore();
    }
    const ctx = this.ctx;
    ctx.save();
    ctx.globalAlpha = 0.035;
    ctx.globalCompositeOperation = "multiply";
    ctx.filter = `blur(${Math.max(1.5, 0.0045 * P).toFixed(1)}px)`;
    ctx.drawImage(this.through, 0, 0);
    ctx.restore();
  }

  draw(scraps: Scrap[], selectedId: string | null, through: Scrap[] = []) {
    const { ctx, side, ppu: P } = this;
    const W = this.canvas.width;
    const H = this.canvas.height;
    const left = isLeftSide(side);
    const { ox, oy } = paperOrigin(side);
    const page = pageOfSide(side);
    const isCover = typeof page !== "number";
    const section = sectionOfSide(side);
    ctx.clearRect(0, 0, W, H);

    // Tab first, so the paper's edge sits over its root.
    const tab = tabOfSide(side);
    if (tab !== null) {
      const c = SECTION_COLORS[tab];
      const ty = (oy + tabTop(tab)) * P;
      const th = TAB_H * P;
      const tw = (TAB_OUT + 0.02) * P;
      const tx = left ? (ox - TAB_OUT) * P : (PAGE_W - 0.02) * P;
      const r = 0.018 * P;
      ctx.fillStyle = c.fill;
      ctx.beginPath();
      if (left) ctx.roundRect(tx, ty, tw, th, [r, 0, 0, r]);
      else ctx.roundRect(tx, ty, tw, th, [0, r, r, 0]);
      ctx.fill();
      ctx.save();
      ctx.translate(left ? (ox - TAB_OUT * 0.45) * P : (PAGE_W + TAB_OUT * 0.45) * P, ty + th / 2);
      ctx.rotate(left ? -Math.PI / 2 : Math.PI / 2);
      ctx.fillStyle = c.text;
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.font = `600 ${0.045 * P}px ${SANS}`;
      ctx.fillText(String(tab + 1).padStart(2, "0"), 0, 0);
      ctx.restore();
    }

    // Paper.
    const px0 = ox * P;
    const py0 = oy * P;
    const pw = PAGE_W * P;
    const ph = PAGE_H * P;
    const stock = isCover ? { fill: "#d9d7d1", rule: "plain" as const } : SECTION_PAPER[section];
    ctx.fillStyle = stock.fill;
    ctx.fillRect(px0, py0, pw, ph);
    ctx.save();
    ctx.beginPath();
    ctx.rect(px0, py0, pw, ph);
    ctx.clip();
    if (stock.rule === "grid") {
      ctx.strokeStyle = "rgba(29,29,27,0.07)";
      ctx.lineWidth = Math.max(1, P * 0.0012);
      for (let gx = 0.04; gx < PAGE_W; gx += 0.04) {
        ctx.beginPath();
        ctx.moveTo(px0 + gx * P, py0);
        ctx.lineTo(px0 + gx * P, py0 + ph);
        ctx.stroke();
      }
      for (let gy = 0.04; gy < PAGE_H; gy += 0.04) {
        ctx.beginPath();
        ctx.moveTo(px0, py0 + gy * P);
        ctx.lineTo(px0 + pw, py0 + gy * P);
        ctx.stroke();
      }
    } else if (stock.rule === "dots") {
      ctx.fillStyle = "rgba(29,29,27,0.16)";
      for (let gx = 0.05; gx < PAGE_W; gx += 0.05)
        for (let gy = 0.05; gy < PAGE_H; gy += 0.05) ctx.fillRect(px0 + gx * P - 1, py0 + gy * P - 1, 2, 2);
    }
    // Tone: soft mottling, then grain.
    ctx.save();
    ctx.globalCompositeOperation = "multiply";
    ctx.globalAlpha = isCover ? 0.35 : 0.22;
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = "high";
    ctx.drawImage(this.tone, px0, py0, pw, ph);
    ctx.restore();
    grain(ctx, W, H, isCover ? 0.12 : 0.07);
    if (!isCover) {
      // Handled edges: a warm tint that fades in from each edge, stronger at the outer corners.
      const e = 0.055 * P;
      const warm = (a: number) => `rgba(140,104,52,${a})`;
      const edges: [number, number, number, number, number][] = [
        [px0, py0, px0, py0 + e, 0.09],
        [px0, py0 + ph, px0, py0 + ph - e, 0.11],
      ];
      const outerX = left ? px0 : px0 + pw;
      edges.push([outerX, py0, outerX + (left ? e : -e), py0, 0.12]);
      for (const [x0, y0, x1, y1, a] of edges) {
        const lg = ctx.createLinearGradient(x0, y0, x1, y1);
        lg.addColorStop(0, warm(a));
        lg.addColorStop(1, warm(0));
        ctx.fillStyle = lg;
        ctx.fillRect(px0, py0, pw, ph);
      }
      for (const cy of [py0, py0 + ph]) {
        const rg = ctx.createRadialGradient(outerX, cy, 0, outerX, cy, 0.14 * P);
        rg.addColorStop(0, warm(0.1));
        rg.addColorStop(1, warm(0));
        ctx.fillStyle = rg;
        ctx.fillRect(px0, py0, pw, ph);
      }
      if (through.length) this.drawThrough(through, ox, oy);
    }
    // Gutter shade toward the coil.
    const gx = left ? px0 + pw : px0;
    const g = ctx.createLinearGradient(gx, 0, gx + (left ? -1 : 1) * 0.12 * P, 0);
    g.addColorStop(0, "rgba(0,0,0,0.16)");
    g.addColorStop(1, "rgba(0,0,0,0)");
    ctx.fillStyle = g;
    ctx.fillRect(px0, py0, pw, ph);

    // Running head and folio.
    if (!isCover) {
      ctx.fillStyle = "rgba(29,29,27,0.5)";
      ctx.font = `500 ${0.018 * P}px ${SANS}`;
      ctx.textBaseline = "alphabetic";
      const head = `${String(section + 1).padStart(2, "0")} — ${SECTION_NAMES[section].toUpperCase()}`;
      const folio = String(side).padStart(2, "0");
      const innerX = left ? px0 + pw - 0.1 * P : px0 + 0.1 * P;
      const outerX = left ? px0 + 0.05 * P : px0 + pw - 0.05 * P;
      ctx.textAlign = left ? "right" : "left";
      ctx.fillText(head, innerX, py0 + 0.045 * P);
      ctx.textAlign = left ? "left" : "right";
      ctx.fillText(`1LAB ARCHIVE · ${folio}/${SIDE_COUNT - 2}`, outerX, py0 + ph - 0.03 * P);
    }
    ctx.restore();
    // The cut edge of the sheet.
    ctx.strokeStyle = isCover ? "rgba(40,40,40,0.18)" : "rgba(70,58,40,0.2)";
    ctx.lineWidth = Math.max(1, 0.0014 * P);
    ctx.strokeRect(px0 + 0.5, py0 + 0.5, pw - 1, ph - 1);

    // Pieces.
    const sorted = [...scraps].sort((a, b) => a.z - b.z);
    for (const s of sorted) {
      const def = getDef(s.kind);
      if (!def) continue;
      const sp = sprite(def, P);
      ctx.save();
      ctx.translate((ox + s.x) * P, (oy + s.y) * P);
      ctx.rotate(s.rot);
      ctx.scale(s.scale, s.scale);
      ctx.drawImage(sp.canvas, -sp.canvas.width / 2, -sp.canvas.height / 2);
      ctx.restore();
    }

    // Holes for the coil, punched after the pieces so nothing covers them.
    {
      const inset = (isCover ? COVER_HOLE_IN : PAGE_HOLE_IN) * P;
      const hx = left ? px0 + pw - inset : px0 + inset;
      const r = HOLE_R * P;
      // The wire wears a faint grey rim into the paper around each hole.
      ctx.save();
      for (const hy of HOLE_YS) {
        const rg = ctx.createRadialGradient(hx, py0 + hy * P, r, hx, py0 + hy * P, r * 1.7);
        rg.addColorStop(0, "rgba(60,52,40,0.22)");
        rg.addColorStop(1, "rgba(60,52,40,0)");
        ctx.fillStyle = rg;
        ctx.beginPath();
        ctx.arc(hx, py0 + hy * P, r * 1.7, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
      ctx.save();
      ctx.globalCompositeOperation = "destination-out";
      for (const hy of HOLE_YS) {
        ctx.beginPath();
        ctx.arc(hx, py0 + hy * P, r, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    }

    // Selection: a dashed outline with square handles, drawn on the paper so it follows the page.
    const sel = selectedId ? scraps.find((s) => s.id === selectedId) : null;
    const selDef = sel ? getDef(sel.kind) : null;
    if (sel && selDef) {
      ctx.save();
      ctx.translate((ox + sel.x) * P, (oy + sel.y) * P);
      ctx.rotate(sel.rot);
      const w = selDef.w * sel.scale * P + 0.02 * P;
      const h = selDef.h * sel.scale * P + 0.02 * P;
      ctx.lineWidth = Math.max(2, 0.004 * P);
      ctx.strokeStyle = "rgba(255,255,255,0.9)";
      ctx.strokeRect(-w / 2, -h / 2, w, h);
      ctx.setLineDash([0.012 * P, 0.008 * P]);
      ctx.strokeStyle = PAPER.ink;
      ctx.strokeRect(-w / 2, -h / 2, w, h);
      ctx.setLineDash([]);
      const k = 0.016 * P;
      for (const [cx, cy] of [
        [-w / 2, -h / 2],
        [w / 2, -h / 2],
        [w / 2, h / 2],
        [-w / 2, h / 2],
      ]) {
        ctx.fillStyle = PAPER.sheet;
        ctx.fillRect(cx - k / 2, cy - k / 2, k, k);
        ctx.strokeStyle = PAPER.ink;
        ctx.strokeRect(cx - k / 2, cy - k / 2, k, k);
      }
      ctx.restore();
    }
  }
}
