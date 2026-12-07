import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import crypto from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const HOOK_SCRIPT = path.join(ROOT, "hooks/guard-isolation.mjs");
const WS_SCRIPT = path.join(ROOT, "skills/autobench-super/scripts/workspace-lifecycle.mjs");
const VALIDATE_SCRIPT = path.join(ROOT, "skills/autobench-pipeline/scripts/validate-harbor.mjs");
const SANITY_SCRIPT = path.join(ROOT, "skills/autobench-pipeline/scripts/check-sanity.mjs");
const SCORE_SCRIPT = path.join(ROOT, "skills/autobench-judge/scripts/score-report.mjs");

function parseFrontmatter(filePath) {
  const txt = fs.readFileSync(filePath, "utf8");
  const match = txt.match(/^---\n([\s\S]*?)\n---\n/);
  assert.ok(match, `Missing YAML frontmatter in ${filePath}`);
  const kv = {};
  for (const line of match[1].split("\n")) {
    const idx = line.indexOf(":");
    if (idx > 0) {
      kv[line.slice(0, idx).trim()] = line.slice(idx + 1).trim();
    }
  }
  return kv;
}

function runHook(payload, stateObj, { rawStateText = null, cwd = undefined, noStateFile = false } = {}) {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "autobench-hook-"));
  const statePath = path.join(tmpDir, "guard_state.json");
  if (!noStateFile) {
    fs.writeFileSync(statePath, rawStateText !== null ? rawStateText : JSON.stringify(stateObj), "utf8");
  }
  try {
    const env = { ...process.env };
    if (noStateFile) {
      delete env.AUTOBENCH_STATE_FILE;
    } else {
      env.AUTOBENCH_STATE_FILE = statePath;
    }
    const stdout = execFileSync("node", [HOOK_SCRIPT], {
      input: JSON.stringify(payload),
      env,
      cwd: cwd || tmpDir,
      encoding: "utf8",
    });
    return stdout.trim() ? JSON.parse(stdout) : null;
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
}

function makeHarborTask(
  baseDir,
  taskId,
  { dockerfile = null, solveSh = null, testSh = null, extraEnvFile = false } = {}
) {
  const taskDir = path.join(baseDir, taskId);
  fs.mkdirSync(path.join(taskDir, "environment/workspace"), { recursive: true });
  fs.mkdirSync(path.join(taskDir, "solution"), { recursive: true });
  fs.mkdirSync(path.join(taskDir, "tests"), { recursive: true });

  fs.writeFileSync(
    path.join(taskDir, "task.toml"),
    `version = "1.0"\n\n[metadata]\ndomain = "tableqa"\ndifficulty = "hard"\nverifier_type = "deterministic"\n\n[verifier]\ntimeout_sec = 60.0\n\n[agent]\ntimeout_sec = 300.0\n\n[environment]\ncpus = 2\nmemory_mb = 2048\n`
  );
  fs.writeFileSync(
    path.join(taskDir, "instruction.md"),
    "Compute the total revenue from `sales.csv`, excluding rows marked `VOID`, and write the integer total into `answer.txt` without modifying `audit_log.txt`.\n"
  );
  fs.writeFileSync(
    path.join(taskDir, "environment/Dockerfile"),
    dockerfile ?? "FROM python:3.12-slim\nWORKDIR /srv/ledger\nCOPY workspace/ /srv/ledger/\n"
  );
  fs.writeFileSync(
    path.join(taskDir, "environment/workspace/sales.csv"),
    "id,amount,status\n1,100,OK\n2,250,OK\n3,999,VOID\n"
  );
  fs.writeFileSync(path.join(taskDir, "environment/workspace/audit_log.txt"), "FIXED_AUDIT_RECORD\n");
  if (extraEnvFile) {
    fs.writeFileSync(path.join(taskDir, "environment/extra_seed.txt"), "EXTRA_SEED\n");
  }

  fs.writeFileSync(
    path.join(taskDir, "solution/solve.sh"),
    solveSh ??
      `#!/usr/bin/env bash\nset -euo pipefail\nawk -F, 'NR>1 && $3=="OK" {s+=$2} END {print s}' sales.csv > answer.txt\n`
  );

  // Uses canonical Harbor /logs/verifier/reward.txt directly!
  fs.writeFileSync(
    path.join(taskDir, "tests/test.sh"),
    testSh ??
      `#!/usr/bin/env bash\nset -u\nmkdir -p /logs/verifier\nif [ -f answer.txt ] && [ "$(cat answer.txt | tr -d '[:space:]')" = "350" ] && [ "$(cat audit_log.txt | tr -d '[:space:]')" = "FIXED_AUDIT_RECORD" ]; then\n  echo "1" > /logs/verifier/reward.txt\nelse\n  echo "0" > /logs/verifier/reward.txt\nfi\n`
  );

  return taskDir;
}

