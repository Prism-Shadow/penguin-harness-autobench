#!/usr/bin/env node
/**
 * Prepare workspaces, snapshots and integrity checks. Super applies the returned
 * mount plans in the container runtime. See ../references/state-machine.md.
 */

import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";

function ensureDir(p) {
  fs.mkdirSync(p, { recursive: true });
}

function validateRoundId(roundId) {
  if (!roundId || !/^(v\d+[a-z0-9_-]*|setup|protocol)$/i.test(roundId)) {
    throw new Error(`Invalid round_id '${roundId}' (expected e.g. v0, v1, v2, setup)`);
  }
}

function sha256File(filePath) {
  return crypto.createHash("sha256").update(fs.readFileSync(filePath)).digest("hex");
}

function listPreviousRounds(roleRoot, currentRound) {
  if (!fs.existsSync(roleRoot)) return [];
  const compare = (a, b) => a.localeCompare(b, undefined, { numeric: true });
  return fs
    .readdirSync(roleRoot, { withFileTypes: true })
    .filter((d) => d.isDirectory() && /^v\d+/i.test(d.name) && compare(d.name, currentRound) < 0)
    .map((d) => d.name)
    .sort(compare)
    .map((name) => path.join(roleRoot, name));
}

function writeJsonAtomic(filePath, data) {
  ensureDir(path.dirname(filePath));
  const tmpPath = `${filePath}.${process.pid}.${crypto.randomBytes(4).toString("hex")}.tmp`;
  fs.writeFileSync(tmpPath, JSON.stringify(data, null, 2) + "\n", "utf8");
  fs.renameSync(tmpPath, filePath);
}

function initProject(projectRoot, bundledSpecDir) {
  const root = path.resolve(projectRoot);
  const superDir = path.join(root, ".autobench", "workspaces", "super");
  const archiveDir = path.join(root, ".autobench", "archive");
  const specCurrent = path.join(root, ".autobench", "spec", "current");

  const manifestPath = path.join(root, ".autobench", "integrity_manifest.json");
  if (fs.existsSync(manifestPath)) {
    throw new Error("Project already initialized. Reuse the existing manifest or start a new project.");
  }

  ensureDir(superDir);
  ensureDir(path.join(archiveDir, "snapshots"));
  ensureDir(path.join(archiveDir, "published"));
  ensureDir(path.join(archiveDir, "traces"));
  ensureDir(path.join(root, ".autobench", "workspaces", "meta"));
  ensureDir(path.join(root, ".autobench", "workspaces", "pipeline"));
  ensureDir(path.join(root, ".autobench", "workspaces", "judge"));
  ensureDir(specCurrent);

  const copiedSpecFiles = [];
  if (bundledSpecDir && fs.existsSync(bundledSpecDir)) {
    for (const entry of fs.readdirSync(bundledSpecDir, { withFileTypes: true })) {
      if (entry.isFile() && entry.name.endsWith(".md")) {
        const dest = path.join(specCurrent, entry.name);
        if (!fs.existsSync(dest)) {
          fs.copyFileSync(path.join(bundledSpecDir, entry.name), dest);
          copiedSpecFiles.push(entry.name);
        }
      }
    }
  }

  // Record baseline SHA-256 manifest for non-intrusive post-round integrity verification
  const globalRulesPath = path.join(specCurrent, "00-global-rules.md");
  const manifest = {
    schema_version: 4,
    created_at: new Date().toISOString(),
    global_rules_path: globalRulesPath,
    global_rules_sha256: fs.existsSync(globalRulesPath) ? sha256File(globalRulesPath) : null,
    judge_protocol_path: null,
    judge_protocol_sha256: null,
  };
  writeJsonAtomic(manifestPath, manifest);

  // Preserve baseline starter spec snapshot before Meta specializes V0
  const starterSnap = path.join(archiveDir, "snapshots", "spec_starter");
  if (!fs.existsSync(starterSnap) && fs.existsSync(specCurrent)) {
    ensureDir(starterSnap);
    for (const entry of fs.readdirSync(specCurrent, { withFileTypes: true })) {
      if (entry.isFile() && entry.name.endsWith(".md")) {
        fs.copyFileSync(path.join(specCurrent, entry.name), path.join(starterSnap, entry.name));
      }
    }
  }

  return {
    ok: true,
    action: "init-project",
    project_root: root,
    super_workspace: superDir,
    spec_dir: specCurrent,
    starter_snapshot: starterSnap,
    copied_spec_files: copiedSpecFiles,
    integrity_manifest: manifestPath,
  };
}

const reviewLogPath = path.join("stage_logs", "review_calibration");

