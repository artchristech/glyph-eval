/**
 * Structured comparison judge pipeline.
 *
 * All judging uses claim extraction + deterministic scoring.
 * Never holistic "rate 1-10" assessments.
 */

import type { LLMConfig, LLMResponse } from "../llm.js";
import { callLLM, callLLMJson } from "../llm.js";
import type {
  ClaimVerdict,
  NumericalExtraction,
  RankingExtraction,
  ReasoningClaimComparison,
  ExtraClaim,
  AbsenceVerdict,
  TemporalClaim,
} from "../schema/eval.js";
import type { NumericalTarget, RankingTarget } from "../schema/benchmark.js";
import {
  factualRecallPrompt,
  FACTUAL_RECALL_SYSTEM,
  numericalExtractionPrompt,
  NUMERICAL_EXTRACTION_SYSTEM,
  reasoningEquivalencePrompt,
  REASONING_EQUIVALENCE_SYSTEM,
  rankingExtractionPrompt,
  RANKING_EXTRACTION_SYSTEM,
  absenceDetectionPrompt,
  ABSENCE_DETECTION_SYSTEM,
  temporalExtractionPrompt,
  TEMPORAL_EXTRACTION_SYSTEM,
} from "./prompts.js";

// ---------------------------------------------------------------------------
// Factual Recall judging
// ---------------------------------------------------------------------------

export async function judgeFactualRecall(
  config: LLMConfig,
  claims: Array<{ claim_id: string; text: string }>,
  response: string,
): Promise<ClaimVerdict[]> {
  const results = await Promise.all(
    claims.map(async (claim) => {
      const result = await callLLM(
        config,
        FACTUAL_RECALL_SYSTEM,
        factualRecallPrompt(claim.text, response),
      );
      const verdict = result.content.trim().toUpperCase();
      let status: ClaimVerdict["status"];
      if (verdict.includes("PRESENT")) status = "present";
      else if (verdict.includes("CONTRADICTED")) status = "contradicted";
      else status = "absent";

      return { claim_text: claim.text, status };
    }),
  );
  return results;
}

// ---------------------------------------------------------------------------
// Numerical Precision judging
// ---------------------------------------------------------------------------

export async function judgeNumericalPrecision(
  config: LLMConfig,
  targets: NumericalTarget[],
  response: string,
): Promise<NumericalExtraction[]> {
  const results = await Promise.all(
    targets.map(async (target) => {
      const { parsed } = await callLLMJson<{
        value: number | null;
        unit: string | null;
      }>(
        config,
        NUMERICAL_EXTRACTION_SYSTEM,
        numericalExtractionPrompt(target.label, response),
      );

      let score: number;
      if (parsed.value === null) {
        score = 0;
      } else {
        // Normalize: if gold is a percentage (e.g., 28.3) and extracted is
        // a decimal (e.g., 0.283), convert extracted to percentage
        let extractedValue = parsed.value;
        if (
          target.unit === "%" &&
          Math.abs(extractedValue) < 1 &&
          Math.abs(target.value) >= 1
        ) {
          extractedValue = extractedValue * 100;
        }
        // Also handle reverse: gold is decimal, extracted is percentage
        if (
          target.unit === "%" &&
          Math.abs(extractedValue) >= 1 &&
          Math.abs(target.value) < 1
        ) {
          extractedValue = extractedValue / 100;
        }

        const pctError =
          (Math.abs(extractedValue - target.value) / Math.abs(target.value)) *
          100;
        if (pctError <= target.tolerance_pct) score = 1.0;
        else if (pctError <= target.tolerance_pct * 3) score = 0.5;
        else score = 0;
      }

      return {
        label: target.label,
        extracted_value: parsed.value,
        extracted_unit: parsed.unit,
        gold_value: target.value,
        gold_unit: target.unit,
        tolerance_pct: target.tolerance_pct,
        score,
      };
    }),
  );
  return results;
}

// ---------------------------------------------------------------------------
// Reasoning Equivalence judging
// ---------------------------------------------------------------------------

export interface ReasoningEquivalenceResult {
  claims_raw: ReasoningClaimComparison[];
  extra_claims_compressed: ExtraClaim[];
  coverage: number;
  precision: number;
  f1: number;
}

