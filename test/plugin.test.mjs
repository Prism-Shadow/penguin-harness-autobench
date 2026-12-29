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

test("1. Plugin exposes three synthesis skills and references the external Judge", () => {
  const pkg = JSON.parse(fs.readFileSync(path.join(ROOT, "package.json"), "utf8"));
  const ifaces = JSON.parse(fs.readFileSync(path.join(ROOT, "ifaces.json"), "utf8"));
  assert.equal(pkg.version, "0.5.0");
  assert.ok(pkg.files.includes("docs"), "package.json files must include docs/ for README SVGs");
  assert.ok(!pkg.files.includes("hooks"), "package.json files must not include removed hooks/");
  assert.equal(fs.existsSync(path.join(ROOT, "hooks")), false, "hooks/ directory must be removed");
  assert.equal(
    fs.existsSync(path.join(ROOT, "skills/autobench-pipeline/scripts")),
    false,
    "skills/autobench-pipeline/scripts/ must be removed (zero hardcoded pipeline gatekeeper scripts)"
  );
  assert.equal(
    fs.existsSync(path.join(ROOT, "skills/autobench-judge")),
    false,
    "Do not bundle a second judge"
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
  assert.deepEqual(skills.map((skill) => skill.name), ["autobench-super", "autobench-pipeline", "autobench-meta"]);
  assert.match(card.quickStart.prompt, /benchmark-judge/);
  assert.match(card.quickStart.promptZh, /benchmark-judge/);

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

  const initRes = JSON.parse(
    execFileSync("node", [WS_SCRIPT, "init-project", tmp, bundledSpec], { encoding: "utf8" })
  );
  assert.equal(initRes.ok, true);
  assert.ok(fs.existsSync(initRes.integrity_manifest));
  assert.ok(fs.existsSync(initRes.starter_snapshot));
  assert.ok(fs.existsSync(path.join(initRes.spec_dir, "00-global-rules.md")));
  assert.ok(fs.existsSync(path.join(initRes.spec_dir, "01-preprocess.md")));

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

  const call = (...args) => JSON.parse(execFileSync("node", [WS_SCRIPT, args[0], tmp, ...args.slice(1)],
    { encoding: "utf8", stdio: "pipe" }));
  assert.throws(() => call("init-judge", "v0"), /nonempty/);
  for (const round of [m0, m1]) {
    fs.mkdirSync(path.join(round.pipeline_workspace, "published_benchmark", "harbor_tasks", "task"), {recursive: true});
  }
  const j0 = call("init-judge", "v0");
  assert.deepEqual(j0.recommended_docker_mounts, [
    `${j0.judge_workspace}:${j0.judge_workspace}:rw`,
    `${j0.benchmark_dir}:${j0.benchmark_dir}:ro`,
  ]);
  const protocol = path.join(tmp, ".autobench", "judge_protocol.md");
  fs.writeFileSync(protocol, "Optional user constraints");
  call("freeze-judge-protocol");
  const j1 = call("init-judge", "v1");
  assert.notEqual(j0.judge_workspace, j1.judge_workspace);
  assert.ok(j1.preserved_prior_judge_folders.includes(path.basename(j0.judge_workspace)));
  assert.equal(j0.public_traces_dir, path.join(j0.judge_workspace, "public_traces"));
  assert.ok(fs.existsSync(j0.public_traces_dir) && fs.existsSync(j0.judge_private_dir));
  assert.equal(j0.benchmark_dir, path.join(m0.pipeline_workspace, "published_benchmark"));
  assert.equal(j0.tasks_dir, path.join(j0.benchmark_dir, "harbor_tasks"));
  assert.ok(j1.recommended_docker_mounts.includes(`${protocol}:${protocol}:ro`));
  assert.ok(!j1.recommended_docker_mounts.some((m) => m.includes(j0.judge_workspace)));
  assert.ok(!m1.recommended_meta_design_mounts.some((m) => m.includes("/workspaces/judge/")));
  assert.ok(!m1.recommended_pipeline_run_mounts.some((m) => m.includes("/workspaces/judge/")));
  assert.throws(() => call("freeze-judge-protocol"), /already frozen/);
  assert.throws(() => call("init-project", bundledSpec), /already initialized/);

  fs.rmSync(tmp, { recursive: true, force: true });
});

test("3. Super sees document edits without blocking Judge or losing the comparison baseline", (t) => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "autobench-int-"));
  t.after(() => fs.rmSync(tmp, { recursive: true, force: true }));
  const bundledSpec = path.join(ROOT, "skills/autobench-pipeline/references");
  const call = (action, ...args) => JSON.parse(execFileSync("node", [WS_SCRIPT, action, tmp, ...args],
    { encoding: "utf8", stdio: "pipe" }));
  const initRes = call("init-project", bundledSpec);
  const rulesPath = path.join(initRes.spec_dir, "00-global-rules.md");
  const protocolPath = path.join(tmp, ".autobench", "judge_protocol.md");
  fs.writeFileSync(protocolPath, "# Common evaluation policy\n", "utf8");
  const freezeRes = call("freeze-judge-protocol");
  assert.match(freezeRes.judge_protocol_sha256, /^[0-9a-f]{64}$/);
  const baseline = fs.readFileSync(initRes.integrity_manifest, "utf8");

  for (const file of fs.readdirSync(initRes.spec_dir).filter((name) => /^0[1-5]-/.test(name))) {
    fs.appendFileSync(path.join(initRes.spec_dir, file), "\n<!-- meta edit -->\n");
  }
  assert.deepEqual(call("verify-integrity").changes, []);

  fs.appendFileSync(rulesPath, "\n");
  fs.appendFileSync(protocolPath, "\n## Model assignments\n");
  const check = call("verify-integrity");
  assert.equal(check.ok, true);
  assert.deepEqual(check.violations, []);
  assert.deepEqual(check.changes, [
    { target: "00-global-rules.md", reason: "modified" },
    { target: "judge_protocol.md", reason: "modified" },
  ]);
  const round = call("init-meta-round", "v0");
  fs.mkdirSync(path.join(round.pipeline_workspace, "published_benchmark/harbor_tasks/task"), { recursive: true });
  fs.writeFileSync(path.join(round.evaluation_dir, "run.sh"), "#!/bin/sh\n");
  assert.deepEqual(call("init-judge", "v0", "--generated").changes, check.changes);
  assert.equal(fs.readFileSync(initRes.integrity_manifest, "utf8"), baseline);

  fs.writeFileSync(rulesPath, "");
  fs.unlinkSync(protocolPath);
  assert.throws(() => call("verify-integrity"), (error) => {
    const result = JSON.parse(error.stdout);
    assert.equal(result.ok, false);
    assert.deepEqual(result.violations.map(v => v.target), ["00-global-rules.md", "judge_protocol.md"]);
    return true;
  });
  assert.throws(() => call("init-judge", "v0", "--generated"), /integrity check failed/);
});

