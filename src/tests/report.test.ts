/**
 * Tests for report card generation.
 */

import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { toJson, toCli, toHtml } from "../report/card.js";
import type { EvalReport } from "../schema/eval.js";

function makeReport(): EvalReport {
  return {
    eval_id: "eval-test-001",
    timestamp: "2026-04-04T12:00:00Z",
    glyph_version: "0.1.0",

    headline: {
      composite_fidelity: 0.932,
      token_reduction_pct: 94.7,
      entries_evaluated: 1,
      tasks_evaluated: 5,
      pass: true,
    },

    metrics: {
      reasoning_equivalence: {
        metric: "reasoning_equivalence",
        score: 0.91,
        weight: 0.25,
        weighted_contribution: 0.2275,
        task_count: 2,
        failure_rate: 0,
        ci_95: [0.85, 0.97],
      },
      factual_recall: {
        metric: "factual_recall",
        score: 0.95,
        weight: 0.2,
        weighted_contribution: 0.19,
        task_count: 1,
        failure_rate: 0,
      },
      numerical_precision: {
        metric: "numerical_precision",
        score: 0.92,
        weight: 0.2,
        weighted_contribution: 0.184,
        task_count: 1,
        failure_rate: 0,
      },
      absence_detection: {
        metric: "absence_detection",
        score: 1.0,
        weight: 0.15,
        weighted_contribution: 0.15,
        task_count: 1,
        failure_rate: 0,
      },
      ranking_preservation: {
        metric: "ranking_preservation",
        score: 0.88,
        weight: 0.1,
        weighted_contribution: 0.088,
        task_count: 0,
        failure_rate: 0,
      },
      temporal_coherence: {
        metric: "temporal_coherence",
        score: 0.93,
        weight: 0.1,
        weighted_contribution: 0.093,
        task_count: 0,
        failure_rate: 0,
      },
    },

    compression: {
      mean_compression_ratio: 26.2,
      median_compression_ratio: 26.2,
      p10_compression_ratio: 26.2,
      mean_raw_tokens: 48200,
      mean_digest_tokens: 1840,
    },

    methodology: {
      judge_models: ["gpt-4.1"],
      judge_aggregation: "single_judge",
      reasoning_model: "claude-sonnet-4-20250514",
      temperature: 0,
      runs_per_task: 1,
      ci_method: "bca_bootstrap",
      ci_resamples: 10000,
    },

    task_results: [
      {
        task_id: "test-1",
        task_type: "point_extraction",
        primary_metric: "factual_recall",
        difficulty: "easy",
        question: "What was Q4 revenue?",
        response_raw: "Q4 revenue was $94.6B",
        response_compressed: "Q4 revenue was $94.6B",
        score: 0.95,
        metric_scores: { factual_recall: 0.95 },
        evidence: {},
      },
    ],
  };
}

describe("toJson", () => {
  it("produces valid JSON", () => {
    const report = makeReport();
    const json = toJson(report);
    const parsed = JSON.parse(json);
    assert.equal(parsed.eval_id, "eval-test-001");
    assert.equal(parsed.headline.composite_fidelity, 0.932);
  });

  it("includes all metrics", () => {
    const json = toJson(makeReport());
    const parsed = JSON.parse(json);
    assert.ok(parsed.metrics.reasoning_equivalence);
    assert.ok(parsed.metrics.factual_recall);
    assert.ok(parsed.metrics.numerical_precision);
    assert.ok(parsed.metrics.absence_detection);
    assert.ok(parsed.metrics.ranking_preservation);
    assert.ok(parsed.metrics.temporal_coherence);
  });
});

describe("toCli", () => {
  it("contains the composite score", () => {
    const output = toCli(makeReport());
    assert.ok(output.includes("93.2%"), "Should contain composite score");
  });

  it("contains PASS for passing report", () => {
    const output = toCli(makeReport());
    assert.ok(output.includes("PASS"), "Should contain PASS");
  });

  it("contains FAIL for failing report", () => {
    const report = makeReport();
    report.headline.composite_fidelity = 0.65;
    report.headline.pass = false;
    const output = toCli(report);
    assert.ok(output.includes("FAIL"), "Should contain FAIL");
  });

  it("contains metric names", () => {
    const output = toCli(makeReport());
    assert.ok(output.includes("Reasoning Equivalence"));
    assert.ok(output.includes("Factual Recall"));
    assert.ok(output.includes("Absence Detection"));
  });

  it("contains task results", () => {
    const output = toCli(makeReport());
    assert.ok(output.includes("What was Q4 revenue?"));
  });
});

describe("toHtml", () => {
  it("produces valid HTML", () => {
    const html = toHtml(makeReport());
    assert.ok(html.includes("<!DOCTYPE html>"));
    assert.ok(html.includes("</html>"));
  });

  it("contains the hero score", () => {
    const html = toHtml(makeReport());
    assert.ok(html.includes("93.2%"), "Should contain hero score");
  });

  it("contains PASS badge for passing report", () => {
    const html = toHtml(makeReport());
    assert.ok(html.includes("PASS"));
    assert.ok(html.includes("#22c55e")); // green
  });

  it("contains FAIL badge for failing report", () => {
    const report = makeReport();
    report.headline.pass = false;
    const html = toHtml(report);
    assert.ok(html.includes("FAIL"));
    assert.ok(html.includes("#ef4444")); // red
  });

  it("contains compression stats", () => {
    const html = toHtml(makeReport());
    assert.ok(html.includes("48,200"));
    assert.ok(html.includes("1,840"));
  });

  it("contains glyph-eval branding", () => {
    const html = toHtml(makeReport());
    assert.ok(html.includes("glyph-eval"));
  });
});
