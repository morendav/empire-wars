// Tactical Single-Player AI Opponent with Difficulty Tiers & Playstyles (CRIT-001, CRIT-022)
import {
  TERRAIN_TYPES,
  UNIT_TYPES,
  BUILDING_TYPES,
  AI_DIFFICULTIES,
  AI_PLAYSTYLES
} from './constants.js?v=20261227p';
import {
  getUnitAt,
  getBuildingAt,
  getTileCharges,
  getReachableTiles,
  buildPath,
  moveUnit,
  waitUnit,
  getAttackTargets,
  previewCombat,
  executeCombat,
  getVillagerHarvestOption,
  startVillagerHarvest,
  getBuildableByVillager,
  startVillagerBuild,
  getBuildingRepairCost,
  getRepairableBuildingForVillager,
  startVillagerRepair,
  canPlaceWallAt,
  placeWall,
  convertWallToGate,
  spawnUnit,
  getDonkeySpawnStatus,
  startDonkeySpawn,
  executeMarketTrade,
  getMarketRates,
  activateCommanderPower,
  canAfford,
  getEffectiveCost,
  getPopulationStatus,
  isMandatorySacrificeActive,
  sacrificeUnit
} from './engine.js?v=20261227p';

function getAiProfile(state) {
  const diff = AI_DIFFICULTIES[state.aiDifficulty || 'veteran'] || AI_DIFFICULTIES.veteran;
  const style = AI_PLAYSTYLES[state.aiPlaystyle || 'balanced'] || AI_PLAYSTYLES.balanced;
  return { diff, style: style.id };
}

function pickAiSacrificeUnit(state, team) {
  const myUnits = state.units.filter(u => u.team === team);
  if (myUnits.length === 0) return null;
  const villagerCount = myUnits.filter(u => u.type === 'villager').length;

  const scored = myUnits.map(u => {
    const def = UNIT_TYPES[u.type];
    const baseCost = (def.cost.meat || 0) + (def.cost.coin || 0) * 1.3;
    let keepScore = baseCost * 10 + u.hp * 2 + (u.cargo ? u.cargo.length * 40 : 0);
    if (u.type === 'villager' && villagerCount <= 2) keepScore += 45;
    if (u.type === 'villager') {
      const bHere = getBuildingAt(state, u.x, u.y);
      if (bHere && (bHere.underConstruction || bHere.underRepair)) keepScore += 80;
    }
    return { u, keepScore };
  });

  scored.sort((a, b) => a.keepScore - b.keepScore);
  return scored[0].u;
}

/**
 * Defensive AI helper: places 1 protective Stone Wall (and converts a center segment to a Gate)
 * along a forward perimeter ring ~3 tiles toward map center from AI's HQ when surplus resources allow.
 */
function maybeFortifyPerimeter(state, team) {
  const r = state.players[team].resources;
  if (r.wood < 5 || r.coin < 4) return;
  const myHq = state.buildings.find(b => b.team === team && b.type === 'hq');
  if (!myHq) return;

  const myWalls = state.buildings.filter(b => b.team === team && (b.type === 'wall' || b.type === 'gate'));
  const maxWalls = state.size >= 20 ? 5 : 3;
  if (myWalls.length >= maxWalls) return;

  const mid = Math.floor(state.size / 2);
  const dirX = mid >= myHq.x ? 1 : -1;
  const dirY = mid >= myHq.y ? 1 : -1;

  // Candidate choke tiles 3 squares forward from HQ without blocking HQ adjacent exit lanes
  const candidates = [
    { x: myHq.x + dirX * 3, y: myHq.y + dirY * 1, makeGate: true },
    { x: myHq.x + dirX * 3, y: myHq.y, makeGate: false },
    { x: myHq.x + dirX * 3, y: myHq.y + dirY * 2, makeGate: false },
    { x: myHq.x + dirX * 1, y: myHq.y + dirY * 3, makeGate: true },
    { x: myHq.x, y: myHq.y + dirY * 3, makeGate: false }
  ];

  for (const cand of candidates) {
    if (canPlaceWallAt(state, team, cand.x, cand.y)) {
      const placed = placeWall(state, team, cand.x, cand.y);
      if (placed.ok && cand.makeGate) {
        convertWallToGate(state, team, cand.x, cand.y);
      }
      break;
    }
  }
}

