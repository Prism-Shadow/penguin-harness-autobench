# Super Agent Docker/Harbor Isolation & Evolution State Machine

## Core Principle: Real Container Isolation (Zero Hardcoded Tool Hooks)

AutoBench isolates **3 Agent roles** using **Docker bind mounts, Harbor containers, versioned workspaces, and post-round SHA-256 verification** — completely eliminating brittle regex-based `pre_tool_use` hooks and shared role locks:

- **Persistent / Stateful Core (`Super Agent`, `Meta Agent`)**: Continuous across `V0 → V1 → V2 → V3`. Read prior rounds' versioned folders (`v0..v<t-1>/`) and full historical Judge results & traces (`:ro`), while writing each round's new artifacts cleanly into `v<t>/` (`:rw`). Parallel synthesis workers operate concurrently inside `workspaces/pipeline/v<t>/` with zero lock contention.
- **Stateless Fresh Instance (`Fixed Judge`)**: **Every evaluation spawns a brand-new Judge Agent** inside a fresh unique folder (`workspaces/judge/v<t>_<uid>/`) + fresh Docker/Harbor execution environment. Prior Judge folders remain preserved on disk for human offline debugging and are simply NOT mounted into the new Judge's container.
- **Harbor Task Containers (Parallel Solvers & Verifiers)**: Every Solver runs inside its own Harbor Docker container built from `environment/Dockerfile` (which NEVER includes `solution/` or `tests/`). Multiple models and tasks run concurrently with zero false blocks on `pytest tests/`, `cd ..`, or `git`; verifiers (`tests/test.sh`) are injected and executed ONLY after the Solver exits.

```text
.autobench/
├── integrity_manifest.json                   # Baseline SHA-256 hashes of 00-global-rules.md, autobench-judge/, & judge_protocol.md
├── judge_protocol.md                         # Frozen Domain Protocol instantiated via Auto Research + judge-kb/ before V0
├── spec/
│   └── current/                              # Project-local editable copy of 00..05*.md (00-global-rules.md immutable)
├── workspaces/
│   ├── super/                                # Persistent Super Agent (pure orchestrator; manages Docker/Harbor mounts)
│   │   ├── run_config.yaml                   # Recorded from any free-form user Seed inputs
│   │   └── autobench_scoreboard.yaml         # Full evolution curve & Judge critiques across V0..Vt
│   ├── meta/                                 # Persistent Meta Agent (builds V0 pipeline & evolves V1..Vt)
│   │   ├── v0/traces/                        # Full Judge results + FULL Judge traces (`judge_traces/`) + pipeline logs
│   │   └── v1/{evolution_diff.yaml, spec_draft/, traces/}
│   ├── pipeline/                             # Parallel synthesis workspaces driven by Meta Agent (v0..vt separated)
│   │   ├── v0/{workspace/, harbor_tasks/, published_benchmark/, stage_logs/review_calibration/}
│   │   └── v1/                               # Prior v0..v<t-1>/ mounted read-only for reference
│   └── judge/                                # BRAND-NEW JUDGE INSTANCE + FRESH FOLDER / DOCKER RUNTIME PER RUN
│       ├── v0_<uid1>/{env/, logs/, judge_private/, public_traces/}
│       └── v1_<uid2>/{env/, logs/, judge_private/, public_traces/}
└── archive/                                  # Durable artifacts managed by Super Agent
    ├── snapshots/                            # Atomic backups: spec_v0/, spec_v1/ ...
    ├── published/                            # Validated Harbor 1.0 releases per version
    └── traces/                               # Canonical archive mirror of all round Traces across V0..Vt
```

## Docker Bind-Mount Isolation Blueprint (Orchestrated by Super Agent)

