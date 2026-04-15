#!/usr/bin/env node

/**
 * glyph-eval CLI
 *
 * Usage:
 *   glyph-eval run --raw transcript.txt --compressed digest.txt [options]
 *
 * Options:
 *   --raw <file>           Path to the raw source document
 *   --compressed <file>    Path to the compressed digest
 *   --reasoning-model <m>  Model for reasoning (default: claude-sonnet-4-20250514)
 *   --judge-model <m>      Model for judging (default: gpt-4.1)
 *   --provider <p>         Provider for reasoning model: anthropic|openai (default: anthropic)
 *   --judge-provider <p>   Provider for judge model: anthropic|openai (default: openai)
 *   --output <format>      Output format: cli|json|html (default: cli)
 *   --output-file <file>   Write report to file instead of stdout
 *   --seed <n>             Random seed for reproducibility (default: 42)
 */

import { readFileSync, writeFileSync } from "node:fs";
import { evalDocuments, type EvalConfig } from "./harness.js";
import { toCli, toJson, toHtml } from "./report/card.js";
import type { LLMConfig } from "./llm.js";

type Provider = "anthropic" | "openai" | "groq" | "cerebras";

interface CliArgs {
  command: string;
  raw?: string;
  compressed?: string;
  reasoningModel: string;
  judgeModel: string;
  provider: Provider;
  judgeProvider: Provider;
  output: "cli" | "json" | "html";
  outputFile?: string;
  seed: number;
}

function parseArgs(argv: string[]): CliArgs {
  const args: CliArgs = {
    command: argv[0] ?? "help",
    reasoningModel: "llama-3.3-70b-versatile",
    judgeModel: "llama-3.3-70b-versatile",
    provider: "groq",
    judgeProvider: "groq",
    output: "cli",
    seed: 42,
  };

  for (let i = 1; i < argv.length; i++) {
    const arg = argv[i];
    const next = argv[i + 1];
    switch (arg) {
      case "--raw":
        args.raw = next;
        i++;
        break;
      case "--compressed":
        args.compressed = next;
        i++;
        break;
      case "--reasoning-model":
        args.reasoningModel = next!;
        i++;
        break;
      case "--judge-model":
        args.judgeModel = next!;
        i++;
        break;
      case "--provider":
        args.provider = next as Provider;
        i++;
        break;
      case "--judge-provider":
        args.judgeProvider = next as Provider;
        i++;
        break;
      case "--output":
        args.output = next as "cli" | "json" | "html";
        i++;
        break;
      case "--output-file":
        args.outputFile = next;
        i++;
        break;
      case "--seed":
        args.seed = parseInt(next!, 10);
        i++;
        break;
    }
  }

  return args;
}

function printUsage(): void {
  console.log(`
glyph-eval — Reasoning fidelity evaluation for compressed AI intelligence

Usage:
  glyph-eval run --raw <file> --compressed <file> [options]

Commands:
  run       Evaluate a compressed document against its raw source

Options:
  --raw <file>             Raw source document
  --compressed <file>      Compressed digest
  --reasoning-model <m>    Model for reasoning (default: claude-sonnet-4-20250514)
  --judge-model <m>        Model for judging (default: gpt-4.1)
  --provider <p>           Reasoning model provider: anthropic|openai (default: anthropic)
  --judge-provider <p>     Judge model provider: anthropic|openai (default: openai)
  --output <format>        Output: cli|json|html (default: cli)
  --output-file <file>     Write report to file
  --seed <n>               Random seed (default: 42)

Environment:
  ANTHROPIC_API_KEY        Required for Anthropic models
  OPENAI_API_KEY           Required for OpenAI models

Examples:
  glyph-eval run --raw earnings.txt --compressed digest.txt
  glyph-eval run --raw doc.txt --compressed summary.txt --output html --output-file report.html
`);
}

async function main(): Promise<void> {
  const argv = process.argv.slice(2);
  const args = parseArgs(argv);

  if (args.command === "help" || argv.includes("--help") || argv.includes("-h")) {
    printUsage();
    process.exit(0);
  }

  if (args.command !== "run") {
    console.error(`Unknown command: ${args.command}`);
    printUsage();
    process.exit(1);
  }

  if (!args.raw || !args.compressed) {
    console.error("Error: --raw and --compressed are required");
    printUsage();
    process.exit(1);
  }

  // Read input files
  const rawText = readFileSync(args.raw, "utf-8");
  const compressedText = readFileSync(args.compressed, "utf-8");

  // Build config
  const reasoningModel: LLMConfig = {
    provider: args.provider,
    model: args.reasoningModel,
    temperature: 0,
  };

  const judgeModel: LLMConfig = {
    provider: args.judgeProvider,
    model: args.judgeModel,
    temperature: 0,
  };

  const config: EvalConfig = {
    reasoningModel,
    judgeModel,
    seed: args.seed,
    onProgress: (msg, pct) => {
      if (args.output === "cli") {
        process.stderr.write(`\r  ${msg} ${(pct * 100).toFixed(0)}%`);
      }
    },
  };

  // Run eval
  if (args.output === "cli") {
    process.stderr.write("\n  Starting eval...\n");
  }

  const report = await evalDocuments(rawText, compressedText, config);

  if (args.output === "cli") {
    process.stderr.write("\r" + " ".repeat(60) + "\r");
  }

  // Format output
  let output: string;
  switch (args.output) {
    case "json":
      output = toJson(report);
      break;
    case "html":
      output = toHtml(report);
      break;
    default:
      output = toCli(report);
  }

  // Write output
  if (args.outputFile) {
    writeFileSync(args.outputFile, output, "utf-8");
    console.log(`Report written to ${args.outputFile}`);
  } else {
    console.log(output);
  }
}

main().catch((err) => {
  console.error("Error:", err instanceof Error ? err.message : err);
  process.exit(1);
});
