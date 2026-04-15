/**
 * Report card generator — JSON and shareable HTML output.
 */

import type { EvalReport, MetricScore } from "../schema/eval.js";
import type { MetricType } from "../schema/benchmark.js";

// ---------------------------------------------------------------------------
// JSON report (just serialize the EvalReport — it's already well-structured)
// ---------------------------------------------------------------------------

export function toJson(report: EvalReport): string {
  return JSON.stringify(report, null, 2);
}

// ---------------------------------------------------------------------------
// CLI output (terminal-friendly)
// ---------------------------------------------------------------------------

export function toCli(report: EvalReport): string {
  const lines: string[] = [];
  const h = report.headline;

  lines.push("");
  lines.push("╔══════════════════════════════════════════════════════════╗");
  lines.push("║                  GLYPH EVAL REPORT                     ║");
  lines.push("╠══════════════════════════════════════════════════════════╣");
  lines.push(
    `║  Composite Fidelity:  ${fmtScore(h.composite_fidelity)}${h.pass ? "  ✓ PASS" : "  ✗ FAIL"}${pad(38 - fmtScore(h.composite_fidelity).length - (h.pass ? 8 : 8))}║`,
  );
  lines.push(
    `║  Token Reduction:     ${h.token_reduction_pct.toFixed(1)}%${pad(35 - h.token_reduction_pct.toFixed(1).length)}║`,
  );
  lines.push(
    `║  Tasks Evaluated:     ${h.tasks_evaluated}${pad(36 - String(h.tasks_evaluated).length)}║`,
  );
  lines.push("╠══════════════════════════════════════════════════════════╣");
  lines.push("║  METRIC                    SCORE   WEIGHT   CONTRIB    ║");
  lines.push("║  ─────────────────────────────────────────────────────  ║");

  const metricOrder: MetricType[] = [
    "reasoning_equivalence",
    "factual_recall",
    "numerical_precision",
    "absence_detection",
    "ranking_preservation",
    "temporal_coherence",
  ];

  for (const m of metricOrder) {
    const ms = report.metrics[m];
    const name = formatMetricName(m);
    const ci = ms.ci_95
      ? ` [${ms.ci_95[0].toFixed(2)}, ${ms.ci_95[1].toFixed(2)}]`
      : "";
    lines.push(
      `║  ${name.padEnd(25)} ${fmtScore(ms.score)}   ${(ms.weight * 100).toFixed(0).padStart(3)}%     ${fmtScore(ms.weighted_contribution)}${pad(4)}║`,
    );
    if (ci) {
      lines.push(`║  ${pad(25)} ${ci}${pad(33 - ci.length)}║`);
    }
  }

  lines.push("╠══════════════════════════════════════════════════════════╣");
  lines.push("║  COMPRESSION                                           ║");
  lines.push(
    `║  Raw tokens:    ${report.compression.mean_raw_tokens.toLocaleString()}${pad(41 - report.compression.mean_raw_tokens.toLocaleString().length)}║`,
  );
  lines.push(
    `║  Digest tokens: ${report.compression.mean_digest_tokens.toLocaleString()}${pad(41 - report.compression.mean_digest_tokens.toLocaleString().length)}║`,
  );
  lines.push(
    `║  Ratio:         ${report.compression.mean_compression_ratio}x${pad(40 - String(report.compression.mean_compression_ratio).length)}║`,
  );
  lines.push("╠══════════════════════════════════════════════════════════╣");
  lines.push("║  METHODOLOGY                                           ║");
  lines.push(
    `║  Reasoning:  ${report.methodology.reasoning_model}${pad(44 - report.methodology.reasoning_model.length)}║`,
  );
  lines.push(
    `║  Judge:      ${report.methodology.judge_models.join(", ")}${pad(44 - report.methodology.judge_models.join(", ").length)}║`,
  );
  lines.push(
    `║  Temp:       ${report.methodology.temperature}${pad(44 - String(report.methodology.temperature).length)}║`,
  );
  lines.push("╚══════════════════════════════════════════════════════════╝");
  lines.push("");

  // Per-task breakdown
  if (report.task_results.length > 0) {
    lines.push("Task Results:");
    lines.push("─".repeat(70));
    for (const t of report.task_results) {
      const icon =
        t.score >= 0.9 ? "●" : t.score >= 0.5 ? "◐" : "○";
      lines.push(
        `  ${icon} [${t.primary_metric.padEnd(24)}] ${fmtScore(t.score)}  ${t.question.slice(0, 50)}${t.question.length > 50 ? "..." : ""}`,
      );
    }
    lines.push("");
  }

  return lines.join("\n");
}

// ---------------------------------------------------------------------------
// HTML report card (shareable, self-contained)
// ---------------------------------------------------------------------------

