const assert = require("assert");
const fs = require("fs");
const path = require("path");

const repoRoot = path.resolve(__dirname, "..", "..");
const dungeon = require(path.join(repoRoot, "js", "ukagaka-secret-dungeon.js"));
const catalog = JSON.parse(fs.readFileSync(path.join(repoRoot, "ghost", "Frieren", "dungeon.json"), "utf-8"));
const fixture = JSON.parse(fs.readFileSync(path.join(repoRoot, "tests", "fixtures", "dungeon-replay-vectors.json"), "utf-8"));

// 1. Cross-language PRNG vectors.
for (const vec of fixture.prng_vectors) {
  const rng = dungeon.createMulberry32(vec.seed);
  const actual = [];
  for (let i = 0; i < vec.outputs.length; i++) actual.push(rng());
  assert.deepStrictEqual(actual, vec.outputs, `PRNG mismatch for seed ${vec.seed}`);
}

// 2. End-to-end replay scenarios (including late guaranteed chest reservation, appraisal, duplicate spell, trap warp).
for (const scenario of fixture.replay_scenarios) {
  const res = dungeon.replayRun(catalog, scenario.region_id, scenario.seed, scenario.initial_state, scenario.steps_log);
  assert.strictEqual(res.ok, true, `Replay failed in ${scenario.name}: ${res.error}`);
  assert.deepStrictEqual(res.ledger, scenario.expected, `Ledger mismatch in ${scenario.name}`);
}

// 3. Verify guaranteed chest is never stolen across 200 seeds (catalog has only 1 chest encounter).
for (let seed = 0; seed < 200; seed++) {
  const gen = dungeon.generatePlan(catalog, "ruins", seed);
  assert.ok(gen && gen.guaranteed_node_id, `Missing guaranteed chest node for seed ${seed}`);
  assert.notStrictEqual(gen.guaranteed_node_id, "b1_alcove", `Fixed event b1_alcove selected as chest candidate for seed ${seed}`);
  const chestSteps = gen.plan.filter((s) => s.kind === "chest");
  assert.strictEqual(chestSteps.length, 1, `Expected exactly 1 chest in 4A catalog for seed ${seed}, got ${chestSteps.length}`);
  assert.strictEqual(chestSteps[0].node_id, gen.guaranteed_node_id, `Chest placed at wrong node for seed ${seed}`);
  // No duplicate encounter IDs within a run.
  const encIds = gen.plan.map((s) => s.encounter_id).filter(Boolean);
  assert.strictEqual(new Set(encIds).size, encIds.length, `Duplicate encounter in seed ${seed}`);
}

// 4. Double appraisal and insufficient gold rejection + net gold bounds.
const sess = dungeon.createRunSession(catalog, "ruins", 5, { gold: 20, exp: 0 });
assert.strictEqual(dungeon.applyRunAction(sess, "appraise").ok, true);
assert.strictEqual(sess.gold, 0);
assert.strictEqual(sess.gold_delta, -20);
assert.strictEqual(dungeon.applyRunAction(sess, "appraise").ok, false, "Double appraisal must be rejected");
assert.strictEqual(sess.gold, 0, "Rejected appraisal must not charge gold");

const poorSess = dungeon.createRunSession(catalog, "ruins", 5, { gold: 15, exp: 0 });
assert.strictEqual(dungeon.applyRunAction(poorSess, "appraise").ok, false, "Appraisal below 20G must be rejected");
assert.strictEqual(poorSess.gold, 15);

// 5. Conditional choice visibility with and without rust_removal.
const statueChoices = catalog.fixed_events.rusty_statue.choices;
assert.deepStrictEqual(
  dungeon.visibleChoices(statueChoices, new Set()).map((c) => c.id),
  ["observe", "pass"],
);
assert.deepStrictEqual(
  dungeon.visibleChoices(statueChoices, new Set(["rust_removal"])).map((c) => c.id),
  ["observe", "clean_rust"],
);

// 6. Level curve matches spec (Lv.4 at 620 EXP => 20/400).
assert.deepStrictEqual(dungeon.computeLevel(0), { level: 1, exp_into_level: 0, exp_for_next: 100 });
assert.deepStrictEqual(dungeon.computeLevel(100), { level: 2, exp_into_level: 0, exp_for_next: 200 });
assert.deepStrictEqual(dungeon.computeLevel(620), { level: 4, exp_into_level: 20, exp_for_next: 400 });

// 7. Revisit landmark does not duplicate corridor_pass key.
const revisitRes = dungeon.replayRun(
  catalog,
  "ruins",
  2,
  { gold: 100, exp: 100, checkpoint_keys: ["corridor_pass"], completed_landmarks: ["b3_camp"] },
  fixture.replay_scenarios[0].steps_log,
);
assert.strictEqual(revisitRes.ok, true);
assert.deepStrictEqual(revisitRes.ledger.granted_keys, []);
assert.deepStrictEqual(revisitRes.ledger.new_landmarks, []);
assert.deepStrictEqual(revisitRes.ledger.checkpoint_keys, ["corridor_pass"]);

// 8. Empty encounter pool falls back cleanly to empty_room without infinite loop.
const tinyCatalog = JSON.parse(JSON.stringify(catalog));
tinyCatalog.encounters = [tinyCatalog.encounters[0]]; // Only 1 encounter total for 3 allow_encounter nodes.
const tinyGen = dungeon.generatePlan(tinyCatalog, "ruins", 2);
assert.strictEqual(tinyGen.plan.filter((s) => s.kind === "chest").length, 1);
assert.strictEqual(tinyGen.plan.filter((s) => s.kind === "empty_room").length, 2);

