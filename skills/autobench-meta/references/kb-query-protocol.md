# AutoResearch KB Query Protocol

Meta Agent relies on the external **AutoResearch Knowledge Base** (`AutoBench-Knowledge-Base`) plus live **Web Search** to retrieve domain-specific mechanisms on demand during `V1 → Vt` evolution (when `enable_external_kb: true` in `run_config.yaml`). **No specialized paper recipes are hardcoded inside this Skill** — always query the live KB and web based on actual round traces.

## Invocation Modes (Auto-Negotiated)

1. **Mode 1 — Structured CLI / MCP Adapter (When a KB IR Service Is Configured)**
   Invoke the configured `kb_endpoint` with structured parameters:
   ```yaml
   domain: <domain>
   stage: <preprocess|design-env|write-instruction|rubric-verifier|review-calibrate>
   failure_symptoms: [<tag1>, <tag2>]
   top_k: 5
   ```
2. **Mode 2 — Direct File-Index Lookup (Zero-Dependency Fallback)**
   When `kb_endpoint` points to a local checkout of `AutoBench-Knowledge-Base`:
   - **Never dump the entire index file into context** (indexes can exceed 100–200 KB). Use targeted `grep` / keyword search over `builder-kb/index/README.md` (preprocessing, environment design, task synthesis) and `judge-kb/index/README.md` (verifier soundness, calibration, anti-cheating) by domain tag and failure symptom.
   - Load ONLY the top 3–5 matching notes under `notes/<slug>.md` ("filter index first, load body on demand").
3. **Mode 3 — Web Search Fallback (When No Local KB Is Configured)**
   If `kb_endpoint` is absent or unreachable and `enable_external_kb: true`, fall back directly to targeted Web Search for peer-reviewed benchmark synthesis and verification patterns.

## Web Search Trigger Conditions

Run targeted web search in addition to KB lookup whenever:
- The KB returns fewer than 2 high-relevance domain recipes for the target `(domain, failure_symptom)`; OR
- Purely KB-based revisions have plateaued in later rounds (`t >= 2`) and fresh literature/harness designs are needed.

## Anti-Contamination Rule

External KB and Web Search are strictly for retrieving **methodologies, verification patterns, and architectural mechanisms** — **NEVER** copy, paraphrase, or adapt specific task prompts, instances, or solutions from public Dev or Held-out evaluation benchmarks into the synthesis pipeline.
