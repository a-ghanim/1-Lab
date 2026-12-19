import { useState } from "react";
import { Pause, Play, RotateCcw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { circuit, pendulumPeriod, projectile, type Circuit, type Pendulum, type Projectile, type Wave } from "@shared/interactives";
import { fmt, Frame, niceTicks, prefersReducedMotion, Range, Readouts, Toggle, useAnimation, useWidth } from "./parts";

// Physics simulations. Every position, time and reading comes from the textbook formula for the
// idealised case each one names (no air resistance, small swings, ideal wires), computed here.

const GRAVITY: [string, number][] = [
  ["Earth", 9.81],
  ["Moon", 1.62],
  ["Mars", 3.71],
];

function GravityPick({ value, onChange }: { value: number; onChange: (g: number) => void }) {
  const known = GRAVITY.find(([, g]) => g === value);
  const options: [string, string][] = [...GRAVITY.map(([name, g]) => [String(g), name] as [string, string])];
  if (!known) options.unshift([String(value), `${fmt(value)} m/s²`]);
  return <Toggle label="Gravity" value={String(value)} options={options} onChange={(v) => onChange(Number(v))} />;
}

function Controls({ running, onToggle, onReset, changed, playLabel = "Play" }: { running: boolean; onToggle: () => void; onReset: () => void; changed: boolean; playLabel?: string }) {
  return (
    <div className="flex gap-2">
      <Button type="button" size="sm" onClick={onToggle} className="gap-1.5">
        {running ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
        {running ? "Pause" : playLabel}
      </Button>
      {changed && (
        <Button type="button" size="sm" variant="ghost" onClick={onReset} className="gap-1.5">
          <RotateCcw className="w-3.5 h-3.5" />
          Lesson's example
        </Button>
      )}
    </div>
  );
}

export function ProjectileWidget({ spec }: { spec: Projectile }) {
  const [speed, setSpeed] = useState(spec.speed);
  const [angle, setAngle] = useState(spec.angle);
  const [g, setG] = useState(spec.gravity);
  const [t, setT] = useState<number | null>(null);
  const [ref, width] = useWidth<HTMLDivElement>();
  const { range, height, time } = projectile(speed, angle, g);
  // The scale fits the longest throw at this speed (45°), so changing the angle is easy to compare.
  const best = projectile(speed, 45, g);
  const maxX = best.range * 1.05;
  const H = 220;
  const pad = { l: 44, r: 12, t: 12, b: 24 };
  const w = Math.max(1, width - pad.l - pad.r);
  const scale = Math.min(w / maxX, (H - pad.t - pad.b) / Math.max(projectile(speed, 89, g).height * 1.05, 1e-6));
  const sx = (x: number) => pad.l + x * scale;
  const sy = (y: number) => H - pad.b - y * scale;
  const a = (angle * Math.PI) / 180;
  const pos = (tt: number) => ({ x: speed * Math.cos(a) * tt, y: speed * Math.sin(a) * tt - 0.5 * g * tt * tt });
  const path = Array.from({ length: 61 }, (_, i) => pos((time * i) / 60)).map((p, i) => `${i ? "L" : "M"}${sx(p.x).toFixed(1)},${sy(Math.max(0, p.y)).toFixed(1)}`).join("");
  const running = t !== null && t < time;
  useAnimation(running, (s) => setT(Math.min(s, time)));
  const launch = () => setT(prefersReducedMotion() ? time : 0);
  const ball = t === null ? null : pos(t);
  const changed = speed !== spec.speed || angle !== spec.angle || g !== spec.gravity;
  const reset = () => { setSpeed(spec.speed); setAngle(spec.angle); setG(spec.gravity); setT(null); };

  return (
    <Frame title={spec.title} prompt={spec.prompt} note="Computed by 1Lab from the equations of motion, with no air resistance." testId="interactive-projectile">
      <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
        <GravityPick value={g} onChange={(v) => { setG(v); setT(null); }} />
        <Controls running={running} onToggle={() => (running ? setT(time) : launch())} onReset={reset} changed={changed} playLabel="Launch" />
      </div>
      <div ref={ref}>
        {width > 0 && (
          <svg width={width} height={H} className="block text-foreground" role="img" aria-label={`Path of a projectile launched at ${fmt(speed)} m/s and ${fmt(angle)} degrees`}>
            {niceTicks(0, (w / scale), Math.max(3, Math.round(w / 90))).map((v) => (
              <g key={v}>
                <line x1={sx(v)} x2={sx(v)} y1={pad.t} y2={H - pad.b} className="stroke-border" />
                <text x={sx(v)} y={H - 6} textAnchor="middle" className="fill-muted-foreground text-[11px] tabular-nums">{fmt(v, 1)} m</text>
              </g>
            ))}
            {niceTicks(0, (H - pad.t - pad.b) / scale, 3).map((v) => (
              <text key={v} x={pad.l - 6} y={sy(v) + 4} textAnchor="end" className="fill-muted-foreground text-[11px] tabular-nums">{fmt(v, 1)} m</text>
            ))}
            <line x1={pad.l} x2={pad.l + w} y1={sy(0)} y2={sy(0)} stroke="currentColor" />
            <path d={path} fill="none" stroke="currentColor" strokeWidth={1.5} strokeDasharray="5 4" />
            <line x1={sx(range / 2)} x2={sx(range / 2)} y1={sy(0)} y2={sy(height)} stroke="currentColor" strokeOpacity={0.35} />
            <line x1={sx(0)} y1={sy(0)} x2={sx(0) + 28 * Math.cos(a)} y2={sy(0) - 28 * Math.sin(a)} stroke="currentColor" strokeWidth={2} />
            {ball && <rect x={sx(ball.x) - 5} y={sy(Math.max(0, ball.y)) - 5} width={10} height={10} fill="currentColor" />}
          </svg>
        )}
      </div>
      <div className="mt-4 grid sm:grid-cols-2 gap-x-6 gap-y-3">
        <Range label="Launch speed" value={speed} min={1} max={Math.max(100, spec.speed)} step={0.5} display={`${fmt(speed)} m/s`} onChange={(v) => { setSpeed(v); setT(null); }} />
        <Range label="Angle" value={angle} min={1} max={89} step={1} display={`${fmt(angle)}°`} onChange={(v) => { setAngle(v); setT(null); }} />
      </div>
      <div className="mt-4">
        <Readouts items={[["Range", `${fmt(range, 1)} m`], ["Highest point", `${fmt(height, 1)} m`], ["Time in the air", `${fmt(time, 2)} s`]]} />
      </div>
    </Frame>
  );
}

export function PendulumWidget({ spec }: { spec: Pendulum }) {
  const [length, setLength] = useState(spec.length);
  const [g, setG] = useState(spec.gravity);
  const [running, setRunning] = useState(false);
  const [t, setT] = useState(0);
  const [ref, width] = useWidth<HTMLDivElement>();
  const period = pendulumPeriod(length, g);
  const maxLength = Math.max(spec.length * 2, 1);
  useAnimation(running, (s) => setT(s));
  const theta = (12 * Math.PI) / 180 * Math.cos((2 * Math.PI * t) / period);
  const H = 220;
  const px = 16 + (length / maxLength) * (H - 40);
  const cx = width / 2;
  const bx = cx + px * Math.sin(theta);
  const by = 12 + px * Math.cos(theta);
  const changed = length !== spec.length || g !== spec.gravity;
  return (
    <Frame title={spec.title} prompt={spec.prompt} note="Computed by 1Lab with T = 2π√(L/g), which holds for small swings." testId="interactive-pendulum">
      <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
        <GravityPick value={g} onChange={setG} />
        <Controls
          running={running}
          onToggle={() => setRunning((r) => !r && !prefersReducedMotion())}
          onReset={() => { setLength(spec.length); setG(spec.gravity); }}
          changed={changed}
        />
      </div>
      <div ref={ref}>
        {width > 0 && (
          <svg width={width} height={H} className="block text-foreground" role="img" aria-label={`A ${fmt(length)} metre pendulum`}>
            <line x1={cx - 40} x2={cx + 40} y1={12} y2={12} stroke="currentColor" strokeWidth={2} />
            <line x1={cx} y1={12} x2={cx} y2={12 + px} className="stroke-border" strokeDasharray="3 3" />
            <line x1={cx} y1={12} x2={bx} y2={by} stroke="currentColor" strokeWidth={1.5} />
            <rect x={bx - 8} y={by - 8} width={16} height={16} fill="currentColor" />
          </svg>
        )}
      </div>
      <div className="mt-4">
        <Range label="Length" value={length} min={0.1} max={maxLength} step={0.05} display={`${fmt(length)} m`} onChange={setLength} />
      </div>
      <div className="mt-4">
        <Readouts items={[["Period", `${fmt(period, 2)} s`], ["Swings a minute", fmt(60 / period, 1)], ["Gravity", `${fmt(g)} m/s²`]]} />
      </div>
    </Frame>
  );
}

export function WaveWidget({ spec }: { spec: Wave }) {
  const [amplitude, setAmplitude] = useState(spec.amplitude);
  const [wavelength, setWavelength] = useState(spec.wavelength);
  const [frequency, setFrequency] = useState(spec.frequency);
  const [running, setRunning] = useState(!prefersReducedMotion());
  const [t, setT] = useState(0);
  const [ref, width] = useWidth<HTMLDivElement>();
  useAnimation(running, (s) => setT(s));
  // The view is fixed by the lesson's own wave, so changes show up as changes.
  const spanX = spec.wavelength * 3;
  const spanY = spec.amplitude * 2.4;
  const H = 200;
  const pad = { l: 44, r: 12, t: 10, b: 24 };
  const w = Math.max(1, width - pad.l - pad.r);
  const sx = (x: number) => pad.l + (x / spanX) * w;
  const sy = (y: number) => pad.t + ((spanY - y) / (2 * spanY)) * (H - pad.t - pad.b);
  const y = (x: number) => amplitude * Math.sin(2 * Math.PI * (x / wavelength - frequency * t));
  const d = Array.from({ length: 241 }, (_, i) => (spanX * i) / 240).map((x, i) => `${i ? "L" : "M"}${sx(x).toFixed(1)},${sy(y(x)).toFixed(1)}`).join("");
  const marker = spec.wavelength * 0.75;
  const changed = amplitude !== spec.amplitude || wavelength !== spec.wavelength || frequency !== spec.frequency;
  return (
    <Frame title={spec.title} prompt={spec.prompt} note="Computed by 1Lab from y = A sin(2π(x/λ − f t)). The marked point only moves up and down." testId="interactive-wave">
      <div className="flex justify-end mb-4">
        <Controls running={running} onToggle={() => setRunning((r) => !r)} onReset={() => { setAmplitude(spec.amplitude); setWavelength(spec.wavelength); setFrequency(spec.frequency); }} changed={changed} />
      </div>
      <div ref={ref}>
        {width > 0 && (
          <svg width={width} height={H} className="block text-foreground" role="img" aria-label="A travelling wave">
            {niceTicks(0, spanX, Math.max(3, Math.round(w / 90))).map((v) => (
              <g key={v}>
                <line x1={sx(v)} x2={sx(v)} y1={pad.t} y2={H - pad.b} className="stroke-border" />
                <text x={sx(v)} y={H - 6} textAnchor="middle" className="fill-muted-foreground text-[11px] tabular-nums">{fmt(v, 2)} m</text>
              </g>
            ))}
            {[spec.amplitude, 0, -spec.amplitude].map((v) => (
              <text key={v} x={pad.l - 6} y={sy(v) + 4} textAnchor="end" className="fill-muted-foreground text-[11px] tabular-nums">{fmt(v, 2)}</text>
            ))}
            <line x1={pad.l} x2={pad.l + w} y1={sy(0)} y2={sy(0)} stroke="currentColor" strokeOpacity={0.4} />
            <path d={d} fill="none" stroke="currentColor" strokeWidth={2} />
            <rect x={sx(marker) - 5} y={sy(y(marker)) - 5} width={10} height={10} fill="currentColor" />
          </svg>
        )}
      </div>
      <div className="mt-4 grid sm:grid-cols-3 gap-x-6 gap-y-3">
        <Range label="Amplitude" value={amplitude} min={spec.amplitude / 4} max={spec.amplitude * 1.2} step={spec.amplitude / 40} display={`${fmt(amplitude, 2)} m`} onChange={setAmplitude} />
        <Range label="Wavelength" value={wavelength} min={spec.wavelength / 4} max={spec.wavelength * 2} step={spec.wavelength / 40} display={`${fmt(wavelength, 2)} m`} onChange={setWavelength} />
        <Range label="Frequency" value={frequency} min={0.1} max={5} step={0.05} display={`${fmt(frequency, 2)} Hz`} onChange={setFrequency} />
      </div>
      <div className="mt-4">
        <Readouts items={[["Speed (v = fλ)", `${fmt(frequency * wavelength, 3)} m/s`], ["Period (1/f)", `${fmt(1 / frequency, 3)} s`], ["Amplitude", `${fmt(amplitude, 2)} m`]]} />
      </div>
    </Frame>
  );
}

function ohms(r: number): string {
  return r >= 1e6 ? `${fmt(r / 1e6, 3)} MΩ` : r >= 1e3 ? `${fmt(r / 1e3, 3)} kΩ` : `${fmt(r, 2)} Ω`;
}
function amps(i: number): string {
  return i >= 1 ? `${fmt(i, 3)} A` : i >= 1e-3 ? `${fmt(i * 1e3, 3)} mA` : `${fmt(i * 1e6, 3)} µA`;
}

/** A resistor symbol (a box, as in IEC drawings) centred on x, y. */
function Resistor({ x, y, label, vertical = false }: { x: number; y: number; label: string; vertical?: boolean }) {
  return vertical ? (
    <g>
      <rect x={x - 9} y={y - 22} width={18} height={44} className="fill-card" stroke="currentColor" strokeWidth={1.5} />
      <text x={x + 16} y={y + 4} className="fill-current text-[12px] font-medium">{label}</text>
    </g>
  ) : (
    <g>
      <rect x={x - 22} y={y - 9} width={44} height={18} className="fill-card" stroke="currentColor" strokeWidth={1.5} />
      <text x={x} y={y - 16} textAnchor="middle" className="fill-current text-[12px] font-medium">{label}</text>
    </g>
  );
}

export function CircuitWidget({ spec }: { spec: Circuit }) {
  const [voltage, setVoltage] = useState(spec.voltage);
  const [r1, setR1] = useState(spec.resistors[0]);
  const [r2, setR2] = useState(spec.resistors[1]);
  const [arrangement, setArrangement] = useState(spec.arrangement);
  const [ref, width] = useWidth<HTMLDivElement>();
  const c = circuit(voltage, [r1, r2], arrangement);
  // Sliders move on a log scale across a factor of ten either way of the lesson's values.
  const logRange = (r: number) => ({ min: Math.log10(Math.max(1, r / 10)), max: Math.log10(Math.min(1e6, r * 10)) });
  const vMax = Math.max(spec.voltage * 2, 12);
  const H = 190;
  const W = Math.min(width, 460);
  const left = 40;
  const right = W - 40;
  const top = 36;
  const bottom = H - 30;
  const changed = voltage !== spec.voltage || r1 !== spec.resistors[0] || r2 !== spec.resistors[1] || arrangement !== spec.arrangement;
  const reset = () => { setVoltage(spec.voltage); setR1(spec.resistors[0]); setR2(spec.resistors[1]); setArrangement(spec.arrangement); };
  const midY = (top + bottom) / 2;

  return (
    <Frame title={spec.title} prompt={spec.prompt} note="Computed by 1Lab with Ohm's law (V = IR), for ideal wires and a steady source." testId="interactive-circuit">
      <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
        <Toggle label="Arrangement" value={arrangement} options={[["series", "Series"], ["parallel", "Parallel"]]} onChange={setArrangement} />
        {changed && (
          <Button type="button" size="sm" variant="ghost" onClick={reset} className="gap-1.5">
            <RotateCcw className="w-3.5 h-3.5" />
            Lesson's example
          </Button>
        )}
      </div>
      <div ref={ref} className="flex justify-center">
        {width > 0 && (
          <svg width={W} height={H} className="block text-foreground" role="img" aria-label={`Two resistors in ${arrangement} with a ${fmt(voltage)} volt source`}>
            {/* Source on the left: long line +, short line −. */}
            <line x1={left} y1={top} x2={left} y2={midY - 8} stroke="currentColor" strokeWidth={1.5} />
            <line x1={left - 14} x2={left + 14} y1={midY - 8} y2={midY - 8} stroke="currentColor" strokeWidth={2} />
            <line x1={left - 7} x2={left + 7} y1={midY + 2} y2={midY + 2} stroke="currentColor" strokeWidth={4} />
            <line x1={left} y1={midY + 2} x2={left} y2={bottom} stroke="currentColor" strokeWidth={1.5} />
            <text x={left - 18} y={midY} textAnchor="end" className="fill-current text-[12px] font-medium tabular-nums">{fmt(voltage)} V</text>
            <line x1={left} x2={right} y1={bottom} y2={bottom} stroke="currentColor" strokeWidth={1.5} />
            {arrangement === "series" ? (
              <>
                <line x1={left} x2={right} y1={top} y2={top} stroke="currentColor" strokeWidth={1.5} />
                <line x1={right} x2={right} y1={top} y2={bottom} stroke="currentColor" strokeWidth={1.5} />
                <Resistor x={left + (right - left) * 0.33} y={top} label={`R1 ${ohms(r1)}`} />
                <Resistor x={left + (right - left) * 0.72} y={top} label={`R2 ${ohms(r2)}`} />
              </>
            ) : (
              <>
                <line x1={left} x2={right} y1={top} y2={top} stroke="currentColor" strokeWidth={1.5} />
                {[0.5, 0.88].map((f, i) => {
                  const x = left + (right - left) * f;
                  return (
                    <g key={i}>
                      <line x1={x} x2={x} y1={top} y2={bottom} stroke="currentColor" strokeWidth={1.5} />
                      <Resistor x={x} y={midY} vertical label={`R${i + 1}`} />
                    </g>
                  );
                })}
              </>
            )}
          </svg>
        )}
      </div>
      <div className="mt-4 grid sm:grid-cols-3 gap-x-6 gap-y-3">
        <Range label="Voltage" value={voltage} min={0.5} max={vMax} step={0.5} display={`${fmt(voltage)} V`} onChange={setVoltage} />
        <Range label="R1" value={Math.log10(r1)} {...logRange(spec.resistors[0])} step={0.01} display={ohms(r1)} onChange={(v) => setR1(Number((10 ** v).toPrecision(3)))} />
        <Range label="R2" value={Math.log10(r2)} {...logRange(spec.resistors[1])} step={0.01} display={ohms(r2)} onChange={(v) => setR2(Number((10 ** v).toPrecision(3)))} />
      </div>
      <div className="mt-4">
        <Readouts
          items={[
            ["Total resistance", ohms(c.total)],
            ["Current from source", amps(c.current)],
            [arrangement === "series" ? "Current in each" : "Current in R1 / R2", arrangement === "series" ? amps(c.current) : `${amps(c.branch[0])} / ${amps(c.branch[1])}`],
            ["Voltage across R1", `${fmt(c.drop[0], 3)} V`],
            ["Voltage across R2", `${fmt(c.drop[1], 3)} V`],
            ["Power from source", `${fmt(voltage * c.current, 3)} W`],
          ]}
        />
      </div>
    </Frame>
  );
}
