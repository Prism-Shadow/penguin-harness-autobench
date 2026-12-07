#!/usr/bin/env node
/**
 * AutoBench Workspace Lifecycle Manager (`workspace-lifecycle.mjs`).
 * Pure Node.js built-ins only.
 *
 * Workspace isolation model:
 *   - Super Agent (`workspaces/super/`): pure master orchestrator; owns snapshots, scoreboard,
 *     project-local editable spec (`.autobench/spec/current/`), and `archive/`.
 *   - Meta Agent (`workspaces/meta/v<t>/` + `workspaces/pipeline/v<t>/`):
 *     owns building V0 and evolving V1+ Harbor synthesis pipelines. Writes ONLY into current
 *     version dirs `v<t>/` (plus project-local spec when `snapshot_ready: true`), while prior
 *     `v0..v<t-1>/` remain read-only for traceability.
 *   - Fixed Judge (`workspaces/judge/<round_id>_<uid>/`):
 *     brand-new stateless Agent + fresh folder & fresh `env/` on EVERY run. Prior Judge folders
 *     stay preserved on disk for offline human audit while `guard-isolation.mjs` enforces strict
 *     cross-run isolation.
 *
 * Usage:
 *   node workspace-lifecycle.mjs init-project    <project_root> [bundled_references_dir]
 *   node workspace-lifecycle.mjs init-meta-round <project_root> <round_id>
 *   node workspace-lifecycle.mjs init-versioned  <project_root> <pipeline|meta> <round_id>
 *   node workspace-lifecycle.mjs init-judge      <project_root> <round_id>
 *   node workspace-lifecycle.mjs set-role        <project_root> <super|meta|judge|solver|optimizer>
 *   node workspace-lifecycle.mjs set-snapshot    <project_root> <true|false>
 */

import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";

const DEFAULT_PROTECTED_DIRS = [
  "eval_heldout",
  "eval_dev",
  "judge_private",
  "heldout_gold",
  "judge_tmp",
];

function ensureDir(p) {
  fs.mkdirSync(p, { recursive: true });
}

function validateRoundId(roundId) {
  if (!roundId || !/^v\d+[a-z0-9_-]*$/i.test(roundId)) {
    throw new Error(`Invalid round_id '${roundId}' (expected e.g. v0, v1, v2, v3)`);
  }
}

function listPreviousRounds(roleRoot, currentRound) {
  if (!fs.existsSync(roleRoot)) return [];
  return fs
    .readdirSync(roleRoot, { withFileTypes: true })
    .filter((d) => d.isDirectory() && d.name !== currentRound && /^v\d+/i.test(d.name))
    .map((d) => d.name)
    .sort((a, b) => a.localeCompare(b, undefined, { numeric: true }))
    .map((name) => path.join(roleRoot, name));
}

function writeGuardStateAtomic(projectRoot, patch) {
  const root = path.resolve(projectRoot);
  const autoDir = path.join(root, ".autobench");
  ensureDir(autoDir);
  const statePath = path.join(autoDir, "guard_state.json");
  let existing = {};
  if (fs.existsSync(statePath)) {
    try {
      existing = JSON.parse(fs.readFileSync(statePath, "utf8"));
    } catch {
      existing = {};
    }
  }
  const merged = {
    active_generation: true,
    judge_locked: true,
    snapshot_ready: false,
    protected_heldout_dirs: DEFAULT_PROTECTED_DIRS,
    judge_root_dir: path.join(root, ".autobench", "workspaces", "judge"),
    spec_dir: path.join(root, ".autobench", "spec", "current"),
    ...existing,
    ...patch,
    updated_at: new Date().toISOString(),
  };

  const tmpPath = `${statePath}.${process.pid}.${crypto.randomBytes(4).toString("hex")}.tmp`;
  fs.writeFileSync(tmpPath, JSON.stringify(merged, null, 2) + "\n", "utf8");
  fs.renameSync(tmpPath, statePath);
  return { statePath, state: merged };
}

function initProject(projectRoot, bundledSpecDir) {
  const root = path.resolve(projectRoot);
  const superDir = path.join(root, ".autobench", "workspaces", "super");
  const archiveDir = path.join(root, ".autobench", "archive");
  const specCurrent = path.join(root, ".autobench", "spec", "current");

  ensureDir(superDir);
  ensureDir(path.join(archiveDir, "snapshots"));
  ensureDir(path.join(archiveDir, "published"));
  ensureDir(path.join(archiveDir, "traces"));
  ensureDir(path.join(root, ".autobench", "workspaces", "meta"));
  ensureDir(path.join(root, ".autobench", "workspaces", "pipeline"));
  ensureDir(path.join(root, ".autobench", "workspaces", "judge"));
  ensureDir(specCurrent);

  let copiedSpecFiles = [];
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

  const { statePath } = writeGuardStateAtomic(root, {
    role: "super",
    phase: "init",
    snapshot_ready: false,
    writable_workspace: superDir,
    writable_workspaces: [superDir, archiveDir],
    spec_dir: specCurrent,
  });

  return {
    ok: true,
    action: "init-project",
    super_workspace: superDir,
    spec_dir: specCurrent,
    copied_spec_files: copiedSpecFiles,
    guard_state_file: statePath,
  };
}

