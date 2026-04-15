/**
 * Run eval against a fixed benchmark entry (deterministic tasks).
 *
 * Usage: npx tsx test-fixtures/run-benchmark.ts <compressed-file>
 */

import { readFileSync } from "node:fs";
import { evalBenchmarkEntry, type EvalConfig } from "../src/harness.js";
import { computeComposite, DEFAULT_WEIGHTS } from "../src/metrics/composite.js";
import { bcaBootstrapCI, seededRng } from "../src/stats/confidence.js";
import type { BenchmarkEntry, MetricType } from "../src/schema/benchmark.js";
import type { LLMConfig } from "../src/llm.js";

const compressedFile = process.argv[2];
if (!compressedFile) {
  console.error("Usage: npx tsx test-fixtures/run-benchmark.ts <compressed-file>");
  process.exit(1);
}

const benchmark: BenchmarkEntry = JSON.parse(
  readFileSync("test-fixtures/benchmark-acme.json", "utf-8"),
);
benchmark.source.raw_text = readFileSync(
  "test-fixtures/raw-earnings.txt",
  "utf-8",
);

const compressedText = readFileSync(compressedFile, "utf-8");

const model: LLMConfig = {
  provider: "groq",
  model: "llama-3.3-70b-versatile",
  temperature: 0,
};

const config: EvalConfig = {
  reasoningModel: model,
  judgeModel: model,
  seed: 42,
};

async function main() {
  console.log("\nRunning fixed benchmark (5 tasks)...\n");

  const results = await evalBenchmarkEntry(benchmark, compressedText, config);

  // Aggregate by metric
  const metricScoresMap: Record<
    MetricType,
    { score: number; taskCount: number; scores: number[] }
  > = {
    factual_recall: { score: 0, taskCount: 0, scores: [] },
    numerical_precision: { score: 0, taskCount: 0, scores: [] },
    reasoning_equivalence: { score: 0, taskCount: 0, scores: [] },
    ranking_preservation: { score: 0, taskCount: 0, scores: [] },
    absence_detection: { score: 0, taskCount: 0, scores: [] },
    temporal_coherence: { score: 0, taskCount: 0, scores: [] },
  };

  for (const r of results) {
    metricScoresMap[r.primary_metric].scores.push(r.score);
    metricScoresMap[r.primary_metric].taskCount++;
  }

  for (const m of Object.keys(metricScoresMap) as MetricType[]) {
    const { scores } = metricScoresMap[m];
    metricScoresMap[m].score =
      scores.length > 0
        ? scores.reduce((s, v) => s + v, 0) / scores.length
        : 1.0;
  }

  const composite = computeComposite(metricScoresMap, DEFAULT_WEIGHTS);

  console.log("═══════════════════════════════════════════════");
  console.log(
    `  COMPOSITE: ${(composite.composite * 100).toFixed(1)}%  ${composite.pass ? "✓ PASS" : "✗ FAIL"}`,
  );
  console.log("═══════════════════════════════════════════════");

  for (const [m, ms] of Object.entries(composite.metrics)) {
    if (ms.task_count > 0) {
      const bar =
        "█".repeat(Math.round(ms.score * 20)) +
        "░".repeat(20 - Math.round(ms.score * 20));
      console.log(
        `  ${m.replace(/_/g, " ").padEnd(26)} ${bar} ${(ms.score * 100).toFixed(1)}%`,
      );
    }
  }

  console.log("───────────────────────────────────────────────");
  for (const r of results) {
    const icon = r.score >= 0.9 ? "●" : r.score >= 0.5 ? "◐" : "○";
    console.log(
      `  ${icon} ${(r.score * 100).toFixed(1).padStart(5)}%  ${r.task_id.padEnd(14)} ${r.question.slice(0, 50)}`,
    );

    // Show evidence details
    if (r.evidence.claim_verdicts) {
      for (const v of r.evidence.claim_verdicts) {
        const s = v.status === "present" ? "✓" : v.status === "contradicted" ? "✗" : "—";
        console.log(`         ${s} ${v.claim_text.slice(0, 70)}`);
      }
    }
    if (r.evidence.numerical_extractions) {
      for (const n of r.evidence.numerical_extractions) {
        const s = n.score >= 1 ? "✓" : n.score > 0 ? "~" : "✗";
        console.log(
          `         ${s} ${n.label}: extracted=${n.extracted_value} gold=${n.gold_value} (${n.score === 1 ? "exact" : n.score > 0 ? "close" : "miss"})`,
        );
      }
    }
    if (r.evidence.reasoning_comparison) {
      const rc = r.evidence.reasoning_comparison;
      console.log(
        `         cov:${(rc.coverage * 100).toFixed(0)}% prec:${(rc.precision * 100).toFixed(0)}%`,
      );
      for (const c of rc.claims_raw) {
        if (c.status !== "equivalent") {
          console.log(`         ${c.status.padEnd(12)} ${c.claim.slice(0, 65)}`);
        }
      }
    }
    if (r.evidence.absence_verdict) {
      console.log(`         verdict: ${r.evidence.absence_verdict}`);
    }
  }
  console.log("");
}

main().catch((err) => {
  console.error("Error:", err);
  process.exit(1);
});
