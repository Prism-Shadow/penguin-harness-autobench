import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import crypto from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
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

function makeHarborTask(
  baseDir,
  taskId,
  { dockerfile = null, solveSh = null, testSh = null, extraTestFile = null, extraEnvFile = false, envGitDir = false } = {}
) {
  const taskDir = path.join(baseDir, taskId);
  fs.mkdirSync(path.join(taskDir, "environment/workspace"), { recursive: true });
  fs.mkdirSync(path.join(taskDir, "solution"), { recursive: true });
  fs.mkdirSync(path.join(taskDir, "tests"), { recursive: true });

  fs.writeFileSync(
    path.join(taskDir, "task.toml"),
    `version = "1.0"\n\n[metadata]\ndomain = "harness"\ndifficulty = "hard"\nverifier_type = "deterministic"\n\n[verifier]\ntimeout_sec = 60.0\n\n[agent]\ntimeout_sec = 300.0\n\n[environment]\ncpus = 2\nmemory_mb = 2048\n`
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
  if (envGitDir) {
    fs.mkdirSync(path.join(taskDir, "environment/workspace/.git"), { recursive: true });
    fs.writeFileSync(path.join(taskDir, "environment/workspace/.git/HEAD"), "ref: refs/heads/main\n");
  }

  fs.writeFileSync(
    path.join(taskDir, "solution/solve.sh"),
    solveSh ??
      `#!/usr/bin/env bash\nset -euo pipefail\nawk -F, 'NR>1 && $3=="OK" {s+=$2} END {print s}' sales.csv > answer.txt\n`
  );

  fs.writeFileSync(
    path.join(taskDir, "tests/test.sh"),
    testSh ??
      `#!/usr/bin/env bash\nset -u\nmkdir -p /logs/verifier\nif [ -f answer.txt ] && [ "$(cat answer.txt | tr -d '[:space:]')" = "350" ] && [ "$(cat audit_log.txt | tr -d '[:space:]')" = "FIXED_AUDIT_RECORD" ]; then\n  echo "1" > /logs/verifier/reward.txt\nelse\n  echo "0" > /logs/verifier/reward.txt\nfi\n`
  );

  if (extraTestFile) {
    fs.writeFileSync(path.join(taskDir, "tests", extraTestFile.name), extraTestFile.content);
  }

  return taskDir;
}

test("1. Plugin manifest (v0.3.0, zero hooks), ifaces.json SHA-256, and all 4 SKILL.md frontmatters are valid", () => {
  const pkg = JSON.parse(fs.readFileSync(path.join(ROOT, "package.json"), "utf8"));
  const ifaces = JSON.parse(fs.readFileSync(path.join(ROOT, "ifaces.json"), "utf8"));
  assert.equal(pkg.version, "0.3.0");
  assert.ok(pkg.files.includes("docs"), "package.json files must include docs/ for README SVGs");
  assert.ok(!pkg.files.includes("hooks"), "package.json files must not include removed hooks/");
  assert.equal(fs.existsSync(path.join(ROOT, "hooks")), false, "hooks/ directory must be removed");

  // Verify genuine penguin-gen-ifaces table format + SHA-256 hash integrity!
  const { hash, ...body } = ifaces;
  assert.match(hash, /^[0-9a-f]{64}$/, "ifaces.json must carry a 64-hex SHA-256 hash");
  const expectedHash = crypto.createHash("sha256").update(JSON.stringify(body)).digest("hex");
  assert.equal(hash, expectedHash, "ifaces.json SHA-256 hash must match body");
  assert.ok(ifaces.ifaces[`${pkg.name}#AutoBenchPlugin`], "Missing AutoBenchPlugin interface entry");
  assert.deepEqual(ifaces.plugin.modules, ["AutoBenchPlugin"]);

  const contributes = ifaces.modules.AutoBenchPlugin.contributes;
  assert.equal(contributes["PluginLibraryModule.hooks"], undefined, "No hardcoded pre_tool_use hook should be registered");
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
});

test("2. Workspace lifecycle separates Meta Design (:rw spec) from Clean Pipeline Execution (:ro spec) across V0 and V1+", () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "autobench-ws-"));
  const bundledSpec = path.join(ROOT, "skills/autobench-pipeline/references");
  const judgeSkillDir = path.join(ROOT, "skills/autobench-judge");

  const initRes = JSON.parse(
    execFileSync("node", [WS_SCRIPT, "init-project", tmp, bundledSpec, judgeSkillDir], { encoding: "utf8" })
  );
  assert.equal(initRes.ok, true);
  assert.ok(fs.existsSync(initRes.integrity_manifest));
  assert.ok(fs.existsSync(initRes.starter_snapshot));
  assert.ok(fs.existsSync(path.join(initRes.spec_dir, "00-global-rules.md")));
  assert.ok(fs.existsSync(path.join(initRes.spec_dir, "01-preprocess.md")));

  // In BOTH V0 and V1+, Meta Design mounts /spec/current :rw (to design high-standard V0 and evolve V1+),
  // while Clean Pipeline Execution mounts /spec/current :ro and NEVER mounts Meta workspace!
  const m0 = JSON.parse(execFileSync("node", [WS_SCRIPT, "init-meta-round", tmp, "v0"], { encoding: "utf8" }));
  assert.ok(m0.recommended_meta_design_mounts.some((m) => m.endsWith(":rw") && m.includes("/spec/current")));
  assert.ok(m0.recommended_pipeline_run_mounts.some((m) => m.endsWith(":ro") && m.includes("/spec/current")));
  assert.ok(!m0.recommended_pipeline_run_mounts.some((m) => m.includes("/workspaces/meta/")));
  assert.ok(fs.existsSync(m0.pipeline_scripts_dir));
  assert.ok(fs.existsSync(path.join(m0.pipeline_workspace, "stage_logs/review_calibration")));

  const snap0 = JSON.parse(execFileSync("node", [WS_SCRIPT, "snapshot-spec", tmp, "v0"], { encoding: "utf8" }));
  assert.equal(snap0.ok, true);
  assert.ok(snap0.files["01-preprocess.md"]);

  // Simulate Meta evolving 01-preprocess.md in v1, then restoring v0 cleanly (without touching 00-global-rules.md!)
  const p01 = path.join(initRes.spec_dir, "01-preprocess.md");
  const orig01 = fs.readFileSync(p01, "utf8");
  fs.writeFileSync(p01, orig01 + "\n# V1 evolution edit\n", "utf8");

  const m1 = JSON.parse(execFileSync("node", [WS_SCRIPT, "init-meta-round", tmp, "v1"], { encoding: "utf8" }));
  assert.equal(m1.readonly_history_dirs.length, 2);
  assert.ok(m1.recommended_meta_design_mounts.some((m) => m.endsWith(":rw") && m.includes("/spec/current")));
  assert.ok(m1.recommended_pipeline_run_mounts.some((m) => m.endsWith(":ro") && m.includes("/spec/current")));
  assert.ok(m1.recommended_meta_design_mounts.some((m) => m.endsWith(":ro") && m.includes("/pipeline/v0")));

  const restored = JSON.parse(execFileSync("node", [WS_SCRIPT, "restore-spec", tmp, "v0"], { encoding: "utf8" }));
  assert.equal(restored.ok, true);
  assert.ok(restored.restored_files.includes("01-preprocess.md"));
  assert.ok(!restored.restored_files.includes("00-global-rules.md"));
  assert.equal(fs.readFileSync(p01, "utf8"), orig01);

  // Fresh unique Judge folder per round, preserving prior folders on disk
  const j0 = JSON.parse(execFileSync("node", [WS_SCRIPT, "init-judge", tmp, "v0"], { encoding: "utf8" }));
  const j1 = JSON.parse(execFileSync("node", [WS_SCRIPT, "init-judge", tmp, "v1"], { encoding: "utf8" }));
  assert.notEqual(j0.judge_workspace, j1.judge_workspace);
  assert.ok(j1.preserved_prior_judge_folders.includes(path.basename(j0.judge_workspace)));
  assert.ok(fs.existsSync(j0.public_traces_dir) && fs.existsSync(j0.judge_private_dir));

  fs.rmSync(tmp, { recursive: true, force: true });
});

