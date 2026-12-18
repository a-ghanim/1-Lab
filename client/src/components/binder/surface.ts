// Draws one side of a page (or a cover lining) to a canvas: paper, ring holes, tab, and every
// piece laid on it. Pieces are part of the texture, so they bend with the page as it turns.

import {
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
import { getDef, grain, sprite } from "./scraps";

export const RING_YS = [0.14, 0.3, 0.46, 0.9, 1.06, 1.22];
const HOLE_R = 0.013;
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

export class Surface {
  readonly canvas: HTMLCanvasElement;
  private ctx: CanvasRenderingContext2D;

  constructor(
    readonly side: number,
    readonly ppu: number,
  ) {
    this.canvas = document.createElement("canvas");
    this.canvas.width = Math.round(SURFACE_W * ppu);
    this.canvas.height = Math.round(SURFACE_H * ppu);
    this.ctx = this.canvas.getContext("2d")!;
  }

  draw(scraps: Scrap[], selectedId: string | null) {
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
    grain(ctx, W, H, isCover ? 0.12 : 0.06);
    // Gutter shade toward the rings.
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

    // Ring holes, punched after the pieces so nothing covers them.
    if (!isCover) {
      ctx.save();
      ctx.globalCompositeOperation = "destination-out";
      const hx = left ? px0 + pw - (RING_R - GUT) * P : px0 + (RING_R - GUT) * P;
      for (const ry of RING_YS) {
        ctx.beginPath();
        ctx.arc(hx, py0 + ry * P, HOLE_R * P, 0, Math.PI * 2);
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
