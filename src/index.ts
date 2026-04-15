/**
 * glyph-eval — Reasoning fidelity evaluation for compressed AI intelligence.
 *
 * Open source (MIT). Compressor-agnostic. Machine-auditable.
 */

// Schema types
export type {
  BenchmarkEntry,
  BenchmarkDataset,
  Task,
  TaskType,
  FactualRecallTaskType,
  ReasoningFidelityTaskType,
  TaskDifficulty,
  MetricType,
  DifficultyTag,
  MarketCapBucket,
  Claim,
  NumericalTarget,
  RankingTarget,
  SpanReference,
  GoldAnswer,
  SourceMetadata,
} from "./schema/benchmark.js";

export type {
  GlyphDigest,
  DigestClaim,
  DigestEntity,
  DigestRelationship,
  CompressionMetadata,
} from "./schema/digest.js";

export type {
  EvalReport,
  TaskEvalResult,
  TaskEvidence,
  MetricScore,
  Probe,
  ClaimVerdict,
  NumericalExtraction,
  RankingExtraction,
  TemporalClaim,
  AbsenceVerdict,
} from "./schema/eval.js";

// Core harness
export { evalDocuments, evalBenchmarkEntry, type EvalConfig } from "./harness.js";

// Metrics
export { scoreFactualRecall } from "./metrics/factual_recall.js";
export { scoreNumericalPrecision } from "./metrics/numerical_precision.js";
export { scoreReasoningEquivalence } from "./metrics/reasoning_equivalence.js";
export { scoreRankingPreservation } from "./metrics/ranking_preservation.js";
export { scoreAbsenceDetection } from "./metrics/absence_detection.js";
export { scoreTemporalCoherence } from "./metrics/temporal_coherence.js";
export { computeComposite, DEFAULT_WEIGHTS, FIDELITY_THRESHOLD } from "./metrics/composite.js";

// Judge
export {
  judgeFactualRecall,
  judgeNumericalPrecision,
  judgeReasoningEquivalence,
  judgeRankingPreservation,
  judgeAbsenceDetection,
  judgeTemporalCoherence,
} from "./judge/structured_comparison.js";
export { debiasedReasoningJudgment, multiJudge, median } from "./judge/debiasing.js";

// Statistics
export {
  bcaBootstrapCI,
  pairedPermutationTest,
  bonferroniCorrection,
  detectOverfitting,
  seededRng,
} from "./stats/confidence.js";
export { fitCalibration, calibrate } from "./stats/calibration.js";

// Probes
export { generateProbes } from "./probes.js";

// Report
export { toJson, toCli, toHtml } from "./report/card.js";

// LLM client
export { callLLM, callLLMJson, callLLMParallel, type LLMConfig, type LLMResponse } from "./llm.js";
