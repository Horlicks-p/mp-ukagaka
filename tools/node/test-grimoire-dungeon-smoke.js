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

// 2. End-to-end replay scenarios (Phase 4A B1-B3 + Phase 4C B4-B10, quiz, fallback, non-combat B10F ending).
for (const scenario of fixture.replay_scenarios) {
  const res = dungeon.replayRun(
    catalog,
    scenario.region_id,
    scenario.seed,
    scenario.initial_state,
    scenario.steps_log,
    scenario.run_context || null,
  );
  assert.strictEqual(res.ok, true, `Replay failed in ${scenario.name}: ${res.error}`);
  assert.deepStrictEqual(res.ledger, scenario.expected, `Ledger mismatch in ${scenario.name}`);
}

// 3. Verify guaranteed chest is never stolen across seeds for all 3 regions (ruins, corridor, archive).
for (const regionId of ["ruins", "corridor", "archive"]) {
  for (let seed = 0; seed < 100; seed++) {
    const gen = dungeon.generatePlan(catalog, regionId, seed, regionId === "archive" ? { quiz_answer: "opt_a" } : null);
    assert.ok(gen && gen.guaranteed_node_id, `Missing guaranteed chest node for ${regionId} seed ${seed}`);
    const chestSteps = gen.plan.filter((s) => s.kind === "chest");
    assert.ok(chestSteps.length >= 1, `Expected at least 1 chest in ${regionId} seed ${seed}`);
    assert.ok(chestSteps.some((s) => s.node_id === gen.guaranteed_node_id), `Guaranteed chest missing at ${gen.guaranteed_node_id} for ${regionId} seed ${seed}`);
    // No duplicate encounter IDs within a run.
    const encIds = gen.plan.map((s) => s.encounter_id).filter(Boolean);
    assert.strictEqual(new Set(encIds).size, encIds.length, `Duplicate encounter in ${regionId} seed ${seed}`);
  }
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
const safeAct3 = enc3.id === "warp_trap" ? "step_back" : enc3.choices[0].id;
draws = 0;
assert.strictEqual(dungeon.applyRunAction(rngSess, safeAct3).ok, true);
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

// 9. Phase 4C B10F non-combat ending loop cap (0 RNG draws per ineffective attack, cap=2, 3rd rejected, peaceful=3 draws + grant_spell).
const b10Sess = dungeon.createRunSession(
  catalog,
  "archive",
  17,
  { gold: 180, exp: 350, folk_spells: ["rust_removal"], checkpoint_keys: ["corridor_pass", "archive_key"], completed_landmarks: ["b3_camp", "b6_sealed_door"] },
  { quiz_answer: "opt_a" },
);
let b10Draws = 0;
const origB10Rng = b10Sess.rng;
b10Sess.rng = () => {
  b10Draws += 1;
  return origB10Rng();
};
// Advance to b7_keeper_desk (index 1) and verify quiz draws exactly 3 settlement values.
const b10Step0Enc = b10Sess.encounters.get(b10Sess.plan[0].encounter_id);
const b10Step0Act = b10Step0Enc.id === "sleeping_gargoyle" ? "detour" : b10Step0Enc.choices[0].id;
assert.strictEqual(dungeon.applyRunAction(b10Sess, b10Step0Act).ok, true);
assert.strictEqual(b10Sess.plan[1].kind, "quiz");
b10Draws = 0;
assert.strictEqual(dungeon.applyRunAction(b10Sess, "invalid_opt").ok, false);
assert.strictEqual(b10Draws, 0);
assert.strictEqual(dungeon.applyRunAction(b10Sess, "opt_a").ok, true);
assert.strictEqual(b10Draws, 3, "Quiz resolution must consume exactly 3 settlement RNG draws");
// Advance remaining nodes to b10_sanctum.
for (let i = 2; i < 5; i++) {
  const st = b10Sess.plan[i];
  const act = st.kind === "chest"
    ? "skip"
    : st.kind === "elite"
      ? "avoid"
      : b10Sess.encounters.get(st.encounter_id).choices[0].id;
  assert.strictEqual(dungeon.applyRunAction(b10Sess, act).ok, true);
}
assert.strictEqual(b10Sess.plan[b10Sess.index].landmark_id, "b10_sanctum");
b10Draws = 0;
const att1 = dungeon.applyRunAction(b10Sess, "attack_guardian");
assert.strictEqual(att1.ok, true);
assert.strictEqual(att1.subStep, true);
assert.strictEqual(att1.record.show_hint, false);
assert.strictEqual(b10Draws, 0, "Ineffective guardian attack must consume 0 RNG draws");
const att2 = dungeon.applyRunAction(b10Sess, "attack_guardian");
assert.strictEqual(att2.ok, true);
assert.strictEqual(att2.record.show_hint, true);
assert.strictEqual(b10Draws, 0);
assert.strictEqual(dungeon.applyRunAction(b10Sess, "attack_guardian").ok, false, "3rd ineffective guardian attack must be rejected by loop cap");
assert.strictEqual(dungeon.applyRunAction(b10Sess, "complete").ok, false, "First clear of B10F must require peaceful_action");
const peace = dungeon.applyRunAction(b10Sess, "read_together");
assert.strictEqual(peace.ok, true);
assert.strictEqual(b10Draws, 3, "B10F peaceful ending must consume exactly 3 settlement RNG draws");
assert.strictEqual(peace.record.dropped_spell, "eternal_warm_tea");

// 10. Phase 6A: drop_sources isolation, elite RNG draw counts (4/3/3), effective Lv. boundary, rescue, and defeated_enemies merge.
assert.strictEqual(dungeon.isPermanentProgressErrorCode("invalid_elite_action"), true);

// 10a. Treasure chest on B1-B3 must NEVER drop mini_alarm_clock (drop_sources: ["elite"]).
const onlyEliteLeft = dungeon.replayRun(
  catalog,
  "ruins",
  10,
  { gold: 50, exp: 0, folk_spells: ["rust_removal"], checkpoint_keys: [], completed_landmarks: [], defeated_enemies: [] },
  fixture.replay_scenarios[1].steps_log,
);
assert.strictEqual(onlyEliteLeft.ok, true);
assert.ok(!onlyEliteLeft.ledger.found_spells.includes("mini_alarm_clock"), "Random chest must never drop elite-only spell");
assert.ok(onlyEliteLeft.ledger.steps.some((st) => st.duplicate_spell === true), "All random spells owned should convert to duplicate_spell_gold");

// 10b. Own-encounter EXP cannot push Lv.2 (299 EXP) to Lv.3 prematurely.
const nearLv3 = dungeon.replayRun(
  catalog,
  "ruins",
  1,
  { gold: 50, exp: 299, folk_spells: [], checkpoint_keys: [], completed_landmarks: [], defeated_enemies: [] },
  [{ node_id: "b1_entry", action: "fight" }],
);
assert.strictEqual(nearLv3.ok, true);
assert.strictEqual(nearLv3.ledger.status, "rescued");
assert.strictEqual(nearLv3.ledger.exp, 299);
assert.deepStrictEqual(nearLv3.ledger.defeated_enemies, {});

// 10c. Extra steps after rescue must be rejected.
const afterRescue = dungeon.replayRun(
  catalog,
  "ruins",
  1,
  { gold: 50, exp: 200, folk_spells: [], checkpoint_keys: [], completed_landmarks: [], defeated_enemies: [] },
  [{ node_id: "b1_entry", action: "fight" }, { node_id: "b1_alcove", action: "observe" }],
);
assert.strictEqual(afterRescue.ok, false);
assert.strictEqual(afterRescue.error, "extra_steps");

// 10d. Invalid elite action must be rejected.
const badEliteAct = dungeon.replayRun(
  catalog,
  "ruins",
  1,
  { gold: 50, exp: 300, folk_spells: [], checkpoint_keys: [], completed_landmarks: [], defeated_enemies: [] },
  [{ node_id: "b1_entry", action: "skip" }],
);
assert.strictEqual(badEliteAct.ok, false);
assert.strictEqual(badEliteAct.error, "invalid_elite_action");

// 10e. Exact RNG draw counts for elite overriding encounter (4) vs empty_room (3).
for (const act of ["fight", "avoid"]) {
  const elEncSess = dungeon.createRunSession(catalog, "ruins", 1, { gold: 50, exp: 300 });
  assert.strictEqual(elEncSess.plan[0].kind, "elite");
  assert.strictEqual(elEncSess.plan[0].base_kind, "encounter");
  let elDraws = 0;
  const origElRng = elEncSess.rng;
  elEncSess.rng = () => { elDraws += 1; return origElRng(); };
  assert.strictEqual(dungeon.applyRunAction(elEncSess, act).ok, true);
  assert.strictEqual(elDraws, 4, `Elite overriding encounter (${act}) must consume 4 draws`);
}
const emptyEliteCat = JSON.parse(JSON.stringify(catalog));
emptyEliteCat.encounters = [emptyEliteCat.encounters[0]]; // Non-guaranteed slots degrade to empty_room.
const elEmptySess = dungeon.createRunSession(emptyEliteCat, "ruins", 1, { gold: 50, exp: 300 });
assert.strictEqual(elEmptySess.plan[0].kind, "elite");
assert.strictEqual(elEmptySess.plan[0].base_kind, "empty_room");
let elEmptyDraws = 0;
const origEmptyRng = elEmptySess.rng;
elEmptySess.rng = () => { elEmptyDraws += 1; return origEmptyRng(); };
assert.strictEqual(dungeon.applyRunAction(elEmptySess, "fight").ok, true);
assert.strictEqual(elEmptyDraws, 3, "Elite overriding empty_room must consume 3 draws");

// 10f. mergeSaveWithLedger accumulates defeated_enemies count and keeps earliest first_defeated_at.
const qualScenario = fixture.replay_scenarios.find((s) => s.name === "elite_qual_first_victory_grants_spell");
const merged1 = dungeon.mergeSaveWithLedger({ ...initialSave, defeated_enemies: {} }, qualScenario.expected, 1700000000000);
assert.deepStrictEqual(merged1.defeated_enemies, { qual: { count: 1, first_defeated_at: 1700000000 } });
const merged2 = dungeon.mergeSaveWithLedger(merged1, qualScenario.expected, 1700099999000);
assert.deepStrictEqual(merged2.defeated_enemies, { qual: { count: 2, first_defeated_at: 1700000000 } });

// 11. Phase 6B: full 11 elites, regional isolation, Solitär 3 regions, B10 replica 6 vs 7 steps, nameless demons, dual elites.
assert.strictEqual(catalog.folk_spells.length, 16, "Expected 16 total folk spells (6 general + 10 elite)");
assert.strictEqual(catalog.elite_enemies.length, 11, "Expected 11 total elite enemies");

const allowedByRegion = {
  ruins: new Set(["qual", "solitaire"]),
  corridor: new Set(["draht", "linie", "lugner", "aura", "solitaire"]),
  archive: new Set(["yun", "hemon", "zolida", "revolte", "solitaire"]),
};
const seenByRegion = { ruins: new Set(), corridor: new Set(), archive: new Set() };
for (const regionId of ["ruins", "corridor", "archive"]) {
  for (let seed = 0; seed < 500; seed++) {
    const gen = dungeon.generatePlan(catalog, regionId, seed, regionId === "archive" ? { quiz_answer: "opt_a" } : null);
    const randomElites = gen.plan.filter((st) => st.kind === "elite" && !st.is_fixed);
    assert.ok(randomElites.length <= 1, `At most 1 random elite per run (${regionId} seed ${seed})`);
    for (const el of randomElites) {
      assert.ok(allowedByRegion[regionId].has(el.enemy_id), `Unexpected elite ${el.enemy_id} in ${regionId}`);
      assert.notStrictEqual(el.enemy_id, "frieren_replica", "frieren_replica must never enter random pool");
      seenByRegion[regionId].add(el.enemy_id);
    }
    // Nameless demons: never on B10, at most 1 per run.
    const demons = gen.plan.filter((st) => st.encounter_id && st.encounter_id.startsWith("nameless_demon_"));
    assert.ok(demons.length <= 1, `At most 1 nameless demon per run (${regionId} seed ${seed})`);
    for (const dm of demons) {
      assert.ok(dm.floor <= 9, `Nameless demon must never appear on B10 (${dm.node_id})`);
    }
  }
  assert.ok(seenByRegion[regionId].has("solitaire"), `Expected solitaire to appear in ${regionId}`);
}

// 11b. Fixed elite (b10_mirror_hall / frieren_replica) consumes exact 3 settlement RNG draws on fight/avoid.
for (const cfg of [
  { act: "avoid", exp: 4500 },
  { act: "fight", exp: 9100 }, // Lv.14 -> rescued
  { act: "fight", exp: 10500 }, // Lv.15 -> victory
]) {
  const repSess = dungeon.createRunSession(
    catalog,
    "archive",
    0,
    { gold: 250, exp: cfg.exp, completed_landmarks: ["b3_camp", "b6_sealed_door", "b10_sanctum"], checkpoint_keys: ["corridor_pass", "archive_key"] },
    { quiz_answer: "opt_a" },
  );
  assert.strictEqual(repSess.plan.length, 7);
  assert.strictEqual(repSess.plan[5].node_id, "b10_mirror_hall");
  assert.strictEqual(repSess.plan[5].enemy_id, "frieren_replica");
  assert.strictEqual(repSess.plan[5].is_fixed, true);
  assert.strictEqual(repSess.plan[5].base_kind, null);
  assert.strictEqual(dungeon.applyRunAction(repSess, "read_carefully").ok, true);
  assert.strictEqual(dungeon.applyRunAction(repSess, "opt_a").ok, true);
  assert.strictEqual(dungeon.applyRunAction(repSess, "slip_past").ok, true);
  assert.strictEqual(dungeon.applyRunAction(repSess, "skip").ok, true);
  assert.strictEqual(dungeon.applyRunAction(repSess, "skip").ok, true);
  let repDraws = 0;
  const origRepRng = repSess.rng;
  repSess.rng = () => { repDraws += 1; return origRepRng(); };
  const repRes = dungeon.applyRunAction(repSess, cfg.act);
  assert.strictEqual(repRes.ok, true);
  if (repSess.rescued) {
    assert.strictEqual(repRes.outcome.narration.ja, "＊ フリーレンの複製体に阻まれ、フリーレンに助けられた ＊");
  }
  assert.strictEqual(repDraws, 3, `Fixed elite b10_mirror_hall (${cfg.act}, exp=${cfg.exp}) must consume exactly 3 RNG draws`);
}

// 11c. Dual-elite same-run scenario (revolte + frieren_replica) merges both elites & spells cleanly.
const dualScenario = fixture.replay_scenarios.find((s) => s.name === "archive_b10_revisit_7_steps_dual_elites_revolte_and_replica");
assert.ok(dualScenario, "Missing dual-elite Phase 6B replay scenario");
assert.deepStrictEqual(dualScenario.expected.defeated_enemies, { revolte: 1, frieren_replica: 1 });
assert.deepStrictEqual(dualScenario.expected.found_spells, ["mini_seal_signature", "mini_body_swap"]);
const dualMerged = dungeon.mergeSaveWithLedger({ ...initialSave, defeated_enemies: {} }, dualScenario.expected, 1700000000000);
assert.strictEqual(dualMerged.defeated_enemies.revolte.count, 1);
assert.strictEqual(dualMerged.defeated_enemies.frieren_replica.count, 1);

console.log("Secret Grimoire dungeon smoke tests passed (PRNG vectors, B1-B10 replay, chest reservation, appraisal, spells, revisit, quiz, B10F loop cap, empty pool, RNG draw counts, delta merge, settlement error codes, Phase 6A/6B elite encounters & B10 replica).");
