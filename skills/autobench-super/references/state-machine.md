# Super Agent Workspace Isolation & Minimal Evolution State Machine

## Core Principle: 3 Agent Roles (2 Persistent Core + 1 Stateless Fresh-Instance Judge)

Every Agent works strictly inside its own directory (enforced by `hooks/guard-isolation.mjs`), following a clear two-tier lifecycle:
- **Persistent / Stateful Core (`Super Agent`, `Meta Agent`)**: Continuous across `V0 → V1 → V2 → V3` (not restarted as a fresh amnesiac agent each round). They can **read prior rounds' versioned folders (`v0..v<t-1>/`) and full historical Judge results & traces**, while writing each round's new artifacts cleanly into `v<t>/` without overwriting earlier versions. `workspaces/pipeline/v<t>/` is Meta Agent's execution workspace (not a separate 4th Agent).
- **Stateless Fresh Instance (`Fixed Judge`)**: **Every evaluation MUST spawn a brand-new Judge Agent** with zero prior conversation memory inside a brand-new unique folder + fresh `env/` (`workspaces/judge/v<t>_<uid>/`). Prior Judge folders stay on disk for human offline debugging, and are strictly blocked from cross-run access by the new Judge Agent.

```text
.autobench/
├── guard_state.json                          # Active role, writable_workspaces[], snapshot_ready & guard flags
├── spec/
│   └── current/                              # Project-local editable copy of 00..05*.md (00-global-rules.md immutable!)
├── workspaces/
│   ├── super/                                # Persistent Super Agent (pure orchestrator; never builds pipeline)
│   │   ├── run_config.yaml                   # Recorded from any free-form user Seed inputs
│   │   └── autobench_scoreboard.yaml         # Full evolution curve & Judge critiques across V0..Vt
│   ├── meta/                                 # Persistent Meta Agent (builds V0 pipeline & evolves V1..Vt!)
│   │   ├── v0/traces/                        # Full Judge results + FULL Judge traces (`judge_traces/`) + pipeline logs!
│   │   └── v1/{evolution_diff.yaml, spec_draft/, traces/}
│   ├── pipeline/                             # Execution workspaces driven by Meta Agent (v0..vt separated)
│   │   ├── v0/{workspace/, harbor_tasks/, published_benchmark/, stage_logs/}
│   │   ├── v1/                               # Prior v0..v<t-1>/ preserved read-only for reference
│   │   └── v2/
│   └── judge/                                # BRAND-NEW JUDGE AGENT + FRESH FOLDER/ENV PER RUN!
│       ├── v0_<uid1>/{env/, logs/, judge_private/, public_traces/}
│       └── v1_<uid2>/{env/, logs/, judge_private/, public_traces/}
└── archive/                                  # Clean durable artifacts managed only by Super Agent
    ├── snapshots/                            # Immutable backups: spec_v0.tar.gz, spec_v1.tar.gz ...
    ├── published/                            # Validated Harbor 1.0 releases per version
    └── traces/                               # Canonical archive mirror of all round Traces across V0..Vt
```

## Role Transition Protocol (`workspace-lifecycle.mjs`)

Super Agent always owns role transitions so no agent can deadlock or self-elevate:
1. Project init: `init-project <root> <bundled_spec_dir>` → `role: super`, copies bundled `references/*.md` into `.autobench/spec/current/`.
2. Round `v<t>` Meta build/evolve:
   - For `t >= 1`: Super archives `.autobench/spec/current/` → `.autobench/archive/snapshots/spec_v<t-1>.tar.gz`.
   - `init-meta-round <root> v<t>` → `role: meta`, `writable_workspaces: [meta/v<t>, pipeline/v<t>]`, `snapshot_ready: false`.
   - For `t >= 1`: `set-snapshot <root> true` → unlocks `.autobench/spec/current/01..05*.md` (never `00-global-rules.md`).
   - Meta builds/runs Harbor pipeline (supporting parallel worker fan-out!) → returns to Super → `set-role <root> super`.
3. Round `v<t>` Fresh Judge:
   - `init-judge <root> v<t>` → `role: judge`, fresh `workspaces/judge/v<t>_<uid>/`, `snapshot_ready: false`, records `prior_judge_folders`.
   - Inside Ruler 1/2, Judge scopes child Solver/Optimizer invocations via `set-role solver` / `set-role optimizer` (blocking `solution/`, `tests/`, `eval_dev/`, `eval_heldout/` reads during solving) and restores `set-role judge` afterward.
   - Judge exports **full synthesized-benchmark results & traces** to `<judge_ws>/public_traces/` (keeping external `eval_dev/` & `eval_heldout/` strictly inside `judge_private/`) and returns `judge_report.yaml` → Super calls `set-role <root> super`, copies `<judge_ws>/public_traces/` into `workspaces/meta/v<t>/traces/judge_traces/`, and logs scoreboard.

## Minimal Continuous Evolution Policy (Plan A — No Hardcoded Threshold Gate)

1. **Lightweight Pre-Run Compliance Check**:
   - Before running `V<t+1>`, Super Agent verifies ONLY hard compliance: Meta edited ONLY `.autobench/spec/current/01..05*.md`, left `skills/autobench-judge/` and `00-global-rules.md` untouched, and added no cosmetic format-shortcut traps.
   - Super Agent NEVER blocks a novel pipeline topology, parallel worker architecture, or domain method before trying it.

2. **Continuous Open Evolution (`V0 → V1 → V2 → ... → Vt`)**:
   - **No fixed-threshold Accept/Rollback script**: Real benchmark evolution is non-monotonic — strong structural upgrades may dip briefly before paying off in the next round.
   - Every round's spec snapshot, Harbor benchmark package, full Judge results + full Judge traces, and pipeline logs are archived and appended to `autobench_scoreboard.yaml`.
   - `Meta Agent` sees the entire historical trajectory across rounds (`V0..V<t>`) and naturally decides whether to build further on the latest version, fix a dip, or branch from an earlier clean snapshot (declaring optional `base_version: v<k>` in `evolution_diff.yaml`).

3. **Crash-Only Safety Fallback & Final Best-Version Selection**:
   - **Only hard crash / contamination triggers a snapshot restore**: If a round produces `0` valid tasks (`status: "benchmark_invalid"`) or triggers a guard violation, restore `.autobench/archive/snapshots/spec_v<last_runnable>.tar.gz` into `.autobench/spec/current/` before continuing so evolution never stalls on a broken build (preserving the crash Trace for Meta to diagnose).
   - At the end of `round_limit`, inspect the full `V0..Vt` curve in `autobench_scoreboard.yaml` and pick the best-performing version(s) as the final deliverable.
