import { useMemo } from "react";
import { RotateCcw } from "lucide-react";
import { formatValue, parseDiagrams, type Diagram, type DiagramSection, type Step } from "@shared/diagrams";

// Draws the diagrams a lesson carries as data (shared/diagrams.ts). Ink only, square corners and
// hairlines, like the rest of the lesson column. Every label, date and number shown comes from the
// checked data; the drawing adds none.

/** The diagrams placed after one part of the lesson. */
export function LessonDiagrams({ diagrams, section }: { diagrams: unknown; section: DiagramSection }) {
  const here = useMemo(() => parseDiagrams(diagrams).filter((d) => d.section === section), [diagrams, section]);
  if (here.length === 0) return null;
  return (
    <>
      {here.map((diagram, i) => (
        <LessonDiagram key={`${section}-${i}`} diagram={diagram} />
      ))}
    </>
  );
}

export function LessonDiagram({ diagram }: { diagram: Diagram }) {
  return (
    <figure className="my-10 p-5 md:p-6 bg-card border border-border" data-testid={`diagram-${diagram.type}`}>
      <figcaption className="text-[1.05rem] leading-snug font-semibold mb-5">{diagram.title}</figcaption>
      <DiagramBody diagram={diagram} />
      {diagram.source && <p className="mt-5 text-xs text-muted-foreground">Source: {diagram.source}</p>}
    </figure>
  );
}

function DiagramBody({ diagram }: { diagram: Diagram }) {
  switch (diagram.type) {
    case "flow":
      return <Steps steps={diagram.steps} />;
    case "cycle":
      return <Steps steps={diagram.steps} cycle />;
    case "timeline":
      return <Timeline events={diagram.events} />;
    case "compare":
      return <Compare columns={diagram.columns} rows={diagram.rows} />;
    case "chart":
      return diagram.kind === "line" ? (
        <LineChart points={diagram.points} unit={diagram.unit} />
      ) : (
        <BarChart points={diagram.points} unit={diagram.unit} />
      );
    case "parts":
      return <Parts whole={diagram.whole} parts={diagram.parts} />;
  }
}

function StepText({ step }: { step: Step }) {
  return (
    <div className="min-w-0 pt-0.5">
      <p className="text-[0.975rem] leading-snug font-medium [overflow-wrap:anywhere]">{step.label}</p>
      {step.detail && <p className="mt-1 text-sm leading-relaxed text-muted-foreground">{step.detail}</p>}
    </div>
  );
}

function Steps({ steps, cycle = false }: { steps: Step[]; cycle?: boolean }) {
  return (
    <>
      <ol>
        {steps.map((step, i) => {
          const joined = i < steps.length - 1 || cycle;
          return (
            <li key={i} className={`relative flex gap-4 ${joined ? "pb-6" : ""}`}>
              {joined && <span aria-hidden="true" className="absolute left-3 top-6 bottom-0 w-px bg-foreground/40" />}
              <span className="relative w-6 h-6 shrink-0 flex items-center justify-center border border-foreground bg-card text-xs tabular-nums">
                {i + 1}
              </span>
              <StepText step={step} />
            </li>
          );
        })}
      </ol>
      {cycle && (
        <p className="flex gap-4 items-center text-sm text-muted-foreground">
          <span className="w-6 h-6 shrink-0 flex items-center justify-center" aria-hidden="true">
            <RotateCcw className="w-4 h-4" />
          </span>
          <span>
            Back to step 1, {steps[0].label}
          </span>
        </p>
      )}
    </>
  );
}

function Timeline({ events }: { events: (Step & { date: string })[] }) {
  return (
    <ol className="ml-[5px] border-l border-foreground/40">
      {events.map((event, i) => (
        <li key={i} className="relative pl-6 pb-6 last:pb-0">
          <span aria-hidden="true" className="absolute -left-[6px] top-[0.3rem] w-[11px] h-[11px] bg-foreground" />
          <p className="text-xs font-medium tracking-[0.025em] tabular-nums text-muted-foreground">{event.date}</p>
          <div className="mt-1">
            <StepText step={event} />
          </div>
        </li>
      ))}
    </ol>
  );
}