| Execution Stage | Mounted Read-Only (`:ro`) | Mounted Read-Write (`:rw`) | Omitted From Container (Physically Invisible) |
| :--- | :--- | :--- | :--- |
| **Meta Design (`V0` & `V1+`)** | User `seed_inputs`, prior `v0..v<t-1>/` & `traces/judge_traces/` (`V1+`) | `workspaces/meta/v<t>/`, `workspaces/pipeline/v<t>/pipeline_scripts/`, `.autobench/spec/current/` | `eval_dev/`, `eval_heldout/`, `skills/autobench-judge/`, `workspaces/judge/` |
| **Clean Pipeline Execution (`V0` & `V1+`)** | User `seed_inputs`, `.autobench/spec/current/`, prior `pipeline/v0..v<t-1>/` | `workspaces/pipeline/v<t>/` | `workspaces/meta/` (Meta design memory), `eval_dev/`, `eval_heldout/`, `skills/autobench-judge/`, `workspaces/judge/` |
| **Fresh Fixed Judge (`V<t>`)** | `published_benchmark/`, frozen `judge_protocol.md`, optional `dev_benchmark_dir` | `<judge_ws>/` (`env/`, `logs/`, `judge_private/`, `public_traces/`) | Prior Judge folders `v0_*..v<t-1>_*`, `eval_heldout/`, `.autobench/spec/` |
| **Harbor Solver (Block 1 & Calibration)** | Task image built solely from `environment/Dockerfile` | Container-local ephemeral workspace | `solution/`, `tests/`, `/logs/verifier`, `eval_dev/`, `eval_heldout/`, `<judge_ws>/logs/` |

## Round Lifecycle (`workspace-lifecycle.mjs`)

1. **Project init & Judge Protocol Freeze**:
   - `init-project <root> <bundled_spec_dir> <judge_skill_dir>` → creates `.autobench/`, copies `00..05*.md` into `.autobench/spec/current/`, writes `.autobench/integrity_manifest.json`.
   - Before `V0`: `autobench-judge` (`action: instantiate_protocol`) combines `references/judging-charter.md` + Auto Research over `judge-kb/` to write `.autobench/judge_protocol.md` → Super runs `freeze-judge-protocol <root>` to lock its SHA-256 across `V0 → Vt`.
2. **Round `v<t>` Meta build/evolve**:
   - For `t >= 1`: `snapshot-spec <root> v<t-1>` → atomic snapshot in `.autobench/archive/snapshots/spec_v<t-1>/`.
   - `init-meta-round <root> v<t>` → creates `meta/v<t>` & `pipeline/v<t>` and outputs `recommended_docker_mounts`.
   - If Meta branches from an earlier round (`base_version: v<k>`), run `restore-spec <root> v<k>` before applying the new diff.
   - Meta builds/runs parallel Harbor synthesis workers → Super runs `verify-integrity <root>`.
3. **Round `v<t>` Fresh Judge**:
   - `init-judge <root> v<t>` → creates brand-new `workspaces/judge/v<t>_<uid>/`.
   - Fresh Judge reads `judging-charter.md` + frozen `judge_protocol.md`, runs Block 1 (parallel Harbor Docker Solvers → post-solve Verifier injection, plus any Block 1 slots) and Block 2 (Multi-Agent parallel sharded Reviewers over static tasks + Block 1 trajectories, with proportional random sampling for large sets, plus any Block 2 Gate/Scored slots).
   - Judge writes full synthesized-benchmark results & traces to `<judge_ws>/public_traces/` (keeping external `eval_dev/` & `eval_heldout/` inside `judge_private/`) and returns `judge_report.yaml`.
   - Super copies `<judge_ws>/public_traces/` into `workspaces/meta/v<t>/traces/judge_traces/`, runs `verify-integrity <root>`, and updates `autobench_scoreboard.yaml`.

## Minimal Continuous Evolution Policy (Plan A — No Hardcoded Threshold Gate)

1. **Lightweight Post-Round Compliance Check**: Verify `verify-integrity` passed (`00-global-rules.md`, `skills/autobench-judge/`, and `.autobench/judge_protocol.md` unchanged) and no cosmetic format-shortcut traps were added. Never subjectively reject novel pipeline topologies, parallel worker architectures, or domain methods before evaluating them!
2. **Continuous Open Evolution (`V0 → V1 → V2 → ... → Vt`)**: Record every round's spec snapshot, Harbor package, full Judge results + full Judge traces, and pipeline logs in `autobench_scoreboard.yaml` without rigid numeric rollback gates.
3. **Crash-Only Safety Fallback & Final Best-Version Selection**: ONLY if a round produces `0` valid tasks (`status: "benchmark_invalid"`) or fails `verify-integrity`, run `restore-spec <root> <last_runnable_round>` before continuing (preserving the crash Trace for Meta to diagnose). At the end of `round_limit`, pick the best-performing version(s) from the full curve.
