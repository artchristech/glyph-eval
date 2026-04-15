/**
 * Numerical Precision (NP) — weight: 0.20
 *
 * Measures whether specific numbers survive compression with sufficient precision.
 *
 * Per target: 1.0 (within tolerance), 0.5 (within 3x tolerance), 0.0 (wrong/missing)
 * Score = mean across all numerical targets
 */

import type { LLMConfig } from "../llm.js";
import type { NumericalTarget } from "../schema/benchmark.js";
import type { NumericalExtraction } from "../schema/eval.js";
import { judgeNumericalPrecision } from "../judge/structured_comparison.js";

export interface NumericalPrecisionResult {
  score: number;
  extractions: NumericalExtraction[];
}

export async function scoreNumericalPrecision(
  judgeConfig: LLMConfig,
  targets: NumericalTarget[],
  response: string,
): Promise<NumericalPrecisionResult> {
  if (targets.length === 0) {
    return { score: 1.0, extractions: [] };
  }

  const extractions = await judgeNumericalPrecision(
    judgeConfig,
    targets,
    response,
  );

  const score =
    extractions.reduce((sum, e) => sum + e.score, 0) / extractions.length;

  return { score, extractions };
}
