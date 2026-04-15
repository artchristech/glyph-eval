/**
 * Statistical rigor: BCa bootstrap confidence intervals,
 * paired permutation tests, and overfitting detection.
 *
 * Pure TypeScript — no scipy dependency.
 */

// ---------------------------------------------------------------------------
// BCa Bootstrap Confidence Intervals
// ---------------------------------------------------------------------------

/**
 * Compute the bias-corrected and accelerated (BCa) bootstrap confidence
 * interval for the mean of a sample.
 *
 * @param data - Array of observed values
 * @param confidence - Confidence level (default 0.95)
 * @param nResamples - Number of bootstrap resamples (default 10000)
 * @param rng - Optional seeded random function for reproducibility
 */
export function bcaBootstrapCI(
  data: number[],
  confidence = 0.95,
  nResamples = 10000,
  rng: () => number = Math.random,
): { low: number; high: number; point: number } {
  const n = data.length;
  if (n === 0) return { low: 0, high: 0, point: 0 };
  if (n === 1) return { low: data[0]!, high: data[0]!, point: data[0]! };

  const observed = mean(data);

  // Generate bootstrap distribution
  const bootstrapMeans: number[] = [];
  for (let i = 0; i < nResamples; i++) {
    const sample: number[] = [];
    for (let j = 0; j < n; j++) {
      sample.push(data[Math.floor(rng() * n)]!);
    }
    bootstrapMeans.push(mean(sample));
  }
  bootstrapMeans.sort((a, b) => a - b);

  // Bias correction factor (z0)
  const propBelow =
    bootstrapMeans.filter((m) => m < observed).length / nResamples;
  const z0 = normalQuantile(propBelow);

  // Acceleration factor (a) from jackknife
  const jackknifeMeans: number[] = [];
  for (let i = 0; i < n; i++) {
    const leave1 = [...data.slice(0, i), ...data.slice(i + 1)];
    jackknifeMeans.push(mean(leave1));
  }
  const jackMean = mean(jackknifeMeans);
  const jackDiffs = jackknifeMeans.map((m) => jackMean - m);

  const numerator = jackDiffs.reduce((sum, d) => sum + d ** 3, 0);
  const denominator = jackDiffs.reduce((sum, d) => sum + d ** 2, 0);
  const a =
    denominator > 0 ? numerator / (6 * denominator ** 1.5) : 0;

  // BCa quantiles
  const alpha = (1 - confidence) / 2;
  const zAlphaLow = normalQuantile(alpha);
  const zAlphaHigh = normalQuantile(1 - alpha);

  const adjLow = normalCDF(
    z0 + (z0 + zAlphaLow) / (1 - a * (z0 + zAlphaLow)),
  );
  const adjHigh = normalCDF(
    z0 + (z0 + zAlphaHigh) / (1 - a * (z0 + zAlphaHigh)),
  );

  const idxLow = Math.max(
    0,
    Math.min(nResamples - 1, Math.floor(adjLow * nResamples)),
  );
  const idxHigh = Math.max(
    0,
    Math.min(nResamples - 1, Math.floor(adjHigh * nResamples)),
  );

  return {
    low: bootstrapMeans[idxLow]!,
    high: bootstrapMeans[idxHigh]!,
    point: observed,
  };
}

// ---------------------------------------------------------------------------
// Paired Permutation Test
// ---------------------------------------------------------------------------

/**
 * Two-sided paired permutation test for comparing two systems.
 *
 * Tests H0: mean(systemA) == mean(systemB) using sign-flip permutations.
 *
 * @param scoresA - Per-task scores from system A
 * @param scoresB - Per-task scores from system B (same tasks, same order)
 * @param nPermutations - Number of permutations (default 10000)
 * @returns p-value
 */