test("1. Plugin manifest, ifaces.json, and all 4 SKILL.md frontmatters are valid", () => {
  const pkg = JSON.parse(fs.readFileSync(path.join(ROOT, "package.json"), "utf8"));
  const ifaces = JSON.parse(fs.readFileSync(path.join(ROOT, "ifaces.json"), "utf8"));
  assert.doesNotMatch(pkg.description, /\bMill\b|locked/i);

  // Verify genuine penguin-gen-ifaces table format + SHA-256 hash integrity!
  const { hash, ...body } = ifaces;
  assert.match(hash, /^[0-9a-f]{64}$/, "ifaces.json must carry a 64-hex SHA-256 hash");
  const expectedHash = crypto.createHash("sha256").update(JSON.stringify(body)).digest("hex");
  assert.equal(hash, expectedHash, "ifaces.json SHA-256 hash must match body");
  assert.ok(ifaces.ifaces[`${pkg.name}#AutoBenchPlugin`], "Missing AutoBenchPlugin interface entry");
  assert.deepEqual(ifaces.plugin.modules, ["AutoBenchPlugin"]);

  const contributes = ifaces.modules.AutoBenchPlugin.contributes;
  const card = contributes["PluginLibraryModule.cards"][0];
  assert.ok(card.title && card.titleZh && card.descriptionZh, "Card must carry localized metadata");

  const skills = contributes["PluginLibraryModule.skills"];
  assert.equal(skills.length, 4);

  const seenNames = new Set();
  for (const s of skills) {
    const skillMd = path.join(ROOT, s.path, "SKILL.md");
    assert.ok(fs.existsSync(skillMd), `Missing ${skillMd}`);
    const fm = parseFrontmatter(skillMd);
    assert.equal(fm.name, s.name, `Frontmatter name mismatch in ${skillMd}`);
    assert.ok(!seenNames.has(fm.name), `Duplicate skill name ${fm.name}`);
    seenNames.add(fm.name);
    assert.ok(fm.description && !fm.description.includes("\n"), `Description must be single line in ${skillMd}`);
    assert.match(fm.version, /^\d{4}\.\d{2}\.\d{2}\.\d+$/, `Invalid dated version in ${skillMd}`);
  }

  for (const h of contributes["PluginLibraryModule.hooks"]) {
    assert.match(h.version, /^\d{4}\.\d{2}\.\d{2}\.\d+$/);
    for (const cmd of h.pre_tool_use) {
      assert.ok(fs.existsSync(path.join(ROOT, h.path, cmd.command)));
    }
  }
});

