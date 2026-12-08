#!/usr/bin/env node
/**
 * AutoBench Harbor 1.0 Task Validator & Self-Contained Benchmark Publisher.
 * Pure Node.js built-ins only.
 *
 * Usage:
 *   node validate-harbor.mjs <harbor_tasks_dir>
 *     [--review-calibration-dir <dir>] [--require-calibration]
 *     [--publish <out_dir> | --emit-penguin <out_dir>]
 *     [--benchmark-id <id>] [--domain <domain>]
 */

import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";

const REQUIRED_FILES = [
  "task.toml",
  "instruction.md",
  "environment/Dockerfile",
  "solution/solve.sh",
  "tests/test.sh",
];

const IGNORED_DIRS = new Set(["mill", ".git", "__pycache__", "node_modules"]);

function tomlStr(val) {
  return JSON.stringify(String(val ?? ""));
}

function sha256File(filePath) {
  const hash = crypto.createHash("sha256");
  hash.update(fs.readFileSync(filePath));
  return hash.digest("hex");
}

function walkFilesAndDetectSymlinks(dir, baseDir = dir) {
  const files = [];
  const symlinks = [];
  const strippedDirs = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    const rel = path.relative(baseDir, full).replace(/\\/g, "/");
    if (entry.isSymbolicLink()) {
      symlinks.push(rel);
      continue;
    }
    if (entry.isDirectory()) {
      if (IGNORED_DIRS.has(entry.name)) {
        strippedDirs.push(rel);
        continue;
      }
      const sub = walkFilesAndDetectSymlinks(full, baseDir);
      files.push(...sub.files);
      symlinks.push(...sub.symlinks);
      strippedDirs.push(...sub.strippedDirs);
    } else if (entry.isFile()) {
      files.push(rel);
    }
  }
  files.sort();
  symlinks.sort();
  strippedDirs.sort();
  return { files, symlinks, strippedDirs };
}

function copyFilteredDir(srcDir, destDir) {
  fs.mkdirSync(destDir, { recursive: true });
  for (const entry of fs.readdirSync(srcDir, { withFileTypes: true })) {
    if (entry.isSymbolicLink()) continue;
    const src = path.join(srcDir, entry.name);
    const dst = path.join(destDir, entry.name);
    if (entry.isDirectory()) {
      if (IGNORED_DIRS.has(entry.name)) continue;
      copyFilteredDir(src, dst);
    } else if (entry.isFile()) {
      fs.copyFileSync(src, dst);
      fs.chmodSync(dst, fs.statSync(src).mode);
    }
  }
}

function parseArgs(argv) {
  const opts = {
    tasksDir: null,
    emitDir: null,
    benchmarkId: "autobench-v0",
    domain: "general",
    reviewCalDir: null,
    requireCalibration: false,
  };
  const requireVal = (flag, idx) => {
    const val = argv[idx];
    if (!val || val.startsWith("-")) {
      throw new Error(`Flag '${flag}' requires a value.`);
    }
    return val;
  };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === "--publish" || a === "--emit-penguin") {
      opts.emitDir = requireVal(a, ++i);
    } else if (a === "--benchmark-id") {
      opts.benchmarkId = requireVal(a, ++i);
    } else if (a === "--domain") {
      opts.domain = requireVal(a, ++i);
    } else if (a === "--review-calibration-dir") {
      opts.reviewCalDir = requireVal(a, ++i);
    } else if (a === "--require-calibration") {
      opts.requireCalibration = true;
    } else if (!a.startsWith("-") && !opts.tasksDir) {
      opts.tasksDir = a;
    }
  }
  return opts;
}

