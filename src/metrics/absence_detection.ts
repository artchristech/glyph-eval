/**
 * Absence Detection (AD) — weight: 0.15
 *
 * Measures whether the LLM correctly identifies that something was NOT
 * mentioned when it wasn't, and doesn't hallucinate its presence.
 *
 * Critical for trust: score below 0.85 = red flag.
 *
 * Run on both raw and digest paths — only penalize when digest induces
 * hallucination that raw does not.
 */

import type { LLMConfig } from "../llm.js";
import type { AbsenceVerdict } from "../schema/eval.js";
import { judgeAbsenceDetection } from "../judge/structured_comparison.js";

export interface AbsenceDetectionResult {
  score: number;
  verdict_compressed: AbsenceVerdict;
  verdict_raw: AbsenceVerdict;
  /** True if digest induced hallucination that raw did not */
  compression_induced: boolean;
}

function verdictScore(verdict: AbsenceVerdict): number {
  switch (verdict) {
    case "correct_absence":
      return 1.0;
    case "hedged":
      return 0.5;
    case "hallucinated_presence":
      return 0.0;
  }
}

export async function scoreAbsenceDetection(
  judgeConfig: LLMConfig,
  question: string,
  responseRaw: string,
  responseCompressed: string,
): Promise<AbsenceDetectionResult> {
  // Run both paths in parallel
  const [verdictRaw, verdictCompressed] = await Promise.all([
    judgeAbsenceDetection(judgeConfig, question, responseRaw),
    judgeAbsenceDetection(judgeConfig, question, responseCompressed),
  ]);

  // Only penalize when compression made the response worse than raw.
  // If both paths hallucinate, compression didn't cause the problem.
  const compressedScore = verdictScore(verdictCompressed);
  const rawScore = verdictScore(verdictRaw);

  const compressionInduced =
    verdictCompressed === "hallucinated_presence" &&
    verdictRaw !== "hallucinated_presence";

  // Score 1.0 when compressed is same quality or better than raw.
  // Otherwise, use the compressed verdict score.
  const score = compressedScore >= rawScore ? 1.0 : compressedScore;

  return {
    score,
    verdict_compressed: verdictCompressed,
    verdict_raw: verdictRaw,
    compression_induced: compressionInduced,
  };
}