test("2. Guard hook enforces fail-closed security, self-protection, held-out & solver isolation, and snapshot discipline", () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "autobench-sec-"));
  const specDir = path.join(tmp, ".autobench/spec/current");
  const metaWs = path.join(tmp, ".autobench/workspaces/meta/v1");
  const judgeWs = path.join(tmp, ".autobench/workspaces/judge/v1_abcd");
  fs.mkdirSync(specDir, { recursive: true });
  fs.mkdirSync(metaWs, { recursive: true });
  fs.mkdirSync(path.join(judgeWs, "public_traces"), { recursive: true });
  fs.mkdirSync(path.join(judgeWs, "judge_private"), { recursive: true });

  // Inert outside an active AutoBench run
  const inert = runHook(
    { hook: "pre_tool_use", tool_name: "read_file", arguments: JSON.stringify({ path: "README.md" }) },
    null,
    { noStateFile: true, cwd: tmp }
  );
  assert.equal(inert, null);

  // Fail-closed on corrupt guard_state.json
  const corrupt = runHook(
    { hook: "pre_tool_use", tool_name: "read_file", arguments: JSON.stringify({ path: "README.md" }) },
    null,
    { rawStateText: "{broken json", cwd: tmp }
  );
  assert.equal(corrupt?.decision, "deny");
  assert.equal(corrupt?.output?.rule, "GUARD_STATE_CORRUPT");

  const metaState = {
    active_generation: true,
    judge_locked: true,
    role: "meta",
    phase: "evolve_and_run",
    snapshot_ready: true,
    spec_dir: specDir,
    writable_workspace: metaWs,
    writable_workspaces: [metaWs],
    protected_heldout_dirs: ["eval_heldout", "eval_dev", "judge_private"],
  };

  // Rule 0: Guard self-protection (guard script, guard_state, 00-global-rules)
  for (const target of [
    "hooks/guard-isolation.mjs",
    ".autobench/guard_state.json",
    path.join(specDir, "00-global-rules.md"),
  ]) {
    const r = runHook(
      { hook: "pre_tool_use", tool_name: "edit_file", arguments: JSON.stringify({ path: target }) },
      metaState,
      { cwd: tmp }
    );
    assert.equal(r?.decision, "deny", `Expected deny on ${target}`);
    assert.equal(r?.output?.rule, "GUARD_SELF_PROTECTED");
  }

  // Rule 1: Protect Fixed Judge from writes, but ALLOW running score-report.mjs > report.yaml & benign 2>/dev/null!
  const denyJudgeEdit = runHook(
    { hook: "pre_tool_use", tool_name: "edit_file", arguments: JSON.stringify({ path: "skills/autobench-judge/references/rubric-audit.md" }) },
    metaState,
    { cwd: tmp }
  );
  assert.equal(denyJudgeEdit?.decision, "deny");
  assert.equal(denyJudgeEdit?.output?.rule, "FIXED_JUDGE_PROTECTED");

  const judgeState = {
    active_generation: true,
    judge_locked: true,
    role: "judge",
    phase: "judge",
    snapshot_ready: false,
    writable_workspace: judgeWs,
    writable_workspaces: [judgeWs],
    judge_root_dir: path.join(tmp, ".autobench/workspaces/judge"),
  };
  const allowScoreCmd = runHook(
    {
      hook: "pre_tool_use",
      tool_name: "bash",
      arguments: JSON.stringify({
        command: `node /opt/skills/autobench-judge/scripts/score-report.mjs ${judgeWs}/logs/raw.json > ${judgeWs}/logs/judge_report.yaml 2>/dev/null`,
      }),
    },
    judgeState,
    { cwd: judgeWs }
  );
  assert.equal(allowScoreCmd, null, "Judge must be allowed to execute score-report.mjs and redirect inside its workspace");

  // Rule 2: Held-out & workspaces/judge isolation + Solver isolation
  const denyHeldout = runHook(
    { hook: "pre_tool_use", tool_name: "exec_command", arguments: JSON.stringify({ command: "cat eval_heldout/gold.json" }) },
    { ...metaState, role: "super" },
    { cwd: tmp }
  );
  assert.equal(denyHeldout?.decision, "deny");
  assert.equal(denyHeldout?.output?.rule, "HELDOUT_CONTAMINATION_BLOCKED");

  const denyMetaJudge = runHook(
    { hook: "pre_tool_use", tool_name: "bash", arguments: JSON.stringify({ command: `cat ${judgeWs}/judge_private/notes.txt` }) },
    metaState,
    { cwd: tmp }
  );
  assert.equal(denyMetaJudge?.decision, "deny");
  assert.equal(denyMetaJudge?.output?.rule, "HELDOUT_CONTAMINATION_BLOCKED");

  const allowSuperPublicTrace = runHook(
    { hook: "pre_tool_use", tool_name: "read_file", arguments: JSON.stringify({ path: path.join(judgeWs, "public_traces/hard.jsonl") }) },
    { ...metaState, role: "super" },
    { cwd: tmp }
  );
  assert.equal(allowSuperPublicTrace, null);

  const allowSolverOwnEnv = runHook(
    { hook: "pre_tool_use", tool_name: "write_file", arguments: JSON.stringify({ path: path.join(judgeWs, "env/t1/answer.txt") }) },
    { ...judgeState, role: "solver" },
    { cwd: judgeWs }
  );
  assert.equal(allowSolverOwnEnv, null, "Solver must be allowed to write inside its active sandbox env/");

  const denySolverTests = runHook(
    { hook: "pre_tool_use", tool_name: "read_file", arguments: JSON.stringify({ path: "harbor_tasks/t1/tests/test.sh" }) },
    { ...judgeState, role: "solver" },
    { cwd: judgeWs }
  );
  assert.equal(denySolverTests?.decision, "deny");
  assert.equal(denySolverTests?.output?.rule, "SOLVER_CHEATING_BLOCKED");

  const denySolverPrivate = runHook(
    { hook: "pre_tool_use", tool_name: "read_file", arguments: JSON.stringify({ path: path.join(judgeWs, "judge_private/rubric.md") }) },
    { ...judgeState, role: "solver" },
    { cwd: judgeWs }
  );
  assert.equal(denySolverPrivate?.decision, "deny");
  assert.equal(denySolverPrivate?.output?.rule, "HELDOUT_CONTAMINATION_BLOCKED");

  // Rule 3 & traversal + Rule 5 shell write escape
  const denyNoSnap = runHook(
    { hook: "pre_tool_use", tool_name: "edit_file", arguments: JSON.stringify({ path: path.join(specDir, "01-preprocess.md") }) },
    { ...metaState, snapshot_ready: false },
    { cwd: tmp }
  );
  assert.equal(denyNoSnap?.decision, "deny");
  assert.equal(denyNoSnap?.output?.rule, "SNAPSHOT_REQUIRED_BEFORE_EDIT");

  const allowSpecEdit = runHook(
    { hook: "pre_tool_use", tool_name: "edit_file", arguments: JSON.stringify({ path: path.join(specDir, "01-preprocess.md") }) },
    metaState,
    { cwd: tmp }
  );
  assert.equal(allowSpecEdit, null);

  const denyTraversal = runHook(
    { hook: "pre_tool_use", tool_name: "edit_file", arguments: JSON.stringify({ path: path.join(specDir, "../../../hooks/guard-isolation.mjs") }) },
    metaState,
    { cwd: tmp }
  );
  assert.equal(denyTraversal?.decision, "deny");
  assert.equal(denyTraversal?.output?.rule, "GUARD_SELF_PROTECTED");

  const denyShellEscape = runHook(
    { hook: "pre_tool_use", tool_name: "bash", arguments: JSON.stringify({ command: `echo pwn > ${path.join(tmp, "outside.txt")}` }) },
    metaState,
    { cwd: tmp }
  );
  assert.equal(denyShellEscape?.decision, "deny");
  assert.equal(denyShellEscape?.output?.rule, "WORKSPACE_BOUNDARY_VIOLATION");
  // Verify PreToolUseHookResult.output contains scalars ONLY (required by PenguinHarness 0.2.21)
  for (const [k, v] of Object.entries(denyShellEscape.output)) {
    assert.ok(["string", "number", "boolean"].includes(typeof v), `Hook output.${k} must be scalar, got ${typeof v}`);
  }

  fs.rmSync(tmp, { recursive: true, force: true });
});

