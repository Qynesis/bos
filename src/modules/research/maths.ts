/**
 * Formulas are typed as plain text ("profit = price*units - cost", "x^2", "sqrt(n)", "\alpha_1 >= 0") and shown with
 * proper symbols, raised powers and lowered indexes: on the page, in the PDF and in Word.
 */
export type MathRun = { text: string; level: "base" | "sup" | "sub" };

const SYMBOLS: [RegExp, string][] = [
  [/\\(?:cdot|times)\b/g, "×"],
  [/\\div\b/g, "÷"],
  [/\\(?:leq?)\b/g, "≤"],
  [/\\(?:geq?)\b/g, "≥"],
  [/\\(?:neq?)\b/g, "≠"],
  [/\\approx\b/g, "≈"],
  [/\\pm\b/g, "±"],
  [/\\(?:infty|infinity)\b/g, "∞"],
  [/\\sum\b/g, "∑"],
  [/\\prod\b/g, "∏"],
  [/\\int\b/g, "∫"],
  [/\\partial\b/g, "∂"],
  [/\\(?:to|rightarrow|Rightarrow)\b/g, "→"],
  [/\\sqrt\b/g, "√"],
  [/\bsqrt(?=\s*\()/g, "√"],
  [/<=/g, "≤"],
  [/>=/g, "≥"],
  [/!=/g, "≠"],
  [/~=/g, "≈"],
  [/\+-/g, "±"],
  [/->|=>/g, "→"],
  [/\s*\*\s*/g, " × "],
];
const GREEK: Record<string, string> = {
  alpha: "α", beta: "β", gamma: "γ", delta: "δ", epsilon: "ε", zeta: "ζ", eta: "η", theta: "θ", lambda: "λ", mu: "μ", nu: "ν", xi: "ξ", pi: "π", rho: "ρ",
  sigma: "σ", tau: "τ", phi: "φ", chi: "χ", psi: "ψ", omega: "ω", Gamma: "Γ", Delta: "Δ", Theta: "Θ", Lambda: "Λ", Pi: "Π", Sigma: "Σ", Phi: "Φ", Psi: "Ψ", Omega: "Ω",
};

export function prettyMath(line: string): string {
  // \frac{a}{b} reads as (a)/(b); brackets are dropped around a single name or number.
  let s = line.replace(/\\frac\s*\{([^{}]*)\}\s*\{([^{}]*)\}/g, (_, a: string, b: string) => [a, b].map((x) => (/^[\w.\\]+$/.test(x.trim()) ? x.trim() : `(${x.trim()})`)).join("/"));
  s = s.replace(/\\([A-Za-z]+)/g, (m, name: string) => (Object.hasOwn(GREEK, name) ? GREEK[name] : m));
  for (const [re, to] of SYMBOLS) s = s.replace(re, to);
  return s.replace(/^\s*\$+|\$+\s*$/g, "").trim();
}

/** Splits a formula into text at the base line, raised (after ^) and lowered (after _). Takes x^2, x^-1, x^{n+1} and x^(n+1). */
export function mathRuns(line: string): MathRun[] {
  const s = prettyMath(line);
  const runs: MathRun[] = [];
  const push = (text: string, level: MathRun["level"]) => {
    if (!text) return;
    const last = runs[runs.length - 1];
    if (last?.level === level) last.text += text;
    else runs.push({ text, level });
  };
  const re = /([\^_])(?:\{([^{}]*)\}|\(([^()]*)\)|([-+]?[\p{L}\p{N}.]+))/gu;
  let at = 0;
  for (const m of s.matchAll(re)) {
    push(s.slice(at, m.index), "base");
    push(m[2] ?? m[3] ?? m[4] ?? "", m[1] === "^" ? "sup" : "sub");
    at = m.index + m[0].length;
  }
  push(s.slice(at), "base");
  // Braces left over from LaTeX grouping carry no meaning here.
  return runs.map((r) => ({ ...r, text: r.level === "base" ? r.text.replace(/[{}]/g, "") : r.text })).filter((r) => r.text);
}

export const formulaLines = (text: string | null | undefined) => (text ?? "").split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
