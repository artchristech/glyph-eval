/**
 * Temporal Coherence (TC) — weight: 0.10
 *
 * Measures whether time-sequenced information survives compression
 * with correct ordering and attribution.
 *
 * Score = coverage of raw-path temporal claims in digest-path,
 * minus 0.2 penalty per temporal inversion.
 */

import type { LLMConfig } from "../llm.js";
import type { TemporalClaim } from "../schema/eval.js";
import { judgeTemporalCoherence } from "../judge/structured_comparison.js";

export interface TemporalCoherenceResult {
  score: number;
  claims_raw: TemporalClaim[];
  claims_compressed: TemporalClaim[];
  matched: number;
  inversions: number;
  total_raw: number;
}

/**
 * Fuzzy match two temporal claims by event description and time reference.
 */
function claimsMatch(a: TemporalClaim, b: TemporalClaim): boolean {
  // Time reference must match exactly
  if (a.time_reference.toLowerCase() !== b.time_reference.toLowerCase()) {
    return false;
  }
  // Event description: check for significant word overlap
  const wordsA = new Set(
    a.event.toLowerCase().split(/\s+/).filter((w) => w.length > 3),
  );
  const wordsB = new Set(
    b.event.toLowerCase().split(/\s+/).filter((w) => w.length > 3),
  );
  if (wordsA.size === 0 || wordsB.size === 0) return false;

  let overlap = 0;
  for (const w of wordsA) {
    if (wordsB.has(w)) overlap++;
  }
  const similarity = overlap / Math.min(wordsA.size, wordsB.size);
  return similarity >= 0.5;
}

/**
 * Detect temporal inversions: cases where the digest reverses
 * the direction of a matched temporal claim.
 */
function isInversion(a: TemporalClaim, b: TemporalClaim): boolean {
  if (!a.direction || !b.direction) return false;
  if (a.direction === "uncertain" || b.direction === "uncertain") return false;
  return a.direction !== b.direction;
}

export async function scoreTemporalCoherence(
  judgeConfig: LLMConfig,
  responseRaw: string,
  responseCompressed: string,
): Promise<TemporalCoherenceResult> {
  // Extract temporal claims from both responses in parallel
  const [claimsRaw, claimsCompressed] = await Promise.all([
    judgeTemporalCoherence(judgeConfig, responseRaw),
    judgeTemporalCoherence(judgeConfig, responseCompressed),
  ]);

  if (claimsRaw.length === 0) {
    return {
      score: 1.0,
      claims_raw: claimsRaw,
      claims_compressed: claimsCompressed,
      matched: 0,
      inversions: 0,
      total_raw: 0,
    };
  }

  let matched = 0;
  let inversions = 0;

  for (const rawClaim of claimsRaw) {
    const match = claimsCompressed.find((cc) => claimsMatch(rawClaim, cc));
    if (match) {
      matched++;
      if (isInversion(rawClaim, match)) {
        inversions++;
      }
    }
  }

  const coverage = matched / claimsRaw.length;
  const inversionPenalty = inversions * 0.2;
  const score = Math.max(0, coverage - inversionPenalty);

  return {
    score,
    claims_raw: claimsRaw,
    claims_compressed: claimsCompressed,
    matched,
    inversions,
    total_raw: claimsRaw.length,
  };
}
