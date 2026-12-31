// Tactical Single-Player AI Opponent: Scouting, Dynamic Macro Scaling, Fortifications & Regiment Combat
import {
  TERRAIN_TYPES,
  UNIT_TYPES,
  BUILDING_TYPES,
  AI_DIFFICULTIES,
  AI_PLAYSTYLES,
  RESEARCH_TREE,
  RESEARCH_BRANCH_NODES
} from './constants.js?v=20261229e';
import {
  getUnitAt,
  getBuildingAt,
  getUnitById,
  getTileCharges,
  computeVisibility,
  canCombineUnits,
  previewUnitCombine,
  getReachableTiles,
  buildPath,
  moveUnit,
  waitUnit,
  getWagonDropTiles,
  unloadWagon,
  getAttackTargets,
  pickAutoTowerTarget,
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
  flipWallOrientation,
  getWallConnectionMask,
  getGateConversionInfo,
  convertWallToGate,
  getGateOrientation,
  spawnUnit,
  getDonkeySpawnStatus,
  startDonkeySpawn,
  executeMarketTrade,
  getMarketRates,
  getProjectedIncome,
  activateCommanderPower,
  canAfford,
  getEffectiveCost,
  getEffectiveUnitCost,
  getEffectiveBuildingCost,
  isUnitUnlockedForTeam,
  isBuildingUnlockedForTeam,
  hasTech,
  getDeepVeinCharges,
  getGrandAcademyStatus,
  canResearchTech,
  startResearch,
  getPopulationStatus,
  isMandatorySacrificeActive,
  sacrificeUnit
} from './engine.js?v=20261230f';

function getAiProfile(state) {
  const diff = AI_DIFFICULTIES[state.aiDifficulty || 'skirmish'] || AI_DIFFICULTIES.skirmish;
  const style = AI_PLAYSTYLES[state.aiPlaystyle || 'balanced'] || AI_PLAYSTYLES.balanced;
  return { diff, style: style.id };
}

function maybeRunAiResearch(state, team, style) {
  const acSt = getGrandAcademyStatus(state, team);
  if (!acSt.standing || acSt.destroyed || acSt.active || acSt.scrolls < 1) return;

  const branchPriority =
    style === 'aggressive'
      ? ['military', 'economy', 'science']
      : style === 'defensive'
      ? ['science', 'economy', 'military']
      : ['military', 'economy', 'science'];

  const candidates = [];
  for (let bi = 0; bi < branchPriority.length; bi++) {
    const bId = branchPriority[bi];
    const techIds = RESEARCH_BRANCH_NODES[bId] || [];
    for (const techId of techIds) {
      if (acSt.unlocked.includes(techId)) continue;
      const node = RESEARCH_TREE[techId];
      const chk = canResearchTech(state, team, techId);
      if (chk.ok && node) {
        candidates.push({ id: techId, score: (3 - bi) * 10 - node.tier });
      }
      break;
    }
  }
  if (candidates.length === 0) return;
  candidates.sort((a, b) => b.score - a.score);
  startResearch(state, team, candidates[0].id);
}

function manhattan(a, b) {
  return Math.abs(a.x - b.x) + Math.abs(a.y - b.y);
}

/**
 * Ensures plain JSON-serializable AI intel & wave state on `state.aiMemory`.
 */
function ensureAiMemory(state) {
  if (!state.aiMemory || typeof state.aiMemory !== 'object') {
    state.aiMemory = {
      explored: {},
      spottedUnits: {},
      spottedBuildings: {},
      waveStep: 0,
      activeWaveIds: [],
      lastScoutedEnemyBaseDay: 0
    };
  }
  const m = state.aiMemory;
  if (!m.explored || typeof m.explored !== 'object') m.explored = {};
  if (!m.spottedUnits || typeof m.spottedUnits !== 'object') m.spottedUnits = {};
  if (!m.spottedBuildings || typeof m.spottedBuildings !== 'object') m.spottedBuildings = {};
  if (typeof m.waveStep !== 'number') m.waveStep = 0;
  if (!Array.isArray(m.activeWaveIds)) m.activeWaveIds = [];
  if (typeof m.lastScoutedEnemyBaseDay !== 'number') m.lastScoutedEnemyBaseDay = 0;
  return m;
}

/**
 * Updates Fog-of-War honest intel from current AI visibility, keeping recently spotted
 * enemy units/buildings in short-term memory while pruning cleared or stale reports.
 */
function updateAiIntel(state, team, enemyTeam) {
  const mem = ensureAiMemory(state);
  const { visibleTiles, visibleUnits } = computeVisibility(state, team);
  const myHq = state.buildings.find(b => b.team === team && b.type === 'hq') || {
    x: state.size - 3,
    y: 2
  };
  const expectedEnemyBase = {
    x: Math.max(1, Math.min(state.size - 2, state.size - 1 - myHq.x)),
    y: Math.max(1, Math.min(state.size - 2, state.size - 1 - myHq.y))
  };

  for (const key of visibleTiles) {
    mem.explored[key] = state.day;
    const [vx, vy] = key.split(',').map(Number);
    if (Math.abs(vx - expectedEnemyBase.x) + Math.abs(vy - expectedEnemyBase.y) <= 4) {
      mem.lastScoutedEnemyBaseDay = state.day;
    }
    const eb = getBuildingAt(state, vx, vy);
    if (eb && eb.team === enemyTeam) {
      mem.spottedBuildings[key] = {
        id: eb.id,
        type: eb.type,
        x: eb.x,
        y: eb.y,
        hp: eb.hp,
        lastSeenDay: state.day
      };
    } else if (mem.spottedBuildings[key]) {
      delete mem.spottedBuildings[key];
    }
  }

  // Prune spotted units that are no longer at a currently visible tile or haven't been seen in >4 days
  for (const idKey of Object.keys(mem.spottedUnits)) {
    const rec = mem.spottedUnits[idKey];
    if (!rec) {
      delete mem.spottedUnits[idKey];
      continue;
    }
    const tileNowVis = visibleTiles.has(`${rec.x},${rec.y}`);
    const live = state.units.find(u => u.id === rec.id && u.team === enemyTeam);
    if (!live || state.day - rec.lastSeenDay > 4) {
      delete mem.spottedUnits[idKey];
    } else if (tileNowVis && (!visibleUnits.has(live.id) || live.x !== rec.x || live.y !== rec.y)) {
      delete mem.spottedUnits[idKey];
    }
  }

  for (const u of state.units) {
    if (u.team === enemyTeam && visibleUnits.has(u.id)) {
      mem.spottedUnits[u.id] = {
        id: u.id,
        type: u.type,
        x: u.x,
        y: u.y,
        hp: u.hp,
        lastSeenDay: state.day
      };
    }
  }

  // Prune dead units from active wave roster
  const aliveFriendlyIds = new Set(state.units.filter(u => u.team === team).map(u => u.id));
  mem.activeWaveIds = mem.activeWaveIds.filter(id => aliveFriendlyIds.has(id));

  const knownEnemies = Object.values(mem.spottedUnits);
  const knownEnemyBuildings = Object.values(mem.spottedBuildings);

  return {
    mem,
    visibleTiles,
    visibleUnits,
    knownEnemies,
    knownEnemyBuildings,
    myHq,
    expectedEnemyBase
  };
}

/**
 * Computes enemy threat map (tiles reachable by spotted enemy melee attacks or ranged/tower fire)
 * so ranged units, scouts, villagers, and wounded units avoid walking into free enemy kills.
 */
function buildThreatMaps(state, intel) {
  const meleeThreat = new Set();
  const rangedThreat = new Set();

  for (const eu of intel.knownEnemies) {
    const uDef = UNIT_TYPES[eu.type];
    if (!uDef || (uDef.power || 0) <= 0) continue;
    if (!uDef.ranged) {
      const reach = (uDef.move || 0) + (uDef.maxRange || 1);
      for (let dy = -reach; dy <= reach; dy++) {
        const ny = eu.y + dy;
        if (ny < 0 || ny >= state.size) continue;
        const rem = reach - Math.abs(dy);
        for (let dx = -rem; dx <= rem; dx++) {
          const nx = eu.x + dx;
          if (nx >= 0 && nx < state.size) meleeThreat.add(`${nx},${ny}`);
        }
      }
    } else {
      const maxR = uDef.maxRange || 3;
      const minR = uDef.minRange || 2;
      for (let dy = -maxR; dy <= maxR; dy++) {
        const ny = eu.y + dy;
        if (ny < 0 || ny >= state.size) continue;
        const rem = maxR - Math.abs(dy);
        for (let dx = -rem; dx <= rem; dx++) {
          const d = Math.abs(dx) + Math.abs(dy);
          if (d < minR) continue;
          const nx = eu.x + dx;
          if (nx >= 0 && nx < state.size) rangedThreat.add(`${nx},${ny}`);
        }
      }
    }
  }

  for (const eb of intel.knownEnemyBuildings) {
    if (eb.type !== 'tower') continue;
    const maxR = BUILDING_TYPES.tower.maxRange || 3;
    for (let dy = -maxR; dy <= maxR; dy++) {
      const ny = eb.y + dy;
      if (ny < 0 || ny >= state.size) continue;
      const rem = maxR - Math.abs(dy);
      for (let dx = -rem; dx <= rem; dx++) {
        if (dx === 0 && dy === 0) continue;
        const nx = eb.x + dx;
        if (nx >= 0 && nx < state.size) rangedThreat.add(`${nx},${ny}`);
      }
    }
  }

  return { meleeThreat, rangedThreat };
}

/**
 * Tallies spotted enemy composition to dynamically counter-weight unit production & siege needs.
 */
function computeCounterProfile(state, team, intel, diff, style) {
  const bonuses = {
    spearman: 0,
    archer: 0,
    knight: 0,
    scout: 0,
    cavalry: 0,
    wagon: 0,
    catapult: 0,
    ram: 0
  };

  let cavScore = 0;
  let heavyInfScore = 0;
  let rangedSiegeScore = 0;
  let fortScore = 0;

  for (const eu of intel.knownEnemies) {
    if (eu.type === 'cavalry') cavScore += 1.2;
    else if (eu.type === 'scout') cavScore += 0.5;
    else if (eu.type === 'knight') heavyInfScore += 1.4;
    else if (eu.type === 'spearman') heavyInfScore += 1.0;
    else if (eu.type === 'archer') rangedSiegeScore += 1.1;
    else if (eu.type === 'catapult') rangedSiegeScore += 1.4;
    else if (eu.type === 'ram') heavyInfScore += 0.9;
  }

  for (const eb of intel.knownEnemyBuildings) {
    if (eb.type === 'tower') fortScore += 1.6;
    else if (eb.type === 'wall' || eb.type === 'gate') fortScore += 0.45;
  }

  if (diff.smartTactics) {
    const mult = diff.masterTactics ? 1.25 : 1.0;
    // Counter Wheel: Spearman -> Cavalry/Scout; Archer -> Spearman/Knight; Cavalry -> Archer/Siege; Siege -> Fortifications
    bonuses.spearman += Math.min(55, Math.round(cavScore * 18 * mult));
    bonuses.archer += Math.min(55, Math.round(heavyInfScore * 16 * mult));
    bonuses.knight += Math.min(36, Math.round((cavScore * 6 + heavyInfScore * 7) * mult));
    bonuses.cavalry += Math.min(55, Math.round(rangedSiegeScore * 18 * mult));
    bonuses.catapult += Math.min(60, Math.round(fortScore * 18 * mult));
    bonuses.ram += Math.min(50, Math.round(fortScore * 15 * mult));
  }

  const myScouts = state.units.filter(u => u.team === team && u.type === 'scout').length;
  const desiredScouts = !diff.smartTactics
    ? style === 'aggressive'
      ? 0
      : 1
    : style === 'aggressive'
    ? state.size >= 20
      ? 2
      : 1
    : 1;
  const intelStale = state.day >= 4 && state.day - intel.mem.lastScoutedEnemyBaseDay >= 4;
  if (myScouts < desiredScouts) {
    bonuses.scout += myScouts === 0 ? 44 : intelStale ? 30 : 18;
  }

  return {
    bonuses,
    fortCounterNeeded: fortScore >= 1.5,
    desiredScouts,
    myScouts
  };
}

/**
 * Computes dynamic economy, production-building, housing, tower, and wall scaling targets.
 */
