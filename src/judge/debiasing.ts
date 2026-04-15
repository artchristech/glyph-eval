/**
 * Judge debiasing: position-swap and multi-judge aggregation.
 *
 * Position bias: judges favor the first response shown.
 * Mitigation: run every pairwise judgment twice with swapped order.
 *
 * Self-preference bias: judges favor outputs from their own model family.
 * Mitigation: use a different model family for judging than reasoning.
 *
 * Multi-judge: for published benchmarks, use 3 judges and take median.
 */

import type { LLMConfig } from "../llm.js";
import type { ReasoningEquivalenceResult } from "./structured_comparison.js";
import { judgeReasoningEquivalence } from "./structured_comparison.js";

// ---------------------------------------------------------------------------
// Position-swap debiasing for reasoning equivalence
// ---------------------------------------------------------------------------

export interface DebiasedResult {
  /** Score from (raw first, compressed second) ordering */
  score_forward: number;
  /** Score from (compressed first, raw second) ordering */
  score_reversed: number;
  /** Final score: average of both orderings */
  score: number;
  /** True if the two orderings disagree by more than threshold */
  contested: boolean;
  forward: ReasoningEquivalenceResult;
  reversed: ReasoningEquivalenceResult;
}

export async function debiasedReasoningJudgment(
  config: LLMConfig,
  question: string,
  responseRaw: string,
  responseCompressed: string,
  disagreementThreshold = 0.3,
): Promise<DebiasedResult> {
  // Run both orderings in parallel
  const [forward, reversed] = await Promise.all([
    judgeReasoningEquivalence(config, question, responseRaw, responseCompressed),
    judgeReasoningEquivalence(
      config,
      question,
      responseCompressed,
      responseRaw,
    ),
  ]);

  // For the reversed judgment, the "coverage" measures how well raw
  // reproduces compressed claims — we need to interpret it as the
  // complement perspective
  const scoreForward = forward.f1;
  const scoreReversed = reversed.f1;

  const contested =
    Math.abs(scoreForward - scoreReversed) > disagreementThreshold;
  const score = (scoreForward + scoreReversed) / 2;

  return {
    score_forward: scoreForward,
    score_reversed: scoreReversed,
    score,
    contested,
    forward,
    reversed,
  };
}

// ---------------------------------------------------------------------------
// Multi-judge aggregation
// ---------------------------------------------------------------------------

export interface MultiJudgeResult<T> {
  /** Individual judge results */
  judges: Array<{ model: string; result: T; score: number }>;
  /** Median score across judges */
  median_score: number;
  /** True if any two judges disagree by more than threshold */
  flagged: boolean;
}

/**
 * Run the same judgment with multiple judge models and take the median.
 * Generic over the judgment type — works for any metric.
 */
export async function multiJudge<T>(
  configs: LLMConfig[],
  judgeFn: (config: LLMConfig) => Promise<{ result: T; score: number }>,
  flagThreshold = 0.3,
): Promise<MultiJudgeResult<T>> {
  const judges = await Promise.all(
    configs.map(async (config) => {
      const { result, score } = await judgeFn(config);
      return { model: config.model, result, score };
    }),
  );

  const scores = judges.map((j) => j.score).sort((a, b) => a - b);
  const medianScore =
    scores.length % 2 === 1
      ? scores[Math.floor(scores.length / 2)]!
      : (scores[scores.length / 2 - 1]! + scores[scores.length / 2]!) / 2;

  // Check if any two judges disagree by more than threshold
  let flagged = false;
  for (let i = 0; i < scores.length && !flagged; i++) {
    for (let j = i + 1; j < scores.length; j++) {
      if (Math.abs(scores[i]! - scores[j]!) > flagThreshold) {
        flagged = true;
        break;
      }
    }
  }

  return { judges, median_score: medianScore, flagged };
}

/**
 * Compute median of a sorted array of numbers.
 */
export function median(values: number[]): number {
  if (values.length === 0) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 1
    ? sorted[mid]!
    : (sorted[mid - 1]! + sorted[mid]!) / 2;
}
