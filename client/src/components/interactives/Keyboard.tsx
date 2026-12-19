import { useEffect, useMemo, useRef, useState } from "react";
import { Play, RotateCcw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import {
  CHORD_NAMES,
  chordNotes,
  chordSymbol,
  progressionChords,
  SCALE_NAMES,
  scaleNotes,
  type ChordName,
  type KeyMode,
  type Note,
  type ScaleName,
} from "@shared/music";
import type { Keyboard as KeyboardSpec } from "@shared/interactives";
import { Frame, Toggle } from "./parts";
import { playChord, playSequence } from "./audio";

// A piano keyboard that shows and plays a scale, a chord or a progression. Every note comes from
// shared/music.ts, which builds it from the theory, not from what the lesson's writer typed.

const TONICS = ["C", "C♯", "D♭", "D", "E♭", "E", "F", "F♯", "G♭", "G", "A♭", "A", "B♭", "B"];
const IS_BLACK = [false, true, false, true, false, false, true, false, true, false, true, false];
// A piano keeps its colours in both themes: DESIGN.md's paper-sheet and desk-ink pair.
const SHEET = "bg-[#f7f4ec]";
const INK = "bg-[#1d1d1b]";

function Piano({ notes, lit, onKey }: { notes: Note[]; lit: Set<number>; onKey: (midi: number) => void }) {
  // At least two octaves, from the C at or below the lowest note to the B at or above the highest.
  const lowest = Math.min(...notes.map((n) => n.midi));
  const highest = Math.max(...notes.map((n) => n.midi));
  const start = lowest - (((lowest % 12) + 12) % 12);
  const end = Math.max(highest + (11 - (((highest % 12) + 12) % 12)), start + 23);
  const midis = Array.from({ length: end - start + 1 }, (_, i) => start + i);
  const whites = midis.filter((m) => !IS_BLACK[m % 12]);
  const byMidi = new Map(notes.map((n) => [n.midi, n.name]));
  const keyWidth = 100 / whites.length;

  const label = (m: number) => byMidi.get(m);
  return (
    <div className="relative h-36 sm:h-40 select-none" role="group" aria-label="Piano keyboard">
      {whites.map((m, i) => {
        const name = label(m);
        return (
          <button
            key={m}
            type="button"
            onClick={() => onKey(m)}
            aria-label={name ? `${name}, in the example` : `Key ${m}`}
            className={`absolute top-0 bottom-0 border border-[#1d1d1b]/50 flex flex-col items-center justify-end pb-2 gap-1 text-[#1d1d1b] transition-colors ${
              lit.has(m) ? "bg-[#ddd8c8]" : `${SHEET} hover:bg-[#ebe6d8]`
            }`}
            style={{ left: `${i * keyWidth}%`, width: `calc(${keyWidth}% + 1px)` }}
          >
            {name && (
              <>
                <span aria-hidden="true" className={`w-2 h-2 ${INK}`} />
                <span className="text-[0.7rem] font-medium leading-none">{name}</span>
              </>
            )}
          </button>
        );
      })}
      {midis.map((m) => {
        if (!IS_BLACK[m % 12]) return null;
        const whiteIndex = whites.findIndex((w) => w > m);
        const name = label(m);
        return (
          <button
            key={m}
            type="button"
            onClick={() => onKey(m)}
            aria-label={name ? `${name}, in the example` : `Key ${m}`}
            className={`absolute top-0 h-[60%] z-10 flex flex-col items-center justify-end pb-1.5 gap-1 transition-colors ${
              lit.has(m) ? "bg-[#55554f]" : `${INK} hover:bg-[#3a3a36]`
            }`}
            style={{ left: `${whiteIndex * keyWidth - keyWidth * 0.3}%`, width: `${keyWidth * 0.6}%` }}
          >
            {name && (
              <>
                <span aria-hidden="true" className={`w-2 h-2 ${SHEET}`} />
                <span className="text-[0.6rem] font-medium leading-none text-[#f7f4ec]">{name}</span>
              </>
            )}
          </button>
        );
      })}
    </div>
  );
}

/** Lights keys as they sound, and clears them when done. */
function useLit() {
  const [lit, setLit] = useState<Set<number>>(new Set());
  const timers = useRef<number[]>([]);
  useEffect(() => () => timers.current.forEach(clearTimeout), []);
  const flash = (midis: number[], atSeconds: number, forSeconds: number) => {
    timers.current.push(window.setTimeout(() => setLit((s) => new Set([...Array.from(s), ...midis])), atSeconds * 1000));
    timers.current.push(
      window.setTimeout(() => setLit((s) => new Set(Array.from(s).filter((m) => !midis.includes(m)))), (atSeconds + forSeconds) * 1000),
    );
  };
  const stop = () => {
    timers.current.forEach(clearTimeout);
    timers.current = [];
    setLit(new Set());
  };
  return { lit, flash, stop };
}

function PickTonic({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  const options = TONICS.includes(value) ? TONICS : [value, ...TONICS];
  return (
    <Select value={value} onValueChange={onChange}>
      <SelectTrigger className="w-[84px] h-9 bg-background border-border" aria-label="Key">
        <SelectValue />
      </SelectTrigger>
      <SelectContent>
        {options.map((t) => (
          <SelectItem key={t} value={t}>
            {t}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}

function PickFrom<T extends string>({ value, options, onChange, label }: { value: T; options: readonly T[]; onChange: (v: T) => void; label: string }) {
  return (
    <Select value={value} onValueChange={(v) => onChange(v as T)}>
      <SelectTrigger className="w-[190px] h-9 bg-background border-border capitalize" aria-label={label}>
        <SelectValue />
      </SelectTrigger>
      <SelectContent>
        {options.map((o) => (
          <SelectItem key={o} value={o} className="capitalize">
            {o}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}

export function KeyboardWidget({ spec }: { spec: KeyboardSpec }) {
  const initial = spec.show === "chord" ? spec.root : spec.tonic;
  const [tonic, setTonic] = useState(initial);
  const [scale, setScale] = useState<ScaleName>(spec.show === "scale" ? spec.scale : "major");
  const [chord, setChord] = useState<ChordName>(spec.show === "chord" ? spec.chord : "major");
  const [mode, setMode] = useState<KeyMode>(spec.show === "progression" ? spec.mode : "major");
  const [current, setCurrent] = useState(0);
  const { lit, flash, stop } = useLit();

  const changed =
    tonic !== initial ||
    (spec.show === "scale" && scale !== spec.scale) ||
    (spec.show === "chord" && chord !== spec.chord) ||
    (spec.show === "progression" && mode !== spec.mode);
  const reset = () => {
    stop();
    setTonic(initial);
    if (spec.show === "scale") setScale(spec.scale);
    if (spec.show === "chord") setChord(spec.chord);
    if (spec.show === "progression") setMode(spec.mode);
    setCurrent(0);
  };

  const progression = useMemo(
    () => (spec.show === "progression" ? progressionChords(tonic, mode, spec.chords) : null),
    [spec, tonic, mode],
  );
  const notes: Note[] =
    (spec.show === "scale"
      ? scaleNotes(tonic, scale)
      : spec.show === "chord"
        ? chordNotes(tonic, chord)
        : progression?.[current]?.notes) ?? [];

  const play = () => {
    stop();
    if (spec.show === "scale") {
      const starts = playSequence(notes.map((n) => n.midi));
      starts.forEach((at, i) => flash([notes[i].midi], at, 0.3));
    } else if (spec.show === "chord") {
      const starts = playSequence(notes.map((n) => n.midi), 0.22);
      starts.forEach((at, i) => flash([notes[i].midi], at, 0.2));
      const strum = notes.length * 0.22 + 0.15;
      playChord(notes.map((n) => n.midi), strum);
      flash(notes.map((n) => n.midi), strum, 1.2);
    } else if (progression) {
      progression.forEach((c, i) => {
        playChord(c.notes.map((n) => n.midi), i * 1.1, 1.05);
        window.setTimeout(() => setCurrent(i), i * 1100);
        flash(c.notes.map((n) => n.midi), i * 1.1, 1);
      });
    }
  };
  const playChordAt = (i: number) => {
    stop();
    setCurrent(i);
    const c = progression?.[i];
    if (!c) return;
    playChord(c.notes.map((n) => n.midi));
    flash(c.notes.map((n) => n.midi), 0, 1.2);
  };
  const playKey = (midi: number) => {
    playSequence([midi]);
    flash([midi], 0, 0.4);
  };

  const heading =
    spec.show === "scale"
      ? `${tonic} ${scale}`
      : spec.show === "chord"
        ? `${chordSymbol(tonic, chord)} (${tonic} ${chord})`
        : `${progression?.[current]?.numeral} in ${tonic} ${mode}, ${progression?.[current]?.symbol}`;

  return (
    <Frame title={spec.title} prompt={spec.prompt} note="Notes worked out by 1Lab from music theory. Press a key to hear it." testId="interactive-keyboard">
      <div className="flex flex-wrap items-center gap-2 mb-4">
        <PickTonic value={tonic} onChange={(v) => { stop(); setTonic(v); }} />
        {spec.show === "scale" && <PickFrom label="Scale" value={scale} options={SCALE_NAMES} onChange={(v) => { stop(); setScale(v); }} />}
        {spec.show === "chord" && <PickFrom label="Chord" value={chord} options={CHORD_NAMES} onChange={(v) => { stop(); setChord(v); }} />}
        {spec.show === "progression" && (
          <Toggle label="Mode" value={mode} options={[["major", "Major"], ["minor", "Minor"]]} onChange={(v) => { stop(); setMode(v); }} />
        )}
        <Button type="button" size="sm" onClick={play} className="gap-1.5">
          <Play className="w-3.5 h-3.5" />
          Play
        </Button>
        {changed && (
          <Button type="button" size="sm" variant="ghost" onClick={reset} className="gap-1.5">
            <RotateCcw className="w-3.5 h-3.5" />
            Lesson's example
          </Button>
        )}
      </div>

      {progression && (
        <ol className="flex flex-wrap gap-2 mb-4" aria-label="Chords">
          {progression.map((c, i) => (
            <li key={i}>
              <button
                type="button"
                onClick={() => playChordAt(i)}
                aria-pressed={i === current}
                className={`min-w-14 px-3 py-1.5 border text-center transition-colors ${
                  i === current ? "border-foreground bg-foreground text-background" : "border-border hover:bg-muted"
                }`}
              >
                <span className="block text-sm font-semibold">{c.numeral}</span>
                <span className="block text-xs opacity-80">{c.symbol}</span>
              </button>
            </li>
          ))}
        </ol>
      )}

      <Piano notes={notes} lit={lit} onKey={playKey} />

      <p className="mt-4 text-sm">
        <span className="font-medium">{heading}</span>
        <span className="text-muted-foreground">: </span>
        <span className="tabular-nums">{notes.map((n) => n.name).join("  ")}</span>
      </p>
    </Frame>
  );
}
