#!/usr/bin/env node
/**
 * AutoBench Fixed Judge Score Aggregator (`score-report.mjs`).
 *
 * Computes:
 *   - Ruler 1: Partial-order concordance (Somers' D / Kendall's tau on ordered tier pairs; supports
 *     tied frontier ranks), tier spread, per-item inversion rate, and strong-model healthy band
 *     [10%, 70%] (anti-collapse floor >= 10% AND anti-saturation cap <= 70%).
 *   - Ruler 2: Self-contained RSI transfer delta (gracefully skipped & weight-renormalized when
 *     `rsi_transfer.enabled === false` for raw-seed users without a frozen Dev benchmark).
 *   - Ruler 3: Rubric audit summary with `no_score_inversion` + mode switch (`user` | `dev_exp`).
 *   - Outputs strict, properly escaped protocol YAML.
 *
 * Pure Node.js built-ins only.
 * Usage: node score-report.mjs <raw_judge_input.json>
 */

import fs from "node:fs";

const STRONG_MODEL_MIN_FLOOR = 0.1;
const STRONG_MODEL_MAX_CAP = 0.7;

function yStr(v) {
  return JSON.stringify(String(v ?? ""));
}

function r4(x) {
  return Number(Number(x).toFixed(4));
}

function toFiniteScore(v, label) {
  const n = Number(v);
  if (v === "" || v === null || v === undefined || !Number.isFinite(n) || n < 0 || n > 1) {
    throw new Error(`Invalid score '${v}' for ${label} (expected finite number in [0, 1])`);
  }
  return n;
}

function toFiniteNumber(v, label) {
  const n = Number(v);
  if (v === "" || v === null || v === undefined || !Number.isFinite(n)) {
    throw new Error(`Invalid numeric value '${v}' for ${label} (expected finite number)`);
  }
  return n;
}

/**
 * Partial-order concordance (Somers' D_{obs|exp}):
 * - Reduces to exact Kendall's tau when expected_ranks are strictly distinct (weak < mid < strong).
 * - Gracefully handles tied expected_ranks (e.g., GPT & Claude both rank 3, DeepSeek & Qwen both
 *   rank 2) without penalizing natural score differences between peer models in the same tier,
 *   while still penalizing flat/collapsed observed ties across different expected tiers.
 */
function partialOrderConcordance(expectedOrder, observedScores) {
  const n = expectedOrder.length;
  if (n < 2) return 0;
  let concordant = 0;
  let discordant = 0;
  let comparablePairs = 0;
  for (let i = 0; i < n; i++) {
    for (let j = i + 1; j < n; j++) {
      const dExp = expectedOrder[j] - expectedOrder[i];
      if (dExp === 0) continue; // Peer models in the same expected tier are not ordered against each other
      comparablePairs++;
      const dObs = observedScores[j] - observedScores[i];
      if (dObs === 0) continue; // Observed tie across distinct expected tiers reduces concordance toward 0
      if (dExp * dObs > 0) concordant++;
      else discordant++;
    }
  }
  if (comparablePairs === 0) return 0;
  return r4((concordant - discordant) / comparablePairs);
}

function mean(arr) {
  if (!arr.length) return 0;
  return arr.reduce((a, b) => a + Number(b), 0) / arr.length;
}

