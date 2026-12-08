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

test("1. Plugin manifest (v0.4.0, zero hooks, zero pipeline gatekeeper scripts), ifaces.json SHA-256, and all 4 SKILL.md frontmatters are valid", () => {
  const pkg = JSON.parse(fs.readFileSync(path.join(ROOT, "package.json"), "utf8"));
  const ifaces = JSON.parse(fs.readFileSync(path.join(ROOT, "ifaces.json"), "utf8"));
  assert.equal(pkg.version, "0.4.0");
  assert.ok(pkg.files.includes("docs"), "package.json files must include docs/ for README SVGs");
  assert.ok(!pkg.files.includes("hooks"), "package.json files must not include removed hooks/");
  assert.equal(fs.existsSync(path.join(ROOT, "hooks")), false, "hooks/ directory must be removed");
  assert.equal(
    fs.existsSync(path.join(ROOT, "skills/autobench-pipeline/scripts")),
    false,
    "skills/autobench-pipeline/scripts/ must be removed (zero hardcoded pipeline gatekeeper scripts)"
  );

  // Verify genuine penguin-gen-ifaces table format + SHA-256 hash integrity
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

  // Tampering with 00-global-rules.md AND mockJudgeDir/SKILL.md is deterministically caught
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

test("4. Judge score-report handles tied ladder, [10%, 70%] band, needs_models metadata, and rejects NaN inputs", () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "autobench-judge-"));

  // 4a. Healthy cross-model ladder with tied frontier peers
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

  // 4b. Saturated strong model (> 70%) + <3 tiers diagnostic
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

  // 4c. needs_models preserves message & discovered_models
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

  // 4d. Non-finite string like "86%" must throw cleanly instead of printing NaN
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

test("5. Skills and references contain zero stale hardcoded guard-hook or pipeline gatekeeper script references", () => {
  const skillsRoot = path.join(ROOT, "skills");
  const walk = (dir) => {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) walk(full);
      else if (entry.isFile() && /\.(md|mjs)$/.test(entry.name)) {
        const txt = fs.readFileSync(full, "utf8");
        assert.doesNotMatch(
          txt,
          /guard-isolation\.mjs|guard_state\.json|\bset-role\b|\bset-snapshot\b|validate-harbor\.mjs|check-sanity\.mjs|--require-calibration/,
          `Stale hardcoded guard or pipeline gatekeeper reference in ${full}`
        );
      }
    }
  };
  walk(skillsRoot);
});

test("6. Natural numeric round sorting orders v2 before v10", () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "autobench-sort-"));
  for (const r of ["v0", "v1", "v2", "v9", "v10"]) {
    execFileSync("node", [WS_SCRIPT, "init-versioned", tmp, "pipeline", r], { encoding: "utf8" });
  }
  const v11 = JSON.parse(execFileSync("node", [WS_SCRIPT, "init-versioned", tmp, "pipeline", "v11"], { encoding: "utf8" }));
  const names = v11.readonly_history_dirs.map((p) => path.basename(p));
  assert.deepEqual(names, ["v0", "v1", "v2", "v9", "v10"]);
  fs.rmSync(tmp, { recursive: true, force: true });
});

test("7. Judge score-report natively aggregates @3 task_trials into avg@3, pass@3, and pass^3", () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "autobench-at3-"));
  const at3Json = path.join(tmp, "at3.json");
  fs.writeFileSync(
    at3Json,
    JSON.stringify({
      status: "ok",
      round_id: "v0",
      domain: "harness",
      runs_per_task: 3,
      tiers: [
        { name: "weak", expected_rank: 1, task_trials: [[0, 0, 0], [0, 0, 0], [1, 0, 0], [0, 0, 0]] },
        { name: "mid", expected_rank: 2, task_trials: [[1, 1, 0], [0, 1, 0], [1, 1, 1], [0, 0, 0]] },
        { name: "strong", expected_rank: 3, task_trials: [[1, 1, 1], [1, 1, 0], [1, 1, 1], [0, 0, 0]] },
      ],
      rsi_transfer: { enabled: false },
      rubric_audit: { mode: "user", mean_quality_score: 0.9, pass_rate: 0.85, top_defect_tags: [] },
    })
  );
  const yamlOut = execFileSync("node", [SCORE_SCRIPT, at3Json], { encoding: "utf8" });
  assert.match(yamlOut, /runs_per_task: 3\b/);
  assert.match(yamlOut, /kendall_tau: 1\b/);
  assert.match(yamlOut, /"weak": 0\.0833\b/);
  assert.match(yamlOut, /"mid": 0\.5\b/);
  assert.match(yamlOut, /"strong": 0\.6667\b/);
  assert.match(yamlOut, /strongest_tier_pass_rate: 0\.6667\b/);
  assert.match(yamlOut, /strong_model_saturated: false/);
  assert.match(yamlOut, /pass_at_3_by_tier:/);
  assert.match(yamlOut, /pass_all_3_by_tier:/);
  fs.rmSync(tmp, { recursive: true, force: true });
});
