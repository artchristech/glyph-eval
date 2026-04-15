/**
 * Ranking Preservation (RP) — weight: 0.10
 *
 * Measures whether ordinal relationships survive compression.
 * Uses Kendall's tau rank correlation * coverage.
 */

import type { LLMConfig } from "../llm.js";
import type { RankingTarget } from "../schema/benchmark.js";
import type { RankingExtraction } from "../schema/eval.js";
import { judgeRankingPreservation } from "../judge/structured_comparison.js";

export interface RankingPreservationResult {
  score: number;
  extractions: RankingExtraction[];
}

export async function scoreRankingPreservation(
  judgeConfig: LLMConfig,
  targets: RankingTarget[],
  response: string,
): Promise<RankingPreservationResult> {
  if (targets.length === 0) {
    return { score: 1.0, extractions: [] };
  }

  const extractions = await judgeRankingPreservation(
    judgeConfig,
    targets,
    response,
  );

  const score =
    extractions.reduce((sum, e) => sum + e.score, 0) / extractions.length;

  return { score, extractions };
}