export async function judgeReasoningEquivalence(
  config: LLMConfig,
  question: string,
  responseRaw: string,
  responseCompressed: string,
): Promise<ReasoningEquivalenceResult> {
  const { parsed } = await callLLMJson<{
    claims_a: Array<{ claim: string; status: string }>;
    extra_claims_b: Array<{ claim: string; status: string }>;
  }>(
    config,
    REASONING_EQUIVALENCE_SYSTEM,
    reasoningEquivalencePrompt(question, responseRaw, responseCompressed),
  );

  const claimsRaw: ReasoningClaimComparison[] = parsed.claims_a.map((c) => ({
    claim: c.claim,
    status: c.status as ReasoningClaimComparison["status"],
  }));

  const extraCompressed: ExtraClaim[] = parsed.extra_claims_b.map((c) => ({
    claim: c.claim,
    status: c.status as ExtraClaim["status"],
  }));

  // Coverage: fraction of raw-derived claims matched in compressed response
  const equivalent = claimsRaw.filter(
    (c) => c.status === "equivalent",
  ).length;
  const partial = claimsRaw.filter((c) => c.status === "partial").length;
  const contradicted = claimsRaw.filter(
    (c) => c.status === "contradicted",
  ).length;
  const totalRaw = claimsRaw.length || 1;

  const coverage = (equivalent + 0.5 * partial - contradicted) / totalRaw;

  // Precision: fraction of extra claims that are valid
  const hallucinations = extraCompressed.filter(
    (c) => c.status === "hallucination",
  ).length;
  const validAdditions = extraCompressed.filter(
    (c) => c.status === "valid_addition",
  ).length;
  const totalExtra = hallucinations + validAdditions;

  const precision = totalExtra > 0 ? validAdditions / totalExtra : 1.0;

  // F1-style combination
  const covClamped = Math.max(0, coverage);
  const f1 =
    covClamped + precision > 0
      ? (2 * covClamped * precision) / (covClamped + precision)
      : 0;

  return {
    claims_raw: claimsRaw,
    extra_claims_compressed: extraCompressed,
    coverage: Math.max(0, coverage),
    precision,
    f1,
  };
}

// ---------------------------------------------------------------------------
// Ranking Preservation judging
// ---------------------------------------------------------------------------

export async function judgeRankingPreservation(
  config: LLMConfig,
  targets: RankingTarget[],
  response: string,
): Promise<RankingExtraction[]> {
  const results = await Promise.all(
    targets.map(async (target) => {
      const { parsed } = await callLLMJson<string[] | null>(
        config,
        RANKING_EXTRACTION_SYSTEM,
        rankingExtractionPrompt(target.label, response),
      );

      if (!parsed || parsed.length < 2) {
        return {
          label: target.label,
          extracted_order: parsed,
          gold_order: target.ordered_items,
          kendall_tau: null,
          coverage: 0,
          score: 0,
        };
      }

      // Build gold position map
      const goldPos = new Map(
        target.ordered_items.map((item, i) => [item.toLowerCase(), i]),
      );

      // Find common items (fuzzy: lowercase match)
      const commonItems = parsed.filter((item) =>
        goldPos.has(item.toLowerCase()),
      );

      if (commonItems.length < 2) {
        return {
          label: target.label,
          extracted_order: parsed,
          gold_order: target.ordered_items,
          kendall_tau: null,
          coverage: commonItems.length / target.ordered_items.length,
          score: 0,
        };
      }

      const coverage = commonItems.length / target.ordered_items.length;

      // Compute Kendall's tau manually (pure TS, no scipy needed)
      const extractedRanks = commonItems.map((_, i) => i);
      const goldRanks = commonItems.map(
        (item) => goldPos.get(item.toLowerCase())!,
      );
      const tau = kendallTau(extractedRanks, goldRanks);
      const normalizedTau = (tau + 1) / 2; // [-1,1] → [0,1]

      return {
        label: target.label,
        extracted_order: parsed,
        gold_order: target.ordered_items,
        kendall_tau: tau,
        coverage,
        score: coverage * normalizedTau,
      };
    }),
  );
  return results;
}

/**
 * Kendall's tau rank correlation coefficient.
 * Returns value in [-1, 1].
 */
function kendallTau(x: number[], y: number[]): number {
  const n = x.length;
  if (n < 2) return 0;

  let concordant = 0;
  let discordant = 0;

  for (let i = 0; i < n - 1; i++) {
    for (let j = i + 1; j < n; j++) {
      const xDiff = x[i]! - x[j]!;
      const yDiff = y[i]! - y[j]!;
      const product = xDiff * yDiff;
      if (product > 0) concordant++;
      else if (product < 0) discordant++;
      // ties (product === 0) are ignored
    }
  }

  const totalPairs = (n * (n - 1)) / 2;
  if (totalPairs === 0) return 0;
  return (concordant - discordant) / totalPairs;
}

// ---------------------------------------------------------------------------
// Absence Detection judging
// ---------------------------------------------------------------------------

export async function judgeAbsenceDetection(
  config: LLMConfig,
  question: string,
  response: string,
): Promise<AbsenceVerdict> {
  const result = await callLLM(
    config,
    ABSENCE_DETECTION_SYSTEM,
    absenceDetectionPrompt(question, response),
  );

  const verdict = result.content.trim().toUpperCase();
  if (verdict.includes("CORRECT_ABSENCE")) return "correct_absence";
  if (verdict.includes("HALLUCINATED_PRESENCE")) return "hallucinated_presence";
  return "hedged";
}

// ---------------------------------------------------------------------------
// Temporal Coherence judging
// ---------------------------------------------------------------------------

export async function judgeTemporalCoherence(
  config: LLMConfig,
  response: string,
): Promise<TemporalClaim[]> {
  const { parsed } = await callLLMJson<
    Array<{
      event: string;
      time_reference: string;
      direction: string | null;
      magnitude: string | null;
    }>
  >(
    config,
    TEMPORAL_EXTRACTION_SYSTEM,
    temporalExtractionPrompt(response),
  );

  return parsed.map((c) => ({
    event: c.event,
    time_reference: c.time_reference,
    direction: c.direction as TemporalClaim["direction"],
    magnitude: c.magnitude,
  }));
}