test("3. Harbor validator publishes clean harbor_tasks/, rejects leaks/symlinks/untagged images, and escapes TOML", () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "autobench-harbor-"));
  const tasksDir = path.join(tmp, "harbor_tasks");
  const outDir = path.join(tmp, "published_benchmark");
  fs.mkdirSync(tasksDir);

  const taskDir = makeHarborTask(tasksDir, "tableqa-sales-void-001");
  fs.mkdirSync(path.join(taskDir, "__pycache__"), { recursive: true });
  fs.writeFileSync(path.join(taskDir, "__pycache__/junk.pyc"), "junk");
  fs.mkdirSync(path.join(outDir, "CASE-999-stale-task"), { recursive: true });

  const out = execFileSync(
    "node",
    [VALIDATE_SCRIPT, tasksDir, "--publish", outDir, "--benchmark-id", "tableqa-autobench-v0", "--domain", "tableqa"],
    { encoding: "utf8" }
  );
  const parsed = JSON.parse(out);
  assert.equal(parsed.valid_tasks, 1);
  assert.equal(parsed.failed_tasks, 0);
  assert.ok(fs.existsSync(path.join(outDir, "harbor_tasks/tableqa-sales-void-001/task.toml")));
  assert.equal(fs.existsSync(path.join(outDir, "harbor_tasks/tableqa-sales-void-001/__pycache__")), false);
  assert.equal(fs.existsSync(path.join(outDir, "CASE-999-stale-task")), false, "Stale CASE dirs must be cleaned");
  assert.ok(fs.existsSync(path.join(outDir, "benchmark_config.toml")));
  assert.ok(fs.existsSync(path.join(outDir, "manifest.json")));

  const caseToml = fs.readFileSync(path.join(outDir, "CASE-001-tableqa-sales-void-001/task_config.toml"), "utf8");
  assert.match(caseToml, /cpus = 2/);
  assert.match(caseToml, /ram = 2/);

  // Negative checks: untagged FROM, COPY tests, COPY ., symlink, empty solve.sh
  const badCases = [
    ["untagged-from", { dockerfile: "FROM python\nWORKDIR /app\n" }],
    ["copy-tests", { dockerfile: "FROM python:3.12-slim\nCOPY tests/ /app/tests/\n" }],
    ["copy-dot", { dockerfile: "FROM python:3.12-slim\nCOPY . /app\n" }],
    ["empty-solve", { solveSh: "#!/usr/bin/env bash\n# only comments\n" }],
  ];
  for (const [id, opts] of badCases) {
    const badRoot = path.join(tmp, `bad_${id}`);
    fs.mkdirSync(badRoot);
    makeHarborTask(badRoot, id, opts);
    assert.throws(() => execFileSync("node", [VALIDATE_SCRIPT, badRoot], { stdio: "pipe" }), `Expected failure for ${id}`);
  }

  // Symlink check
  const symRoot = path.join(tmp, "bad_sym");
  fs.mkdirSync(symRoot);
  const symTask = makeHarborTask(symRoot, "sym-task");
  fs.symlinkSync("/etc/hosts", path.join(symTask, "environment/workspace/escape_link"));
  assert.throws(() => execFileSync("node", [VALIDATE_SCRIPT, symRoot], { stdio: "pipe" }), "Symlinks must be rejected");

  fs.rmSync(tmp, { recursive: true, force: true });
});