function main() {
  const inputPath = process.argv[2];
  if (!inputPath || !fs.existsSync(inputPath)) {
    console.error("Usage: node score-report.mjs <raw_judge_input.json>");
    process.exit(2);
  }

  let raw;
  try {
    raw = JSON.parse(fs.readFileSync(inputPath, "utf8"));
  } catch (err) {
    console.error(`Malformed JSON in ${inputPath}: ${err.message}`);
    process.exit(1);
  }

  const status = raw.status || "ok";
  const rawTiers = Array.isArray(raw.tiers) ? raw.tiers : [];
  let inferredRuns = Number.isInteger(raw.runs_per_task) && raw.runs_per_task > 0 ? raw.runs_per_task : null;
  const tiers = rawTiers.map((t, idx) => {
    const name = String(t.name || `tier_${idx + 1}`);
    const expectedRank = Number(t.expected_rank ?? idx + 1);
    if (!Number.isFinite(expectedRank)) {
      throw new Error(`Invalid expected_rank for tier '${name}'`);
    }
    const taskTrials = Array.isArray(t.task_trials)
      ? t.task_trials.map((trials, si) => {
          if (!Array.isArray(trials) || trials.length === 0) {
            throw new Error(`Invalid task_trials for ${name}[${si}] (expected non-empty array)`);
          }
          if (inferredRuns === null) inferredRuns = trials.length;
          return trials.map((r, ri) => toFiniteScore(r, `${name}[${si}].trial[${ri}]`));
        })
      : null;
    const scores = Array.isArray(t.task_scores)
      ? t.task_scores.map((s, si) => toFiniteScore(s, `${name}[${si}]`))
      : taskTrials
        ? taskTrials.map((trials) => mean(trials))
        : [];
    const passAtK =
      t.pass_at_k !== undefined && t.pass_at_k !== null
        ? toFiniteScore(t.pass_at_k, `${name}.pass_at_k`)
        : taskTrials && taskTrials.length > 0
          ? mean(taskTrials.map((trials) => (trials.some((r) => r >= 1) ? 1 : 0)))
          : null;
    const passAllK =
      t.pass_all_k !== undefined && t.pass_all_k !== null
        ? toFiniteScore(t.pass_all_k, `${name}.pass_all_k`)
        : taskTrials && taskTrials.length > 0
          ? mean(taskTrials.map((trials) => (trials.every((r) => r >= 1) ? 1 : 0)))
          : null;
    const trialPassRates = taskTrials
      ? taskTrials.map((trials) => mean(trials.map((r) => (r >= 1 ? 1 : 0))))
      : null;
    return {
      name,
      expected_rank: expectedRank,
      task_scores: scores,
      task_trials: taskTrials,
      pass_rate: t.pass_rate !== undefined && t.pass_rate !== null ? toFiniteScore(t.pass_rate, `${name}.pass_rate`) : null,
      task_pass_rates: Array.isArray(t.task_pass_rates)
        ? t.task_pass_rates.map((s, si) => toFiniteScore(s, `${name}.task_pass_rates[${si}]`))
        : trialPassRates,
      pass_at_k: passAtK,
      pass_all_k: passAllK,
    };
  });
  const runsPerTask = inferredRuns ?? 1;

  // Validate uniform task_scores length across all tiers when tiers exist
  const taskCount = tiers.length > 0 ? tiers[0].task_scores.length : Number(raw.task_count || 0);
  for (const t of tiers) {
    if (t.task_scores.length !== taskCount) {
      throw new Error(`Mismatched task_scores length for tier '${t.name}' (${t.task_scores.length} vs ${taskCount})`);
    }
  }

  const expectedOrder = tiers.map((t) => t.expected_rank);
  const rawTierMeans = tiers.map((t) => mean(t.task_scores));
  const tierMeans = rawTierMeans.map(r4);
  const tau = partialOrderConcordance(expectedOrder, rawTierMeans);

  const maxRank = tiers.length ? Math.max(...expectedOrder) : 0;
  const minRank = tiers.length ? Math.min(...expectedOrder) : 0;
  const topTiers = tiers
    .map((t, idx) => ({ t, idx, mean: rawTierMeans[idx] }))
    .filter((x) => x.t.expected_rank === maxRank);
  const bottomTiers = tiers
    .map((t, idx) => ({ t, idx, mean: rawTierMeans[idx] }))
    .filter((x) => x.t.expected_rank === minRank);

  const computeTierPassRate = (entry) => {
    if (!entry) return 0;
    if (entry.t.pass_rate !== null) return entry.t.pass_rate;
    if (entry.t.task_pass_rates && entry.t.task_pass_rates.length > 0) {
      return mean(entry.t.task_pass_rates);
    }
    const arr = entry.t.task_scores;
    return arr.length > 0 ? arr.filter((s) => s >= 1).length / arr.length : 0;
  };

  // Pick the highest-scoring top-tier model for reporting, and check cap across ALL top-tier peers
  const strongestEntry = topTiers.length
    ? topTiers.reduce((best, cur) => {
        if (cur.mean !== best.mean) return cur.mean > best.mean ? cur : best;
        return computeTierPassRate(cur) >= computeTierPassRate(best) ? cur : best;
      }, topTiers[0])
    : null;
  const weakestMean = bottomTiers.length ? mean(bottomTiers.map((x) => x.mean)) : 0;

  const strongestScoreRaw = strongestEntry ? strongestEntry.mean : 0;
  const strongestPassRateRaw = strongestEntry ? computeTierPassRate(strongestEntry) : 0;
  const strongestScore = r4(strongestScoreRaw);
  const strongestPassRate = r4(strongestPassRateRaw);
  const tierSpread = tiers.length >= 2 ? r4(strongestScoreRaw - weakestMean) : 0;

  // Healthy band: [10%, 70%] — neither saturated (>70%) nor collapsed (<10%)!
  const strongModelSaturated =
    topTiers.length > 0 &&
    topTiers.some((x) => x.mean > STRONG_MODEL_MAX_CAP || computeTierPassRate(x) > STRONG_MODEL_MAX_CAP);
  const strongModelCollapsed = tiers.length > 0 && taskCount > 0 && strongestScoreRaw < STRONG_MODEL_MIN_FLOOR;

  let healthyCount = 0;
  let zeroCount = 0;
  let oneCount = 0;
  let invertedCount = 0;

  if (tiers.length > 0 && taskCount > 0) {
    for (let i = 0; i < taskCount; i++) {
      const scoresAcrossTiers = tiers.map((t) => t.task_scores[i]);
      const avg = mean(scoresAcrossTiers);
      if (scoresAcrossTiers.every((s) => s === 0)) zeroCount++;
      if (scoresAcrossTiers.every((s) => s === 1)) oneCount++;

      // Check per-item inversion: any strictly lower-ranked tier outscoring a strictly higher-ranked tier
      let itemInverted = false;
      for (let a = 0; a < tiers.length; a++) {
        for (let b = 0; b < tiers.length; b++) {
          if (tiers[a].expected_rank < tiers[b].expected_rank && tiers[a].task_scores[i] > tiers[b].task_scores[i]) {
            itemInverted = true;
            break;
          }
        }
        if (itemInverted) break;
      }
      if (itemInverted) invertedCount++;

      // An inverted task NEVER counts as healthy!
      if (!itemInverted && avg >= 0.1 && avg <= 0.85) {
        healthyCount++;
      }
    }
  }

  const healthyRatio = tiers.length > 0 && taskCount > 0 ? r4(healthyCount / taskCount) : 0;
  const zeroRatio = tiers.length > 0 && taskCount > 0 ? r4(zeroCount / taskCount) : 0;
  const oneRatio = tiers.length > 0 && taskCount > 0 ? r4(oneCount / taskCount) : 0;
  const inversionRatio = tiers.length > 0 && taskCount > 0 ? r4(invertedCount / taskCount) : 0;

  const rsi = raw.rsi_transfer || {};
  const rsiEnabled = rsi.enabled !== false && (rsi.dev_baseline !== undefined || rsi.dev_after_rsi !== undefined || rsi.train_gain !== undefined);
  const devBaseline = rsiEnabled ? r4(toFiniteScore(rsi.dev_baseline ?? 0, "rsi_transfer.dev_baseline")) : null;
  const devAfterRsi = rsiEnabled ? r4(toFiniteScore(rsi.dev_after_rsi ?? 0, "rsi_transfer.dev_after_rsi")) : null;
  const devDelta = rsiEnabled ? r4(devAfterRsi - devBaseline) : null;
  const trainGain = rsiEnabled ? r4(toFiniteNumber(rsi.train_gain ?? 0, "rsi_transfer.train_gain")) : null;

  const rub = raw.rubric_audit || {};
  const mode = rub.mode === "dev_exp" ? "dev_exp" : "user";
  const rubQuality = status === "ok" && rub.mean_quality_score !== undefined
    ? r4(toFiniteScore(rub.mean_quality_score, "rubric_audit.mean_quality_score"))
    : r4(rub.mean_quality_score ?? 0);
  const rubPass = status === "ok" && rub.pass_rate !== undefined
    ? r4(toFiniteScore(rub.pass_rate, "rubric_audit.pass_rate"))
    : r4(rub.pass_rate ?? 0);
  const defectTags = Array.isArray(rub.top_defect_tags) ? rub.top_defect_tags : [];

  // Automatic diagnostic flags surfaced cleanly to Meta Agent
  const autoDiagnostics = [];
  if (status === "ok" && tiers.length > 0 && tiers.length < 3) {
    autoDiagnostics.push("insufficient_model_tiers_under_3");
  }
  if (strongModelSaturated) autoDiagnostics.push("strong_model_saturated_over_70pct");
  if (strongModelCollapsed) autoDiagnostics.push("strong_model_collapsed_under_10pct");
  if (rsiEnabled && trainGain > 0.05 && devDelta <= 0) autoDiagnostics.push("rsi_no_transfer");
  if (inversionRatio > 0.2) autoDiagnostics.push("high_item_inversion");

  // Composite summary score (0 when invalid/empty; renormalizes weights when RSI disabled)
  let composite = 0;
  if (status === "ok" && taskCount > 0 && tiers.length > 0) {
    const normTau = Math.max(0, (tau + 1) / 2);
    const spreadScore = Math.max(0, Math.min(1, tierSpread / 0.35));
    const r1Score = 0.55 * normTau + 0.25 * spreadScore + 0.2 * healthyRatio * (1 - zeroRatio * 0.5);
    const r3Score = 0.6 * rubPass + 0.4 * rubQuality;

    let weightedSum = 0;
    let totalWeight = 0;
    weightedSum += 0.45 * r1Score;
    totalWeight += 0.45;
    weightedSum += 0.3 * r3Score;
    totalWeight += 0.3;

    if (rsiEnabled) {
      const normRsi = Math.max(0, Math.min(1, 0.5 + devDelta * 2.5));
      weightedSum += 0.25 * normRsi;
      totalWeight += 0.25;
    }

    let rawComp = totalWeight > 0 ? weightedSum / totalWeight : 0;
    if (strongModelSaturated) rawComp -= 0.1;
    if (strongModelCollapsed) rawComp -= 0.15;
    composite = r4(Math.max(0, Math.min(1, rawComp)));
  }

  const tierMapLines =
    tiers.length > 0
      ? ["    scores_by_tier:", ...tiers.map((t, idx) => `      ${yStr(t.name)}: ${tierMeans[idx]}`)]
      : ["    scores_by_tier: {}"];

  const hasPassAtK = tiers.length > 0 && tiers.some((t) => t.pass_at_k !== null);
  const passAtKLines = hasPassAtK
    ? [
        `    pass_at_${runsPerTask}_by_tier:`,
        ...tiers.map((t) => `      ${yStr(t.name)}: ${t.pass_at_k !== null ? r4(t.pass_at_k) : "null"}`),
      ]
    : [];
  const hasPassAllK = tiers.length > 0 && tiers.some((t) => t.pass_all_k !== null);
  const passAllKLines = hasPassAllK
    ? [
        `    pass_all_${runsPerTask}_by_tier:`,
        ...tiers.map((t) => `      ${yStr(t.name)}: ${t.pass_all_k !== null ? r4(t.pass_all_k) : "null"}`),
      ]
    : [];

  const defectLines =
    defectTags.length > 0
      ? ["    top_defect_tags:", ...defectTags.map((d) => `      - { tag: ${yStr(d.tag)}, count: ${Number(d.count || 0)} }`)]
      : ["    top_defect_tags: []"];

  const diagLines =
    autoDiagnostics.length > 0
      ? ["auto_diagnostics:", ...autoDiagnostics.map((d) => `  - ${yStr(d)}`)]
      : ["auto_diagnostics: []"];

  const traceRefs = Array.isArray(raw.diagnostic_trace_refs) ? raw.diagnostic_trace_refs : [];
  const traceLines =
    traceRefs.length > 0
      ? ["diagnostic_trace_refs:", ...traceRefs.map((r) => `  - ${yStr(r)}`)]
      : ["diagnostic_trace_refs: []"];

  const extraMetaLines = [];
  if (raw.message) {
    extraMetaLines.push(`message: ${yStr(raw.message)}`);
  }
  if (Array.isArray(raw.discovered_models)) {
    extraMetaLines.push(
      raw.discovered_models.length > 0
        ? `discovered_models:\n${raw.discovered_models.map((m) => `  - ${yStr(m)}`).join("\n")}`
        : "discovered_models: []"
    );
  }

  const yaml = [
    "protocol_version: 1",
    `status: ${yStr(status)}`,
    ...extraMetaLines,
    `round_id: ${yStr(raw.round_id || "v0")}`,
    `domain: ${yStr(raw.domain || "general")}`,
    `task_count: ${taskCount}`,
    "rulers:",
    "  partial_order:",
    `    runs_per_task: ${runsPerTask}`,
    `    kendall_tau: ${tau}`,
    `    tier_spread: ${tierSpread}`,
    ...tierMapLines,
    ...passAtKLines,
    ...passAllKLines,
    `    strongest_tier: ${strongestEntry ? yStr(strongestEntry.t.name) : "null"}`,
    `    strongest_tier_score: ${strongestScore}`,
    `    strongest_tier_pass_rate: ${strongestPassRate}`,
    `    strong_model_min_floor: ${STRONG_MODEL_MIN_FLOOR}`,
    `    strong_model_max_cap: ${STRONG_MODEL_MAX_CAP}`,
    `    strong_model_saturated: ${strongModelSaturated}`,
    `    strong_model_collapsed: ${strongModelCollapsed}`,
    `    item_inversion_rate: ${inversionRatio}`,
    `    healthy_difficulty_band_ratio: ${healthyRatio}`,
    `    saturated_zero_ratio: ${zeroRatio}`,
    `    saturated_one_ratio: ${oneRatio}`,
    "  rsi_transfer:",
    `    enabled: ${rsiEnabled}`,
    `    train_gain: ${rsiEnabled ? trainGain : "null"}`,
    `    dev_baseline: ${rsiEnabled ? devBaseline : "null"}`,
    `    dev_after_rsi: ${rsiEnabled ? devAfterRsi : "null"}`,
    `    dev_delta: ${rsiEnabled ? devDelta : "null"}`,
    "  rubric_audit:",
    `    mode: ${yStr(mode)}`,
    `    mean_quality_score: ${rubQuality}`,
    `    pass_rate: ${rubPass}`,
    `    human_audit_bundle: ${mode === "dev_exp" && rub.human_audit_bundle ? yStr(rub.human_audit_bundle) : "null"}`,
    ...defectLines,
    `composite_score: ${composite}`,
    ...diagLines,
    ...traceLines,
  ].join("\n");

  console.log(yaml);
}

main();
