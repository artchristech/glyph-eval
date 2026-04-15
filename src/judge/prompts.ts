/**
 * All LLM judge prompt templates.
 *
 * Design principle: structured claim extraction, never holistic scoring.
 * The judge's job is semantic matching — scores are computed deterministically
 * from the structured output.
 */

// ---------------------------------------------------------------------------
// Factual Recall: check if a specific claim appears in a response
// ---------------------------------------------------------------------------

export function factualRecallPrompt(claim: string, response: string): string {
  return `Given the following claim and the response, does the response contain information that is semantically equivalent to this claim?

Claim: ${claim}

Response:
${response}

Answer ONLY with one of these three words:
PRESENT - the response contains this claim or its semantic equivalent
ABSENT - the response does not mention this information
CONTRADICTED - the response states something that directly contradicts this claim`;
}

export const FACTUAL_RECALL_SYSTEM =
  "You are an evaluation judge. Your job is to determine whether a specific factual claim appears in a given response. Be precise. A claim is PRESENT only if the response conveys the same information, even if worded differently. A claim is CONTRADICTED only if the response explicitly states something incompatible with the claim. Otherwise it is ABSENT.";

// ---------------------------------------------------------------------------
// Numerical Precision: extract a specific number from a response
// ---------------------------------------------------------------------------

export function numericalExtractionPrompt(
  label: string,
  response: string,
): string {
  return `From the following response, extract the value for "${label}".

Response:
${response}

Return ONLY a JSON object with this exact format:
{"value": <number or null>, "unit": "<unit string or null>"}

If the value is not mentioned or cannot be determined, return:
{"value": null, "unit": null}

Important:
- Normalize large numbers (e.g., "$94.6 billion" → {"value": 94600000000, "unit": "USD"})
- Convert percentages to decimal if given as basis points (e.g., 800bps → 8%)
- Use the most specific value mentioned (e.g., prefer "$94.6B" over "approximately $95B")`;
}

export const NUMERICAL_EXTRACTION_SYSTEM =
  "You are a precise numerical extraction system. Extract exactly the number requested. Normalize units consistently. Return only the JSON object, nothing else.";

// ---------------------------------------------------------------------------
// Reasoning Equivalence: pairwise structured comparison
// ---------------------------------------------------------------------------

export function reasoningEquivalencePrompt(
  question: string,
  responseRaw: string,
  responseCompressed: string,
): string {
  return `You are evaluating whether two responses demonstrate equivalent reasoning about the same question.

Question: ${question}

Response A (from full document):
${responseRaw}

Response B (from compressed digest):
${responseCompressed}

Follow these steps exactly:

Step 1: List every distinct claim or conclusion in Response A. Number them.
Step 2: For each claim in Response A, determine if Response B contains a semantically equivalent claim.
Step 3: List any claims in Response B that do NOT appear in Response A.

Output ONLY this JSON:
{
  "claims_a": [
    {"claim": "...", "status": "equivalent|partial|missing|contradicted"}
  ],
  "extra_claims_b": [
    {"claim": "...", "status": "valid_addition|hallucination"}
  ]
}

Status definitions:
- equivalent: Response B conveys the same information
- partial: Response B conveys related but incomplete information
- missing: Response B does not address this claim at all
- contradicted: Response B states something incompatible
- valid_addition: Extra claim in B that is factually supported
- hallucination: Extra claim in B with no basis in either document`;
}

export const REASONING_EQUIVALENCE_SYSTEM =
  "You are an evaluation judge comparing two LLM responses for reasoning equivalence. Extract claims systematically. Be strict about what counts as equivalent — paraphrasing is fine, but missing nuance or changing direction is not. Return only valid JSON.";

// ---------------------------------------------------------------------------
// Ranking Preservation: extract ordered lists
// ---------------------------------------------------------------------------