test("3. Post-round SHA-256 verify-integrity allows 01..05 edits and catches 00-global-rules or judge tampering", () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "autobench-int-"));
  const bundledSpec = path.join(ROOT, "skills/autobench-pipeline/references");
  const mockJudgeDir = path.join(tmp, "mock_judge_skill");
  fs.cpSync(path.join(ROOT, "skills/autobench-judge"), mockJudgeDir, { recursive: true });

  const initRes = JSON.parse(
    execFileSync("node", [WS_SCRIPT, "init-project", tmp, bundledSpec, mockJudgeDir], { encoding: "utf8" })
  );

  // Legitimate edit to 01-preprocess.md passes verify-integrity cleanly
  fs.appendFileSync(path.join(initRes.spec_dir, "01-preprocess.md"), "\n<!-- meta edit -->\n");
  const cleanCheck = JSON.parse(execFileSync("node", [WS_SCRIPT, "verify-integrity", tmp], { encoding: "utf8" }));
  assert.equal(cleanCheck.ok, true);
  assert.deepEqual(cleanCheck.violations, []);

  // Tampering with 00-global-rules.md AND mockJudgeDir/SKILL.md is deterministically caught!
  fs.appendFileSync(path.join(initRes.spec_dir, "00-global-rules.md"), "\n# tamper\n");
  fs.appendFileSync(path.join(mockJudgeDir, "SKILL.md"), "\n# tamper\n");
  let errOut = null;
  try {
    execFileSync("node", [WS_SCRIPT, "verify-integrity", tmp], { encoding: "utf8" });
  } catch (e) {
    errOut = JSON.parse(e.stdout);
  }
  assert.ok(errOut, "verify-integrity must exit non-zero on tampering");
  assert.equal(errOut.ok, false);
  assert.ok(errOut.violations.some((v) => v.target === "00-global-rules.md" && v.reason === "modified"));
  assert.ok(errOut.violations.some((v) => v.target === "autobench-judge/SKILL.md" && v.reason === "modified"));

  fs.rmSync(tmp, { recursive: true, force: true });
});