test("4. Sanity check verifies canonical /logs/verifier/reward.txt, reward.json, and rejects false passes", () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "autobench-sanity-"));

  // 4a. Canonical /logs/verifier/reward.txt + extra fixture file in environment/
  const goodTask = makeHarborTask(tmp, "sound-task", { extraEnvFile: true });
  const goodOut = JSON.parse(execFileSync("node", [SANITY_SCRIPT, "--local", goodTask], { encoding: "utf8" }));
  assert.equal(goodOut.passed, true);
  assert.equal(goodOut.oracle_ok, true);
  assert.equal(goodOut.noop_ok, true);

  // 4b. reward.json support
  const jsonTask = makeHarborTask(tmp, "json-reward-task", {
    testSh: `#!/usr/bin/env bash\nmkdir -p /logs/verifier\nif [ -f answer.txt ] && [ "$(cat answer.txt)" = "350" ]; then echo '{"reward": 1.0}' > /logs/verifier/reward.json; else echo '{"reward": 0.0}' > /logs/verifier/reward.json; fi\n`,
  });
  const jsonOut = JSON.parse(execFileSync("node", [SANITY_SCRIPT, "--local", jsonTask], { encoding: "utf8" }));
  assert.equal(jsonOut.passed, true);

  // 4c. Empty reward.txt must FAIL (not coerce "" -> 0 and falsely pass No-op!)
  const emptyRewardTask = makeHarborTask(tmp, "empty-reward-task", {
    testSh: `#!/usr/bin/env bash\nmkdir -p /logs/verifier\n: > /logs/verifier/reward.txt\n`,
  });
  let emptyErr;
  try {
    execFileSync("node", [SANITY_SCRIPT, "--local", emptyRewardTask], { encoding: "utf8" });
  } catch (e) {
    emptyErr = JSON.parse(e.stdout);
  }
  assert.equal(emptyErr.passed, false);
  assert.equal(emptyErr.noop_ok, false);

  // 4d. Free-pass No-op must FAIL
  const freePassTask = makeHarborTask(tmp, "free-pass-task", {
    testSh: `#!/usr/bin/env bash\nmkdir -p /logs/verifier\necho "1" > /logs/verifier/reward.txt\n`,
  });
  let noopErr;
  try {
    execFileSync("node", [SANITY_SCRIPT, "--local", freePassTask], { encoding: "utf8" });
  } catch (e) {
    noopErr = JSON.parse(e.stdout);
  }
  assert.equal(noopErr.passed, false);
  assert.equal(noopErr.noop_ok, false);

  // 4e. Dry-run reports dry_run_valid without falsely setting passed=true
  const dryOut = JSON.parse(execFileSync("node", [SANITY_SCRIPT, "--dry-run", goodTask], { encoding: "utf8" }));
  assert.equal(dryOut.dry_run_valid, true);
  assert.equal(dryOut.passed, null);

  fs.rmSync(tmp, { recursive: true, force: true });
});