function computeMacroPlan(state, team, diff, style, counterProfile, intel) {
  const r = state.players[team].resources;
  const sizeTier = state.size >= 24 ? 2 : state.size >= 20 ? 1 : 0; // 0=Small, 1=Medium, 2=Large
  const myBuildings = state.buildings.filter(b => b.team === team);
  const completedBuildings = myBuildings.filter(b => !b.underConstruction);
  const myUnits = state.units.filter(u => u.team === team);
  const villagers = myUnits.filter(u => u.type === 'villager');
  const militaryUnits = myUnits.filter(u => u.type !== 'villager' && !UNIT_TYPES[u.type]?.automated);

  const ownedTowns = completedBuildings.filter(b => b.type === 'town').length;
  const totalTowns = myBuildings.filter(b => b.type === 'town').length;
  const centers = 1 + ownedTowns; // C = 1 HQ + completed owned Towns

  const countType = type => myBuildings.filter(b => b.type === type).length;
  const barracksCount = countType('barracks');
  const stablesCount = countType('stables');
  const workshopCount = countType('workshop');
  const towerCount = countType('tower');
  const wallCount = myBuildings.filter(b => b.type === 'wall' || b.type === 'gate').length;

  const pop = getPopulationStatus(state, team);
  const pendingPopBonus = myBuildings
    .filter(b => b.underConstruction)
    .reduce((sum, b) => sum + (BUILDING_TYPES[b.type]?.popBonus || 0), 0);
  const effectivePopCap = pop.cap + pendingPopBonus;

  // Count accessible harvestable resource tiles on map (unoccupied by buildings)
  let accessibleResNodes = 0;
  const myCenters = completedBuildings.filter(b => b.type === 'hq' || b.type === 'town');
  const safeDist = Math.max(8, Math.floor(state.size * 0.62));
  for (let y = 0; y < state.size; y++) {
    for (let x = 0; x < state.size; x++) {
      if (getBuildingAt(state, x, y)) continue;
      if (!TERRAIN_TYPES[state.grid[y][x]]?.resource) continue;
      if (myCenters.some(c => Math.abs(c.x - x) + Math.abs(c.y - y) <= safeDist)) {
        accessibleResNodes++;
      }
    }
  }

  // Dynamic Villager Scaling: grows with Towns, Pop Cap, map size & available resource nodes
  let targetVillagers;
  let minEcoVillagers;
  if (!diff.smartTactics) {
    const capBySize = [5, 7, 9][sizeTier];
    targetVillagers = Math.min(capBySize, Math.max(4, 3 + totalTowns));
    minEcoVillagers = style === 'aggressive' ? 3 : 4;
  } else if (style === 'aggressive') {
    const maxCap = [6, 10, 13][sizeTier];
    const desired = Math.max(3 + Math.round(totalTowns * 1.5), Math.floor(effectivePopCap * 0.3));
    targetVillagers = Math.min(maxCap, Math.max(4, Math.min(Math.max(4, accessibleResNodes), desired)));
    minEcoVillagers = Math.min(6, 3 + Math.floor(ownedTowns * 0.8));
  } else {
    const maxCap = [8, 12, 16][sizeTier];
    const desired = Math.max(4 + totalTowns * 2, Math.floor(effectivePopCap * 0.38));
    targetVillagers = Math.min(maxCap, Math.max(5, Math.min(Math.max(5, accessibleResNodes), desired)));
    minEcoVillagers = Math.min(8, 4 + ownedTowns);
  }

  // Threat detection near any owned HQ/Town
  const baseThreatened = myCenters.some(c =>
    intel.knownEnemies.some(eu => Math.abs(eu.x - c.x) + Math.abs(eu.y - c.y) <= 6)
  );

  // Dynamic Production Building Scaling (Barracks, Stables, Workshop)
  let desiredBarracks = 1;
  let desiredStables = 1;
  let desiredWorkshop = 1;
  if (diff.smartTactics) {
    const maxB = [2, 3, 4][sizeTier];
    const maxS = [2, 3, 4][sizeTier];
    const maxW = [1, 2, 3][sizeTier];
    const ecoStrong = villagers.length >= 6 || ownedTowns >= 1;
    const woodCoinSurplus = r.wood >= 7 && r.coin >= 5;

    desiredBarracks = Math.min(
      maxB,
      1 + Math.floor(ownedTowns / 2) + (ecoStrong && (ownedTowns >= 1 || woodCoinSurplus) ? 1 : 0)
    );
    desiredStables = Math.min(
      maxS,
      1 +
        Math.floor(ownedTowns / 2) +
        (style === 'aggressive' && villagers.length >= 5 ? 1 : 0) +
        (r.wood >= 9 && r.coin >= 6 ? 1 : 0)
    );
    desiredWorkshop = Math.min(
      maxW,
      1 + ((ownedTowns >= 2 && villagers.length >= 7) || (counterProfile.fortCounterNeeded && r.wood >= 8) ? 1 : 0)
    );
  }

  // Proactive Housing buffer scales with open production buildings so spawns don't stall
  const openProdCount = completedBuildings.filter(b => BUILDING_TYPES[b.type]?.spawns?.length > 0).length;
  const housingBuffer = diff.smartTactics ? Math.max(2, Math.min(4, openProdCount)) : 2;
  const needsHousingUrgently = pop.overCap || pop.current + 1 >= effectivePopCap;
  const needsHousingProactively = pop.current + housingBuffer >= effectivePopCap;

  // Guard Tower Scaling: Defensive = 2x per HQ/Town, Balanced = 1x per HQ/Town, Aggressive = 0-2 light defense
  // Strictly gated by Unit-First Guardrail so AI never spams Towers without an army!
  let maxTowers = 0;
  let minMilitaryForNextTower = Infinity;
  if (style === 'defensive') {
    maxTowers = diff.smartTactics ? 2 * centers : Math.min(3, 2 * centers);
    minMilitaryForNextTower = towerCount === 0 && barracksCount >= 1 ? 0 : Math.max(2, towerCount * 3);
  } else if (style === 'balanced') {
    maxTowers = diff.smartTactics ? 1 * centers : Math.min(1, centers);
    minMilitaryForNextTower = Math.max(3, towerCount * 4);
  } else {
    maxTowers = diff.smartTactics && (baseThreatened || (r.wood >= 7 && r.coin >= 5)) ? Math.min(2, Math.max(1, Math.floor(centers * 0.6))) : 0;
    minMilitaryForNextTower = Math.max(4, towerCount * 5);
  }

  const canAddTower =
    towerCount < maxTowers &&
    militaryUnits.length >= minMilitaryForNextTower &&
    pop.current + 2 <= effectivePopCap;

  // Stone Wall & Gate Scaling across ALL Playstyles (Defensive most aggressive)
  let maxWalls;
  let wallsPerTurn;
  if (style === 'defensive') {
    maxWalls = (diff.smartTactics ? 5 : 3) * centers;
    wallsPerTurn = diff.smartTactics ? 3 : 1;
  } else if (style === 'balanced') {
    maxWalls = (diff.smartTactics ? 3 : 1) * centers;
    wallsPerTurn = diff.smartTactics ? 2 : 1;
  } else {
    maxWalls = diff.smartTactics ? 2 * centers : 1;
    wallsPerTurn = 1;
  }

  // Ordered desired Villager construction queue (excluding Town captures, which are always opportunistic on town_site)
  const buildQueue = [];
  if (needsHousingUrgently) buildQueue.push('house');
  if (barracksCount === 0) buildQueue.push('barracks');

  const academySt = getGrandAcademyStatus(state, team);
  const canBuildAcademy =
    barracksCount >= 1 &&
    state.day >= 4 &&
    !academySt.standing &&
    !academySt.underConstruction &&
    !academySt.destroyed &&
    isBuildingUnlockedForTeam(state, team, 'grand_academy');
  if (canBuildAcademy && !needsHousingUrgently) {
    buildQueue.push('grand_academy');
  }

  if (style === 'aggressive') {
    if (stablesCount === 0) buildQueue.push('stables');
    if (needsHousingProactively && !buildQueue.includes('house')) buildQueue.push('house');
    if (workshopCount === 0 && (state.day >= 5 || counterProfile.fortCounterNeeded)) buildQueue.push('workshop');
  } else if (style === 'defensive') {
    if (canAddTower && towerCount < Math.min(2, maxTowers)) buildQueue.push('tower');
    if (needsHousingProactively && !buildQueue.includes('house')) buildQueue.push('house');
    if (workshopCount === 0) buildQueue.push('workshop');
    if (stablesCount === 0) buildQueue.push('stables');
    if (canAddTower && !buildQueue.includes('tower')) buildQueue.push('tower');
  } else {
    if (needsHousingProactively && !buildQueue.includes('house')) buildQueue.push('house');
    if (stablesCount === 0) buildQueue.push('stables');
    if (workshopCount === 0) buildQueue.push('workshop');
    if (canAddTower) buildQueue.push('tower');
  }

  const pastureCount = myBuildings.filter(b => b.type === 'sheep_pasture').length;
  if (pastureCount < 2 && isBuildingUnlockedForTeam(state, team, 'sheep_pasture')) {
    buildQueue.push('sheep_pasture');
  }

  // Expansion production buildings & extra Towers/Houses once core tech is established
  if (barracksCount > 0 && barracksCount < desiredBarracks) buildQueue.push('barracks');
  if (stablesCount > 0 && stablesCount < desiredStables) buildQueue.push('stables');
  if (workshopCount > 0 && workshopCount < desiredWorkshop) buildQueue.push('workshop');
  if (canAddTower && !buildQueue.includes('tower')) buildQueue.push('tower');
  if (r.wood >= 8 && r.coin >= 5 && pop.current + housingBuffer + 3 >= effectivePopCap && !buildQueue.includes('house')) {
    buildQueue.push('house');
  }

  return {
    sizeTier,
    centers,
    ownedTowns,
    myCenters,
    villagers,
    militaryUnits,
    barracksCount,
    stablesCount,
    workshopCount,
    towerCount,
    wallCount,
    pop,
    effectivePopCap,
    targetVillagers,
    minEcoVillagers,
    desiredBarracks,
    desiredStables,
    desiredWorkshop,
    needsHousingUrgently,
    needsHousingProactively,
    canAddTower,
    maxTowers,
    maxWalls,
    wallsPerTurn,
    baseThreatened,
    buildQueue
  };
}

