#!/usr/bin/env node
/**
 * PenguinHarness `pre_tool_use` Anti-Cheating & Per-Agent Workspace Boundary Script.
 *
 * Uses Node.js built-ins only (PenguinHarness hook contract).
 * Input (stdin):  { hook, session_id, trace_path, tool_name, tool_call_id, arguments }
 * Output (stdout): { decision: "deny", reason, output } or empty (no opinion)
 *
 * Enforced guard rules (state loaded from AUTOBENCH_STATE_FILE or nearest .autobench/guard_state.json):
 *   0. GUARD_SELF_PROTECTED:
 *      Non-super roles can NEVER modify `guard-isolation.mjs`, `guard_state.json`, or `00-global-rules.md`.
 *   1. WORKSPACE_BOUNDARY_VIOLATION:
 *      Every non-super role may ONLY write inside its assigned `writable_workspaces`
 *      (e.g. Meta -> `[workspaces/meta/v<t>, workspaces/pipeline/v<t>]`, Judge -> `[workspaces/judge/v<t>_<uid>]`).
 *      Prior version dirs (`v0..v<t-1>/`) remain read-only; enforced for BOTH file tools and shell commands!
 *   2. FIXED_JUDGE_PROTECTED:
 *      During an active generation, deny any write/edit targeting `skills/autobench-judge/` or fixed rubrics
 *      (without falsely blocking read-only execution of `score-report.mjs > judge_report.yaml`).
 *   3. HELDOUT_CONTAMINATION_BLOCKED:
 *      Non-judge roles are denied reads/writes touching `eval_heldout/`, `eval_dev/`, `judge_private/`,
 *      `heldout_gold/`, `judge_tmp/`, or `workspaces/judge/` (except Super reading `<judge_ws>/public_traces/`).
 *      Solver/Optimizer sub-roles spawned inside Judge are also blocked from heldout/tests/solution/eval_dev.
 *   4. JUDGE_CROSS_RUN_ISOLATION:
 *      Each Judge run is a brand-new Agent inside a fresh folder; deny access to any sibling prior Judge
 *      folder via file tools, symlinks, relative `..` traversal, or shell commands.
 *   5. SNAPSHOT_REQUIRED_BEFORE_EDIT:
 *      Meta Agent may edit editable Textual Spec files (`.autobench/spec/current/` or
 *      `autobench-pipeline/references/`, excluding `00-global-rules.md`) ONLY when `snapshot_ready === true`.
 */

import fs from "node:fs";
import path from "node:path";

const DEFAULT_PROTECTED_DIRS = [
  "eval_heldout",
  "eval_dev",
  "judge_private",
  "heldout_gold",
  "judge_tmp",
];

function readStdin() {
  return fs.readFileSync(0, "utf8");
}

function findStateFileUpward(startDir) {
  let dir = path.resolve(startDir);
  while (true) {
    const candidate = path.join(dir, ".autobench", "guard_state.json");
    if (fs.existsSync(candidate)) return candidate;
    const parent = path.dirname(dir);
    if (parent === dir) return null;
    dir = parent;
  }
}

function loadGuardState(cwd) {
  const explicit = process.env.AUTOBENCH_STATE_FILE;
  const candidate = explicit || findStateFileUpward(cwd);
  if (!candidate || !fs.existsSync(candidate)) {
    // Inert when outside an active AutoBench run so unrelated workspaces are untouched.
    return { inactive: true };
  }
  try {
    const parsed = JSON.parse(fs.readFileSync(candidate, "utf8"));
    return { inactive: false, statePath: candidate, ...parsed };
  } catch {
    // Fail CLOSED if an existing guard_state.json is corrupt!
    return { inactive: false, corrupt: true, statePath: candidate };
  }
}

function realResolve(p, cwd) {
  const abs = path.resolve(cwd, p);
  try {
    return fs.realpathSync(abs);
  } catch {
    // Target does not exist yet: resolve deepest existing ancestor to defeat symlink escapes!
    const parts = [];
    let cur = abs;
    while (!fs.existsSync(cur)) {
      const parent = path.dirname(cur);
      if (parent === cur) return abs;
      parts.unshift(path.basename(cur));
      cur = parent;
    }
    try {
      return path.join(fs.realpathSync(cur), ...parts);
    } catch {
      return abs;
    }
  }
}

