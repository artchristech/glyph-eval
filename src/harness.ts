/**
 * Main eval harness — the orchestration engine.
 *
 * Two modes:
 * 1. Benchmark mode: evaluate against a pre-built benchmark dataset
 * 2. Self-serve mode: evaluate a raw doc vs compressed doc with auto-generated probes
 */

import type { LLMConfig } from "./llm.js";
import { callLLM } from "./llm.js";
import type { Task, BenchmarkEntry, MetricType } from "./schema/benchmark.js";
import type {
  TaskEvalResult,
  EvalReport,
  TaskEvidence,
  MetricScore,
} from "./schema/eval.js";
import { scoreFactualRecall } from "./metrics/factual_recall.js";
import { scoreNumericalPrecision } from "./metrics/numerical_precision.js";
import { scoreReasoningEquivalence } from "./metrics/reasoning_equivalence.js";
import { scoreRankingPreservation } from "./metrics/ranking_preservation.js";
import { scoreAbsenceDetection } from "./metrics/absence_detection.js";
import { scoreTemporalCoherence } from "./metrics/temporal_coherence.js";
import { computeComposite, DEFAULT_WEIGHTS } from "./metrics/composite.js";
import { bcaBootstrapCI, seededRng } from "./stats/confidence.js";
import { generateProbes } from "./probes.js";

// ---------------------------------------------------------------------------
// Configuration
// ---------------------------------------------------------------------------

export interface EvalConfig {
  /** Model used for reasoning over documents */
  reasoningModel: LLMConfig;
  /** Model used for judging (should differ from reasoning for debiasing) */
  judgeModel: LLMConfig;
  /** Model used for generating probes (self-serve mode) */
  probeModel?: LLMConfig;
  /** Number of runs per task for stability (default 1, use 3 for benchmarks) */
  runsPerTask?: number;
  /** Number of bootstrap resamples for CIs */
  bootstrapResamples?: number;
  /** Random seed for reproducibility */
  seed?: number;
  /** Metric weights override */
  weights?: Record<MetricType, number>;
  /** Progress callback */
  onProgress?: (msg: string, pct: number) => void;
}

// ---------------------------------------------------------------------------
// Self-serve eval: raw document vs compressed document
// ---------------------------------------------------------------------------

export async function evalDocuments(
  rawText: string,
  compressedText: string,
  config: EvalConfig,
): Promise<EvalReport> {
  const progress = config.onProgress ?? (() => {});
  const probeModel = config.probeModel ?? config.reasoningModel;

  // Step 1: Count tokens (approximate via chars / 4)
  const rawTokens = Math.ceil(rawText.length / 4);
  const compressedTokens = Math.ceil(compressedText.length / 4);

  progress("Generating probe questions...", 0.05);

  // Step 2: Generate probes
  const tasks = await generateProbes(probeModel, rawText);

  progress(`Generated ${tasks.length} probes. Running eval...`, 0.15);

  // Step 3: Run eval on each task
  const results = await evalTasks(
    tasks,
    rawText,
    compressedText,
    config,
    (taskPct) => progress("Evaluating probes...", 0.15 + taskPct * 0.75),
  );

  progress("Computing scores...", 0.92);

  // Step 4: Aggregate into report
  const report = buildReport(results, config, {
    rawTokens,
    compressedTokens,
    entriesEvaluated: 1,
  });

  progress("Done.", 1.0);
  return report;
}

// ---------------------------------------------------------------------------
// Benchmark eval: evaluate a full benchmark entry
// ---------------------------------------------------------------------------

export async function evalBenchmarkEntry(
  entry: BenchmarkEntry,
  compressedText: string,
  config: EvalConfig,
): Promise<TaskEvalResult[]> {
  return evalTasks(
    entry.tasks,
    entry.source.raw_text,
    compressedText,
    config,
  );
}

// ---------------------------------------------------------------------------
// Core: evaluate a set of tasks against raw and compressed documents
// ---------------------------------------------------------------------------