function pickAiSacrificeUnit(state, team) {
  const myUnits = state.units.filter(u => u.team === team);
  if (myUnits.length === 0) return null;
  const villagerCount = myUnits.filter(u => u.type === 'villager').length;

  const scored = myUnits.map(u => {
    const def = UNIT_TYPES[u.type];
    const baseCost = (def.cost.meat || 0) + (def.cost.coin || 0) * 1.3;
    let keepScore = baseCost * 10 + u.hp * 2 + (u.cargo ? u.cargo.length * 40 : 0);
    if (u.type === 'villager' && villagerCount <= 3) keepScore += 45;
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
 * Goal-Driven Market Trading (Zero Coin Hoarding):
 * 1) Just-in-time trades to unlock an immediate target purchase (building or unit) when holding true surplus in another resource.
 * 2) Anti-hoarding rebalance so excess Coin (or excess Wood/Meat) converts into scarce bottleneck resources instead of piling up idle.
 */
function runGoalDrivenMarketTrades(state, team, maxPasses, targetCosts, phase = 'build') {
  let tradesDone = 0;
  for (let pass = 0; pass < maxPasses; pass++) {
    const r = state.players[team].resources;
    const rates = getMarketRates(state, team);
    let traded = false;

    // 1. Just-in-Time trade toward the highest-priority target cost we can actually complete within remaining passes
    const passesLeft = maxPasses - pass;
    for (const rawCost of targetCosts) {
      if (!rawCost) continue;
      const cost = getEffectiveCost(state, team, rawCost);
      const needMeat = Math.max(0, (cost.meat || 0) - r.meat);
      const needWood = Math.max(0, (cost.wood || 0) - r.wood);
      const needCoin = Math.max(0, (cost.coin || 0) - r.coin);
      const totalMissing = needMeat + needWood + needCoin;
      if (totalMissing === 0 || totalMissing > Math.min(3, passesLeft)) continue;

      if (needCoin > 0 && needMeat === 0 && needWood === 0) {
        const excessWood = r.wood - (cost.wood || 0);
        const excessMeat = r.meat - (cost.meat || 0);
        if (excessWood >= rates.sell_wood.giveAmt * needCoin && excessWood >= excessMeat) {
          if (executeMarketTrade(state, team, 'sell_wood').ok) {
            traded = true;
            break;
          }
        }
        if (excessMeat >= rates.sell_meat.giveAmt * needCoin) {
          if (executeMarketTrade(state, team, 'sell_meat').ok) {
            traded = true;
            break;
          }
        }
      } else if (needWood > 0 && needMeat === 0 && needCoin === 0) {
        const excessCoin = r.coin - (cost.coin || 0);
        if (excessCoin >= rates.buy_wood.giveAmt * needWood) {
          if (executeMarketTrade(state, team, 'buy_wood').ok) {
            traded = true;
            break;
          }
        }
      } else if (needMeat > 0 && needWood === 0 && needCoin === 0) {
        const excessCoin = r.coin - (cost.coin || 0);
        if (excessCoin >= rates.buy_meat.giveAmt * needMeat) {
          if (executeMarketTrade(state, team, 'buy_meat').ok) {
            traded = true;
            break;
          }
        }
      }
    }

    if (traded) {
      tradesDone++;
      continue;
    }

    // 2. Anti-hoarding rebalance runs during spawn phase (after Villager builds have taken any completable structures)
    if (phase === 'build') {
      break;
    }

    if (r.coin >= 6 && r.meat < 2 && r.coin >= rates.buy_meat.giveAmt + 1) {
      if (executeMarketTrade(state, team, 'buy_meat').ok) {
        tradesDone++;
        continue;
      }
    }
    if (r.coin >= 8) {
      if (r.meat <= 3 && r.coin >= rates.buy_meat.giveAmt) {
        if (executeMarketTrade(state, team, 'buy_meat').ok) {
          tradesDone++;
          continue;
        }
      }
      if (r.wood <= 3 && r.coin >= rates.buy_wood.giveAmt) {
        if (executeMarketTrade(state, team, 'buy_wood').ok) {
          tradesDone++;
          continue;
        }
      }
      if (r.coin >= 11) {
        const pick = r.meat <= r.wood ? 'buy_meat' : 'buy_wood';
        if (r.coin >= rates[pick].giveAmt && executeMarketTrade(state, team, pick).ok) {
          tradesDone++;
          continue;
        }
      }
    } else if (r.wood >= 9 && r.coin <= 2 && r.wood >= rates.sell_wood.giveAmt) {
      if (executeMarketTrade(state, team, 'sell_wood').ok) {
        tradesDone++;
        continue;
      }
    } else if (r.meat >= 9 && r.coin <= 2 && r.meat >= rates.sell_meat.giveAmt) {
      if (executeMarketTrade(state, team, 'sell_meat').ok) {
        tradesDone++;
        continue;
      }
    }

    break;
  }
  return tradesDone;
}

/**
 * Checks whether placing a Wall at (x, y) would create an illegal perpendicular T/Corner
 * against an existing friendly Wall Gate (which must stay straight horizontal or vertical).
 */
function wouldBreakAdjacentGate(state, team, x, y) {
  for (const [dx, dy] of [[0, -1], [1, 0], [0, 1], [-1, 0]]) {
    const nb = getBuildingAt(state, x + dx, y + dy);
    if (!nb || nb.team !== team || nb.type !== 'gate') continue;
    const orient = getGateOrientation(state, nb);
    // Horizontal gate connects E/W (dy === 0); adding N/S neighbor (dy !== 0) would form T-junction
    if (orient === 'horizontal' && dy !== 0) return true;
    // Vertical gate connects N/S (dx === 0); adding E/W neighbor (dx !== 0) would form T-junction
    if (orient === 'vertical' && dx !== 0) return true;
  }
  return false;
}

/**
 * Converts middle segments of straight 2- or 3-tile Wall runs into traversable Wall Gates
 * so AI garrisons and regiments never trap themselves behind solid walls.
 */
function ensureStraightWallGates(state, team) {
  const myWalls = state.buildings.filter(b => b.team === team && b.type === 'wall');
  for (const w of myWalls) {
    const mask = getWallConnectionMask(state, w.x, w.y, team);
    // Straight horizontal (E+W = 2|8 = 10) or straight vertical (N+S = 1|4 = 5)
    if (mask !== 10 && mask !== 5) continue;
    let adjHasGate = false;
    for (const [dx, dy] of [[0, -1], [1, 0], [0, 1], [-1, 0]]) {
      const nb = getBuildingAt(state, w.x + dx, w.y + dy);
      if (nb && nb.team === team && nb.type === 'gate') {
        adjHasGate = true;
        break;
      }
    }
    if (!adjHasGate && getGateConversionInfo(state, w.x, w.y, team).canConvert) {
      convertWallToGate(state, team, w.x, w.y);
    }
  }
}

/**
 * Builds connected Stone Wall + Wall Gate perimeters around owned Centers (HQ & Towns)
 * inside guaranteed Line of Sight (Manhattan distance 2..3 from HQ/Town = <= vision 3).
 * All 3 Playstyles build walls; Defensive fortifies most aggressively.
 */
function fortifyCentersWithWalls(state, team, style, macro, intel, maxThisCall, minWoodFloor = 0, minCoinFloor = 0) {
  if (maxThisCall <= 0) return 0;
  const r = state.players[team].resources;
  const myForts = state.buildings.filter(b => b.team === team && (b.type === 'wall' || b.type === 'gate'));
  let currentWallCount = myForts.length;
  if (currentWallCount >= macro.maxWalls) return 0;

  // Prioritize frontier Towns closest to enemy base first (and threatened Centers), plus HQ
  const enemyAnchor = intel.expectedEnemyBase;
  const centers = [...macro.myCenters].sort((a, b) => {
    const aThreat = intel.knownEnemies.some(e => manhattan(e, a) <= 6) ? 1 : 0;
    const bThreat = intel.knownEnemies.some(e => manhattan(e, b) <= 6) ? 1 : 0;
    if (aThreat !== bThreat) return bThreat - aThreat;
    return manhattan(a, enemyAnchor) - manhattan(b, enemyAnchor);
  });

  const perCenterLimit = style === 'defensive' ? 6 : style === 'balanced' ? 4 : 2;
  let placedCount = 0;

  for (const c of centers) {
    if (placedCount >= maxThisCall || currentWallCount >= macro.maxWalls) break;
    const nearForts = state.buildings.filter(
      b => b.team === team && (b.type === 'wall' || b.type === 'gate') && manhattan(b, c) <= 4
    ).length;
    if (nearForts >= perCenterLimit) continue;

    const dirX = enemyAnchor.x >= c.x ? 1 : -1;
    const dirY = enemyAnchor.y >= c.y ? 1 : -1;

    // Straight horizontal bar at y = c.y + 2*dirY and straight vertical bar at x = c.x + 2*dirX.
    // Every tile is Manhattan distance 2 or 3 from Center `c` -> guaranteed inside HQ/Town vision (3)
    // and never orthogonally adjacent to `c` (leaves all 4 exit/heal tiles open)!
    const candidates = [
      { x: c.x, y: c.y + dirY * 2, makeGate: true, gateOrient: 'horizontal' },
      { x: c.x + dirX, y: c.y + dirY * 2, makeGate: false },
      { x: c.x - dirX, y: c.y + dirY * 2, makeGate: false },
      { x: c.x + dirX * 2, y: c.y, makeGate: true, gateOrient: 'vertical' },
      { x: c.x + dirX * 2, y: c.y + dirY, makeGate: false },
      { x: c.x + dirX * 2, y: c.y - dirY, makeGate: false },
      // Outer ring (dist 3..4, visible when Tower or garrison extends LoS)
      { x: c.x, y: c.y + dirY * 3, makeGate: true, gateOrient: 'horizontal' },
      { x: c.x + dirX, y: c.y + dirY * 3, makeGate: false },
      { x: c.x + dirX * 3, y: c.y, makeGate: true, gateOrient: 'vertical' },
      { x: c.x + dirX * 3, y: c.y + dirY, makeGate: false }
    ];

    for (const cand of candidates) {
      if (placedCount >= maxThisCall || currentWallCount >= macro.maxWalls) break;
      const wallCost = getEffectiveCost(state, team, BUILDING_TYPES.wall.cost);
      if (r.wood - wallCost.wood < minWoodFloor || r.coin - wallCost.coin < minCoinFloor) return placedCount;
      if (!canAfford(state, team, wallCost)) return placedCount;
      if (!canPlaceWallAt(state, team, cand.x, cand.y)) continue;
      if (wouldBreakAdjacentGate(state, team, cand.x, cand.y)) continue;

      const res = placeWall(state, team, cand.x, cand.y);
      if (res.ok) {
        placedCount++;
        currentWallCount++;
        if (cand.makeGate) {
          // Ensure vertical standalone gates use vertical wall shape before converting
          if (cand.gateOrient === 'vertical' && getWallConnectionMask(state, cand.x, cand.y, team) === 0) {
            flipWallOrientation(state, team, cand.x, cand.y);
            flipWallOrientation(state, team, cand.x, cand.y);
          }
          convertWallToGate(state, team, cand.x, cand.y);
        }
      }
    }
  }

  ensureStraightWallGates(state, team);
  return placedCount;
}

/**
 * Evaluates whether activating Greeks / Vikings pre-turn Commander Power yields strong immediate value.
 */
function maybeActivatePreTurnPower(state, team, diff, style, macro, intel, events) {
  const aiPlayer = state.players[team];
  if (aiPlayer.powerCooldown > 0 || state.day < diff.powerMinDay) return;

  const r = aiPlayer.resources;
  const totalRes = r.meat + r.wood + r.coin;

  if (aiPlayer.faction === 'greeks') {
    if (!diff.smartTactics) {
      if (totalRes >= (style === 'defensive' ? 6 : 7)) {
        const res = activateCommanderPower(state, team);
        if (res.ok) events.push({ kind: 'power', ...res });
      }
      return;
    }
    const openProd = state.buildings.filter(
      b => b.team === team && !b.underConstruction && !b.acted && BUILDING_TYPES[b.type].spawns.length > 0 && !getUnitAt(state, b.x, b.y)
    ).length;
    const readyBuilders = macro.villagers.filter(v => !v.acted).length;
    const highSpendingTurn =
      totalRes >= 7 &&
      ((openProd >= 2 && !macro.pop.atCap) ||
        (readyBuilders >= 1 && macro.buildQueue.length >= 1 && openProd >= 1) ||
        totalRes >= 12);
    if (highSpendingTurn) {
      const res = activateCommanderPower(state, team);
      if (res.ok) events.push({ kind: 'power', ...res });
    }
  } else if (aiPlayer.faction === 'vikings') {
    const myMelee = state.units.filter(
      u => u.team === team && !u.acted && !UNIT_TYPES[u.type].ranged && u.type !== 'villager' && !UNIT_TYPES[u.type].automated && (UNIT_TYPES[u.type].power || 0) > 0
    );
    if (myMelee.length === 0) return;

    // Count melee units actually able to reach a spotted enemy unit or building this turn!
    let strikersInReach = 0;
    let hqStriker = false;
    for (const u of myMelee) {
      const maxStrikeDist = (UNIT_TYPES[u.type].move || 0) + 1;
      const canHitUnit = intel.knownEnemies.some(eu => manhattan(u, eu) <= maxStrikeDist);
      const hitBldg = intel.knownEnemyBuildings.find(eb => manhattan(u, eb) <= maxStrikeDist);
      if (canHitUnit || hitBldg) {
        strikersInReach++;
        if (hitBldg && hitBldg.type === 'hq') hqStriker = true;
      }
    }

    const trigger = !diff.smartTactics
      ? strikersInReach >= 1
      : strikersInReach >= 2 || hqStriker;
    if (trigger) {
      const res = activateCommanderPower(state, team);
      if (res.ok) events.push({ kind: 'power', ...res });
    }
  }
}

function pickBestAttackTarget(state, attackerId, targets, isTower, diff, style) {
  let best = null;
  let bestScore = -Infinity;
  const focusMult = diff.focusFireWeight || 1.0;

  for (const t of targets) {
    const prev = previewCombat(state, attackerId, t.x, t.y, isTower);
    if (!prev) continue;
    const counterWeight = style === 'aggressive' ? 2.4 : style === 'defensive' ? 4.4 : 3.8;
    let score = prev.damage * 10 - prev.counterDamage * counterWeight;
    if (prev.defenderDestroyed) score += Math.round(54 * focusMult);
    if (!prev.isBuilding && prev.defenderEndHp > 0) {
      score += (10 - prev.defenderEndHp) * 2.8 * focusMult;
    }
    // Avoid suicide attacks where attacker dies for minimal damage on non-HQ targets
    if (!isTower && prev.attackerDestroyed && !prev.defenderDestroyed && prev.defenderType !== 'hq') {
      score -= 45;
    }
    if (prev.isBuilding && prev.defenderType === 'hq') score += 95;
    if (prev.isBuilding && prev.defenderType === 'grand_academy') score += 62;
    if (prev.isBuilding && prev.defenderType === 'town') score += 30;
    if (prev.isBuilding && prev.defenderType === 'tower') score += 32;
    if (prev.isBuilding && prev.defenderType === 'house') score += 24;
    if (prev.isBuilding && prev.defenderType === 'sheep_pasture') score += 22;
    if (!prev.isBuilding && (prev.defenderType === 'catapult' || prev.defenderType === 'trebuchet')) score += 34;
    if (!prev.isBuilding && (prev.defenderType === 'archer' || prev.defenderType === 'cavalry_archer' || prev.defenderType === 'ballista')) score += 20;
    if (!prev.isBuilding && prev.defenderType === 'donkey') score += 65;
    if (!prev.isBuilding && prev.defenderType === 'villager') {
      score += style === 'aggressive' ? 38 : diff.smartTactics ? 22 : 10;
    }
    if (score > bestScore) {
      bestScore = score;
      best = t;
    }
  }
  return best;
}

/**
 * Dedicated Scout Recon AI: sweeps unexplored Town sites & enemy base perimeter
 * from high-vision (Mountain) or stealth (Forest) tiles outside enemy melee threat range,
 * only striking undefended soft targets (Trade Donkeys, Villagers, low-HP ranged/siege).
 */
function handleAiScout(state, scout, enemyTeam, events, diff, style, intel, threats) {
  const { parent, stoppable, mergeable } = getReachableTiles(state, scout.id);

  // Check if an undefended soft target or lethal finish is immediately reachable
  const immediateTargets = getAttackTargets(state, scout.id, false);
  if (immediateTargets.length > 0) {
    const pick = pickBestAttackTarget(state, scout.id, immediateTargets, false, diff, style);
    if (pick) {
      const prev = previewCombat(state, scout.id, pick.x, pick.y, false);
      if (
        prev &&
        (prev.defenderDestroyed ||
          prev.defenderType === 'donkey' ||
          (prev.defenderType === 'villager' && prev.counterDamage <= 2))
      ) {
        const res = executeCombat(state, scout.id, pick.x, pick.y, false);
        if (res.ok) events.push({ kind: 'combat', combatResult: res.combatResult });
        return 1;
      }
    }
  }

  // Pick highest-value recon target: stale enemy base perimeter or unexplored town_sites
  const reconGoals = [];
  const baseAge = state.day - (intel.mem.lastScoutedEnemyBaseDay || 0);
  reconGoals.push({
    x: intel.expectedEnemyBase.x,
    y: intel.expectedEnemyBase.y,
    priority: baseAge >= 3 ? 28 : 14
  });

  for (let y = 0; y < state.size; y++) {
    for (let x = 0; x < state.size; x++) {
      if (state.grid[y][x] === 'town_site' && !getBuildingAt(state, x, y)) {
        const lastSeen = intel.mem.explored[`${x},${y}`] || 0;
        const age = state.day - lastSeen;
        if (lastSeen === 0 || age >= 3) {
          reconGoals.push({ x, y, priority: lastSeen === 0 ? 22 : 12 });
        }
      }
    }
  }

  // Exposed enemy Donkeys or Villagers outside heavy melee guard
  for (const eu of intel.knownEnemies) {
    if (eu.type === 'donkey' || (style === 'aggressive' && eu.type === 'villager')) {
      reconGoals.push({ x: eu.x, y: eu.y, priority: eu.type === 'donkey' ? 32 : 24 });
    }
  }

  let goal = reconGoals[0];
  let bestGoalVal = -Infinity;
  for (const g of reconGoals) {
    const val = g.priority * 3 - manhattan(scout, g);
    if (val > bestGoalVal) {
      bestGoalVal = val;
      goal = g;
    }
  }

  let bestDest = { x: scout.x, y: scout.y };
  let bestScore = -Infinity;

  for (const key of stoppable) {
    const [tx, ty] = key.split(',').map(Number);
    const occ = getUnitAt(state, tx, ty);
    if (occ && occ.id !== scout.id && !mergeable.has(key)) continue;
    if (mergeable.has(key) && scout.hp > 5) continue;

    const dGoal = Math.abs(tx - goal.x) + Math.abs(ty - goal.y);
    // Prefer staying 3-5 tiles from enemy base perimeter to observe safely without suiciding
    const idealDist = goal === reconGoals[0] ? Math.abs(dGoal - 4) : dGoal;
    let score = -idealDist * 4.2;

    const tId = state.grid[ty][tx];
    const tDef = TERRAIN_TYPES[tId];
    score += (tDef.visionBonus || 0) * 14 + (tDef.stealth ? 10 : 0) + tDef.stars * 2;

    // Bonus for revealing unexplored tiles around (tx, ty)
    let newlySeen = 0;
    for (const [dx, dy] of [[0, -3], [3, 0], [0, 3], [-3, 0], [2, 2], [-2, -2]]) {
      const rx = tx + dx;
      const ry = ty + dy;
      if (rx >= 0 && rx < state.size && ry >= 0 && ry < state.size && !intel.mem.explored[`${rx},${ry}`]) {
        newlySeen++;
      }
    }
    score += newlySeen * 4.5;

    // Avoid enemy melee & tower threat zones unless landing an opportunistic soft-target strike
    let softAdj = false;
    for (const [dx, dy] of [[0, -1], [1, 0], [0, 1], [-1, 0]]) {
      const eu = getUnitAt(state, tx + dx, ty + dy);
      if (eu && eu.team === enemyTeam && intel.visibleUnits.has(eu.id)) {
        if (eu.type === 'donkey' || eu.type === 'villager' || eu.hp <= 3 || UNIT_TYPES[eu.type]?.ranged) {
          score += eu.type === 'donkey' ? 70 : 42;
          softAdj = true;
        }
      }
    }

    if (!softAdj) {
      if (threats.meleeThreat.has(key)) score -= 42;
      if (threats.rangedThreat.has(key)) score -= 24;
    }

    if (score > bestScore) {
      bestScore = score;
      bestDest = { x: tx, y: ty };
    }
  }

  if (bestDest.x !== scout.x || bestDest.y !== scout.y) {
    const path = buildPath(parent, bestDest.x, bestDest.y);
    const mv = moveUnit(state, scout.id, bestDest.x, bestDest.y);
    if (mv.ok) {
      if (path.length > 1) {
        events.push({
          kind: 'move',
          unitId: scout.id,
          team: scout.team,
          path: mv.path || path,
          mergedIntoId: mv.mergedIntoId || null,
          newHp: mv.newHp || null
        });
      }
      if (mv.mergedIntoId || mv.loadedIntoWagon) return 0;
    }
  }

  if (!scout.acted) {
    const targets = getAttackTargets(state, scout.id, false);
    if (targets.length > 0) {
      const best = pickBestAttackTarget(state, scout.id, targets, false, diff, style);
      if (best) {
        const prev = previewCombat(state, scout.id, best.x, best.y, false);
        if (
          prev &&
          (prev.defenderDestroyed ||
            prev.defenderType === 'donkey' ||
            prev.defenderType === 'villager' ||
            prev.counterDamage <= 3)
        ) {
          const res = executeCombat(state, scout.id, best.x, best.y, false);
          if (res.ok) {
            events.push({ kind: 'combat', combatResult: res.combatResult });
            return 1;
          }
        }
      }
    }
    waitUnit(state, scout.id);
  }
  return 0;
}

/**
 * Organizes AI combat units into Playstyle-distinct Regiments:
 * - Defensive: Town & HQ Bastion Garrisons behind Walls/Towers until large critical-mass Siege Regiment forms (keeping Home Guard).
 * - Aggressive: Periodic multi-size Wave Regiments (Fast Raid 2-3, Mixed Strike 4, Heavy Siege 5-6) staged & launched cohesively.
 * - Balanced: Coordinated 3-5 unit Combined-Arms Town-Control & Push Squads.
 */
function assignRegimentPlan(state, team, combatUnits, diff, style, macro, intel) {
  const assignments = new Map(); // unitId -> { goal, posture: 'garrison'|'stage'|'attack'|'raid', anchorRadius, cohortCenter }
  if (combatUnits.length === 0) return assignments;

  const mem = intel.mem;
  const myHq = intel.myHq;
  const enemyBase = intel.expectedEnemyBase;

  // Determine primary offensive target from known intel (never cheating through Fog on smartTactics)
  const visibleEnemyHq = intel.knownEnemyBuildings.find(b => b.type === 'hq');
  const primaryEnemyAnchor = visibleEnemyHq || enemyBase;

  // Unclaimed or enemy-held town sites for regional control
  const contestedTowns = [];
  for (let y = 0; y < state.size; y++) {
    for (let x = 0; x < state.size; x++) {
      if (state.grid[y][x] !== 'town_site') continue;
      const b = getBuildingAt(state, x, y);
      if (!b || b.team !== team) {
        contestedTowns.push({ x, y, hasEnemyBldg: Boolean(b && b.team !== team) });
      }
    }
  }

  // Skirmish (Easy): simple direct posture without wave staging or strict bastion formations
  if (!diff.smartTactics) {
    const allEnemies = state.units.filter(u => u.team !== team);
    for (const u of combatUnits) {
      let goal = primaryEnemyAnchor;
      if (style === 'defensive' && combatUnits.length < 6) {
        const intruder = allEnemies.find(e => manhattan(e, myHq) <= Math.floor(state.size * 0.5));
        goal = intruder || {
          x: Math.round(myHq.x + (enemyBase.x - myHq.x) * 0.35),
          y: Math.round(myHq.y + (enemyBase.y - myHq.y) * 0.35)
        };
        assignments.set(u.id, { goal, posture: intruder ? 'attack' : 'garrison', anchorRadius: 3, cohortCenter: null });
      } else {
        let bestD = Infinity;
        for (const e of allEnemies) {
          const d = manhattan(u, e) - (style === 'aggressive' && e.type === 'villager' ? 3 : 0);
          if (d < bestD) {
            bestD = d;
            goal = e;
          }
        }
        assignments.set(u.id, { goal, posture: 'attack', anchorRadius: 2, cohortCenter: null });
      }
    }
    return assignments;
  }

  // Frontier Center (owned Town or HQ closest to enemy)
  const sortedCenters = [...macro.myCenters].sort((a, b) => manhattan(a, enemyBase) - manhattan(b, enemyBase));
  const frontCenter = sortedCenters[0] || myHq;

  // --- DEFENSIVE PLAYSTYLE: Bastion Garrisons around HQ & Towns + Critical-Mass Grand Regiment ---
  if (style === 'defensive') {
    const criticalMass = state.size >= 24 ? 10 : state.size >= 20 ? 8 : 7;
    const hasSiege = combatUnits.some(u => UNIT_TYPES[u.type]?.unitClass === 'siege');
    const launchGrandPush = combatUnits.length >= criticalMass && (hasSiege || combatUnits.length >= criticalMass + 2);

    // Check if any owned Center has an intruder within 7 tiles
    const threatenedCenter = sortedCenters.find(c =>
      intel.knownEnemies.some(eu => manhattan(eu, c) <= 7)
    );

    if (!launchGrandPush) {
      // Distribute garrison regiments across HQ and owned Towns (frontier Towns & threatened Centers get largest share)
      // Also allow a 2-unit escort toward a safe nearby unoccupied town_site on our half of the map
      const safeExpansionTown = contestedTowns
        .filter(t => !t.hasEnemyBldg && manhattan(t, myHq) < manhattan(t, enemyBase))
        .sort((a, b) => manhattan(a, frontCenter) - manhattan(b, frontCenter))[0];

      combatUnits.forEach((u, idx) => {
        if (threatenedCenter) {
          const nearestIntruder = [...intel.knownEnemies]
            .filter(eu => manhattan(eu, threatenedCenter) <= 8)
            .sort((a, b) => manhattan(a, threatenedCenter) - manhattan(b, threatenedCenter))[0];
          assignments.set(u.id, {
            goal: nearestIntruder || threatenedCenter,
            posture: nearestIntruder ? 'attack' : 'garrison',
            anchorRadius: 3,
            cohortCenter: threatenedCenter
          });
        } else if (safeExpansionTown && idx < 2 && combatUnits.length >= 4) {
          assignments.set(u.id, {
            goal: safeExpansionTown,
            posture: 'garrison',
            anchorRadius: 2,
            cohortCenter: safeExpansionTown
          });
        } else {
          // Weight frontier centers more heavily so forward Towns have visible regiments around them
          const centerPick = sortedCenters[idx % sortedCenters.length] || myHq;
          const dirX = Math.sign(enemyBase.x - centerPick.x);
          const dirY = Math.sign(enemyBase.y - centerPick.y);
          const bastionPost = {
            x: Math.max(0, Math.min(state.size - 1, centerPick.x + dirX * 2)),
            y: Math.max(0, Math.min(state.size - 1, centerPick.y + dirY * 2))
          };
          assignments.set(u.id, {
            goal: bastionPost,
            posture: 'garrison',
            anchorRadius: 3,
            cohortCenter: centerPick
          });
        }
      });
      return assignments;
    }

    // Grand Push Phase: keep 2-3 Home Guard units defending threatened/frontier Center, march the rest as 1 cohesive regiment!
    const homeGuardCount = Math.min(3, Math.max(2, Math.floor(combatUnits.length * 0.25)));
    const guardAnchor = threatenedCenter || frontCenter;
    const sortedByHomeDist = [...combatUnits].sort((a, b) => manhattan(a, guardAnchor) - manhattan(b, guardAnchor));
    const homeGuards = new Set(
      sortedByHomeDist
        .filter(u => UNIT_TYPES[u.type]?.unitClass !== 'siege')
        .slice(0, homeGuardCount)
        .map(u => u.id)
    );

    const pushers = combatUnits.filter(u => !homeGuards.has(u.id));
    const centroid = pushers.reduce(
      (acc, u) => ({ x: acc.x + u.x / pushers.length, y: acc.y + u.y / pushers.length }),
      { x: 0, y: 0 }
    );
    const pushTarget =
      intel.knownEnemyBuildings.sort((a, b) => manhattan(a, centroid) - manhattan(b, centroid))[0] ||
      intel.knownEnemies.sort((a, b) => manhattan(a, centroid) - manhattan(b, centroid))[0] ||
      primaryEnemyAnchor;

    for (const u of combatUnits) {
      if (homeGuards.has(u.id)) {
        const intruder = intel.knownEnemies.find(eu => manhattan(eu, guardAnchor) <= 7);
        assignments.set(u.id, {
          goal: intruder || guardAnchor,
          posture: intruder ? 'attack' : 'garrison',
          anchorRadius: 3,
          cohortCenter: guardAnchor
        });
      } else {
        assignments.set(u.id, {
          goal: pushTarget,
          posture: 'attack',
          anchorRadius: 3,
          cohortCenter: { x: Math.round(centroid.x), y: Math.round(centroid.y) }
        });
      }
    }
    return assignments;
  }

  // --- AGGRESSIVE PLAYSTYLE: Periodic Diverse Wave Regiments (Raid 2-3 / Strike 4 / Heavy Siege 5-6) ---
  if (style === 'aggressive') {
    const waveProfiles = [
      { kind: 'raid', minSize: 2 },
      { kind: 'strike', minSize: 4 },
      { kind: 'heavy', minSize: state.size >= 20 ? 5 : 4 }
    ];
    const curProfile = waveProfiles[mem.waveStep % waveProfiles.length];

    const rallyPoint = {
      x: Math.max(1, Math.min(state.size - 2, Math.round(frontCenter.x + (enemyBase.x - frontCenter.x) * 0.32))),
      y: Math.max(1, Math.min(state.size - 2, Math.round(frontCenter.y + (enemyBase.y - frontCenter.y) * 0.32)))
    };

    const activeSet = new Set(mem.activeWaveIds);
    const nonScoutCombat = combatUnits.filter(u => u.type !== 'scout');
    const unassigned = nonScoutCombat.filter(u => !activeSet.has(u.id));

    // Scramble immediately if base is under attack OR promote staged units into a new cohesive regiment once minSize is met!
    if (macro.baseThreatened || unassigned.length >= curProfile.minSize) {
      for (const u of unassigned) {
        activeSet.add(u.id);
        u.waveRole = curProfile.kind;
      }
      mem.activeWaveIds = [...activeSet];
      if (!macro.baseThreatened) {
        mem.waveStep = (mem.waveStep + 1) % waveProfiles.length;
      }
    }

    const activeUnits = nonScoutCombat.filter(u => activeSet.has(u.id));
    const waveCentroid =
      activeUnits.length > 0
        ? {
            x: Math.round(activeUnits.reduce((s, u) => s + u.x, 0) / activeUnits.length),
            y: Math.round(activeUnits.reduce((s, u) => s + u.y, 0) / activeUnits.length)
          }
        : rallyPoint;

    // Pick soft raid targets (Villagers / Donkeys / exposed Houses/Towns) vs main assault target
    const raidTarget =
      intel.knownEnemies
        .filter(e => e.type === 'donkey' || e.type === 'villager')
        .sort((a, b) => manhattan(a, frontCenter) - manhattan(b, frontCenter))[0] ||
      contestedTowns.filter(t => t.hasEnemyBldg)[0] ||
      contestedTowns[0] ||
      primaryEnemyAnchor;

    const assaultTarget =
      (macro.baseThreatened &&
        intel.knownEnemies.sort((a, b) => manhattan(a, frontCenter) - manhattan(b, frontCenter))[0]) ||
      intel.knownEnemies.sort((a, b) => manhattan(a, waveCentroid) - manhattan(b, waveCentroid))[0] ||
      intel.knownEnemyBuildings.sort((a, b) => manhattan(a, waveCentroid) - manhattan(b, waveCentroid))[0] ||
      primaryEnemyAnchor;

    for (const u of nonScoutCombat) {
      if (!activeSet.has(u.id)) {
        // Stage at forward rally point until wave regiment reaches full size
        assignments.set(u.id, {
          goal: rallyPoint,
          posture: 'stage',
          anchorRadius: 2,
          cohortCenter: rallyPoint
        });
      } else {
        const isFastRaider =
          (u.waveRole === 'raid' || u.type === 'cavalry') &&
          UNIT_TYPES[u.type]?.unitClass === 'stable' &&
          !macro.baseThreatened;
        assignments.set(u.id, {
          goal: isFastRaider ? raidTarget : assaultTarget,
          posture: isFastRaider ? 'raid' : 'attack',
          anchorRadius: 3,
          cohortCenter: isFastRaider ? null : waveCentroid
        });
      }
    }
    return assignments;
  }

  // --- BALANCED PLAYSTYLE: Combined-Arms Town-Control & Coordinated 4+ Push Squads ---
  const rallyPoint = {
    x: Math.max(1, Math.min(state.size - 2, Math.round(frontCenter.x + (enemyBase.x - frontCenter.x) * 0.3))),
    y: Math.max(1, Math.min(state.size - 2, Math.round(frontCenter.y + (enemyBase.y - frontCenter.y) * 0.3)))
  };
  const nearestTownTarget = contestedTowns.sort((a, b) => manhattan(a, frontCenter) - manhattan(b, frontCenter))[0];
  const nonScout = combatUnits.filter(u => u.type !== 'scout');

  if (macro.baseThreatened) {
    const threat = intel.knownEnemies.sort((a, b) => manhattan(a, frontCenter) - manhattan(b, frontCenter))[0] || frontCenter;
    for (const u of nonScout) {
      assignments.set(u.id, { goal: threat, posture: 'attack', anchorRadius: 3, cohortCenter: frontCenter });
    }
    return assignments;
  }

  if (nonScout.length < 4) {
    const holdGoal = nearestTownTarget && manhattan(nearestTownTarget, myHq) <= state.size ? nearestTownTarget : rallyPoint;
    for (const u of nonScout) {
      assignments.set(u.id, { goal: holdGoal, posture: 'stage', anchorRadius: 2, cohortCenter: holdGoal });
    }
    return assignments;
  }

  const centroid = {
    x: Math.round(nonScout.reduce((s, u) => s + u.x, 0) / nonScout.length),
    y: Math.round(nonScout.reduce((s, u) => s + u.y, 0) / nonScout.length)
  };
  const balancedGoal =
    (nearestTownTarget && macro.ownedTowns < 2 ? nearestTownTarget : null) ||
    intel.knownEnemies.sort((a, b) => manhattan(a, centroid) - manhattan(b, centroid))[0] ||
    intel.knownEnemyBuildings.sort((a, b) => manhattan(a, centroid) - manhattan(b, centroid))[0] ||
    primaryEnemyAnchor;

  for (const u of nonScout) {
    assignments.set(u.id, {
      goal: balancedGoal,
      posture: 'attack',
      anchorRadius: 3,
      cohortCenter: centroid
    });
  }
  return assignments;
}

/**
 * Handles Wagon transport movement, Soldier ferrying, and forward drop-offs.
 */
function handleAiWagon(state, wagon, events, macro, intel, threats) {
  const enemyBase = intel.expectedEnemyBase;
  const frontCenter =
    [...macro.myCenters].sort((a, b) => manhattan(a, enemyBase) - manhattan(b, enemyBase))[0] || intel.myHq;
  const dropGoal = {
    x: Math.max(1, Math.min(state.size - 2, Math.round(frontCenter.x + (enemyBase.x - frontCenter.x) * 0.48))),
    y: Math.max(1, Math.min(state.size - 2, Math.round(frontCenter.y + (enemyBase.y - frontCenter.y) * 0.48)))
  };

  const { parent, stoppable } = getReachableTiles(state, wagon.id);
  const hasCargo = Array.isArray(wagon.cargo) && wagon.cargo.length > 0;
  const rearSoldier = !hasCargo
    ? state.units
        .filter(
          u =>
            u.team === wagon.team &&
            UNIT_TYPES[u.type]?.unitClass === 'soldier' &&
            manhattan(u, enemyBase) > manhattan(dropGoal, enemyBase) + 4
        )
        .sort((a, b) => manhattan(a, wagon) - manhattan(b, wagon))[0]
    : null;

  const target = hasCargo ? dropGoal : rearSoldier || frontCenter;
  let bestDest = { x: wagon.x, y: wagon.y };
  let bestScore = -Infinity;

  for (const key of stoppable) {
    const [tx, ty] = key.split(',').map(Number);
    const occ = getUnitAt(state, tx, ty);
    if (occ && occ.id !== wagon.id) continue;
    let score = -(Math.abs(tx - target.x) + Math.abs(ty - target.y)) * 4;
    if (threats.meleeThreat.has(key)) score -= 35;
    if (threats.rangedThreat.has(key)) score -= 22;
    const bHere = getBuildingAt(state, tx, ty);
    if (bHere && BUILDING_TYPES[bHere.type]?.spawns?.length > 0) score -= 18;
    if (score > bestScore) {
      bestScore = score;
      bestDest = { x: tx, y: ty };
    }
  }

  if (bestDest.x !== wagon.x || bestDest.y !== wagon.y) {
    const path = buildPath(parent, bestDest.x, bestDest.y);
    const mv = moveUnit(state, wagon.id, bestDest.x, bestDest.y);
    if (mv.ok && path.length > 1) {
      events.push({ kind: 'move', unitId: wagon.id, team: wagon.team, path: mv.path || path });
    }
  }

  // Unload passengers when near the front or near spotted enemies
  if (hasCargo && (manhattan(wagon, dropGoal) <= 4 || intel.knownEnemies.some(e => manhattan(e, wagon) <= 5))) {
    while (wagon.cargo.length > 0) {
      const drops = getWagonDropTiles(state, wagon.id);
      if (drops.length === 0) break;
      drops.sort((a, b) => manhattan(a, enemyBase) - manhattan(b, enemyBase));
      const res = unloadWagon(state, wagon.id, 0, drops[0].x, drops[0].y);
      if (!res.ok) break;
    }
  }

  if (!wagon.acted) waitUnit(state, wagon.id);
}

/**
 * Executes tactical movement, wounded unit combining/retreat, formation positioning, and focus-fire combat.
 * Returns number of combat attacks executed (0 or 1).
 */
function handleAiCombatUnit(state, unit, enemyTeam, events, diff, style, plan, macro, intel, threats) {
  const uDef = UNIT_TYPES[unit.type];
  if (unit.type === 'wagon') {
    handleAiWagon(state, unit, events, macro, intel, threats);
    return 0;
  }
  if (unit.type === 'scout' && diff.smartTactics) {
    return handleAiScout(state, unit, enemyTeam, events, diff, style, intel, threats);
  }

  // Ranged unit (Archer / Catapult): if a visible target is ALREADY in range, fire without moving!
  if (uDef.ranged) {
    const immediateTargets = getAttackTargets(state, unit.id, false);
    if (immediateTargets.length > 0) {
      const best = pickBestAttackTarget(state, unit.id, immediateTargets, false, diff, style);
      if (best) {
        const res = executeCombat(state, unit.id, best.x, best.y, false);
        if (res.ok) {
          events.push({ kind: 'combat', combatResult: res.combatResult });
          return 1;
        }
      }
    }
  }

  const { parent, stoppable, mergeable } = getReachableTiles(state, unit.id);
  const unitCostVal = (uDef.cost.meat || 0) + (uDef.cost.coin || 0);
  const shouldRetreatToHeal =
    diff.smartTactics && unit.hp <= 3 && unitCostVal >= 5 && macro.myCenters.length > 0;

  let goal = plan?.goal || intel.expectedEnemyBase;
  const posture = plan?.posture || 'attack';
  const cohortCenter = plan?.cohortCenter || null;

  if (shouldRetreatToHeal) {
    goal = [...macro.myCenters].sort((a, b) => manhattan(a, unit) - manhattan(b, unit))[0];
  } else if (uDef.unitClass === 'siege' && intel.knownEnemyBuildings.length > 0 && posture === 'attack') {
    goal = [...intel.knownEnemyBuildings].sort((a, b) => manhattan(a, unit) - manhattan(b, unit))[0];
  }

  const distWeight =
    posture === 'garrison' || posture === 'stage'
      ? 3.8
      : style === 'aggressive'
      ? 5.0
      : style === 'defensive'
      ? 3.6
      : 4.2;
  const coverWeight = style === 'defensive' ? 3.2 : style === 'aggressive' ? 1.3 : 2.0;

  // Opportunistic Wagon boarding for rear Soldiers far from the front on Medium/Large maps
  const nearbyWagon =
    diff.smartTactics &&
    uDef.unitClass === 'soldier' &&
    state.size >= 20 &&
    manhattan(unit, goal) >= 10
      ? state.units.find(
          w =>
            w.team === unit.team &&
            w.type === 'wagon' &&
            (w.cargo?.length || 0) < UNIT_TYPES.wagon.capacity &&
            manhattan(w, unit) <= uDef.move
        )
      : null;

  let bestDest = { x: unit.x, y: unit.y };
  let bestTileScore = -Infinity;

  for (const key of stoppable) {
    const [tx, ty] = key.split(',').map(Number);
    const occ = getUnitAt(state, tx, ty);

    // Handle Wagon boarding or Wounded Same-Type Combining
    if (occ && occ.id !== unit.id) {
      if (nearbyWagon && occ.id === nearbyWagon.id) {
        const wagonScore = 45 - manhattan(occ, goal) * distWeight;
        if (wagonScore > bestTileScore) {
          bestTileScore = wagonScore;
          bestDest = { x: tx, y: ty };
        }
        continue;
      }
      if (diff.smartTactics && mergeable.has(key) && unit.hp <= 5 && occ.hp <= 7 && unit.hp + occ.hp <= 13) {
        const prevJoin = previewUnitCombine(unit, occ, state);
        const joinScore = 58 + (prevJoin.newHp - Math.max(unit.hp, occ.hp)) * 4 - manhattan(occ, goal) * 2.5;
        if (joinScore > bestTileScore) {
          bestTileScore = joinScore;
          bestDest = { x: tx, y: ty };
        }
      }
      continue;
    }

    const dGoal = Math.abs(tx - goal.x) + Math.abs(ty - goal.y);
    let score = -dGoal * distWeight;
    score += TERRAIN_TYPES[state.grid[ty][tx]].stars * coverWeight;

    // Regiment cohesion: keep advancing squadmates together instead of trickling 1-by-1
    if (diff.smartTactics && cohortCenter && !shouldRetreatToHeal) {
      const dCohort = Math.abs(tx - cohortCenter.x) + Math.abs(ty - cohortCenter.y);
      if (posture === 'garrison' || posture === 'stage') {
        const rad = plan?.anchorRadius || 3;
        if (dCohort <= rad) score += 14;
        else score -= (dCohort - rad) * 3.5;
      } else if (dCohort > 4) {
        score -= (dCohort - 4) * 2.4;
      }
    }

    const bHere = getBuildingAt(state, tx, ty);
    // Defensive garrisons love holding Wall Gates (+cover & choking enemy melee)
    if (bHere && bHere.team === unit.team && bHere.type === 'gate' && !uDef.ranged) {
      score += style === 'defensive' ? 18 : 10;
    }

    if (!uDef.ranged) {
      let hasAttackHere = false;
      for (const [dx, dy] of [[0, -1], [1, 0], [0, 1], [-1, 0]]) {
        const ax = tx + dx;
        const ay = ty + dy;
        const eu = getUnitAt(state, ax, ay);
        const eb = getBuildingAt(state, ax, ay);
        if (eu && eu.team === enemyTeam && intel.visibleUnits.has(eu.id)) {
          hasAttackHere = true;
          // Do not break garrison formation for distant bait if Defensive garrisoning unless enemy is close
          if (posture === 'garrison' && cohortCenter && manhattan(eu, cohortCenter) > 8) {
            score += 18;
          } else {
            score += 66 + (10 - eu.hp) * 2.8 * (diff.focusFireWeight || 1);
            if (eu.type === 'donkey') score += 45;
            if ((style === 'aggressive' || posture === 'raid') && eu.type === 'villager') score += 32;
          }
        } else if (eb && eb.team === enemyTeam) {
          hasAttackHere = true;
          score += eb.type === 'hq' ? 98 : uDef.unitClass === 'siege' ? 74 : 28;
        }
      }
      if (shouldRetreatToHeal && !hasAttackHere && threats.meleeThreat.has(key)) {
        score -= 40;
      }
    } else {
      // Ranged units (Archer / Catapult): position at firing range (minRange..maxRange) BEHIND melee/walls & OUT of melee threat!
      let bestTargetBand = false;
      for (const eu of intel.knownEnemies) {
        const d = Math.abs(tx - eu.x) + Math.abs(ty - eu.y);
        if (d >= uDef.minRange && d <= uDef.maxRange) {
          score += 26 + (10 - eu.hp) * 1.5;
          bestTargetBand = true;
          break;
        } else if (d === 1) {
          score -= 22; // Dead-zone adjacent to enemy!
        }
      }
      if (!bestTargetBand && uDef.unitClass === 'siege') {
        for (const eb of intel.knownEnemyBuildings) {
          const d = Math.abs(tx - eb.x) + Math.abs(ty - eb.y);
          if (d >= uDef.minRange && d <= uDef.maxRange) {
            score += eb.type === 'hq' ? 42 : 32;
            break;
          }
        }
      } else if (!bestTargetBand && dGoal >= uDef.minRange && dGoal <= uDef.maxRange) {
        score += 20;
      }

      if (diff.smartTactics) {
        if (threats.meleeThreat.has(key)) score -= 34;
        if (threats.rangedThreat.has(key) && unit.hp <= 5) score -= 18;
        // Bonus for standing behind an adjacent friendly melee unit or Stone Wall
        for (const [dx, dy] of [[0, -1], [1, 0], [0, 1], [-1, 0]]) {
          const ally = getUnitAt(state, tx + dx, ty + dy);
          const adjB = getBuildingAt(state, tx + dx, ty + dy);
          if (
            (ally && ally.team === unit.team && !UNIT_TYPES[ally.type]?.ranged && ally.type !== 'villager') ||
            (adjB && adjB.team === unit.team && (adjB.type === 'wall' || adjB.type === 'gate'))
          ) {
            score += 8;
            break;
          }
        }
      }
    }

    // Avoid blocking own production buildings when healthy; seek HQ/Town healing when wounded
    if (bHere && bHere.team === unit.team && BUILDING_TYPES[bHere.type].spawns.length > 0) {
      score += shouldRetreatToHeal ? 26 : unit.hp >= 8 ? -16 : -4;
    } else if (!bHere && unit.hp <= 6) {
      for (const [dx, dy] of [[0, -1], [1, 0], [0, 1], [-1, 0]]) {
        const nb = getBuildingAt(state, tx + dx, ty + dy);
        if (nb && nb.team === unit.team && !nb.underConstruction && (BUILDING_TYPES[nb.type]?.adjacentHeals || 0) > 0) {
          score += shouldRetreatToHeal ? 32 : 12;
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
    if (mv.ok) {
      if (path.length > 1) {
        events.push({
          kind: 'move',
          unitId: unit.id,
          team: unit.team,
          path: mv.path || path,
          mergedIntoId: mv.mergedIntoId || null,
          loadedIntoWagon: mv.loadedIntoWagon || null,
          newHp: mv.newHp || null
        });
      }
      if (mv.mergedIntoId || mv.loadedIntoWagon) return 0;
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
          return 1;
        }
      }
    }
    waitUnit(state, unit.id);
  }
  return 0;
}

/**
 * Coordinated Multi-Villager Macro:
 * - Eliminates harvest-lock: designated builders step off resources whenever affordable builds/Towns/repairs need them.
 * - Reserves destinations & build types across Villagers so two Villagers don't chase the same tile or duplicate builds.
 * - Builds around owned forward Towns as well as HQ, and clears Baby/Forest/Food tiles when Prairie near base fills up.
 * - Balances harvesting across Meat, Wood, and Coin based on live economy scarcity.
 */
function runAiVillagers(state, team, events, diff, style, macro, intel, threats) {
  const villagers = state.units.filter(u => u.team === team && u.type === 'villager' && !u.acted);
  if (villagers.length === 0) return;

  const canBuildType = type =>
    isBuildingUnlockedForTeam(state, team, type) &&
    canAfford(state, team, getEffectiveBuildingCost(state, team, type));
  const hasDeepVein = hasTech(state, team, 'eco_7');

  const enemyBase = intel.expectedEnemyBase;
  const claimedTiles = new Set();
  const pendingBuildQueue = [...macro.buildQueue];

  // Count affordable pending jobs & locate nearest safe unclaimed Town site for a dedicated Pioneer Villager
  const affordableQueueJobs = pendingBuildQueue.filter(t => canBuildType(t)).length;
  const unclaimedTownList = [];
  for (let y = 0; y < state.size; y++) {
    for (let x = 0; x < state.size; x++) {
      if (state.grid[y][x] === 'town_site' && !getBuildingAt(state, x, y)) {
        const occ = getUnitAt(state, x, y);
        if (occ && (occ.team !== team || occ.type !== 'villager')) continue;
        if (diff.smartTactics && threats.meleeThreat.has(`${x},${y}`)) continue;
        unclaimedTownList.push({ x, y });
      }
    }
  }
  let unclaimedTownSites = unclaimedTownList.length;

  // On Veteran/Emperor, once 1st Barracks exists and >= 3 Villagers are active, assign closest Villager as Pioneer to claim nearest Town
  // (Defensive fortifies each owned HQ/Town with at least 1 Guard Tower first before chaining another Town expansion)
  const pendingTownUnderConstruction = state.buildings.some(
    b => b.team === team && b.type === 'town' && b.underConstruction
  );
  const defensiveNeedsTowerFirst =
    style === 'defensive' && macro.canAddTower && macro.towerCount < macro.centers;
  const needsCoreStablesFirst =
    (style === 'aggressive' || macro.ownedTowns >= 1) && macro.stablesCount === 0 && state.day >= 4;
  let pioneerVillagerId = null;
  let pioneerTownSite = null;
  if (
    diff.smartTactics &&
    macro.barracksCount >= 1 &&
    villagers.length >= 3 &&
    unclaimedTownList.length > 0 &&
    !pendingTownUnderConstruction &&
    !defensiveNeedsTowerFirst &&
    !needsCoreStablesFirst
  ) {
    unclaimedTownList.sort((a, b) => {
      const da = Math.min(...macro.myCenters.map(c => manhattan(a, c)));
      const db = Math.min(...macro.myCenters.map(c => manhattan(b, c)));
      return da - db;
    });
    const bestSite = unclaimedTownList[0];
    const minCenterDist = Math.min(...macro.myCenters.map(c => manhattan(bestSite, c)));
    if (minCenterDist <= Math.max(10, Math.floor(state.size * 0.65))) {
      pioneerTownSite = bestSite;
      const closestV = [...villagers].sort((a, b) => manhattan(a, bestSite) - manhattan(b, bestSite))[0];
      if (closestV) pioneerVillagerId = closestV.id;
    }
  }

  const urgentDamagedBldgs = state.buildings.filter(
    b =>
      b.team === team &&
      !b.underConstruction &&
      !b.underRepair &&
      !BUILDING_TYPES[b.type]?.impassable &&
      !BUILDING_TYPES[b.type]?.unrepairable &&
      b.hp <= (b.maxHp || BUILDING_TYPES[b.type].hp) * 0.72 &&
      canAfford(state, team, getBuildingRepairCost(state, team, b))
  ).length;

  const nonHarvesters = villagers.filter(v => !v.harvesting).length;
  const totalBuilderDemand =
    affordableQueueJobs + (canBuildType('town') && unclaimedTownSites > 0 ? 1 : 0) + urgentDamagedBldgs;
  let harvestersAllowedToBreakOff = Math.max(
    0,
    Math.min(villagers.length >= 5 ? 2 : 1, totalBuilderDemand - nonHarvesters)
  );

  // Pioneer & non-harvesting Villagers act first so existing harvesters stay put unless needed as builders
  villagers.sort((a, b) => {
    if (a.id === pioneerVillagerId) return -1;
    if (b.id === pioneerVillagerId) return 1;
    return Number(a.harvesting) - Number(b.harvesting);
  });

  // Track live resource harvesters for balanced Meat / Wood / Coin allocation
  const activeHarvesters = { meat: 0, wood: 0, coin: 0 };
  for (const u of state.units) {
    if (u.team === team && u.type === 'villager' && u.harvesting && !getBuildingAt(state, u.x, u.y)) {
      const res = TERRAIN_TYPES[state.grid[u.y][u.x]]?.resource;
      if (res) activeHarvesters[res]++;
    }
  }

  for (const villager of villagers) {
    if (state.winner || villager.acted) continue;
    const isPioneer = villager.id === pioneerVillagerId && pioneerTownSite !== null;

    // Immediate standing repair if on a damaged friendly building
    const standingRepair = getRepairableBuildingForVillager(state, villager.id);
    if (standingRepair && standingRepair.affordable && !macro.needsHousingUrgently) {
      startVillagerRepair(state, villager.id);
      continue;
    }

    // Pick next affordable desired structure from shared build queue
    const desiredIdx = pendingBuildQueue.findIndex(type => {
      if (!canBuildType(type)) return false;
      if ((BUILDING_TYPES[type].popCost || 0) > 0) {
        const curPop = getPopulationStatus(state, team);
        if (curPop.current + BUILDING_TYPES[type].popCost > curPop.cap) return false;
      }
      return true;
    });
    const desiredBuild = desiredIdx >= 0 ? pendingBuildQueue[desiredIdx] : null;
    const canAffordTown = canBuildType('town');

    const curTerrain = state.grid[villager.y][villager.x];
    const onResourceTile = Boolean(TERRAIN_TYPES[curTerrain]?.resource) && !getBuildingAt(state, villager.x, villager.y);
    const tileSafe = !diff.smartTactics || !threats.meleeThreat.has(`${villager.x},${villager.y}`);

    if (onResourceTile && tileSafe) {
      const mustBreakOff =
        isPioneer ||
        (macro.needsHousingUrgently && desiredBuild === 'house') ||
        (macro.barracksCount === 0 && desiredBuild === 'barracks') ||
        (harvestersAllowedToBreakOff > 0 && (desiredBuild || (canAffordTown && unclaimedTownSites > 0)));
      if (!mustBreakOff) {
        if (!villager.harvesting) {
          const res = TERRAIN_TYPES[curTerrain].resource;
          if (res) activeHarvesters[res]++;
        }
        startVillagerHarvest(state, villager.id);
        continue;
      }
      if (villager.harvesting) {
        const prevRes = TERRAIN_TYPES[curTerrain].resource;
        if (prevRes && activeHarvesters[prevRes] > 0) activeHarvesters[prevRes]--;
        if (!isPioneer) {
          harvestersAllowedToBreakOff = Math.max(0, harvestersAllowedToBreakOff - 1);
        }
      }
    }

    // Compute dynamic resource preference weights so Villagers spread across Wood, Meat, and Coin
    const r = state.players[team].resources;
    const resNeedBonus = {
      wood:
        (r.wood <= 3 ? 16 : r.wood <= 6 ? 8 : 2) -
        activeHarvesters.wood * 6 +
        (activeHarvesters.wood === 0 ? 16 : 0) +
        (macro.barracksCount === 0 ? 10 : 0),
      meat:
        (r.meat <= 3 ? 16 : r.meat <= 6 ? 8 : 3) -
        activeHarvesters.meat * 6 +
        (activeHarvesters.meat === 0 ? 14 : 0) +
        (macro.barracksCount > 0 ? 6 : 0),
      coin:
        (r.coin <= 3 ? 18 : r.coin <= 6 ? 9 : 4) -
        activeHarvesters.coin * 6 +
        (activeHarvesters.coin === 0 ? 16 : 0)
    };

    const { parent, stoppable } = getReachableTiles(state, villager.id);
    const goals = [];
    for (let y = 0; y < state.size; y++) {
      for (let x = 0; x < state.size; x++) {
        const gKey = `${x},${y}`;
        if (claimedTiles.has(gKey)) continue;
        if (diff.smartTactics && threats.meleeThreat.has(gKey)) continue;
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
            bAt.hp <= (bAt.maxHp || BUILDING_TYPES[bAt.type].hp) * 0.72 &&
            canAfford(state, team, getBuildingRepairCost(state, team, bAt))
          ) {
            goals.push({ x, y, priority: bAt.type === 'hq' ? 28 : bAt.type === 'grand_academy' ? 24 : 16 });
          } else if (
            bAt.type === 'sheep_pasture' &&
            bAt.team === team &&
            !bAt.underConstruction &&
            (bAt.meatCharges || 0) >= 4
          ) {
            goals.push({ x, y, priority: 12 + Math.max(0, resNeedBonus.meat || 0) * 0.35 });
          }
          continue;
        }
        const t = state.grid[y][x];
        const tDef = TERRAIN_TYPES[t];
        if (t === 'town_site') {
          goals.push({ x, y, priority: canAffordTown ? 24 : 14 });
        } else if (tDef?.resource) {
          goals.push({ x, y, priority: 10 + Math.max(0, resNeedBonus[tDef.resource] || 0) * 0.35 });
        } else if (hasDeepVein && t === 'mountain_plain' && getDeepVeinCharges(state, team, x, y) > 0) {
          goals.push({ x, y, priority: 11 + Math.max(0, resNeedBonus.coin || 0) * 0.35 });
        }
      }
    }

    let chosen = { x: villager.x, y: villager.y };
    let bestScore = -Infinity;

    for (const key of stoppable) {
      if (claimedTiles.has(key) && key !== `${villager.x},${villager.y}`) continue;
      const [tx, ty] = key.split(',').map(Number);
      const occ = getUnitAt(state, tx, ty);
      if (occ && occ.id !== villager.id) continue;

      const threatPenalty = diff.smartTactics
        ? (threats.meleeThreat.has(key) ? -55 : 0) + (threats.rangedThreat.has(key) ? -25 : 0)
        : 0;

      const bHere = getBuildingAt(state, tx, ty);
      if (bHere) {
        if (
          bHere.team === team &&
          !bHere.underConstruction &&
          !bHere.underRepair &&
          !BUILDING_TYPES[bHere.type]?.impassable &&
          !BUILDING_TYPES[bHere.type]?.unrepairable &&
          bHere.hp <= (bHere.maxHp || BUILDING_TYPES[bHere.type].hp) * 0.72 &&
          canAfford(state, team, getBuildingRepairCost(state, team, bHere))
        ) {
          const repScore = (bHere.type === 'hq' ? 125 : bHere.type === 'grand_academy' ? 112 : 88) + threatPenalty;
          if (repScore > bestScore) {
            bestScore = repScore;
            chosen = { x: tx, y: ty };
          }
        } else if (
          bHere.type === 'sheep_pasture' &&
          bHere.team === team &&
          !bHere.underConstruction &&
          (bHere.meatCharges || 0) >= 4
        ) {
          const pastureScore = 68 + (resNeedBonus.meat || 0) + (bHere.meatCharges || 0) * 1.1 + threatPenalty;
          if (pastureScore > bestScore) {
            bestScore = pastureScore;
            chosen = { x: tx, y: ty };
          }
        }
        continue;
      }

      const t = state.grid[ty][tx];
      const tDef = TERRAIN_TYPES[t];
      let score = threatPenalty;

      if (t === 'town_site' && canAffordTown) {
        score += 118;
      } else if (desiredBuild && (t === 'prairie' || Boolean(tDef?.natureCategory))) {
        // Nearest owned Center (HQ or completed Town); expansion buildings prefer forward Towns too!
        const nearestCenter = [...macro.myCenters].sort(
          (a, b) => Math.abs(a.x - tx) + Math.abs(a.y - ty) - (Math.abs(b.x - tx) + Math.abs(b.y - ty))
        )[0] || intel.myHq;
        const dCenter = Math.abs(tx - nearestCenter.x) + Math.abs(ty - nearestCenter.y);
        const clearPenalty = t === 'prairie' ? 0 : tDef?.isBaby ? 5 : 16;

        if (desiredBuild === 'house') {
          // Tuck Houses safely near HQ/Towns (avoiding immediate frontline choke tiles)
          if (dCenter >= 1 && dCenter <= 6) {
            score += 98 - dCenter * 2 - clearPenalty;
          }
        } else if (desiredBuild === 'grand_academy') {
          // Tuck Grand Academy safely near HQ (cannot be rebuilt if lost!)
          const dHq = Math.abs(tx - intel.myHq.x) + Math.abs(ty - intel.myHq.y);
          if (dHq >= 1 && dHq <= 4) {
            score += 108 - dHq * 3 - clearPenalty;
          }
        } else if (desiredBuild === 'sheep_pasture') {
          if (dCenter >= 1 && dCenter <= 5) {
            score += 86 - dCenter * 2 - clearPenalty;
          }
        } else if (desiredBuild === 'tower') {
          // Place Guard Towers 2-4 tiles around HQ or owned Towns facing the enemy (behind walls!)
          const towardEnemy =
            manhattan(nearestCenter, enemyBase) - (Math.abs(tx - enemyBase.x) + Math.abs(ty - enemyBase.y));
          if (dCenter >= 1 && dCenter <= 4 && towardEnemy >= 0) {
            score += 92 + towardEnemy * 2.5 - clearPenalty;
            if (nearestCenter.type === 'town') score += 6; // Ensure captured Towns get tower coverage too
          }
        } else if (dCenter >= 2 && dCenter <= 5) {
          // Barracks / Stables / Workshop: place near HQ first, and near forward Towns for 2nd/3rd expansions
          const isExpansion =
            (desiredBuild === 'barracks' && macro.barracksCount >= 1) ||
            (desiredBuild === 'stables' && macro.stablesCount >= 1) ||
            (desiredBuild === 'workshop' && macro.workshopCount >= 1);
          score += 88 - dCenter * 2.5 - clearPenalty + (isExpansion && nearestCenter.type === 'town' ? 10 : 0);
        }
      }

      if (isPioneer && pioneerTownSite) {
        const dPioneer = Math.abs(tx - pioneerTownSite.x) + Math.abs(ty - pioneerTownSite.y);
        score += 124 - dPioneer * 7;
      } else if (tDef?.resource) {
        const chargeBonus = state.resourceExhaustion !== false ? getTileCharges(state, tx, ty) * 0.4 : 0;
        score += 64 + (resNeedBonus[tDef.resource] || 0) + chargeBonus;
      } else if (hasDeepVein && t === 'mountain_plain' && getDeepVeinCharges(state, team, tx, ty) > 0) {
        score += 66 + (resNeedBonus.coin || 0) + getDeepVeinCharges(state, team, tx, ty) * 0.4;
      } else if (t === 'town_site' && !canAffordTown) {
        score += 56; // Step onto unoccupied town_site so it's ready to capture next turn
      } else if (goals.length > 0) {
        let minD = Infinity;
        for (const g of goals) {
          const d = Math.abs(tx - g.x) + Math.abs(ty - g.y) - g.priority * 0.25;
          if (d < minD) minD = d;
        }
        // When 0 Villagers are chopping Wood and Wood is low, pull an unassigned Villager across multi-turn distance to nearest Forest
        if (activeHarvesters.wood === 0 && r.wood <= 3 && !villager.harvesting && villagers.length >= 3) {
          const forestGoals = goals.filter(g => TERRAIN_TYPES[state.grid[g.y][g.x]]?.resource === 'wood');
          if (forestGoals.length > 0) {
            const dForest = Math.min(...forestGoals.map(fg => Math.abs(tx - fg.x) + Math.abs(ty - fg.y)));
            score += Math.max(0, 96 - dForest * 5);
          } else {
            score -= minD * 4;
          }
        } else {
          score -= minD * 4;
        }
      }

      if (score > bestScore) {
        bestScore = score;
        chosen = { x: tx, y: ty };
      }
    }

    claimedTiles.add(`${chosen.x},${chosen.y}`);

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
        continue;
      }
      const buildable = getBuildableByVillager(state, villager.id);
      if (buildable.includes('town') && canBuildType('town')) {
        if (startVillagerBuild(state, villager.id, 'town').ok) {
          unclaimedTownSites = Math.max(0, unclaimedTownSites - 1);
          continue;
        }
      }
      if (desiredBuild && buildable.includes(desiredBuild) && canBuildType(desiredBuild)) {
        if (startVillagerBuild(state, villager.id, desiredBuild).ok) {
          const qIdx = pendingBuildQueue.indexOf(desiredBuild);
          if (qIdx >= 0) pendingBuildQueue.splice(qIdx, 1);
          continue;
        }
      }
      const harvOpt = getVillagerHarvestOption(state, villager.id);
      if (harvOpt) {
        if (harvOpt.resource) activeHarvesters[harvOpt.resource]++;
        startVillagerHarvest(state, villager.id);
        continue;
      }
      waitUnit(state, villager.id);
    }
  }
}