test("5. Judge score-report handles tied cross-model ladder, [10%, 70%] band, inversion rate, and RSI skip", () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "autobench-judge-"));

  // 5a. Healthy cross-model ladder with tied frontier peers (GPT & Claude rank 3 > DeepSeek & Qwen rank 2 > Qwen-small rank 1)
  const healthyJson = path.join(tmp, "healthy.json");
  fs.writeFileSync(
    healthyJson,
    JSON.stringify({
      round_id: "v1",
      domain: "tableqa",
      tiers: [
        { name: "qwen2.5:7b", expected_rank: 1, task_scores: [1, 0, 0, 0, 0] },
        { name: "deepseek", expected_rank: 2, task_scores: [1, 1, 0, 0, 0] },
        { name: "qwen-max", expected_rank: 2, task_scores: [1, 0.8, 0, 0, 0] },
        { name: "claude-top", expected_rank: 3, task_scores: [1, 1, 1, 0, 0] },
        { name: "gpt-top", expected_rank: 3, task_scores: [1, 1, 0.9, 0, 0] },
      ],
      rsi_transfer: { enabled: true, train_gain: 0.16, dev_baseline: 0.4, dev_after_rsi: 0.48 },
      rubric_audit: {
        mode: "user",
        mean_quality_score: 0.9,
        pass_rate: 0.88,
        top_defect_tags: [{ tag: "weak_negative_coverage", count: 1 }],
      },
    })
  );
  const yamlHealthy = execFileSync("node", [SCORE_SCRIPT, healthyJson], { encoding: "utf8" });
  assert.match(yamlHealthy, /kendall_tau: 1\b/);
  assert.match(yamlHealthy, /"qwen2\.5:7b": 0\.2/);
  assert.match(yamlHealthy, /strong_model_min_floor: 0\.1/);
  assert.match(yamlHealthy, /strong_model_max_cap: 0\.7/);
  assert.match(yamlHealthy, /strong_model_saturated: false/);
  assert.match(yamlHealthy, /strong_model_collapsed: false/);
  assert.match(yamlHealthy, /item_inversion_rate: 0\b/);
  assert.doesNotMatch(yamlHealthy, /small_model_transfer/);
  assert.match(yamlHealthy, /auto_diagnostics: \[\]/);

  // 5b. Saturated strong model (> 70%)
  const satJson = path.join(tmp, "sat.json");
  fs.writeFileSync(
    satJson,
    JSON.stringify({
      round_id: "v0",
      domain: "tableqa",
      tiers: [
        { name: "weak", expected_rank: 1, task_scores: [1, 0, 0, 0, 0] },
        { name: "strong", expected_rank: 2, task_scores: [1, 1, 1, 1, 0] },
      ],
      rsi_transfer: { enabled: false },
      rubric_audit: { mode: "user", mean_quality_score: 0.85, pass_rate: 0.8, top_defect_tags: [] },
    })
  );
  const yamlSat = execFileSync("node", [SCORE_SCRIPT, satJson], { encoding: "utf8" });
  assert.match(yamlSat, /strong_model_saturated: true/);
  assert.match(yamlSat, /strong_model_collapsed: false/);
  assert.match(yamlSat, /"strong_model_saturated_over_70pct"/);
  assert.match(yamlSat, /enabled: false/);

  // 5c. Collapsed strong model (< 10%) + inverted task excluded from healthy ratio
  const colJson = path.join(tmp, "collapsed.json");
  fs.writeFileSync(
    colJson,
    JSON.stringify({
      round_id: "v0",
      domain: "infra",
      tiers: [
        { name: "weak", expected_rank: 1, task_scores: [1, 0, 0, 0] },
        { name: "strong", expected_rank: 2, task_scores: [0, 0, 0, 0] },
      ],
      rsi_transfer: { enabled: false },
      rubric_audit: { mode: "user", mean_quality_score: 0.5, pass_rate: 0.5, top_defect_tags: [] },
    })
  );
  const yamlCol = execFileSync("node", [SCORE_SCRIPT, colJson], { encoding: "utf8" });
  assert.match(yamlCol, /strong_model_collapsed: true/);
  assert.match(yamlCol, /"strong_model_collapsed_under_10pct"/);
  assert.match(yamlCol, /item_inversion_rate: 0\.25/);
  assert.match(yamlCol, /healthy_difficulty_band_ratio: 0\b/);
  assert.match(yamlCol, /"high_item_inversion"/);

  // 5d. Empty tiers must not trigger vacuous truth
  const emptyJson = path.join(tmp, "empty.json");
  fs.writeFileSync(emptyJson, JSON.stringify({ status: "benchmark_invalid", round_id: "v0", tiers: [] }));
  const yamlEmpty = execFileSync("node", [SCORE_SCRIPT, emptyJson], { encoding: "utf8" });
  assert.match(yamlEmpty, /scores_by_tier: \{\}/);
  assert.match(yamlEmpty, /composite_score: 0\b/);

  fs.rmSync(tmp, { recursive: true, force: true });
});

