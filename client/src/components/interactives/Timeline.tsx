import { useState } from "react";
import { formatYear, type Timeline } from "@shared/interactives";
import { Frame, niceTicks } from "./parts";

// Events on a true-to-scale line: the gaps between markers are the gaps in time.

export function TimelineWidget({ spec }: { spec: Timeline }) {
  const [open, setOpen] = useState(0);
  const start = spec.events[0].year;
  const end = Math.max(...spec.events.map((e) => e.end ?? e.year));
  const pad = Math.max(1, (end - start) * 0.04);
  const lo = start - pad;
  const hi = end + pad;
  const at = (year: number) => ((year - lo) / (hi - lo)) * 100;
  const ticks = niceTicks(lo, hi, 5).filter((t) => Number.isInteger(t));
  const event = spec.events[open];

  return (
    <Frame title={spec.title} prompt={spec.prompt} note="Drawn to scale by 1Lab from the dates: the gaps are the real gaps in time." testId="interactive-timeline">
      <div className="relative h-16 mx-2" aria-hidden="true">
        <div className="absolute left-0 right-0 top-6 h-px bg-foreground/50" />
        {ticks.map((t) => (
          <span key={t} className="absolute top-9 -translate-x-1/2 text-[11px] tabular-nums text-muted-foreground whitespace-nowrap" style={{ left: `${at(t)}%` }}>
            {formatYear(t)}
          </span>
        ))}
        {spec.events.map((e, i) =>
          e.end !== undefined ? (
            <span key={i} className={`absolute top-[21px] h-[7px] ${i === open ? "bg-foreground" : "bg-foreground/40"}`} style={{ left: `${at(e.year)}%`, width: `${at(e.end) - at(e.year)}%` }} />
          ) : (
            <span key={i} className={`absolute top-[19px] w-[11px] h-[11px] -ml-[5.5px] ${i === open ? "bg-foreground" : "bg-card border border-foreground"}`} style={{ left: `${at(e.year)}%` }} />
          ),
        )}
      </div>
      <ol className="mt-2 divide-y divide-border border-y border-border">
        {spec.events.map((e, i) => (
          <li key={i}>
            <button
              type="button"
              onClick={() => setOpen(i)}
              aria-expanded={i === open}
              className={`w-full text-left py-2.5 flex gap-4 items-baseline transition-colors ${i === open ? "" : "hover:bg-muted/50"}`}
            >
              <span className="w-28 shrink-0 text-xs font-medium tabular-nums text-muted-foreground">
                {formatYear(e.year)}
                {e.end !== undefined && `–${formatYear(e.end)}`}
              </span>
              <span className="min-w-0">
                <span className={`block text-[0.975rem] leading-snug ${i === open ? "font-semibold" : "font-medium"}`}>{e.label}</span>
                {i === open && event.detail && <span className="block mt-1 text-sm leading-relaxed text-muted-foreground">{event.detail}</span>}
              </span>
            </button>
          </li>
        ))}
      </ol>
    </Frame>
  );
}