/**
 * Executes the AI turn step-by-step and returns an array of animation events
 * (moves, combatResults, powerActivation, sacrifices) so the UI can play visible AI actions smoothly.
 */
export function runAiTurn(state) {
  const team = state.activeTeam;
  const aiPlayer = state.players[team];
  const enemyTeam = team === 1 ? 2 : 1;
  const events = [];
  const { diff, style } = getAiProfile(state);

  if (state.winner) return events;

  // 0. Mandatory Start-of-Turn Sacrifice if AI failed to resolve 1-turn over-cap grace (DEC-020)
  while (isMandatorySacrificeActive(state, team) && !state.winner) {
    const victim = pickAiSacrificeUnit(state, team);
    if (!victim) break;
    const res = sacrificeUnit(state, team, victim.id);
    if (!res.ok) break;
    events.push({
      kind: 'sacrifice',
      unitId: victim.id,
      unitType: victim.type,
      x: victim.x,
      y: victim.y,
      team
    });
  }

  if (state.winner) return events;

  // 1. Greeks / Vikings pre-turn Commander Power activation (scaled by AI difficulty & playstyle)
  if (aiPlayer.powerCooldown === 0 && state.day >= diff.powerMinDay) {
    const totalRes = aiPlayer.resources.meat + aiPlayer.resources.wood + aiPlayer.resources.coin;
    const myMelee = state.units.filter(
      u => u.team === team && !UNIT_TYPES[u.type].ranged && u.type !== 'villager' && !UNIT_TYPES[u.type].automated
    );
    const greekResThreshold = style === 'defensive' ? 6 : 7;
    const vikingMeleeThreshold = style === 'aggressive' ? 1 : 2;
    if (aiPlayer.faction === 'greeks' && totalRes >= greekResThreshold) {
      const res = activateCommanderPower(state, team);
      if (res.ok) events.push({ kind: 'power', ...res });
    } else if (aiPlayer.faction === 'vikings' && myMelee.length >= vikingMeleeThreshold) {
      const res = activateCommanderPower(state, team);
      if (res.ok) events.push({ kind: 'power', ...res });
    }
  }

  // 2. Smart Market Balancing (trade passes governed by difficulty)
  const surplusTrigger = diff.id === 'emperor' ? 5 : 6;
  for (let i = 0; i < diff.tradePasses; i++) {
    const r = aiPlayer.resources;
    const rates = getMarketRates(state, team);
    if (r.meat >= surplusTrigger && r.coin <= 2 && r.meat >= rates.sell_meat.giveAmt) {
      executeMarketTrade(state, team, 'sell_meat');
    } else if (r.wood >= surplusTrigger && r.coin <= 2 && r.wood >= rates.sell_wood.giveAmt) {
      executeMarketTrade(state, team, 'sell_wood');
    } else if (r.coin >= surplusTrigger && r.wood <= 1 && r.coin >= rates.buy_wood.giveAmt) {
      executeMarketTrade(state, team, 'buy_wood');
    } else if (r.coin >= surplusTrigger && r.meat <= 1 && r.coin >= rates.buy_meat.giveAmt) {
      executeMarketTrade(state, team, 'buy_meat');
    } else {
      break;
    }
  }

  // 2b. Defensive AI fortifies forward perimeter with Stone Walls / Gate when surplus allows
  if (style === 'defensive') {
    maybeFortifyPerimeter(state, team);
  }

  // 3. Fire AI Guard Towers at best target in range
  const myTowers = state.buildings.filter(b => b.team === team && b.type === 'tower' && !b.underConstruction);
  for (const tower of myTowers) {
    if (state.winner) break;
    const targets = getAttackTargets(state, tower.id, true);
    if (targets.length > 0) {
      const best = pickBestAttackTarget(state, tower.id, targets, true, diff, style);
      if (best) {
        const res = executeCombat(state, tower.id, best.x, best.y, true);
        if (res.ok) events.push({ kind: 'combat', combatResult: res.combatResult });
      }
    }
  }

  // 4. Act with all AI units (Combat units first, then Villagers, then Egyptians reset if available!)
  const actPass = () => {
    const combatUnits = state.units.filter(
      u => u.team === team && u.type !== 'villager' && !UNIT_TYPES[u.type]?.automated && !u.acted
    );
    for (const unit of combatUnits) {
      if (state.winner || unit.acted) continue;
      handleAiMilitaryUnit(state, unit, enemyTeam, events, diff, style);
    }

    const villagers = state.units.filter(u => u.team === team && u.type === 'villager' && !u.acted);
    for (const v of villagers) {
      if (state.winner || v.acted) continue;
      handleAiVillager(state, v, events, style);
    }
  };

  actPass();

  // Egyptians Commander Power: reset after acting to take a huge double turn!
  if (!state.winner && aiPlayer.faction === 'egyptians' && aiPlayer.powerCooldown === 0 && state.day >= diff.powerMinDay) {
    const res = activateCommanderPower(state, team);
    if (res.ok) {
      events.push({ kind: 'power', ...res });
      actPass();
    }
  }

  // 5. Spawn new units from unoccupied AI production buildings (respecting Pop Cap, Difficulty & Playstyle)
  if (!state.winner) {
    spawnAiUnits(state, team, diff, style);
  }

  return events;
}