function initMetaRound(projectRoot, roundId) {
  const { workspace: metaDir, readonly_history_dirs: prevMeta } = initVersioned(projectRoot, "meta", roundId);
  const { workspace: pipeDir, readonly_history_dirs: prevPipe } = initVersioned(projectRoot, "pipeline", roundId);
  const specCurrent = path.join(path.resolve(projectRoot), ".autobench", "spec", "current");
  const rules = path.join(specCurrent, "00-global-rules.md");
  const pipeScriptsDir = path.join(pipeDir, "pipeline_scripts");
  // Meta prepares the actual release entry point before workers calibrate the pilot.
  const evaluationDir = path.join(pipeDir, "published_benchmark", "evaluation");
  const reviewDir = path.join(pipeDir, reviewLogPath);
  ensureDir(pipeScriptsDir);
  ensureDir(evaluationDir);

  const readOnly = (p) => `${p}:${p}:ro`;
  const writable = (p) => `${p}:${p}:rw`;
  const history = [...prevMeta, ...prevPipe];

  // Design and review are separate phases. Only design can alter the shared method.
  const metaDesignMounts = [
    ...history.map(readOnly),
    writable(specCurrent),
    ...(fs.existsSync(rules) ? [readOnly(rules)] : []),
    writable(metaDir),
    writable(pipeScriptsDir),
    writable(evaluationDir),
  ];
  const metaReviewMounts = [
    readOnly(specCurrent),
    readOnly(pipeScriptsDir),
    readOnly(reviewDir),
    writable(metaDir),
  ];

  // Protect the shared method inside the otherwise writable output directory.
  const pipelineRunMounts = [
    ...prevPipe.map(readOnly),
    readOnly(specCurrent),
    writable(pipeDir),
    readOnly(pipeScriptsDir),
    readOnly(evaluationDir),
  ];

  return {
    ok: true,
    action: "init-meta-round",
    round_id: roundId,
    meta_workspace: metaDir,
    pipeline_workspace: pipeDir,
    pipeline_scripts_dir: pipeScriptsDir,
    evaluation_dir: evaluationDir,
    spec_dir: specCurrent,
    readonly_history_dirs: history,
    recommended_meta_design_mounts: metaDesignMounts,
    recommended_meta_review_mounts: metaReviewMounts,
    recommended_pipeline_run_mounts: pipelineRunMounts,
    // Legacy callers expect the design plan here.
    recommended_docker_mounts: metaDesignMounts,
  };
}

function initVersioned(projectRoot, role, roundId) {
  if (!["pipeline", "meta"].includes(role)) {
    throw new Error(`Role must be 'pipeline' or 'meta', got '${role}'`);
  }
  validateRoundId(roundId);

  const root = path.resolve(projectRoot);
  const roleRoot = path.join(root, ".autobench", "workspaces", role);
  const roundDir = path.join(roleRoot, roundId);
  ensureDir(roundDir);
  if (role === "pipeline") {
    ensureDir(path.join(roundDir, "workspace"));
    ensureDir(path.join(roundDir, "harbor_tasks"));
    ensureDir(path.join(roundDir, "published_benchmark"));
    ensureDir(path.join(roundDir, reviewLogPath));
  } else {
    ensureDir(path.join(roundDir, "traces"));
    ensureDir(path.join(roundDir, "spec_draft"));
  }

  const prevRounds = listPreviousRounds(roleRoot, roundId);
  return {
    ok: true,
    action: "init-versioned",
    role,
    round_id: roundId,
    workspace: roundDir,
    readonly_history_dirs: prevRounds,
  };
}