function validateReviewAndCalibration(reviewCalDir, taskId, requireStrict) {
  const issues = [];
  const status = {
    present: false,
    independent_review_ok: false,
    empirical_calibration_ok: false,
    stub_only: false,
  };

  if (!reviewCalDir) {
    if (requireStrict) {
      issues.push("Missing --review-calibration-dir (or sibling stage_logs/review_calibration) required by --require-calibration.");
    }
    return { status, issues };
  }

  const logPath = path.join(reviewCalDir, `${taskId}.json`);
  if (!fs.existsSync(logPath) || !fs.statSync(logPath).isFile()) {
    issues.push(`Missing review/calibration log: ${path.basename(logPath)}`);
    return { status, issues };
  }
  status.present = true;

  let data;
  try {
    data = JSON.parse(fs.readFileSync(logPath, "utf8"));
  } catch (err) {
    issues.push(`Malformed JSON in review/calibration log ${path.basename(logPath)}: ${err.message}`);
    return { status, issues };
  }

  // 1. Check Independent Review (distinct reviewer sub-agent, verdict == pass)
  const rev = data?.independent_review;
  if (!rev || typeof rev !== "object" || rev.executed !== true) {
    issues.push("Missing real independent_review (must set independent_review.executed = true from an independent Reviewer sub-agent, not author self-review).");
  } else {
    if (typeof rev.reviewer_id !== "string" || rev.reviewer_id.trim().length === 0) {
      issues.push("independent_review.reviewer_id must be a non-empty reviewer session/agent identifier.");
    }
    if (rev.verdict !== "pass") {
      issues.push(`independent_review.verdict is '${rev.verdict ?? "missing"}' (must be 'pass' after applying revisions before publishing).`);
    }
    if (
      typeof rev.reviewer_id === "string" &&
      rev.reviewer_id.trim().length > 0 &&
      rev.verdict === "pass"
    ) {
      status.independent_review_ok = true;
    }
  }

  // 2. Check Empirical Calibration (real container rollout with finite [0, 1] rewards — reject estimated_band stubs!)
  const cal = data?.empirical_calibration;
  const hasStubGuess = Boolean(data?.pre_calibration?.estimated_band) && !(cal && cal.executed === true);
  if (hasStubGuess) {
    status.stub_only = true;
    issues.push("Found hand-written pre_calibration.estimated_band stub without real empirical_calibration.executed = true rollout!");
  } else if (!cal || typeof cal !== "object" || cal.executed !== true) {
    issues.push("Missing real empirical_calibration (must set empirical_calibration.executed = true with actual Harbor/Docker solver rollout results).");
  } else if (!Array.isArray(cal.models_tested) || cal.models_tested.length === 0) {
    issues.push("empirical_calibration.models_tested must be a non-empty array of actual tested model runs.");
  } else {
    let allModelsValid = true;
    for (const [idx, m] of cal.models_tested.entries()) {
      if (!m || typeof m !== "object" || typeof m.model !== "string" || m.model.trim().length === 0) {
        issues.push(`empirical_calibration.models_tested[${idx}] missing non-empty 'model' identifier.`);
        allModelsValid = false;
      }
      if (typeof m?.reward !== "number" || !Number.isFinite(m.reward) || m.reward < 0 || m.reward > 1) {
        issues.push(`empirical_calibration.models_tested[${idx}] must have finite numeric 'reward' in [0, 1].`);
        allModelsValid = false;
      }
    }
    if (allModelsValid) {
      status.empirical_calibration_ok = true;
    }
  }

  return { status, issues };
}

function stripDockerfileCommentsAndContinuations(raw) {
  const rawLines = raw.split(/\r?\n/);
  const logical = [];
  let buf = "";
  for (const line of rawLines) {
    const trimmed = line.trim();
    if (!buf && (!trimmed || trimmed.startsWith("#"))) continue;
    if (trimmed.endsWith("\\")) {
      buf += trimmed.slice(0, -1) + " ";
    } else {
      buf += trimmed;
      logical.push(buf.trim());
      buf = "";
    }
  }
  if (buf.trim()) logical.push(buf.trim());
  return logical;
}