function initMetaRound(projectRoot, roundId) {
  validateRoundId(roundId);
  const root = path.resolve(projectRoot);
  const metaRoot = path.join(root, ".autobench", "workspaces", "meta");
  const pipeRoot = path.join(root, ".autobench", "workspaces", "pipeline");
  const metaDir = path.join(metaRoot, roundId);
  const pipeDir = path.join(pipeRoot, roundId);

  ensureDir(path.join(metaDir, "traces"));
  ensureDir(path.join(metaDir, "spec_draft"));
  ensureDir(path.join(pipeDir, "workspace"));
  ensureDir(path.join(pipeDir, "harbor_tasks"));
  ensureDir(path.join(pipeDir, "published_benchmark"));
  ensureDir(path.join(pipeDir, "stage_logs"));

  const prevMeta = listPreviousRounds(metaRoot, roundId);
  const prevPipe = listPreviousRounds(pipeRoot, roundId);

  const { statePath } = writeGuardStateAtomic(root, {
    role: "meta",
    phase: roundId === "v0" ? "bootstrap_v0" : "evolve_and_run",
    round_id: roundId,
    snapshot_ready: false,
    writable_workspace: metaDir,
    writable_workspaces: [metaDir, pipeDir],
    readonly_history_dirs: [...prevMeta, ...prevPipe],
  });

  return {
    ok: true,
    action: "init-meta-round",
    role: "meta",
    round_id: roundId,
    meta_workspace: metaDir,
    pipeline_workspace: pipeDir,
    writable_workspaces: [metaDir, pipeDir],
    readonly_history_dirs: [...prevMeta, ...prevPipe],
    guard_state_file: statePath,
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
    ensureDir(path.join(roundDir, "stage_logs"));
  } else {
    ensureDir(path.join(roundDir, "traces"));
    ensureDir(path.join(roundDir, "spec_draft"));
  }

  const prevRounds = listPreviousRounds(roleRoot, roundId);
  const { statePath } = writeGuardStateAtomic(root, {
    role: role === "pipeline" ? "pipeline" : "meta",
    phase: role === "pipeline" ? "pipeline" : "evolve",
    round_id: roundId,
    snapshot_ready: false,
    writable_workspace: roundDir,
    writable_workspaces: [roundDir],
    readonly_history_dirs: prevRounds,
  });

  return {
    ok: true,
    action: "init-versioned",
    role,
    round_id: roundId,
    writable_workspace: roundDir,
    writable_workspaces: [roundDir],
    readonly_history_dirs: prevRounds,
    guard_state_file: statePath,
  };
}

function initJudge(projectRoot, roundId) {
  validateRoundId(roundId);
  const root = path.resolve(projectRoot);
  const judgeBase = path.join(root, ".autobench", "workspaces", "judge");
  ensureDir(judgeBase);

  // Preserve previous Judge folders on disk for offline human debugging; open a brand-new folder!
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

  const { statePath } = writeGuardStateAtomic(root, {
    role: "judge",
    phase: "judge",
    round_id: roundId,
    snapshot_ready: false,
    writable_workspace: judgeWs,
    writable_workspaces: [judgeWs],
    judge_root_dir: judgeBase,
    prior_judge_folders: priorFolders,
    readonly_history_dirs: [],
  });

  return {
    ok: true,
    action: "init-judge",
    round_id: roundId,
    judge_workspace: judgeWs,
    judge_env_dir: judgeEnv,
    judge_private_dir: judgePrivate,
    public_traces_dir: publicTraces,
    preserved_prior_judge_folders: priorFolders,
    guard_state_file: statePath,
  };
}

function setRole(projectRoot, role) {
  const allowed = ["super", "meta", "pipeline", "judge", "solver", "optimizer"];
  if (!allowed.includes(role)) {
    throw new Error(`Invalid role '${role}' (expected one of: ${allowed.join(", ")})`);
  }
  const root = path.resolve(projectRoot);
  const patch = { role };
  if (role === "super") {
    patch.phase = "orchestrate";
    patch.snapshot_ready = false;
  }
  const { statePath, state } = writeGuardStateAtomic(root, patch);
  return { ok: true, action: "set-role", role: state.role, guard_state_file: statePath };
}

function setSnapshot(projectRoot, flagStr) {
  if (!["true", "false"].includes(String(flagStr))) {
    throw new Error(`Expected 'true' or 'false', got '${flagStr}'`);
  }
  const ready = flagStr === "true";
  const { statePath, state } = writeGuardStateAtomic(projectRoot, { snapshot_ready: ready });
  return { ok: true, action: "set-snapshot", snapshot_ready: state.snapshot_ready, guard_state_file: statePath };
}

function main() {
  const [cmd, a, b, c] = process.argv.slice(2);
  try {
    let out;
    if (cmd === "init-project" && a) {
      out = initProject(a, b);
    } else if (cmd === "init-meta-round" && a && b) {
      out = initMetaRound(a, b);
    } else if (cmd === "init-versioned" && a && b && c) {
      out = initVersioned(a, b, c);
    } else if (cmd === "init-judge" && a && b) {
      out = initJudge(a, b);
    } else if (cmd === "set-role" && a && b) {
      out = setRole(a, b);
    } else if (cmd === "set-snapshot" && a && b) {
      out = setSnapshot(a, b);
    } else {
      console.error(
        "Usage:\n" +
          "  node workspace-lifecycle.mjs init-project    <project_root> [bundled_references_dir]\n" +
          "  node workspace-lifecycle.mjs init-meta-round <project_root> <round_id>\n" +
          "  node workspace-lifecycle.mjs init-versioned  <project_root> <pipeline|meta> <round_id>\n" +
          "  node workspace-lifecycle.mjs init-judge      <project_root> <round_id>\n" +
          "  node workspace-lifecycle.mjs set-role        <project_root> <super|meta|pipeline|judge|solver|optimizer>\n" +
          "  node workspace-lifecycle.mjs set-snapshot    <project_root> <true|false>"
      );
      process.exit(2);
    }
    console.log(JSON.stringify(out, null, 2));
  } catch (err) {
    console.error(JSON.stringify({ ok: false, error: err.message }));
    process.exit(1);
  }
}

main();