function initJudge(projectRoot, roundId, source) {
  validateRoundId(roundId);
  if (source && source !== "--generated") throw new Error(`Unknown init-judge option: ${source}`);
  const root = path.resolve(projectRoot);
  const manifest = JSON.parse(fs.readFileSync(path.join(root, ".autobench", "integrity_manifest.json"), "utf8"));
  const integrity = verifyIntegrity(root);
  if (!integrity.ok) {
    throw new Error("Project integrity check failed before Judge handoff");
  }
  const judgeBase = path.join(root, ".autobench", "workspaces", "judge");
  // Setup workspaces can be allocated before the first round has published tasks.
  const benchmark = /^(setup|protocol)$/i.test(roundId) ? null
    : path.join(root, ".autobench", "workspaces", "pipeline", roundId, "published_benchmark");
  const tasks = benchmark && path.join(benchmark, "harbor_tasks");
  if (tasks && (!fs.existsSync(tasks) || !fs.readdirSync(tasks, { withFileTypes: true }).some((e) => e.isDirectory()))) {
    throw new Error("Publish a nonempty Harbor benchmark before starting an audit");
  }
  // Existing datasets may have their own documented way to launch attempts.
  const evaluation = benchmark && path.join(benchmark, "evaluation");
  const hasEvaluation = evaluation && fs.existsSync(evaluation) && fs.lstatSync(evaluation).isDirectory()
    && fs.readdirSync(evaluation).length > 0;
  if (source === "--generated" && !hasEvaluation) {
    throw new Error("Publish the tested Evaluation command in evaluation/ before starting an audit");
  }
  ensureDir(judgeBase);

  const priorFolders = fs
    .readdirSync(judgeBase, { withFileTypes: true })
    .filter((d) => d.isDirectory())
    .map((d) => d.name)
    .sort((a, b) => a.localeCompare(b, undefined, { numeric: true }));

  const uid = crypto.randomBytes(4).toString("hex");
  const judgeWs = path.join(judgeBase, `${roundId}_${uid}`);
  const judgeEnv = path.join(judgeWs, "env");
  const judgeLogs = path.join(judgeWs, "logs");
  const judgePrivate = path.join(judgeWs, "judge_private");
  const publicTraces = path.join(judgeWs, "public_traces");
  ensureDir(judgeEnv);
  ensureDir(judgeLogs);
  ensureDir(judgePrivate);
  ensureDir(publicTraces);

  return {
    ok: true,
    action: "init-judge",
    changes: integrity.changes,
    round_id: roundId,
    judge_workspace: judgeWs,
    judge_env_dir: judgeEnv,
    judge_private_dir: judgePrivate,
    public_traces_dir: publicTraces,
    benchmark_dir: benchmark,
    tasks_dir: tasks,
    evaluation_dir: hasEvaluation ? evaluation : null,
    preserved_prior_judge_folders: priorFolders,
    recommended_docker_mounts: [
      `${judgeWs}:${judgeWs}:rw`,
      ...(benchmark ? [`${benchmark}:${benchmark}:ro`] : []),
      ...(manifest.judge_protocol_path
        ? [`${manifest.judge_protocol_path}:${manifest.judge_protocol_path}:ro`]
        : []),
    ],
  };
}

function snapshotSpec(projectRoot, roundId) {
  validateRoundId(roundId);
  const root = path.resolve(projectRoot);
  const specCurrent = path.join(root, ".autobench", "spec", "current");
  if (!fs.existsSync(specCurrent)) {
    throw new Error(`Spec directory not found: ${specCurrent}`);
  }
  const snapDir = path.join(root, ".autobench", "archive", "snapshots", `spec_${roundId}`);
  const tmpDir = `${snapDir}.${process.pid}.${crypto.randomBytes(4).toString("hex")}.tmp`;
  ensureDir(tmpDir);

  const files = {};
  for (const entry of fs.readdirSync(specCurrent, { withFileTypes: true })) {
    if (entry.isFile() && entry.name.endsWith(".md")) {
      const src = path.join(specCurrent, entry.name);
      const dst = path.join(tmpDir, entry.name);
      fs.copyFileSync(src, dst);
      files[entry.name] = sha256File(dst);
    }
  }
  fs.rmSync(snapDir, { recursive: true, force: true });
  fs.renameSync(tmpDir, snapDir);

  return {
    ok: true,
    action: "snapshot-spec",
    round_id: roundId,
    snapshot_dir: snapDir,
    files,
  };
}

function restoreSpec(projectRoot, roundId) {
  validateRoundId(roundId);
  const root = path.resolve(projectRoot);
  const specCurrent = path.join(root, ".autobench", "spec", "current");
  const snapDir = path.join(root, ".autobench", "archive", "snapshots", `spec_${roundId}`);
  if (!fs.existsSync(snapDir)) {
    throw new Error(`Snapshot not found: ${snapDir}`);
  }
  ensureDir(specCurrent);

  const restored = [];
  for (const entry of fs.readdirSync(snapDir, { withFileTypes: true })) {
    if (!entry.isFile() || !entry.name.endsWith(".md")) continue;
    if (entry.name.toLowerCase() === "00-global-rules.md") continue; // Restoring a method leaves project-wide rules alone.
    fs.copyFileSync(path.join(snapDir, entry.name), path.join(specCurrent, entry.name));
    restored.push(entry.name);
  }
  restored.sort();
  return {
    ok: true,
    action: "restore-spec",
    round_id: roundId,
    restored_files: restored,
    spec_dir: specCurrent,
  };
}