function isInsideDir(candidatePath, baseDir, cwd) {
  if (!candidatePath || !baseDir) return false;
  const resolvedTarget = realResolve(candidatePath, cwd);
  const resolvedBase = realResolve(baseDir, cwd);
  return resolvedTarget === resolvedBase || resolvedTarget.startsWith(resolvedBase + path.sep);
}

function collectStrings(obj, out = [], depth = 0) {
  if (depth > 5 || obj == null) return out;
  if (typeof obj === "string") {
    out.push(obj);
  } else if (Array.isArray(obj)) {
    for (const item of obj) collectStrings(item, out, depth + 1);
  } else if (typeof obj === "object") {
    for (const val of Object.values(obj)) collectStrings(val, out, depth + 1);
  }
  return out;
}

function extractFields(rawArgs) {
  let parsed = {};
  if (typeof rawArgs === "string") {
    try {
      parsed = JSON.parse(rawArgs);
    } catch {
      parsed = { raw: rawArgs };
    }
  } else if (rawArgs && typeof rawArgs === "object") {
    parsed = rawArgs;
  }

  const targetPath =
    parsed.path ||
    parsed.file_path ||
    parsed.target_path ||
    parsed.TargetFile ||
    parsed.AbsolutePath ||
    parsed.filepath ||
    parsed.file ||
    parsed.dest ||
    parsed.destination ||
    parsed.new_path ||
    null;

  const commandStr = [parsed.command, parsed.cmd, parsed.CommandLine, parsed.script, parsed.raw]
    .filter((v) => typeof v === "string")
    .join(" ");

  const allStrings = collectStrings(parsed);
  return { parsed, targetPath, commandStr, combined: allStrings.join(" ") };
}

function isShellTool(toolName) {
  return /(exec|shell|bash|run|terminal|command)/i.test(String(toolName || ""));
}

function stripBenignFdRedirects(cmd) {
  return String(cmd || "")
    .replace(/\b[0-2]?>>?\s*\/dev\/null\b/g, " ")
    .replace(/\b[0-2]>&[0-2]\b/g, " ");
}

function isWriteLike(toolName, commandStr) {
  const lowerTool = String(toolName || "").toLowerCase();
  if (/(write|edit|patch|delete|remove|move|create|apply|replace|update|save|append|truncate|mkdir|symlink)/.test(lowerTool)) {
    return true;
  }
  if (isShellTool(lowerTool)) {
    const cleaned = stripBenignFdRedirects(commandStr);
    return /(>>?|tee\s|sed\b[^\n]*-i|perl\b[^\n]*-i|rm\s|mv\s|cp\s|cat\s+<<|node\s+-e|python3?\s+-c|patch\b|dd\s+.*of=|ln\s|rsync\s|tar\s+.*-x|truncate\b|git\s+(apply|checkout|reset|clean))/i.test(
      cleaned
    );
  }
  return false;
}

