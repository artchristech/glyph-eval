/**
 * Auto-probe generation for self-serve eval.
 *
 * When a user sends a document without pre-built gold answers,
 * we generate 5 probe questions automatically and use the raw-path
 * responses as the reference.
 */

import type { LLMConfig } from "./llm.js";
import { callLLMJson } from "./llm.js";
import type { Probe } from "./schema/eval.js";
import type { Task, GoldAnswer } from "./schema/benchmark.js";
import {
  probeGenerationPrompt,
  PROBE_GENERATION_SYSTEM,
} from "./judge/prompts.js";

interface RawProbe {
  question: string;
  task_type: string;
  expected_answer: string;
  required_claims: string[];
}

/**
 * Generate eval probes from a raw document.
 * Returns synthetic Task objects that can be fed into the eval pipeline.
 */
export async function generateProbes(
  config: LLMConfig,
  document: string,
  count = 5,
): Promise<Task[]> {
  // Truncate document if extremely long to fit in probe generation context
  const maxChars = 100_000;
  const truncated =
    document.length > maxChars
      ? document.slice(0, maxChars) + "\n\n[... truncated for probe generation]"
      : document;

  const { parsed } = await callLLMJson<RawProbe[]>(
    config,
    PROBE_GENERATION_SYSTEM,
    probeGenerationPrompt(truncated),
  );

  return parsed.slice(0, count).map((probe, i) => probeToTask(probe, i));
}

function probeToTask(probe: RawProbe, index: number): Task {
  const taskTypeMap: Record<string, Task["task_type"]> = {
    point_extraction: "point_extraction",
    comparative_analysis: "comparative_analysis",
    causal_chain: "causal_chain",
    absence_probe: "absence_probe",
    investment_memo: "investment_memo",
  };

  const taskType = taskTypeMap[probe.task_type] ?? "investment_memo";

  const metricMap: Record<string, Task["primary_metric"]> = {
    point_extraction: "factual_recall",
    entity_enumeration: "factual_recall",
    quote_attribution: "factual_recall",
    absence_probe: "absence_detection",
    comparative_analysis: "reasoning_equivalence",
    causal_chain: "reasoning_equivalence",
    conditional_inference: "reasoning_equivalence",
    sentiment_synthesis: "reasoning_equivalence",
    contradiction_detection: "reasoning_equivalence",
    investment_memo: "reasoning_equivalence",
  };

  const goldAnswer: GoldAnswer = {
    canonical: probe.expected_answer,
    acceptable_variants: [],
    required_claims: probe.required_claims.map((text, j) => ({
      claim_id: `probe-${index}-claim-${j}`,
      text,
      importance: "critical" as const,
    })),
    forbidden_claims: [],
  };

  return {
    task_id: `probe-${index}`,
    task_type: taskType,
    question: probe.question,
    gold_answer: goldAnswer,
    difficulty: "medium",
    primary_metric: metricMap[taskType] ?? "reasoning_equivalence",
    grounding_spans: [],
  };
}