export function toHtml(report: EvalReport): string {
  const h = report.headline;
  const passColor = h.pass ? "#22c55e" : "#ef4444";
  const passText = h.pass ? "PASS" : "FAIL";

  const metricRows = (
    Object.entries(report.metrics) as [MetricType, MetricScore][]
  )
    .sort((a, b) => b[1].weight - a[1].weight)
    .map(
      ([key, ms]) => `
      <tr>
        <td>${formatMetricName(key)}</td>
        <td><strong>${(ms.score * 100).toFixed(1)}%</strong></td>
        <td>${(ms.weight * 100).toFixed(0)}%</td>
        <td>${ms.ci_95 ? `[${(ms.ci_95[0] * 100).toFixed(1)}%, ${(ms.ci_95[1] * 100).toFixed(1)}%]` : "—"}</td>
        <td>${(ms.failure_rate * 100).toFixed(0)}%</td>
      </tr>`,
    )
    .join("\n");

  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>GLYPH Eval Report — ${(h.composite_fidelity * 100).toFixed(1)}% Fidelity</title>
<style>
  * { box-sizing: border-box; margin: 0; padding: 0; }
  body { font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', system-ui, sans-serif; background: #0a0a0a; color: #e5e5e5; padding: 2rem; max-width: 800px; margin: 0 auto; }
  .hero { text-align: center; padding: 3rem 0; }
  .hero h1 { font-size: 4rem; font-weight: 800; color: #fff; line-height: 1; }
  .hero .subtitle { font-size: 1.2rem; color: #a3a3a3; margin-top: 0.5rem; }
  .badge { display: inline-block; padding: 0.25rem 0.75rem; border-radius: 9999px; font-weight: 700; font-size: 0.875rem; color: #fff; background: ${passColor}; margin-top: 0.5rem; }
  .stats { display: grid; grid-template-columns: repeat(3, 1fr); gap: 1rem; margin: 2rem 0; }
  .stat { background: #171717; border-radius: 0.75rem; padding: 1.5rem; text-align: center; }
  .stat .value { font-size: 1.8rem; font-weight: 700; color: #fff; }
  .stat .label { font-size: 0.8rem; color: #737373; text-transform: uppercase; letter-spacing: 0.05em; margin-top: 0.25rem; }
  table { width: 100%; border-collapse: collapse; margin: 1.5rem 0; }
  th { text-align: left; padding: 0.75rem; color: #737373; font-size: 0.75rem; text-transform: uppercase; letter-spacing: 0.05em; border-bottom: 1px solid #262626; }
  td { padding: 0.75rem; border-bottom: 1px solid #1a1a1a; }
  h2 { font-size: 1.1rem; color: #a3a3a3; margin: 2rem 0 0.5rem; text-transform: uppercase; letter-spacing: 0.05em; }
  .methodology { font-size: 0.8rem; color: #525252; margin-top: 2rem; padding-top: 1rem; border-top: 1px solid #1a1a1a; }
  .brand { text-align: center; margin-top: 2rem; color: #404040; font-size: 0.75rem; }
</style>
</head>
<body>
<div class="hero">
  <h1>${(h.composite_fidelity * 100).toFixed(1)}%</h1>
  <div class="subtitle">Composite Fidelity Score</div>
  <div class="badge">${passText}</div>
</div>

<div class="stats">
  <div class="stat">
    <div class="value">${h.token_reduction_pct.toFixed(1)}%</div>
    <div class="label">Token Reduction</div>
  </div>
  <div class="stat">
    <div class="value">${h.tasks_evaluated}</div>
    <div class="label">Tasks Evaluated</div>
  </div>
  <div class="stat">
    <div class="value">${report.compression.mean_compression_ratio}x</div>
    <div class="label">Compression Ratio</div>
  </div>
</div>

<h2>Fidelity Metrics</h2>
<table>
  <thead>
    <tr><th>Metric</th><th>Score</th><th>Weight</th><th>95% CI</th><th>Fail Rate</th></tr>
  </thead>
  <tbody>
    ${metricRows}
  </tbody>
</table>

<h2>Compression</h2>
<table>
  <tbody>
    <tr><td>Raw tokens</td><td>${report.compression.mean_raw_tokens.toLocaleString()}</td></tr>
    <tr><td>Digest tokens</td><td>${report.compression.mean_digest_tokens.toLocaleString()}</td></tr>
    <tr><td>Ratio</td><td>${report.compression.mean_compression_ratio}x</td></tr>
  </tbody>
</table>

<div class="methodology">
  <strong>Methodology:</strong>
  Reasoning model: ${report.methodology.reasoning_model} |
  Judge: ${report.methodology.judge_models.join(", ")} (${report.methodology.judge_aggregation}) |
  Temperature: ${report.methodology.temperature} |
  Runs/task: ${report.methodology.runs_per_task} |
  CI: ${report.methodology.ci_method} (${report.methodology.ci_resamples.toLocaleString()} resamples)
</div>

<div class="brand">
  Generated by glyph-eval v${report.glyph_version} | ${report.timestamp}
</div>
</body>
</html>`;
}

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function fmtScore(n: number): string {
  return (n * 100).toFixed(1) + "%";
}

function pad(n: number): string {
  return " ".repeat(Math.max(0, n));
}

function formatMetricName(key: string): string {
  return key
    .split("_")
    .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
    .join(" ");
}