function Compare({ columns, rows }: { columns: string[]; rows: { label: string; values: string[] }[] }) {
  return (
    <>
      {/* On a phone each row is its own block, so no column is cut off. */}
      <div className="sm:hidden divide-y divide-border border-y border-border">
        {rows.map((row, r) => (
          <div key={r} className="py-3">
            <p className="text-sm font-semibold">{row.label}</p>
            <dl className="mt-1.5 space-y-1 text-sm leading-relaxed">
              {row.values.map((value, c) => (
                <div key={c} className="grid grid-cols-[minmax(0,2fr)_minmax(0,3fr)] gap-3">
                  <dt className="text-muted-foreground">{columns[c]}</dt>
                  <dd className="text-foreground/85">{value}</dd>
                </div>
              ))}
            </dl>
          </div>
        ))}
      </div>
      <table className="hidden sm:table w-full text-sm leading-relaxed border-collapse">
        <thead>
          <tr>
            <td className="border-b border-foreground" />
            {columns.map((column, i) => (
              <th key={i} scope="col" className="py-2 pr-4 last:pr-0 text-left align-bottom font-semibold border-b border-foreground">
                {column}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((row, r) => (
            <tr key={r} className="border-b border-border last:border-b-0">
              <th scope="row" className="py-2.5 pr-4 text-left align-top font-medium">
                {row.label}
              </th>
              {row.values.map((value, c) => (
                <td key={c} className="py-2.5 pr-4 last:pr-0 align-top text-foreground/85">
                  {value}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </>
  );
}

type Point = { label: string; value: number };

function BarChart({ points, unit }: { points: Point[]; unit?: string }) {
  // Bars start at zero. With a negative value, a bar would misstate it, so only the figures are listed.
  const max = Math.max(...points.map((p) => p.value));
  const bars = points.every((p) => p.value >= 0) && max > 0;
  return (
    <ul className="grid grid-cols-[minmax(0,8rem)_minmax(0,1fr)_auto] items-center gap-x-3 gap-y-2.5 text-sm">
      {points.map((point, i) => (
        <li key={i} className="contents">
          <span className="truncate" title={point.label}>
            {point.label}
          </span>
          <span aria-hidden="true" className="h-3 bg-muted">
            {bars && <span className="block h-full bg-foreground" style={{ width: `${(point.value / max) * 100}%` }} />}
          </span>
          <span className="tabular-nums text-right">{formatValue(point.value, unit)}</span>
        </li>
      ))}
    </ul>
  );
}

function LineChart({ points, unit }: { points: Point[]; unit?: string }) {
  const values = points.map((p) => p.value);
  // The axis starts at zero unless the series goes below it.
  const low = Math.min(0, ...values);
  const high = Math.max(...values);
  const span = high - low || 1;
  const lowLabel = low === 0 ? "0" : formatValue(low, unit);
  const x = (i: number) => (i / (points.length - 1)) * 100;
  const y = (v: number) => 100 - ((v - low) / span) * 100;
  // With many points, label the first, the last and a few between them.
  const every = Math.ceil(points.length / 6);
  const labelled = (i: number) => i === 0 || i === points.length - 1 || (i % every === 0 && points.length - 1 - i >= every);

  return (
    <>
      <div aria-hidden="true" className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-3">
        {/* The labels sit on the top and bottom lines; the hidden copies give the column its width. */}
        <div className="relative h-44 text-xs tabular-nums text-muted-foreground text-right">
          <span className="invisible block h-0 overflow-hidden">{formatValue(high, unit)}</span>
          <span className="invisible block h-0 overflow-hidden">{lowLabel}</span>
          <span className="absolute right-0 top-0 -translate-y-1/2 whitespace-nowrap">{formatValue(high, unit)}</span>
          <span className="absolute right-0 bottom-0 translate-y-1/2 whitespace-nowrap">{lowLabel}</span>
        </div>
        <div className="relative h-44 border-y border-border mx-1.5">
          <svg viewBox="0 0 100 100" preserveAspectRatio="none" className="absolute inset-0 w-full h-full overflow-visible text-foreground">
            <polyline
              points={points.map((p, i) => `${x(i)},${y(p.value)}`).join(" ")}
              fill="none"
              stroke="currentColor"
              strokeWidth={2}
              vectorEffect="non-scaling-stroke"
            />
          </svg>
          {points.map((p, i) => (
            <span
              key={i}
              className="absolute w-[7px] h-[7px] -ml-[3.5px] -mt-[3.5px] bg-foreground"
              style={{ left: `${x(i)}%`, top: `${y(p.value)}%` }}
            />
          ))}
        </div>
        <span />
        <div className="relative h-5 mt-2 mx-1.5 text-xs tabular-nums text-muted-foreground">
          {points.map((p, i) =>
            labelled(i) ? (
              <span
                key={i}
                className="absolute whitespace-nowrap"
                style={{
                  left: `${x(i)}%`,
                  transform: i === 0 ? "none" : i === points.length - 1 ? "translateX(-100%)" : "translateX(-50%)",
                }}
              >
                {p.label}
              </span>
            ) : null,
          )}
        </div>
      </div>
      <table className="sr-only">
        <tbody>
          {points.map((p, i) => (
            <tr key={i}>
              <th scope="row">{p.label}</th>
              <td>{formatValue(p.value, unit)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </>
  );
}

function Parts({ whole, parts }: { whole: string; parts: Step[] }) {
  return (
    <div>
      <p className="px-4 py-3 border border-foreground text-[0.975rem] font-medium">{whole}</p>
      <dl className="grid sm:grid-cols-2 gap-px bg-border border border-t-0 border-border">
        {parts.map((part, i) => (
          <div key={i} className="p-4 bg-card">
            <dt className="text-[0.975rem] leading-snug font-medium">{part.label}</dt>
            {part.detail && <dd className="mt-1 text-sm leading-relaxed text-muted-foreground">{part.detail}</dd>}
          </div>
        ))}
      </dl>
    </div>
  );
}

/** A diagram as plain HTML, for the PDF export, which has no app styles. Text is escaped. */
export function diagramToHtml(diagram: Diagram, escape: (s: string) => string): string {
  const step = (s: Step) => `<strong>${escape(s.label)}</strong>${s.detail ? `: ${escape(s.detail)}` : ""}`;
  const table = (head: string[], rows: string[][]) =>
    `<table class="diagram-table"><thead><tr>${head.map((h) => `<th>${escape(h)}</th>`).join("")}</tr></thead><tbody>${rows
      .map((r) => `<tr>${r.map((c) => `<td>${escape(c)}</td>`).join("")}</tr>`)
      .join("")}</tbody></table>`;
  let body: string;
  switch (diagram.type) {
    case "flow":
      body = `<ol>${diagram.steps.map((s) => `<li>${step(s)}</li>`).join("")}</ol>`;
      break;
    case "cycle":
      body = `<ol>${diagram.steps.map((s) => `<li>${step(s)}</li>`).join("")}</ol><p>Then back to step 1, ${escape(diagram.steps[0].label)}.</p>`;
      break;
    case "timeline":
      body = `<ul>${diagram.events.map((e) => `<li>${escape(e.date)}: ${step(e)}</li>`).join("")}</ul>`;
      break;
    case "compare":
      body = table(["", ...diagram.columns], diagram.rows.map((r) => [r.label, ...r.values]));
      break;
    case "chart":
      body = table(["", diagram.unit ? `Value (${diagram.unit})` : "Value"], diagram.points.map((p) => [p.label, formatValue(p.value)]));
      break;
    case "parts":
      body = `<p>${escape(diagram.whole)}</p><ul>${diagram.parts.map((p) => `<li>${step(p)}</li>`).join("")}</ul>`;
      break;
  }
  const source = diagram.source ? `<p class="diagram-source">Source: ${escape(diagram.source)}</p>` : "";
  return `<div class="diagram"><p class="diagram-title">${escape(diagram.title)}</p>${body}${source}</div>`;
}
