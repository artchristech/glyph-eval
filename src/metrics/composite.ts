/**
 * Composite fidelity score — weighted aggregation of all six metrics.
 *
 * Weights:
 *   Factual Recall:         0.20
 *   Numerical Precision:    0.20
 *   Reasoning Equivalence:  0.25  (highest — the core claim)
 *   Ranking Preservation:   0.10
 *   Absence Detection:      0.15  (critical for trust)
 *   Temporal Coherence:     0.10
 */

import type { MetricType } from "../schema/benchmark.js";
import type { MetricScore } from "../schema/eval.js";

export const DEFAULT_WEIGHTS: Record<MetricType, number> = {
  factual_recall: 0.2,
  numerical_precision: 0.2,
  reasoning_equivalence: 0.25,
  ranking_preservation: 0.1,
  absence_detection: 0.15,
  temporal_coherence: 0.1,
};

export const FIDELITY_THRESHOLD = 0.9;

export interface CompositeResult {
  composite: number;
  pass: boolean;
  metrics: Record<MetricType, MetricScore>;
}

export function computeComposite(
  scores: Record<MetricType, { score: number; taskCount: number; scores: number[] }>,
  weights: Record<MetricType, number> = DEFAULT_WEIGHTS,
): CompositeResult {
  const metrics = {} as Record<MetricType, MetricScore>;
  let composite = 0;

  for (const metric of Object.keys(weights) as MetricType[]) {
    const { score, taskCount, scores: taskScores } = scores[metric];
    const weight = weights[metric];
    const weightedContribution = score * weight;

    const failureRate =
      taskCount > 0
        ? taskScores.filter((s) => s < 0.5).length / taskCount
        : 0;

    metrics[metric] = {
      metric,
      score,
      weight,
      weighted_contribution: weightedContribution,
      task_count: taskCount,
      failure_rate: failureRate,
    };

    composite += weightedContribution;
  }

  return {
    composite: Math.round(composite * 10000) / 10000,
    pass: composite >= FIDELITY_THRESHOLD,
    metrics,
  };
}
