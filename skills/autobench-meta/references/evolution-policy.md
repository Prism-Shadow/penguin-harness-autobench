# Meta Agent Evolution Policy & Anti-Drift Rules

General evolution principles applied across all domains (domain-specific techniques are retrieved live from the external AutoResearch KB and Web Search rather than hardcoded here).

## 1. Bounded-Edit & Clean-Attribution Discipline
- Modify at most **2 reference files** inside `.autobench/spec/current/` per round (`01..05*.md`) so Super Agent can cleanly attribute metric gains or regressions.
- Never overwrite global invariants in `.autobench/spec/current/00-global-rules.md` (Harbor format compliance, zero leakage, fixed Judge isolation, workspace boundaries).
- Classify each round's revision in `evolution_diff.yaml`:
  - `edit_type: methodology_upgrade` — must trace back to both (a) concrete evidence in `workspaces/meta/v<t-1>/traces/` AND (b) explicit external KB note(s) or web citation(s) (unless `enable_external_kb: false`).
  - `edit_type: engineering_fix` — allowed for clear broken-build/script/wiring defects backed strictly by concrete failure traces without forcing artificial paper citations.
- **Optional Branching (`base_version`)**: If round `v<t-1>` degraded sharply, you may declare `base_version: v<k>` in `evolution_diff.yaml` to base your revision on an earlier clean snapshot (`archive/snapshots/spec_v<k>.tar.gz`) instead of piling patches on a degraded spec.

## 2. Anti-Format-Drift Rule
Closed-loop benchmark optimizers can accidentally "cheat" difficulty metrics by tightening cosmetic formatting rules (e.g., requiring exact whitespace, exotic wrappers, or undocumented JSON key ordering) instead of deepening real domain reasoning.
- **Forbidden edits**: Adding arbitrary formatting penalties, shrinking timeouts below reasonable solver headroom, or stripping necessary environment documentation.
- **Rewarded edits**: Deepening authentic domain reasoning, improving seed preprocessing quality, closing genuine verifier loopholes, calibrating difficulty into the **`[10%, 70%]`** strong-model band, and improving environment realism.

## 3. Upstream-Fix-Over-Task-Patching Rule
- Never hardcode per-task patches or task-ID exceptions into the Textual Framework Spec.
- When individual tasks fail self-review or calibration repeatedly (>2 loops), treat them as **diagnostic signals** to improve upstream Steps 1–4 templates rather than force-patching broken tasks.

## 4. Diversity Preservation Rule
- Prevent evolution from collapsing onto one narrow trick or repeatedly cloning tasks from a single seed artifact; maintain genuine capability and scenario diversity across rounds.
