import { lazy, Suspense, useMemo } from "react";
import { parseInteractives, type Interactive, type Section } from "@shared/interactives";
import { KeyboardWidget } from "./Keyboard";
import { GraphWidget } from "./Graph";
import { CircuitWidget, PendulumWidget, ProjectileWidget, WaveWidget } from "./Physics";
import { AtomWidget } from "./Atom";
import { TimelineWidget } from "./Timeline";
import { SketchWidget } from "./Sketch";

// The map brings its own map data, so it loads only when a lesson has one.
const WorldMapWidget = lazy(() => import("./WorldMap"));

export function InteractivePiece({ spec }: { spec: Interactive }) {
  switch (spec.widget) {
    case "keyboard":
      return <KeyboardWidget spec={spec} />;
    case "graph":
      return <GraphWidget spec={spec} />;
    case "projectile":
      return <ProjectileWidget spec={spec} />;
    case "pendulum":
      return <PendulumWidget spec={spec} />;
    case "wave":
      return <WaveWidget spec={spec} />;
    case "circuit":
      return <CircuitWidget spec={spec} />;
    case "atom":
      return <AtomWidget spec={spec} />;
    case "map":
      return (
        <Suspense fallback={<div className="my-10 h-72 bg-muted/40 border border-border" />}>
          <WorldMapWidget spec={spec} />
        </Suspense>
      );
    case "timeline":
      return <TimelineWidget spec={spec} />;
    case "sketch":
      return <SketchWidget spec={spec} />;
  }
}

/** The interactive pieces placed after one part of the lesson. */
export function LessonInteractives({ items, section }: { items: unknown; section: Section }) {
  const here = useMemo(() => parseInteractives(items).filter((d) => d.section === section), [items, section]);
  return (
    <>
      {here.map((spec, i) => (
        <InteractivePiece key={`${section}-${i}-${spec.widget}`} spec={spec} />
      ))}
    </>
  );
}
