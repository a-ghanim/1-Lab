/**
 * Elements 1 to 20, the range where the simple shell-filling rule (2, 8, 8, then the 4th shell) and
 * the 1s 2s 2p 3s 3p 4s order are exactly right. Atomic weights are IUPAC standard values, abridged.
 */
export interface Element {
  z: number;
  symbol: string;
  name: string;
  weight: number;
  group: number;
  period: number;
}

const DATA: [string, string, number, number][] = [
  ["H", "Hydrogen", 1.008, 1],
  ["He", "Helium", 4.0026, 18],
  ["Li", "Lithium", 6.94, 1],
  ["Be", "Beryllium", 9.0122, 2],
  ["B", "Boron", 10.81, 13],
  ["C", "Carbon", 12.011, 14],
  ["N", "Nitrogen", 14.007, 15],
  ["O", "Oxygen", 15.999, 16],
  ["F", "Fluorine", 18.998, 17],
  ["Ne", "Neon", 20.18, 18],
  ["Na", "Sodium", 22.99, 1],
  ["Mg", "Magnesium", 24.305, 2],
  ["Al", "Aluminium", 26.982, 13],
  ["Si", "Silicon", 28.085, 14],
  ["P", "Phosphorus", 30.974, 15],
  ["S", "Sulfur", 32.06, 16],
  ["Cl", "Chlorine", 35.45, 17],
  ["Ar", "Argon", 39.95, 18],
  ["K", "Potassium", 39.098, 1],
  ["Ca", "Calcium", 40.078, 2],
];

export const ELEMENTS: Element[] = DATA.map(([symbol, name, weight, group], i) => {
  const z = i + 1;
  return { z, symbol, name, weight, group, period: z <= 2 ? 1 : z <= 10 ? 2 : z <= 18 ? 3 : 4 };
});

/** Electrons per shell, innermost first. */
export function shells(z: number): number[] {
  const out: number[] = [];
  let left = z;
  for (const cap of [2, 8, 8, 2]) {
    if (left <= 0) break;
    out.push(Math.min(cap, left));
    left -= cap;
  }
  return out;
}

const SUBSHELLS: [string, number][] = [
  ["1s", 2],
  ["2s", 2],
  ["2p", 6],
  ["3s", 2],
  ["3p", 6],
  ["4s", 2],
];
const SUPERSCRIPT = "⁰¹²³⁴⁵⁶⁷⁸⁹";

/** "1s² 2s² 2p⁶ 3s¹" */
export function configuration(z: number): string {
  const parts: string[] = [];
  let left = z;
  for (const [name, cap] of SUBSHELLS) {
    if (left <= 0) break;
    const n = Math.min(cap, left);
    parts.push(name + String(n).split("").map((d) => SUPERSCRIPT[Number(d)]).join(""));
    left -= n;
  }
  return parts.join(" ");
}
