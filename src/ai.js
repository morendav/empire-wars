// Tactical Single-Player AI Opponent (CRIT-001)
import { TERRAIN_TYPES, UNIT_TYPES, BUILDING_TYPES } from './constants.js';
import {
  getUnitAt,
  getBuildingAt,
  getReachableTiles,
  buildPath,
  moveUnit,
  waitUnit,
  getAttackTargets,
  previewCombat,
  executeCombat,
  getBuildableByVillager,
  startVillagerBuild,
  spawnUnit,
  executeMarketTrade,
  getMarketRates,
  activateCommanderPower,
  canAfford,
  getEffectiveCost,
  getPopulationStatus,
  isMandatorySacrificeActive,
  sacrificeUnit
} from './engine.js';

function pickAiSacrificeUnit(state, team) {
  const myUnits = state.units.filter(u => u.team === team);
  if (myUnits.length === 0) return null;
  const villagerCount = myUnits.filter(u => u.type === 'villager').length;

  // Prefer lowest tactical value / wounded units; keep at least 1 Villager if military units exist
  const scored = myUnits.map(u => {
    const def = UNIT_TYPES[u.type];
    const baseCost = (def.cost.meat || 0) + (def.cost.coin || 0) * 1.3;
    let keepScore = baseCost * 10 + u.hp * 2 + (u.cargo ? u.cargo.length * 40 : 0);
    if (u.type === 'villager' && villagerCount <= 2) keepScore += 45;
    if (u.type === 'villager') {
      const bHere = getBuildingAt(state, u.x, u.y);
      if (bHere && bHere.underConstruction) keepScore += 80;
    }
    return { u, keepScore };
  });

  scored.sort((a, b) => a.keepScore - b.keepScore);
  return scored[0].u;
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

  // 1. Greeks / Vikings pre-turn Commander Power activation
  if (aiPlayer.powerCooldown === 0) {
    const totalRes = aiPlayer.resources.meat + aiPlayer.resources.wood + aiPlayer.resources.coin;
    const myMelee = state.units.filter(u => u.team === team && !UNIT_TYPES[u.type].ranged && u.type !== 'villager');
    if (aiPlayer.faction === 'greeks' && totalRes >= 7) {
      const res = activateCommanderPower(state, team);
      if (res.ok) events.push({ kind: 'power', ...res });
    } else if (aiPlayer.faction === 'vikings' && myMelee.length >= 2) {
      const res = activateCommanderPower(state, team);
      if (res.ok) events.push({ kind: 'power', ...res });
    }
  }

  // 2. Smart Market Balancing if stockpiled >= 6 of one resource and short on Coin/Wood/Meat
  for (let i = 0; i < 3; i++) {
    const r = aiPlayer.resources;
    const rates = getMarketRates(state, team);
    if (r.meat >= 6 && r.coin <= 2 && r.meat >= rates.sell_meat.giveAmt) {
      executeMarketTrade(state, team, 'sell_meat');
    } else if (r.wood >= 6 && r.coin <= 2 && r.wood >= rates.sell_wood.giveAmt) {
      executeMarketTrade(state, team, 'sell_wood');
    } else if (r.coin >= 6 && r.wood <= 1 && r.coin >= rates.buy_wood.giveAmt) {
      executeMarketTrade(state, team, 'buy_wood');
    } else if (r.coin >= 6 && r.meat <= 1 && r.coin >= rates.buy_meat.giveAmt) {
      executeMarketTrade(state, team, 'buy_meat');
    } else {
      break;
    }
  }

  // 3. Fire AI Guard Towers at best target in range
  const myTowers = state.buildings.filter(b => b.team === team && b.type === 'tower' && !b.underConstruction);
  for (const tower of myTowers) {
    if (state.winner) break;
    const targets = getAttackTargets(state, tower.id, true);
    if (targets.length > 0) {
      const best = pickBestAttackTarget(state, tower.id, targets, true);
      if (best) {
        const res = executeCombat(state, tower.id, best.x, best.y, true);
        if (res.ok) events.push({ kind: 'combat', combatResult: res.combatResult });
      }
    }
  }

  // 4. Act with all AI units (Combat units first, then Villagers, then Egyptians reset if available!)
  const actPass = () => {
    // 4a. Military units
    const combatUnits = state.units.filter(u => u.team === team && u.type !== 'villager' && !u.acted);
    for (const unit of combatUnits) {
      if (state.winner || unit.acted) continue;
      handleAiMilitaryUnit(state, unit, enemyTeam, events);
    }

    // 4b. Villagers (harvest resources or construct needed Houses / production buildings / Towns)
    const villagers = state.units.filter(u => u.team === team && u.type === 'villager' && !u.acted);
    for (const v of villagers) {
      if (state.winner || v.acted) continue;
      handleAiVillager(state, v, events);
    }
  };

  actPass();

  // Egyptians Commander Power: reset after acting to take a huge double turn!
  if (!state.winner && aiPlayer.faction === 'egyptians' && aiPlayer.powerCooldown === 0 && state.day >= 2) {
    const res = activateCommanderPower(state, team);
    if (res.ok) {
      events.push({ kind: 'power', ...res });
      actPass();
    }
  }

  // 5. Spawn new units from unoccupied AI production buildings (respecting Pop Cap)
  if (!state.winner) {
    spawnAiUnits(state, team);
  }

  return events;
}