function pickBestAttackTarget(state, attackerId, targets, isTower, diff, style) {
  let best = null;
  let bestScore = -Infinity;
  const focusMult = diff.focusFireWeight || 1.0;

  for (const t of targets) {
    const prev = previewCombat(state, attackerId, t.x, t.y, isTower);
    if (!prev) continue;
    let score = prev.damage * 10 - prev.counterDamage * (style === 'aggressive' ? 2.5 : 4.2);
    if (prev.defenderDestroyed) score += Math.round(48 * focusMult);
    if (!prev.isBuilding && prev.defenderEndHp > 0) {
      score += (10 - prev.defenderEndHp) * 2.5 * focusMult;
    }
    if (prev.isBuilding && prev.defenderType === 'hq') score += 85;
    if (prev.isBuilding && prev.defenderType === 'house') score += 22;
    if (!prev.isBuilding && prev.defenderType === 'catapult') score += 28;
    if (!prev.isBuilding && prev.defenderType === 'donkey') score += 55;
    if (style === 'aggressive' && !prev.isBuilding && prev.defenderType === 'villager') {
      score += 32;
    }
    if (score > bestScore) {
      bestScore = score;
      best = t;
    }
  }
  return best;
}

function handleAiMilitaryUnit(state, unit, enemyTeam, events, diff, style) {
  const uDef = UNIT_TYPES[unit.type];

  // Ranged unit (Archer / Catapult): check if an enemy is ALREADY in range before moving!
  if (uDef.ranged) {
    const immediateTargets = getAttackTargets(state, unit.id, false);
    if (immediateTargets.length > 0) {
      const best = pickBestAttackTarget(state, unit.id, immediateTargets, false, diff, style);
      if (best) {
        const res = executeCombat(state, unit.id, best.x, best.y, false);
        if (res.ok) events.push({ kind: 'combat', combatResult: res.combatResult });
        return;
      }
    }
  }

  const { parent, stoppable } = getReachableTiles(state, unit.id);
  const myHq = state.buildings.find(b => b.team === unit.team && b.type === 'hq') || { x: unit.x, y: unit.y };
  const enemyHq = state.buildings.find(b => b.team === enemyTeam && b.type === 'hq');
  const enemyUnits = state.units.filter(u => u.team === enemyTeam);
  const enemyBuildings = state.buildings.filter(b => b.team === enemyTeam);
  const myCombatCount = state.units.filter(u => u.team === unit.team && u.type !== 'villager').length;

  // Pick goal point based on AI Playstyle (Aggressive hunts Villagers/HQ; Defensive guards perimeter until army >= 5 or threats near base)
  let goal = enemyHq || { x: 2, y: 13 };
  let minGoalDist = Infinity;

  if (style === 'defensive' && myCombatCount < 5 && uDef.unitClass !== 'siege') {
    // Intercept enemies encroaching within half-map distance of AI HQ; otherwise hold forward guard post near AI buildings
    let nearestIntruder = null;
    let intruderDist = Infinity;
    const alertRadius = Math.max(8, Math.floor(state.size * 0.52));
    for (const eu of enemyUnits) {
      const dHq = Math.abs(eu.x - myHq.x) + Math.abs(eu.y - myHq.y);
      if (dHq <= alertRadius && dHq < intruderDist) {
        intruderDist = dHq;
        nearestIntruder = eu;
      }
    }
    if (nearestIntruder) {
      goal = nearestIntruder;
    } else {
      const mid = Math.floor(state.size / 2);
      goal = {
        x: Math.round(myHq.x + (mid - myHq.x) * 0.42),
        y: Math.round(myHq.y + (mid - myHq.y) * 0.42)
      };
    }
  } else {
    for (const eu of enemyUnits) {
      let d = Math.abs(eu.x - unit.x) + Math.abs(eu.y - unit.y);
      if (style === 'aggressive' && eu.type === 'villager') {
        d -= 3; // Raiders prioritize hunting exposed Villagers
      }
      if (d < minGoalDist) {
        minGoalDist = d;
        goal = eu;
      }
    }
    if (uDef.unitClass === 'siege' && enemyBuildings.length > 0) {
      for (const eb of enemyBuildings) {
        const d = Math.abs(eb.x - unit.x) + Math.abs(eb.y - unit.y);
        if (d < minGoalDist) {
          minGoalDist = d;
          goal = eb;
        }
      }
    }
  }

  const distWeight = style === 'aggressive' ? 5.2 : style === 'defensive' ? 3.5 : 4.0;
  const coverWeight = style === 'defensive' ? 2.8 : style === 'aggressive' ? 1.0 : 1.6;

  let bestDest = { x: unit.x, y: unit.y };
  let bestTileScore = -Infinity;

  for (const key of stoppable) {
    const [tx, ty] = key.split(',').map(Number);
    const occ = getUnitAt(state, tx, ty);
    if (occ && occ.id !== unit.id) continue;

    let score = -(Math.abs(tx - goal.x) + Math.abs(ty - goal.y)) * distWeight;
    score += TERRAIN_TYPES[state.grid[ty][tx]].stars * coverWeight;

    if (!uDef.ranged) {
      for (const [dx, dy] of [[0, -1], [1, 0], [0, 1], [-1, 0]]) {
        const ax = tx + dx, ay = ty + dy;
        const eu = getUnitAt(state, ax, ay);
        const eb = getBuildingAt(state, ax, ay);
        if (eu && eu.team === enemyTeam) {
          score += 62 + (10 - eu.hp) * 2.5 * (diff.focusFireWeight || 1);
          if (style === 'aggressive' && eu.type === 'villager') score += 25;
        } else if (eb && eb.team === enemyTeam) {
          score += eb.type === 'hq' ? 92 : uDef.unitClass === 'siege' ? 68 : 25;
        }
      }
    } else {
      const dGoal = Math.abs(tx - goal.x) + Math.abs(ty - goal.y);
      if (dGoal >= uDef.minRange && dGoal <= uDef.maxRange) score += 24;
    }

    const bHere = getBuildingAt(state, tx, ty);
    if (bHere && bHere.team === unit.team && BUILDING_TYPES[bHere.type].spawns.length > 0 && unit.hp >= 8) {
      score -= 12;
    } else if (!bHere && unit.hp <= 6) {
      for (const [dx, dy] of [[0, -1], [1, 0], [0, 1], [-1, 0]]) {
        const nb = getBuildingAt(state, tx + dx, ty + dy);
        if (nb && nb.team === unit.team && !nb.underConstruction && (BUILDING_TYPES[nb.type]?.adjacentHeals || 0) > 0) {
          score += 8;
          break;
        }
      }
    }

    if (score > bestTileScore) {
      bestTileScore = score;
      bestDest = { x: tx, y: ty };
    }
  }

  if (bestDest.x !== unit.x || bestDest.y !== unit.y) {
    const path = buildPath(parent, bestDest.x, bestDest.y);
    const mv = moveUnit(state, unit.id, bestDest.x, bestDest.y);
    if (mv.ok && path.length > 1) {
      events.push({ kind: 'move', unitId: unit.id, team: unit.team, path: mv.path || path });
    }
  }

  if (!unit.acted && !uDef.ranged) {
    const targets = getAttackTargets(state, unit.id, false);
    if (targets.length > 0) {
      const best = pickBestAttackTarget(state, unit.id, targets, false, diff, style);
      if (best) {
        const res = executeCombat(state, unit.id, best.x, best.y, false);
        if (res.ok) {
          events.push({ kind: 'combat', combatResult: res.combatResult });
          return;
        }
      }
    }
    waitUnit(state, unit.id);
  }
}

