/**
 * LLM client abstraction.
 *
 * Supports Anthropic and OpenAI. The eval harness uses this to call
 * reasoning models and judge models interchangeably.
 */

import Anthropic from "@anthropic-ai/sdk";
import OpenAI from "openai";

export interface LLMConfig {
  provider: "anthropic" | "openai" | "groq" | "cerebras";
  model: string;
  temperature?: number;
  max_tokens?: number;
}

export interface LLMResponse {
  content: string;
  input_tokens: number;
  output_tokens: number;
  model: string;
}

const PROVIDER_BASE_URLS: Record<string, string> = {
  groq: "https://api.groq.com/openai/v1",
  cerebras: "https://api.cerebras.ai/v1",
};

const PROVIDER_API_KEY_ENV: Record<string, string> = {
  groq: "GROQ_API_KEY",
  cerebras: "CEREBRAS_API_KEY",
};

export async function callLLM(
  config: LLMConfig,
  system: string,
  prompt: string,
): Promise<LLMResponse> {
  if (config.provider === "anthropic") {
    return callAnthropic(config, system, prompt);
  }
  return callOpenAICompat(config, system, prompt);
}

async function callAnthropic(
  config: LLMConfig,
  system: string,
  prompt: string,
): Promise<LLMResponse> {
  const client = new Anthropic();
  const response = await client.messages.create({
    model: config.model,
    max_tokens: config.max_tokens ?? 4096,
    temperature: config.temperature ?? 0,
    system,
    messages: [{ role: "user", content: prompt }],
  });

  const textBlock = response.content.find((b) => b.type === "text");

  return {
    content: textBlock?.text ?? "",
    input_tokens: response.usage.input_tokens,
    output_tokens: response.usage.output_tokens,
    model: response.model,
  };
}

async function callOpenAICompat(
  config: LLMConfig,
  system: string,
  prompt: string,
): Promise<LLMResponse> {
  const baseURL = PROVIDER_BASE_URLS[config.provider];
  const apiKeyEnv = PROVIDER_API_KEY_ENV[config.provider];
  const apiKey = apiKeyEnv ? process.env[apiKeyEnv] : undefined;

  const client = new OpenAI({
    ...(baseURL ? { baseURL } : {}),
    ...(apiKey ? { apiKey } : {}),
  });
  const response = await client.chat.completions.create({
    model: config.model,
    max_tokens: config.max_tokens ?? 4096,
    temperature: config.temperature ?? 0,
    messages: [
      { role: "system", content: system },
      { role: "user", content: prompt },
    ],
  });

  const choice = response.choices[0];

  return {
    content: choice?.message?.content ?? "",
    input_tokens: response.usage?.prompt_tokens ?? 0,
    output_tokens: response.usage?.completion_tokens ?? 0,
    model: response.model,
  };
}

/**
 * Call LLM and parse the response as JSON.
 * Handles markdown code fences, leading/trailing text, and other wrappers.
 */
export async function callLLMJson<T>(
  config: LLMConfig,
  system: string,
  prompt: string,
  retries = 2,
): Promise<{ parsed: T; raw: LLMResponse }> {
  let lastError: unknown;
  for (let attempt = 0; attempt <= retries; attempt++) {
    const raw = await callLLM(config, system, prompt);
    try {
      const text = extractJson(raw.content);
      const parsed = JSON.parse(text) as T;
      return { parsed, raw };
    } catch (err) {
      lastError = err;
      try {
        const repaired = repairJson(extractJson(raw.content));
        const parsed = JSON.parse(repaired) as T;
        return { parsed, raw };
      } catch {
        if (attempt < retries) continue;
      }
    }
  }
  throw lastError;
}

function extractJson(content: string): string {
  let text = content.trim();

  const fenceMatch = text.match(/```(?:json)?\s*\n([\s\S]*?)```/);
  if (fenceMatch) {
    text = fenceMatch[1]!.trim();
  }

  if (!text.startsWith("{") && !text.startsWith("[")) {
    const firstBrace = text.indexOf("{");
    const firstBracket = text.indexOf("[");
    let start = -1;
    if (firstBrace >= 0 && firstBracket >= 0) {
      start = Math.min(firstBrace, firstBracket);
    } else {
      start = Math.max(firstBrace, firstBracket);
    }
    if (start >= 0) {
      const isObject = text[start] === "{";
      const closer = isObject ? "}" : "]";
      const end = text.lastIndexOf(closer);
      if (end > start) {
        text = text.slice(start, end + 1);
      }
    }
  }

  return text;
}

function repairJson(text: string): string {
  let s = text;
  s = s.replace(/,\s*([}\]])/g, "$1");
  const opens = (s.match(/[{[]/g) || []).length;
  const closes = (s.match(/[}\]]/g) || []).length;
  if (opens > closes) {
    const lastComplete = Math.max(s.lastIndexOf("},"), s.lastIndexOf("}]"));
    if (lastComplete > 0) {
      s = s.slice(0, lastComplete + 1);
    }
    const openStack: string[] = [];
    for (const ch of s) {
      if (ch === "{") openStack.push("}");
      else if (ch === "[") openStack.push("]");
      else if (ch === "}" || ch === "]") openStack.pop();
    }
    while (openStack.length > 0) {
      s += openStack.pop();
    }
  }
  return s;
}

/**
 * Run multiple LLM calls in parallel.
 */
export async function callLLMParallel(
  calls: Array<{ config: LLMConfig; system: string; prompt: string }>,
): Promise<LLMResponse[]> {
  return Promise.all(
    calls.map(({ config, system, prompt }) => callLLM(config, system, prompt)),
  );
}