function pickBestAttackTarget(state, attackerId, targets, isTower) {
  let best = null;
  let bestScore = -Infinity;
  for (const t of targets) {
    const prev = previewCombat(state, attackerId, t.x, t.y, isTower);
    if (!prev) continue;
    let score = prev.damage * 10 - prev.counterDamage * 4;
    if (prev.defenderDestroyed) score += 45;
    if (prev.isBuilding && prev.defenderType === 'hq') score += 80;
    if (prev.isBuilding && prev.defenderType === 'house') score += 20;
    if (!prev.isBuilding && prev.defenderType === 'catapult') score += 25;
    if (score > bestScore) {
      bestScore = score;
      best = t;
    }
  }
  return best;
}

function handleAiMilitaryUnit(state, unit, enemyTeam, events) {
  const uDef = UNIT_TYPES[unit.type];

  // Ranged unit (Archer / Catapult): check if an enemy is ALREADY in range before moving!
  if (uDef.ranged) {
    const immediateTargets = getAttackTargets(state, unit.id, false);
    if (immediateTargets.length > 0) {
      const best = pickBestAttackTarget(state, unit.id, immediateTargets, false);
      if (best) {
        const res = executeCombat(state, unit.id, best.x, best.y, false);
        if (res.ok) events.push({ kind: 'combat', combatResult: res.combatResult });
        return;
      }
    }
  }

  // Compute reachable destinations
  const { parent, stoppable } = getReachableTiles(state, unit.id);
  const enemyHq = state.buildings.find(b => b.team === enemyTeam && b.type === 'hq');
  const enemyUnits = state.units.filter(u => u.team === enemyTeam);
  const enemyBuildings = state.buildings.filter(b => b.team === enemyTeam);

  // Pick goal point (nearest enemy unit, or enemy HQ)
  let goal = enemyHq || { x: 2, y: 13 };
  let minGoalDist = Infinity;
  for (const eu of enemyUnits) {
    const d = Math.abs(eu.x - unit.x) + Math.abs(eu.y - unit.y);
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

  // Evaluate every stoppable square
  let bestDest = { x: unit.x, y: unit.y };
  let bestTileScore = -Infinity;

  for (const key of stoppable) {
    const [tx, ty] = key.split(',').map(Number);
    // Avoid loading into wagons in basic AI pass so units fight directly
    const occ = getUnitAt(state, tx, ty);
    if (occ && occ.id !== unit.id) continue;

    let score = -(Math.abs(tx - goal.x) + Math.abs(ty - goal.y)) * 4;
    score += TERRAIN_TYPES[state.grid[ty][tx]].stars * 1.5;

    if (!uDef.ranged) {
      // Bonus if adjacent to an attackable enemy!
      for (const [dx, dy] of [[0, -1], [1, 0], [0, 1], [-1, 0]]) {
        const ax = tx + dx, ay = ty + dy;
        const eu = getUnitAt(state, ax, ay);
        const eb = getBuildingAt(state, ax, ay);
        if (eu && eu.team === enemyTeam) score += 60 + (10 - eu.hp) * 2;
        else if (eb && eb.team === enemyTeam) score += eb.type === 'hq' ? 90 : (uDef.unitClass === 'siege' ? 65 : 25);
      }
    } else {
      // Ranged unit wants to step to distance 2..maxRange from goal for next turn
      const dGoal = Math.abs(tx - goal.x) + Math.abs(ty - goal.y);
      if (dGoal >= uDef.minRange && dGoal <= uDef.maxRange) score += 20;
    }

    // Do not block own unoccupied production building if avoidable
    const bHere = getBuildingAt(state, tx, ty);
    if (bHere && bHere.team === unit.team && BUILDING_TYPES[bHere.type].spawns.length > 0 && unit.hp >= 8) {
      score -= 10;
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

  // If melee unit can now attack an adjacent enemy, strike!
  if (!unit.acted && !uDef.ranged) {
    const targets = getAttackTargets(state, unit.id, false);
    if (targets.length > 0) {
      const best = pickBestAttackTarget(state, unit.id, targets, false);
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

function handleAiVillager(state, villager, events) {
  const team = villager.team;
  const myBuildings = state.buildings.filter(b => b.team === team);
  const hasBarracks = myBuildings.some(b => b.type === 'barracks');
  const hasStables = myBuildings.some(b => b.type === 'stables');
  const hasWorkshop = myBuildings.some(b => b.type === 'workshop');

  const pop = getPopulationStatus(state, team);
  const pendingPopBonus = myBuildings
    .filter(b => b.underConstruction)
    .reduce((sum, b) => sum + (BUILDING_TYPES[b.type]?.popBonus || 0), 0);
  const needsHousingUrgently = pop.overCap || pop.current + 1 >= pop.cap + pendingPopBonus;

  let desiredBuild = null;
  if (needsHousingUrgently && canAfford(state, team, getEffectiveCost(state, team, BUILDING_TYPES.house.cost))) {
    desiredBuild = 'house';
  } else if (!hasBarracks && canAfford(state, team, getEffectiveCost(state, team, BUILDING_TYPES.barracks.cost))) {
    desiredBuild = 'barracks';
  } else if (
    pop.current + 2 >= pop.cap + pendingPopBonus &&
    canAfford(state, team, getEffectiveCost(state, team, BUILDING_TYPES.house.cost))
  ) {
    desiredBuild = 'house';
  } else if (hasBarracks && !hasStables && canAfford(state, team, getEffectiveCost(state, team, BUILDING_TYPES.stables.cost))) {
    desiredBuild = 'stables';
  } else if (hasStables && !hasWorkshop && canAfford(state, team, getEffectiveCost(state, team, BUILDING_TYPES.workshop.cost))) {
    desiredBuild = 'workshop';
  }

  const { parent, stoppable } = getReachableTiles(state, villager.id);

  // Check if standing on or can reach an unclaimed Town site when affordable
  const canAffordTown = canAfford(state, team, getEffectiveCost(state, team, BUILDING_TYPES.town.cost));

  // If already on a resource tile and we don't urgently need this villager to build a missing Barracks or urgent House, keep harvesting!
  const curTerrain = state.grid[villager.y][villager.x];
  if (
    TERRAIN_TYPES[curTerrain].resource &&
    !getBuildingAt(state, villager.x, villager.y) &&
    hasBarracks &&
    !(needsHousingUrgently && desiredBuild === 'house')
  ) {
    waitUnit(state, villager.id);
    return;
  }

  // Otherwise look for a great stoppable square (town_site to build town, prairie near HQ to build desiredBuild, or nearest open resource tile)
  const myHq = myBuildings.find(b => b.type === 'hq') || { x: villager.x, y: villager.y };

  // Find nearest unoccupied resource or town site across the whole map
  const goals = [];
  for (let y = 0; y < state.size; y++) {
    for (let x = 0; x < state.size; x++) {
      if (getBuildingAt(state, x, y)) continue;
      const occ = getUnitAt(state, x, y);
      if (occ && occ.id !== villager.id) continue;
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
    if (bHere) continue;

    const t = state.grid[ty][tx];
    let score = 0;
    if (t === 'town_site' && canAffordTown) {
      score += 100;
    } else if (desiredBuild && t === 'prairie') {
      const dHq = Math.abs(tx - myHq.x) + Math.abs(ty - myHq.y);
      if (desiredBuild === 'house') {
        score += 92 - Math.min(8, dHq) * 2;
      } else if (dHq >= 2 && dHq <= 5) {
        score += 75 - dHq * 3;
      }
    }

    if (TERRAIN_TYPES[t].resource) {
      score += 65;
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
    const buildable = getBuildableByVillager(state, villager.id);
    if (buildable.includes('town') && canAffordTown) {
      startVillagerBuild(state, villager.id, 'town');
      return;
    }
    if (desiredBuild && buildable.includes(desiredBuild)) {
      startVillagerBuild(state, villager.id, desiredBuild);
      return;
    }
    waitUnit(state, villager.id);
  }
}

function spawnAiUnits(state, team) {
  const pop = getPopulationStatus(state, team);
  if (pop.atCap) return;

  const myUnits = state.units.filter(u => u.team === team);
  let villagerCount = myUnits.filter(u => u.type === 'villager').length;
  const prodBuildings = state.buildings.filter(
    b => b.team === team && !b.underConstruction && !b.acted && BUILDING_TYPES[b.type].spawns.length > 0
  );

  // Sort military buildings first once we have >= 3 villagers, else HQ/Towns first
  prodBuildings.sort((a, b) => {
    const aCiv = a.type === 'hq' || a.type === 'town' ? 1 : 0;
    const bCiv = b.type === 'hq' || b.type === 'town' ? 1 : 0;
    return villagerCount < 4 ? bCiv - aCiv : aCiv - bCiv;
  });

  for (const b of prodBuildings) {
    if (getPopulationStatus(state, team).atCap) break;
    if (getUnitAt(state, b.x, b.y)) continue;

    const maxVillagers = state.size >= 32 ? 9 : state.size >= 24 ? 7 : 5;
    if (b.type === 'hq' || b.type === 'town') {
      if (villagerCount < maxVillagers) {
        const res = spawnUnit(state, team, b.x, b.y, 'villager');
        if (res.ok) villagerCount++;
      }
    } else if (b.type === 'barracks') {
      const choices = ['knight', 'archer', 'spearman'];
      for (const c of choices) {
        if (canAfford(state, team, getEffectiveCost(state, team, UNIT_TYPES[c].cost))) {
          if (c === 'knight' && Math.random() < 0.35) continue;
          spawnUnit(state, team, b.x, b.y, c);
          break;
        }
      }
    } else if (b.type === 'stables') {
      const hasScout = myUnits.some(u => u.type === 'scout');
      const choices = hasScout ? ['cavalry', 'scout'] : ['scout', 'cavalry'];
      for (const c of choices) {
        if (canAfford(state, team, getEffectiveCost(state, team, UNIT_TYPES[c].cost))) {
          spawnUnit(state, team, b.x, b.y, c);
          break;
        }
      }
    } else if (b.type === 'workshop') {
      const choices = ['catapult', 'ram'];
      for (const c of choices) {
        if (canAfford(state, team, getEffectiveCost(state, team, UNIT_TYPES[c].cost))) {
          spawnUnit(state, team, b.x, b.y, c);
          break;
        }
      }
    }
  }
}
