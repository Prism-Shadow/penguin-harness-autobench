#!/usr/bin/env node
/**
 * General Harbor 1.0 Sanity Check (Step 4 Review).
 *
 * Pure Node.js built-ins only. Verifies baseline task soundness:
 *   1. Oracle solution (`solution/solve.sh`) passes cleanly (reward == 1, or >= 0.9 with --continuous)
 *   2. No-op (untouched workspace) fails cleanly (reward == 0, or <= 0.1 with --continuous)
 *   3. Verifier actually emits a finite [0, 1] reward in reward.txt or reward.json without crashing
 *
 * Execution modes:
 *   --docker : Builds `environment/Dockerfile` and runs Oracle/No-op inside isolated Docker containers
 *              mounting `/logs/verifier` (recommended for real Harbor 1.0 tasks!)
 *   --local  : Lightweight host fixture check (default when --docker is not passed; uses sanitized
 *              minimal env with zero host API keys; maps `/logs/verifier` when possible or `$VERIFIER_LOG_DIR`)
 *
 * Usage:
 *   node check-sanity.mjs <task_dir> [--docker | --local] [--continuous] [--dry-run]
 */

import crypto from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { spawnSync } from "node:child_process";

function parseStrictReward(logsDir) {
  const txtPath = path.join(logsDir, "reward.txt");
  if (fs.existsSync(txtPath)) {
    const raw = fs.readFileSync(txtPath, "utf8").trim();
    if (!raw) return { ok: false, reward: null, error: "reward.txt is empty" };
    const num = Number(raw);
    if (!Number.isFinite(num) || num < 0 || num > 1) {
      return { ok: false, reward: null, error: `reward.txt out of [0,1] or non-finite: '${raw}'` };
    }
    return { ok: true, reward: num, source: "reward.txt" };
  }

  const jsonPath = path.join(logsDir, "reward.json");
  if (fs.existsSync(jsonPath)) {
    const raw = fs.readFileSync(jsonPath, "utf8").trim();
    if (!raw) return { ok: false, reward: null, error: "reward.json is empty" };
    try {
      const parsed = JSON.parse(raw);
      const val = parsed.reward ?? parsed.score;
      const num = Number(val);
      if (val === undefined || val === null || !Number.isFinite(num) || num < 0 || num > 1) {
        return { ok: false, reward: null, error: `reward.json missing valid [0,1] reward/score` };
      }
      return { ok: true, reward: num, source: "reward.json" };
    } catch {
      return { ok: false, reward: null, error: "reward.json is malformed JSON" };
    }
  }

  return { ok: false, reward: null, error: "missing reward.txt and reward.json" };
}

function buildSanitizedEnv(workDir, logsDir, includeVerifierVars) {
  const base = {
    PATH: process.env.PATH || "/usr/local/sbin:/usr/local/bin:/usr/sbin:/usr/bin:/sbin:/bin",
    HOME: workDir,
    TMPDIR: os.tmpdir(),
    LANG: process.env.LANG || "C.UTF-8",
    AUTOBENCH_WORK_DIR: workDir,
  };
  if (includeVerifierVars && logsDir) {
    base.VERIFIER_LOG_DIR = logsDir;
    base.REWARD_FILE = path.join(logsDir, "reward.txt");
  }
  return base;
}

function runShell(scriptPath, workDir, env) {
  const res = spawnSync("bash", [scriptPath], {
    cwd: workDir,
    encoding: "utf8",
    timeout: 60_000,
    env,
  });
  return {
    exit_code: res.status ?? -1,
    signal: res.signal || null,
    timed_out: Boolean(res.error && res.error.code === "ETIMEDOUT"),
    stdout: (res.stdout || "").slice(-1500),
    stderr: (res.stderr || "").slice(-1500),
  };
}

function copyFixtureEnv(taskDir, destWorkDir) {
  const envDir = path.join(taskDir, "environment");
  if (!fs.existsSync(envDir)) return;
  for (const entry of fs.readdirSync(envDir, { withFileTypes: true })) {
    if (entry.name === "Dockerfile") continue;
    const src = path.join(envDir, entry.name);
    if (entry.name === "workspace" && entry.isDirectory()) {
      for (const child of fs.readdirSync(src)) {
        fs.cpSync(path.join(src, child), path.join(destWorkDir, child), { recursive: true });
      }
    } else {
      fs.cpSync(src, path.join(destWorkDir, entry.name), { recursive: true });
    }
  }
}