/**
 * Computes scored unit preferences for a military building combining Playstyle identity,
 * Scout counter-intel bonuses, and combined-arms balance.
 */
function rankBuildingUnitChoices(state, team, buildingType, diff, style, counterProfile, macro) {
  const myMil = state.units.filter(
    u => u.team === team && u.type !== 'villager' && !UNIT_TYPES[u.type]?.automated
  );
  const totalMil = Math.max(1, myMil.length);
  const countOf = type => myMil.filter(u => u.type === type).length;
  const rangedCount =
    countOf('archer') +
    countOf('slinger') +
    countOf('cavalry_archer') +
    countOf('ballista') +
    countOf('catapult') +
    countOf('trebuchet');
  const meleeFrontCount = countOf('knight') + countOf('axeman') + countOf('spearman') + countOf('ram');

  let baseWeights = {};
  if (buildingType === 'barracks') {
    baseWeights =
      style === 'defensive'
        ? { archer: 58, slinger: 52, spearman: 50, knight: 48, axeman: 46 }
        : style === 'aggressive'
        ? { knight: 58, axeman: 54, spearman: 48, archer: 45, slinger: 42 }
        : { knight: 56, archer: 53, axeman: 51, spearman: 48, slinger: 46 };
  } else if (buildingType === 'stables') {
    const wagonCount = countOf('wagon');
    const allowWagon =
      diff.smartTactics &&
      state.size >= 20 &&
      wagonCount === 0 &&
      myMil.length >= 5 &&
      style !== 'defensive';
    baseWeights =
      style === 'aggressive'
        ? { cavalry: 58, cavalry_archer: 56, scout: 24, ...(allowWagon ? { wagon: 38 } : {}) }
        : { cavalry_archer: 55, cavalry: 52, scout: 22, ...(allowWagon ? { wagon: 36 } : {}) };
  } else if (buildingType === 'workshop') {
    baseWeights =
      style === 'aggressive'
        ? { trebuchet: 64, catapult: 56, ram: 55, ballista: 50 }
        : { trebuchet: 66, catapult: 60, ballista: 54, ram: 45 };
  }

  const ranked = Object.entries(baseWeights)
    .filter(([unitType]) => isUnitUnlockedForTeam(state, team, unitType))
    .map(([unitType, base]) => {
      let score = base + (counterProfile.bonuses[unitType] || 0);
      if (diff.smartTactics && unitType !== 'scout' && unitType !== 'wagon') {
        const share = countOf(unitType) / totalMil;
        // Prevent easily-countered mono-unit spam unless hard-countering enemy army
        if (myMil.length >= 4 && share > 0.52 && (counterProfile.bonuses[unitType] || 0) < 28) {
          score -= Math.round((share - 0.5) * 45);
        }
        if (UNIT_TYPES[unitType]?.ranged && rangedCount === 0 && myMil.length >= 2) {
          score += 12;
        }
        if ((unitType === 'knight' || unitType === 'axeman' || unitType === 'spearman') && meleeFrontCount === 0) {
          score += 12;
        }
      }
      // Cap active Scouts at desiredScouts so Stables doesn't over-produce Scouts
      if (unitType === 'scout' && countOf('scout') >= Math.max(1, counterProfile.desiredScouts)) {
        score -= 40;
      }
      return { unitType, score };
    });

  ranked.sort((a, b) => b.score - a.score);
  return ranked;
}