function parseTaskTomlBudget(toml) {
  const lines = toml
    .split(/\r?\n/)
    .map((l) => l.replace(/#.*$/, "").trim())
    .filter(Boolean);
  let section = "";
  let cpus = 2;
  let memoryMb = 4096;
  for (const l of lines) {
    const sec = l.match(/^\[([a-z0-9_.-]+)\]$/i);
    if (sec) {
      section = sec[1].toLowerCase();
      continue;
    }
    if (section === "environment") {
      const mCpu = l.match(/^cpus\s*=\s*(\d+)/i);
      if (mCpu) cpus = Number(mCpu[1]);
      const mMem = l.match(/^memory_mb\s*=\s*(\d+)/i);
      if (mMem) memoryMb = Number(mMem[1]);
    }
  }
  return { cpus, ramGb: Math.max(1, Math.ceil(memoryMb / 1024)) };
}

function validateTask(taskDir, taskId) {
  const errors = [];
  const warnings = [];

  if (!/^[a-z0-9][a-z0-9._-]*$/.test(taskId)) {
    errors.push(`Invalid task_id '${taskId}' (use lowercase alphanumeric, hyphen, underscore, dot).`);
  }

  for (const rel of REQUIRED_FILES) {
    const p = path.join(taskDir, rel);
    if (!fs.existsSync(p) || fs.lstatSync(p).isSymbolicLink() || !fs.statSync(p).isFile()) {
      errors.push(`Missing required Harbor file: ${rel}`);
    }
  }
  if (errors.length > 0) return { taskId, ok: false, errors, warnings, hashes: {}, budget: { cpus: 2, ramGb: 4 } };

  // 0. Reject any symlinks anywhere inside the task directory (prevents anti-leakage bypasses)
  const { files, symlinks, strippedDirs } = walkFilesAndDetectSymlinks(taskDir);
  if (symlinks.length > 0) {
    errors.push(`Symlinks are forbidden inside Harbor tasks: ${symlinks.join(", ")}`);
  }
  for (const rel of strippedDirs) {
    if (rel.startsWith("environment/") && /(\/|^)(\.git|node_modules)$/.test(rel)) {
      warnings.push(
        `environment/ contains '${rel}', which is stripped during --publish; initialize git repos or install packages in Dockerfile RUN steps instead.`
      );
    }
  }

  // 1. Validate task.toml required sections (stripping comments)
  const toml = fs.readFileSync(path.join(taskDir, "task.toml"), "utf8");
  const tomlActiveLines = toml
    .split(/\r?\n/)
    .map((l) => l.replace(/#.*$/, "").trim())
    .filter(Boolean);
  if (!tomlActiveLines.some((l) => /^version\s*=\s*["']1\.0["']$/.test(l))) {
    errors.push(`task.toml missing version = "1.0"`);
  }
  for (const section of ["[metadata]", "[verifier]", "[agent]", "[environment]"]) {
    if (!tomlActiveLines.includes(section)) {
      errors.push(`task.toml missing required section ${section}`);
    }
  }
  const budget = parseTaskTomlBudget(toml);

  // 2. Validate instruction.md non-empty & zero verifier/solution leakage
  const instr = fs.readFileSync(path.join(taskDir, "instruction.md"), "utf8").trim();
  if (instr.length < 20) {
    errors.push("instruction.md is unexpectedly short (<20 chars).");
  }
  if (/\/logs\/verifier\/reward|solution\/solve\.sh|tests\/test\.sh|tests\/test_outputs|VERIFIER_LOG_DIR|mill\/(traps|alternatives)/i.test(instr)) {
    errors.push("instruction.md leaks internal verifier/solution paths.");
  }

  // 3. Validate Dockerfile hygiene & anti-leakage (comment/continuation & multi-stage aware)
  const dockerfile = fs.readFileSync(path.join(taskDir, "environment/Dockerfile"), "utf8");
  const dockerCmds = stripDockerfileCommentsAndContinuations(dockerfile);
  const fromLines = dockerCmds.filter((l) => /^FROM\s+/i.test(l));
  if (fromLines.length === 0) {
    errors.push("environment/Dockerfile missing FROM statement.");
  }
  const declaredStages = new Set();
  for (const fl of fromLines) {
    const imgMatch = fl.match(/^FROM\s+(?:--platform=\S+\s+)?(\S+)(?:\s+AS\s+([a-z0-9._-]+))?/i);
    const img = imgMatch ? imgMatch[1] : "";
    const alias = imgMatch && imgMatch[2] ? imgMatch[2].toLowerCase() : null;
    const isPriorStage = img && declaredStages.has(img.toLowerCase());
    if (/:latest$/i.test(img)) {
      errors.push(`environment/Dockerfile uses floating ':latest' tag (${fl}); pin version or digest.`);
    } else if (
      img &&
      !isPriorStage &&
      img.toLowerCase() !== "scratch" &&
      !img.includes(":") &&
      !img.includes("@sha256:") &&
      !img.startsWith("$")
    ) {
      errors.push(`environment/Dockerfile uses untagged image (${fl}); pin an explicit version or @sha256 digest.`);
    }
    if (alias) declaredStages.add(alias);
  }
  for (const cmd of dockerCmds) {
    if (/^(COPY|ADD)\s+/i.test(cmd)) {
      if (/(^|[\s"'\[,])(\.\/)?(tests|solution|mill)(\/|$|[\s"',\]])/i.test(cmd)) {
        errors.push(`environment/Dockerfile copies hidden tests/, solution/, or mill/ into agent image (${cmd})!`);
      }
      const isBroadContext =
        /^(COPY|ADD)\s+(?:--\S+\s+)*(\.\/?\s|\.\.\/)/i.test(cmd) ||
        /^(COPY|ADD)\s+(?:--\S+\s+)*\[\s*["'](\.\/?|\.\.\/[^"']*)["']\s*,/i.test(cmd);
      if (isBroadContext) {
        errors.push(`environment/Dockerfile copies parent or broad '.' context (${cmd}); copy only explicit agent fixtures.`);
      }
    }
    if (/^WORKDIR\s+\/testbed(\s|$)/i.test(cmd)) {
      warnings.push("Dockerfile uses cliché WORKDIR /testbed; prefer domain-authentic workdir.");
    }
  }

  // 4. Validate solution/solve.sh non-empty & tests/ writes Harbor reward file (direct or via helper script)
  const solveSh = fs
    .readFileSync(path.join(taskDir, "solution/solve.sh"), "utf8")
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l && !l.startsWith("#"));
  if (solveSh.length === 0) {
    errors.push("solution/solve.sh has no executable commands.");
  }

  const testsDir = path.join(taskDir, "tests");
  const testScripts = fs
    .readdirSync(testsDir, { withFileTypes: true })
    .filter((e) => e.isFile() && /\.(sh|py|js|mjs|ts|rb)$/i.test(e.name))
    .map((e) => path.join(testsDir, e.name));
  const writesReward = testScripts.some((scriptPath) =>
    fs
      .readFileSync(scriptPath, "utf8")
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter((l) => l && !l.startsWith("#") && !l.startsWith("//"))
      .some((l) => /reward\.(txt|json)/i.test(l))
  );
  if (!writesReward) {
    errors.push("tests/test.sh (or a helper script in tests/) must write /logs/verifier/reward.txt or reward.json.");
  }

  // 5. Compute SHA-256 manifest of agent/verifier Harbor files
  const hashes = {};
  for (const rel of files) {
    hashes[rel] = sha256File(path.join(taskDir, rel));
  }

  return { taskId, ok: errors.length === 0, errors, warnings, hashes, budget, instructionPreview: instr.slice(0, 200) };
}

function publishHarborBundle(tasksDir, emitDir, benchmarkId, domain, results) {
  fs.mkdirSync(emitDir, { recursive: true });
  const nowIso = new Date().toISOString();

  // Cleanly publish self-contained `harbor_tasks/` (stripping sidecars/git so hashes match 1:1!)
  const outHarborDir = path.join(emitDir, "harbor_tasks");
  fs.rmSync(outHarborDir, { recursive: true, force: true });
  fs.mkdirSync(outHarborDir, { recursive: true });

  // Clean stale CASE-* dirs before writing fresh optional wrappers
  for (const entry of fs.readdirSync(emitDir, { withFileTypes: true })) {
    if (entry.isDirectory() && /^CASE-\d+-/.test(entry.name)) {
      fs.rmSync(path.join(emitDir, entry.name), { recursive: true, force: true });
    }
  }

  const benchToml = [
    `id = ${tomlStr(benchmarkId)}`,
    `title = ${tomlStr(`AutoBench (${benchmarkId})`)}`,
    `title_zh = ${tomlStr(`AutoBench 自动合成 Harbor 基准（${benchmarkId}）`)}`,
    `description = ${tomlStr(`AutoBench synthesized Harbor 1.0 benchmark (${results.length} tasks, domain: ${domain}) validated by Harbor schema and anti-leakage checks.`)}`,
    `description_zh = ${tomlStr(`AutoBench 自动合成的 Harbor 1.0 基准（共 ${results.length} 题，领域：${domain}），经 Harbor 规范与防泄题校验。`)}`,
    `version = "0.1.0"`,
    `last_update = ${tomlStr(nowIso)}`,
    `status = "published"`,
    `data_url = "./harbor_tasks"`,
    "",
    "[author]",
    'name = "AutoBench"',
    'homepage = "https://github.com/Prism-Shadow"',
    "",
  ].join("\n");
  fs.writeFileSync(path.join(emitDir, "benchmark_config.toml"), benchToml, "utf8");

  const manifest = {
    schema_version: 1,
    format: "harbor-1.0",
    benchmark_id: benchmarkId,
    domain,
    generated_at: nowIso,
    task_count: results.length,
    tasks: {},
  };

  results.forEach((res, idx) => {
    // Copy validated task cleanly into `published_benchmark/harbor_tasks/<taskId>/`
    copyFilteredDir(path.join(tasksDir, res.taskId), path.join(outHarborDir, res.taskId));

    const num = String(idx + 1).padStart(3, "0");
    const caseId = `CASE-${num}-${res.taskId}`;
    const caseDir = path.join(emitDir, caseId);
    fs.mkdirSync(path.join(caseDir, "statement"), { recursive: true });
    fs.mkdirSync(path.join(caseDir, "rubric"), { recursive: true });

    const taskConfig = [
      `id = ${tomlStr(caseId)}`,
      `title = ${tomlStr(res.taskId)}`,
      `description = ${tomlStr(`AutoBench Harbor task ${res.taskId} (${domain}).`)}`,
      "",
      "[budget]",
      `cpus = ${res.budget.cpus}`,
      `ram = ${res.budget.ramGb}`,
      "gpus = 0",
      "",
    ].join("\n");
    fs.writeFileSync(path.join(caseDir, "task_config.toml"), taskConfig, "utf8");

    const origInstruction = fs.readFileSync(path.join(tasksDir, res.taskId, "instruction.md"), "utf8");
    const statementMd = [
      `# ${res.taskId}`,
      "",
      origInstruction.trim(),
      "",
      "## Harbor 1.0 Task Directory",
      "",
      `- Path: \`harbor_tasks/${res.taskId}\``,
      "- Verifier reward output: `/logs/verifier/reward.txt` (or `reward.json`)",
      "",
    ].join("\n");
    fs.writeFileSync(path.join(caseDir, "statement", "README.md"), statementMd, "utf8");

    const rubricMd = [
      "# Scoring Rubric (Harbor 1.0)",
      "",
      `Normalized Harbor verifier reward in \`[0, 1]\` from \`/logs/verifier/reward.txt\` (or \`reward.json\`) for \`${res.taskId}\`.`,
      "Missing, unparseable, skipped, or crashed verifier runs score 0.",
      "",
    ].join("\n");
    fs.writeFileSync(path.join(caseDir, "rubric", "README.md"), rubricMd, "utf8");

    manifest.tasks[res.taskId] = {
      case_id: caseId,
      harbor_path: `harbor_tasks/${res.taskId}`,
      files: res.hashes,
    };
  });

  fs.writeFileSync(path.join(emitDir, "manifest.json"), JSON.stringify(manifest, null, 2) + "\n", "utf8");
}

function main() {
  let opts;
  try {
    opts = parseArgs(process.argv.slice(2));
  } catch (err) {
    console.error(err.message);
    process.exit(2);
  }
  if (!opts.tasksDir || !fs.existsSync(opts.tasksDir)) {
    console.error(
      "Usage: node validate-harbor.mjs <harbor_tasks_dir> [--review-calibration-dir <dir>] [--require-calibration] [--publish <out_dir> | --emit-penguin <out_dir>] [--benchmark-id <id>] [--domain <domain>]"
    );
    process.exit(2);
  }

  // Auto-detect sibling stage_logs/review_calibration if present and not explicitly provided
  let reviewCalDir = opts.reviewCalDir;
  if (!reviewCalDir) {
    const autoSibling = path.join(path.dirname(path.resolve(opts.tasksDir)), "stage_logs", "review_calibration");
    if (fs.existsSync(autoSibling) && fs.statSync(autoSibling).isDirectory()) {
      reviewCalDir = autoSibling;
    }
  }

  const taskIds = fs
    .readdirSync(opts.tasksDir, { withFileTypes: true })
    .filter((d) => d.isDirectory() && !d.name.startsWith("."))
    .map((d) => d.name)
    .sort();

  if (taskIds.length === 0) {
    console.error(`No Harbor task directories found in ${opts.tasksDir}`);
    process.exit(1);
  }

  const reviewCalSummary = {
    checked: Boolean(reviewCalDir || opts.requireCalibration),
    strict_required: opts.requireCalibration,
    review_calibration_dir: reviewCalDir || null,
    independent_review_passed: 0,
    empirical_calibration_passed: 0,
    stub_only_tasks: [],
  };

  const results = taskIds.map((id) => {
    const res = validateTask(path.join(opts.tasksDir, id), id);
    if (reviewCalDir || opts.requireCalibration) {
      const rc = validateReviewAndCalibration(reviewCalDir, id, opts.requireCalibration);
      if (rc.status.independent_review_ok) reviewCalSummary.independent_review_passed++;
      if (rc.status.empirical_calibration_ok) reviewCalSummary.empirical_calibration_passed++;
      if (rc.status.stub_only) reviewCalSummary.stub_only_tasks.push(id);
      if (rc.issues.length > 0) {
        if (opts.requireCalibration) {
          res.errors.push(...rc.issues);
          res.ok = false;
        } else {
          res.warnings.push(...rc.issues);
        }
      }
    }
    return res;
  });
  const failed = results.filter((r) => !r.ok);

  if (failed.length === 0 && opts.emitDir) {
    publishHarborBundle(opts.tasksDir, opts.emitDir, opts.benchmarkId, opts.domain, results);
  }

  const summary = {
    total_tasks: results.length,
    valid_tasks: results.length - failed.length,
    failed_tasks: failed.length,
    published_dir: failed.length === 0 ? opts.emitDir : null,
    harbor_tasks_dir: failed.length === 0 && opts.emitDir ? path.join(opts.emitDir, "harbor_tasks") : null,
    review_calibration_summary: reviewCalSummary,
    results: results.map(({ taskId, ok, errors, warnings }) => ({ taskId, ok, errors, warnings })),
  };
  console.log(JSON.stringify(summary, null, 2));
  process.exit(failed.length > 0 ? 1 : 0);
}

main();