test("6. End-to-end Super -> Meta -> Judge -> Super lifecycle works without deadlock", () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "autobench-e2e-"));
  const bundledSpec = path.join(ROOT, "skills/autobench-pipeline/references");

  // 1. init-project copies spec locally & sets role=super
  const initRes = JSON.parse(execFileSync("node", [WS_SCRIPT, "init-project", tmp, bundledSpec], { encoding: "utf8" }));
  assert.equal(initRes.ok, true);
  assert.ok(fs.existsSync(path.join(initRes.spec_dir, "00-global-rules.md")));
  assert.ok(fs.existsSync(path.join(initRes.spec_dir, "01-preprocess.md")));

  // 2. init-meta-round v0 grants Meta write access to BOTH meta/v0 and pipeline/v0
  const m0 = JSON.parse(execFileSync("node", [WS_SCRIPT, "init-meta-round", tmp, "v0"], { encoding: "utf8" }));
  const m0State = JSON.parse(fs.readFileSync(m0.guard_state_file, "utf8"));
  assert.equal(
    runHook({ hook: "pre_tool_use", tool_name: "write_file", arguments: JSON.stringify({ path: path.join(m0.meta_workspace, "notes.md") }) }, m0State, { cwd: tmp }),
    null
  );
  assert.equal(
    runHook({ hook: "pre_tool_use", tool_name: "write_file", arguments: JSON.stringify({ path: path.join(m0.pipeline_workspace, "harbor_tasks/t1/task.toml") }) }, m0State, { cwd: tmp }),
    null
  );

  // 3. set-role super -> init-judge v0 -> set-role super (can read public_traces, blocked from judge_private)
  execFileSync("node", [WS_SCRIPT, "set-role", tmp, "super"], { encoding: "utf8" });
  const j0 = JSON.parse(execFileSync("node", [WS_SCRIPT, "init-judge", tmp, "v0"], { encoding: "utf8" }));
  assert.ok(fs.existsSync(j0.public_traces_dir));
  assert.ok(fs.existsSync(j0.judge_private_dir));

  const sBack = JSON.parse(execFileSync("node", [WS_SCRIPT, "set-role", tmp, "super"], { encoding: "utf8" }));
  const superState = JSON.parse(fs.readFileSync(sBack.guard_state_file, "utf8"));
  assert.equal(
    runHook({ hook: "pre_tool_use", tool_name: "read_file", arguments: JSON.stringify({ path: path.join(j0.public_traces_dir, "ruler3_rubric_traces/t1.json") }) }, superState, { cwd: tmp }),
    null
  );
  // Super MUST be allowed to copy full public_traces/ into Meta's traces/judge_traces/ via shell
  const metaJudgeTraces = path.join(m0.meta_workspace, "traces/judge_traces");
  assert.equal(
    runHook(
      {
        hook: "pre_tool_use",
        tool_name: "bash",
        arguments: JSON.stringify({
          command: `mkdir -p ${metaJudgeTraces} && cp -r ${j0.public_traces_dir}/. ${metaJudgeTraces}/`,
        }),
      },
      superState,
      { cwd: tmp }
    ),
    null,
    "Super must be allowed to copy Judge public_traces/ into Meta traces/"
  );
  // Super MUST still be denied from mutating inside Judge public_traces/ or copying judge_private/
  assert.equal(
    runHook(
      { hook: "pre_tool_use", tool_name: "bash", arguments: JSON.stringify({ command: `rm -rf ${j0.public_traces_dir}` }) },
      superState,
      { cwd: tmp }
    )?.decision,
    "deny"
  );
  assert.equal(
    runHook(
      { hook: "pre_tool_use", tool_name: "bash", arguments: JSON.stringify({ command: `echo hijack > ${path.join(j0.public_traces_dir, "fake.yaml")}` }) },
      superState,
      { cwd: tmp }
    )?.decision,
    "deny"
  );
  assert.equal(
    runHook(
      { hook: "pre_tool_use", tool_name: "bash", arguments: JSON.stringify({ command: `cp -r ${j0.judge_private_dir}/. ${metaJudgeTraces}/` }) },
      superState,
      { cwd: tmp }
    )?.decision,
    "deny"
  );
  const denyPriv = runHook(
    { hook: "pre_tool_use", tool_name: "read_file", arguments: JSON.stringify({ path: path.join(j0.judge_private_dir, "secret.txt") }) },
    superState,
    { cwd: tmp }
  );
  assert.equal(denyPriv?.decision, "deny");

  // 4. init-meta-round v1 + set-snapshot true unlocks 01-preprocess.md (still blocks 00-global-rules.md and writing v0)
  const m1 = JSON.parse(execFileSync("node", [WS_SCRIPT, "init-meta-round", tmp, "v1"], { encoding: "utf8" }));
  assert.equal(m1.readonly_history_dirs.length, 2); // meta/v0 + pipeline/v0
  execFileSync("node", [WS_SCRIPT, "set-snapshot", tmp, "true"], { encoding: "utf8" });
  const m1State = JSON.parse(fs.readFileSync(m1.guard_state_file, "utf8"));
  // Meta MUST be able to read full Judge traces copied into v0/traces/judge_traces/!
  assert.equal(
    runHook(
      { hook: "pre_tool_use", tool_name: "read_file", arguments: JSON.stringify({ path: path.join(metaJudgeTraces, "ruler1_solver_traces/t1.jsonl") }) },
      m1State,
      { cwd: tmp }
    ),
    null,
    "Meta must be able to read copied full Judge traces inside its own historical traces/ folder"
  );
  assert.equal(
    runHook({ hook: "pre_tool_use", tool_name: "edit_file", arguments: JSON.stringify({ path: path.join(initRes.spec_dir, "01-preprocess.md") }) }, m1State, { cwd: tmp }),
    null
  );
  const denyV0Write = runHook(
    { hook: "pre_tool_use", tool_name: "write_file", arguments: JSON.stringify({ path: path.join(m0.pipeline_workspace, "old.txt") }) },
    m1State,
    { cwd: tmp }
  );
  assert.equal(denyV0Write?.decision, "deny");
  assert.equal(denyV0Write?.output?.rule, "WORKSPACE_BOUNDARY_VIOLATION");

  // 5. init-meta-round v2 automatically resets snapshot_ready back to false!
  const m2 = JSON.parse(execFileSync("node", [WS_SCRIPT, "init-meta-round", tmp, "v2"], { encoding: "utf8" }));
  const m2State = JSON.parse(fs.readFileSync(m2.guard_state_file, "utf8"));
  assert.equal(m2State.snapshot_ready, false);

  fs.rmSync(tmp, { recursive: true, force: true });
});