export function pairedPermutationTest(
  scoresA: number[],
  scoresB: number[],
  nPermutations = 10000,
  rng: () => number = Math.random,
): number {
  if (scoresA.length !== scoresB.length) {
    throw new Error("Score arrays must have equal length");
  }

  const n = scoresA.length;
  const diffs = scoresA.map((a, i) => a - scoresB[i]!);
  const observedDiff = Math.abs(mean(diffs));

  let extremeCount = 0;
  for (let p = 0; p < nPermutations; p++) {
    const permDiffs = diffs.map((d) => (rng() < 0.5 ? d : -d));
    if (Math.abs(mean(permDiffs)) >= observedDiff) {
      extremeCount++;
    }
  }

  return extremeCount / nPermutations;
}

// ---------------------------------------------------------------------------
// Bonferroni Correction
// ---------------------------------------------------------------------------

/**
 * Apply Bonferroni correction to a set of p-values.
 */
export function bonferroniCorrection(
  pValues: number[],
): { adjusted: number[]; anySignificant: boolean; alpha: number } {
  const k = pValues.length;
  const alpha = 0.05 / k;
  const adjusted = pValues.map((p) => Math.min(1, p * k));
  const anySignificant = adjusted.some((p) => p < 0.05);
  return { adjusted, anySignificant, alpha };
}

// ---------------------------------------------------------------------------
// Overfitting Detection
// ---------------------------------------------------------------------------

/**
 * Compare public-set and private-set scores for overfitting detection.
 *
 * If gap > threshold (default 0.05), flag overfitting.
 */
export function detectOverfitting(
  publicScores: number[],
  privateScores: number[],
  threshold = 0.05,
): {
  publicMean: number;
  privateMean: number;
  gap: number;
  overfitting: boolean;
} {
  const publicMean = mean(publicScores);
  const privateMean = mean(privateScores);
  const gap = publicMean - privateMean;

  return {
    publicMean,
    privateMean,
    gap,
    overfitting: gap > threshold,
  };
}

// ---------------------------------------------------------------------------
// Seeded PRNG (for reproducibility)
// ---------------------------------------------------------------------------

/**
 * Simple seeded PRNG (mulberry32) for reproducible bootstrap/permutation.
 */
export function seededRng(seed: number): () => number {
  let s = seed | 0;
  return () => {
    s = (s + 0x6d2b79f5) | 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// ---------------------------------------------------------------------------
// Math utilities
// ---------------------------------------------------------------------------

function mean(values: number[]): number {
  if (values.length === 0) return 0;
  return values.reduce((s, v) => s + v, 0) / values.length;
}

/**
 * Approximate inverse normal CDF (quantile function) using
 * Abramowitz and Stegun rational approximation.
 */
function normalQuantile(p: number): number {
  if (p <= 0) return -Infinity;
  if (p >= 1) return Infinity;
  if (p === 0.5) return 0;

  const sign = p < 0.5 ? -1 : 1;
  const pp = p < 0.5 ? p : 1 - p;

  const t = Math.sqrt(-2 * Math.log(pp));

  // Rational approximation coefficients
  const c0 = 2.515517;
  const c1 = 0.802853;
  const c2 = 0.010328;
  const d1 = 1.432788;
  const d2 = 0.189269;
  const d3 = 0.001308;

  const result =
    t - (c0 + c1 * t + c2 * t * t) / (1 + d1 * t + d2 * t * t + d3 * t ** 3);

  return sign * result;
}

/**
 * Approximate normal CDF using error function approximation.
 */
function normalCDF(x: number): number {
  // Horner form of the rational approximation
  const t = 1 / (1 + 0.2316419 * Math.abs(x));
  const d = 0.3989422804014327; // 1/sqrt(2π)
  const poly =
    t *
    (0.31938153 +
      t * (-0.356563782 + t * (1.781477937 + t * (-1.821255978 + t * 1.330274429))));
  const cdf = 1 - d * Math.exp(-0.5 * x * x) * poly;
  return x >= 0 ? cdf : 1 - cdf;
}
