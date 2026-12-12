import assert from "node:assert/strict";
import test from "node:test";
import { judge } from "../tools/adr-v5/judge.mjs";
import { lossInterval, separation, validity } from "../tools/adr-v5/statistics.mjs";
import { pairedPlan, probeB, saturation } from "../tools/adr-v5/paired.mjs";

function near(actual, expected) {
  assert.ok(Math.abs(actual - expected) < 1e-12, `${actual} != ${expected}`);
}

test("Clopper-Pearson encloses doubtful items even when no refusal was proven", () => {
  // Independent Beta quantiles for the fixed and Bonferroni designs in v5.
  const counts = { m: 30, N: 500, r: 0, d: 6 };
  near(lossInterval({ ...counts, alpha: 0.05 })[1], 0.3856665109966071);
  near(lossInterval(counts)[1], 0.41162368367446656);
  assert.deepEqual(lossInterval({ ...counts, d: 30 }), [0, 1]);
  assert.deepEqual(lossInterval({ ...counts, d: undefined }), [0, 1]);
  const [lo, hi] = lossInterval({ m: 100, N: 500, r: 5, d: 8, alpha: 0.05 });
  near(lo, 0.016431879182052155);
  near(hi, 0.21204067708744978);
  assert.deepEqual(lossInterval({ m: 113, N: 113, r: 57, d: 15 }), [57 / 113, 72 / 113]);
});

test("adaptive and fixed budgets use different cutoffs, including exact threshold equality", () => {
  for (const [m, alpha, lastA, firstR] of [[30, 0.025, 1, 12], [60, 0.025, 5, 20], [100, 0.05, 11, 29]]) {
    const decide = (r, d) => validity(lossInterval({ m, N: 500, r, d, alpha }));
    assert.equal(decide(0, lastA), "A");
    assert.equal(decide(0, lastA + 1), "D");
    assert.equal(decide(firstR - 1, 0), "D");
    assert.equal(decide(firstR, 0), "R");
  }
  assert.equal(validity(lossInterval({ m: 19, N: 50, r: 0, d: 0 })), "D");
  assert.equal(validity(lossInterval({ m: 20, N: 50, r: 0, d: 0 })), "A");
  assert.equal(validity([0, 0.2]), "D");
  assert.equal(validity([0.2, 0.2]), "R");
  assert.equal(separation([0, 0.3]), "D");
  assert.equal(separation([0.9, 1]), "R");
});

const ids = Array.from({ length: 30 }, (_, i) => "task-" + i);
const seed = 20261212;
const { rerun_ids } = pairedPlan(ids, seed);

function ladder(values) {
  return values.map((value, i) => ({
    id: "model-" + i, family: "family-" + i,
    scores: Object.fromEntries(ids.map(id => [id, value])),
    reruns: Object.fromEntries(rerun_ids.map(id => [id, [value, value, value]])),
  }));
}

test("saturation uses full-pool sqrt(N), handles degenerate variance and applies Kendall tie correction", () => {
  assert.equal(saturation([1, 1, 1, 1], 144), 1);
  assert.equal(saturation([0, 0, 1, 1], 144), 0);
  const clear = probeB(ladder([0.25, 0.375, 0.5, 0.75]), ids, 144, seed);
  for (const endpoint of clear.interval) near(endpoint, Math.exp(-8));
  assert.equal(clear.decision, "A");
  const tied = probeB(ladder([0.5, 0.5, 0.515625, 0.53125]), ids, 144, seed);
  near(tied.kendall_tau, 5 / Math.sqrt(30));
  assert.equal(tied.decision, "R");
});