function handleAiVillager(state, villager, events, style) {
  const team = villager.team;
  const myBuildings = state.buildings.filter(b => b.team === team);
  const hasBarracks = myBuildings.some(b => b.type === 'barracks');
  const hasStables = myBuildings.some(b => b.type === 'stables');
  const hasWorkshop = myBuildings.some(b => b.type === 'workshop');
  const towerCount = myBuildings.filter(b => b.type === 'tower').length;

  const pop = getPopulationStatus(state, team);
  const pendingPopBonus = myBuildings
    .filter(b => b.underConstruction)
    .reduce((sum, b) => sum + (BUILDING_TYPES[b.type]?.popBonus || 0), 0);
  const needsHousingUrgently = pop.overCap || pop.current + 1 >= pop.cap + pendingPopBonus;

  const canBuildType = type =>
    canAfford(state, team, getEffectiveCost(state, team, BUILDING_TYPES[type].cost));

  // If already standing on a damaged friendly building and can afford to repair it, do so immediately
  const standingRepair = getRepairableBuildingForVillager(state, villager.id);
  if (standingRepair && standingRepair.affordable && !needsHousingUrgently) {
    startVillagerRepair(state, villager.id);
    return;
  }

  let desiredBuild = null;
  if (needsHousingUrgently && canBuildType('house')) {
    desiredBuild = 'house';
  } else if (!hasBarracks && canBuildType('barracks')) {
    desiredBuild = 'barracks';
  } else if (style === 'aggressive') {
    if (!hasStables && canBuildType('stables')) desiredBuild = 'stables';
    else if (pop.current + 2 >= pop.cap + pendingPopBonus && canBuildType('house')) desiredBuild = 'house';
    else if (!hasWorkshop && canBuildType('workshop')) desiredBuild = 'workshop';
  } else if (style === 'defensive') {
    if (towerCount < 2 && !pop.atCap && canBuildType('tower')) desiredBuild = 'tower';
    else if (pop.current + 2 >= pop.cap + pendingPopBonus && canBuildType('house')) desiredBuild = 'house';
    else if (!hasWorkshop && canBuildType('workshop')) desiredBuild = 'workshop';
    else if (!hasStables && canBuildType('stables')) desiredBuild = 'stables';
  } else {
    if (pop.current + 2 >= pop.cap + pendingPopBonus && canBuildType('house')) desiredBuild = 'house';
    else if (!hasStables && canBuildType('stables')) desiredBuild = 'stables';
    else if (!hasWorkshop && canBuildType('workshop')) desiredBuild = 'workshop';
  }

  const { parent, stoppable } = getReachableTiles(state, villager.id);
  const canAffordTown = canBuildType('town');
  const myHq = myBuildings.find(b => b.type === 'hq') || { x: villager.x, y: villager.y };
  const urgentHqRepair =
    myHq.id &&
    !myHq.underRepair &&
    myHq.hp <= (myHq.maxHp || BUILDING_TYPES.hq.hp) * 0.65 &&
    canAfford(state, team, getBuildingRepairCost(state, team, myHq));

  const curTerrain = state.grid[villager.y][villager.x];
  if (
    TERRAIN_TYPES[curTerrain].resource &&
    !getBuildingAt(state, villager.x, villager.y) &&
    hasBarracks &&
    !(needsHousingUrgently && desiredBuild === 'house') &&
    !urgentHqRepair
  ) {
    startVillagerHarvest(state, villager.id);
    return;
  }

  const goals = [];
  for (let y = 0; y < state.size; y++) {
    for (let x = 0; x < state.size; x++) {
      const bAt = getBuildingAt(state, x, y);
      const occ = getUnitAt(state, x, y);
      if (occ && occ.id !== villager.id) continue;
      if (bAt) {
        if (
          bAt.team === team &&
          !bAt.underConstruction &&
          !bAt.underRepair &&
          !BUILDING_TYPES[bAt.type]?.impassable &&
          !BUILDING_TYPES[bAt.type]?.unrepairable &&
          bAt.hp <= (bAt.maxHp || BUILDING_TYPES[bAt.type].hp) * 0.7 &&
          canAfford(state, team, getBuildingRepairCost(state, team, bAt))
        ) {
          goals.push({ x, y, priority: bAt.type === 'hq' ? 24 : 14 });
        }
        continue;
      }
      const t = state.grid[y][x];
      if (TERRAIN_TYPES[t].resource) goals.push({ x, y, priority: 10 });
      else if (t === 'town_site' && canAffordTown) goals.push({ x, y, priority: 16 });
    }
  }

  let chosen = { x: villager.x, y: villager.y };
  let bestScore = -Infinity;

  for (const key of stoppable) {
    const [tx, ty] = key.split(',').map(Number);
    const occ = getUnitAt(state, tx, ty);
    if (occ && occ.id !== villager.id) continue;
    const bHere = getBuildingAt(state, tx, ty);
    if (bHere) {
      if (
        bHere.team === team &&
        !bHere.underConstruction &&
        !bHere.underRepair &&
        !BUILDING_TYPES[bHere.type]?.impassable &&
        !BUILDING_TYPES[bHere.type]?.unrepairable &&
        bHere.hp <= (bHere.maxHp || BUILDING_TYPES[bAt?.type || bHere.type].hp) * 0.7 &&
        canAfford(state, team, getBuildingRepairCost(state, team, bHere))
      ) {
        const repScore = bHere.type === 'hq' ? 115 : 82;
        if (repScore > bestScore) {
          bestScore = repScore;
          chosen = { x: tx, y: ty };
        }
      }
      continue;
    }

    const t = state.grid[ty][tx];
    const tDef = TERRAIN_TYPES[t];
    let score = 0;
    if (t === 'town_site' && canAffordTown) {
      score += 100;
    } else if (desiredBuild && (t === 'prairie' || tDef?.isBaby)) {
      const dHq = Math.abs(tx - myHq.x) + Math.abs(ty - myHq.y);
      const babyPenalty = tDef?.isBaby ? 4 : 0;
      if (desiredBuild === 'house') {
        score += 92 - Math.min(8, dHq) * 2 - babyPenalty;
      } else if (desiredBuild === 'tower') {
        // Place Guard Towers slightly forward of HQ toward map center
        const mid = Math.floor(state.size / 2);
        const towardCenter =
          Math.abs(myHq.x - mid) + Math.abs(myHq.y - mid) - (Math.abs(tx - mid) + Math.abs(ty - mid));
        if (dHq >= 2 && dHq <= 6) {
          score += 80 + towardCenter * 2 - babyPenalty;
        }
      } else if (dHq >= 2 && dHq <= 5) {
        score += 75 - dHq * 3 - babyPenalty;
      }
    }

    if (tDef?.resource) {
      const chargeBonus = state.resourceExhaustion !== false ? getTileCharges(state, tx, ty) * 0.4 : 0;
      score += 65 + chargeBonus;
    } else if (goals.length > 0) {
      let minD = Infinity;
      for (const g of goals) {
        const d = Math.abs(tx - g.x) + Math.abs(ty - g.y) - g.priority * 0.2;
        if (d < minD) minD = d;
      }
      score -= minD * 4;
    }

    if (score > bestScore) {
      bestScore = score;
      chosen = { x: tx, y: ty };
    }
  }

  if (chosen.x !== villager.x || chosen.y !== villager.y) {
    const path = buildPath(parent, chosen.x, chosen.y);
    const mv = moveUnit(state, villager.id, chosen.x, chosen.y);
    if (mv.ok && path.length > 1) {
      events.push({ kind: 'move', unitId: villager.id, team, path: mv.path || path });
    }
  }

  if (!villager.acted) {
    const repAfterMove = getRepairableBuildingForVillager(state, villager.id);
    if (repAfterMove && repAfterMove.affordable) {
      startVillagerRepair(state, villager.id);
      return;
    }
    const buildable = getBuildableByVillager(state, villager.id);
    if (buildable.includes('town') && canAffordTown) {
      startVillagerBuild(state, villager.id, 'town');
      return;
    }
    if (desiredBuild && buildable.includes(desiredBuild)) {
      startVillagerBuild(state, villager.id, desiredBuild);
      return;
    }
    if (getVillagerHarvestOption(state, villager.id)) {
      startVillagerHarvest(state, villager.id);
      return;
    }
    waitUnit(state, villager.id);
  }
}

