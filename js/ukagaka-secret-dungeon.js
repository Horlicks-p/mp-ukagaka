/** Secret Grimoire Dungeon Exploration engine and bubble UI (Phase 4A). */
(function (rootScope) {
  "use strict";

  const ELITE_SALT = 0x7E4B2D91;

  function createMulberry32(seed) {
    let state = seed >>> 0;
    return function nextUint32() {
      state = (state + 0x6D2B79F5) >>> 0;
      let t = Math.imul(state ^ (state >>> 15), (state | 1) >>> 0) >>> 0;
      const u = Math.imul(t ^ (t >>> 7), (t | 61) >>> 0) >>> 0;
      t = (((t + u) >>> 0) ^ t) >>> 0;
      return (t ^ (t >>> 14)) >>> 0;
    };
  }

  function weightedPick(items, rng) {
    let total = 0;
    for (const item of items) total += item.weight | 0;
    if (total <= 0) return null;
    const roll = rng() % total;
    let cursor = 0;
    for (const item of items) {
      cursor += item.weight | 0;
      if (roll < cursor) return item;
    }
    return items[items.length - 1];
  }

  function rollRange(range, roll) {
    const min = range[0] | 0;
    const max = range[1] | 0;
    const span = max - min + 1;
    return span <= 1 ? min : min + (roll % span);
  }

  function computeLevel(exp) {
    let remaining = Math.max(0, exp | 0);
    let level = 1;
    while (remaining >= 100 * level) {
      remaining -= 100 * level;
      level += 1;
    }
    return { level, exp_into_level: remaining, exp_for_next: 100 * level };
  }

  function visibleChoices(choices, ownedSpells) {
    const replaced = new Set();
    for (const choice of choices) {
      if (choice.requires_spell && choice.replaces_choice && ownedSpells.has(choice.requires_spell)) {
        replaced.add(choice.replaces_choice);
      }
    }
    return choices.filter((choice) => {
      if (choice.requires_spell && !ownedSpells.has(choice.requires_spell)) return false;
      if (replaced.has(choice.id)) return false;
      return true;
    });
  }

  function indexEncounters(catalog) {
    const map = new Map();
    for (const enc of catalog.encounters || []) map.set(enc.id, enc);
    return map;
  }

  function indexElites(catalog) {
    const map = new Map();
    for (const enemy of catalog.elite_enemies || []) map.set(enemy.id, enemy);
    return map;
  }

  function generatePlan(catalog, regionId, seed, runContext = null) {
    const region = (catalog.regions || []).find((candidate) => candidate.id === regionId && candidate.ready);
    if (!region) return null;
    const quizAnswer = runContext && (runContext.quiz_answer === "opt_a" || runContext.quiz_answer === "opt_b")
      ? runContext.quiz_answer
      : null;
    const quizAvailable = quizAnswer !== null;
    const completedLandmarks = new Set(
      Array.isArray(runContext?.completed_landmarks) ? runContext.completed_landmarks : [],
    );
    const rng = createMulberry32(seed);
    const chestsForFloor = (floor) => catalog.encounters.filter(
      (enc) => enc.type === "chest" && enc.min_floor <= floor && enc.max_floor >= floor,
    );
    const encountersForFloor = (floor, usedIds) => catalog.encounters.filter(
      (enc) => !usedIds.has(enc.id) && enc.min_floor <= floor && enc.max_floor >= floor,
    );

    // Step 1: Take the first 3 allow_encounter: true nodes and reserve a guaranteed chest.
    const encounterNodes = region.path.filter((node) => node.allow_encounter);
    const candidates = encounterNodes.slice(0, 3).filter((node) => chestsForFloor(node.floor).length > 0);
    let guaranteedNodeId = null;
    let reservedChest = null;
    const usedIds = new Set();

    if (candidates.length > 0) {
      const guaranteedNode = candidates[rng() % candidates.length];
      guaranteedNodeId = guaranteedNode.id;
      reservedChest = weightedPick(chestsForFloor(guaranteedNode.floor), rng);
      if (reservedChest) usedIds.add(reservedChest.id);
    }

    // Step 2: Walk region.path in original order and attach encounters / chest states.
    const plan = [];
    const eliteSlotIndices = [];
    for (const node of region.path) {
      if (node.fixed_elite) {
        if (node.requires_landmark && !completedLandmarks.has(node.requires_landmark)) continue;
        plan.push({
          node_id: node.id, floor: node.floor, name: node.name, kind: "elite",
          enemy_id: node.fixed_elite, base_kind: null, is_fixed: true,
        });
        continue;
      }
      if (node.landmark) {
        plan.push({ node_id: node.id, floor: node.floor, name: node.name, kind: "landmark", landmark_id: node.landmark });
        continue;
      }
      if (node.fixed_event) {
        plan.push({ node_id: node.id, floor: node.floor, name: node.name, kind: "fixed_event", event_id: node.fixed_event });
        continue;
      }
      if (node.quiz_event) {
        if (quizAvailable && catalog.quiz_events?.[node.quiz_event]) {
          plan.push({ node_id: node.id, floor: node.floor, name: node.name, kind: "quiz", event_id: node.quiz_event });
          continue;
        }
        // Spec §1.5: When site post data is insufficient, fall back to a normal encounter draw.
      } else if (!node.allow_encounter) {
        plan.push({ node_id: node.id, floor: node.floor, name: node.name, kind: "empty_room" });
        continue;
      }

      let encounter = null;
      if (guaranteedNodeId && node.id === guaranteedNodeId && reservedChest) {
        encounter = reservedChest;
      } else {
        const pool = encountersForFloor(node.floor, usedIds);
        if (pool.length > 0) {
          encounter = weightedPick(pool, rng);
          if (encounter) usedIds.add(encounter.id);
        }
      }

      const slotIdx = plan.length;
      if (!encounter) {
        plan.push({ node_id: node.id, floor: node.floor, name: node.name, kind: "empty_room" });
      } else if (encounter.type === "chest") {
        const chestOutcome = weightedPick(encounter.chest_outcomes, rng);
        plan.push({
          node_id: node.id, floor: node.floor, name: node.name, kind: "chest",
          encounter_id: encounter.id, chest_outcome_id: chestOutcome.id, chest_kind: chestOutcome.kind,
        });
      } else {
        plan.push({ node_id: node.id, floor: node.floor, name: node.name, kind: "encounter", encounter_id: encounter.id });
      }
      if (node.allow_encounter && node.id !== guaranteedNodeId) {
        eliteSlotIndices.push(slotIdx);
      }
    }

    // Step 3 (Phase 6 Spec §7.1): Independent derived eliteRng overlay; always draws 3 values.
    const eliteEnemies = Array.isArray(catalog.elite_enemies) ? catalog.elite_enemies : [];
    if (eliteEnemies.length > 0) {
      const eliteRng = createMulberry32(((seed >>> 0) ^ ELITE_SALT) >>> 0);
      const r1 = eliteRng();
      const r2 = eliteRng();
      const r3 = eliteRng();

      const regionElites = [];
      let totalRate = 0;
      for (const enemy of eliteEnemies) {
        const rate = enemy.rate | 0;
        if (rate > 0 && Array.isArray(enemy.regions) && enemy.regions.includes(regionId)) {
          regionElites.push({ enemy, weight: rate });
          totalRate += rate;
        }
      }

      if (totalRate > 0 && eliteSlotIndices.length > 0 && (r1 % 100) < totalRate) {
        const pickedEntry = weightedPick(regionElites, () => r2);
        if (pickedEntry) {
          const targetIdx = eliteSlotIndices[r3 % eliteSlotIndices.length];
          const orig = plan[targetIdx];
          plan[targetIdx] = {
            node_id: orig.node_id,
            floor: orig.floor,
            name: orig.name,
            kind: "elite",
            enemy_id: pickedEntry.enemy.id,
            base_kind: orig.kind,
            is_fixed: false,
          };
        }
      }
    }

    return {
      region,
      plan,
      rng,
      guaranteed_node_id: guaranteedNodeId,
      reserved_chest_id: reservedChest ? reservedChest.id : null,
    };
  }

  function createRunSession(catalog, regionId, seed, initialState, runContext = null) {
    const init = initialState || {};
    const effectiveContext = runContext && Array.isArray(runContext.completed_landmarks)
      ? runContext
      : { ...(runContext || {}), completed_landmarks: Array.isArray(init.completed_landmarks) ? init.completed_landmarks : [] };
    const generated = generatePlan(catalog, regionId, seed, effectiveContext);
    if (!generated) return null;
    const quizAnswer = effectiveContext && (effectiveContext.quiz_answer === "opt_a" || effectiveContext.quiz_answer === "opt_b")
      ? effectiveContext.quiz_answer
      : null;
    const elites = indexElites(catalog);
    const defeatedSet = new Set();
    if (Array.isArray(init.defeated_enemies)) {
      for (const eid of init.defeated_enemies) {
        if (typeof eid === "string" && elites.has(eid)) defeatedSet.add(eid);
      }
    } else if (init.defeated_enemies && typeof init.defeated_enemies === "object") {
      for (const [eid, meta] of Object.entries(init.defeated_enemies)) {
        if (elites.has(eid) && meta && (meta.count | 0) > 0) defeatedSet.add(eid);
      }
    }
    return {
      catalog,
      catalog_hash: catalog.catalog_hash || "",
      region: generated.region,
      region_id: regionId,
      seed: seed >>> 0,
      plan: generated.plan,
      rng: generated.rng,
      guaranteed_node_id: generated.guaranteed_node_id,
      reserved_chest_id: generated.reserved_chest_id,
      encounters: indexEncounters(catalog),
      elites,
      index: 0,
      appraised: false,
      guardian_attempts: 0,
      quiz: effectiveContext?.quiz || null,
      quiz_answer: quizAnswer,
      teleported: false,
      rescued: false,
      rescued_by_enemy_id: null,
      rescued_by_enemy_name: "",
      completed: false,
      settled: false,
      gold: Math.max(0, Number.isInteger(init.gold) ? init.gold : catalog.initial_gold),
      exp: Math.max(0, Number.isInteger(init.exp) ? init.exp : 0),
      gold_delta: 0,
      exp_delta: 0,
      mimic_bites: 0,
      monsters_defeated: 0,
      owned_spells: new Set(Array.isArray(init.folk_spells) ? init.folk_spells : []),
      found_spells: [],
      owned_keys: new Set(Array.isArray(init.checkpoint_keys) ? init.checkpoint_keys : []),
      granted_keys: [],
      completed_landmarks: new Set(Array.isArray(init.completed_landmarks) ? init.completed_landmarks : []),
      new_landmarks: [],
      defeated_enemies: defeatedSet,
      defeated_deltas: {},
      first_defeated_ids: [],
      floor_reached: generated.region.start_floor,
      steps_log: [],
      steps: [],
      last_result: null,
    };
  }

  function applyRunAction(session, action) {
    if (!session || session.teleported || session.rescued || session.completed || session.index >= session.plan.length) {
      return { ok: false, error: "run_ended" };
    }
    const step = session.plan[session.index];
    const catalog = session.catalog;
    if (step.floor > session.floor_reached) session.floor_reached = step.floor;

    // Sub-step: chest appraisal charges gold once without advancing node or consuming settlement RNG.
    if (step.kind === "chest" && action === "appraise") {
      if (session.appraised || session.gold < catalog.appraisal_cost) {
        return { ok: false, error: "invalid_appraisal" };
      }
      session.gold -= catalog.appraisal_cost;
      session.gold_delta -= catalog.appraisal_cost;
      session.appraised = true;
      session.steps_log.push({ node_id: step.node_id, action: "appraise" });
      const record = {
        node_id: step.node_id, action: "appraise",
        gold_change: -catalog.appraisal_cost, chest_kind: step.chest_kind,
      };
      session.steps.push(record);
      return { ok: true, subStep: true, record, step };
    }

    // Sub-step: ineffective guardian attack on a non-combat ending landmark (strictly bounded, 0 settlement RNG).
    if (step.kind === "landmark") {
      const landmarkDef = catalog.landmarks[step.landmark_id];
      const guardianDef = landmarkDef?.guardian_encounter || null;
      const isFirstLm = !session.completed_landmarks.has(step.landmark_id);
      if (isFirstLm && guardianDef && action === guardianDef.ineffective_action.id) {
        if (session.guardian_attempts >= guardianDef.max_ineffective_attempts) {
          return { ok: false, error: "invalid_landmark_action" };
        }
        session.guardian_attempts += 1;
        session.steps_log.push({ node_id: step.node_id, action });
        const record = {
          node_id: step.node_id,
          action,
          sub_step: true,
          attempt: session.guardian_attempts,
          show_hint: session.guardian_attempts >= guardianDef.max_ineffective_attempts,
          gold_change: 0,
          exp_change: 0,
        };
        session.steps.push(record);
        return { ok: true, subStep: true, record, step };
      }
    }

    // Elite encounter resolution (Phase 6 Spec §5 & §7.2).
    if (step.kind === "elite") {
      if (action !== "fight" && action !== "avoid") {
        return { ok: false, error: "invalid_elite_action" };
      }
      const enemy = session.elites.get(step.enemy_id);
      if (!enemy) return { ok: false, error: "missing_outcome" };

      if (!step.is_fixed && step.base_kind === "encounter") {
        session.rng();
      }
      const goldRoll = session.rng();
      const expRoll = session.rng();
      session.rng(); // Fixed grant_spell on first clear; roll consumed for RNG alignment.

      const effectiveLevel = computeLevel(session.exp).level;
      session.steps_log.push({ node_id: step.node_id, action });

      if (action === "avoid") {
        const outcome = {
          id: "avoid",
          narration: { ja: `＊ ${enemy.name} をやり過ごした ＊` },
          fallback: enemy.avoid_fallback,
          emoji: enemy.emotion?.avoid || null,
          elite_outcome: "avoid",
        };
        const record = {
          node_id: step.node_id,
          action: "avoid",
          outcome_id: "avoid",
          enemy_id: enemy.id,
          effective_level: effectiveLevel,
          required_level: enemy.required_level | 0,
          first_clear: false,
          gold_change: 0,
          exp_change: 0,
          mimic_bite: false,
          monster_defeated: false,
          dropped_spell: null,
          duplicate_spell: false,
          granted_key: null,
          teleported: false,
          rescued: false,
        };
        session.steps.push(record);
        session.last_result = { step, outcome, record, enemy };
        session.appraised = false;
        session.guardian_attempts = 0;
        session.index += 1;
        if (session.index >= session.plan.length) session.completed = true;
        return { ok: true, subStep: false, record, outcome, step, enemy };
      }

      if (effectiveLevel < (enemy.required_level | 0)) {
        session.rescued = true;
        session.rescued_by_enemy_id = enemy.id;
        session.rescued_by_enemy_name = enemy.name;
        // The replica is a living copy, not a 残響 (echo) like the demons.
        const foeLabel = enemy.kind === "replica" ? enemy.name : `${enemy.name}の残響`;
        const outcome = {
          id: "rescued",
          narration: { ja: `＊ ${foeLabel}に阻まれ、フリーレンに助けられた ＊` },
          fallback: enemy.rescued_fallback,
          emoji: enemy.emotion?.rescued || null,
          elite_outcome: "rescued",
        };
        const record = {
          node_id: step.node_id,
          action: "fight",
          outcome_id: "rescued",
          enemy_id: enemy.id,
          effective_level: effectiveLevel,
          required_level: enemy.required_level | 0,
          first_clear: false,
          gold_change: 0,
          exp_change: 0,
          mimic_bite: false,
          monster_defeated: false,
          dropped_spell: null,
          duplicate_spell: false,
          granted_key: null,
          teleported: false,
          rescued: true,
        };
        session.steps.push(record);
        session.last_result = { step, outcome, record, enemy };
        session.appraised = false;
        session.guardian_attempts = 0;
        session.index += 1;
        return { ok: true, subStep: false, record, outcome, step, enemy };
      }

      // Victory!
      const isFirstClear = !session.defeated_enemies.has(enemy.id);
      let goldGain = rollRange(enemy.reward.gold, goldRoll);
      const expGain = rollRange(enemy.reward.exp, expRoll);
      let droppedSpell = null;
      let duplicateSpell = false;

      if (isFirstClear) {
        session.defeated_enemies.add(enemy.id);
        session.first_defeated_ids.push(enemy.id);
        if (enemy.first_clear_spell_id) {
          if (!session.owned_spells.has(enemy.first_clear_spell_id)) {
            droppedSpell = enemy.first_clear_spell_id;
            session.owned_spells.add(droppedSpell);
            session.found_spells.push(droppedSpell);
          } else {
            duplicateSpell = true;
            goldGain += catalog.duplicate_spell_gold | 0;
          }
        }
      }
      session.defeated_deltas[enemy.id] = (session.defeated_deltas[enemy.id] || 0) + 1;
      session.gold = Math.max(0, session.gold + goldGain);
      session.gold_delta += goldGain;
      session.exp += expGain;
      session.exp_delta += expGain;

      const outcome = {
        id: isFirstClear ? "first_victory" : "victory",
        narration: { ja: `＊ ${enemy.name} を討伐した！ ＊` },
        fallback: isFirstClear && enemy.first_victory_fallback ? enemy.first_victory_fallback : enemy.victory_fallback,
        emoji: enemy.emotion?.victory || null,
        elite_outcome: isFirstClear ? "first_victory" : "victory",
      };
      const record = {
        node_id: step.node_id,
        action: "fight",
        outcome_id: outcome.id,
        enemy_id: enemy.id,
        effective_level: effectiveLevel,
        required_level: enemy.required_level | 0,
        first_clear: isFirstClear,
        gold_change: goldGain,
        exp_change: expGain,
        mimic_bite: false,
        monster_defeated: false,
        dropped_spell: droppedSpell,
        duplicate_spell: duplicateSpell,
        granted_key: null,
        teleported: false,
        rescued: false,
      };
      session.steps.push(record);
      session.last_result = { step, outcome, record, enemy };
      session.appraised = false;
      session.guardian_attempts = 0;
      session.index += 1;
      if (session.index >= session.plan.length) session.completed = true;
      return { ok: true, subStep: false, record, outcome, step, enemy };
    }

    let outcome = null;
    if (step.kind === "chest") {
      const enc = session.encounters.get(step.encounter_id);
      if (action === "open") {
        outcome = enc.chest_outcomes.find((co) => co.id === step.chest_outcome_id) || null;
      } else if (action === "skip") {
        outcome = enc.skip_outcome;
      } else {
        return { ok: false, error: "invalid_chest_action" };
      }
    } else if (step.kind === "encounter" || step.kind === "fixed_event") {
      const source = step.kind === "encounter"
        ? session.encounters.get(step.encounter_id)
        : catalog.fixed_events[step.event_id];
      const available = visibleChoices(source.choices, session.owned_spells);
      const picked = available.find((ch) => ch.id === action);
      if (!picked) return { ok: false, error: "invalid_choice" };
      // Choice-based nodes always consume 1 outcome draw before the 3 fixed settlement draws (Spec §3.2).
      outcome = weightedPick(picked.outcomes, session.rng);
    } else if (step.kind === "landmark") {
      const landmark = catalog.landmarks[step.landmark_id];
      const guardian = landmark.guardian_encounter || null;
      const isFirst = !session.completed_landmarks.has(step.landmark_id);
      if (isFirst && guardian) {
        if (action !== guardian.peaceful_action.id) return { ok: false, error: "invalid_landmark_action" };
        outcome = landmark.first_clear;
      } else {
        if (action !== "complete") return { ok: false, error: "invalid_landmark_action" };
        outcome = isFirst ? landmark.first_clear : landmark.revisit;
      }
      if (isFirst) {
        session.completed_landmarks.add(step.landmark_id);
        session.new_landmarks.push(step.landmark_id);
      }
    } else if (step.kind === "quiz") {
      if (!session.quiz_answer || (action !== "opt_a" && action !== "opt_b")) {
        return { ok: false, error: "invalid_quiz_action" };
      }
      const quizDef = catalog.quiz_events?.[step.event_id];
      if (!quizDef) return { ok: false, error: "missing_outcome" };
      outcome = action === session.quiz_answer ? quizDef.correct_outcome : quizDef.wrong_outcome;
    } else if (step.kind === "empty_room") {
      if (action !== "proceed") return { ok: false, error: "invalid_empty_action" };
      outcome = catalog.empty_room.outcome;
    }

    if (!outcome) return { ok: false, error: "missing_outcome" };

    // Always consume EXACTLY 3 gameplayRng values for every node resolution (Spec §3.2).
    const goldRoll = session.rng();
    const expRoll = session.rng();
    const spellRoll = session.rng();

    let goldGain = rollRange(outcome.gold, goldRoll);
    const expGain = rollRange(outcome.exp, expRoll);
    let droppedSpell = null;
    let duplicateSpell = false;

    if (outcome.drop_folk_spell) {
      const eligible = catalog.folk_spells.filter((spell) => {
        const sources = Array.isArray(spell.drop_sources) && spell.drop_sources.length ? spell.drop_sources : ["random"];
        return sources.includes("random") && spell.min_floor <= step.floor;
      });
      const unowned = eligible.filter((spell) => !session.owned_spells.has(spell.id));
      if (unowned.length > 0) {
        const pickedSpell = unowned[spellRoll % unowned.length];
        droppedSpell = pickedSpell.id;
        session.owned_spells.add(droppedSpell);
        session.found_spells.push(droppedSpell);
      } else if (eligible.length > 0) {
        duplicateSpell = true;
        goldGain += catalog.duplicate_spell_gold | 0;
      }
    }
    if (outcome.grant_spell && !session.owned_spells.has(outcome.grant_spell)) {
      droppedSpell = outcome.grant_spell;
      session.owned_spells.add(droppedSpell);
      session.found_spells.push(droppedSpell);
    }

    session.gold = Math.max(0, session.gold + goldGain);
    session.gold_delta += goldGain;
    session.exp += expGain;
    session.exp_delta += expGain;
    if (outcome.mimic_bite) session.mimic_bites += 1;
    if (outcome.monster_defeated) session.monsters_defeated += 1;

    let grantedKey = null;
    if (outcome.grant_key && !session.owned_keys.has(outcome.grant_key)) {
      grantedKey = outcome.grant_key;
      session.owned_keys.add(grantedKey);
      session.granted_keys.push(grantedKey);
    }

    session.steps_log.push({ node_id: step.node_id, action });
    const record = {
      node_id: step.node_id,
      action,
      outcome_id: outcome.id,
      gold_change: goldGain,
      exp_change: expGain,
      mimic_bite: !!outcome.mimic_bite,
      monster_defeated: !!outcome.monster_defeated,
      dropped_spell: droppedSpell,
      duplicate_spell: duplicateSpell,
      granted_key: grantedKey,
      teleported: !!outcome.teleport_out,
    };
    session.steps.push(record);
    session.last_result = { step, outcome, record };

    session.appraised = false;
    session.guardian_attempts = 0;
    session.index += 1;
    if (outcome.teleport_out) session.teleported = true;
    else if (session.index >= session.plan.length) session.completed = true;

    return { ok: true, subStep: false, record, outcome, step };
  }

  function summarizeSession(session) {
    const levelInfo = computeLevel(session.exp);
    const status = session.teleported
      ? "teleported"
      : session.rescued
        ? "rescued"
        : session.completed
          ? "completed"
          : "retreated";
    return {
      region_id: session.region_id,
      catalog_hash: session.catalog_hash,
      guaranteed_node_id: session.guaranteed_node_id,
      reserved_chest_id: session.reserved_chest_id,
      plan: session.plan,
      status,
      floor_reached: session.floor_reached,
      gold: session.gold,
      gold_delta: session.gold_delta,
      exp: session.exp,
      exp_delta: session.exp_delta,
      level: levelInfo.level,
      exp_into_level: levelInfo.exp_into_level,
      exp_for_next: levelInfo.exp_for_next,
      mimic_bites: session.mimic_bites,
      monsters_defeated: session.monsters_defeated,
      found_spells: [...session.found_spells],
      owned_spells: [...session.owned_spells],
      granted_keys: [...session.granted_keys],
      checkpoint_keys: [...session.owned_keys],
      completed_landmarks: [...session.completed_landmarks],
      new_landmarks: [...session.new_landmarks],
      defeated_enemies: { ...session.defeated_deltas },
      first_defeated_ids: [...session.first_defeated_ids],
      defeated_enemy_ids: [...session.defeated_enemies],
      rescued_by_enemy_id: session.rescued_by_enemy_id,
      rescued_by_enemy_name: session.rescued_by_enemy_name,
      steps: [...session.steps],
    };
  }

  function replayRun(catalog, regionId, seed, initialState, stepsLog, runContext = null) {
    const session = createRunSession(catalog, regionId, seed, initialState, runContext);
    if (!session) return { ok: false, error: "invalid_region" };
    for (const entry of stepsLog || []) {
      if (!entry || typeof entry.node_id !== "string" || typeof entry.action !== "string") {
        return { ok: false, error: "malformed_step" };
      }
      if (session.teleported || session.rescued || session.completed || session.index >= session.plan.length) {
        return { ok: false, error: "extra_steps" };
      }
      if (entry.node_id !== session.plan[session.index].node_id) {
        return { ok: false, error: "node_mismatch" };
      }
      const res = applyRunAction(session, entry.action);
      if (!res.ok) return res;
    }
    return { ok: true, ledger: summarizeSession(session) };
  }

  // --- Flavor text helpers (separate flavorRng; never touches gameplayRng) ---
  function pickLocalizedText(map, lang) {
    if (!map || typeof map !== "object") return "";
    return map[lang] || map.ja || Object.values(map)[0] || "";
  }

  function pickLocalizedLine(poolMap, lang, flavorRng) {
    if (!poolMap || typeof poolMap !== "object") return "";
    const list = poolMap[lang] || poolMap.ja || Object.values(poolMap)[0];
    if (!Array.isArray(list) || !list.length) return "";
    return list[Math.floor(flavorRng() * list.length) % list.length];
  }

  function fillSlots(text, slots, flavorRng) {
    if (!text || !slots) return text || "";
    return text.replace(/\{([a-z][a-z0-9_-]*)\}/g, (match, key) => {
      const list = slots[key];
      if (!Array.isArray(list) || !list.length) return match;
      return list[Math.floor(flavorRng() * list.length) % list.length];
    });
  }

  function formatSigned(value) {
    return value > 0 ? `+${value}` : String(value);
  }

  function uniqueUnion(baseList, addedList) {
    const seen = new Set(Array.isArray(baseList) ? baseList : []);
    const out = [...seen];
    for (const item of Array.isArray(addedList) ? addedList : []) {
      if (!seen.has(item)) {
        seen.add(item);
        out.push(item);
      }
    }
    return out;
  }

  function mergeDefeatedEnemies(currentMap, deltaMap, nowSec) {
    const out = {};
    if (currentMap && typeof currentMap === "object" && !Array.isArray(currentMap)) {
      for (const [eid, meta] of Object.entries(currentMap)) {
        if (meta && Number.isSafeInteger(meta.count) && meta.count > 0) {
          out[eid] = {
            count: meta.count,
            first_defeated_at: Number.isSafeInteger(meta.first_defeated_at) && meta.first_defeated_at >= 0 ? meta.first_defeated_at : 0,
          };
        }
      }
    }
    if (deltaMap && typeof deltaMap === "object" && !Array.isArray(deltaMap)) {
      for (const [eid, delta] of Object.entries(deltaMap)) {
        const inc = Number.isSafeInteger(delta) ? delta : 0;
        if (inc <= 0) continue;
        if (out[eid]) {
          out[eid].count += inc;
          if (!out[eid].first_defeated_at || (nowSec > 0 && nowSec < out[eid].first_defeated_at)) {
            out[eid].first_defeated_at = nowSec;
          }
        } else {
          out[eid] = { count: inc, first_defeated_at: nowSec };
        }
      }
    }
    return out;
  }

  function mergeSaveWithLedger(currentSave, ledger, finishedAt = Date.now()) {
    const nowSec = Math.floor(finishedAt / 1000);
    return {
      ...currentSave,
      gold: Math.max(0, currentSave.gold + ledger.gold_delta),
      exp: Math.max(0, currentSave.exp + ledger.exp_delta),
      total_runs: currentSave.total_runs + 1,
      completed_runs: currentSave.completed_runs + (ledger.status === "completed" ? 1 : 0),
      max_floor: Math.max(currentSave.max_floor, ledger.floor_reached),
      mimic_bites: currentSave.mimic_bites + ledger.mimic_bites,
      monsters_defeated: currentSave.monsters_defeated + ledger.monsters_defeated,
      folk_spells: uniqueUnion(currentSave.folk_spells, ledger.found_spells),
      checkpoint_keys: uniqueUnion(currentSave.checkpoint_keys, ledger.granted_keys),
      completed_landmarks: uniqueUnion(currentSave.completed_landmarks, ledger.new_landmarks),
      defeated_enemies: mergeDefeatedEnemies(currentSave.defeated_enemies, ledger.defeated_enemies, nowSec),
      recent_runs: [
        ...(Array.isArray(currentSave.recent_runs) ? currentSave.recent_runs : []),
        {
          region_id: ledger.region_id,
          floor_reached: ledger.floor_reached,
          status: ledger.status,
          gold_delta: ledger.gold_delta,
          exp_delta: ledger.exp_delta,
          found_spells: [...ledger.found_spells],
          mimic_bites: ledger.mimic_bites,
          defeated_enemies: ledger.defeated_enemies ? { ...ledger.defeated_enemies } : {},
          rescued_by_enemy_id: ledger.rescued_by_enemy_id || null,
          finished_at: finishedAt,
        },
      ].slice(-10),
    };
  }

  // Conclusive server rejection codes for POST /grimoire/progress that can never succeed on retry.
  // Transient errors (progress_busy, rest_cookie_invalid_nonce, rest_not_logged_in, 429, 5xx, network)
  // are intentionally excluded so unsettled runs stay safely queued until recovered.
  const PERMANENT_PROGRESS_ERROR_CODES = new Set([
    "invalid_run_token",
    "expired_run_token",
    "catalog_mismatch",
    "non_official_token",
    "token_user_mismatch",
    "reset_generation_mismatch",
    "run_superseded",
    "revision_conflict",
    "dungeon_unavailable",
    "invalid_step",
    "invalid_region",
    "extra_steps",
    "malformed_step",
    "node_mismatch",
    "invalid_appraisal",
    "invalid_chest_action",
    "invalid_choice",
    "invalid_landmark_action",
    "invalid_quiz_action",
    "invalid_elite_action",
    "invalid_empty_action",
    "missing_outcome",
  ]);

  function isPermanentProgressErrorCode(code) {
    return typeof code === "string" && PERMANENT_PROGRESS_ERROR_CODES.has(code);
  }

  function createDungeonController() {
    let siteHash = "";
    let storageUnavailable = false;
    const memory = new Map();
    const officialStates = new Map(); // "u<userId>:<personality>" -> sanitized official server state (admin only)
    const pendingQueues = new Map(); // "u<userId>:<personality>" -> array of unsettled official runs
    const flushInFlight = new Map(); // "u<userId>:<personality>" -> in-flight flush Promise
    const runSettlementAwards = new Map(); // run_id -> title_announcement from /progress
    const catalogCache = new Map(); // characterGeneration -> { available, catalog, lang, personality }
    let menuHost = null;
    let hostApi = null;
    let screen = null; // loading | starting | unavailable | entrance | status | node | result | sleeping | settlement
    let activeSettlementView = null; // { runId, awardEl } when settlement screen is currently mounted
    let currentCatalog = null;
    let effectiveLang = "ja";
    let activeRun = null;
    let lastSummary = null;
    let actionLocked = false;
    let asyncGeneration = 0;
    let pendingRequestId = null;
    let typewriterRunId = null;
    let sleepWatchTimer = null;
    const flavorRng = () => Math.random();

    function l10n(key, fallback) {
      return rootScope.mpuL10n?.secretMenu?.[key] || fallback;
    }

    function getAdminUserId() {
      const uid = Number(rootScope.mpuPreSettings?.current_user_id);
      return Number.isSafeInteger(uid) && uid > 0 ? uid : 0;
    }

    function isAdminMode() {
      if (typeof rootScope.__mpuDungeonTestSeed === "number") return false;
      return rootScope.mpuPreSettings?.is_admin === true && getAdminUserId() > 0 && !!getAdminNonce();
    }

    function getAdminNonce() {
      return rootScope.mpuRestNonce || rootScope.mpuPreSettings?.rest_nonce || "";
    }

    function officialScopeKey(personality, userId = getAdminUserId()) {
      return `u${userId}:${personality}`;
    }

    function currentUkagakaNum() {
      return typeof rootScope.mpuGetCurrentUkagakaNum === "function"
        ? rootScope.mpuGetCurrentUkagakaNum()
        : "";
    }

    function getRequestManager() {
      // mpuRequestManager is declared with top-level const in ukagaka-base.js (not attached to window).
      if (typeof mpuRequestManager !== "undefined" && mpuRequestManager) return mpuRequestManager;
      return rootScope.mpuRequestManager || null;
    }

    function cancelPendingAsync() {
      asyncGeneration += 1;
      activeSettlementView = null;
      if (pendingRequestId) {
        getRequestManager()?.cancel?.(pendingRequestId);
        pendingRequestId = null;
      }
      menuHost?.removeAttribute("aria-busy");
    }

    function cancelOwnedTypewriter() {
      const currentRunId = typeof rootScope.mpuGetTypewriterRunId === "function"
        ? rootScope.mpuGetTypewriterRunId()
        : null;
      if (typewriterRunId !== null && currentRunId === typewriterRunId
          && typeof rootScope.mpu_cancelTypewriter === "function") {
        rootScope.mpu_cancelTypewriter();
      }
      typewriterRunId = null;
    }

    function stopSleepWatcher() {
      if (sleepWatchTimer !== null) {
        clearInterval(sleepWatchTimer);
        sleepWatchTimer = null;
      }
    }

    function startSleepWatcher() {
      stopSleepWatcher();
      sleepWatchTimer = setInterval(() => {
        if (screen !== "node" && screen !== "result") {
          stopSleepWatcher();
          return;
        }
        if (isSleeping()) {
          stopSleepWatcher();
          renderSleeping();
        }
      }, 250);
    }

    function storageKeyFor(personality) {
      return `mpu_secret_grimoire_v1_${siteHash}_dungeon_${personality}`;
    }

    function pendingKeyFor(personality, userId = getAdminUserId()) {
      return `mpu_secret_grimoire_v1_${siteHash}_u${userId}_pending_${personality}`;
    }

    function readPendingQueue(personality, userId = getAdminUserId()) {
      if (!userId) return [];
      const scope = officialScopeKey(personality, userId);
      const key = pendingKeyFor(personality, userId);
      let list = null;
      if (!storageUnavailable) {
        try {
          const text = rootScope.localStorage.getItem(key);
          if (text !== null) {
            const parsed = JSON.parse(text);
            if (Array.isArray(parsed)) list = parsed;
          }
        } catch (_) {
          storageUnavailable = true;
        }
      }
      if (list === null) list = pendingQueues.get(scope) || [];
      const clean = list.filter((item) => item
        && typeof item.run_token === "string"
        && item.run_token
        && Array.isArray(item.steps_log)
        && (item.user_id === undefined || item.user_id === userId));
      pendingQueues.set(scope, clean);
      return clean;
    }

    function writePendingQueue(personality, list, userId = getAdminUserId()) {
      if (!userId) return;
      const scope = officialScopeKey(personality, userId);
      const clean = Array.isArray(list) ? list.slice(-5) : [];
      pendingQueues.set(scope, clean);
      if (storageUnavailable) return;
      const key = pendingKeyFor(personality, userId);
      try {
        if (!clean.length) rootScope.localStorage.removeItem(key);
        else rootScope.localStorage.setItem(key, JSON.stringify(clean));
      } catch (_) {
        storageUnavailable = true;
      }
    }

    function enqueuePendingSettlement(personality, entry, userId = getAdminUserId()) {
      if (!userId) return;
      const queue = readPendingQueue(personality, userId).filter((item) => item.run_id !== entry.run_id);
      queue.push({ ...entry, user_id: userId });
      writePendingQueue(personality, queue, userId);
    }

    async function postOfficialProgress(entry) {
      if (!rootScope.mpuRestUrl || typeof rootScope.fetch !== "function") {
        return { outcome: "transient" };
      }
      const nonce = getAdminNonce();
      if (!nonce) return { outcome: "transient", code: "missing_nonce" };
      const controller = typeof AbortController === "function" ? new AbortController() : null;
      const timer = controller ? setTimeout(() => controller.abort(), 8000) : null;
      try {
        const res = await rootScope.fetch(`${rootScope.mpuRestUrl}grimoire/progress`, {
          method: "POST",
          cache: "no-store",
          credentials: "same-origin",
          signal: controller ? controller.signal : undefined,
          headers: {
            "Content-Type": "application/json",
            "X-WP-Nonce": nonce,
          },
          body: JSON.stringify({
            cur_num: entry.cur_num || currentUkagakaNum(),
            run_token: entry.run_token,
            steps_log: entry.steps_log,
            reason: entry.reason || "complete",
          }),
        });
        let data = null;
        try {
          data = await res.json();
        } catch (_) {}
        if (data && typeof data === "object" && data.new_token) {
          rootScope.mpuRestNonce = data.new_token;
        }
        if (res.ok && data) {
          return { outcome: "settled", data };
        }
        const code = typeof data?.code === "string" ? data.code : "";
        if (isPermanentProgressErrorCode(code)) {
          return { outcome: "permanent", status: res.status, code, data };
        }
        return { outcome: "transient", status: res.status, code };
      } catch (_) {
        return { outcome: "transient" };
      } finally {
        if (timer) clearTimeout(timer);
      }
    }

    async function flushPendingSettlements(catalog) {
      if (!catalog || !isAdminMode()) return { flushed: true, synced: false };
      const userId = getAdminUserId();
      const personality = catalog.personality;
      const scope = officialScopeKey(personality, userId);
      if (flushInFlight.has(scope)) return flushInFlight.get(scope);
      const task = (async () => {
        let queue = readPendingQueue(personality, userId);
        let synced = false;
        let sawPermanentReject = false;
        while (queue.length > 0) {
          // Stop immediately if the active admin identity changed mid-flush.
          if (getAdminUserId() !== userId) {
            return { flushed: false, synced, sawPermanentReject };
          }
          const next = queue[0];
          const res = await postOfficialProgress(next);
          if (res.outcome === "settled") {
            if (res.data?.state) {
              officialStates.set(scope, sanitizeSave(res.data.state, catalog));
              synced = true;
            }
            const award = res.data?.title_announcement;
            if (award && typeof award.full_line === "string" && award.full_line.trim() && next.run_id) {
              if (screen === "settlement" && activeSettlementView && activeSettlementView.runId === next.run_id
                  && !isSleeping() && rootScope.mpuMenuModeActive) {
                presentSettlementAward(activeSettlementView.awardEl, award, next.cur_num);
              } else {
                runSettlementAwards.set(next.run_id, award);
              }
            }
            queue = queue.slice(1);
            writePendingQueue(personality, queue, userId);
          } else if (res.outcome === "permanent") {
            sawPermanentReject = true;
            queue = queue.slice(1);
            writePendingQueue(personality, queue, userId);
          } else {
            return { flushed: false, synced, sawPermanentReject, code: res.code || "" };
          }
        }
        if (sawPermanentReject && getAdminUserId() === userId) {
          await fetchOfficialState(catalog);
        }
        return { flushed: true, synced, sawPermanentReject };
      })();
      flushInFlight.set(scope, task);
      try {
        return await task;
      } finally {
        if (flushInFlight.get(scope) === task) {
          flushInFlight.delete(scope);
        }
      }
    }

    async function fetchOfficialState(catalog) {
      if (!catalog || !isAdminMode() || !rootScope.mpuRestUrl || typeof rootScope.fetch !== "function") {
        return null;
      }
      const userId = getAdminUserId();
      const scope = officialScopeKey(catalog.personality, userId);
      const nonce = getAdminNonce();
      if (!nonce) return null;
      const curNum = currentUkagakaNum();
      const url = `${rootScope.mpuRestUrl}grimoire/dungeon/state?cur_num=${encodeURIComponent(curNum)}`;
      try {
        const res = await rootScope.fetch(url, {
          method: "GET",
          cache: "no-store",
          credentials: "same-origin",
          headers: { "X-WP-Nonce": nonce },
        });
        if (!res.ok) return null;
        const data = await res.json();
        if (data && typeof data === "object" && data.new_token) {
          rootScope.mpuRestNonce = data.new_token;
        }
        if (data?.available && data?.state && getAdminUserId() === userId) {
          const clean = sanitizeSave(data.state, catalog);
          officialStates.set(scope, clean);
          return clean;
        }
      } catch (_) {}
      return null;
    }

    async function fetchPendingTitleAnnouncement() {
      if (!isAdminMode() || !rootScope.mpuRestUrl || typeof rootScope.fetch !== "function") {
        return null;
      }
      const nonce = getAdminNonce();
      if (!nonce) return null;
      const curNum = currentUkagakaNum();
      const url = `${rootScope.mpuRestUrl}grimoire/dungeon/state?cur_num=${encodeURIComponent(curNum)}`;
      const controller = typeof AbortController === "function" ? new AbortController() : null;
      const timer = controller ? setTimeout(() => controller.abort(), 2500) : null;
      try {
        const res = await rootScope.fetch(url, {
          method: "GET",
          cache: "no-store",
          credentials: "same-origin",
          signal: controller ? controller.signal : undefined,
          headers: { "X-WP-Nonce": nonce },
        });
        if (!res.ok) return null;
        const data = await res.json();
        if (data && typeof data === "object" && data.new_token) {
          rootScope.mpuRestNonce = data.new_token;
        }
        const pending = data?.state?.pending_announcement;
        if (pending && typeof pending.full_line === "string" && pending.full_line.trim()
            && Array.isArray(pending.title_ids) && pending.title_ids.length > 0) {
          return pending;
        }
      } catch (_) {} finally {
        if (timer) clearTimeout(timer);
      }
      return null;
    }

    async function ackTitleAnnouncements(titleIds, curNumOverride = "") {
      if (!isAdminMode() || !rootScope.mpuRestUrl || typeof rootScope.fetch !== "function") {
        return false;
      }
      const ids = Array.isArray(titleIds) ? titleIds.filter((id) => typeof id === "string" && id) : [];
      if (!ids.length) return false;
      const nonce = getAdminNonce();
      if (!nonce) return false;
      const controller = typeof AbortController === "function" ? new AbortController() : null;
      const timer = controller ? setTimeout(() => controller.abort(), 5000) : null;
      try {
        const res = await rootScope.fetch(`${rootScope.mpuRestUrl}grimoire/titles/ack`, {
          method: "POST",
          cache: "no-store",
          credentials: "same-origin",
          signal: controller ? controller.signal : undefined,
          headers: {
            "Content-Type": "application/json",
            "X-WP-Nonce": nonce,
          },
          body: JSON.stringify({
            cur_num: curNumOverride || currentUkagakaNum(),
            title_ids: ids,
          }),
        });
        let data = null;
        try {
          data = await res.json();
        } catch (_) {}
        if (data && typeof data === "object" && data.new_token) {
          rootScope.mpuRestNonce = data.new_token;
        }
        return res.ok;
      } catch (_) {
        return false;
      } finally {
        if (timer) clearTimeout(timer);
      }
    }

    function presentSettlementAward(awardEl, award, curNumOverride = "") {
      if (!awardEl || !award || typeof award.full_line !== "string" || !award.full_line.trim()) return;
      awardEl.hidden = false;
      awardEl.textContent = award.full_line.trim();
      ackTitleAnnouncements(award.title_ids || [], curNumOverride);
    }

    function defaultSave(catalog) {
      return {
        v: 1,
        gold: catalog.initial_gold,
        exp: 0,
        total_runs: 0,
        completed_runs: 0,
        max_floor: 1,
        mimic_bites: 0,
        monsters_defeated: 0,
        folk_spells: [],
        checkpoint_keys: [],
        completed_landmarks: [],
        defeated_enemies: {},
        recent_runs: [],
      };
    }

    function sanitizeSave(raw, catalog) {
      const base = defaultSave(catalog);
      if (!raw || typeof raw !== "object") return base;
      const spellIds = new Set(catalog.folk_spells.map((s) => s.id));
      const keyIds = new Set(catalog.regions.map((r) => r.clear_key).filter(Boolean));
      const landmarkIds = new Set(Object.keys(catalog.landmarks || {}));
      const eliteIds = new Set((catalog.elite_enemies || []).map((e) => e.id));
      const nonNeg = (val, fallback) => (Number.isSafeInteger(val) && val >= 0 ? val : fallback);
      const uniqueStrings = (arr, allow) => {
        if (!Array.isArray(arr)) return [];
        const seen = new Set();
        const out = [];
        for (const item of arr) {
          if (typeof item === "string" && (!allow || allow.has(item)) && !seen.has(item)) {
            seen.add(item);
            out.push(item);
          }
        }
        return out;
      };
      const cleanElites = {};
      if (raw.defeated_enemies && typeof raw.defeated_enemies === "object" && !Array.isArray(raw.defeated_enemies)) {
        for (const [eid, meta] of Object.entries(raw.defeated_enemies)) {
          if (!eliteIds.has(eid) || !meta || typeof meta !== "object") continue;
          const cnt = Number.isSafeInteger(meta.count) && meta.count > 0 ? meta.count : 0;
          if (cnt < 1) continue;
          cleanElites[eid] = {
            count: cnt,
            first_defeated_at: Number.isSafeInteger(meta.first_defeated_at) && meta.first_defeated_at >= 0 ? meta.first_defeated_at : 0,
          };
        }
      }
      return {
        v: 1,
        gold: nonNeg(raw.gold, base.gold),
        exp: nonNeg(raw.exp, 0),
        total_runs: nonNeg(raw.total_runs, 0),
        completed_runs: nonNeg(raw.completed_runs, 0),
        max_floor: Math.max(1, nonNeg(raw.max_floor, 1)),
        mimic_bites: nonNeg(raw.mimic_bites, 0),
        monsters_defeated: nonNeg(raw.monsters_defeated, 0),
        folk_spells: uniqueStrings(raw.folk_spells, spellIds),
        checkpoint_keys: uniqueStrings(raw.checkpoint_keys, keyIds),
        completed_landmarks: uniqueStrings(raw.completed_landmarks, landmarkIds),
        defeated_enemies: cleanElites,
        recent_runs: Array.isArray(raw.recent_runs) ? raw.recent_runs.slice(-10) : [],
      };
    }

    function loadSave(catalog) {
      if (isAdminMode()) {
        // Spec §5.1: Official admin saves live in user_meta (never silently merged from visitor localStorage).
        const scope = officialScopeKey(catalog.personality);
        const existing = officialStates.get(scope);
        if (existing) return sanitizeSave(existing, catalog);
        const fresh = defaultSave(catalog);
        officialStates.set(scope, fresh);
        return fresh;
      }
      const key = storageKeyFor(catalog.personality);
      let raw = null;
      if (!storageUnavailable) {
        try {
          const text = rootScope.localStorage.getItem(key);
          if (text !== null) raw = JSON.parse(text);
        } catch (_) {
          storageUnavailable = true;
        }
      }
      if (raw === null && memory.has(key)) raw = memory.get(key);
      const clean = sanitizeSave(raw, catalog);
      memory.set(key, clean);
      return clean;
    }

    function writeSave(catalog, saveData) {
      if (isAdminMode()) {
        officialStates.set(officialScopeKey(catalog.personality), sanitizeSave(saveData, catalog));
        return;
      }
      const key = storageKeyFor(catalog.personality);
      memory.set(key, saveData);
      if (storageUnavailable) return;
      try {
        rootScope.localStorage.setItem(key, JSON.stringify(saveData));
      } catch (_) {
        storageUnavailable = true;
      }
    }

    function settleActiveRun(reason) {
      if (!activeRun || activeRun.settled) return null;
      const run = activeRun;
      run.settled = true;
      activeRun = null;

      // Only persist if at least one step or appraisal was confirmed.
      const ledger = summarizeSession(run);
      const saveBefore = loadSave(run.catalog);
      const levelBefore = computeLevel(saveBefore.exp).level;
      const hasActivity = run.steps.length > 0;
      const adminSession = isAdminMode();
      let persisted = saveBefore;

      if (adminSession) {
        if (run.official && run.run_token) {
          const userId = getAdminUserId();
          if (hasActivity) {
            persisted = mergeSaveWithLedger(saveBefore, ledger);
            officialStates.set(officialScopeKey(run.catalog.personality, userId), persisted);
            enqueuePendingSettlement(run.catalog.personality, {
              run_id: run.run_id,
              run_token: run.run_token,
              steps_log: run.steps_log.map((entry) => ({ node_id: entry.node_id, action: entry.action })),
              reason,
              cur_num: currentUkagakaNum(),
            }, userId);
            flushPendingSettlements(run.catalog);
          } else {
            // Release active_run_id on server when admin retreats before taking any step.
            postOfficialProgress({
              run_id: run.run_id,
              run_token: run.run_token,
              steps_log: [],
              reason,
              cur_num: currentUkagakaNum(),
            });
          }
        }
        // Spec §5.2: When admin /start failed (run.official === false), local-only play never writes to official save.
      } else if (hasActivity) {
        // Visitor localStorage save: reload fresh save and merge deltas/unions so concurrent tabs never clobber.
        persisted = mergeSaveWithLedger(saveBefore, ledger);
        writeSave(run.catalog, persisted);
      }

      const displayGold = adminSession && !run.official ? ledger.gold : persisted.gold;
      const displayExp = adminSession && !run.official ? ledger.exp : persisted.exp;
      const levelAfter = computeLevel(displayExp);
      const summary = {
        ...ledger,
        run_id: run.run_id || "",
        official: !!run.official,
        gold: displayGold,
        exp: displayExp,
        level: levelAfter.level,
        exp_into_level: levelAfter.exp_into_level,
        exp_for_next: levelAfter.exp_for_next,
        owned_spells: adminSession && !run.official ? [...ledger.owned_spells] : [...persisted.folk_spells],
        checkpoint_keys: adminSession && !run.official ? [...ledger.checkpoint_keys] : [...persisted.checkpoint_keys],
        completed_landmarks: adminSession && !run.official ? [...ledger.completed_landmarks] : [...persisted.completed_landmarks],
        reason,
        has_activity: hasActivity,
        leveled_up: levelAfter.level > levelBefore,
        region_name: run.region.name,
        clear_key_name: run.region.clear_key_name,
      };
      lastSummary = summary;
      return summary;
    }

    function generateLocalSeed() {
      if (rootScope.crypto?.getRandomValues) {
        const buf = new Uint32Array(1);
        rootScope.crypto.getRandomValues(buf);
        return buf[0] >>> 0;
      }
      return (Math.floor(Math.random() * 0x100000000) >>> 0);
    }

    function isSleeping() {
      return typeof rootScope.mpu_isUnawokenSleepMode === "function" && !!rootScope.mpu_isUnawokenSleepMode();
    }

    function showEmoji(emoji) {
      if (emoji && typeof rootScope.mpuDisplayDialogueEmoji === "function") {
        rootScope.mpuDisplayDialogueEmoji(emoji);
      }
    }

    function makeButton(text, handler, options = {}) {
      const el = document.createElement("button");
      el.type = "button";
      el.textContent = text;
      if (options.reason) {
        el.setAttribute("aria-disabled", "true");
        el.setAttribute("aria-description", options.reason);
        el.title = options.reason;
      } else {
        el.addEventListener("click", (event) => {
          if (actionLocked) {
            event.stopPropagation();
            return;
          }
          handler(event);
        });
      }
      return el;
    }

    function makeRow(className, ...children) {
      const el = document.createElement("div");
      el.className = className ? `mpu-grimoire-row ${className}` : "mpu-grimoire-row";
      el.append(...children);
      return el;
    }

    function typeDialogue(element, text) {
      cancelOwnedTypewriter();
      if (typeof rootScope.mpu_typewriter === "function" && typeof rootScope.jQuery === "function") {
        const escaped = document.createElement("span");
        escaped.textContent = text;
        const watchGen = asyncGeneration;
        typewriterRunId = rootScope.mpu_typewriter(
          escaped.innerHTML.replace(/\n/g, "<br>"),
          rootScope.jQuery(element),
          null,
          {
            skipCharacterAnimation: true,
            onComplete: () => {
              if (watchGen === asyncGeneration && (screen === "node" || screen === "result") && isSleeping()) {
                stopSleepWatcher();
                renderSleeping();
              }
            },
          },
        );
      } else {
        element.textContent = text;
      }
    }

    function focusFirstButton() {
      menuHost?.querySelector('button:not([aria-disabled="true"])')?.focus();
    }

    function checkMidRunSleep() {
      if ((activeRun || screen === "node" || screen === "result") && isSleeping()) {
        stopSleepWatcher();
        renderSleeping();
        return true;
      }
      return false;
    }

    function renderSleeping() {
      cancelPendingAsync();
      stopSleepWatcher();
      cancelOwnedTypewriter();
      actionLocked = false;
      screen = "sleeping";
      menuHost.replaceChildren();
      const reading = document.createElement("div");
      reading.className = "mpu-grimoire-dungeon-reading";
      const line = document.createElement("div");
      line.className = "mpu-grimoire-dungeon-dialogue";
      line.textContent = l10n("sleeping", "……いまは寝ているみたい");
      reading.append(line);
      const footer = makeRow(
        "mpu-grimoire-footer mpu-grimoire-dungeon-footer",
        makeButton(l10n("dungeonSleep", "記録して戻る"), () => {
          actionLocked = true;
          settleActiveRun("sleep");
          hostApi.exitToHome();
        }),
      );
      menuHost.append(reading, footer);
      focusFirstButton();
    }

    function renderUnavailable() {
      cancelPendingAsync();
      stopSleepWatcher();
      cancelOwnedTypewriter();
      actionLocked = false;
      screen = "unavailable";
      menuHost.replaceChildren();
      const reading = document.createElement("div");
      reading.className = "mpu-grimoire-dungeon-reading";
      reading.textContent = l10n("unavailable", "まだ読めないページ");
      const footer = makeRow(
        "mpu-grimoire-footer mpu-grimoire-dungeon-footer",
        makeButton(l10n("back", "戻る"), () => hostApi.exitToHome()),
      );
      menuHost.append(reading, footer);
      focusFirstButton();
    }

    function renderEntrance(noticeText = "") {
      cancelPendingAsync();
      stopSleepWatcher();
      cancelOwnedTypewriter();
      actionLocked = false;
      screen = "entrance";
      menuHost.replaceChildren();
      const save = loadSave(currentCatalog);
      const levelInfo = computeLevel(save.exp);

      const bar = document.createElement("div");
      bar.className = "mpu-grimoire-dungeon-bar";
      const left = document.createElement("span");
      left.textContent = `Lv.${levelInfo.level} · B${save.max_floor}F`;
      const right = document.createElement("span");
      right.textContent = `${save.gold}G`;
      bar.append(left, right);

      const body = document.createElement("div");
      body.className = "mpu-grimoire-dungeon-entrance";

      const intro = document.createElement("div");
      intro.className = "mpu-grimoire-dungeon-dialogue";
      intro.textContent = l10n("dungeonIntro", "どのあたりまで潜ってみようか。");
      body.append(intro);

      if (noticeText) {
        const notice = document.createElement("div");
        notice.className = "mpu-grimoire-dungeon-note";
        notice.textContent = noticeText;
        body.append(notice);
      }

      const ownedKeys = new Set(save.checkpoint_keys);
      for (const region of currentCatalog.regions) {
        if (region.requires_key && !ownedKeys.has(region.requires_key)) continue;
        const caption = `B${region.start_floor}F ${region.name}`;
        if (!region.ready) {
          body.append(makeRow("", makeButton(`${caption} · ${l10n("dungeonSoon", "準備中")}`, null, {
            reason: l10n("dungeonSoon", "準備中"),
          })));
        } else {
          body.append(makeRow("", makeButton(caption, () => startRegion(region.id))));
        }
      }

      if (storageUnavailable) {
        const note = document.createElement("div");
        note.className = "mpu-grimoire-dungeon-note";
        note.textContent = l10n("temporary", "このページだけ");
        body.append(note);
      }

      const footer = makeRow(
        "mpu-grimoire-footer mpu-grimoire-dungeon-footer",
        makeButton(l10n("dungeonLog", "記録を見る"), () => renderStatus()),
        makeButton(l10n("back", "戻る"), () => hostApi.exitToHome()),
      );
      menuHost.append(bar, body, footer);
      focusFirstButton();
    }

    // Status panel: summary lines wrap normally, list items stay on one line each
    // so long names cannot stretch the dialog (shrunk to fit, then ellipsis).
    function fillStatusPanel(panel, summaryLines, itemLines) {
      panel.replaceChildren();
      for (const text of summaryLines) {
        const line = document.createElement("div");
        line.textContent = text;
        panel.append(line);
      }
      if (summaryLines.length > 0 && itemLines.length > 0) {
        const sep = document.createElement("div");
        sep.className = "mpu-grimoire-dungeon-sep";
        sep.setAttribute("aria-hidden", "true");
        panel.append(sep);
      }
      for (const text of itemLines) {
        const item = document.createElement("div");
        item.className = "mpu-grimoire-dungeon-item";
        item.textContent = `・${text}`;
        panel.append(item);
      }
    }

    function fitStatusItems(panel) {
      for (const item of panel.querySelectorAll(".mpu-grimoire-dungeon-item")) {
        const avail = item.clientWidth;
        const needed = item.scrollWidth;
        if (!avail || needed <= avail) continue;
        const scale = Math.max(0.72, Math.floor((avail / needed) * 100) / 100);
        item.style.fontSize = `${scale}em`;
        item.title = item.textContent.replace(/^・/, "");
      }
    }

    function paginate(list, page, pageSize) {
      const pageCount = Math.max(1, Math.ceil(list.length / pageSize));
      const safePage = ((page % pageCount) + pageCount) % pageCount;
      return {
        slice: list.slice(safePage * pageSize, safePage * pageSize + pageSize),
        safePage,
        pageCount,
      };
    }

    function renderStatus(activeTab = "log", listPage = 0) {
      cancelPendingAsync();
      stopSleepWatcher();
      cancelOwnedTypewriter();
      actionLocked = false;
      screen = "status";
      menuHost.replaceChildren();
      const save = loadSave(currentCatalog);
      const levelInfo = computeLevel(save.exp);
      const elites = Array.isArray(currentCatalog.elite_enemies) ? currentCatalog.elite_enemies : [];
      const tab = activeTab === "elites" && elites.length > 0 ? "elites" : "log";

      const bar = document.createElement("div");
      bar.className = "mpu-grimoire-dungeon-bar";
      bar.textContent = tab === "elites"
        ? l10n("dungeonElites", "強敵討伐録")
        : l10n("dungeonLogHdr", "冒険の記録");

      let tabsRow = null;
      if (elites.length > 0) {
        const logTabBtn = makeButton(l10n("dungeonTabLog", "記録・魔法"), () => renderStatus("log", 0));
        logTabBtn.setAttribute("aria-pressed", String(tab === "log"));
        const eliteTabBtn = makeButton(l10n("dungeonTabElt", "強敵討伐録"), () => renderStatus("elites", 0));
        eliteTabBtn.setAttribute("aria-pressed", String(tab === "elites"));
        tabsRow = makeRow("mpu-grimoire-dungeon-tabs", logTabBtn, eliteTabBtn);
      }

      const panel = document.createElement("div");
      panel.className = "mpu-grimoire-dungeon-reading mpu-grimoire-dungeon-status";
      const footerButtons = [];
      const pageSize = 5;
      let pager = null;

      if (tab === "elites") {
        const defeatedMap = save.defeated_enemies || {};
        const defeatedCount = elites.filter((e) => (defeatedMap[e.id]?.count | 0) > 0).length;
        pager = paginate(elites, listPage, pageSize);
        const items = pager.slice.map((enemy) => {
          const cnt = defeatedMap[enemy.id]?.count | 0;
          return cnt > 0
            ? `${enemy.name}  ${cnt}${l10n("dungeonTimes", "回")}`
            : `？？？  ${l10n("dungeonUndef", "未討伐")}`;
        });
        fillStatusPanel(panel, [
          `${l10n("dungeonDefeat", "討伐済み")} ${defeatedCount} / ${elites.length}`,
        ], items);
      } else {
        const spells = save.folk_spells
          .map((spellId) => currentCatalog.folk_spells.find((s) => s.id === spellId))
          .filter(Boolean);
        pager = paginate(spells, listPage, pageSize);
        fillStatusPanel(panel, [
          `Lv.${levelInfo.level}  EXP ${levelInfo.exp_into_level}/${levelInfo.exp_for_next}`,
          `${l10n("dungeonGold", "所持金")} ${save.gold}G · ${l10n("dungeonFloor", "最深")} B${save.max_floor}F`,
          `${l10n("dungeonClears", "踏破")} ${save.completed_runs} · ${l10n("dungeonMimics", "ミミック")} ${save.mimic_bites}`,
          `${l10n("dungeonSpells", "民間魔法")} ${save.folk_spells.length}/${currentCatalog.folk_spells.length}`
            + (pager.pageCount > 1 ? `  (${pager.safePage + 1}/${pager.pageCount})` : ""),
        ], pager.slice.map((spell) => spell.name));
      }

      if (pager && pager.pageCount > 1) {
        const last = pager.safePage + 1 >= pager.pageCount;
        footerButtons.push(makeButton(
          last ? l10n("first", "最初へ") : l10n("next", "次へ"),
          () => renderStatus(tab, last ? 0 : pager.safePage + 1),
        ));
      }

      footerButtons.push(makeButton(l10n("back", "戻る"), () => renderEntrance()));
      const footer = makeRow("mpu-grimoire-footer mpu-grimoire-dungeon-footer", ...footerButtons);
      if (tabsRow) menuHost.append(bar, tabsRow, panel, footer);
      else menuHost.append(bar, panel, footer);
      fitStatusItems(panel);
      focusFirstButton();
    }

    function beginSessionWithSeed(regionId, seed, save, tokenMeta) {
      const runContext = tokenMeta?.quiz
        ? { quiz: tokenMeta.quiz, quiz_answer: tokenMeta.quiz.correct_choice }
        : null;
      activeRun = createRunSession(currentCatalog, regionId, seed, save, runContext);
      if (!activeRun) {
        actionLocked = false;
        renderEntrance();
        return;
      }
      activeRun.official = !!tokenMeta?.official;
      activeRun.run_id = tokenMeta?.run_id || "";
      activeRun.run_token = tokenMeta?.run_token || null;
      activeRun.llm_enabled = !!tokenMeta?.llm_enabled;
      renderCurrentNode();
    }

    function startRegion(regionId) {
      if (actionLocked) return;
      if (isSleeping()) {
        hostApi.exitToHome();
        return;
      }
      actionLocked = true;
      const initialSave = loadSave(currentCatalog);

      // Deterministic offline override hook used by Phase 4A/4C tests.
      if (typeof rootScope.__mpuDungeonTestSeed === "number") {
        const testQuiz = rootScope.__mpuDungeonTestQuiz || null;
        beginSessionWithSeed(regionId, rootScope.__mpuDungeonTestSeed >>> 0, initialSave, testQuiz ? { quiz: testQuiz } : null);
        return;
      }

      if (typeof rootScope.mpuFetch !== "function" || !rootScope.mpuRestUrl) {
        beginSessionWithSeed(regionId, generateLocalSeed(), initialSave, null);
        return;
      }

      cancelPendingAsync();
      stopSleepWatcher();
      cancelOwnedTypewriter();
      screen = "starting";
      menuHost.replaceChildren();
      const reading = document.createElement("div");
      reading.className = "mpu-grimoire-dungeon-reading";
      reading.textContent = "……";
      const footer = makeRow(
        "mpu-grimoire-footer mpu-grimoire-dungeon-footer",
        makeButton(l10n("back", "戻る"), () => renderEntrance()),
      );
      menuHost.append(reading, footer);
      menuHost.setAttribute("aria-busy", "true");
      actionLocked = false;

      const startGen = asyncGeneration;
      const reqId = `mpu-grimoire-dungeon-start-${startGen}`;
      const curNum = currentUkagakaNum();
      const url = `${rootScope.mpuRestUrl}grimoire/dungeon/start`;
      const catalogRef = currentCatalog;

      (async () => {
        // Spec §5.2: Flush pending official settlement queue before starting a new run so active_run_id
        // does not supersede an unsettled run still waiting in the browser queue. If pending settlement
        // still fails to sync, block issuing a new official run rather than superseding the prior run.
        const adminStart = isAdminMode();
        const adminUserId = adminStart ? getAdminUserId() : 0;
        if (adminStart) {
          const flushResult = await flushPendingSettlements(catalogRef);
          if (startGen !== asyncGeneration || !menuHost || !rootScope.mpuMenuModeActive) return;
          if (!flushResult.flushed || readPendingQueue(catalogRef.personality, adminUserId).length > 0) {
            pendingRequestId = null;
            menuHost.removeAttribute("aria-busy");
            renderEntrance(l10n("dungeonSync", "前回の探索記録を同期できていません。少し待ってからもう一度お試しください。"));
            return;
          }
        }
        const save = loadSave(catalogRef);
        pendingRequestId = reqId;
        const headers = { "Content-Type": "application/json" };
        if (adminStart) {
          headers["X-WP-Nonce"] = getAdminNonce();
        }
        let response = null;
        try {
          response = await rootScope.mpuFetch(url, {
            method: "POST",
            cache: "no-store",
            timeout: 5000,
            retries: 0,
            requestId: reqId,
            headers,
            body: JSON.stringify({
              cur_num: curNum,
              region_id: regionId,
              gold: save.gold,
              exp: save.exp,
              owned_spells: save.folk_spells,
              completed_landmarks: save.completed_landmarks,
              defeated_enemies: Object.keys(save.defeated_enemies || {}),
            }),
          });
        } catch (_) {
          response = null;
        }
        if (startGen !== asyncGeneration || !menuHost || !rootScope.mpuMenuModeActive) return;
        pendingRequestId = null;
        menuHost.removeAttribute("aria-busy");
        if (isSleeping()) {
          hostApi.exitToHome();
          return;
        }
        const validToken = response
          && typeof response.run_token === "string"
          && response.run_token.length > 0
          && Number.isInteger(response.seed)
          && response.catalog_hash === catalogRef.catalog_hash;
        if (validToken) {
          if (typeof response.effective_language === "string" && response.effective_language) {
            effectiveLang = response.effective_language;
          }
          let runSave = save;
          if (response.official && response.state) {
            runSave = sanitizeSave(response.state, catalogRef);
            if (adminUserId > 0 && getAdminUserId() === adminUserId) {
              officialStates.set(officialScopeKey(catalogRef.personality, adminUserId), runSave);
            }
          }
          // Phase 6 Spec §7.5: Initialize rule state from the exact signed initial_state snapshot returned by /start.
          const sessionInit = response.initial_state && typeof response.initial_state === "object"
            ? {
              ...runSave,
              gold: Number.isInteger(response.initial_state.gold) ? response.initial_state.gold : runSave.gold,
              exp: Number.isInteger(response.initial_state.exp) ? response.initial_state.exp : runSave.exp,
              folk_spells: Array.isArray(response.initial_state.folk_spells) ? response.initial_state.folk_spells : runSave.folk_spells,
              checkpoint_keys: Array.isArray(response.initial_state.checkpoint_keys) ? response.initial_state.checkpoint_keys : runSave.checkpoint_keys,
              completed_landmarks: Array.isArray(response.initial_state.completed_landmarks) ? response.initial_state.completed_landmarks : runSave.completed_landmarks,
              defeated_enemies: Array.isArray(response.initial_state.defeated_enemies) ? response.initial_state.defeated_enemies : runSave.defeated_enemies,
            }
            : runSave;
          beginSessionWithSeed(regionId, response.seed >>> 0, sessionInit, {
            official: !!response.official,
            run_id: typeof response.run_id === "string" ? response.run_id : "",
            run_token: response.run_token,
            llm_enabled: !!response.llm_enabled,
            quiz: response.quiz && typeof response.quiz === "object" ? response.quiz : null,
          });
        } else {
          // Spec §4 & §5.2: when /start fails, play locally with fixed lines (no LLM mid-run, no official save).
          beginSessionWithSeed(regionId, generateLocalSeed(), save, null);
        }
      })();
    }

    function renderCurrentNode() {
      if (checkMidRunSleep()) return;
      cancelPendingAsync();
      cancelOwnedTypewriter();
      actionLocked = false;
      screen = "node";
      menuHost.replaceChildren();

      const step = activeRun.plan[activeRun.index];
      const save = loadSave(currentCatalog);
      const bar = document.createElement("div");
      bar.className = "mpu-grimoire-dungeon-bar";
      const progressText = document.createElement("span");
      progressText.textContent = `B${step.floor}F · ${activeRun.index + 1}/${activeRun.plan.length}`;
      const rightStat = document.createElement("span");
      rightStat.textContent = step.kind === "elite"
        ? `Lv.${computeLevel(activeRun.exp).level}`
        : `${activeRun.gold}G`;
      bar.append(progressText, rightStat);

      const reading = document.createElement("div");
      reading.className = "mpu-grimoire-dungeon-reading";
      const narrationEl = document.createElement("div");
      narrationEl.className = "mpu-grimoire-dungeon-narration";
      const dialogueEl = document.createElement("div");
      dialogueEl.className = "mpu-grimoire-dungeon-dialogue";
      reading.append(narrationEl, dialogueEl);

      const actionButtons = [];
      let narrationText = "";
      let dialogueText = "";

      if (step.kind === "chest") {
        const enc = activeRun.encounters.get(step.encounter_id);
        narrationText = pickLocalizedText(enc.narration, effectiveLang);
        if (activeRun.appraised) {
          const cluePool = step.chest_kind === "mimic" ? enc.appraisal.mimic_clue : enc.appraisal.treasure_clue;
          dialogueText = pickLocalizedLine(cluePool, effectiveLang, flavorRng);
          actionButtons.push(
            makeButton(l10n("dungeonOpen2", "それでも開ける"), () => submitAction("open")),
            makeButton(l10n("dungeonSkip", "素通りする"), () => submitAction("skip")),
          );
        } else {
          dialogueText = pickLocalizedLine(enc.intro_fallback, effectiveLang, flavorRng);
          actionButtons.push(makeButton(l10n("dungeonOpen", "開ける"), () => submitAction("open")));
          if (activeRun.gold >= currentCatalog.appraisal_cost) {
            actionButtons.push(makeButton(
              `${l10n("dungeonCheck", "鑑定")} ${currentCatalog.appraisal_cost}G`,
              () => submitAction("appraise"),
            ));
          } else {
            actionButtons.push(makeButton(l10n("dungeonSkip", "素通りする"), () => submitAction("skip")));
          }
        }
      } else if (step.kind === "encounter" || step.kind === "fixed_event") {
        const source = step.kind === "encounter"
          ? activeRun.encounters.get(step.encounter_id)
          : currentCatalog.fixed_events[step.event_id];
        narrationText = fillSlots(pickLocalizedText(source.narration, effectiveLang), currentCatalog.slots, flavorRng);
        const introPool = step.kind === "fixed_event" && save.total_runs >= 1 && source.revisit_fallback
          ? source.revisit_fallback
          : source.intro_fallback;
        dialogueText = fillSlots(pickLocalizedLine(introPool, effectiveLang, flavorRng), currentCatalog.slots, flavorRng);
        const choices = visibleChoices(source.choices, activeRun.owned_spells);
        for (const ch of choices) {
          actionButtons.push(makeButton(pickLocalizedText(ch.label, effectiveLang), () => submitAction(ch.id)));
        }
      } else if (step.kind === "landmark") {
        const landmark = currentCatalog.landmarks[step.landmark_id];
        const guard = landmark.guardian_encounter || null;
        const isFirst = !activeRun.completed_landmarks.has(step.landmark_id);
        if (isFirst && guard) {
          if (activeRun.guardian_attempts > 0) {
            showEmoji(guard.ineffective_action.emoji);
            narrationText = pickLocalizedText(guard.ineffective_action.narration, effectiveLang);
            const fbPool = activeRun.guardian_attempts >= guard.max_ineffective_attempts
              ? guard.ineffective_action.hint_fallback
              : guard.ineffective_action.fallback;
            dialogueText = pickLocalizedLine(fbPool, effectiveLang, flavorRng);
          } else {
            narrationText = pickLocalizedText(landmark.narration, effectiveLang);
            dialogueText = pickLocalizedLine(guard.intro_fallback, effectiveLang, flavorRng);
          }
          if (activeRun.guardian_attempts < guard.max_ineffective_attempts) {
            actionButtons.push(makeButton(
              pickLocalizedText(guard.ineffective_action.label, effectiveLang),
              () => submitAction(guard.ineffective_action.id),
            ));
          }
          actionButtons.push(makeButton(
            pickLocalizedText(guard.peaceful_action.label, effectiveLang),
            () => submitAction(guard.peaceful_action.id),
          ));
        } else {
          narrationText = pickLocalizedText(landmark.narration, effectiveLang);
          dialogueText = step.name;
          actionButtons.push(makeButton(
            pickLocalizedText(landmark.choice_label, effectiveLang),
            () => submitAction("complete"),
          ));
        }
      } else if (step.kind === "quiz") {
        const quizDef = currentCatalog.quiz_events[step.event_id];
        narrationText = pickLocalizedText(quizDef.narration, effectiveLang);
        const introLine = pickLocalizedLine(quizDef.intro_fallback, effectiveLang, flavorRng);
        dialogueText = activeRun.quiz?.question ? `${introLine}\n${activeRun.quiz.question}` : introLine;
        for (const qChoice of activeRun.quiz?.choices || []) {
          actionButtons.push(makeButton(qChoice.label, () => submitAction(qChoice.id)));
        }
      } else if (step.kind === "elite") {
        const enemy = activeRun.elites.get(step.enemy_id);
        const effLv = computeLevel(activeRun.exp).level;
        const alreadyDefeated = activeRun.defeated_enemies.has(enemy.id);
        showEmoji(enemy.emotion?.intro || null);
        narrationText = `${l10n("dungeonElite", "＊ 強敵出現 ＊")}\n${enemy.name}`;
        const introPool = effLv < (enemy.required_level | 0) && enemy.underlevel_fallback
          ? enemy.underlevel_fallback
          : alreadyDefeated && enemy.reencounter_fallback
            ? enemy.reencounter_fallback
            : enemy.intro_fallback;
        dialogueText = pickLocalizedLine(introPool, effectiveLang, flavorRng);
        // A game fact, not her words: keep it out of the typed line.
        const reqLvEl = document.createElement("div");
        reqLvEl.className = "mpu-grimoire-dungeon-reqlv";
        reqLvEl.textContent = `${l10n("dungeonReqLv", "討伐必要")} Lv.${enemy.required_level}`;
        reading.append(reqLvEl);
        actionButtons.push(
          makeButton(l10n("dungeonFight", "戦う"), () => submitAction("fight")),
          makeButton(l10n("dungeonAvoid", "回避する"), () => submitAction("avoid")),
        );
      } else {
        const empty = currentCatalog.empty_room;
        narrationText = pickLocalizedText(empty.narration, effectiveLang);
        const pool = save.total_runs >= 3 ? empty.revisit_fallback : empty.intro_fallback;
        dialogueText = pickLocalizedLine(pool, effectiveLang, flavorRng);
        actionButtons.push(makeButton(
          pickLocalizedText(empty.choice_label, effectiveLang),
          () => submitAction("proceed"),
        ));
      }

      narrationEl.textContent = narrationText;
      const choicesRow = makeRow("mpu-grimoire-dungeon-actions", ...actionButtons);
      const footer = makeRow(
        "mpu-grimoire-footer mpu-grimoire-dungeon-footer",
        makeButton(l10n("dungeonLeave", "帰る"), () => retreatAndSettle()),
      );
      menuHost.append(bar, reading, choicesRow, footer);
      typeDialogue(dialogueEl, dialogueText);
      startSleepWatcher();
      focusFirstButton();
    }

    function submitAction(action) {
      if (actionLocked || !activeRun) return;
      if (checkMidRunSleep()) return;
      actionLocked = true;
      const result = applyRunAction(activeRun, action);
      if (!result.ok) {
        actionLocked = false;
        return;
      }
      if (result.subStep) {
        renderCurrentNode();
        return;
      }
      const step = result.step;
      const encounterId = step.kind === "chest" || step.kind === "encounter"
        ? step.encounter_id
        : step.kind === "fixed_event" || step.kind === "quiz"
          ? step.event_id
          : step.kind === "landmark"
            ? step.landmark_id
            : step.kind === "elite"
              ? step.enemy_id
              : "empty_room";
      const viewMeta = {
        stepIndex: activeRun.index,
        planLength: activeRun.plan.length,
        goldAfter: activeRun.gold,
        clearKeyName: activeRun.region.clear_key_name,
        run_id: activeRun.run_id || "",
        run_token: activeRun.run_token || null,
        llm_enabled: !!activeRun.llm_enabled,
        stepIndexInLog: activeRun.steps_log.length - 1,
        stepsLogSnapshot: activeRun.steps_log.map((entry) => ({ node_id: entry.node_id, action: entry.action })),
        encounterId,
      };
      // Settle immediately upon terminal resolution (landmark clear, trap warp, or elite rescue) so switching
      // to chat or navigating away before clicking "結果へ" never drops rewards, keys, or prior defeats.
      let settledSummary = null;
      if (activeRun.teleported || activeRun.rescued || activeRun.completed) {
        const endReason = activeRun.teleported ? "trap" : activeRun.rescued ? "rescued" : "complete";
        settledSummary = settleActiveRun(endReason);
        if (settledSummary) viewMeta.goldAfter = settledSummary.gold;
      }
      renderStepResult(result, viewMeta, settledSummary);
    }

    function renderStepResult(result, viewMeta, settledSummary = null) {
      if (checkMidRunSleep()) return;
      cancelPendingAsync();
      cancelOwnedTypewriter();
      actionLocked = false;
      screen = "result";
      menuHost.replaceChildren();

      const { step, outcome, record } = result;
      showEmoji(outcome.emoji);

      const bar = document.createElement("div");
      bar.className = "mpu-grimoire-dungeon-bar";
      const left = document.createElement("span");
      left.textContent = `B${step.floor}F · ${viewMeta.stepIndex}/${viewMeta.planLength}`;
      const right = document.createElement("span");
      right.textContent = `${viewMeta.goldAfter}G`;
      bar.append(left, right);

      const reading = document.createElement("div");
      reading.className = "mpu-grimoire-dungeon-reading";
      const narrationEl = document.createElement("div");
      narrationEl.className = "mpu-grimoire-dungeon-narration";
      narrationEl.textContent = fillSlots(
        pickLocalizedText(outcome.narration, effectiveLang),
        currentCatalog.slots,
        flavorRng,
      );

      const dialogueEl = document.createElement("div");
      dialogueEl.className = "mpu-grimoire-dungeon-dialogue";
      const pool = record.duplicate_spell && outcome.duplicate_fallback
        ? outcome.duplicate_fallback
        : outcome.fallback;
      const line = fillSlots(pickLocalizedLine(pool, effectiveLang, flavorRng), currentCatalog.slots, flavorRng);

      const deltaParts = [];
      if (record.gold_change !== 0) deltaParts.push(`G ${formatSigned(record.gold_change)}`);
      if (record.exp_change !== 0) deltaParts.push(`EXP ${formatSigned(record.exp_change)}`);
      if (record.mimic_bite) deltaParts.push(`${l10n("dungeonMimics", "ミミック")} +1`);
      if (record.dropped_spell) {
        const spell = currentCatalog.folk_spells.find((s) => s.id === record.dropped_spell);
        if (spell) deltaParts.push(`✦ ${spell.name}`);
      }
      if (record.granted_key) {
        const keyName = viewMeta.clearKeyName || record.granted_key;
        deltaParts.push(`🗝 ${keyName}`);
      }

      reading.append(narrationEl, dialogueEl);
      if (deltaParts.length) {
        const deltaEl = document.createElement("div");
        deltaEl.className = "mpu-grimoire-dungeon-delta";
        deltaEl.textContent = deltaParts.join(" · ");
        reading.append(deltaEl);
      }
      if (step.kind === "elite" && record.action === "fight" && !record.rescued && !settledSummary) {
        const saveHint = document.createElement("div");
        saveHint.className = "mpu-grimoire-dungeon-note";
        saveHint.textContent = l10n("dungeonHint", "帰るか、最後まで進むと記録されるよ。");
        reading.append(saveHint);
      }

      const isEnding = !!settledSummary;
      const footerButtons = [
        makeButton(
          isEnding ? l10n("dungeonResult", "結果へ") : l10n("next", "次へ"),
          () => {
            if (checkMidRunSleep()) return;
            actionLocked = true;
            if (isEnding) {
              renderSettlement(settledSummary);
            } else {
              renderCurrentNode();
            }
          },
        ),
      ];
      if (!isEnding) {
        footerButtons.push(makeButton(l10n("dungeonLeave", "帰る"), () => retreatAndSettle()));
      }
      const footer = makeRow("mpu-grimoire-footer mpu-grimoire-dungeon-footer", ...footerButtons);
      menuHost.append(bar, reading, footer);
      startSleepWatcher();
      focusFirstButton();

      const canNarrate = !!viewMeta.run_token
        && !!viewMeta.llm_enabled
        && typeof rootScope.mpuFetch === "function"
        && !!rootScope.mpuRestUrl
        && step.kind !== "landmark"
        && step.kind !== "empty_room"
        && !(step.kind === "elite" && record.outcome_id !== "first_victory" && record.outcome_id !== "victory" && record.outcome_id !== "rescued")
        && !(step.kind === "chest" && record.action === "skip");

      if (!canNarrate) {
        typeDialogue(dialogueEl, line);
        return;
      }

      dialogueEl.textContent = "……";
      menuHost.setAttribute("aria-busy", "true");
      const narrateGen = asyncGeneration;
      const reqId = `mpu-grimoire-dungeon-narrate-${narrateGen}`;
      pendingRequestId = reqId;

      rootScope.mpuFetch(`${rootScope.mpuRestUrl}grimoire/narrate`, {
        method: "POST",
        cache: "no-store",
        timeout: 8500,
        retries: 0,
        requestId: reqId,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          run_token: viewMeta.run_token,
          step_index: viewMeta.stepIndexInLog,
          steps_log: viewMeta.stepsLogSnapshot,
          node_id: record.node_id,
          encounter_id: viewMeta.encounterId,
          outcome_id: record.outcome_id,
        }),
      }).catch(() => null).then((response) => {
        if (narrateGen !== asyncGeneration || screen !== "result" || !menuHost || !rootScope.mpuMenuModeActive || isSleeping()) {
          return;
        }
        pendingRequestId = null;
        menuHost.removeAttribute("aria-busy");
        const spoken = response && typeof response.line === "string" ? response.line.trim() : "";
        if (spoken) {
          typeDialogue(dialogueEl, spoken);
          return;
        }
        const stopReasons = new Set(["daily_run_quota", "site_daily_cap", "llm_disabled"]);
        if (response && stopReasons.has(response.reason) && activeRun && activeRun.run_id === viewMeta.run_id) {
          activeRun.llm_enabled = false;
        }
        typeDialogue(dialogueEl, line);
      });
    }

    function retreatAndSettle() {
      if (actionLocked || !activeRun) return;
      actionLocked = true;
      const summary = settleActiveRun("retreat");
      if (summary && summary.has_activity) renderSettlement(summary);
      else renderEntrance();
    }

    function renderSettlement(summary) {
      cancelPendingAsync();
      stopSleepWatcher();
      cancelOwnedTypewriter();
      actionLocked = false;
      activeSettlementView = null;
      screen = "settlement";
      menuHost.replaceChildren();

      const bar = document.createElement("div");
      bar.className = "mpu-grimoire-dungeon-bar";
      bar.textContent = summary.status === "completed"
        ? l10n("dungeonClear", "探索完了")
        : summary.status === "teleported"
          ? l10n("dungeonWarp", "玄関へ転移")
          : summary.status === "rescued"
            ? l10n("dungeonRescue", "救援帰還")
            : l10n("dungeonBack", "帰還");

      const reading = document.createElement("div");
      reading.className = "mpu-grimoire-dungeon-reading mpu-grimoire-dungeon-status";
      const summaryEl = document.createElement("div");
      const lines = [
        `${summary.region_name} · B${summary.floor_reached}F`,
        `${l10n("dungeonGold", "所持金")} ${summary.gold}G (${formatSigned(summary.gold_delta)}G)`,
        `EXP ${formatSigned(summary.exp_delta)} · Lv.${summary.level}${summary.leveled_up ? " UP!" : ""}`,
      ];
      const defeatedIds = Object.keys(summary.defeated_enemies || {});
      if (defeatedIds.length) {
        const eliteNames = defeatedIds
          .map((id) => (currentCatalog.elite_enemies || []).find((e) => e.id === id)?.name || id)
          .join("、");
        lines.push(`⚔ ${eliteNames}`);
      }
      if (summary.found_spells.length) {
        const names = summary.found_spells
          .map((id) => currentCatalog.folk_spells.find((s) => s.id === id)?.name || id)
          .join("、");
        lines.push(`✦ ${names}`);
      }
      if (summary.granted_keys.length) {
        lines.push(`🗝 ${summary.clear_key_name || summary.granted_keys[0]}`);
      }
      summaryEl.textContent = lines.join("\n");
      reading.append(summaryEl);

      // Phase 5B: Speak newly unlocked title award line once on settlement and ACK immediately.
      const awardEl = document.createElement("div");
      awardEl.className = "mpu-grimoire-dungeon-award";
      const bufferedAward = summary.run_id ? runSettlementAwards.get(summary.run_id) : null;
      if (bufferedAward && !isSleeping()) {
        runSettlementAwards.delete(summary.run_id);
        presentSettlementAward(awardEl, bufferedAward);
        reading.append(awardEl);
      } else if (summary.official && summary.run_id && !isSleeping()) {
        awardEl.hidden = true;
        reading.append(awardEl);
        activeSettlementView = { runId: summary.run_id, awardEl };
      }

      const footer = makeRow(
        "mpu-grimoire-footer mpu-grimoire-dungeon-footer",
        makeButton(l10n("timerAgain", "もう一度"), () => startRegion(summary.region_id)),
        makeButton(l10n("back", "戻る"), () => renderEntrance()),
      );
      menuHost.append(bar, reading, footer);
      focusFirstButton();
    }

    function mount(hostElement, api) {
      cleanup("remount");
      menuHost = hostElement;
      hostApi = api;
      const gen = ++asyncGeneration;
      const charGen = rootScope.mpuCharacterGeneration || 0;
      const cached = catalogCache.get(charGen);

      const finishMount = async (entry) => {
        if (gen !== asyncGeneration || !menuHost || !rootScope.mpuMenuModeActive) return;
        if (isSleeping()) {
          hostApi.exitToHome();
          return;
        }
        if (!entry.available || !entry.catalog) {
          renderUnavailable();
          return;
        }
        currentCatalog = entry.catalog;
        effectiveLang = entry.lang || "ja";
        if (isAdminMode()) {
          await flushPendingSettlements(currentCatalog);
          await fetchOfficialState(currentCatalog);
          if (gen !== asyncGeneration || !menuHost || !rootScope.mpuMenuModeActive) return;
          if (isSleeping()) {
            hostApi.exitToHome();
            return;
          }
        }
        renderEntrance();
      };

      if (cached) {
        if (!isAdminMode()) {
          if (!cached.available || !cached.catalog) {
            renderUnavailable();
            return;
          }
          currentCatalog = cached.catalog;
          effectiveLang = cached.lang || "ja";
          renderEntrance();
          return;
        }
        screen = "loading";
        menuHost.replaceChildren();
        const loadingEl = document.createElement("div");
        loadingEl.className = "mpu-grimoire-dungeon-reading";
        loadingEl.textContent = "……";
        menuHost.append(loadingEl);
        menuHost.setAttribute("aria-busy", "true");
        finishMount(cached);
        return;
      }

      screen = "loading";
      menuHost.replaceChildren();
      const reading = document.createElement("div");
      reading.className = "mpu-grimoire-dungeon-reading";
      reading.textContent = "……";
      const footer = makeRow(
        "mpu-grimoire-footer mpu-grimoire-dungeon-footer",
        makeButton(l10n("back", "戻る"), () => hostApi.exitToHome()),
      );
      menuHost.append(reading, footer);
      menuHost.setAttribute("aria-busy", "true");

      const curNum = currentUkagakaNum();
      const reqId = `mpu-grimoire-dungeon-catalog-${gen}`;
      pendingRequestId = reqId;
      const url = `${rootScope.mpuRestUrl}grimoire/dungeon/catalog?cur_num=${encodeURIComponent(curNum)}`;
      rootScope.mpuFetch(url, {
        method: "GET",
        cache: "no-store",
        timeout: 5000,
        retries: 0,
        requestId: reqId,
      }).catch(() => null).then((response) => {
        if (gen !== asyncGeneration || !menuHost || !rootScope.mpuMenuModeActive) return;
        pendingRequestId = null;
        menuHost.removeAttribute("aria-busy");
        const entry = {
          available: !!response?.available && !!response?.catalog,
          catalog: response?.catalog || null,
          lang: response?.effective_language || "ja",
        };
        if (response) catalogCache.set(charGen, entry);
        finishMount(entry);
      });
    }

    function handleBack() {
      if (actionLocked) return true;
      if (screen === "node" || screen === "result") {
        if (activeRun) retreatAndSettle();
        else renderEntrance();
        return true;
      }
      if (screen === "sleeping") {
        actionLocked = true;
        settleActiveRun("sleep");
        hostApi?.exitToHome();
        return true;
      }
      if (screen === "starting" || screen === "status" || screen === "settlement") {
        renderEntrance();
        return true;
      }
      hostApi?.exitToHome();
      return true;
    }

    // Single unified exit cleanup path (Spec §2.3): never leaves stale timers, typewriters, or active runs.
    function cleanup() {
      cancelPendingAsync();
      stopSleepWatcher();
      cancelOwnedTypewriter();
      actionLocked = false;
      activeSettlementView = null;
      activeRun = null;
      screen = null;
    }

    function init(hash) {
      siteHash = hash || "";
    }

    function getDebugState() {
      return {
        screen,
        siteHash,
        activeRun: activeRun ? summarizeSession(activeRun) : null,
        officialMode: isAdminMode(),
        adminUserId: getAdminUserId(),
        officialRun: !!activeRun?.official,
        pendingCount: currentCatalog ? readPendingQueue(currentCatalog.personality).length : 0,
        runTokenActive: !!activeRun?.run_token,
        llmEnabled: !!activeRun?.llm_enabled,
        lastSummary,
        storageUnavailable,
        sleepWatchActive: sleepWatchTimer !== null,
      };
    }

    return {
      init,
      mount,
      handleBack,
      cleanup,
      getDebugState,
      canAnnounceTitles: isAdminMode,
      fetchPendingTitleAnnouncement,
      ackTitleAnnouncements,
      // Exported deterministic engine functions for cross-language verification & Phase 4B/5A reuse.
      createMulberry32,
      weightedPick,
      rollRange,
      computeLevel,
      visibleChoices,
      generatePlan,
      createRunSession,
      applyRunAction,
      summarizeSession,
      replayRun,
      fillSlots,
      mergeSaveWithLedger,
      isPermanentProgressErrorCode,
    };
  }

  const dungeon = createDungeonController();
  if (typeof module !== "undefined" && module.exports) {
    module.exports = dungeon;
  } else {
    rootScope.mpuSecretDungeon = dungeon;
  }
})(typeof window !== "undefined" ? window : globalThis);