function freezeJudgeProtocol(projectRoot, protocolPath) {
  const root = path.resolve(projectRoot);
  const manifestPath = path.join(root, ".autobench", "integrity_manifest.json");
  if (!fs.existsSync(manifestPath)) {
    throw new Error(`Integrity manifest not found: ${manifestPath}`);
  }
  const target = protocolPath ? path.resolve(protocolPath) : path.join(root, ".autobench", "judge_protocol.md");
  if (!fs.existsSync(target)) {
    throw new Error(`Judge protocol file not found: ${target}`);
  }
  const manifest = JSON.parse(fs.readFileSync(manifestPath, "utf8"));
  if (manifest.judge_protocol_sha256) {
    throw new Error("Protocol already frozen. Keep the original comparison baseline.");
  }
  manifest.judge_protocol_path = target;
  manifest.judge_protocol_sha256 = sha256File(target);
  manifest.judge_protocol_frozen_at = new Date().toISOString();
  writeJsonAtomic(manifestPath, manifest);
  return {
    ok: true,
    action: "freeze-judge-protocol",
    judge_protocol_path: target,
    judge_protocol_sha256: manifest.judge_protocol_sha256,
    integrity_manifest: manifestPath,
  };
}

function verifyIntegrity(projectRoot) {
  const root = path.resolve(projectRoot);
  const manifestPath = path.join(root, ".autobench", "integrity_manifest.json");
  if (!fs.existsSync(manifestPath)) {
    throw new Error(`Integrity manifest not found: ${manifestPath}`);
  }
  const manifest = JSON.parse(fs.readFileSync(manifestPath, "utf8"));
  const violations = [];
  const changes = [];
  // Version 3 also recorded the retired local Judge. Its shared rules and policy still apply.
  if (![3, 4].includes(manifest.schema_version)) {
    violations.push({ target: "integrity_manifest.json", reason: "unsupported schema version" });
  }

  // Super compares the effective conditions. A document edit alone needn't stop a run.
  for (const [target, file, baseline] of [
    ["00-global-rules.md", manifest.global_rules_path, manifest.global_rules_sha256],
    ["judge_protocol.md", manifest.judge_protocol_path, manifest.judge_protocol_sha256],
  ]) {
    if (!baseline) continue;
    const stat = file && fs.lstatSync(file, { throwIfNoEntry: false });
    if (!stat) {
      violations.push({ target, reason: "deleted" });
    } else if (!stat.isFile() || stat.size === 0) {
      violations.push({ target, reason: "expected a nonempty document" });
    } else if (sha256File(file) !== baseline) {
      changes.push({ target, reason: "modified" });
    }
  }

  return {
    ok: violations.length === 0,
    action: "verify-integrity",
    changes,
    violations,
  };
}

function main() {
  const [cmd, a, b, c] = process.argv.slice(2);
  try {
    let out;
    if (cmd === "init-project" && a) {
      out = initProject(a, b);
    } else if (cmd === "freeze-judge-protocol" && a) {
      out = freezeJudgeProtocol(a, b);
    } else if (cmd === "init-meta-round" && a && b) {
      out = initMetaRound(a, b);
    } else if (cmd === "init-versioned" && a && b && c) {
      out = initVersioned(a, b, c);
    } else if (cmd === "init-judge" && a && b) {
      out = initJudge(a, b, c);
    } else if (cmd === "snapshot-spec" && a && b) {
      out = snapshotSpec(a, b);
    } else if (cmd === "restore-spec" && a && b) {
      out = restoreSpec(a, b);
    } else if (cmd === "verify-integrity" && a) {
      out = verifyIntegrity(a);
    } else {
      console.error(
        "Usage:\n" +
          "  node workspace-lifecycle.mjs init-project          <project_root> [bundled_references_dir]\n" +
          "  node workspace-lifecycle.mjs freeze-judge-protocol <project_root> [protocol_path]\n" +
          "  node workspace-lifecycle.mjs init-meta-round       <project_root> <round_id>\n" +
          "  node workspace-lifecycle.mjs init-versioned        <project_root> <pipeline|meta> <round_id>\n" +
          "  node workspace-lifecycle.mjs init-judge            <project_root> <round_id> [--generated]\n" +
          "  node workspace-lifecycle.mjs snapshot-spec         <project_root> <round_id>\n" +
          "  node workspace-lifecycle.mjs restore-spec          <project_root> <round_id>\n" +
          "  node workspace-lifecycle.mjs verify-integrity      <project_root>"
      );
      process.exit(2);
    }
    console.log(JSON.stringify(out, null, 2));
    if (cmd === "verify-integrity" && !out.ok) {
      process.exit(1);
    }
  } catch (err) {
    console.error(JSON.stringify({ ok: false, error: err.message }));
    process.exit(1);
  }
}

main();
