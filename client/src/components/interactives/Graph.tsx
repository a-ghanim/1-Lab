import { useId, useMemo, useRef, useState } from "react";
import { Minus, Plus, RotateCcw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { compile } from "@shared/expr";
import type { Graph as GraphSpec } from "@shared/interactives";
import { fmt, Frame, niceTicks, Range, useWidth } from "./parts";

// Plots formulas with the app's own parser (shared/expr.ts): every point drawn is computed here.
// Drag to move around, use + and − to zoom, and move the sliders to change the parameters.

const HEIGHT = 300;
const PAD = { left: 40, right: 12, top: 12, bottom: 26 };
const DASH = ["", "6 4", "2 4"];

type View = { x0: number; x1: number; y0: number; y1: number };

function autoY(fns: ((x: number) => number)[], x0: number, x1: number): [number, number] {
  const ys: number[] = [];
  for (const f of fns) for (let i = 0; i <= 200; i++) {
    const y = f(x0 + ((x1 - x0) * i) / 200);
    if (Number.isFinite(y)) ys.push(y);
  }
  if (!ys.length) return [-1, 1];
  ys.sort((a, b) => a - b);
  // Ignore the far ends so an asymptote doesn't flatten the rest of the curve.
  let lo = ys[Math.floor(ys.length * 0.03)];
  let hi = ys[Math.ceil(ys.length * 0.97) - 1];
  if (lo > 0 && lo < (hi - lo) * 0.5) lo = 0;
  if (hi < 0 && -hi < (hi - lo) * 0.5) hi = 0;
  if (hi - lo < 1e-9) return [lo - 1, hi + 1];
  const pad = (hi - lo) * 0.1;
  return [lo - pad, hi + pad];
}

export function GraphWidget({ spec }: { spec: GraphSpec }) {
  const names = spec.params.map((p) => p.name);
  const formulas = useMemo(() => spec.functions.map((f) => compile(f.formula, names)!), [spec]); // parsed before, so never null
  const start = useMemo(() => Object.fromEntries(spec.params.map((p) => [p.name, p.value])), [spec]);
  const [vars, setVars] = useState<Record<string, number>>(start);
  const home = useMemo<View>(() => {
    const [x0, x1] = spec.x;
    const [y0, y1] = spec.y ?? autoY(formulas.map((f) => (x: number) => f({ ...start, x })), x0, x1);
    return { x0, x1, y0, y1 };
  }, [spec, formulas, start]);
  const [view, setView] = useState<View>(home);
  const [hover, setHover] = useState<number | null>(null);
  const [ref, width] = useWidth<HTMLDivElement>();
  const drag = useRef<{ px: number; py: number; view: View } | null>(null);
  const clip = `plot${useId().replace(/[^a-zA-Z0-9]/g, "")}`;

  const plotW = Math.max(1, width - PAD.left - PAD.right);
  const plotH = HEIGHT - PAD.top - PAD.bottom;
  const sx = (x: number) => PAD.left + ((x - view.x0) / (view.x1 - view.x0)) * plotW;
  const sy = (y: number) => PAD.top + (1 - (y - view.y0) / (view.y1 - view.y0)) * plotH;

  const paths = formulas.map((f) => {
    const n = Math.max(200, Math.round(plotW));
    let d = "";
    let prev: number | null = null;
    for (let i = 0; i <= n; i++) {
      const x = view.x0 + ((view.x1 - view.x0) * i) / n;
      const y = f({ ...vars, x });
      // Break the line where the function is undefined or jumps across the whole view (an asymptote).
      if (!Number.isFinite(y) || (prev !== null && Math.abs(y - prev) > (view.y1 - view.y0) * 2)) {
        prev = Number.isFinite(y) ? y : null;
        if (!Number.isFinite(y)) continue;
        d += `M${sx(x).toFixed(1)},${sy(Math.max(view.y0 - 1e6, Math.min(view.y1 + 1e6, y))).toFixed(1)}`;
        continue;
      }
      d += `${prev === null ? "M" : "L"}${sx(x).toFixed(1)},${sy(Math.max(view.y0 - 1e6, Math.min(view.y1 + 1e6, y))).toFixed(1)}`;
      prev = y;
    }
    return d;
  });

  const xt = niceTicks(view.x0, view.x1, Math.max(3, Math.round(plotW / 80)));
  const yt = niceTicks(view.y0, view.y1, 5);
  const zoom = (factor: number) =>
    setView((v) => {
      const cx = (v.x0 + v.x1) / 2;
      const cy = (v.y0 + v.y1) / 2;
      return { x0: cx - ((cx - v.x0) * factor), x1: cx + ((v.x1 - cx) * factor), y0: cy - ((cy - v.y0) * factor), y1: cy + ((v.y1 - cy) * factor) };
    });

  const onDown = (e: React.PointerEvent) => {
    (e.target as Element).setPointerCapture?.(e.pointerId);
    drag.current = { px: e.clientX, py: e.clientY, view };
  };
  const onMove = (e: React.PointerEvent<SVGSVGElement>) => {
    const box = e.currentTarget.getBoundingClientRect();
    const px = e.clientX - box.left;
    if (px >= PAD.left && px <= PAD.left + plotW) setHover(view.x0 + ((px - PAD.left) / plotW) * (view.x1 - view.x0));
    const d = drag.current;
    if (!d) return;
    const dx = ((e.clientX - d.px) / plotW) * (d.view.x1 - d.view.x0);
    const dy = ((e.clientY - d.py) / plotH) * (d.view.y1 - d.view.y0);
    setView({ x0: d.view.x0 - dx, x1: d.view.x1 - dx, y0: d.view.y0 + dy, y1: d.view.y1 + dy });
  };
  const changed = view !== home || spec.params.some((p) => vars[p.name] !== p.value);
  const hoverValues = hover === null ? [] : formulas.map((f) => f({ ...vars, x: hover }));

  return (
    <Frame title={spec.title} prompt={spec.prompt} note="Plotted by 1Lab from the formula. Drag to move around." testId="interactive-graph">
      <div className="flex flex-wrap items-center justify-between gap-3 mb-3">
        <ul className="flex flex-wrap gap-x-5 gap-y-1 text-sm">
          {spec.functions.map((f, i) => (
            <li key={i} className="flex items-center gap-2">
              <svg width="22" height="8" aria-hidden="true" className="text-foreground">
                <line x1="0" y1="4" x2="22" y2="4" stroke="currentColor" strokeWidth="2" strokeDasharray={DASH[i]} />
              </svg>
              <span>
                {f.label && <span className="text-muted-foreground">{f.label}: </span>}
                <span className="font-medium">y = {f.formula}</span>
              </span>
            </li>
          ))}
        </ul>
        <div className="flex gap-1">
          <Button type="button" variant="outline" size="icon" className="h-8 w-8" onClick={() => zoom(0.7)} aria-label="Zoom in">
            <Plus />
          </Button>
          <Button type="button" variant="outline" size="icon" className="h-8 w-8" onClick={() => zoom(1 / 0.7)} aria-label="Zoom out">
            <Minus />
          </Button>
          {changed && (
            <Button type="button" variant="ghost" size="icon" className="h-8 w-8" onClick={() => { setView(home); setVars(start); }} aria-label="Back to the lesson's example">
              <RotateCcw />
            </Button>
          )}
        </div>
      </div>

      <div ref={ref} className="relative">
        {width > 0 && (
          <svg
            width={width}
            height={HEIGHT}
            className="block touch-none cursor-grab active:cursor-grabbing text-foreground"
            onPointerDown={onDown}
            onPointerMove={onMove}
            onPointerUp={() => (drag.current = null)}
            onPointerLeave={() => { drag.current = null; setHover(null); }}
            role="img"
            aria-label={`Graph of ${spec.functions.map((f) => `y = ${f.formula}`).join(" and ")}`}
          >
            <defs>
              <clipPath id={clip}>
                <rect x={PAD.left} y={PAD.top} width={plotW} height={plotH} />
              </clipPath>
            </defs>
            {xt.map((t) => (
              <g key={`x${t}`}>
                <line x1={sx(t)} x2={sx(t)} y1={PAD.top} y2={PAD.top + plotH} className="stroke-border" />
                <text x={sx(t)} y={HEIGHT - 8} textAnchor="middle" className="fill-muted-foreground text-[11px] tabular-nums">{fmt(t, 3)}</text>
              </g>
            ))}
            {yt.map((t) => (
              <g key={`y${t}`}>
                <line x1={PAD.left} x2={PAD.left + plotW} y1={sy(t)} y2={sy(t)} className="stroke-border" />
                <text x={PAD.left - 6} y={sy(t) + 4} textAnchor="end" className="fill-muted-foreground text-[11px] tabular-nums">{fmt(t, 3)}</text>
              </g>
            ))}
            <g clipPath={`url(#${clip})`}>
              {view.y0 < 0 && view.y1 > 0 && <line x1={PAD.left} x2={PAD.left + plotW} y1={sy(0)} y2={sy(0)} stroke="currentColor" strokeOpacity={0.45} />}
              {view.x0 < 0 && view.x1 > 0 && <line x1={sx(0)} x2={sx(0)} y1={PAD.top} y2={PAD.top + plotH} stroke="currentColor" strokeOpacity={0.45} />}
              {paths.map((d, i) => (
                <path key={i} d={d} fill="none" stroke="currentColor" strokeWidth={2} strokeDasharray={DASH[i]} />
              ))}
              {hover !== null && (
                <>
                  <line x1={sx(hover)} x2={sx(hover)} y1={PAD.top} y2={PAD.top + plotH} stroke="currentColor" strokeOpacity={0.3} />
                  {hoverValues.map((y, i) =>
                    Number.isFinite(y) ? <rect key={i} x={sx(hover) - 3.5} y={sy(y) - 3.5} width={7} height={7} fill="currentColor" /> : null,
                  )}
                </>
              )}
            </g>
          </svg>
        )}
      </div>
      <p className="mt-2 min-h-5 text-xs tabular-nums text-muted-foreground" aria-live="polite">
        {hover !== null
          ? `x = ${fmt(hover, 3)}: ${hoverValues.map((y, i) => `${spec.functions[i].label ?? `y${spec.functions.length > 1 ? i + 1 : ""}`} = ${Number.isFinite(y) ? fmt(y, 4) : "undefined"}`).join(", ")}`
          : "Point at the graph to read values."}
      </p>

      {spec.params.length > 0 && (
        <div className="mt-4 grid sm:grid-cols-2 gap-x-6 gap-y-3">
          {spec.params.map((p) => (
            <Range
              key={p.name}
              label={p.name}
              value={vars[p.name]}
              min={p.min}
              max={p.max}
              step={p.step}
              display={fmt(vars[p.name], 3)}
              onChange={(v) => setVars((s) => ({ ...s, [p.name]: v }))}
            />
          ))}
        </div>
      )}
    </Frame>
  );
}