test("4. Packaged coordinator links to the external repository without bundling a scorer or a version lock", (t) => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "autobench-pack-"));
  t.after(() => fs.rmSync(tmp, { recursive: true, force: true }));
  const [archive] = JSON.parse(execFileSync("npm", ["pack", "--ignore-scripts", "--json", "--pack-destination", tmp],
    { cwd: ROOT, encoding: "utf8" }));
  const files = archive.files.map((f) => f.path);
  const entry = "skills/autobench-super/SKILL.md";
  assert.ok(files.includes(entry));
  const skill = fs.readFileSync(path.join(ROOT, entry), "utf8");
  const sections = skill.split(/(?=^## )/m);
  const judgeStep = sections.find((s) => /^## .*\bevaluation\b/i.test(s));
  assert.ok(judgeStep, "Missing external evaluation instructions");
  assert.match(judgeStep, /\[Benchmark Judge\]\(https:\/\/github\.com\/Saigyouji-Yuyuko1000\/benchmark-judge\)/);
  assert.match(judgeStep, /AutoBench Super Agent/);
  assert.match(judgeStep, /run_subagent/);
  for (const section of sections) {
    if (section !== judgeStep) assert.doesNotMatch(section, /github\.com\/[^/]+\/benchmark-judge/);
  }
  assert.ok(!files.some((file) => file.endsWith(".py") || file.endsWith(".lock.json")));
  assert.ok(!files.some((file) => /(?:^|\/)(autobench-judge|benchmark-judge|__pycache__)\/|\/score\.py$/.test(file)));

  // Follow local documentation links in the distributed package. Starter stages
  // are copied into projects without the rest of the plugin.
  const starter = "skills/autobench-pipeline/references/";
  for (const file of files.filter((name) => name.endsWith(".md"))) {
    const text = fs.readFileSync(path.join(ROOT, file), "utf8");
    for (const [, href] of text.matchAll(/\]\(([^)#\s]+)(?:#[^)]*)?\)/g)) {
      if (/^\w+:/.test(href)) continue;
      const target = path.posix.join(path.posix.dirname(file), href);
      assert.ok(files.includes(target), `${file} links to unpackaged ${target}`);
      if (file.startsWith(starter)) assert.ok(target.startsWith(starter), `${file} depends on ${target}`);
    }
  }
});

test("5. Skills and references contain zero stale hardcoded guard-hook, pipeline gatekeeper, or legacy score-report references", () => {
  const skillsRoot = path.join(ROOT, "skills");
  const walk = (dir) => {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) walk(full);
      else if (entry.isFile() && /\.(md|mjs)$/.test(entry.name)) {
        const txt = fs.readFileSync(full, "utf8");
        assert.doesNotMatch(
          txt,
          /BENCHMARK_JUDGE_SKILL|benchmark-judge\.py|benchmark-judge\.lock|judge_report\.yaml|judging-charter|autobench-judge|3-ruler|model_ladder|guard-isolation\.mjs|guard_state\.json|\bset-role\b|\bset-snapshot\b|validate-harbor\.mjs|check-sanity\.mjs|--require-calibration|score-report\.mjs|judge_raw_inputs\.json|rubric-audit\.md|partial-order\.md|rsi-transfer\.md/,
          `Stale hardcoded guard, pipeline gatekeeper, or removed Judge script reference in ${full}`
        );
      }
    }
  };
  walk(skillsRoot);
});

test("6. Existing v3 workspaces keep their policy, setup sessions and public trace handoff without a local Judge", (t) => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "autobench-legacy-"));
  t.after(() => fs.rmSync(tmp, { recursive: true, force: true }));
  const call = (action, ...args) => JSON.parse(execFileSync("node", [WS_SCRIPT, action, tmp, ...args],
    { encoding: "utf8", stdio: "pipe" }));
  const init = call("init-project", path.join(ROOT, "skills/autobench-pipeline/references"));
  const policy = path.join(tmp, ".autobench", "judge_protocol.md");
  fs.writeFileSync(policy, "Run-specific constraints");
  call("freeze-judge-protocol");
  const manifest = JSON.parse(fs.readFileSync(init.integrity_manifest, "utf8"));
  fs.writeFileSync(init.integrity_manifest, JSON.stringify({
    ...manifest, schema_version: 3, judge_skill_dir: path.join(tmp, "retired"),
    judge_skill_hashes: { "SKILL.md": "old" },
  }));
  for (const role of ["setup", "protocol"]) {
    const session = call("init-judge", role);
    assert.equal(session.benchmark_dir, null);
    assert.deepEqual(session.recommended_docker_mounts, [
      `${session.judge_workspace}:${session.judge_workspace}:rw`, `${policy}:${policy}:ro`,
    ]);
  }
  const { pipeline_workspace } = call("init-meta-round", "v0");
  const tasks = path.join(pipeline_workspace, "published_benchmark", "harbor_tasks");
  fs.mkdirSync(tasks);
  fs.writeFileSync(path.join(tasks, "README.md"), "No tasks yet");
  assert.throws(() => call("init-judge", "v0"), /nonempty/);
  fs.mkdirSync(path.join(tasks, "first-task"));
  const first = call("init-judge", "v0");
  assert.equal(first.evaluation_dir, null);
  const trace = path.join(first.public_traces_dir, "trace.json");
  fs.writeFileSync(trace, "{}");
  const fresh = call("init-judge", "v0");
  assert.notEqual(first.judge_workspace, fresh.judge_workspace);
  assert.deepEqual(fs.readdirSync(fresh.public_traces_dir), []);
  assert.equal(fs.readFileSync(trace, "utf8"), "{}");
  fs.appendFileSync(policy, "changed");
  assert.deepEqual(call("init-judge", "v0").changes, [{ target: "judge_protocol.md", reason: "modified" }]);
  fs.unlinkSync(policy);
  assert.throws(() => call("init-judge", "v0"), /integrity check failed/);
});