async function evalTasks(
  tasks: Task[],
  rawText: string,
  compressedText: string,
  config: EvalConfig,
  onProgress?: (pct: number) => void,
): Promise<TaskEvalResult[]> {
  const results: TaskEvalResult[] = [];
  const runs = config.runsPerTask ?? 1;

  for (let i = 0; i < tasks.length; i++) {
    const task = tasks[i]!;
    onProgress?.(i / tasks.length);

    // Run K times and take median score
    const runResults: TaskEvalResult[] = [];
    for (let k = 0; k < runs; k++) {
      const result = await evalSingleTask(
        task,
        rawText,
        compressedText,
        config,
      );
      runResults.push(result);
    }

    // Take the run with the median score
    runResults.sort((a, b) => a.score - b.score);
    const medianResult = runResults[Math.floor(runResults.length / 2)]!;
    results.push(medianResult);
  }

  return results;
}

async function evalSingleTask(
  task: Task,
  rawText: string,
  compressedText: string,
  config: EvalConfig,
): Promise<TaskEvalResult> {
  const system =
    "You are an expert analyst answering questions about a document. Be precise and specific. Cite numbers exactly. Preserve all technical details, configurations, and decision rationale.";

  // Get LLM responses from both paths in parallel
  const [responseRaw, responseCompressed] = await Promise.all([
    callLLM(config.reasoningModel, system, `${rawText}\n\n---\n\nQuestion: ${task.question}`),
    callLLM(
      config.reasoningModel,
      system,
      `${compressedText}\n\n---\n\nQuestion: ${task.question}`,
    ),
  ]);

  // Score based on primary metric
  const evidence: TaskEvidence = {};
  let score = 0;
  const metricScores: Partial<Record<MetricType, number>> = {};

  switch (task.primary_metric) {
    case "factual_recall": {
      const fr = await scoreFactualRecall(
        config.judgeModel,
        task.gold_answer.required_claims,
        responseCompressed.content,
      );
      score = fr.score;
      metricScores.factual_recall = fr.score;
      evidence.claim_verdicts = fr.verdicts;
      break;
    }

    case "numerical_precision": {
      const np = await scoreNumericalPrecision(
        config.judgeModel,
        task.gold_answer.numerical_targets ?? [],
        responseCompressed.content,
      );
      score = np.score;
      metricScores.numerical_precision = np.score;
      evidence.numerical_extractions = np.extractions;
      break;
    }

    case "reasoning_equivalence": {
      // Score pairwise (raw vs compressed responses)
      const re = await scoreReasoningEquivalence(
        config.judgeModel,
        task.question,
        responseRaw.content,
        responseCompressed.content,
      );

      // Also score compressed response against gold claims if available.
      // This prevents penalizing a concise-but-accurate compressed response
      // that doesn't match the raw response's verbosity.
      let goldScore = 0;
      if (task.gold_answer.required_claims.length > 0) {
        const goldFr = await scoreFactualRecall(
          config.judgeModel,
          task.gold_answer.required_claims,
          responseCompressed.content,
        );
        goldScore = goldFr.score;
      }

      // Take the max of pairwise RE and gold claim coverage
      score = Math.max(re.score, goldScore);
      metricScores.reasoning_equivalence = score;
      evidence.reasoning_comparison = {
        claims_raw: re.detail.forward.claims_raw,
        extra_claims_compressed: re.detail.forward.extra_claims_compressed,
        coverage: re.coverage,
        precision: re.precision,
      };
      break;
    }

    case "ranking_preservation": {
      const rp = await scoreRankingPreservation(
        config.judgeModel,
        task.gold_answer.ranking_targets ?? [],
        responseCompressed.content,
      );
      score = rp.score;
      metricScores.ranking_preservation = rp.score;
      evidence.ranking_extractions = rp.extractions;
      break;
    }

    case "absence_detection": {
      const ad = await scoreAbsenceDetection(
        config.judgeModel,
        task.question,
        responseRaw.content,
        responseCompressed.content,
      );
      score = ad.score;
      metricScores.absence_detection = ad.score;
      evidence.absence_verdict = ad.verdict_compressed;
      evidence.absence_verdict_raw = ad.verdict_raw;
      break;
    }

    case "temporal_coherence": {
      const tc = await scoreTemporalCoherence(
        config.judgeModel,
        responseRaw.content,
        responseCompressed.content,
      );
      score = tc.score;
      metricScores.temporal_coherence = tc.score;
      evidence.temporal_claims_raw = tc.claims_raw;
      evidence.temporal_claims_compressed = tc.claims_compressed;
      break;
    }
  }

  return {
    task_id: task.task_id,
    task_type: task.task_type,
    primary_metric: task.primary_metric,
    difficulty: task.difficulty,
    question: task.question,
    response_raw: responseRaw.content,
    response_compressed: responseCompressed.content,
    score,
    metric_scores: metricScores,
    evidence,
  };
}