function executeLocalTrial(taskDir, solutionScript) {
  const tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), "autobench-sanity-"));
  const workDir = path.join(tmpRoot, "work");
  const logsDir = path.join(tmpRoot, "logs");
  fs.mkdirSync(workDir, { recursive: true });
  fs.mkdirSync(logsDir, { recursive: true });

  try {
    copyFixtureEnv(taskDir, workDir);
    let sol = { exit_code: 0, timed_out: false, stdout: "", stderr: "" };
    if (solutionScript) {
      // NEVER expose VERIFIER_LOG_DIR to solution/solve.sh!
      sol = runShell(solutionScript, workDir, buildSanitizedEnv(workDir, null, false));
    }

    // In local fixture mode, copy tests/ into tmpRoot/tests so relative helper scripts
    // (e.g., `$(dirname "$0")/test_outputs.py`) resolve cleanly, and redirect `/logs/verifier`.
    const origTestsDir = path.join(taskDir, "tests");
    const runTestsDir = path.join(tmpRoot, "tests");
    fs.cpSync(origTestsDir, runTestsDir, { recursive: true });
    for (const entry of fs.readdirSync(runTestsDir, { withFileTypes: true })) {
      if (entry.isFile() && /\.(sh|py|js|mjs|ts|rb)$/i.test(entry.name)) {
        const p = path.join(runTestsDir, entry.name);
        const src = fs.readFileSync(p, "utf8");
        if (src.includes("/logs/verifier")) {
          fs.writeFileSync(p, src.replace(/\/logs\/verifier\b/g, logsDir), "utf8");
        }
      }
    }
    const runTestPath = path.join(runTestsDir, "test.sh");
    fs.chmodSync(runTestPath, 0o700);

    const testRun = runShell(runTestPath, workDir, buildSanitizedEnv(workDir, logsDir, true));
    const rewardRes = parseStrictReward(logsDir);

    return {
      mode: "local",
      solution_exit: sol.exit_code,
      solution_timed_out: sol.timed_out,
      test_exit: testRun.exit_code,
      test_timed_out: testRun.timed_out,
      reward_valid: rewardRes.ok,
      reward: rewardRes.reward,
      reward_error: rewardRes.error || null,
      stdout: testRun.stdout,
      stderr: testRun.stderr,
    };
  } finally {
    fs.rmSync(tmpRoot, { recursive: true, force: true });
  }
}

function executeDockerTrial(taskDir, imageTag, solutionScript) {
  const tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), "autobench-docker-sanity-"));
  const logsDir = path.join(tmpRoot, "logs");
  fs.mkdirSync(logsDir, { recursive: true });
  fs.chmodSync(logsDir, 0o777); // Allow non-root container USERs to write /logs/verifier/reward.{txt,json}

  const solDir = path.join(taskDir, "solution");
  const testsDir = path.join(taskDir, "tests");
  const innerCmd = solutionScript
    ? "bash /solution/solve.sh && bash /tests/test.sh"
    : "bash /tests/test.sh";

  const dockerArgs = [
    "run",
    "--rm",
    "--network",
    "none",
    "-v",
    `${logsDir}:/logs/verifier`,
    "-v",
    `${testsDir}:/tests:ro`,
  ];
  if (solutionScript) {
    dockerArgs.push("-v", `${solDir}:/solution:ro`);
  }
  dockerArgs.push(imageTag, "bash", "-c", innerCmd);

  try {
    const res = spawnSync("docker", dockerArgs, { encoding: "utf8", timeout: 120_000 });
    const rewardRes = parseStrictReward(logsDir);
    return {
      mode: "docker",
      test_exit: res.status ?? -1,
      test_timed_out: Boolean(res.error && res.error.code === "ETIMEDOUT"),
      reward_valid: rewardRes.ok,
      reward: rewardRes.reward,
      reward_error: rewardRes.error || null,
      stdout: (res.stdout || "").slice(-1500),
      stderr: (res.stderr || "").slice(-1500),
    };
  } finally {
    fs.rmSync(tmpRoot, { recursive: true, force: true });
  }
}