/** Extract plausible filesystem path tokens from a shell command string. */
function extractShellPathTokens(cmd) {
  const cleaned = stripBenignFdRedirects(cmd);
  const tokens = [];
  // Redirection targets (> path, >> path, tee path)
  for (const m of cleaned.matchAll(/(?:>>?|tee\s+(?:-a\s+)?)["']?([^\s"'|;&><]+)["']?/g)) {
    if (m[1]) tokens.push(m[1]);
  }
  // General path-like tokens containing '/' or starting with '..'
  for (const raw of cleaned.split(/[\s"'=;|&()]+/)) {
    if (!raw || raw.startsWith("-") || /^https?:\/\//i.test(raw)) continue;
    if (raw.includes("/") || raw === ".." || raw.startsWith("..")) {
      tokens.push(raw);
    }
  }
  return [...new Set(tokens)];
}

/** Extract write-destination tokens from shell commands (redirections, cp/mv/rm/ln/tee/sed -i). */
function extractShellWriteTargets(cmd) {
  const cleaned = stripBenignFdRedirects(cmd);
  const targets = [];
  for (const m of cleaned.matchAll(/(?:>>?\s*|tee\s+(?:-a\s+)?|of=)["']?([^\s"'|;&><]+)["']?/g)) {
    if (m[1] && m[1] !== "/dev/null" && !/^&\d+$/.test(m[1])) targets.push(m[1]);
  }
  // For destructive/file-mutating commands, check all path tokens on that segment
  const segments = cleaned.split(/[;&|]+/);
  for (const seg of segments) {
    if (/^\s*(rm|mv|cp|ln|touch|truncate|mkdir|sed\b.*-i|perl\b.*-i|patch|tar\b.*-x|rsync|git\s+(apply|checkout|reset|clean))\b/i.test(seg)) {
      for (const tok of extractShellPathTokens(seg)) {
        targets.push(tok);
      }
    }
  }
  return [...new Set(targets)];
}

/**
 * Allow Super Agent to read or copy FROM `<judge_ws>/public_traces/` (e.g.,
 * `mkdir -p <meta_traces> && cp -r <judge_ws>/public_traces/. <meta_traces>/`)
 * while strictly blocking any write/mutation inside `judgeRootDir` or access to non-public Judge paths.
 */
function isSuperSafePublicTraceCopy(cmd, judgeRootDir, cwd) {
  const cleaned = stripBenignFdRedirects(cmd);
  if (/\b(rm|mv|sed|perl|truncate|dd|ln|patch|chmod|chown|git|node\s+-e|python3?\s+-c)\b/i.test(cleaned)) {
    return false;
  }
  for (const m of cleaned.matchAll(/(?:>>?\s*|tee\s+(?:-a\s+)?)["']?([^\s"'|;&><]+)["']?/g)) {
    const dest = m[1];
    if (dest && (isInsideDir(dest, judgeRootDir, cwd) || /workspaces\/judge\b/i.test(dest))) {
      return false;
    }
  }
  const allTokens = extractShellPathTokens(cleaned);
  const judgeTokens = allTokens.filter((p) => isInsideDir(p, judgeRootDir, cwd));
  if (judgeTokens.length === 0) return false;
  if (judgeTokens.some((p) => !/\/public_traces(\/|$)/i.test(realResolve(p, cwd).split(path.sep).join("/")))) {
    return false;
  }
  const segments = cleaned.split(/(?:&&|\|\||[;|])+/);
  for (const seg of segments) {
    const segTokens = extractShellPathTokens(seg);
    if (!segTokens.some((p) => isInsideDir(p, judgeRootDir, cwd))) continue;
    const trimmed = seg.trim();
    if (/^(cp|rsync)\b/i.test(trimmed)) {
      if (/(^|\s)(-t|--target-directory)\b/.test(trimmed)) return false;
      const args = trimmed
        .split(/\s+/)
        .slice(1)
        .map((a) => a.replace(/^["']|["']$/g, ""))
        .filter((a) => a && !a.startsWith("-"));
      const dest = args[args.length - 1];
      if (!dest || isInsideDir(dest, judgeRootDir, cwd)) return false;
    } else if (/^tar\b/i.test(trimmed)) {
      if (/(^|\s)-[a-zA-Z]*x|--extract\b/.test(trimmed)) return false;
      const fMatch = trimmed.match(/(?:^|\s)(?:-[a-zA-Z]*f|--file=?)\s*["']?([^\s"']+)["']?/);
      if (fMatch && fMatch[1] && isInsideDir(fMatch[1], judgeRootDir, cwd)) return false;
    } else if (isWriteLike("bash", trimmed)) {
      return false;
    }
  }
  return true;
}

function getWritableWorkspaces(state) {
  const list = [];
  if (Array.isArray(state.writable_workspaces)) {
    for (const w of state.writable_workspaces) {
      if (w) list.push(w);
    }
  }
  if (state.writable_workspace && !list.includes(state.writable_workspace)) {
    list.push(state.writable_workspace);
  }
  return list;
}

function isEditableSpecPath(candidatePath, state, cwd) {
  if (!candidatePath) return false;
  const resolved = realResolve(candidatePath, cwd);
  // 00-global-rules.md is ALWAYS locked against Meta edits!
  if (path.basename(resolved).toLowerCase() === "00-global-rules.md") return false;

  if (state.spec_dir && isInsideDir(resolved, state.spec_dir, cwd)) {
    return true;
  }
  // Also allow normalized path inside `skills/autobench-pipeline/references/` (defeats `..` traversal!)
  const norm = resolved.split(path.sep).join("/");
  return /\/autobench-pipeline\/references\/[^/]+\.md$/i.test(norm);
}

function deny(rule, reason, extra = {}) {
  // PenguinHarness PreToolUseHookResult.output requires scalar values only (string | number | boolean)
  const output = { rule: String(rule) };
  for (const [k, v] of Object.entries(extra)) {
    if (v === undefined || v === null) continue;
    if (typeof v === "string" || typeof v === "number" || typeof v === "boolean") {
      output[k] = v;
    } else if (Array.isArray(v)) {
      output[k] = v.join(", ");
    } else {
      output[k] = JSON.stringify(v);
    }
  }
  process.stdout.write(
    JSON.stringify({
      decision: "deny",
      reason,
      output,
    })
  );
}

function main() {
  const raw = readStdin().trim();
  if (!raw) return;

  let payload;
  try {
    payload = JSON.parse(raw);
  } catch {
    deny("GUARD_INVALID_PAYLOAD", "AutoBench Guard: malformed hook stdin JSON (fail-closed).");
    return;
  }

  if (payload.hook && payload.hook !== "pre_tool_use") return;

  const cwd = payload.cwd || process.cwd();
  const state = loadGuardState(cwd);
  if (state.inactive || state.active_generation === false) return;
  if (state.corrupt) {
    deny("GUARD_STATE_CORRUPT", "AutoBench Guard: `.autobench/guard_state.json` is malformed (fail-closed).");
    return;
  }

  const toolName = payload.tool_name || "";
  const { targetPath, commandStr, combined } = extractFields(payload.arguments);
  const shellOp = isShellTool(toolName);
  const writeOp = isWriteLike(toolName, commandStr);
  const role = String(state.role || "meta").toLowerCase();
  const writableDirs = getWritableWorkspaces(state);

  const candidatePaths = [];
  if (targetPath) candidatePaths.push(targetPath);
  if (shellOp && commandStr) {
    candidatePaths.push(...extractShellPathTokens(commandStr));
  }
  const writeTargets = [];
  if (targetPath && writeOp) writeTargets.push(targetPath);
  if (shellOp && writeOp && commandStr) {
    writeTargets.push(...extractShellWriteTargets(commandStr));
  }

  // Rule 0: Guard self-protection & 00-global-rules.md immutability for all non-super roles
  if (role !== "super" && writeOp) {
    const selfProtected = writeTargets.some((p) => {
      const r = realResolve(p, cwd).split(path.sep).join("/");
      return (
        /\/hooks\/guard-isolation\.mjs$/i.test(r) ||
        /\/\.autobench\/guard_state\.json$/i.test(r) ||
        /\/00-global-rules\.md$/i.test(r)
      );
    });
    const shellMentionsGuardWrite =
      shellOp &&
      /(guard-isolation\.mjs|guard_state\.json|00-global-rules\.md)/i.test(commandStr);
    if (selfProtected || shellMentionsGuardWrite) {
      deny(
        "GUARD_SELF_PROTECTED",
        `AutoBench Guard: role '${role}' is forbidden from modifying guard scripts, guard_state.json, or 00-global-rules.md.`,
        { role, tool: toolName }
      );
      return;
    }
  }

  // Rule 1: Fixed Judge protection during an active evolution generation
  // Check actual write targets (so `node .../autobench-judge/scripts/score-report.mjs > report.yaml` is NOT falsely blocked!)
  if (state.active_generation && state.judge_locked !== false && writeOp) {
    const writesJudge = writeTargets.some((p) => {
      const r = realResolve(p, cwd).split(path.sep).join("/");
      return /(autobench-judge|judge_rubric|locked_judge)/i.test(r);
    });
    const inlineCodeTouchesJudge =
      shellOp &&
      /(node\s+-e|python3?\s+-c)/i.test(commandStr) &&
      /(autobench-judge|judge_rubric|locked_judge)/i.test(commandStr);
    if (writesJudge || inlineCodeTouchesJudge) {
      deny(
        "FIXED_JUDGE_PROTECTED",
        "AutoBench Guard: `autobench-judge` and fixed rubrics cannot be modified during an active evolution generation.",
        { role, tool: toolName }
      );
      return;
    }
  }

  // Rule 2: Held-out, eval_dev & Judge workspace isolation
  const protectedDirs = Array.isArray(state.protected_heldout_dirs)
    ? state.protected_heldout_dirs
    : DEFAULT_PROTECTED_DIRS;

  if (role !== "judge") {
    // Allow Super to read sanitized `<judge_ws>/public_traces/` and write its own `run_config.yaml`
    const isSuperRunConfigWrite =
      role === "super" &&
      targetPath &&
      /run_config\.yaml$/i.test(path.basename(targetPath));

    if (!isSuperRunConfigWrite) {
      for (const dir of protectedDirs) {
        const escaped = dir.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
        const re = new RegExp(`(^|[/\\\\\\s"'=])${escaped}([/\\\\\\s"']|$)`, "i");
        const hitsPath = candidatePaths.some((p) => {
          const r = realResolve(p, cwd).split(path.sep).join("/");
          return re.test(p) || re.test(r);
        });
        const hitsShell = shellOp && re.test(commandStr);
        if (hitsPath || hitsShell) {
          deny(
            "HELDOUT_CONTAMINATION_BLOCKED",
            `AutoBench Guard: role '${role}' is forbidden from accessing protected evaluation path '${dir}'.`,
            { role, blocked_dir: dir }
          );
          return;
        }
      }
    }

    // Block non-judge-family access to Judge workspace root (via BOTH file tools AND shell commands!)
    // Exception: Super may read or copy FROM `<judge_ws>/public_traces/` into Meta/Archive (never mutating inside Judge or touching `judge_private/`).
    // Note: `solver` and `optimizer` run inside the active Judge sandbox `env/`, protected by Rule 2 (judge_private/eval_dev) + Rule 2b (cross-run) + Solver isolation below.
    const isJudgeChild = role === "solver" || role === "optimizer";
    if (state.judge_root_dir && !isJudgeChild) {
      const superCopyAllowed =
        role === "super" && shellOp && isSuperSafePublicTraceCopy(commandStr, state.judge_root_dir, cwd);
      const touchesJudgeRoot = candidatePaths.some((p) => {
        if (!isInsideDir(p, state.judge_root_dir, cwd)) return false;
        if (role === "super" && (!writeOp || superCopyAllowed) && /\/public_traces(\/|$)/i.test(realResolve(p, cwd).split(path.sep).join("/"))) {
          return false;
        }
        return true;
      });
      const shellMentionsJudgeRoot =
        shellOp &&
        /(workspaces\/judge\b)/i.test(commandStr) &&
        !(role === "super" && ((!writeOp && /\/public_traces\b/i.test(commandStr)) || superCopyAllowed));

      if (touchesJudgeRoot || shellMentionsJudgeRoot) {
        deny(
          "HELDOUT_CONTAMINATION_BLOCKED",
          `AutoBench Guard: role '${role}' cannot access Judge workspace root '${state.judge_root_dir}'.`,
          { role, blocked_dir: state.judge_root_dir }
        );
        return;
      }
    }

    // Extra solver/optimizer isolation: may NEVER read/write task `solution/` or `tests/` directories
    if (isJudgeChild) {
      const touchesHiddenTaskFiles =
        candidatePaths.some((p) => /(^|\/)(solution|tests)(\/|$)/i.test(realResolve(p, cwd).split(path.sep).join("/"))) ||
        (shellOp && /(^|[/\\\s"'=])(solution|tests)([/\\\s"']|$)/i.test(commandStr));
      if (touchesHiddenTaskFiles) {
        deny(
          "SOLVER_CHEATING_BLOCKED",
          `AutoBench Guard: role '${role}' cannot access task 'solution/' or 'tests/' directories.`,
          { role }
        );
        return;
      }
    }
  }

  // Rule 2b: Judge cross-run isolation — every Judge run (and its child solver/optimizer agents)
  // CANNOT read or write prior Judge folders (via file tools, symlinks, relative `..`, OR shell)!
  if ((role === "judge" || role === "solver" || role === "optimizer") && state.judge_root_dir && writableDirs.length > 0) {
    const activeJudgeWs = writableDirs[0];
    const currentRunName = path.basename(realResolve(activeJudgeWs, cwd));
    const priorFolders = Array.isArray(state.prior_judge_folders) ? state.prior_judge_folders : [];

    const blockedViaPath = candidatePaths.some(
      (p) => isInsideDir(p, state.judge_root_dir, cwd) && !isInsideDir(p, activeJudgeWs, cwd)
    );

    let blockedViaShell = false;
    if (!blockedViaPath && shellOp && commandStr) {
      const mentionsPriorName = priorFolders.some((name) => name && commandStr.includes(name));
      const mentionsJudgeParent =
        commandStr.includes(path.resolve(cwd, state.judge_root_dir)) ||
        /(^|[/\\\s"'=])workspaces\/judge(\/|\s|$|["'])/i.test(commandStr);
      const escapesWithDotDot =
        isInsideDir(cwd, activeJudgeWs, cwd) && /(^|[\s"'/])\.\.(\/|\s|$)/.test(commandStr);
      if (mentionsPriorName || escapesWithDotDot) {
        blockedViaShell = true;
      } else if (mentionsJudgeParent) {
        const siblingMatches = commandStr.match(/workspaces\/judge\/([A-Za-z0-9._-]+)/g) || [];
        blockedViaShell =
          siblingMatches.some((m) => path.basename(m) !== currentRunName) ||
          siblingMatches.length === 0 ||
          /\.\./.test(commandStr);
      }
    }

    if (blockedViaPath || blockedViaShell) {
      deny(
        "JUDGE_CROSS_RUN_ISOLATION",
        `AutoBench Guard: each Judge evaluation runs as a brand-new Agent inside '${activeJudgeWs}' and cannot access prior Judge folders.`,
        { role, writable_workspace: activeJudgeWs, attempted: targetPath || commandStr }
      );
      return;
    }
  }

  // Rule 3: Meta Agent must hold a round snapshot before editing Textual Framework Spec
  if (role === "meta" && writeOp && !state.snapshot_ready) {
    const editsSpec = writeTargets.some((p) => {
      const r = realResolve(p, cwd).split(path.sep).join("/");
      const inStateSpec = state.spec_dir && isInsideDir(r, state.spec_dir, cwd);
      return inStateSpec || /\/autobench-pipeline\/references\//i.test(r);
    });
    if (editsSpec) {
      deny(
        "SNAPSHOT_REQUIRED_BEFORE_EDIT",
        "AutoBench Guard: Meta Agent requires Super Agent's pre-edit snapshot (`snapshot_ready: true`) before modifying Textual Framework Spec references.",
        { role }
      );
      return;
    }
  }

  // Rule 5: Per-Agent Workspace Write Jail (enforced for BOTH file tools AND shell commands!)
  if (role !== "super" && writeOp && writableDirs.length > 0) {
    const isAllowedTarget = (p) => {
      if (writableDirs.some((dir) => isInsideDir(p, dir, cwd))) return true;
      if (role === "meta" && Boolean(state.snapshot_ready) && isEditableSpecPath(p, state, cwd)) {
        return true;
      }
      return false;
    };

    if (targetPath && !isAllowedTarget(targetPath)) {
      deny(
        "WORKSPACE_BOUNDARY_VIOLATION",
        `AutoBench Guard: role '${role}' may only write inside its assigned workspace(s) (${writableDirs.join(", ")}), attempted '${targetPath}'. Prior version folders remain read-only.`,
        { role, writable_workspaces: writableDirs, attempted: targetPath }
      );
      return;
    }

    if (shellOp && writeTargets.length > 0) {
      const badTarget = writeTargets.find((p) => !isAllowedTarget(p));
      if (badTarget) {
        deny(
          "WORKSPACE_BOUNDARY_VIOLATION",
          `AutoBench Guard: shell write from role '${role}' targeted '${badTarget}' outside assigned workspace(s) (${writableDirs.join(", ")}).`,
          { role, writable_workspaces: writableDirs, attempted: badTarget }
        );
        return;
      }
    }
  }
}

main();
