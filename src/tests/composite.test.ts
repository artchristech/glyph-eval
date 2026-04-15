/**
 * Tests for composite score computation.
 */

import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  computeComposite,
  DEFAULT_WEIGHTS,
  FIDELITY_THRESHOLD,
} from "../metrics/composite.js";
import type { MetricType } from "../schema/benchmark.js";

function makeScores(
  overrides: Partial<Record<MetricType, number>> = {},
): Record<MetricType, { score: number; taskCount: number; scores: number[] }> {
  const defaults: Record<MetricType, number> = {
    factual_recall: 0.95,
    numerical_precision: 0.92,
    reasoning_equivalence: 0.90,
    ranking_preservation: 0.88,
    absence_detection: 0.93,
    temporal_coherence: 0.91,
  };

  const merged = { ...defaults, ...overrides };
  const result = {} as Record<
    MetricType,
    { score: number; taskCount: number; scores: number[] }
  >;
  for (const [k, v] of Object.entries(merged)) {
    result[k as MetricType] = { score: v, taskCount: 10, scores: Array(10).fill(v) };
  }
  return result;
}

describe("computeComposite", () => {
  it("computes correct weighted average", () => {
    const scores = makeScores({
      factual_recall: 1.0,
      numerical_precision: 1.0,
      reasoning_equivalence: 1.0,
      ranking_preservation: 1.0,
      absence_detection: 1.0,
      temporal_coherence: 1.0,
    });
    const result = computeComposite(scores);
    assert.equal(result.composite, 1.0);
    assert.ok(result.pass);
  });

  it("weights sum to 1.0", () => {
    const sum = Object.values(DEFAULT_WEIGHTS).reduce((s, w) => s + w, 0);
    assert.ok(Math.abs(sum - 1.0) < 0.001, `Weights sum to ${sum}, expected 1.0`);
  });

  it("reasoning_equivalence has highest weight", () => {
    assert.ok(DEFAULT_WEIGHTS.reasoning_equivalence > DEFAULT_WEIGHTS.factual_recall);
    assert.ok(DEFAULT_WEIGHTS.reasoning_equivalence > DEFAULT_WEIGHTS.numerical_precision);
    assert.ok(DEFAULT_WEIGHTS.reasoning_equivalence > DEFAULT_WEIGHTS.absence_detection);
  });

  it("threshold is 0.9", () => {
    assert.equal(FIDELITY_THRESHOLD, 0.9);
  });

  it("passes when composite >= 0.9", () => {
    const scores = makeScores(); // all > 0.9
    const result = computeComposite(scores);
    assert.ok(result.composite >= 0.9);
    assert.ok(result.pass);
  });

  it("fails when composite < 0.9", () => {
    const scores = makeScores({
      factual_recall: 0.5,
      numerical_precision: 0.5,
      reasoning_equivalence: 0.5,
      ranking_preservation: 0.5,
      absence_detection: 0.5,
      temporal_coherence: 0.5,
    });
    const result = computeComposite(scores);
    assert.equal(result.composite, 0.5);
    assert.ok(!result.pass);
  });

  it("computes weighted contributions correctly", () => {
    const scores = makeScores({
      factual_recall: 0.8,
      reasoning_equivalence: 0.9,
    });
    const result = computeComposite(scores);
    assert.ok(
      Math.abs(result.metrics.factual_recall.weighted_contribution - 0.8 * 0.2) < 0.001,
    );
    assert.ok(
      Math.abs(result.metrics.reasoning_equivalence.weighted_contribution - 0.9 * 0.25) < 0.001,
    );
  });

  it("computes failure rate", () => {
    const scores = makeScores();
    // Override with mixed scores including failures
    scores.factual_recall = {
      score: 0.6,
      taskCount: 4,
      scores: [0.3, 0.4, 0.8, 0.9], // 2 out of 4 below 0.5
    };
    const result = computeComposite(scores);
    assert.equal(result.metrics.factual_recall.failure_rate, 0.5);
  });
});