function parseCli(argv) {
  const opts = { taskDir: null, docker: false, continuous: false, dryRun: false };
  for (const a of argv) {
    if (a === "--docker") opts.docker = true;
    else if (a === "--local") opts.docker = false;
    else if (a === "--continuous") opts.continuous = true;
    else if (a === "--dry-run") opts.dryRun = true;
    else if (!a.startsWith("-") && !opts.taskDir) opts.taskDir = a;
  }
  return opts;
}

function main() {
  const opts = parseCli(process.argv.slice(2));
  if (!opts.taskDir) {
    console.error("Usage: node check-sanity.mjs <task_dir> [--docker | --local] [--continuous] [--dry-run]");
    process.exit(2);
  }
  const taskDir = path.resolve(opts.taskDir);
  const oracleScript = path.join(taskDir, "solution", "solve.sh");
  const testScript = path.join(taskDir, "tests", "test.sh");
  const dockerfile = path.join(taskDir, "environment", "Dockerfile");
  const failures = [];

  if (!fs.existsSync(oracleScript)) failures.push("Missing solution/solve.sh");
  if (!fs.existsSync(testScript)) failures.push("Missing tests/test.sh");
  if (opts.docker && !fs.existsSync(dockerfile)) failures.push("Missing environment/Dockerfile for --docker mode");

  const report = {
    task_dir: taskDir,
    mode: opts.docker ? "docker" : "local",
    dry_run: opts.dryRun,
    oracle_ok: null,
    noop_ok: null,
    oracle: null,
    noop: null,
    failures,
    passed: null,
  };

  if (opts.dryRun) {
    report.dry_run_valid = failures.length === 0;
    console.log(JSON.stringify(report, null, 2));
    process.exit(report.dry_run_valid ? 0 : 1);
  }

  let imageTag = null;
  if (failures.length === 0) {
    if (opts.docker) {
      imageTag = `autobench-sanity-${crypto.randomBytes(4).toString("hex")}`;
      const build = spawnSync("docker", ["build", "-t", imageTag, path.join(taskDir, "environment")], {
        encoding: "utf8",
        timeout: 300_000,
      });
      if (build.status !== 0) {
        failures.push(`Docker build failed (exit=${build.status}): ${(build.stderr || "").slice(-500)}`);
      }
    }

    if (failures.length === 0) {
      const oracleRes = opts.docker
        ? executeDockerTrial(taskDir, imageTag, oracleScript)
        : executeLocalTrial(taskDir, oracleScript);
      const noopRes = opts.docker
        ? executeDockerTrial(taskDir, imageTag, null)
        : executeLocalTrial(taskDir, null);

      report.oracle = oracleRes;
      report.noop = noopRes;

      const minOracle = opts.continuous ? 0.9 : 0.999;
      const maxNoop = opts.continuous ? 0.1 : 0.001;

      const oracleSolOk = opts.docker ? true : oracleRes.solution_exit === 0 && !oracleRes.solution_timed_out;
      report.oracle_ok =
        oracleSolOk &&
        !oracleRes.test_timed_out &&
        oracleRes.reward_valid &&
        oracleRes.reward >= minOracle;

      if (!report.oracle_ok) {
        failures.push(
          `Oracle failed sanity check (reward_valid=${oracleRes.reward_valid}, reward=${oracleRes.reward}, err=${oracleRes.reward_error || "none"})`
        );
      }

      // On No-op, verifier MUST NOT crash/timeout AND MUST write a valid low reward!
      report.noop_ok =
        !noopRes.test_timed_out &&
        noopRes.reward_valid &&
        noopRes.reward <= maxNoop;

      if (!report.noop_ok) {
        failures.push(
          `No-op baseline failed sanity check (reward_valid=${noopRes.reward_valid}, reward=${noopRes.reward}, err=${noopRes.reward_error || "none"})`
        );
      }

      if (imageTag) {
        spawnSync("docker", ["rmi", "-f", imageTag], { stdio: "ignore" });
      }
    }
  }

  report.passed = failures.length === 0;
  console.log(JSON.stringify(report, null, 2));
  process.exit(report.passed ? 0 : 1);
}

main();