/**
 * Spawns units across all open AI production buildings (uncapped across all difficulties),
 * dynamically scaling Villagers alongside military regiments and reserving 1-turn budget
 * for high-priority counter/siege units instead of draining every coin on low-tier fallbacks.
 */
function spawnAiUnits(state, team, diff, style, counterProfile, macro, intel) {
  if (getPopulationStatus(state, team).atCap) return;

  // Priority 0: Spawn Kingdom Trade Donkey at HQ whenever eligible!
  const donkeyStatus = getDonkeySpawnStatus(state, team);
  if (donkeyStatus.canSpawn) {
    startDonkeySpawn(state, team);
  }

  const enemyAnchor = intel.expectedEnemyBase;
  let villagerCount = state.units.filter(u => u.team === team && u.type === 'villager').length;
  let milCount = state.units.filter(
    u => u.team === team && u.type !== 'villager' && !UNIT_TYPES[u.type]?.automated
  ).length;

  const prodBuildings = state.buildings.filter(
    b =>
      b.team === team &&
      !b.underConstruction &&
      !b.acted &&
      BUILDING_TYPES[b.type].spawns.length > 0 &&
      !getUnitAt(state, b.x, b.y)
  );
  if (prodBuildings.length === 0) return;

  // Sort production buildings:
  // - If below minEcoVillagers (and base not besieged), HQ/Towns go first.
  // - Otherwise, frontline military buildings closest to enemy go first (Workshops/Stables/Barracks), then HQ/Towns.
  const ecoFirst = villagerCount < macro.minEcoVillagers && !macro.baseThreatened;
  prodBuildings.sort((a, b) => {
    const aCiv = a.type === 'hq' || a.type === 'town' ? 1 : 0;
    const bCiv = b.type === 'hq' || b.type === 'town' ? 1 : 0;
    if (aCiv !== bCiv) return ecoFirst ? bCiv - aCiv : aCiv - bCiv;
    return manhattan(a, enemyAnchor) - manhattan(b, enemyAnchor);
  });

  // Goal-driven Market pass right before spawning to convert hoarded Coin/Wood/Meat or unlock top desired unit
  let tradeBudget = Math.max(0, diff.tradePasses || 0);
  const topDesiredUnitCosts = [];
  if (ecoFirst) topDesiredUnitCosts.push(getEffectiveUnitCost(state, team, 'villager'));
  for (const b of prodBuildings) {
    if (b.type === 'hq' || b.type === 'town') continue;
    const ranked = rankBuildingUnitChoices(state, team, b.type, diff, style, counterProfile, macro);
    if (ranked[0]) topDesiredUnitCosts.push(getEffectiveUnitCost(state, team, ranked[0].unitType));
    if (ranked.length > 1) topDesiredUnitCosts.push(getEffectiveUnitCost(state, team, ranked[ranked.length - 1].unitType));
  }
  if (tradeBudget > 0) {
    tradeBudget -= runGoalDrivenMarketTrades(state, team, tradeBudget, topDesiredUnitCosts, 'spawn');
  }

  const projectedInc = getProjectedIncome(state, team);
  let militarySpawns = 0;
  let civSpawnedThisTurn = 0;

  // When economy wants to scale toward targetVillagers and army is already established, weave in 1 Villager first
  const wantSteadyEcoGrowth =
    !ecoFirst &&
    diff.smartTactics &&
    villagerCount < macro.targetVillagers &&
    milCount >= Math.max(3, Math.floor(villagerCount * 0.8)) &&
    !macro.baseThreatened;

  if (wantSteadyEcoGrowth) {
    const openCiv = prodBuildings.find(
      b => (b.type === 'hq' || b.type === 'town') && !getUnitAt(state, b.x, b.y)
    );
    if (openCiv && !getPopulationStatus(state, team).atCap) {
      if (spawnUnit(state, team, openCiv.x, openCiv.y, 'villager').ok) {
        villagerCount++;
        civSpawnedThisTurn++;
      }
    }
  }

  const pioneerStandingOnTownSite =
    diff.smartTactics &&
    !macro.baseThreatened &&
    milCount >= 2 &&
    state.players[team].resources.wood >= 2 &&
    state.units.some(
      u => u.team === team && u.type === 'villager' && state.grid[u.y][u.x] === 'town_site' && !getBuildingAt(state, u.x, u.y)
    );
  const defensiveSavingForTower =
    diff.smartTactics &&
    style === 'defensive' &&
    !macro.baseThreatened &&
    macro.canAddTower &&
    macro.towerCount < macro.centers &&
    (macro.towerCount === 0 || milCount >= 3) &&
    state.players[team].resources.wood >= 3;
  const reservedBuildCoin = pioneerStandingOnTownSite ? 2 : defensiveSavingForTower ? 3 : 0;
  const canAffordWithReserve = cost => {
    if (!canAfford(state, team, cost)) return false;
    if (reservedBuildCoin <= 0) return true;
    return state.players[team].resources.coin - (cost.coin || 0) >= reservedBuildCoin - Math.min(2, projectedInc.coin);
  };

  for (const b of prodBuildings) {
    if (getPopulationStatus(state, team).atCap) break;
    if (b.acted || getUnitAt(state, b.x, b.y)) continue;

    if (b.type === 'hq' || b.type === 'town') {
      if (villagerCount < macro.targetVillagers) {
        const vCost = getEffectiveUnitCost(state, team, 'villager');
        // Limit to 2 new Villagers/turn once past minEcoVillagers so military queues still get fed
        if ((villagerCount < macro.minEcoVillagers || civSpawnedThisTurn < 2) && canAffordWithReserve(vCost)) {
          if (spawnUnit(state, team, b.x, b.y, 'villager').ok) {
            villagerCount++;
            civSpawnedThisTurn++;
          }
        }
      }
      continue;
    }

    if (militarySpawns >= diff.maxMilitarySpawnsPerTurn) continue;

    const ranked = rankBuildingUnitChoices(state, team, b.type, diff, style, counterProfile, macro);
    if (ranked.length === 0) continue;

    let topChoice = ranked[0];
    let topCost = getEffectiveUnitCost(state, team, topChoice.unitType);

    if (!canAfford(state, team, topCost) && tradeBudget > 0) {
      const bCosts = ranked.map(item => getEffectiveUnitCost(state, team, item.unitType));
      tradeBudget -= runGoalDrivenMarketTrades(state, team, tradeBudget, bCosts, 'spawn');
      topCost = getEffectiveUnitCost(state, team, topChoice.unitType);
    }

    if (canAffordWithReserve(topCost)) {
      if (spawnUnit(state, team, b.x, b.y, topChoice.unitType).ok) {
        militarySpawns++;
        milCount++;
        continue;
      }
    }

    // 1-Turn High-Tier Saving: if top choice (Knight/Catapult/Cavalry/Ram/Trebuchet) outscores cheap fallback significantly
    // and next turn's harvest income will afford it, save resources instead of draining down on cheap units!
    const r = state.players[team].resources;
    const canAffordNextTurn =
      r.meat + projectedInc.meat + (diff.turnMeatBonus || 0) >= (topCost.meat || 0) &&
      r.coin + projectedInc.coin + (diff.turnCoinBonus || 0) >= (topCost.coin || 0);
    const shouldSaveForTop =
      diff.smartTactics &&
      !macro.baseThreatened &&
      milCount >= 3 &&
      (topCost.meat || 0) + (topCost.coin || 0) >= 6 &&
      canAffordNextTurn &&
      ranked[1] &&
      topChoice.score - ranked[1].score >= 8;

    if (shouldSaveForTop) {
      continue;
    }

    for (let i = 1; i < ranked.length; i++) {
      const cType = ranked[i].unitType;
      const cCost = getEffectiveUnitCost(state, team, cType);
      if (canAffordWithReserve(cCost)) {
        if (spawnUnit(state, team, b.x, b.y, cType).ok) {
          militarySpawns++;
          milCount++;
          break;
        }
      }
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

  // 0b. Grand Academy Research: spend available Scrolls according to AI Playstyle
  maybeRunAiResearch(state, team, style);

  // 1. Update Fog-of-War Intel, Threat Zones, Scout Counter Profile & Dynamic Macro Targets
  let intel = updateAiIntel(state, team, enemyTeam);
  let threats = buildThreatMaps(state, intel);
  let counterProfile = computeCounterProfile(state, team, intel, diff, style);
  let macro = computeMacroPlan(state, team, diff, style, counterProfile, intel);

  // 2. Smart Pre-Turn Commander Power (Greeks / Vikings)
  maybeActivatePreTurnPower(state, team, diff, style, macro, intel, events);

  // 3. Pre-Build Goal-Driven Market Pass (unlocks needed Houses/Towns/Production Buildings without hoarding Coin)
  const buildTargetCosts = [];
  if (macro.needsHousingUrgently) buildTargetCosts.push(BUILDING_TYPES.house.cost);
  for (const bType of macro.buildQueue.slice(0, 2)) {
    buildTargetCosts.push(BUILDING_TYPES[bType].cost);
  }
  const preBuildTrades = runGoalDrivenMarketTrades(
    state,
    team,
    Math.ceil(diff.tradePasses / 2),
    buildTargetCosts,
    'build'
  );
  let remainingTradePasses = Math.max(0, diff.tradePasses - preBuildTrades);

  // 4. Fire Guard Towers & Execute Coordinated Regiment + Multi-Villager Pass
  const fireGuardTowers = () => {
    let towerAttacks = 0;
    const myTowers = state.buildings.filter(
      b => b.team === team && b.type === 'tower' && !b.underConstruction && !b.acted
    );
    for (const tower of myTowers) {
      if (state.winner) break;
      const best = pickAutoTowerTarget(state, tower);
      if (best) {
        const res = executeCombat(state, tower.id, best.x, best.y, true);
        if (res.ok) {
          events.push({ kind: 'combat', combatResult: res.combatResult });
          towerAttacks++;
        }
      }
    }
    return towerAttacks;
  };

  const actPass = () => {
    let attacksMade = fireGuardTowers();
    if (state.winner) return attacksMade;

    intel = updateAiIntel(state, team, enemyTeam);
    threats = buildThreatMaps(state, intel);
    counterProfile = computeCounterProfile(state, team, intel, diff, style);
    macro = computeMacroPlan(state, team, diff, style, counterProfile, intel);

    const combatUnits = state.units.filter(
      u => u.team === team && u.type !== 'villager' && !UNIT_TYPES[u.type]?.automated && !u.acted
    );
    const regimentPlan = assignRegimentPlan(state, team, combatUnits, diff, style, macro, intel);

    // Order of battle:
    // 1) Ranged units already in firing range shoot first (softens/clears blockers with 0 counterdamage)
    // 2) Scouts sweep Fog of War to reveal fresh enemy positions for squadmates
    // 3) Frontline melee & Wagons advance to claim cover/gates and screen
    // 4) Repositioning ranged units step behind the melee screen at safe firing distance
    const orderedCombat = [...combatUnits].sort((a, b) => {
      const rank = u => {
        if (UNIT_TYPES[u.type]?.ranged && getAttackTargets(state, u.id, false).length > 0) return 0;
        if (u.type === 'scout') return 1;
        if (u.type === 'wagon') return 2;
        if (!UNIT_TYPES[u.type]?.ranged) return 3;
        return 4;
      };
      return rank(a) - rank(b);
    });

    for (const unit of orderedCombat) {
      if (state.winner) break;
      const liveUnit = getUnitById(state, unit.id);
      if (!liveUnit || liveUnit.acted) continue;
      if (liveUnit.type === 'scout') {
        attacksMade += handleAiCombatUnit(state, liveUnit, enemyTeam, events, diff, style, regimentPlan.get(liveUnit.id), macro, intel, threats);
        // Refresh intel immediately after Scout recon!
        intel = updateAiIntel(state, team, enemyTeam);
        threats = buildThreatMaps(state, intel);
      } else {
        attacksMade += handleAiCombatUnit(state, liveUnit, enemyTeam, events, diff, style, regimentPlan.get(liveUnit.id), macro, intel, threats);
      }
    }

    if (!state.winner) {
      macro = computeMacroPlan(state, team, diff, style, counterProfile, intel);
      runAiVillagers(state, team, events, diff, style, macro, intel, threats);
    }

    return attacksMade;
  };

  const firstPassAttacks = actPass();

  // 5. Egyptians Commander Power (Sun Decree): smart activation for double-strike combat or major mid-game surge
  if (!state.winner && aiPlayer.faction === 'egyptians' && aiPlayer.powerCooldown === 0 && state.day >= diff.powerMinDay) {
    const liveCombatCount = state.units.filter(
      u => u.team === team && u.type !== 'villager' && !UNIT_TYPES[u.type]?.automated
    ).length;
    const nearStrikeOpportunities = state.units.filter(u => {
      if (u.team !== team || u.type === 'villager' || UNIT_TYPES[u.type]?.automated) return false;
      const reach = UNIT_TYPES[u.type].ranged
        ? UNIT_TYPES[u.type].maxRange
        : UNIT_TYPES[u.type].move + 1;
      return (
        intel.knownEnemies.some(e => manhattan(u, e) <= reach) ||
        intel.knownEnemyBuildings.some(b => manhattan(u, b) <= reach)
      );
    }).length;

    const shouldTriggerSunDecree = !diff.smartTactics
      ? liveCombatCount >= 2 || state.day >= 5
      : (firstPassAttacks >= 1 && liveCombatCount >= 2) ||
        nearStrikeOpportunities >= 2 ||
        (state.day >= 6 && liveCombatCount >= 5);

    if (shouldTriggerSunDecree) {
      const res = activateCommanderPower(state, team);
      if (res.ok) {
        events.push({ kind: 'power', ...res });
        if (Array.isArray(res.towerEvents)) {
          for (const tev of res.towerEvents) {
            if (tev && tev.combatResult) {
              events.push({ kind: 'combat', combatResult: tev.combatResult });
            }
          }
        }
        actPass();
      }
    }
  }

  if (state.winner) return events;

  // Refresh macro state after Villagers built structures & units fought/combined
  intel = updateAiIntel(state, team, enemyTeam);
  counterProfile = computeCounterProfile(state, team, intel, diff, style);
  macro = computeMacroPlan(state, team, diff, style, counterProfile, intel);

  // 6a. Priority Bastion Walls BEFORE spawning drains all Coin (for Defensive or threatened Centers)
  let wallsBuiltThisTurn = 0;
  if (macro.barracksCount >= 1 && (style === 'defensive' || macro.baseThreatened)) {
    const preWallQuota = style === 'defensive' ? Math.min(2, macro.wallsPerTurn) : 1;
    // Keep at least 2 Coin in reserve if military buildings are open so unit production continues alongside walls!
    const hasOpenMil = state.buildings.some(
      b =>
        b.team === team &&
        !b.underConstruction &&
        !b.acted &&
        b.type !== 'hq' &&
        b.type !== 'town' &&
        BUILDING_TYPES[b.type].spawns.length > 0 &&
        !getUnitAt(state, b.x, b.y)
    );
    const savingForBastionTower =
      style === 'defensive' &&
      macro.wallCount >= 3 &&
      macro.canAddTower &&
      macro.towerCount < macro.centers &&
      aiPlayer.resources.wood >= 3;
    const coinReserve = savingForBastionTower ? 3 : hasOpenMil && macro.militaryUnits.length < 4 ? 2 : 0;
    const woodReserve = macro.needsHousingUrgently ? 2 : savingForBastionTower ? 4 : 0;
    wallsBuiltThisTurn += fortifyCentersWithWalls(
      state,
      team,
      style,
      macro,
      intel,
      preWallQuota,
      woodReserve,
      coinReserve
    );
  }

  // 6b. Spawn Units (uncapped military & scaled Villagers, with goal-driven Market support)
  const spawnDiff = { ...diff, tradePasses: remainingTradePasses };
  spawnAiUnits(state, team, spawnDiff, style, counterProfile, macro, intel);

  // 6c. Post-Spawn Surplus Walls & Gates across ALL Playstyles (Defensive, Balanced, Aggressive)
  const remainingWallQuota = Math.max(0, macro.wallsPerTurn - wallsBuiltThisTurn);
  if (remainingWallQuota > 0 && macro.barracksCount >= 1) {
    macro = computeMacroPlan(state, team, diff, style, counterProfile, intel);
    const savingForTowerNow =
      style === 'defensive' &&
      macro.wallCount >= 3 &&
      macro.canAddTower &&
      macro.towerCount < macro.centers &&
      aiPlayer.resources.wood >= 3;
    const minWoodLeftover = savingForTowerNow ? 4 : style === 'defensive' ? 0 : style === 'balanced' ? 1 : 2;
    const minCoinLeftover = savingForTowerNow ? 3 : style === 'defensive' ? 0 : style === 'balanced' ? 0 : 1;
    fortifyCentersWithWalls(
      state,
      team,
      style,
      macro,
      intel,
      remainingWallQuota,
      minWoodLeftover,
      minCoinLeftover
    );
  }

  return events;
}
