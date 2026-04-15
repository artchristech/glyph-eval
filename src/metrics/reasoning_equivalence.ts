/**
 * Reasoning Equivalence (RE) — weight: 0.25 (highest)
 *
 * The core claim: does the agent reach the same conclusions from the digest
 * as from the raw source? Measured via pairwise claim comparison with F1.
 *
 * Uses position-swap debiasing to mitigate judge position bias.
 */

import type { LLMConfig } from "../llm.js";
import {
  debiasedReasoningJudgment,
  type DebiasedResult,
} from "../judge/debiasing.js";

export interface ReasoningEquivalenceResult {
  score: number;
  coverage: number;
  precision: number;
  contested: boolean;
  detail: DebiasedResult;
}

export async function scoreReasoningEquivalence(
  judgeConfig: LLMConfig,
  question: string,
  responseRaw: string,
  responseCompressed: string,
): Promise<ReasoningEquivalenceResult> {
  const detail = await debiasedReasoningJudgment(
    judgeConfig,
    question,
    responseRaw,
    responseCompressed,
  );

  return {
    score: detail.score,
    coverage:
      (detail.forward.coverage + detail.reversed.coverage) / 2,
    precision:
      (detail.forward.precision + detail.reversed.precision) / 2,
    contested: detail.contested,
    detail,
  };
}
