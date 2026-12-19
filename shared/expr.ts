/**
 * A small, safe parser for the formulas a graph widget plots: numbers, x, named parameters,
 * + - * / ^, brackets, implicit multiplication (2x, 3(x+1)), and common functions. It never runs
 * code, and a formula with any name it doesn't know is rejected.
 */

type Node =
  | { k: "num"; v: number }
  | { k: "var"; name: string }
  | { k: "neg"; a: Node }
  | { k: "bin"; op: "+" | "-" | "*" | "/" | "^"; a: Node; b: Node }
  | { k: "fn"; name: string; a: Node };

const FUNCTIONS: Record<string, (x: number) => number> = {
  sin: Math.sin,
  cos: Math.cos,
  tan: Math.tan,
  asin: Math.asin,
  acos: Math.acos,
  atan: Math.atan,
  sqrt: Math.sqrt,
  abs: Math.abs,
  exp: Math.exp,
  ln: Math.log,
  log: Math.log10,
  floor: Math.floor,
  ceil: Math.ceil,
};
const CONSTANTS: Record<string, number> = { pi: Math.PI, π: Math.PI, e: Math.E };

const own = (o: object, k: string) => Object.prototype.hasOwnProperty.call(o, k);

export type Formula = (vars: Record<string, number>) => number;

/** Compiles a formula, or returns null if it uses anything but x, the given names and known functions. */
export function compile(source: unknown, names: string[] = []): Formula | null {
  if (typeof source !== "string" || source.length > 160) return null;
  const matched = source
    .replace(/\*\*/g, "^")
    .replace(/·|×/g, "*")
    .replace(/−/g, "-")
    .match(/\d+\.?\d*(?:e[+-]?\d+)?|\.\d+|[a-zA-Zπ]+|[-+*/^()]|\S/g);
  if (!matched) return null;
  const tokens: string[] = matched;
  const allowed = new Set(["x", ...names]);
  let i = 0;
  const peek = () => tokens[i];
  const fail = () => {
    throw new Error("bad formula");
  };

  // Splits a run of letters like "ax" or "2pix" into known names, longest match first.
  const splitWord = (word: string): string[] => {
    const parts: string[] = [];
    let rest = word;
    const known = [...Object.keys(FUNCTIONS), ...Object.keys(CONSTANTS), ...Array.from(allowed)].sort((a, b) => b.length - a.length);
    while (rest) {
      const hit = known.find((k) => rest.startsWith(k));
      if (!hit) fail();
      parts.push(hit!);
      rest = rest.slice(hit!.length);
    }
    return parts;
  };
  // Expand words into separate tokens before parsing.
  const expanded: string[] = [];
  for (const t of tokens) {
    if (/^[a-zA-Zπ]+$/.test(t)) {
      try {
        expanded.push(...splitWord(t));
      } catch {
        return null;
      }
    } else expanded.push(t);
  }
  tokens.length = 0;
  tokens.push(...expanded);

  const startsPrimary = (t: string | undefined) => t !== undefined && (t === "(" || /^[\d.a-zA-Zπ]/.test(t));

  function expr(): Node {
    let a = term();
    while (peek() === "+" || peek() === "-") {
      const op = tokens[i++] as "+" | "-";
      a = { k: "bin", op, a, b: term() };
    }
    return a;
  }
  function term(): Node {
    let a = unary();
    for (;;) {
      if (peek() === "*" || peek() === "/") {
        const op = tokens[i++] as "*" | "/";
        a = { k: "bin", op, a, b: unary() };
      } else if (startsPrimary(peek())) {
        a = { k: "bin", op: "*", a, b: power() }; // implicit: 2x, 3(x+1), x sin(x)
      } else return a;
    }
  }
  function unary(): Node {
    if (peek() === "-") {
      i++;
      return { k: "neg", a: unary() };
    }
    if (peek() === "+") {
      i++;
      return unary();
    }
    return power();
  }
  function power(): Node {
    const base = primary();
    if (peek() === "^") {
      i++;
      return { k: "bin", op: "^", a: base, b: unary() }; // right-associative; -x^2 is -(x^2)
    }
    return base;
  }
  function primary(): Node {
    const t = tokens[i++];
    if (t === undefined) fail();
    if (t === "(") {
      const inner = expr();
      if (tokens[i++] !== ")") fail();
      return inner;
    }
    if (/^[\d.]/.test(t)) {
      const v = Number(t);
      if (!Number.isFinite(v)) fail();
      return { k: "num", v };
    }
    if (own(FUNCTIONS, t)) {
      // sin x and sin(x) both work; the argument binds tighter than * so "sin x" is sin(x).
      const a = peek() === "(" ? primary() : power();
      return { k: "fn", name: t, a };
    }
    if (own(CONSTANTS, t)) return { k: "num", v: CONSTANTS[t] };
    if (allowed.has(t)) return { k: "var", name: t };
    return fail();
  }

  let tree: Node;
  try {
    tree = expr();
    if (i !== tokens.length) return null;
  } catch {
    return null;
  }

  const run = (n: Node, vars: Record<string, number>): number => {
    switch (n.k) {
      case "num":
        return n.v;
      case "var":
        return vars[n.name] ?? NaN;
      case "neg":
        return -run(n.a, vars);
      case "fn":
        return FUNCTIONS[n.name](run(n.a, vars));
      case "bin": {
        const a = run(n.a, vars);
        const b = run(n.b, vars);
        return n.op === "+" ? a + b : n.op === "-" ? a - b : n.op === "*" ? a * b : n.op === "/" ? a / b : a ** b;
      }
    }
  };
  return (vars) => run(tree, vars);
}
