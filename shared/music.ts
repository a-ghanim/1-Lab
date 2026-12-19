/**
 * Music theory computed from rules, so a keyboard widget never shows a note the theory doesn't give.
 * The writer names a tonic and a scale, chord or progression; the notes, their spelling (F♯ in G
 * major, B♭ in F major) and the chords of a key all come from here.
 */

const LETTERS = ["C", "D", "E", "F", "G", "A", "B"] as const;
const LETTER_PC = [0, 2, 4, 5, 7, 9, 11];

export interface Note {
  /** Spelled name, e.g. "F♯" or "B♭". */
  name: string;
  /** MIDI number: 60 is middle C (C4). */
  midi: number;
}

interface Pitch {
  letter: number;
  accidental: number;
}

/** "C", "F#", "Bb", "F♯", "B♭" → letter and accidental; anything else → null. */
export function parsePitch(raw: unknown): Pitch | null {
  if (typeof raw !== "string") return null;
  const m = raw.trim().match(/^([A-Ga-g])(##|bb|#|b|♯|♭|𝄪|𝄫)?$/);
  if (!m) return null;
  const letter = LETTERS.indexOf(m[1].toUpperCase() as (typeof LETTERS)[number]);
  const acc = { "#": 1, "♯": 1, "##": 2, "𝄪": 2, b: -1, "♭": -1, bb: -2, "𝄫": -2 }[m[2] ?? ""] ?? 0;
  return { letter, accidental: acc };
}

const ACCIDENTAL = { [-2]: "𝄫", [-1]: "♭", 0: "", 1: "♯", 2: "𝄪" } as Record<number, string>;

function spell(letter: number, accidental: number): string {
  return LETTERS[letter] + ACCIDENTAL[accidental];
}

export function pitchName(raw: string): string | null {
  const p = parsePitch(raw);
  return p && spell(p.letter, p.accidental);
}

/** Semitones above the tonic, and which letter (scale degree, 0-based) each note is spelled on. */
interface Pattern {
  semitones: number[];
  degrees: number[];
}

export const SCALES = {
  major: { semitones: [0, 2, 4, 5, 7, 9, 11], degrees: [0, 1, 2, 3, 4, 5, 6] },
  "natural minor": { semitones: [0, 2, 3, 5, 7, 8, 10], degrees: [0, 1, 2, 3, 4, 5, 6] },
  "harmonic minor": { semitones: [0, 2, 3, 5, 7, 8, 11], degrees: [0, 1, 2, 3, 4, 5, 6] },
  "melodic minor": { semitones: [0, 2, 3, 5, 7, 9, 11], degrees: [0, 1, 2, 3, 4, 5, 6] },
  dorian: { semitones: [0, 2, 3, 5, 7, 9, 10], degrees: [0, 1, 2, 3, 4, 5, 6] },
  phrygian: { semitones: [0, 1, 3, 5, 7, 8, 10], degrees: [0, 1, 2, 3, 4, 5, 6] },
  lydian: { semitones: [0, 2, 4, 6, 7, 9, 11], degrees: [0, 1, 2, 3, 4, 5, 6] },
  mixolydian: { semitones: [0, 2, 4, 5, 7, 9, 10], degrees: [0, 1, 2, 3, 4, 5, 6] },
  locrian: { semitones: [0, 1, 3, 5, 6, 8, 10], degrees: [0, 1, 2, 3, 4, 5, 6] },
  "major pentatonic": { semitones: [0, 2, 4, 7, 9], degrees: [0, 1, 2, 4, 5] },
  "minor pentatonic": { semitones: [0, 3, 5, 7, 10], degrees: [0, 2, 3, 4, 6] },
  blues: { semitones: [0, 3, 5, 6, 7, 10], degrees: [0, 2, 3, 4, 4, 6] },
} satisfies Record<string, Pattern>;
export type ScaleName = keyof typeof SCALES;
export const SCALE_NAMES = Object.keys(SCALES) as ScaleName[];

export const CHORDS = {
  major: { semitones: [0, 4, 7], degrees: [0, 2, 4], suffix: "" },
  minor: { semitones: [0, 3, 7], degrees: [0, 2, 4], suffix: "m" },
  diminished: { semitones: [0, 3, 6], degrees: [0, 2, 4], suffix: "dim" },
  augmented: { semitones: [0, 4, 8], degrees: [0, 2, 4], suffix: "aug" },
  "dominant 7th": { semitones: [0, 4, 7, 10], degrees: [0, 2, 4, 6], suffix: "7" },
  "major 7th": { semitones: [0, 4, 7, 11], degrees: [0, 2, 4, 6], suffix: "maj7" },
  "minor 7th": { semitones: [0, 3, 7, 10], degrees: [0, 2, 4, 6], suffix: "m7" },
  "half-diminished 7th": { semitones: [0, 3, 6, 10], degrees: [0, 2, 4, 6], suffix: "m7♭5" },
  "diminished 7th": { semitones: [0, 3, 6, 9], degrees: [0, 2, 4, 6], suffix: "dim7" },
  sus2: { semitones: [0, 2, 7], degrees: [0, 1, 4], suffix: "sus2" },
  sus4: { semitones: [0, 5, 7], degrees: [0, 3, 4], suffix: "sus4" },
} satisfies Record<string, Pattern & { suffix: string }>;
export type ChordName = keyof typeof CHORDS;
export const CHORD_NAMES = Object.keys(CHORDS) as ChordName[];

/** The notes of a pattern built on a tonic, spelled on the right letters, from octave 4 up. */
function build(tonicRaw: string, pattern: Pattern, octave = 4): Note[] | null {
  const tonic = parsePitch(tonicRaw);
  if (!tonic) return null;
  const tonicMidi = 12 * (octave + 1) + LETTER_PC[tonic.letter] + tonic.accidental;
  const tonicPc = LETTER_PC[tonic.letter] + tonic.accidental;
  const notes: Note[] = [];
  for (let i = 0; i < pattern.semitones.length; i++) {
    const letter = (tonic.letter + pattern.degrees[i]) % 7;
    const natural = LETTER_PC[letter];
    const target = tonicPc + pattern.semitones[i];
    const accidental = ((((target - natural) % 12) + 18) % 12) - 6;
    if (Math.abs(accidental) > 2) return null;
    notes.push({ name: spell(letter, accidental), midi: tonicMidi + pattern.semitones[i] });
  }
  return notes;
}

/** A scale, ending on the tonic an octave up. */
export function scaleNotes(tonic: string, scale: ScaleName): Note[] | null {
  const notes = build(tonic, SCALES[scale]);
  return notes && [...notes, { name: notes[0].name, midi: notes[0].midi + 12 }];
}

export function chordNotes(root: string, chord: ChordName): Note[] | null {
  return build(root, CHORDS[chord]);
}

export function chordSymbol(root: string, chord: ChordName): string | null {
  const name = pitchName(root);
  return name && name + CHORDS[chord].suffix;
}

/** The keys a progression can be in; minor uses harmonic minor, so V is major as in common practice. */
export const KEY_MODES = { major: "major", minor: "harmonic minor" } as const;
export type KeyMode = keyof typeof KEY_MODES;

const ROMAN = ["I", "II", "III", "IV", "V", "VI", "VII"];

export interface ProgressionChord {
  numeral: string;
  symbol: string;
  notes: Note[];
}

/**
 * The chords of a progression, stacked in thirds from the key's own scale. "V7" adds the seventh.
 * The numeral shown is the one the chord's computed quality gives, so its case is always right;
 * agreesWith says whether the writer's numeral matched.
 */
export function progressionChords(tonic: string, mode: KeyMode, numerals: string[]): ProgressionChord[] | null {
  const scale = build(tonic, SCALES[KEY_MODES[mode]]);
  if (!scale) return null;
  const out: ProgressionChord[] = [];
  for (const raw of numerals) {
    const m = String(raw).trim().match(/^(VII|VI|IV|V|III|II|I|vii|vi|iv|v|iii|ii|i)(°|o|ø|\+)?(7)?$/);
    if (!m) return null;
    const degree = ROMAN.indexOf(m[1].toUpperCase());
    const seventh = m[3] === "7";
    const picks = seventh ? [0, 2, 4, 6] : [0, 2, 4];
    const notes = picks.map((step) => {
      const i = degree + step;
      const n = scale[i % 7];
      return { name: n.name, midi: n.midi + 12 * Math.floor(i / 7) };
    });
    const third = notes[1].midi - notes[0].midi;
    const fifth = notes[2].midi - notes[0].midi;
    const seventhGap = seventh ? notes[3].midi - notes[0].midi : 0;
    let chord: ChordName;
    if (third === 4 && fifth === 7) chord = seventh ? (seventhGap === 10 ? "dominant 7th" : "major 7th") : "major";
    else if (third === 3 && fifth === 7) chord = seventh ? "minor 7th" : "minor";
    else if (third === 3 && fifth === 6) chord = seventh ? (seventhGap === 10 ? "half-diminished 7th" : "diminished 7th") : "diminished";
    else if (third === 4 && fifth === 8) chord = "augmented";
    else return null;
    const upper = chord === "major" || chord === "dominant 7th" || chord === "major 7th" || chord === "augmented";
    const base = upper ? ROMAN[degree] : ROMAN[degree].toLowerCase();
    const mark = chord === "diminished" || chord === "diminished 7th" ? "°" : chord === "half-diminished 7th" ? "ø" : chord === "augmented" ? "+" : "";
    out.push({ numeral: base + mark + (seventh ? "7" : ""), symbol: notes[0].name + CHORDS[chord].suffix, notes });
  }
  return out;
}

/** True when the writer's numerals say the same qualities the key gives (case and °/+ marks). */
export function numeralsAgree(written: string[], computed: ProgressionChord[]): boolean {
  const norm = (s: string) => s.trim().replace("o", "°");
  return written.every((w, i) => norm(w) === computed[i].numeral);
}

export function midiToFrequency(midi: number): number {
  return 440 * 2 ** ((midi - 69) / 12);
}
