/**
 * Evaluation result types — output of the scoring pipeline.
 */

import type { MetricType, TaskType, TaskDifficulty } from "./benchmark.js";

// ---------------------------------------------------------------------------
// Per-task result
// ---------------------------------------------------------------------------

export interface ClaimVerdict {
  claim_text: string;
  status: "present" | "absent" | "contradicted";
}

export interface NumericalExtraction {
  label: string;
  extracted_value: number | null;
  extracted_unit: string | null;
  gold_value: number;
  gold_unit: string;
  tolerance_pct: number;
  score: number;
}

export interface RankingExtraction {
  label: string;
  extracted_order: string[] | null;
  gold_order: string[];
  kendall_tau: number | null;
  coverage: number;
  score: number;
}

export interface TemporalClaim {
  event: string;
  time_reference: string;
  direction: "increase" | "decrease" | "flat" | "uncertain" | null;
  magnitude: string | null;
}

export interface ReasoningClaimComparison {
  claim: string;
  status: "equivalent" | "partial" | "missing" | "contradicted";
}

export interface ExtraClaim {
  claim: string;
  status: "valid_addition" | "hallucination";
}

export type AbsenceVerdict =
  | "correct_absence"
  | "hedged"
  | "hallucinated_presence";

// ---------------------------------------------------------------------------
// Per-metric scores
// ---------------------------------------------------------------------------

export interface MetricScore {
  metric: MetricType;
  score: number;
  weight: number;
  weighted_contribution: number;
  task_count: number;
  /** Fraction of tasks scoring below 0.5 */
  failure_rate: number;
  ci_95?: [number, number];
}

// ---------------------------------------------------------------------------
// Per-task eval result
// ---------------------------------------------------------------------------

export interface TaskEvalResult {
  task_id: string;
  task_type: TaskType;
  primary_metric: MetricType;
  difficulty: TaskDifficulty;
  question: string;

  response_raw: string;
  response_compressed: string;

  score: number;
  metric_scores: Partial<Record<MetricType, number>>;

  /** Detailed evidence for each metric (type depends on metric) */
  evidence: TaskEvidence;
}

export interface TaskEvidence {
  claim_verdicts?: ClaimVerdict[];
  numerical_extractions?: NumericalExtraction[];
  ranking_extractions?: RankingExtraction[];
  temporal_claims_raw?: TemporalClaim[];
  temporal_claims_compressed?: TemporalClaim[];
  reasoning_comparison?: {
    claims_raw: ReasoningClaimComparison[];
    extra_claims_compressed: ExtraClaim[];
    coverage: number;
    precision: number;
  };
  absence_verdict?: AbsenceVerdict;
  absence_verdict_raw?: AbsenceVerdict;
}

// ---------------------------------------------------------------------------
// Full eval report
// ---------------------------------------------------------------------------

export interface EvalReport {
  eval_id: string;
  timestamp: string;
  glyph_version: string;
  benchmark_version?: string;

  headline: {
    composite_fidelity: number;
    token_reduction_pct: number;
    entries_evaluated: number;
    tasks_evaluated: number;
    pass: boolean;
  };

  metrics: Record<MetricType, MetricScore>;

  by_difficulty?: Record<TaskDifficulty, {
    composite: number;
    ci_95?: [number, number];
    n: number;
  }>;

  by_sector?: Record<string, {
    composite: number;
    ci_95?: [number, number];
    n: number;
  }>;

  by_task_type?: Record<string, {
    mean_score: number;
    n: number;
  }>;

  compression: {
    mean_compression_ratio: number;
    median_compression_ratio: number;
    p10_compression_ratio: number;
    mean_raw_tokens: number;
    mean_digest_tokens: number;
  };

  methodology: {
    judge_models: string[];
    judge_aggregation: "median_of_3" | "single_judge";
    reasoning_model: string;
    temperature: number;
    runs_per_task: number;
    ci_method: "bca_bootstrap";
    ci_resamples: number;
  };

  task_results: TaskEvalResult[];
}

// ---------------------------------------------------------------------------
// Probe (auto-generated for self-serve eval)
// ---------------------------------------------------------------------------

export interface Probe {
  question: string;
  task_type: TaskType;
  expected_answer: string;
  required_claims: string[];
}
