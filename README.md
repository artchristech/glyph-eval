# glyph-eval

Open-source reasoning fidelity evaluation framework for compressed documents.

Six-metric harness that measures whether a compressed document preserves the reasoning of the original — not whether it *looks* similar, but whether an LLM reading the digest reaches the same conclusions as one reading the raw text.

Use it to audit any compression tool (including [GLYPH](https://glyphapi.dev)) on your own data.

## Install

```bash
npm install glyph-eval
```

## Quick start

```bash
# Compare a raw document against its compressed version
npx glyph-eval compare \
  --raw ./earnings.txt \
  --compressed ./earnings-digest.txt
```

Or programmatically:

```ts
import { evaluate } from "glyph-eval";

const report = await evaluate({
  raw: rawDocument,
  compressed: digest,
});

console.log(report.composite);        // 0..1 fidelity score
console.log(report.claims_matched);   // facts preserved exactly
console.log(report.hallucinations);   // claims in digest absent from raw
```

## The six metrics

| Metric | What it catches |
|---|---|
| **Coverage** | Claims in the raw that are missing from the digest |
| **Precision** | Claims in the digest that aren't in the raw (hallucinations) |
| **Numerical fidelity** | Drift in numbers, dates, percentages |
| **Causal preservation** | Whether cause→effect chains survive compression |
| **Forward-looking preservation** | Whether guidance, predictions, commitments survive |
| **Reasoning equivalence** | Whether the compressed version supports the same conclusions |

## Why

Compression benchmarks usually measure token count. That doesn't tell you whether your agent will make the same decision reading the digest. `glyph-eval` measures the only thing that matters for downstream reasoning: does the compressed version preserve the information the downstream LLM will actually use?

## Relation to the GLYPH API

`glyph-eval` is the open-source scoring logic that powers the free `/v1/eval/compare` endpoint on [glyphapi.dev](https://glyphapi.dev). Running it locally gives the same scores, on your own data, with no rate limits.

## License

MIT