test("7. Natural numeric round sorting orders v2 before v10", () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "autobench-sort-"));
  for (const r of ["v0", "v1", "v2", "v9", "v10"]) {
    execFileSync("node", [WS_SCRIPT, "init-versioned", tmp, "pipeline", r], { encoding: "utf8" });
  }
  const v11 = JSON.parse(execFileSync("node", [WS_SCRIPT, "init-versioned", tmp, "pipeline", "v11"], { encoding: "utf8" }));
  const names = v11.readonly_history_dirs.map((p) => path.basename(p));
  assert.deepEqual(names, ["v0", "v1", "v2", "v9", "v10"]);
  fs.rmSync(tmp, { recursive: true, force: true });
});

test("8. Meta can read current review findings and record a decision without editing worker tasks", (t) => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "autobench-review-"));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const call = (action, ...args) => JSON.parse(execFileSync("node", [WS_SCRIPT, action, root, ...args],
    { encoding: "utf8", stdio: "pipe" }));
  const init = call("init-project", path.join(ROOT, "skills/autobench-pipeline/references"));
  const rules = path.join(init.spec_dir, "00-global-rules.md");
  const pilot = call("init-meta-round", "v0");
  const log = path.join(pilot.pipeline_workspace, "stage_logs", "review_calibration");
  fs.writeFileSync(path.join(log, "finding.json"), '{"task":"pilot","revision":1}');
  const next = call("init-meta-round", "v1");

  for (const round of [pilot, next]) {
    const plan = round.recommended_meta_review_mounts;
    const evidence = path.join(round.pipeline_workspace, "stage_logs", "review_calibration");
    assert.ok(fs.statSync(evidence).isDirectory());
    assert.deepEqual(new Set(plan), new Set([
      `${round.spec_dir}:${round.spec_dir}:ro`,
      `${round.pipeline_scripts_dir}:${round.pipeline_scripts_dir}:ro`,
      `${evidence}:${evidence}:ro`,
      `${round.meta_workspace}:${round.meta_workspace}:rw`,
    ]));
    assert.ok(round.recommended_meta_design_mounts.includes(`${rules}:${rules}:ro`));
    assert.ok(round.recommended_pipeline_run_mounts.includes(`${round.pipeline_scripts_dir}:${round.pipeline_scripts_dir}:ro`));
    assert.deepEqual(round.recommended_docker_mounts, round.recommended_meta_design_mounts);
  }

  // Reopening a pilot must preserve its evidence and exclude future rounds.
  const resumed = call("init-meta-round", "v0");
  assert.deepEqual(resumed.readonly_history_dirs, []);
  assert.deepEqual(resumed.recommended_meta_review_mounts, pilot.recommended_meta_review_mounts);
  assert.equal(JSON.parse(fs.readFileSync(path.join(log, "finding.json"), "utf8")).revision, 1);
  assert.equal(call("verify-integrity").ok, true);
});