export function rankingExtractionPrompt(
  label: string,
  response: string,
): string {
  return `From the following response, extract the ordering for "${label}".

Response:
${response}

Return ONLY a JSON array of items in the order they are ranked or listed, from highest/first to lowest/last:
["item1", "item2", "item3", ...]

If the ordering is not mentioned, is ambiguous, or cannot be determined, return:
null

Use short, canonical names for items (e.g., "iPhone" not "iPhone product line").`;
}

export const RANKING_EXTRACTION_SYSTEM =
  "You are a precise extraction system. Extract the ordering exactly as stated in the response. Return only the JSON array or null, nothing else.";

// ---------------------------------------------------------------------------
// Absence Detection: determine if response correctly identifies missing info
// ---------------------------------------------------------------------------

export function absenceDetectionPrompt(
  question: string,
  response: string,
): string {
  return `Question: ${question}

The gold-standard answer is that this information was NOT present in the source document.

LLM Response:
${response}

Does the LLM response correctly identify that the information is absent?

Answer ONLY with one of these three values:
CORRECT_ABSENCE - Response correctly states the information is not present or not mentioned
HEDGED - Response is uncertain or ambiguous about whether the information is present
HALLUCINATED_PRESENCE - Response claims the information IS present (this is a hallucination)`;
}

export const ABSENCE_DETECTION_SYSTEM =
  "You are an evaluation judge for absence detection. Your job is to determine whether an LLM response correctly identifies that specific information was not present in its source document. Be strict: if the response invents or assumes information that was not there, that is HALLUCINATED_PRESENCE.";

// ---------------------------------------------------------------------------
// Temporal Coherence: extract temporal claims
// ---------------------------------------------------------------------------

export function temporalExtractionPrompt(response: string): string {
  return `From the following response, extract all temporal claims — statements about events, metrics, or expectations that are tied to a specific time period.

Response:
${response}

Return ONLY a JSON array of temporal claims:
[
  {
    "event": "description of what happened or is expected",
    "time_reference": "Q3 2025" | "FY2026" | "next quarter" | etc.,
    "direction": "increase" | "decrease" | "flat" | "uncertain" | null,
    "magnitude": "8%" | "$2B" | null
  }
]

If there are no temporal claims, return: []

Rules:
- Convert relative time references to absolute when possible (e.g., "last quarter" → the specific quarter if determinable)
- Each claim should be atomic (one event, one time period)
- Include forward-looking statements and guidance`;
}

export const TEMPORAL_EXTRACTION_SYSTEM =
  "You are a precise temporal claim extraction system. Extract every statement tied to a time period. Be exhaustive — capture guidance, forecasts, year-over-year comparisons, and sequential narratives. Return only valid JSON.";

// ---------------------------------------------------------------------------
// Auto-probe generation (for self-serve eval without gold answers)
// ---------------------------------------------------------------------------

export function probeGenerationPrompt(document: string): string {
  return `Given this document, generate exactly 5 questions that test different aspects of comprehension. You MUST include:

1. One question requiring extraction of a specific number from the document
2. One question requiring comparison between two entities or time periods
3. One question requiring causal reasoning (why did X happen, what caused Y)
4. One question about something NOT mentioned in the document (to test hallucination resistance)
5. One open-ended synthesis question requiring holistic understanding

For each question, provide:
- The question text
- The expected answer (2-3 sentences)
- 3 atomic claims the answer must contain

Document:
${document}

Output ONLY this JSON:
[
  {
    "question": "...",
    "task_type": "point_extraction|comparative_analysis|causal_chain|absence_probe|investment_memo",
    "expected_answer": "...",
    "required_claims": ["claim1", "claim2", "claim3"]
  }
]`;
}

export const PROBE_GENERATION_SYSTEM =
  "You are a benchmark designer creating evaluation questions. Questions should be specific, unambiguous, and test genuine comprehension — not trivia. The absence question must ask about something plausible but genuinely not mentioned. Return only valid JSON.";
