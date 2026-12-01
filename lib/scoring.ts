// Scoring math (spec §17.2, §17.3). Pure functions, no dependencies.

/** Natural log of the gamma function (Lanczos approximation, g = 7, n = 9). */
function logGamma(x: number): number {
  const c = [
    0.99999999999980993, 676.5203681218851, -1259.1392167224028, 771.32342877765313, -176.61502916214059,
    12.507343278686905, -0.13857109526572012, 9.9843695780195716e-6, 1.5056327351493116e-7,
  ];
  if (x < 0.5) return Math.log(Math.PI / Math.sin(Math.PI * x)) - logGamma(1 - x);
  x -= 1;
  let a = c[0];
  const t = x + 7.5;
  for (let i = 1; i < 9; i++) a += c[i] / (x + i);
  return 0.5 * Math.log(2 * Math.PI) + (x + 0.5) * Math.log(t) - t + Math.log(a);
}

/** Continued fraction for the incomplete beta function (modified Lentz). */
function betaContinuedFraction(x: number, a: number, b: number): number {
  const TINY = 1e-300;
  let c = 1;
  let d = 1 - ((a + b) * x) / (a + 1);
  if (Math.abs(d) < TINY) d = TINY;
  d = 1 / d;
  let h = d;
  for (let m = 1; m <= 300; m++) {
    const m2 = 2 * m;
    let aa = (m * (b - m) * x) / ((a + m2 - 1) * (a + m2));
    d = 1 + aa * d;
    if (Math.abs(d) < TINY) d = TINY;
    c = 1 + aa / c;
    if (Math.abs(c) < TINY) c = TINY;
    d = 1 / d;
    h *= d * c;
    aa = (-(a + m) * (a + b + m) * x) / ((a + m2) * (a + m2 + 1));
    d = 1 + aa * d;
    if (Math.abs(d) < TINY) d = TINY;
    c = 1 + aa / c;
    if (Math.abs(c) < TINY) c = TINY;
    d = 1 / d;
    const delta = d * c;
    h *= delta;
    if (Math.abs(delta - 1) < 1e-14) break;
  }
  return h;
}

/** Regularized incomplete beta I_x(a, b): the CDF of Beta(a, b) at x. */
export function betaCdf(x: number, a: number, b: number): number {
  if (x <= 0) return 0;
  if (x >= 1) return 1;
  const lnFront = logGamma(a + b) - logGamma(a) - logGamma(b) + a * Math.log(x) + b * Math.log(1 - x);
  // Use the symmetry I_x(a,b) = 1 - I_{1-x}(b,a) where the continued fraction converges fastest.
  if (x < (a + 1) / (a + b + 2)) return (Math.exp(lnFront) * betaContinuedFraction(x, a, b)) / a;
  return 1 - (Math.exp(lnFront) * betaContinuedFraction(1 - x, b, a)) / b;
}

/** Inverse CDF of Beta(a, b) by bisection: monotone, robust, precise to ~1e-12. */
export function betaQuantile(p: number, a: number, b: number): number {
  if (p <= 0) return 0;
  if (p >= 1) return 1;
  let lo = 0;
  let hi = 1;
  for (let i = 0; i < 60; i++) {
    const mid = (lo + hi) / 2;
    if (betaCdf(mid, a, b) < p) lo = mid;
    else hi = mid;
  }
  return (lo + hi) / 2;
}

export type Shrunk = { key: string; mean: number; lo: number; hi: number };

/**
 * §17.2 small-sample shrinkage toward a prior, with an 80% interval.
 *   p̂_o = (Σ w_i·[outcome_i = o] + α·π_o) / (Σ w_i + α)
 *   interval: Beta(α·π_o + s_o, α·(1 − π_o) + (S − s_o)), the 10th and 90th percentiles,
 * where s_o = Σ w_i·[outcome_i = o] and S = Σ w_i. Each Beta is the marginal of
 * Dirichlet(α·π + s), so the means and intervals come from one coherent model.
 */
export function shrinkShares(weighted: Record<string, number>, prior: Record<string, number>, alpha = 10): Shrunk[] {
  const keys = Array.from(new Set([...Object.keys(prior), ...Object.keys(weighted)])).sort();
  const priorTotal = keys.reduce((s, k) => s + (prior[k] ?? 0), 0);
  const pi = (k: string) => (priorTotal > 0 ? (prior[k] ?? 0) / priorTotal : 1 / keys.length);
  const S = keys.reduce((s, k) => s + (weighted[k] ?? 0), 0);
  return keys.map((key) => {
    const s = weighted[key] ?? 0;
    const a = alpha * pi(key) + s;
    const b = alpha * (1 - pi(key)) + (S - s);
    const mean = (s + alpha * pi(key)) / (S + alpha);
    // Beta needs positive parameters; a zero-prior, zero-count outcome has no mass at all.
    if (a <= 0) return { key, mean: 0, lo: 0, hi: 0 };
    return { key, mean, lo: betaQuantile(0.1, a, b), hi: betaQuantile(0.9, a, b) };
  });
}

/** §17.3 Shannon entropy (nats) of the next-node distribution, from counts. */
export function shannonEntropy(counts: number[]): number {
  const total = counts.reduce((s, c) => s + c, 0);
  if (total <= 0) return 0;
  return counts.reduce((h, c) => (c > 0 ? h - (c / total) * Math.log(c / total) : h), 0);
}

/** Min-max normalization to 0-100. All-equal inputs map to 50. */
export function normalize0to100(values: number[]): number[] {
  if (values.length === 0) return [];
  const min = Math.min(...values);
  const max = Math.max(...values);
  if (max === min) return values.map(() => 50);
  return values.map((v) => Math.round(((v - min) / (max - min)) * 100));
}

export function median(values: number[]): number | null {
  if (values.length === 0) return null;
  const s = [...values].sort((a, b) => a - b);
  const mid = Math.floor(s.length / 2);
  return s.length % 2 ? s[mid] : (s[mid - 1] + s[mid]) / 2;
}