function spawnAiUnits(state, team, diff, style) {
  const pop = getPopulationStatus(state, team);
  if (pop.atCap) return;

  // Priority: Once AI holds >= N Towns, order its Kingdom Trade Donkey at HQ!
  const donkeyStatus = getDonkeySpawnStatus(state, team);
  if (donkeyStatus.canSpawn) {
    startDonkeySpawn(state, team);
  }

  const myUnits = state.units.filter(u => u.team === team);
  let villagerCount = myUnits.filter(u => u.type === 'villager').length;
  const prodBuildings = state.buildings.filter(
    b => b.team === team && !b.underConstruction && !b.acted && BUILDING_TYPES[b.type].spawns.length > 0
  );

  const minEcoVillagers = style === 'aggressive' ? 3 : 4;
  prodBuildings.sort((a, b) => {
    const aCiv = a.type === 'hq' || a.type === 'town' ? 1 : 0;
    const bCiv = b.type === 'hq' || b.type === 'town' ? 1 : 0;
    return villagerCount < minEcoVillagers ? bCiv - aCiv : aCiv - bCiv;
  });

  const baseMaxVillagers = state.size >= 24 ? 8 : state.size >= 20 ? 6 : 5;
  const maxVillagers =
    style === 'aggressive' ? Math.max(3, baseMaxVillagers - 2) : baseMaxVillagers;

  let militarySpawns = 0;

  for (const b of prodBuildings) {
    if (getPopulationStatus(state, team).atCap) break;
    if (getUnitAt(state, b.x, b.y)) continue;

    if (b.type === 'hq' || b.type === 'town') {
      if (villagerCount < maxVillagers) {
        const res = spawnUnit(state, team, b.x, b.y, 'villager');
        if (res.ok) villagerCount++;
      }
      continue;
    }

    if (militarySpawns >= diff.maxMilitarySpawnsPerTurn) continue;

    if (b.type === 'barracks') {
      const choices =
        style === 'defensive'
          ? ['archer', 'spearman', 'knight']
          : style === 'aggressive'
          ? ['knight', 'spearman', 'archer']
          : ['knight', 'archer', 'spearman'];
      for (const c of choices) {
        if (canAfford(state, team, getEffectiveCost(state, team, UNIT_TYPES[c].cost))) {
          if (c === 'knight' && style === 'balanced' && Math.random() < 0.3) continue;
          if (spawnUnit(state, team, b.x, b.y, c).ok) {
            militarySpawns++;
            break;
          }
        }
      }
    } else if (b.type === 'stables') {
      const hasScout = myUnits.some(u => u.type === 'scout');
      const choices =
        style === 'aggressive'
          ? ['cavalry', 'scout']
          : hasScout
          ? ['cavalry', 'scout']
          : ['scout', 'cavalry'];
      for (const c of choices) {
        if (canAfford(state, team, getEffectiveCost(state, team, UNIT_TYPES[c].cost))) {
          if (spawnUnit(state, team, b.x, b.y, c).ok) {
            militarySpawns++;
            break;
          }
        }
      }
    } else if (b.type === 'workshop') {
      const choices = style === 'aggressive' ? ['ram', 'catapult'] : ['catapult', 'ram'];
      for (const c of choices) {
        if (canAfford(state, team, getEffectiveCost(state, team, UNIT_TYPES[c].cost))) {
          if (spawnUnit(state, team, b.x, b.y, c).ok) {
            militarySpawns++;
            break;
          }
        }
      }
    }
  }
}
