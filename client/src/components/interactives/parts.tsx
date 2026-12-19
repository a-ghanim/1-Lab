import { useEffect, useRef, useState, type ReactNode } from "react";

// Pieces every interactive shares: the frame, sliders, read-outs, and hooks for size and motion.
// Ink only, square corners and hairlines, like the rest of the lesson column (DESIGN.md).

export function Frame({
  title,
  prompt,
  note,
  children,
  testId,
}: {
  title: string;
  prompt?: string;
  /** What the piece is: computed, or an illustration. */
  note: string;
  children: ReactNode;
  testId?: string;
}) {
  return (
    <figure className="my-10 bg-card border border-border" data-testid={testId}>
      <div className="p-5 md:p-6">
        <figcaption className="text-[1.05rem] leading-snug font-semibold">{title}</figcaption>
        {prompt && <p className="mt-1 text-sm leading-relaxed text-muted-foreground">{prompt}</p>}
        <div className="mt-5">{children}</div>
      </div>
      <p className="px-5 md:px-6 py-2.5 border-t border-border text-xs text-muted-foreground">{note}</p>
    </figure>
  );
}

export function Range({
  label,
  value,
  min,
  max,
  step,
  display,
  onChange,
}: {
  label: string;
  value: number;
  min: number;
  max: number;
  step: number;
  display: string;
  onChange: (value: number) => void;
}) {
  return (
    <label className="block text-sm">
      <span className="flex items-baseline justify-between gap-3">
        <span className="text-muted-foreground">{label}</span>
        <span className="tabular-nums font-medium">{display}</span>
      </span>
      <input
        type="range"
        min={min}
        max={max}
        step={step}
        value={value}
        onChange={(e) => onChange(Number(e.target.value))}
        className="mt-1.5 w-full accent-foreground cursor-pointer"
      />
    </label>
  );
}

/** A row of computed results. */
export function Readouts({ items }: { items: [label: string, value: string][] }) {
  return (
    <dl className="grid grid-cols-2 sm:grid-cols-3 gap-px bg-border border border-border">
      {items.map(([label, value]) => (
        <div key={label} className="bg-card px-3 py-2.5">
          <dt className="text-xs text-muted-foreground">{label}</dt>
          <dd className="mt-0.5 text-[0.975rem] font-medium tabular-nums">{value}</dd>
        </div>
      ))}
    </dl>
  );
}

/** Two-way choice drawn as joined square buttons. */
export function Toggle<T extends string>({
  value,
  options,
  onChange,
  label,
}: {
  value: T;
  options: [T, string][];
  onChange: (value: T) => void;
  label: string;
}) {
  return (
    <div role="radiogroup" aria-label={label} className="inline-flex border border-border">
      {options.map(([v, text]) => (
        <button
          key={v}
          type="button"
          role="radio"
          aria-checked={value === v}
          onClick={() => onChange(v)}
          className={`px-3 min-h-8 text-xs font-medium transition-colors ${
            value === v ? "bg-foreground text-background" : "hover:bg-muted"
          }`}
        >
          {text}
        </button>
      ))}
    </div>
  );
}

/** The width of an element, kept up to date, so drawings keep 12px text at any size. */
export function useWidth<T extends HTMLElement>(): [React.RefObject<T | null>, number] {
  const ref = useRef<T>(null);
  const [width, setWidth] = useState(0);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const observer = new ResizeObserver(([entry]) => setWidth(Math.round(entry.contentRect.width)));
    observer.observe(el);
    setWidth(Math.round(el.getBoundingClientRect().width));
    return () => observer.disconnect();
  }, []);
  return [ref, width];
}

export function prefersReducedMotion(): boolean {
  return typeof matchMedia !== "undefined" && matchMedia("(prefers-reduced-motion: reduce)").matches;
}

/** Calls draw with seconds elapsed on each frame while running. */
export function useAnimation(running: boolean, onFrame: (seconds: number) => void) {
  const frame = useRef(onFrame);
  frame.current = onFrame;
  useEffect(() => {
    if (!running) return;
    let id = 0;
    const start = performance.now();
    const tick = (now: number) => {
      frame.current((now - start) / 1000);
      id = requestAnimationFrame(tick);
    };
    id = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(id);
  }, [running]);
}

/** Tick marks at round numbers across a range. */
export function niceTicks(min: number, max: number, count = 5): number[] {
  const span = max - min;
  if (!(span > 0)) return [min];
  const raw = span / count;
  const power = 10 ** Math.floor(Math.log10(raw));
  const step = [1, 2, 2.5, 5, 10].map((m) => m * power).find((s) => span / s <= count) ?? 10 * power;
  const ticks: number[] = [];
  for (let v = Math.ceil(min / step) * step; v <= max + step * 1e-9; v += step) ticks.push(Math.abs(v) < step * 1e-9 ? 0 : v);
  return ticks;
}

export function fmt(value: number, digits = 2): string {
  return value.toLocaleString("en-US", { maximumFractionDigits: digits });
}