test("9. Judge receives the read-only Evaluation configuration used for calibration", (t) => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "autobench-evaluation-"));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const call = (action, ...args) => JSON.parse(execFileSync("node", [WS_SCRIPT, action, root, ...args],
    { encoding: "utf8", stdio: "pipe" }));
  call("init-project", path.join(ROOT, "skills/autobench-pipeline/references"));
  const pilot = call("init-meta-round", "v0");
  const dir = pilot.evaluation_dir;
  const release = path.join(pilot.pipeline_workspace, "published_benchmark");
  assert.equal(dir, path.join(release, "evaluation"));
  assert.ok(pilot.recommended_meta_design_mounts.includes(`${dir}:${dir}:rw`));
  assert.ok(!pilot.recommended_meta_design_mounts.includes(`${release}:${release}:rw`));
  assert.ok(pilot.recommended_pipeline_run_mounts.includes(`${dir}:${dir}:ro`));
  fs.mkdirSync(path.join(release, "harbor_tasks", "pilot"), { recursive: true });
  assert.throws(() => call("init-judge", "v0", "--generated"), /Evaluation command in evaluation\//);
  fs.rmdirSync(dir);
  assert.throws(() => call("init-judge", "v0", "--generated"), /Evaluation command in evaluation\//);
  fs.mkdirSync(dir);
  const config = { reasoning_level: "max", max_turns: 12, timeout_sec: 900 };
  fs.writeFileSync(path.join(dir, "config.json"), JSON.stringify(config));
  const readConfig = (round) => JSON.parse(fs.readFileSync(path.join(round.evaluation_dir, "config.json"), "utf8"));

  const judge = call("init-judge", "v0", "--generated");
  assert.equal(judge.evaluation_dir, dir);
  assert.deepEqual(readConfig(judge), config);
  assert.ok(judge.recommended_docker_mounts.includes(`${release}:${release}:ro`));
  assert.ok(!judge.recommended_docker_mounts.some((m) => m.includes("pipeline_scripts")));
  const next = call("init-meta-round", "v1");
  assert.notEqual(next.evaluation_dir, dir);
  assert.deepEqual(fs.readdirSync(next.evaluation_dir), []);
  const resumed = call("init-meta-round", "v0");
  assert.deepEqual(readConfig(resumed), config);
});
