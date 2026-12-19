import { useState } from "react";
import { ChevronLeft, ChevronRight, RotateCcw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { configuration, ELEMENTS, shells } from "@shared/elements";
import type { Atom } from "@shared/interactives";
import { fmt, Frame, prefersReducedMotion, Readouts, useAnimation } from "./parts";

// The shell (Bohr) model of elements 1 to 20, from shared/elements.ts.

export function AtomWidget({ spec }: { spec: Atom }) {
  const [z, setZ] = useState(spec.element);
  const [spin, setSpin] = useState(0);
  useAnimation(!prefersReducedMotion(), (s) => setSpin(s * 0.25));
  const e = ELEMENTS[z - 1];
  const filled = shells(z);
  const size = 240;
  const c = size / 2;
  const radius = (i: number) => 34 + i * 22;

  return (
    <Frame title={spec.title} prompt={spec.prompt} note="The shell (Bohr) model: a simplified picture. Data from IUPAC, computed by 1Lab." testId="interactive-atom">
      <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
        <div className="flex items-center gap-1">
          <Button type="button" variant="outline" size="icon" className="h-8 w-8" disabled={z <= 1} onClick={() => setZ(z - 1)} aria-label="Previous element">
            <ChevronLeft />
          </Button>
          <span className="w-28 text-center text-sm font-medium" aria-live="polite">
            {e.z}. {e.name}
          </span>
          <Button type="button" variant="outline" size="icon" className="h-8 w-8" disabled={z >= 20} onClick={() => setZ(z + 1)} aria-label="Next element">
            <ChevronRight />
          </Button>
        </div>
        {z !== spec.element && (
          <Button type="button" size="sm" variant="ghost" onClick={() => setZ(spec.element)} className="gap-1.5">
            <RotateCcw className="w-3.5 h-3.5" />
            Lesson's example
          </Button>
        )}
      </div>
      <div className="flex justify-center">
        <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} className="text-foreground max-w-full" role="img" aria-label={`${e.name}: ${filled.join(", ")} electrons in its shells`}>
          {filled.map((count, i) => (
            <g key={i}>
              <circle cx={c} cy={c} r={radius(i)} fill="none" className="stroke-border" strokeWidth={1.5} />
              {Array.from({ length: count }, (_, k) => {
                const angle = (2 * Math.PI * k) / count + spin * (i % 2 ? -1 : 1) / (i + 1);
                return <rect key={k} x={c + radius(i) * Math.cos(angle) - 4} y={c + radius(i) * Math.sin(angle) - 4} width={8} height={8} fill="currentColor" />;
              })}
            </g>
          ))}
          <rect x={c - 20} y={c - 20} width={40} height={40} fill="currentColor" />
          <text x={c} y={c + 6} textAnchor="middle" className="fill-background text-[17px] font-semibold">{e.symbol}</text>
        </svg>
      </div>
      <div className="mt-4">
        <Readouts
          items={[
            ["Protons", String(e.z)],
            ["Electrons", String(e.z)],
            ["Per shell", filled.join(", ")],
            ["Configuration", configuration(e.z)],
            ["Group / period", `${e.group} / ${e.period}`],
            ["Atomic weight", fmt(e.weight, 4)],
          ]}
        />
      </div>
    </Frame>
  );
}