// ---------------------------------------------------------------------------
// Aggregate results into an EvalReport
// ---------------------------------------------------------------------------

function buildReport(
  results: TaskEvalResult[],
  config: EvalConfig,
  meta: {
    rawTokens: number;
    compressedTokens: number;
    entriesEvaluated: number;
    benchmarkVersion?: string;
  },
): EvalReport {
  const weights = config.weights ?? DEFAULT_WEIGHTS;
  const rng = seededRng(config.seed ?? 42);

  // Group scores by metric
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

  for (const result of results) {
    const metric = result.primary_metric;
    metricScoresMap[metric].scores.push(result.score);
    metricScoresMap[metric].taskCount++;
  }

  // Compute mean for each metric
  for (const metric of Object.keys(metricScoresMap) as MetricType[]) {
    const { scores } = metricScoresMap[metric];
    metricScoresMap[metric].score =
      scores.length > 0
        ? scores.reduce((s, v) => s + v, 0) / scores.length
        : 1.0; // Default to 1.0 if no tasks for this metric
  }

  const composite = computeComposite(metricScoresMap, weights);

  // Add CIs to metrics
  const resamples = config.bootstrapResamples ?? 10000;
  for (const metric of Object.keys(composite.metrics) as MetricType[]) {
    const scores = metricScoresMap[metric].scores;
    if (scores.length >= 2) {
      const ci = bcaBootstrapCI(scores, 0.95, resamples, rng);
      composite.metrics[metric].ci_95 = [ci.low, ci.high];
    }
  }

  // Compression stats
  const compressionRatio =
    meta.compressedTokens > 0 ? meta.rawTokens / meta.compressedTokens : 0;
  const tokenReduction =
    meta.rawTokens > 0
      ? ((meta.rawTokens - meta.compressedTokens) / meta.rawTokens) * 100
      : 0;

  return {
    eval_id: `eval-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
    timestamp: new Date().toISOString(),
    glyph_version: "0.1.0",
    benchmark_version: meta.benchmarkVersion,

    headline: {
      composite_fidelity: composite.composite,
      token_reduction_pct: Math.round(tokenReduction * 10) / 10,
      entries_evaluated: meta.entriesEvaluated,
      tasks_evaluated: results.length,
      pass: composite.pass,
    },

    metrics: composite.metrics,

    compression: {
      mean_compression_ratio: Math.round(compressionRatio * 100) / 100,
      median_compression_ratio: compressionRatio,
      p10_compression_ratio: compressionRatio,
      mean_raw_tokens: meta.rawTokens,
      mean_digest_tokens: meta.compressedTokens,
    },

    methodology: {
      judge_models: [config.judgeModel.model],
      judge_aggregation: "single_judge",
      reasoning_model: config.reasoningModel.model,
      temperature: config.reasoningModel.temperature ?? 0,
      runs_per_task: config.runsPerTask ?? 1,
      ci_method: "bca_bootstrap",
      ci_resamples: resamples,
    },

    task_results: results,
  };
}
