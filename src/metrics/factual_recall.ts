/**
 * Factual Recall (FR) — weight: 0.20
 *
 * Measures whether specific facts from the source survive compression
 * and are retrievable by an LLM reasoning over the digest.
 *
 * Score = (present - 0.5 * contradicted) / total_claims
 */

import type { LLMConfig } from "../llm.js";
import type { Claim } from "../schema/benchmark.js";
import type { ClaimVerdict } from "../schema/eval.js";
import { judgeFactualRecall } from "../judge/structured_comparison.js";

export interface FactualRecallResult {
  score: number;
  verdicts: ClaimVerdict[];
  present: number;
  absent: number;
  contradicted: number;
  total: number;
}

export async function scoreFactualRecall(
  judgeConfig: LLMConfig,
  requiredClaims: Claim[],
  response: string,
): Promise<FactualRecallResult> {
  const verdicts = await judgeFactualRecall(
    judgeConfig,
    requiredClaims.map((c) => ({ claim_id: c.claim_id, text: c.text })),
    response,
  );

  const present = verdicts.filter((v) => v.status === "present").length;
  const absent = verdicts.filter((v) => v.status === "absent").length;
  const contradicted = verdicts.filter(
    (v) => v.status === "contradicted",
  ).length;
  const total = verdicts.length || 1;

  const score = Math.max(0, (present - 0.5 * contradicted) / total);

  return { score, verdicts, present, absent, contradicted, total };
}