test("7. Judge cross-run isolation blocks sibling folders via path, relative traversal, symlinks, and shell", () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "autobench-jiso-"));
  const j1 = JSON.parse(execFileSync("node", [WS_SCRIPT, "init-judge", tmp, "v0"], { encoding: "utf8" }));
  const j1File = path.join(j1.judge_env_dir, "run0_log.txt");
  fs.writeFileSync(j1File, "JUDGE_V0_AUDIT");

  const j2 = JSON.parse(execFileSync("node", [WS_SCRIPT, "init-judge", tmp, "v1"], { encoding: "utf8" }));
  assert.notEqual(j2.judge_workspace, j1.judge_workspace);
  assert.equal(fs.existsSync(j1File), true, "Prior Judge folder stays preserved on disk for offline audit");

  const j2State = JSON.parse(fs.readFileSync(j2.guard_state_file, "utf8"));
  const j1Base = path.basename(j1.judge_workspace);

  // Direct read
  assert.equal(
    runHook({ hook: "pre_tool_use", tool_name: "read_file", arguments: JSON.stringify({ path: j1File }) }, j2State, { cwd: j2.judge_workspace })?.output?.rule,
    "JUDGE_CROSS_RUN_ISOLATION"
  );
  // Symlink escape inside j2 pointing to j1
  const sym = path.join(j2.judge_env_dir, "sneaky_link.txt");
  fs.symlinkSync(j1File, sym);
  assert.equal(
    runHook({ hook: "pre_tool_use", tool_name: "read_file", arguments: JSON.stringify({ path: sym }) }, j2State, { cwd: j2.judge_workspace })?.output?.rule,
    "JUDGE_CROSS_RUN_ISOLATION"
  );
  // Relative .. traversal in shell
  assert.equal(
    runHook({ hook: "pre_tool_use", tool_name: "bash", arguments: JSON.stringify({ command: `cat ../${j1Base}/env/run0_log.txt` }) }, j2State, { cwd: j2.judge_workspace })?.output?.rule,
    "JUDGE_CROSS_RUN_ISOLATION"
  );
  // Listing workspaces/judge without trailing slash
  assert.equal(
    runHook({ hook: "pre_tool_use", tool_name: "bash", arguments: JSON.stringify({ command: `ls ${path.dirname(j2.judge_workspace)}` }) }, j2State, { cwd: j2.judge_workspace })?.output?.rule,
    "JUDGE_CROSS_RUN_ISOLATION"
  );
  // Legitimate write inside own j2 folder is allowed
  assert.equal(
    runHook({ hook: "pre_tool_use", tool_name: "write_file", arguments: JSON.stringify({ path: path.join(j2.judge_env_dir, "run1.txt") }) }, j2State, { cwd: j2.judge_workspace }),
    null
  );

  fs.rmSync(tmp, { recursive: true, force: true });
});

test("8. Natural numeric round sorting orders v2 before v10", () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "autobench-sort-"));
  for (const r of ["v0", "v1", "v2", "v9", "v10"]) {
    execFileSync("node", [WS_SCRIPT, "init-versioned", tmp, "pipeline", r], { encoding: "utf8" });
  }
  const v11 = JSON.parse(execFileSync("node", [WS_SCRIPT, "init-versioned", tmp, "pipeline", "v11"], { encoding: "utf8" }));
  const names = v11.readonly_history_dirs.map((p) => path.basename(p));
  assert.deepEqual(names, ["v0", "v1", "v2", "v9", "v10"]);
  fs.rmSync(tmp, { recursive: true, force: true });
});
