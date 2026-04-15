/**
 * Benchmark schema for GLYPH reasoning fidelity evaluation.
 *
 * Every type here maps to an element in the benchmark dataset.
 * A BenchmarkEntry is one document (e.g., one earnings transcript)
 * with its associated tasks and gold answers.
 */

// ---------------------------------------------------------------------------
// Task types
// ---------------------------------------------------------------------------

/** Factual recall task types — test whether information survived compression */
export type FactualRecallTaskType =
  | "point_extraction"
  | "entity_enumeration"
  | "quote_attribution"
  | "absence_probe";

/** Reasoning fidelity task types — test whether multi-step inference survives */
export type ReasoningFidelityTaskType =
  | "comparative_analysis"
  | "causal_chain"
  | "conditional_inference"
  | "sentiment_synthesis"
  | "contradiction_detection"
  | "investment_memo";

export type TaskType = FactualRecallTaskType | ReasoningFidelityTaskType;

export type TaskDifficulty = "easy" | "medium" | "hard";

// ---------------------------------------------------------------------------
// Fidelity metric identifiers
// ---------------------------------------------------------------------------

export type MetricType =
  | "factual_recall"
  | "numerical_precision"
  | "reasoning_equivalence"
  | "ranking_preservation"
  | "absence_detection"
  | "temporal_coherence";

// ---------------------------------------------------------------------------
// Difficulty tags — describe what makes compression hard for a given entry
// ---------------------------------------------------------------------------

export type DifficultyTag =
  | "dense_numerics"
  | "multi_entity"
  | "conditional_guidance"
  | "temporal_sequence"
  | "negation_hedging"
  | "analyst_disagreement"
  | "low_information_density"
  | "cross_reference"
  | "non_gaap_reconciliation";

// ---------------------------------------------------------------------------
// Market cap and sector classification
// ---------------------------------------------------------------------------

export type MarketCapBucket = "mega" | "large" | "mid" | "small";

// ---------------------------------------------------------------------------
// Atomic components of gold answers
// ---------------------------------------------------------------------------

export interface Claim {
  claim_id: string;
  text: string;
  importance: "critical" | "important" | "minor";
}

export interface NumericalTarget {
  label: string;
  value: number;
  unit: string;
  /** Acceptable deviation as a percentage, e.g. 0.5 means ±0.5% */
  tolerance_pct: number;
}

export interface RankingTarget {
  label: string;
  ordered_items: string[];
}

export interface SpanReference {
  start_char: number;
  end_char: number;
  section: "prepared_remarks" | "qa_session" | "operator_intro" | "other";
}

// ---------------------------------------------------------------------------
// Gold answer — decomposed into verifiable atomic components
// ---------------------------------------------------------------------------

export interface GoldAnswer {
  /** The canonical reference answer */
  canonical: string;
  /** Semantically equivalent alternative phrasings */
  acceptable_variants: string[];
  /** Atomic facts that MUST appear in a correct response */
  required_claims: Claim[];
  /** Facts that MUST NOT be hallucinated */
  forbidden_claims: Claim[];
  /** Numerical values to check for precision (if applicable) */
  numerical_targets?: NumericalTarget[];
  /** Ordinal rankings to check for preservation (if applicable) */
  ranking_targets?: RankingTarget[];
}

// ---------------------------------------------------------------------------
// Task — one evaluation question within a benchmark entry
// ---------------------------------------------------------------------------

export interface Task {
  task_id: string;
  task_type: TaskType;
  question: string;
  gold_answer: GoldAnswer;
  difficulty: TaskDifficulty;
  /** Which of the six metrics this task primarily tests */
  primary_metric: MetricType;
  /** Exact character offsets in the source where the answer is grounded */
  grounding_spans: SpanReference[];
}

// ---------------------------------------------------------------------------
// Source document metadata
// ---------------------------------------------------------------------------

export interface SourceMetadata {
  ticker: string;
  company_name: string;
  filing_date: string;
  fiscal_quarter: string;
  transcript_source: "sec-edgar-8k" | "finnhub" | "manual";
  raw_text: string;
  raw_token_count: number;
  sha256: string;
}

// ---------------------------------------------------------------------------
// Benchmark entry — one document with its full task battery
// ---------------------------------------------------------------------------

export interface BenchmarkEntry {
  id: string;
  version: string;
  created_at: string;
  source: SourceMetadata;
  tasks: Task[];
  difficulty_tags: DifficultyTag[];
  sector: string;
  market_cap_bucket: MarketCapBucket;
}

// ---------------------------------------------------------------------------
// Benchmark dataset — the full collection
// ---------------------------------------------------------------------------

export interface BenchmarkDataset {
  name: string;
  version: string;
  created_at: string;
  domain: string;
  entries: BenchmarkEntry[];
  split: "public" | "private";
  metadata: {
    total_entries: number;
    total_tasks: number;
    sectors: string[];
    difficulty_distribution: Record<TaskDifficulty, number>;
    task_type_distribution: Record<TaskType, number>;
  };
}