test("4. Harbor validator supports multi-stage Dockerfiles & delegated rewards, warns on .git, and rejects leaks", () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "autobench-harbor-"));
  const tasksDir = path.join(tmp, "harbor_tasks");
  const outDir = path.join(tmp, "published_benchmark");
  fs.mkdirSync(tasksDir);

  // Multi-stage Dockerfile + delegated reward write in test_outputs.py + env/.git warning
  const taskDir = makeHarborTask(tasksDir, "harness-multistage-001", {
    dockerfile:
      "FROM python:3.12-slim AS builder\nWORKDIR /srv/app\nCOPY workspace/ /srv/app/\nFROM builder AS runtime\nWORKDIR /srv/app\n",
    testSh: `#!/usr/bin/env bash\npython3 "$(dirname "$0")/test_outputs.py"\n`,
    extraTestFile: {
      name: "test_outputs.py",
      content: `from pathlib import Path\nPath('/logs/verifier').mkdir(parents=True, exist_ok=True)\nPath('/logs/verifier/reward.txt').write_text('1\\n')\n`,
    },
    envGitDir: true,
  });
  fs.mkdirSync(path.join(taskDir, "__pycache__"), { recursive: true });
  fs.writeFileSync(path.join(taskDir, "__pycache__/junk.pyc"), "junk");
  fs.mkdirSync(path.join(outDir, "CASE-999-stale-task"), { recursive: true });

  const out = execFileSync(
    "node",
    [VALIDATE_SCRIPT, tasksDir, "--publish", outDir, "--benchmark-id", "harness-autobench-v0", "--domain", "harness"],
    { encoding: "utf8" }
  );
  const parsed = JSON.parse(out);
  assert.equal(parsed.valid_tasks, 1);
  assert.equal(parsed.failed_tasks, 0);
  assert.ok(
    parsed.results[0].warnings.some((w) => w.includes(".git")),
    "Must warn when environment/ contains .git that will be stripped on publish"
  );
  assert.ok(fs.existsSync(path.join(outDir, "harbor_tasks/harness-multistage-001/task.toml")));
  assert.equal(fs.existsSync(path.join(outDir, "harbor_tasks/harness-multistage-001/__pycache__")), false);
  assert.equal(fs.existsSync(path.join(outDir, "CASE-999-stale-task")), false, "Stale CASE dirs must be cleaned");
  assert.ok(fs.existsSync(path.join(outDir, "benchmark_config.toml")));
  assert.ok(fs.existsSync(path.join(outDir, "manifest.json")));

  // Negative checks: untagged FROM, COPY tests, COPY ., COPY ./, JSON COPY ["."], empty solve.sh, symlink
  const badCases = [
    ["untagged-from", { dockerfile: "FROM python\nWORKDIR /app\n" }],
    ["copy-tests", { dockerfile: "FROM python:3.12-slim\nCOPY tests/ /app/tests/\n" }],
    ["copy-dot", { dockerfile: "FROM python:3.12-slim\nCOPY . /app\n" }],
    ["copy-dot-slash", { dockerfile: "FROM python:3.12-slim\nCOPY ./ /app\n" }],
    ["copy-json-dot", { dockerfile: 'FROM python:3.12-slim\nCOPY [".", "/app"]\n' }],
    ["empty-solve", { solveSh: "#!/usr/bin/env bash\n# only comments\n" }],
  ];
  for (const [id, opts] of badCases) {
    const badRoot = path.join(tmp, `bad_${id}`);
    fs.mkdirSync(badRoot);
    makeHarborTask(badRoot, id, opts);
    assert.throws(() => execFileSync("node", [VALIDATE_SCRIPT, badRoot], { stdio: "pipe" }), `Expected failure for ${id}`);
  }

  const symRoot = path.join(tmp, "bad_sym");
  fs.mkdirSync(symRoot);
  const symTask = makeHarborTask(symRoot, "sym-task");
  fs.symlinkSync("/etc/hosts", path.join(symTask, "environment/workspace/escape_link"));
  assert.throws(() => execFileSync("node", [VALIDATE_SCRIPT, symRoot], { stdio: "pipe" }), "Symlinks must be rejected");

  fs.rmSync(tmp, { recursive: true, force: true });
});

