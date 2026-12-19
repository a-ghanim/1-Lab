import { midiToFrequency } from "@shared/music";

// A soft piano-like tone from the Web Audio API. The context starts on the first press, as browsers require.
let context: AudioContext | undefined;

function ctx(): AudioContext | undefined {
  if (typeof window === "undefined" || !("AudioContext" in window)) return undefined;
  context ??= new AudioContext();
  if (context.state === "suspended") void context.resume();
  return context;
}

function tone(audio: AudioContext, midi: number, at: number, length: number) {
  const gain = audio.createGain();
  gain.gain.setValueAtTime(0, at);
  gain.gain.linearRampToValueAtTime(0.18, at + 0.01);
  gain.gain.exponentialRampToValueAtTime(0.0001, at + length);
  gain.connect(audio.destination);
  for (const [type, level] of [["triangle", 1], ["sine", 0.5]] as const) {
    const osc = audio.createOscillator();
    const g = audio.createGain();
    osc.type = type;
    osc.frequency.value = midiToFrequency(midi);
    g.gain.value = level;
    osc.connect(g).connect(gain);
    osc.start(at);
    osc.stop(at + length + 0.05);
  }
}

/** Plays notes one after another; returns the start time of each, in seconds from now. */
export function playSequence(midis: number[], gap = 0.32): number[] {
  const audio = ctx();
  if (!audio) return [];
  const now = audio.currentTime + 0.03;
  return midis.map((m, i) => {
    tone(audio, m, now + i * gap, 0.9);
    return i * gap;
  });
}

export function playChord(midis: number[], delay = 0, length = 1.4) {
  const audio = ctx();
  if (!audio) return;
  const at = audio.currentTime + 0.03 + delay;
  midis.forEach((m) => tone(audio, m, at, length));
}