// 9. Exact RNG draw counts per step kind (Spec §3.2: appraise=0, chest/landmark=3, choice nodes=1+3=4).
const rngSess = dungeon.createRunSession(catalog, "ruins", 5, { gold: 50, exp: 0 });
let draws = 0;
const origRng = rngSess.rng;
rngSess.rng = () => {
  draws += 1;
  return origRng();
};
assert.strictEqual(rngSess.plan[0].kind, "chest");
draws = 0;
assert.strictEqual(dungeon.applyRunAction(rngSess, "appraise").ok, true);
assert.strictEqual(draws, 0, "Chest appraisal must consume 0 RNG draws");
draws = 0;
assert.strictEqual(dungeon.applyRunAction(rngSess, "skip").ok, true);
assert.strictEqual(draws, 3, "Chest skip must consume exactly 3 settlement RNG draws");
assert.strictEqual(rngSess.plan[1].kind, "fixed_event");
draws = 0;
assert.strictEqual(dungeon.applyRunAction(rngSess, "observe").ok, true);
assert.strictEqual(draws, 4, "Choice-based fixed_event must consume 1 outcome + 3 settlement RNG draws");
assert.strictEqual(rngSess.plan[2].kind, "encounter");
const enc2 = rngSess.encounters.get(rngSess.plan[2].encounter_id);
draws = 0;
assert.strictEqual(dungeon.applyRunAction(rngSess, enc2.choices[0].id).ok, true);
assert.strictEqual(draws, 4, "Choice-based encounter must consume 1 outcome + 3 settlement RNG draws");
assert.strictEqual(rngSess.plan[3].kind, "encounter");
const enc3 = rngSess.encounters.get(rngSess.plan[3].encounter_id);
draws = 0;
assert.strictEqual(dungeon.applyRunAction(rngSess, enc3.choices[0].id).ok, true);
assert.strictEqual(draws, 4, "Second choice-based encounter must consume 1 outcome + 3 settlement RNG draws");
assert.strictEqual(rngSess.plan[4].kind, "landmark");
draws = 0;
assert.strictEqual(dungeon.applyRunAction(rngSess, "complete").ok, true);
assert.strictEqual(draws, 3, "Landmark completion must consume exactly 3 settlement RNG draws");

// 10. Delta + union save merge preserves concurrent tab progress without clobbering.
const initialSave = {
  v: 1,
  gold: 50,
  exp: 0,
  total_runs: 0,
  completed_runs: 0,
  max_floor: 1,
  mimic_bites: 0,
  monsters_defeated: 0,
  folk_spells: [],
  checkpoint_keys: [],
  completed_landmarks: [],
  recent_runs: [],
};
const spellScenario = fixture.replay_scenarios.find((s) => s.expected.found_spells.includes("rust_removal") && s.expected.granted_keys.includes("corridor_pass"));
assert.ok(spellScenario, "Missing spell+pass replay scenario in fixture");
const tabARes = dungeon.replayRun(catalog, spellScenario.region_id, spellScenario.seed, initialSave, spellScenario.steps_log);
assert.strictEqual(tabARes.ok, true);
const tabALedger = tabARes.ledger;
const tabBRes = dungeon.replayRun(catalog, "ruins", 5, initialSave, [
  { node_id: "b1_entry", action: "appraise" },
]);
assert.strictEqual(tabBRes.ok, true);
const tabBLedger = tabBRes.ledger;
const afterTabA = dungeon.mergeSaveWithLedger(initialSave, tabALedger, 1000);
const afterTabB = dungeon.mergeSaveWithLedger(afterTabA, tabBLedger, 2000);
assert.strictEqual(afterTabB.gold, Math.max(0, 50 + tabALedger.gold_delta + tabBLedger.gold_delta));
assert.strictEqual(afterTabB.exp, tabALedger.exp_delta + tabBLedger.exp_delta);
assert.strictEqual(afterTabB.total_runs, 2);
assert.strictEqual(afterTabB.completed_runs, 1);
assert.deepStrictEqual(afterTabB.folk_spells, ["rust_removal"]);
assert.deepStrictEqual(afterTabB.checkpoint_keys, ["corridor_pass"]);
assert.deepStrictEqual(afterTabB.completed_landmarks, ["b3_camp"]);
// Negative delta never underflows gold below 0.
const clamped = dungeon.mergeSaveWithLedger({ ...initialSave, gold: 10 }, tabBLedger, 3000);
assert.strictEqual(clamped.gold, 0);

// 8. Phase 5A settlement error code classification: transient errors stay queued; conclusive rejections dequeue.
for (const retryable of ["progress_busy", "rest_cookie_invalid_nonce", "rest_not_logged_in", "rest_forbidden", "rate_limit_exceeded", "", null, undefined]) {
  assert.strictEqual(dungeon.isPermanentProgressErrorCode(retryable), false, `Expected ${retryable} to be retryable`);
}
for (const permanent of ["run_superseded", "reset_generation_mismatch", "revision_conflict", "expired_run_token", "invalid_run_token", "catalog_mismatch", "token_user_mismatch"]) {
  assert.strictEqual(dungeon.isPermanentProgressErrorCode(permanent), true, `Expected ${permanent} to be permanent`);
}

console.log("Secret Grimoire dungeon smoke tests passed (PRNG vectors, chest reservation, appraisal, spells, revisit, empty pool, RNG draw counts, delta merge, settlement error codes).");