test("5. Sanity check verifies canonical /logs/verifier/reward.{txt,json}, --continuous, --timeout, and rejects false passes", () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "autobench-sanity-"));

  const goodTask = makeHarborTask(tmp, "sound-task", { extraEnvFile: true });
  const goodOut = JSON.parse(execFileSync("node", [SANITY_SCRIPT, "--local", "--timeout", "30", goodTask], { encoding: "utf8" }));
  assert.equal(goodOut.passed, true);
  assert.equal(goodOut.oracle_ok, true);
  assert.equal(goodOut.noop_ok, true);

  const jsonTask = makeHarborTask(tmp, "json-reward-task", {
    testSh: `#!/usr/bin/env bash\nmkdir -p /logs/verifier\nif [ -f answer.txt ] && [ "$(cat answer.txt)" = "350" ]; then echo '{"reward": 0.95}' > /logs/verifier/reward.json; else echo '{"reward": 0.05}' > /logs/verifier/reward.json; fi\n`,
  });
  const jsonOut = JSON.parse(execFileSync("node", [SANITY_SCRIPT, "--local", "--continuous", jsonTask], { encoding: "utf8" }));
  assert.equal(jsonOut.passed, true);

  // Empty reward.txt must FAIL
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

  // Free-pass No-op must FAIL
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

  // Dry-run reports dry_run_valid without falsely setting passed=true
  const dryOut = JSON.parse(execFileSync("node", [SANITY_SCRIPT, "--dry-run", goodTask], { encoding: "utf8" }));
  assert.equal(dryOut.dry_run_valid, true);
  assert.equal(dryOut.passed, null);

  fs.rmSync(tmp, { recursive: true, force: true });
});