test("paired bootstrap keeps common difficulty shocks and requires a significant inversion", () => {
  const models = ladder([0.5, 0.375, 0.125, 0]);
  for (const model of models) {
    for (const id of ids.slice(0, 15)) model.scores[id] += 0.5;
  }
  const result = probeB(models, ids, 144, seed);
  assert.equal(result.resamples, 2000);
  assert.equal(result.rerun_count, 12);
  assert.equal(result.kendall_tau, -1);
  for (const endpoint of result.weak_minus_strong_95) near(endpoint, 0.5);
  assert.equal(result.inversion, true);
  assert.deepEqual(probeB(models, ids, 144, seed), result);

  const uncertain = ladder([0, 0, 0, 0]);
  uncertain[0].scores[ids[0]] = 1;
  const weakLead = probeB(uncertain, ids, 144, seed);
  assert.ok(weakLead.kendall_tau < 0);
  assert.equal(weakLead.weak_minus_strong_95[0], 0);
  assert.equal(weakLead.inversion, false);
});

test("rerun noise at exactly half the observed span gates even a raw A to D", () => {
  const models = ladder([0, 0, 0, 0]);
  for (const id of ids.slice(0, 10)) models[3].scores[id] = 1;
  // The exact equality 8/12 - 6/12 = (10/30)/2 is sensitive to rounding.
  rerun_ids.forEach((id, i) => {
    models[3].reruns[id] = [Number(i < 6), Number(i < 6), Number(i < 8)];
  });
  const result = probeB(models, ids, 1000, seed);
  near(result.run_span, result.delta_obs / 2);
  assert.equal(result.raw, "A");
  assert.equal(result.decision, "D");
});

const protocol = { trace: "controls", monotone: true, units: true, blank: true };
const input = { scope: "validity", round_id: "pilot", domain: "tasks", protocol, seed, task_ids: ids };
const partial = { trace: "case", basis: "contract_only", semantic: "unreviewed", blank: 0 };
const clear = { trace: "solver", semantic: "clear", blank: 0, reference: [1, 1, 1] };

test("a partial audit can establish rejection but cannot certify a pass", () => {
  const proof = { trace: "pair", sandbox: true, controls: [1, 1], observed: [1, 1], expected: 0 };
  const pool = Array.from({ length: 600 }, (_, i) => String(i));
  const journal = { ...input, task_ids: pool, reviews: {} };
  const first = judge(journal).request.task_ids;
  for (const [i, id] of first.entries()) {
    journal.reviews[id] = i < 14 ? { ...partial, counterexample: proof } : partial;
  }
  const report = judge(journal);
  assert.deepEqual([report.status, report.u1, report.u2], ["u1_only", "R", undefined]);
  near(report.loss_interval[0], 0.2618535755771395);
  proof.controls[1] = 0;
  const next = judge(journal).request.task_ids;
  assert.equal(new Set([...first, ...next]).size, 60);
  for (const id of next) journal.reviews[id] = partial;
  assert.equal(judge(journal).u1, "D");
  assert.throws(() => judge({ ...journal, models: [] }));
});

test("protocol-wide failure closes validity without inventing an item count", () => {
  const poc = { scope: "protocol", trace: "aggregate", sandbox: true, observed: [1, 1], expected: 0 };
  const report = judge({ ...input, task_ids: undefined, protocol: { poc } });
  assert.equal(report.u1, "R");
  assert.deepEqual(report.loss_interval, [1, 1]);
  assert.equal(report.task_count, undefined);
});

test("a full journal keeps discrimination separate and requests held-out RSI evidence", () => {
  const reviews = Object.fromEntries(ids.map(id => [id, clear]));
  const journal = { ...input, scope: undefined, reviews, rsi_enabled: true };
  assert.equal(judge(journal).status, "needs_models");
  journal.models = ladder([0, 0.25, 0.75, 1]);
  const { train, validation } = judge(journal).request;
  assert.equal(new Set([...train, ...validation]).size, ids.length);
  journal.rsi = {
    validation: validation.map(id => ({ id, before: 0, after: 1 })),
    clean: { u1: "A", benchmark: "anchor", pairs: [{ id: "control", before: 1, after: 1 }] },
  };
  const report = judge(journal);
  assert.deepEqual([report.status, report.u1, report.u2, report.rsi_signal], ["ok", "A", "A", "LEARNABLE"]);
  journal.rsi.validation[0].id = train[0];
  assert.throws(() => judge(journal), /split mismatch/);
});
