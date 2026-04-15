/**
 * Tests for statistical rigor module.
 */

import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  bcaBootstrapCI,
  pairedPermutationTest,
  bonferroniCorrection,
  detectOverfitting,
  seededRng,
} from "../stats/confidence.js";

describe("seededRng", () => {
  it("produces deterministic sequences", () => {
    const rng1 = seededRng(42);
    const rng2 = seededRng(42);
    const seq1 = Array.from({ length: 10 }, () => rng1());
    const seq2 = Array.from({ length: 10 }, () => rng2());
    assert.deepEqual(seq1, seq2);
  });

  it("different seeds produce different sequences", () => {
    const rng1 = seededRng(42);
    const rng2 = seededRng(99);
    const seq1 = Array.from({ length: 10 }, () => rng1());
    const seq2 = Array.from({ length: 10 }, () => rng2());
    assert.notDeepEqual(seq1, seq2);
  });

  it("produces values in [0, 1)", () => {
    const rng = seededRng(42);
    for (let i = 0; i < 1000; i++) {
      const v = rng();
      assert.ok(v >= 0 && v < 1, `Value ${v} out of range`);
    }
  });
});

describe("bcaBootstrapCI", () => {
  it("returns point estimate for single-element array", () => {
    const result = bcaBootstrapCI([0.5]);
    assert.equal(result.point, 0.5);
    assert.equal(result.low, 0.5);
    assert.equal(result.high, 0.5);
  });

  it("returns correct point estimate", () => {
    const data = [0.8, 0.9, 0.85, 0.92, 0.88];
    const result = bcaBootstrapCI(data, 0.95, 5000, seededRng(42));
    const expectedMean = data.reduce((s, v) => s + v, 0) / data.length;
    assert.ok(
      Math.abs(result.point - expectedMean) < 0.001,
      `Point ${result.point} != expected ${expectedMean}`,
    );
  });

  it("CI contains the point estimate", () => {
    const data = [0.7, 0.8, 0.9, 0.85, 0.88, 0.92, 0.78, 0.95];
    const result = bcaBootstrapCI(data, 0.95, 5000, seededRng(42));
    assert.ok(result.low <= result.point, `low ${result.low} > point ${result.point}`);
    assert.ok(result.high >= result.point, `high ${result.high} < point ${result.point}`);
  });

  it("wider CI at higher confidence", () => {
    const data = [0.7, 0.8, 0.9, 0.85, 0.88, 0.92, 0.78, 0.95];
    const rng = seededRng(42);
    const ci90 = bcaBootstrapCI(data, 0.90, 5000, rng);
    const rng2 = seededRng(42);
    const ci99 = bcaBootstrapCI(data, 0.99, 5000, rng2);
    const width90 = ci90.high - ci90.low;
    const width99 = ci99.high - ci99.low;
    assert.ok(width99 >= width90, `99% CI (${width99}) should be wider than 90% CI (${width90})`);
  });

  it("handles empty array", () => {
    const result = bcaBootstrapCI([]);
    assert.equal(result.point, 0);
  });
});

describe("pairedPermutationTest", () => {
  it("returns high p-value for identical scores", () => {
    const scores = [0.8, 0.9, 0.85, 0.92, 0.88];
    const p = pairedPermutationTest(scores, scores, 5000, seededRng(42));
    assert.ok(p >= 0.9, `p-value ${p} should be ~1.0 for identical scores`);
  });

  it("returns low p-value for clearly different scores", () => {
    const scoresA = [0.9, 0.92, 0.95, 0.88, 0.91, 0.93, 0.89, 0.94];
    const scoresB = [0.3, 0.32, 0.35, 0.28, 0.31, 0.33, 0.29, 0.34];
    const p = pairedPermutationTest(scoresA, scoresB, 5000, seededRng(42));
    assert.ok(p < 0.05, `p-value ${p} should be < 0.05 for clearly different scores`);
  });

  it("throws on mismatched array lengths", () => {
    assert.throws(() => pairedPermutationTest([1, 2], [1, 2, 3]));
  });
});

describe("bonferroniCorrection", () => {
  it("adjusts p-values correctly", () => {
    const pValues = [0.01, 0.03, 0.04];
    const result = bonferroniCorrection(pValues);
    assert.equal(result.adjusted.length, 3);
    assert.ok(Math.abs(result.adjusted[0]! - 0.03) < 0.001);
    assert.ok(Math.abs(result.adjusted[1]! - 0.09) < 0.001);
    assert.ok(Math.abs(result.adjusted[2]! - 0.12) < 0.001);
    assert.equal(result.alpha, 0.05 / 3);
  });

  it("caps adjusted p-values at 1", () => {
    const pValues = [0.5, 0.8];
    const result = bonferroniCorrection(pValues);
    assert.ok(result.adjusted[0]! <= 1);
    assert.ok(result.adjusted[1]! <= 1);
  });
});

describe("detectOverfitting", () => {
  it("detects overfitting when gap exceeds threshold", () => {
    const publicScores = [0.95, 0.93, 0.94, 0.96];
    const privateScores = [0.85, 0.83, 0.84, 0.86];
    const result = detectOverfitting(publicScores, privateScores);
    assert.ok(result.overfitting);
    assert.ok(result.gap > 0.05);
  });

  it("no overfitting when scores are similar", () => {
    const publicScores = [0.92, 0.93, 0.91, 0.94];
    const privateScores = [0.91, 0.92, 0.90, 0.93];
    const result = detectOverfitting(publicScores, privateScores);
    assert.ok(!result.overfitting);
  });
});