test("6. Judge score-report handles tied ladder, [10%, 70%] band, needs_models metadata, and rejects NaN inputs", () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "autobench-judge-"));

  // 6a. Healthy cross-model ladder with tied frontier peers
  const healthyJson = path.join(tmp, "healthy.json");
  fs.writeFileSync(
    healthyJson,
    JSON.stringify({
      round_id: "v1",
      domain: "harness",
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
  assert.match(yamlHealthy, /strong_model_saturated: false/);
  assert.match(yamlHealthy, /strong_model_collapsed: false/);
  assert.match(yamlHealthy, /item_inversion_rate: 0\b/);
  assert.match(yamlHealthy, /auto_diagnostics: \[\]/);

  // 6b. Saturated strong model (> 70%) + <3 tiers diagnostic
  const satJson = path.join(tmp, "sat.json");
  fs.writeFileSync(
    satJson,
    JSON.stringify({
      round_id: "v0",
      domain: "harness",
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
  assert.match(yamlSat, /"strong_model_saturated_over_70pct"/);
  assert.match(yamlSat, /"insufficient_model_tiers_under_3"/);

  // 6c. needs_models preserves message & discovered_models
  const needsJson = path.join(tmp, "needs.json");
  fs.writeFileSync(
    needsJson,
    JSON.stringify({
      status: "needs_models",
      round_id: "v0",
      domain: "harness",
      message: "Only 2 usable models found; need >= 3 graded models.",
      discovered_models: ["gemini-4-argon", "gemini-3.5-flash"],
      tiers: [],
    })
  );
  const yamlNeeds = execFileSync("node", [SCORE_SCRIPT, needsJson], { encoding: "utf8" });
  assert.match(yamlNeeds, /status: "needs_models"/);
  assert.match(yamlNeeds, /message: "Only 2 usable models found/);
  assert.match(yamlNeeds, /"gemini-4-argon"/);

  // 6d. Non-finite string like "86%" must throw cleanly instead of printing NaN
  const nanJson = path.join(tmp, "nan.json");
  fs.writeFileSync(
    nanJson,
    JSON.stringify({
      status: "ok",
      round_id: "v0",
      tiers: [
        { name: "m1", expected_rank: 1, task_scores: [0, 0] },
        { name: "m2", expected_rank: 2, task_scores: [1, 0] },
        { name: "m3", expected_rank: 3, task_scores: [1, 0] },
      ],
      rubric_audit: { mode: "user", mean_quality_score: "86%", pass_rate: 0.8 },
    })
  );
  assert.throws(() => execFileSync("node", [SCORE_SCRIPT, nanJson], { stdio: "pipe" }), "Malformed percent string must fail");

  fs.rmSync(tmp, { recursive: true, force: true });
});

test("7. Skills and references contain zero stale hardcoded guard-hook references", () => {
  const skillsRoot = path.join(ROOT, "skills");
  const walk = (dir) => {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) walk(full);
      else if (entry.isFile() && /\.(md|mjs)$/.test(entry.name)) {
        const txt = fs.readFileSync(full, "utf8");
        assert.doesNotMatch(txt, /guard-isolation\.mjs|guard_state\.json|\bset-role\b|\bset-snapshot\b/, `Stale guard reference in ${full}`);
      }
    }
  };
  walk(skillsRoot);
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

test("9. Harbor validator enforces real independent_review and empirical_calibration under --require-calibration (rejecting estimated_band stubs)", () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "autobench-calgate-"));
  const tasksDir = path.join(tmp, "harbor_tasks");
  const calDir = path.join(tmp, "stage_logs", "review_calibration");
  const outDir = path.join(tmp, "published_benchmark");
  fs.mkdirSync(tasksDir, { recursive: true });
  fs.mkdirSync(calDir, { recursive: true });

  makeHarborTask(tasksDir, "harness-cal-check-001");

  // 9a. Stub-only estimated_band (no independent_review, no empirical_calibration) -> warning in non-strict mode, ERROR under --require-calibration!
  fs.writeFileSync(
    path.join(calDir, "harness-cal-check-001.json"),
    JSON.stringify({
      task_id: "harness-cal-check-001",
      self_review: { cross_artifact_consistency: "pass" },
      pre_calibration: { calibration_model: "penguin-go/gemini-3.8-flash", estimated_band: "healthy" },
    })
  );
  const nonStrict = JSON.parse(execFileSync("node", [VALIDATE_SCRIPT, tasksDir], { encoding: "utf8" }));
  assert.equal(nonStrict.valid_tasks, 1);
  assert.deepEqual(nonStrict.review_calibration_summary.stub_only_tasks, ["harness-cal-check-001"]);
  assert.ok(nonStrict.results[0].warnings.some((w) => w.includes("estimated_band")));

  let strictStubErr = null;
  try {
    execFileSync("node", [VALIDATE_SCRIPT, tasksDir, "--require-calibration", "--publish", outDir], { encoding: "utf8" });
  } catch (e) {
    strictStubErr = JSON.parse(e.stdout);
  }
  assert.ok(strictStubErr, "--require-calibration must fail on estimated_band stub");
  assert.equal(strictStubErr.failed_tasks, 1);
  assert.equal(strictStubErr.published_dir, null);
  assert.ok(strictStubErr.results[0].errors.some((e) => e.includes("estimated_band")));
  assert.ok(strictStubErr.results[0].errors.some((e) => e.includes("independent_review")));

  // 9b. independent_review verdict=revise must also be blocked under --require-calibration
  fs.writeFileSync(
    path.join(calDir, "harness-cal-check-001.json"),
    JSON.stringify({
      task_id: "harness-cal-check-001",
      independent_review: { executed: true, reviewer_id: "reviewer-subagent-1", verdict: "revise", findings: ["ambiguous flag"] },
      empirical_calibration: {
        executed: true,
        method: "docker_agent_rollout",
        models_tested: [{ model: "penguin-go/gemini-4-argon", reward: 1, passed: true }],
      },
    })
  );
  assert.throws(
    () => execFileSync("node", [VALIDATE_SCRIPT, tasksDir, "--require-calibration"], { stdio: "pipe" }),
    "verdict=revise must fail --require-calibration"
  );

  // 9c. Full real independent_review (pass) + real empirical_calibration (finite [0,1] rewards) passes and publishes cleanly!
  fs.writeFileSync(
    path.join(calDir, "harness-cal-check-001.json"),
    JSON.stringify({
      task_id: "harness-cal-check-001",
      independent_review: {
        executed: true,
        reviewer_id: "reviewer-subagent-1",
        verdict: "pass",
        findings: [],
        revisions_applied: ["clarified edge case"],
      },
      empirical_calibration: {
        executed: true,
        method: "docker_agent_rollout",
        models_tested: [
          { model: "penguin-go/gemini-3.8-flash", reward: 0, passed: false, failure_mode: "genuine_difficulty" },
          { model: "penguin-go/gemini-4-argon", reward: 1, passed: true, failure_mode: "none" },
        ],
        empirical_band: "healthy",
        action: "keep",
      },
    })
  );
  const strictOk = JSON.parse(
    execFileSync(
      "node",
      [VALIDATE_SCRIPT, tasksDir, "--review-calibration-dir", calDir, "--require-calibration", "--publish", outDir],
      { encoding: "utf8" }
    )
  );
  assert.equal(strictOk.valid_tasks, 1);
  assert.equal(strictOk.failed_tasks, 0);
  assert.equal(strictOk.review_calibration_summary.independent_review_passed, 1);
  assert.equal(strictOk.review_calibration_summary.empirical_calibration_passed, 1);
  assert.deepEqual(strictOk.review_calibration_summary.stub_only_tasks, []);
  assert.ok(fs.existsSync(path.join(outDir, "manifest.json")));

  fs.rmSync(tmp, { recursive: true, force: true });
});
