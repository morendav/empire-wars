// Pure deterministic game rules engine for Empire Wars (CRIT-001 through CRIT-022)
import {
  GRID_SIZE,
  MAP_SIZES,
  POWER_COOLDOWN,
  STARTING_RESOURCES,
  AI_DIFFICULTIES,
  AI_PLAYSTYLES,
  FACTIONS,
  MAX_RESOURCE_CHARGES,
  NATURE_RECOVERY_AMOUNT,
  NATURE_CYCLE_TURNS,
  NATURE_BABY_GROW_TURNS,
  NATURE_SPAWN_CHANCE,
  NATURE_CARRYING_CAPACITY_MULT,
  PROLIFERATION_RATES,
  NATURE_CROWDING_CAP,
  MAX_REGIMENT_SIZE,
  REGIMENT_MAX_SPREAD,
  TERRAIN_TYPES,
  UNIT_TYPES,
  BUILDING_TYPES,
  WALL_SHAPES,
  COMBAT_MATCHUPS,
  WALL_TILES_PER_DAY,
  RESEARCH_SCROLL_CONFIG,
  getNextScrollCadenceDays,
  RESEARCH_TREE,
  RESEARCH_BRANCH_NODES,
  getTerrainVariantIndex
} from './constants.js?v=20261229e';
import { generateBalancedMap, generateTileVariants } from './map.js?v=20261229e';

export function getProliferationConfig(state) {
  const rate = state?.proliferationRate || state?.matchConfig?.proliferationRate || 'medium';
  return PROLIFERATION_RATES[rate] || PROLIFERATION_RATES.medium;
}

export function createInitialTileCharges(grid) {
  return grid.map(row =>
    row.map(tId => (TERRAIN_TYPES[tId]?.resource ? MAX_RESOURCE_CHARGES : 0))
  );
}

export function countNatureCategoryTiles(grid) {
  const counts = { forest: 0, food: 0 };
  if (!Array.isArray(grid)) return counts;
  for (let y = 0; y < grid.length; y++) {
    const row = grid[y];
    if (!Array.isArray(row)) continue;
    for (let x = 0; x < row.length; x++) {
      const cat = TERRAIN_TYPES[row[x]]?.natureCategory;
      if (cat === 'forest' || cat === 'food') {
        counts[cat]++;
      }
    }
  }
  return counts;
}

export function createEmptyBabyTurns(size) {
  return Array.from({ length: size }, () => Array(size).fill(0));
}

function assignPrairieVariantAt(state, x, y) {
  if (!Array.isArray(state.tileVariants) || !state.tileVariants[y]) return;
  const count = TERRAIN_TYPES.prairie.sprites?.length || 5;
  const avoid = new Set();
  for (const [dx, dy] of [[-1, 0], [1, 0], [0, -1], [0, 1]]) {
    const nx = x + dx;
    const ny = y + dy;
    if (nx >= 0 && nx < state.size && ny >= 0 && ny < state.size && state.grid[ny][nx] === 'prairie') {
      const nv = state.tileVariants[ny][nx];
      if (typeof nv === 'number' && nv >= 0) avoid.add(nv % count);
    }
  }
  for (let i = 0; i < count; i++) {
    const cand = (x * 3 + y * 7 + i) % count;
    if (!avoid.has(cand)) {
      state.tileVariants[y][x] = cand;
      return;
    }
  }
  state.tileVariants[y][x] = (x + y) % count;
}

export function getTileCharges(state, x, y) {
  if (!state || y < 0 || y >= state.size || x < 0 || x >= state.size) return 0;
  const tId = state.grid[y][x];
  if (!TERRAIN_TYPES[tId]?.resource) return 0;
  if (!Array.isArray(state.tileCharges) || state.tileCharges.length !== state.size) {
    state.tileCharges = createInitialTileCharges(state.grid);
  }
  const val = state.tileCharges[y][x];
  if (typeof val !== 'number' || val <= 0) {
    state.tileCharges[y][x] = MAX_RESOURCE_CHARGES;
    return MAX_RESOURCE_CHARGES;
  }
  return val;
}

export function getBabyTurnsLeft(state, x, y) {
  if (!state || y < 0 || y >= state.size || x < 0 || x >= state.size) return 0;
  const tId = state.grid[y][x];
  if (!TERRAIN_TYPES[tId]?.isBaby) return 0;
  if (!Array.isArray(state.babyTurns) || state.babyTurns.length !== state.size) {
    state.babyTurns = createEmptyBabyTurns(state.size);
  }
  const val = state.babyTurns[y][x];
  if (typeof val !== 'number' || val <= 0) {
    state.babyTurns[y][x] = NATURE_BABY_GROW_TURNS;
    return NATURE_BABY_GROW_TURNS;
  }
  return val;
}

function createEmptyTeamStats() {
  return {
    harvested: { meat: 0, wood: 0, coin: 0 },
    unitsTrained: 0,
    unitsLost: 0,
    buildingsBuilt: 0,
    buildingsRazed: 0,
    damageDealt: 0,
    powersUsed: 0
  };
}

export function createInitialStats() {
  return {
    1: createEmptyTeamStats(),
    2: createEmptyTeamStats(),
    timeline: []
  };
}

export function computeTeamArmyValue(state, team) {
  if (!state) return 0;
  let val = 0;
  for (const u of state.units) {
    if (u.team !== team) continue;
    const def = UNIT_TYPES[u.type];
    if (def) {
      const base = ((def.cost.meat || 0) + (def.cost.coin || 0)) * 10;
      val += Math.round(base * (Math.max(1, u.hp) / def.hp));
    }
    if (Array.isArray(u.cargo)) {
      for (const c of u.cargo) {
        const cDef = UNIT_TYPES[c.type];
        if (cDef) {
          const cBase = ((cDef.cost.meat || 0) + (cDef.cost.coin || 0)) * 10;
          val += Math.round(cBase * (Math.max(1, c.hp) / cDef.hp));
        }
      }
    }
  }
  for (const b of state.buildings) {
    if (b.team !== team || b.underConstruction || b.type === 'hq') continue;
    const bDef = BUILDING_TYPES[b.type];
    if (bDef) {
      val += ((bDef.cost.wood || 0) + (bDef.cost.coin || 0)) * 5;
    }
  }
  return val;
}

export function recordTimelineSnapshot(state, milestone = null) {
  if (!state) return;
  if (!state.stats) state.stats = createInitialStats();
  if (!Array.isArray(state.stats.timeline)) state.stats.timeline = [];

  const day = state.day;
  const p1Value = computeTeamArmyValue(state, 1);
  const p2Value = computeTeamArmyValue(state, 2);
  const p1Units = countTeamUnits(state, 1);
  const p2Units = countTeamUnits(state, 2);

  let entry = state.stats.timeline.find(item => item.day === day);
  if (!entry) {
    entry = { day, p1Value, p2Value, p1Units, p2Units, events: [] };
    state.stats.timeline.push(entry);
  } else {
    entry.p1Value = p1Value;
    entry.p2Value = p2Value;
    entry.p1Units = p1Units;
    entry.p2Units = p2Units;
  }

  if (milestone && !entry.events.some(ev => ev.label === milestone.label && ev.team === milestone.team)) {
    entry.events.push(milestone);
  }
}

export function createGameState({
  playerFaction = 'egyptians',
  aiFaction = 'greeks',
  fogOfWar = true,
  resourceExhaustion = true,
  proliferationRate = 'medium',
  mapSize = 'small',
  mapDensity = 'medium',
  aiDifficulty = 'skirmish',
  aiPlaystyle = 'balanced',
  seed = Date.now(),
  customMap = null
} = {}) {
  const resolvedSize =
    typeof mapSize === 'number'
      ? mapSize
      : (MAP_SIZES[mapSize] ? MAP_SIZES[mapSize].size : GRID_SIZE);
  const resolvedDiff = AI_DIFFICULTIES[aiDifficulty] ? aiDifficulty : 'skirmish';
  const resolvedStyle = AI_PLAYSTYLES[aiPlaystyle] ? aiPlaystyle : 'balanced';
  const resolvedExhaustion = resourceExhaustion !== false;
  const resolvedProliferation = PROLIFERATION_RATES[proliferationRate] ? proliferationRate : 'medium';
  const mapData = customMap || generateBalancedMap(seed, resolvedSize, mapDensity);
  const initialVariants = Array.isArray(mapData.tileVariants)
    ? mapData.tileVariants.map(row => [...row])
    : generateTileVariants(mapData.grid, seed);
  let nextId = 1;

  const state = {
    size: mapData.size || resolvedSize,
    mapDensity: mapData.density || mapDensity,
    aiDifficulty: resolvedDiff,
    aiPlaystyle: resolvedStyle,
    resourceExhaustion: resolvedExhaustion,
    proliferationRate: resolvedProliferation,
    matchConfig: {
      playerFaction: FACTIONS[playerFaction] ? playerFaction : 'egyptians',
      aiFaction: FACTIONS[aiFaction] ? aiFaction : 'greeks',
      fogOfWar: Boolean(fogOfWar),
      resourceExhaustion: resolvedExhaustion,
      proliferationRate: resolvedProliferation,
      mapSize: mapData.size || resolvedSize,
      mapDensity: mapData.density || mapDensity,
      aiDifficulty: resolvedDiff,
      aiPlaystyle: resolvedStyle,
      seed,
      initialGrid: mapData.grid.map(row => [...row]),
      initialTileVariants: initialVariants.map(row => [...row])
    },
    grid: mapData.grid.map(row => [...row]),
    tileVariants: initialVariants.map(row => [...row]),
    tileCharges: createInitialTileCharges(mapData.grid),
    babyTurns: createEmptyBabyTurns(mapData.size || resolvedSize),
    natureInitialCounts: countNatureCategoryTiles(mapData.grid),
    day: 1,
    activeTeam: 1, // 1 = Human Player, 2 = AI Opponent
    fogOfWar,
    winner: null,  // null | 1 | 2
    winReason: null,
    nextId: 1,
    natureRngSeq: 0,
    players: {
      1: createPlayerState(1, playerFaction, 0),
      2: createPlayerState(2, aiFaction, AI_DIFFICULTIES[resolvedDiff].startBonus)
    },
    stats: createInitialStats(),
    buildings: [],
    units: [],
    turnEvents: []
  };

  const addBuilding = (x, y, team, type, extra = {}) => {
    const def = BUILDING_TYPES[type];
    const b = {
      id: nextId++,
      x,
      y,
      team,
      faction: state.players[team].faction,
      type,
      hp: def.hp,
      maxHp: def.hp,
      acted: false,
      underConstruction: false,
      turnsLeft: 0,
      builderId: null,
      shapeIndex: 0,
      ...extra
    };
    state.buildings.push(b);
    return b;
  };

  const addUnit = (x, y, team, type, extra = {}) => {
    const def = UNIT_TYPES[type];
    const u = {
      id: nextId++,
      x,
      y,
      team,
      faction: state.players[team].faction,
      type,
      hp: def.hp,
      maxHp: def.hp,
      moved: false,
      acted: false,
      harvesting: false,
      facing: team === 1 ? 1 : -1,
      cargo: [],
      ...extra
    };
    state.units.push(u);
    return u;
  };

  addBuilding(mapData.p1Hq.x, mapData.p1Hq.y, 1, 'hq');
  addBuilding(mapData.p2Hq.x, mapData.p2Hq.y, 2, 'hq');

  for (const pos of mapData.p1Villagers) addUnit(pos.x, pos.y, 1, 'villager');
  for (const pos of mapData.p2Villagers) addUnit(pos.x, pos.y, 2, 'villager');

  state.nextId = nextId;
  recordTimelineSnapshot(state);
  return state;
}

/**
 * Restarts the current campaign back to Day 1 with the exact same map seed, initial grid, factions, and AI settings.
 */
export function restartGameState(state) {
  if (!state) return createGameState();
  const cfg = state.matchConfig;
  const resolvedExhaustion =
    typeof state.resourceExhaustion === 'boolean'
      ? state.resourceExhaustion
      : cfg && typeof cfg.resourceExhaustion === 'boolean'
      ? cfg.resourceExhaustion
      : true;
  const resolvedProliferation = PROLIFERATION_RATES[state.proliferationRate]
    ? state.proliferationRate
    : cfg && PROLIFERATION_RATES[cfg.proliferationRate]
    ? cfg.proliferationRate
    : 'medium';
  if (cfg && typeof cfg.seed === 'number') {
    const next = createGameState({
      playerFaction: cfg.playerFaction || state.players[1].faction,
      aiFaction: cfg.aiFaction || state.players[2].faction,
      fogOfWar: state.fogOfWar,
      resourceExhaustion: resolvedExhaustion,
      proliferationRate: resolvedProliferation,
      mapSize: cfg.mapSize || state.size,
      mapDensity: cfg.mapDensity || state.mapDensity || 'medium',
      aiDifficulty: cfg.aiDifficulty || state.aiDifficulty || 'skirmish',
      aiPlaystyle: cfg.aiPlaystyle || state.aiPlaystyle || 'balanced',
      seed: cfg.seed
    });
    if (Array.isArray(cfg.initialGrid) && cfg.initialGrid.length === next.size) {
      next.grid = cfg.initialGrid.map(row => [...row]);
      next.matchConfig.initialGrid = cfg.initialGrid.map(row => [...row]);
      next.tileCharges = createInitialTileCharges(next.grid);
      next.babyTurns = createEmptyBabyTurns(next.size);
    }
    if (Array.isArray(cfg.initialTileVariants) && cfg.initialTileVariants.length === next.size) {
      next.tileVariants = cfg.initialTileVariants.map(row => [...row]);
      next.matchConfig.initialTileVariants = cfg.initialTileVariants.map(row => [...row]);
    }
    return next;
  }

  const N = state.size;
  const p1Hq = { x: 2, y: N - 3 };
  const p2Hq = { x: N - 3, y: 2 };
  return createGameState({
    playerFaction: state.players[1].faction,
    aiFaction: state.players[2].faction,
    fogOfWar: state.fogOfWar,
    resourceExhaustion: resolvedExhaustion,
    proliferationRate: resolvedProliferation,
    mapSize: N,
    mapDensity: state.mapDensity || 'medium',
    aiDifficulty: state.aiDifficulty || 'skirmish',
    aiPlaystyle: state.aiPlaystyle || 'balanced',
    customMap: {
      size: N,
      density: state.mapDensity || 'medium',
      grid: state.grid.map(row => [...row]),
      p1Hq,
      p2Hq,
      p1Villagers: [{ x: p1Hq.x, y: p1Hq.y - 1 }, { x: p1Hq.x + 1, y: p1Hq.y }],
      p2Villagers: [{ x: p2Hq.x, y: p2Hq.y + 1 }, { x: p2Hq.x - 1, y: p2Hq.y }]
    }
  });
}

export function createInitialResearchState() {
  return {
    academyBuilt: false,
    academyDestroyed: false,
    scrolls: 0,
    scrollsEarned: 0,
    daysUntilScroll: 0,
    unlocked: [],
    active: null,
    freeTradeUsedToday: false,
    forestHarvestCounter: 0,
    deepVeinByTile: {}
  };
}

function ensurePlayerResearch(player) {
  if (!player) return createInitialResearchState();
  if (!player.research || typeof player.research !== 'object') {
    player.research = createInitialResearchState();
  }
  const r = player.research;
  if (!Array.isArray(r.unlocked)) r.unlocked = [];
  if (!r.deepVeinByTile || typeof r.deepVeinByTile !== 'object') r.deepVeinByTile = {};
  if (typeof r.scrolls !== 'number') r.scrolls = 0;
  if (typeof r.scrollsEarned !== 'number') r.scrollsEarned = 0;
  if (typeof r.daysUntilScroll !== 'number') r.daysUntilScroll = 0;
  if (typeof r.forestHarvestCounter !== 'number') r.forestHarvestCounter = 0;
  r.academyBuilt = Boolean(r.academyBuilt);
  r.academyDestroyed = Boolean(r.academyDestroyed);
  r.freeTradeUsedToday = Boolean(r.freeTradeUsedToday);
  return r;
}

export function hasTech(state, team, techId) {
  const p = state?.players?.[team];
  if (!p) return false;
  const r = ensurePlayerResearch(p);
  return r.unlocked.includes(techId);
}

export function getTeamMilitaryArmorTier(state, team) {
  if (hasTech(state, team, 'mil_6')) return 'iron';
  if (hasTech(state, team, 'mil_1')) return 'bronze';
  return 'base';
}

export function isUnitUnlockedForTeam(state, team, unitType) {
  const uDef = UNIT_TYPES[unitType];
  if (!uDef) return false;
  if (!uDef.requiresTech) return true;
  return hasTech(state, team, uDef.requiresTech);
}

export function isBuildingUnlockedForTeam(state, team, buildingType) {
  const bDef = BUILDING_TYPES[buildingType];
  if (!bDef) return false;
  if (bDef.requiresTech && !hasTech(state, team, bDef.requiresTech)) return false;
  if (bDef.uniqueOnce) {
    const p = state?.players?.[team];
    const r = ensurePlayerResearch(p);
    if (r.academyBuilt || r.academyDestroyed) return false;
    if (state.buildings.some(b => b.team === team && b.type === buildingType)) return false;
  }
  return true;
}

export function getEffectiveUnitStats(state, team, unitType) {
  const uDef = UNIT_TYPES[unitType];
  if (!uDef) return null;
  const isMilBranch = uDef.unitClass === 'soldier' || uDef.unitClass === 'stable';
  const isSiege = uDef.unitClass === 'siege';

  let hp = uDef.hp;
  let power = uDef.power;
  let buildingPower = uDef.buildingPower || 0;
  let armor = uDef.armor;
  let move = uDef.move;
  let minRange = uDef.minRange;
  let maxRange = uDef.maxRange;
  let vision = uDef.vision;
  let stealthDetectRange = unitType === 'scout' ? 2 : 1;

  if (isMilBranch) {
    if (hasTech(state, team, 'mil_1')) armor += 1;
    if (hasTech(state, team, 'mil_4')) move += 1;
    if (hasTech(state, team, 'mil_6')) {
      armor += 1;
      if (power > 0) power += 1;
    }
  }
  if (unitType === 'villager' && hasTech(state, team, 'eco_2')) {
    move += 1;
    armor += 2;
  }
  if (unitType === 'donkey' && hasTech(state, team, 'eco_4')) {
    hp += 3;
    armor += 2;
    move += 1;
  }
  if (unitType === 'scout' && hasTech(state, team, 'sci_1')) {
    vision += 1;
    stealthDetectRange = 4;
  }
  if (isSiege) {
    if (hasTech(state, team, 'sci_6')) {
      if (power > 0) power += 2;
      if (buildingPower > 0) buildingPower += 2;
    }
    if (hasTech(state, team, 'sci_7')) {
      move += 1;
    }
  }

  return {
    hp,
    power,
    buildingPower: buildingPower || null,
    armor,
    move,
    minRange,
    maxRange,
    vision,
    stealthDetectRange
  };
}

export function getEffectiveBuildingStats(state, team, buildingType) {
  const bDef = BUILDING_TYPES[buildingType];
  if (!bDef) return null;

  let hp = bDef.hp;
  let armor = bDef.armor;
  let stars = bDef.stars;
  let vision = bDef.vision;
  let power = bDef.power || 0;
  let minRange = bDef.minRange || 0;
  let maxRange = bDef.maxRange || 0;
  let stealthDetectRange = 1;

  if (hasTech(state, team, 'sci_1')) {
    if (buildingType === 'tower') {
      vision += 2;
      stealthDetectRange = 2;
    } else if (buildingType === 'hq' || buildingType === 'town') {
      vision += 1;
    }
  }
  if (bDef.fortifiable && hasTech(state, team, 'sci_2')) {
    armor += 3;
  }
  if (buildingType === 'tower' && hasTech(state, team, 'sci_4')) {
    maxRange += 1;
  }
  if (hasTech(state, team, 'sci_5')) {
    if (bDef.fortifiable) {
      hp += 5;
    }
    if (buildingType === 'hq' || buildingType === 'town' || buildingType === 'gate') {
      stars += 1;
    }
  }
  if (buildingType === 'tower' && hasTech(state, team, 'sci_6')) {
    power += 2;
  }

  return { hp, armor, stars, vision, power, minRange, maxRange, stealthDetectRange };
}

export function getEffectiveUnitCost(state, team, unitType) {
  const uDef = UNIT_TYPES[unitType];
  if (!uDef) return { meat: 0, coin: 0 };
  const base = { ...uDef.cost };
  const isMilBranch = uDef.unitClass === 'soldier' || uDef.unitClass === 'stable';
  if (isMilBranch) {
    if (hasTech(state, team, 'mil_3') && (base.meat || 0) > 1) {
      base.meat = Math.max(1, base.meat - 1);
    }
    if (hasTech(state, team, 'mil_7') && (base.coin || 0) > 1) {
      base.coin = Math.max(1, base.coin - 1);
    }
  }
  return getEffectiveCost(state, team, base);
}

export function getEffectiveBuildingCost(state, team, buildingType) {
  const bDef = BUILDING_TYPES[buildingType];
  if (!bDef) return { wood: 0, coin: 0 };
  const base = { ...bDef.cost };
  if (hasTech(state, team, 'eco_5') && (base.coin || 0) > 1) {
    base.coin = Math.max(1, base.coin - 1);
  }
  return getEffectiveCost(state, team, base);
}

export function getDeepVeinCharges(state, team, x, y) {
  if (!state || !hasTech(state, team, 'eco_7')) return 0;
  const tId = state.grid[y]?.[x];
  if (!TERRAIN_TYPES[tId]?.isMountain) return 0;
  const r = ensurePlayerResearch(state.players[team]);
  const key = `${x},${y}`;
  if (typeof r.deepVeinByTile[key] !== 'number') {
    r.deepVeinByTile[key] = MAX_RESOURCE_CHARGES;
  }
  return Math.max(0, r.deepVeinByTile[key]);
}

export function getGrandAcademyStatus(state, team) {
  const p = state?.players?.[team];
  const r = ensurePlayerResearch(p);
  const building = state?.buildings?.find(b => b.team === team && b.type === 'grand_academy') || null;
  const standing = Boolean(building && !building.underConstruction && !r.academyDestroyed);
  const underConstruction = Boolean(building && building.underConstruction);
  const nextCadenceDays = getNextScrollCadenceDays(r.scrollsEarned);

  return {
    building,
    standing,
    underConstruction,
    built: r.academyBuilt,
    destroyed: r.academyDestroyed,
    scrolls: r.academyDestroyed ? 0 : r.scrolls,
    scrollsEarned: r.scrollsEarned,
    daysUntilScroll: standing ? r.daysUntilScroll : 0,
    nextCadenceDays,
    unlocked: [...r.unlocked],
    active: r.active ? { ...r.active } : null,
    freeTradeAvailable: hasTech(state, team, 'eco_5') && !r.freeTradeUsedToday
  };
}

export function canResearchTech(state, team, techId) {
  const node = RESEARCH_TREE[techId];
  if (!node) return { ok: false, reason: 'Unknown research technology.' };
  if (team !== state.activeTeam) return { ok: false, reason: 'Not your turn.' };
  if (isMandatorySacrificeActive(state, team)) {
    return { ok: false, reason: 'Over Population Capacity — Sacrifice surplus units first.' };
  }
  const st = getGrandAcademyStatus(state, team);
  if (st.destroyed) {
    return { ok: false, reason: 'Your Grand Academy was destroyed and cannot be rebuilt.' };
  }
  if (!st.standing) {
    return { ok: false, reason: 'Build and complete the Grand Academy first.' };
  }
  if (st.unlocked.includes(techId)) {
    return { ok: false, reason: 'Already researched.' };
  }
  if (st.active) {
    const activeNode = RESEARCH_TREE[st.active.id];
    return {
      ok: false,
      reason: `Already researching ${activeNode ? activeNode.name : st.active.id} (${st.active.daysLeft}d left).`
    };
  }
  if (node.requires && !st.unlocked.includes(node.requires)) {
    const reqNode = RESEARCH_TREE[node.requires];
    return { ok: false, reason: `Requires ${reqNode ? reqNode.name : node.requires} first.` };
  }
  if (st.scrolls < 1) {
    return {
      ok: false,
      reason: `Need 1 Scroll (next Scroll in ${st.daysUntilScroll}d).`
    };
  }
  const cost = getEffectiveCost(state, team, node.cost);
  if (!canAfford(state, team, cost)) {
    return { ok: false, reason: 'Insufficient resources for this research.' };
  }
  return { ok: true, node, cost };
}

export function startResearch(state, team, techId) {
  const check = canResearchTech(state, team, techId);
  if (!check.ok) return check;

  const p = state.players[team];
  const r = ensurePlayerResearch(p);
  spendResources(state, team, check.cost);
  r.scrolls = Math.max(0, r.scrolls - 1);
  r.active = {
    id: techId,
    daysLeft: check.node.days
  };

  return {
    ok: true,
    node: check.node,
    cost: check.cost,
    daysLeft: check.node.days
  };
}

export function applyTechCompletionEffects(state, team, techId) {
  const p = state.players[team];
  if (!p) return;
  const r = ensurePlayerResearch(p);
  if (!r.unlocked.includes(techId)) {
    r.unlocked.push(techId);
  }

  // Retroactive immediate effects for techs that boost max HP or initialize map deep veins
  if (techId === 'eco_4') {
    const donkey = state.units.find(u => u.team === team && u.type === 'donkey');
    if (donkey) {
      const targetMax = getEffectiveUnitStats(state, team, 'donkey').hp;
      const gain = Math.max(0, targetMax - (donkey.maxHp || UNIT_TYPES.donkey.hp));
      donkey.maxHp = targetMax;
      donkey.hp = Math.min(targetMax, donkey.hp + gain);
    }
    const hq = state.buildings.find(b => b.team === team && b.type === 'hq');
    if (hq && hq.spawningDonkey && hq.donkeyTurnsLeft > 1) {
      hq.donkeyTurnsLeft = 1;
    }
  } else if (techId === 'eco_7') {
    // Initialize +10 deep-vein Coin charges on every Mountain (Gold Ore & depleted Rocky Mountain)
    for (let y = 0; y < state.size; y++) {
      for (let x = 0; x < state.size; x++) {
        if (TERRAIN_TYPES[state.grid[y][x]]?.isMountain) {
          const key = `${x},${y}`;
          if (typeof r.deepVeinByTile[key] !== 'number') {
            r.deepVeinByTile[key] = MAX_RESOURCE_CHARGES;
          }
        }
      }
    }
  } else if (techId === 'sci_5') {
    // Citadel Fortifications: immediately add +5 Max HP (and +5 current HP) to all completed fortifiable buildings
    for (const b of state.buildings) {
      if (b.team !== team || b.underConstruction) continue;
      if (!BUILDING_TYPES[b.type]?.fortifiable) continue;
      const nextMax = getEffectiveBuildingStats(state, team, b.type).hp;
      const delta = Math.max(0, nextMax - (b.maxHp || BUILDING_TYPES[b.type].hp));
      b.maxHp = nextMax;
      b.hp = Math.min(nextMax, b.hp + delta);
    }
  }

  const node = RESEARCH_TREE[techId];
  if (node) {
    state.turnEvents.push({
      type: 'research_complete',
      team,
      techId,
      techName: node.name,
      branch: node.branch
    });
    recordTimelineSnapshot(state, {
      team,
      kind: 'research',
      label: `${team === 1 ? 'You' : 'AI'} researched ${node.name}`
    });
  }
}

function createPlayerState(team, faction, startBonus = 0) {
  return {
    team,
    faction: FACTIONS[faction] ? faction : 'egyptians',
    resources: {
      meat: Math.max(0, STARTING_RESOURCES.meat + startBonus),
      wood: Math.max(0, STARTING_RESOURCES.wood + startBonus),
      coin: Math.max(0, STARTING_RESOURCES.coin + startBonus)
    },
    powerCooldown: 0,
    meleeBoostActive: false,
    costDiscountActive: false,
    houseVariantSeq: 0,
    overCapGrace: false,
    mustSacrifice: false,
    marketPressure: { sellMeat: 0, sellWood: 0, buyMeat: 0, buyWood: 0 },
    research: createInitialResearchState()
  };
}

export function getUnitAt(state, x, y) {
  return state.units.find(u => u.x === x && u.y === y) || null;
}

export function getBuildingAt(state, x, y) {
  return state.buildings.find(b => b.x === x && b.y === y) || null;
}

export function getUnitById(state, id) {
  return state.units.find(u => u.id === id) || null;
}

export function getBuildingById(state, id) {
  return state.buildings.find(b => b.id === id) || null;
}

export function getEffectiveCost(state, team, baseCost) {
  const discount = state.players[team].costDiscountActive;
  const out = {};
  for (const [res, amt] of Object.entries(baseCost)) {
    out[res] = amt > 0 && discount ? Math.ceil(amt / 2) : amt;
  }
  return out;
}

export function canAfford(state, team, cost) {
  const res = state.players[team].resources;
  for (const [k, v] of Object.entries(cost)) {
    if ((res[k] || 0) < v) return false;
  }
  return true;
}

function spendResources(state, team, cost) {
  const res = state.players[team].resources;
  for (const [k, v] of Object.entries(cost)) {
    res[k] = (res[k] || 0) - v;
  }
}

/**
 * Population Capacity, Guard Tower / Trade Donkey Pop Usage, 1-Turn Over-Cap Grace Flag & Unit Sacrificing (REQ-015, DEC-020, CRIT-017)
 */
export function countTeamPopulation(state, team) {
  let count = countTeamUnits(state, team);
  for (const b of state.buildings) {
    if (b.team !== team) continue;
    const popCost = BUILDING_TYPES[b.type]?.popCost || 0;
    if (popCost > 0) {
      count += popCost;
    }
    if (b.type === 'hq' && b.spawningDonkey) {
      count += 1;
    }
  }
  return count;
}

export function getPopulationCap(state, team) {
  let cap = 0;
  for (const b of state.buildings) {
    if (b.team === team && !b.underConstruction) {
      cap += BUILDING_TYPES[b.type]?.popBonus || 0;
    }
  }
  return cap;
}

export function getPopulationStatus(state, team) {
  const current = countTeamPopulation(state, team);
  const cap = getPopulationCap(state, team);
  const overCap = current > cap;
  const p = state.players[team];
  if (!overCap && p) {
    p.overCapGrace = false;
    p.mustSacrifice = false;
  }
  return {
    current,
    cap,
    deficit: Math.max(0, current - cap),
    overCap,
    atCap: current >= cap,
    overCapGrace: Boolean(p && p.overCapGrace && overCap),
    mustSacrifice: Boolean(p && p.mustSacrifice && overCap)
  };
}

const POPULATION_ROSTER_DEFS = [
  { key: 'villager', kind: 'unit', label: 'Civilians', idleWord: 'idle', usedWord: 'working' },
  { key: 'spearman', kind: 'unit', label: 'Spearmen', idleWord: 'ready', usedWord: 'used' },
  { key: 'slinger', kind: 'unit', label: 'Slingers', idleWord: 'ready', usedWord: 'used' },
  { key: 'axeman', kind: 'unit', label: 'Axemen', idleWord: 'ready', usedWord: 'used' },
  { key: 'archer', kind: 'unit', label: 'Archers', idleWord: 'ready', usedWord: 'used' },
  { key: 'knight', kind: 'unit', label: 'Knights', idleWord: 'ready', usedWord: 'used' },
  { key: 'scout', kind: 'unit', label: 'Scouts', idleWord: 'ready', usedWord: 'used' },
  { key: 'cavalry', kind: 'unit', label: 'Mounted Cavalry', idleWord: 'ready', usedWord: 'used' },
  { key: 'cavalry_archer', kind: 'unit', label: 'Cavalry Archers', idleWord: 'ready', usedWord: 'used' },
  { key: 'wagon', kind: 'unit', label: 'Wagons', idleWord: 'ready', usedWord: 'used' },
  { key: 'ram', kind: 'unit', label: 'Battering Rams', idleWord: 'ready', usedWord: 'used' },
  { key: 'ballista', kind: 'unit', label: 'Ballistas', idleWord: 'ready', usedWord: 'used' },
  { key: 'catapult', kind: 'unit', label: 'Catapults', idleWord: 'ready', usedWord: 'used' },
  { key: 'trebuchet', kind: 'unit', label: 'Trebuchets', idleWord: 'ready', usedWord: 'used' },
  { key: 'donkey', kind: 'unit', label: 'Trade Donkey', automated: true },
  { key: 'tower', kind: 'building', label: 'Guard Towers', idleWord: 'ready', usedWord: 'used' }
];

/**
 * Returns non-zero Population Roster rows for `team` (DEC-034):
 * - Counts map units, Wagon passengers (always counted under their soldier type as `used`),
 *   queued HQ Trade Donkey spawns (`used`), and Guard Towers (`idle` when unfired & completed, `used` otherwise).
 * - Omits any unit/building type with 0 owned count.
 * - Generates Option A deterministic 3-case subtitles (`All N ready/idle`, `All N used/working`, or `X ready · Y used`).
 */
export function getPopulationRoster(state, team) {
  if (!state) return [];
  const buckets = {};
  for (const def of POPULATION_ROSTER_DEFS) {
    buckets[def.key] = {
      idle: 0,
      used: 0,
      spawningOnly: false,
      idleTargets: []
    };
  }

  for (const u of state.units) {
    if (u.team !== team) continue;
    const b = buckets[u.type];
    if (b) {
      const isIdle =
        !UNIT_TYPES[u.type]?.automated &&
        !u.moved &&
        !u.acted &&
        !u.buildingTargetId &&
        !u.harvesting;
      if (isIdle) {
        b.idle += 1;
        b.idleTargets.push({ kind: 'unit', id: u.id, x: u.x, y: u.y });
      } else {
        b.used += 1;
      }
    }
    if (Array.isArray(u.cargo) && u.cargo.length > 0) {
      for (const passenger of u.cargo) {
        const pb = buckets[passenger.type];
        if (pb) {
          pb.used += 1;
        }
      }
    }
  }

  let hasLiveDonkey = state.units.some(u => u.team === team && u.type === 'donkey');
  for (const bldg of state.buildings) {
    if (bldg.team !== team) continue;
    if (bldg.type === 'tower') {
      const tb = buckets.tower;
      const popCost = BUILDING_TYPES.tower.popCost || 1;
      const isIdleTower = !bldg.underConstruction && !bldg.acted;
      if (isIdleTower) {
        tb.idle += popCost;
        tb.idleTargets.push({ kind: 'building', id: bldg.id, x: bldg.x, y: bldg.y });
      } else {
        tb.used += popCost;
      }
    } else if (bldg.type === 'hq' && bldg.spawningDonkey) {
      buckets.donkey.used += 1;
      if (!hasLiveDonkey) {
        buckets.donkey.spawningOnly = true;
      }
    }
  }

  const rows = [];
  for (const def of POPULATION_ROSTER_DEFS) {
    const b = buckets[def.key];
    const total = b.idle + b.used;
    if (total <= 0) continue;

    let subtitle;
    if (def.automated) {
      subtitle = b.spawningOnly ? 'Spawning at HQ' : 'Auto-caravan';
    } else if (b.used === 0) {
      subtitle = total === 1 ? `1 ${def.idleWord}` : `All ${total} ${def.idleWord}`;
    } else if (b.idle === 0) {
      subtitle = total === 1 ? `1 ${def.usedWord}` : `All ${total} ${def.usedWord}`;
    } else {
      subtitle = `${b.idle} ${def.idleWord} · ${b.used} ${def.usedWord}`;
    }

    rows.push({
      key: def.key,
      kind: def.kind,
      label: def.label,
      idle: b.idle,
      used: b.used,
      total,
      subtitle,
      idleTargets: b.idleTargets
    });
  }

  return rows;
}

export function isMandatorySacrificeActive(state, team) {
  return getPopulationStatus(state, team).mustSacrifice;
}

export function canEndTurn(state, team = state.activeTeam) {
  if (isMandatorySacrificeActive(state, team)) {
    const s = getPopulationStatus(state, team);
    return {
      ok: false,
      reason: `Over Population Cap (${s.current}/${s.cap}) — Sacrifice ${s.deficit} unit${s.deficit === 1 ? '' : 's'} first.`
    };
  }
  return { ok: true };
}

export function sacrificeUnit(state, team, unitId) {
  if (state.winner) return { ok: false, reason: 'Match has already ended.' };
  if (team !== state.activeTeam) return { ok: false, reason: 'Not your turn.' };
  const unit = getUnitById(state, unitId);
  if (!unit || unit.team !== team) {
    return { ok: false, reason: 'No owned unit found.' };
  }

  const cargoCount = Array.isArray(unit.cargo) ? unit.cargo.length : 0;
  const popFreed = 1 + cargoCount;

  // If sacrificing a Villager currently constructing or repairing a building, cancel the active job
  let cancelledConstruction = null;
  let cancelledRepair = null;
  if (unit.type === 'villager') {
    const bHere = getBuildingAt(state, unit.x, unit.y);
    if (bHere && bHere.team === team && bHere.underConstruction) {
      cancelledConstruction = bHere;
      state.buildings = state.buildings.filter(b => b.id !== bHere.id);
    } else if (bHere && bHere.team === team && bHere.underRepair && (!bHere.repairerId || bHere.repairerId === unit.id)) {
      cancelledRepair = bHere;
      bHere.underRepair = false;
      bHere.repairTurnsLeft = 0;
      bHere.repairerId = null;
    }
  }

  state.units = state.units.filter(u => u.id !== unit.id);
  if (state.stats && state.stats[team]) {
    state.stats[team].unitsLost += popFreed;
  }
  recordTimelineSnapshot(state);
  const popStatus = getPopulationStatus(state, team);
  checkWinCondition(state);
  return {
    ok: true,
    sacrificed: unit,
    popFreed,
    cargoCount,
    cancelledConstruction,
    cancelledRepair,
    popStatus
  };
}

/**
 * Fog of War & Forest Stealth (REQ-008, CRIT-007, CRIT-009)
 */
export function computeVisibility(state, team) {
  const visibleTiles = new Set();
  const visibleUnits = new Set();

  if (!state.fogOfWar) {
    for (let y = 0; y < state.size; y++) {
      for (let x = 0; x < state.size; x++) visibleTiles.add(`${x},${y}`);
    }
    for (const u of state.units) visibleUnits.add(u.id);
    return { visibleTiles, visibleUnits };
  }

  const friendlyUnits = state.units.filter(u => u.team === team);
  const friendlyBuildings = state.buildings.filter(b => b.team === team && !b.underConstruction);
  const hasCartography = hasTech(state, team, 'sci_1');
  const scoutStealthRange = hasCartography ? 4 : 2;
  const towerStealthRange = hasCartography ? 2 : 1;

  for (const u of friendlyUnits) {
    const tDef = TERRAIN_TYPES[state.grid[u.y][u.x]];
    const uStats = getEffectiveUnitStats(state, team, u.type);
    const radius = (uStats ? uStats.vision : UNIT_TYPES[u.type].vision) + (tDef.visionBonus || 0);
    addManhattanRadius(visibleTiles, state.size, u.x, u.y, radius);
  }

  for (const b of friendlyBuildings) {
    const bStats = getEffectiveBuildingStats(state, team, b.type);
    const radius = bStats ? bStats.vision : BUILDING_TYPES[b.type].vision;
    addManhattanRadius(visibleTiles, state.size, b.x, b.y, radius);
  }

  for (const u of state.units) {
    if (u.team === team) {
      visibleUnits.add(u.id);
      continue;
    }
    if (!visibleTiles.has(`${u.x},${u.y}`)) continue;

    const tDef = TERRAIN_TYPES[state.grid[u.y][u.x]];
    const bHere = getBuildingAt(state, u.x, u.y);
    if (tDef.stealth && !bHere) {
      // Forest stealth: orthogonal adjacency (dist <= 1), friendly Scout (<= 2; <= 4 with Cartography), or Guard Tower (<= 2 with Cartography)
      const spottedAdj =
        friendlyUnits.some(f => Math.abs(f.x - u.x) + Math.abs(f.y - u.y) <= 1) ||
        friendlyBuildings.some(b => {
          const maxDetect = b.type === 'tower' ? towerStealthRange : 1;
          return Math.abs(b.x - u.x) + Math.abs(b.y - u.y) <= maxDetect;
        });
      const spottedByScout = friendlyUnits.some(
        f => f.type === 'scout' && Math.abs(f.x - u.x) + Math.abs(f.y - u.y) <= scoutStealthRange
      );
      if (spottedAdj || spottedByScout) visibleUnits.add(u.id);
    } else {
      visibleUnits.add(u.id);
    }
  }

  return { visibleTiles, visibleUnits };
}

function addManhattanRadius(set, size, cx, cy, r) {
  for (let dy = -r; dy <= r; dy++) {
    const rem = r - Math.abs(dy);
    const ny = cy + dy;
    if (ny < 0 || ny >= size) continue;
    for (let dx = -rem; dx <= rem; dx++) {
      const nx = cx + dx;
      if (nx >= 0 && nx < size) set.add(`${nx},${ny}`);
    }
  }
}

/**
 * Same-Type Unit Combining / Joining ("Join" — Option A HP Overflow Refund):
 * Two friendly units of the exact same type can combine if at least one is below max 10 HP,
 * neither is a Villager locked in 1-turn construction, and (for Wagons) combined passengers <= 2.
 */
export function canCombineUnits(unit, target, state = null) {
  if (!unit || !target || unit.id === target.id) return false;
  if (unit.team !== target.team || unit.type !== target.type) return false;
  if (unit.buildingTargetId || target.buildingTargetId) return false;
  if (
    state &&
    Array.isArray(state.buildings) &&
    state.buildings.some(
      b =>
        (b.underConstruction && (b.builderId === unit.id || b.builderId === target.id)) ||
        (b.underRepair && (b.repairerId === unit.id || b.repairerId === target.id))
    )
  ) {
    return false;
  }

  const uDef = UNIT_TYPES[unit.type];
  if (!uDef || uDef.automated) return false;
  const maxHp = uDef.hp || 10;
  if (unit.hp >= maxHp && target.hp >= maxHp) return false;

  if (unit.type === 'wagon') {
    const c1 = Array.isArray(unit.cargo) ? unit.cargo.length : 0;
    const c2 = Array.isArray(target.cargo) ? target.cargo.length : 0;
    if (c1 + c2 > (UNIT_TYPES.wagon.capacity || 2)) return false;
  }
  return true;
}

/**
 * Computes combined HP (capped at 10) and Option A resource refund for any overflow HP above 10:
 * refunds round(cost * overflow / 10) Meat & Coin, guaranteeing at least +1 Coin whenever overflow >= 2 HP.
 */
export function previewUnitCombine(unit, target, state = null) {
  if (!canCombineUnits(unit, target, state)) return null;
  const uDef = UNIT_TYPES[unit.type];
  const maxHp = uDef.hp || 10;
  const totalHp = unit.hp + target.hp;
  const newHp = Math.min(maxHp, totalHp);
  const overflowHp = Math.max(0, totalHp - maxHp);

  let refundMeat = 0;
  let refundCoin = 0;
  if (overflowHp > 0) {
    const baseCost = uDef.cost || {};
    const frac = overflowHp / maxHp;
    refundMeat = Math.min(baseCost.meat || 0, Math.round((baseCost.meat || 0) * frac));
    refundCoin = Math.min(baseCost.coin || 0, Math.round((baseCost.coin || 0) * frac));
    if (overflowHp >= 2 && refundCoin < 1) {
      refundCoin = 1;
    }
  }

  return {
    sourceHp: unit.hp,
    targetHp: target.hp,
    totalHp,
    newHp,
    overflowHp,
    refundMeat,
    refundCoin
  };
}

/**
 * Orthogonal Movement, Wagon Loading & Same-Type Unit Combining (REQ-006, REQ-007, DEC-015)
 */
function getTerrainStepCost(state, team, uDef, terrainId) {
  const tDef = TERRAIN_TYPES[terrainId];
  if (!tDef) return Infinity;
  if (
    uDef.unitClass === 'siege' &&
    (terrainId === 'forest' || terrainId === 'water') &&
    hasTech(state, team, 'sci_3')
  ) {
    return 2;
  }
  return tDef.moveCost[uDef.unitClass];
}

/**
 * Returns true if `unit` can board `transport` (any friendly transport vehicle with `capacity > 0`,
 * such as a Wagon or future transport ships).
 * Soldiers (`unitClass === 'soldier'`) and non-automated Civilians (`unitClass === 'civilian'`, e.g. Villagers)
 * can board transport vehicles.
 */
export function canUnitBoardTransport(unit, transport) {
  if (!unit || !transport || unit.id === transport.id || unit.team !== transport.team) {
    return false;
  }
  const uDef = UNIT_TYPES[unit.type];
  const tDef = UNIT_TYPES[transport.type];
  if (!uDef || !tDef || !(tDef.capacity > 0) || uDef.automated) {
    return false;
  }
  if (uDef.unitClass !== 'soldier' && uDef.unitClass !== 'civilian') {
    return false;
  }
  const cargoCount = Array.isArray(transport.cargo) ? transport.cargo.length : 0;
  return cargoCount < tDef.capacity;
}

export function getReachableTiles(state, unitId) {
  const unit = getUnitById(state, unitId);
  const dist = new Map();
  const parent = new Map();
  const stoppable = new Set();
  const mergeable = new Set();
  if (!unit || UNIT_TYPES[unit.type]?.automated || unit.acted || unit.moved || isMandatorySacrificeActive(state, unit.team)) {
    return { dist, parent, stoppable, mergeable };
  }

  const uDef = UNIT_TYPES[unit.type];
  const uStats = getEffectiveUnitStats(state, unit.team, unit.type);
  const moveBudget = uStats ? uStats.move : uDef.move;
  const { visibleUnits } = computeVisibility(state, unit.team);
  const startKey = `${unit.x},${unit.y}`;
  dist.set(startKey, 0);
  stoppable.add(startKey);

  const queue = [[unit.x, unit.y, 0]];
  while (queue.length > 0) {
    queue.sort((a, b) => a[2] - b[2]);
    const [cx, cy, costSoFar] = queue.shift();
    const cKey = `${cx},${cy}`;
    if (costSoFar > dist.get(cKey)) continue;

    for (const [dx, dy] of [[0, -1], [1, 0], [0, 1], [-1, 0]]) {
      const nx = cx + dx;
      const ny = cy + dy;
      if (nx < 0 || nx >= state.size || ny < 0 || ny >= state.size) continue;

      const b = getBuildingAt(state, nx, ny);
      // All Walls are completely non-traversable (DEC-015); intact enemy buildings also block entry
      if (b && (b.type === 'wall' || b.team !== unit.team)) continue;

      const occ = getUnitAt(state, nx, ny);
      // Visible enemy units block traversal (hidden forest enemies block when bumped or are avoided if visible)
      if (occ && occ.team !== unit.team && visibleUnits.has(occ.id)) continue;

      const stepCost = b ? 1 : getTerrainStepCost(state, unit.team, uDef, state.grid[ny][nx]);
      if (!Number.isFinite(stepCost)) continue;

      const newCost = costSoFar + stepCost;
      const nKey = `${nx},${ny}`;
      if (newCost <= moveBudget && (!dist.has(nKey) || newCost < dist.get(nKey))) {
        dist.set(nKey, newCost);
        parent.set(nKey, [cx, cy]);
        queue.push([nx, ny, newCost]);

        // Can stop if tile is empty, has a friendly transport with space, OR has a same-type friendly unit eligible to Combine
        if (!occ) {
          stoppable.add(nKey);
        } else if (canUnitBoardTransport(unit, occ)) {
          stoppable.add(nKey);
        } else if (canCombineUnits(unit, occ, state)) {
          stoppable.add(nKey);
          mergeable.add(nKey);
        }
      }
    }
  }

  return { dist, parent, stoppable, mergeable };
}

/**
 * Standing Attack Range Preview (DEC-032):
 * Computes the exact tiles an entity can attack FROM ITS CURRENT POSITION ONLY (`rangeTiles`),
 * plus any minimum-range blind-spot tiles (`blindSpotTiles` on Archers [2-3] & Catapults [2-4]),
 * never expanding hypothetically across post-move squares. Returns null for 0-attack transports (Wagon/Donkey).
 */
export function getStandingAttackRange(state, entityId, isTower = false) {
  if (!state) return null;
  let cx = 0;
  let cy = 0;
  let minRange = 0;
  let maxRange = 0;
  let power = 0;
  let isRanged = false;
  let unitType = null;

  if (isTower) {
    const tower = getBuildingById(state, entityId);
    if (!tower || tower.type !== 'tower' || tower.underConstruction) return null;
    const bStats = getEffectiveBuildingStats(state, tower.team, 'tower');
    cx = tower.x;
    cy = tower.y;
    minRange = bStats.minRange || 1;
    maxRange = bStats.maxRange || 0;
    power = bStats.power || 0;
    isRanged = true;
    unitType = 'tower';
  } else {
    const unit = getUnitById(state, entityId);
    if (!unit) return null;
    const uDef = UNIT_TYPES[unit.type];
    if (!uDef) return null;
    const uStats = getEffectiveUnitStats(state, unit.team, unit.type);
    cx = unit.x;
    cy = unit.y;
    minRange = uStats.minRange || 0;
    maxRange = uStats.maxRange || 0;
    power = uStats.power || 0;
    isRanged = Boolean(uDef.ranged);
    unitType = unit.type;
  }

  if (power <= 0 || maxRange <= 0) return null;

  const rangeTiles = new Set();
  const blindSpotTiles = new Set();
  for (let y = 0; y < state.size; y++) {
    for (let x = 0; x < state.size; x++) {
      const d = Math.abs(x - cx) + Math.abs(y - cy);
      if (d === 0) continue;
      if (d >= minRange && d <= maxRange) {
        rangeTiles.add(`${x},${y}`);
      } else if (minRange > 1 && d < minRange) {
        blindSpotTiles.add(`${x},${y}`);
      }
    }
  }

  return {
    entityId,
    isTower: Boolean(isTower),
    unitType,
    x: cx,
    y: cy,
    isRanged,
    minRange,
    maxRange,
    rangeTiles,
    blindSpotTiles
  };
}

/**
 * Enemy Threat Range Preview (REQ-017, DEC-024, CRIT-019):
 * Projects an enemy unit's or enemy Guard Tower's full next-turn movement reach (`moveTiles`) and
 * attack strike envelope (`attackTiles`), preserving Move-or-Fire minimum-range dead-zones (`deadZoneTiles`)
 * on Archers (Range 2-3) and Catapults (Range 2-4) and strictly respecting Fog of War visibility.
 */
export function getEnemyThreatRange(state, viewerTeam, entityId, isTower = false) {
  if (!state) return null;
  const { visibleUnits } = computeVisibility(state, viewerTeam);
  const moveTiles = new Set();
  const attackTiles = new Set();
  const deadZoneTiles = new Set();

  if (isTower) {
    const tower = getBuildingById(state, entityId);
    if (!tower || tower.team === viewerTeam || tower.type !== 'tower' || tower.underConstruction) {
      return null;
    }
    const bStats = getEffectiveBuildingStats(state, tower.team, 'tower');
    for (let y = 0; y < state.size; y++) {
      for (let x = 0; x < state.size; x++) {
        const d = Math.abs(x - tower.x) + Math.abs(y - tower.y);
        if (d >= bStats.minRange && d <= bStats.maxRange) {
          attackTiles.add(`${x},${y}`);
        }
      }
    }
    return {
      entityId: tower.id,
      isTower: true,
      unitType: 'tower',
      x: tower.x,
      y: tower.y,
      isRanged: true,
      minRange: bStats.minRange,
      maxRange: bStats.maxRange,
      move: 0,
      moveTiles,
      attackTiles,
      deadZoneTiles
    };
  }

  const unit = getUnitById(state, entityId);
  if (!unit || unit.team === viewerTeam || !visibleUnits.has(unit.id)) {
    return null;
  }

  const uDef = UNIT_TYPES[unit.type];
  const uStats = getEffectiveUnitStats(state, unit.team, unit.type);
  const moveBudget = uStats ? uStats.move : uDef.move;
  const dist = new Map();
  const stoppable = new Set();
  const startKey = `${unit.x},${unit.y}`;
  dist.set(startKey, 0);
  stoppable.add(startKey);

  // Dijkstra movement reach using only obstacles visible to viewerTeam (zero Fog-of-War leaks!)
  const queue = [[unit.x, unit.y, 0]];
  while (queue.length > 0) {
    queue.sort((a, b) => a[2] - b[2]);
    const [cx, cy, costSoFar] = queue.shift();
    const cKey = `${cx},${cy}`;
    if (costSoFar > dist.get(cKey)) continue;

    for (const [dx, dy] of [[0, -1], [1, 0], [0, 1], [-1, 0]]) {
      const nx = cx + dx;
      const ny = cy + dy;
      if (nx < 0 || nx >= state.size || ny < 0 || ny >= state.size) continue;

      const b = getBuildingAt(state, nx, ny);
      if (b && (b.type === 'wall' || b.team !== unit.team)) continue;

      const occ = getUnitAt(state, nx, ny);
      const occVisible = Boolean(occ && (occ.team === viewerTeam || visibleUnits.has(occ.id)));
      if (occVisible && occ.team !== unit.team) continue;

      const stepCost = b ? 1 : getTerrainStepCost(state, unit.team, uDef, state.grid[ny][nx]);
      if (!Number.isFinite(stepCost)) continue;

      const newCost = costSoFar + stepCost;
      const nKey = `${nx},${ny}`;
      if (newCost <= moveBudget && (!dist.has(nKey) || newCost < dist.get(nKey))) {
        dist.set(nKey, newCost);
        queue.push([nx, ny, newCost]);
        if (!occVisible) {
          stoppable.add(nKey);
          moveTiles.add(nKey);
        }
      }
    }
  }

  if (uDef.ranged && uStats.maxRange > 0) {
    // Move-OR-Fire ranged units: can shoot minRange..maxRange from CURRENT position
    for (let y = 0; y < state.size; y++) {
      for (let x = 0; x < state.size; x++) {
        const d = Math.abs(x - unit.x) + Math.abs(y - unit.y);
        if (d >= uStats.minRange && d <= uStats.maxRange) {
          attackTiles.add(`${x},${y}`);
        } else if (d >= 1 && d < uStats.minRange) {
          deadZoneTiles.add(`${x},${y}`);
        }
      }
    }
  } else if (!uDef.ranged && uStats.maxRange > 0) {
    // Direct/Melee units: can Move AND Attack (Range 1 from any stoppable tile)
    for (const sKey of stoppable) {
      const [sx, sy] = sKey.split(',').map(Number);
      for (let dy = -uStats.maxRange; dy <= uStats.maxRange; dy++) {
        const rem = uStats.maxRange - Math.abs(dy);
        const ny = sy + dy;
        if (ny < 0 || ny >= state.size) continue;
        for (let dx = -rem; dx <= rem; dx++) {
          const d = Math.abs(dx) + Math.abs(dy);
          if (d < uStats.minRange || d > uStats.maxRange) continue;
          const nx = sx + dx;
          if (nx >= 0 && nx < state.size && !(nx === unit.x && ny === unit.y)) {
            attackTiles.add(`${nx},${ny}`);
          }
        }
      }
    }
  }

  return {
    entityId: unit.id,
    isTower: false,
    unitType: unit.type,
    x: unit.x,
    y: unit.y,
    isRanged: Boolean(uDef.ranged),
    minRange: uStats.minRange,
    maxRange: uStats.maxRange,
    move: moveBudget,
    moveTiles,
    attackTiles,
    deadZoneTiles
  };
}

export function buildPath(parentMap, toX, toY) {
  const path = [];
  let cur = [toX, toY];
  while (cur) {
    path.unshift(cur);
    cur = parentMap.get(`${cur[0]},${cur[1]}`);
  }
  return path;
}

export function moveUnit(state, unitId, toX, toY) {
  const unit = getUnitById(state, unitId);
  if (!unit || unit.team !== state.activeTeam || unit.acted || unit.moved) {
    return { ok: false, reason: 'Unit cannot move.' };
  }
  if (isMandatorySacrificeActive(state, unit.team)) {
    return { ok: false, reason: 'Over Population Capacity — Sacrifice surplus units first.' };
  }

  const { parent, stoppable } = getReachableTiles(state, unitId);
  const destKey = `${toX},${toY}`;
  if (!stoppable.has(destKey)) {
    return { ok: false, reason: 'Destination not reachable.' };
  }

  const path = buildPath(parent, toX, toY);

  // Fog-of-War ambush check along path (if a hidden enemy is sitting in a forest along the path)
  for (let i = 1; i < path.length; i++) {
    const [px, py] = path[i];
    const occ = getUnitAt(state, px, py);
    if (occ && occ.team !== unit.team) {
      // Stop right before the hidden unit and end unit's action (classic Advance Wars trap!)
      const [prevX, prevY] = path[i - 1];
      if ((prevX !== unit.x || prevY !== unit.y) && unit.type === 'villager') {
        unit.harvesting = false;
      }
      unit.facing = unit.team === 1 ? 1 : -1;
      unit.x = prevX;
      unit.y = prevY;
      unit.moved = true;
      unit.acted = true;
      return { ok: true, ambushed: true, path: path.slice(0, i) };
    }
  }

  const movedTile = toX !== unit.x || toY !== unit.y;
  if (movedTile && unit.type === 'villager') {
    unit.harvesting = false;
  }
  unit.facing = unit.team === 1 ? 1 : -1;

  const occ = getUnitAt(state, toX, toY);
  if (occ && canUnitBoardTransport(unit, occ)) {
    // Load eligible unit (Soldier or Civilian) into transport vehicle!
    const ghostUnit = { ...unit, isBuilding: false, cargo: [] };
    unit.moved = true;
    unit.acted = true;
    if (!Array.isArray(occ.cargo)) occ.cargo = [];
    occ.cargo.push({ ...unit, cargo: [] });
    state.units = state.units.filter(u => u.id !== unit.id);
    return { ok: true, loadedIntoWagon: occ.id, ghostUnit, path };
  }

  if (occ && occ.id !== unit.id && canCombineUnits(unit, occ, state)) {
    // Combine / Join Same-Type Units (Option A Overflow Refund)!
    const preview = previewUnitCombine(unit, occ, state);
    const ghostUnit = { ...unit, isBuilding: false, cargo: [] };
    const targetStartHp = occ.hp;
    occ.hp = preview.newHp;
    if (unit.type === 'wagon' && Array.isArray(unit.cargo) && unit.cargo.length > 0) {
      occ.cargo = [...(occ.cargo || []), ...unit.cargo];
    }
    occ.moved = true;
    occ.acted = true;

    const pRes = state.players[unit.team].resources;
    pRes.meat += preview.refundMeat;
    pRes.coin += preview.refundCoin;

    state.units = state.units.filter(u => u.id !== unit.id);
    recordTimelineSnapshot(state);
    return {
      ok: true,
      mergedIntoId: occ.id,
      ghostUnit,
      sourceHp: preview.sourceHp,
      targetStartHp,
      newHp: preview.newHp,
      overflowHp: preview.overflowHp,
      refund: { meat: preview.refundMeat, coin: preview.refundCoin },
      path
    };
  }

  unit.x = toX;
  unit.y = toY;
  unit.moved = true;
  if (Array.isArray(path) && path.length >= 2) {
    const prevStep = path[path.length - 2];
    unit.lastMovePrevTile = { x: prevStep[0], y: prevStep[1] };
  } else {
    unit.lastMovePrevTile = null;
  }

  // Ranged units (Archers, Catapults) choose Move OR Fire (DEC-009)
  if (movedTile && UNIT_TYPES[unit.type].ranged) {
    unit.acted = true;
  }

  return { ok: true, path };
}

export function waitUnit(state, unitId) {
  const unit = getUnitById(state, unitId);
  if (!unit || unit.team !== state.activeTeam) return false;
  if (isMandatorySacrificeActive(state, unit.team)) return false;
  if (unit.type === 'villager') {
    unit.harvesting = false;
  }
  unit.moved = true;
  unit.acted = true;
  return true;
}

/**
 * Reverts a pre-action unit move back to its starting tile (DEC-037).
 * Caller enforces Fog-of-War reveal lock (no undo if the move spotted a previously hidden enemy).
 */
export function undoUnitMove(state, unitId, fromX, fromY, wasHarvesting = false) {
  if (!state || state.winner) return { ok: false, reason: 'Match has ended.' };
  const unit = getUnitById(state, unitId);
  if (!unit || unit.team !== state.activeTeam) return { ok: false, reason: 'Invalid unit.' };
  if (isMandatorySacrificeActive(state, unit.team)) {
    return { ok: false, reason: 'Over Population Capacity — Sacrifice surplus units first.' };
  }
  if (!unit.moved || unit.acted) {
    return { ok: false, reason: 'Unit cannot undo move after acting.' };
  }
  if (fromX < 0 || fromX >= state.size || fromY < 0 || fromY >= state.size) {
    return { ok: false, reason: 'Invalid origin tile.' };
  }
  const occ = getUnitAt(state, fromX, fromY);
  if (occ && occ.id !== unit.id) {
    return { ok: false, reason: 'Origin tile is occupied.' };
  }

  unit.x = fromX;
  unit.y = fromY;
  unit.lastMovePrevTile = null;
  unit.moved = false;
  unit.acted = false;
  if (unit.type === 'villager') {
    unit.harvesting = Boolean(wasHarvesting);
  }
  return { ok: true, unit };
}

/**
 * Regiment Multi-Unit Selection & Elastic March (DEC-039):
 * - Up to MAX_REGIMENT_SIZE (6) idle active-team non-automated units within REGIMENT_MAX_SPREAD (5) tiles of anchor.
 * - Shared movement cap = min(unit.move) across all regiment members (slowest unit sets pace).
 * - Elastic formation: keeps exact relative offsets on open terrain; individual units flow smoothly around
 *   Mountains, Water, Walls, or occupied tiles without ever collapsing/merging/boarding or stranding a unit.
 */
export function canAddUnitToRegiment(state, regimentIds, unitId) {
  if (!state || state.winner) return { ok: false, reason: 'Match has ended.' };
  if (isMandatorySacrificeActive(state, state.activeTeam)) {
    return { ok: false, reason: 'Over Population Capacity — Sacrifice surplus units first.' };
  }
  const u = getUnitById(state, unitId);
  if (!u || u.team !== state.activeTeam) {
    return { ok: false, reason: 'Only your own units can join a regiment.' };
  }
  if (UNIT_TYPES[u.type]?.automated) {
    return { ok: false, reason: 'Automated units cannot join a regiment.' };
  }
  if (u.moved || u.acted || u.buildingTargetId) {
    return { ok: false, reason: 'Only idle units that have not moved can join a regiment.' };
  }
  const existing = Array.isArray(regimentIds) ? regimentIds : [];
  if (existing.includes(unitId)) {
    return { ok: false, reason: 'Unit is already in the regiment.' };
  }
  if (existing.length >= MAX_REGIMENT_SIZE) {
    return { ok: false, reason: `Regiment full (max ${MAX_REGIMENT_SIZE} units).` };
  }
  if (existing.length > 0) {
    const anchor = getUnitById(state, existing[0]);
    if (anchor) {
      const dist = Math.abs(u.x - anchor.x) + Math.abs(u.y - anchor.y);
      if (dist > REGIMENT_MAX_SPREAD) {
        return {
          ok: false,
          reason: `Too far from regiment leader (must be within ${REGIMENT_MAX_SPREAD} tiles).`
        };
      }
    }
  }
  return { ok: true };
}

function getRegimentMemberReachable(state, unit, moveBudget, memberIdSet, visibleUnits) {
  const uDef = UNIT_TYPES[unit.type];
  const dist = new Map();
  const parent = new Map();
  const stoppable = new Set();
  const startKey = `${unit.x},${unit.y}`;
  dist.set(startKey, 0);
  stoppable.add(startKey);

  const queue = [[unit.x, unit.y, 0]];
  while (queue.length > 0) {
    queue.sort((a, b) => a[2] - b[2]);
    const [cx, cy, costSoFar] = queue.shift();
    const cKey = `${cx},${cy}`;
    if (costSoFar > dist.get(cKey)) continue;

    for (const [dx, dy] of [[0, -1], [1, 0], [0, 1], [-1, 0]]) {
      const nx = cx + dx;
      const ny = cy + dy;
      if (nx < 0 || nx >= state.size || ny < 0 || ny >= state.size) continue;

      const b = getBuildingAt(state, nx, ny);
      if (b) {
        if (b.type === 'wall') continue;
        if (b.team !== unit.team) continue;
      }

      const occ = getUnitAt(state, nx, ny);
      const enemyVisible = occ && occ.team !== unit.team && visibleUnits.has(occ.id);
      if (enemyVisible) continue;

      const tDef = TERRAIN_TYPES[state.grid[ny][nx]];
      const stepCost = b ? 1 : tDef.moveCost[uDef.unitClass];
      if (!Number.isFinite(stepCost)) continue;

      const newCost = costSoFar + stepCost;
      const nKey = `${nx},${ny}`;
      if (newCost <= moveBudget && (!dist.has(nKey) || newCost < dist.get(nKey))) {
        dist.set(nKey, newCost);
        parent.set(nKey, [cx, cy]);
        queue.push([nx, ny, newCost]);

        // Hard Rule #3: Regiment marches NEVER merge units or board Wagons.
        // Empty tiles and tiles currently occupied by other regiment members (for column marching) are stoppable.
        if (!occ || (occ.team === unit.team && memberIdSet.has(occ.id))) {
          stoppable.add(nKey);
        }
      }
    }
  }

  return { dist, parent, stoppable };
}

function isTerrainConnectedWithinSteps(state, unit, fromX, fromY, toX, toY, maxSteps) {
  if (fromX === toX && fromY === toY) return true;
  if (Math.abs(fromX - toX) + Math.abs(fromY - toY) > maxSteps) return false;
  const uDef = UNIT_TYPES[unit.type];
  const visited = new Set([`${fromX},${fromY}`]);
  const queue = [[fromX, fromY, 0]];
  while (queue.length > 0) {
    const [cx, cy, steps] = queue.shift();
    if (steps >= maxSteps) continue;
    for (const [dx, dy] of [[0, -1], [1, 0], [0, 1], [-1, 0]]) {
      const nx = cx + dx;
      const ny = cy + dy;
      if (nx < 0 || nx >= state.size || ny < 0 || ny >= state.size) continue;
      const key = `${nx},${ny}`;
      if (visited.has(key)) continue;
      const b = getBuildingAt(state, nx, ny);
      if (b && (b.type === 'wall' || b.team !== unit.team)) continue;
      const tDef = TERRAIN_TYPES[state.grid[ny][nx]];
      const stepCost = b ? 1 : tDef.moveCost[uDef.unitClass];
      if (!Number.isFinite(stepCost)) continue;
      if (nx === toX && ny === toY) return true;
      visited.add(key);
      queue.push([nx, ny, steps + 1]);
    }
  }
  return false;
}

function orderRegimentMovesFrontToBack(moves) {
  const remaining = [...moves];
  const ordered = [];
  while (remaining.length > 0) {
    const occupiedStarts = new Set(remaining.map(m => `${m.fromX},${m.fromY}`));
    const idx = remaining.findIndex(m => {
      const destKey = `${m.toX},${m.toY}`;
      return destKey === `${m.fromX},${m.fromY}` || !occupiedStarts.has(destKey);
    });
    if (idx >= 0) {
      ordered.push(remaining.splice(idx, 1)[0]);
    } else {
      // Cycle (e.g., mutual swap): append remaining in order; executeRegimentMarch handles cycles atomically
      ordered.push(...remaining);
      break;
    }
  }
  return ordered;
}

export function planRegimentMarch(state, unitIds, rallyX, rallyY, precomputed = null) {
  if (!state || state.winner || !Array.isArray(unitIds) || unitIds.length === 0) return null;
  if (isMandatorySacrificeActive(state, state.activeTeam)) return null;
  if (rallyX < 0 || rallyX >= state.size || rallyY < 0 || rallyY >= state.size) return null;

  let units;
  let memberIdSet;
  let minMove;
  let memberReach;

  if (precomputed) {
    units = precomputed.units;
    memberIdSet = precomputed.memberIdSet;
    minMove = precomputed.minMove;
    memberReach = precomputed.memberReach;
  } else {
    units = [];
    const seen = new Set();
    for (const id of unitIds) {
      if (seen.has(id)) continue;
      const u = getUnitById(state, id);
      if (!u || u.team !== state.activeTeam || u.moved || u.acted || u.buildingTargetId || UNIT_TYPES[u.type]?.automated) {
        return null;
      }
      seen.add(id);
      units.push(u);
    }
    if (units.length === 0 || units.length > MAX_REGIMENT_SIZE) return null;
    memberIdSet = new Set(units.map(u => u.id));
    minMove = Math.min(...units.map(u => UNIT_TYPES[u.type].move));
    const { visibleUnits } = computeVisibility(state, state.activeTeam);
    memberReach = new Map();
    for (const u of units) {
      memberReach.set(u.id, getRegimentMemberReachable(state, u, minMove, memberIdSet, visibleUnits));
    }
  }

  const anchor = units[0];
  if (rallyX === anchor.x && rallyY === anchor.y) return null;

  const claimed = new Set();
  const assignments = new Map();
  const unassigned = [];

  // Pass 1: Keep exact relative formation slots wherever open & reachable within shared minMove
  for (const u of units) {
    const idealX = rallyX + (u.x - anchor.x);
    const idealY = rallyY + (u.y - anchor.y);
    const idealKey = `${idealX},${idealY}`;
    const reach = memberReach.get(u.id);
    if (
      idealX >= 0 &&
      idealX < state.size &&
      idealY >= 0 &&
      idealY < state.size &&
      reach.stoppable.has(idealKey) &&
      !claimed.has(idealKey)
    ) {
      claimed.add(idealKey);
      assignments.set(u.id, { toX: idealX, toY: idealY, exactSlot: true });
    } else {
      unassigned.push(u);
    }
  }

  // Pass 2: Elastic flow around Mountains, Water, Walls, Forests, or non-regiment units
  // Edge Case #4: Reject rally tile completely if any unit would be stranded behind an impassable barrier
  for (const u of unassigned) {
    const reach = memberReach.get(u.id);
    const idealX = rallyX + (u.x - anchor.x);
    const idealY = rallyY + (u.y - anchor.y);
    const startDistIdeal = Math.abs(u.x - idealX) + Math.abs(u.y - idealY);
    const startDistRally = Math.abs(u.x - rallyX) + Math.abs(u.y - rallyY);
    const offsetDist = Math.abs(u.x - anchor.x) + Math.abs(u.y - anchor.y);
    const maxConnSteps = Math.max(4, offsetDist + 2);

    let best = null;
    for (const key of reach.stoppable) {
      if (claimed.has(key)) continue;
      const [tx, ty] = key.split(',').map(Number);
      const dIdeal = Math.abs(tx - idealX) + Math.abs(ty - idealY);
      const dRally = Math.abs(tx - rallyX) + Math.abs(ty - rallyY);
      const stayedPut = tx === u.x && ty === u.y;

      // Never strand a unit in place unless it is already right beside the rally square
      if (stayedPut && dRally > 1) continue;

      const madeProgress =
        (dIdeal <= 2 && dIdeal < startDistIdeal) ||
        (dRally <= 2 && dRally < startDistRally) ||
        (dIdeal <= 1 && dRally <= 2);
      if (!madeProgress) continue;

      // Ensure unit is not separated from the rally square by an uncrossable river/mountain/wall
      if (!isTerrainConnectedWithinSteps(state, u, tx, ty, rallyX, rallyY, maxConnSteps)) {
        continue;
      }

      const stepDist = reach.dist.get(key) ?? 999;
      if (
        !best ||
        dIdeal < best.dIdeal ||
        (dIdeal === best.dIdeal && dRally < best.dRally) ||
        (dIdeal === best.dIdeal && dRally === best.dRally && stepDist < best.stepDist)
      ) {
        best = { toX: tx, toY: ty, dIdeal, dRally, stepDist };
      }
    }

    if (!best) return null;
    const bestKey = `${best.toX},${best.toY}`;
    claimed.add(bestKey);
    assignments.set(u.id, { toX: best.toX, toY: best.toY, exactSlot: false });
  }

  const rawMoves = units.map(u => {
    const dest = assignments.get(u.id);
    const reach = memberReach.get(u.id);
    const path = buildPath(reach.parent, dest.toX, dest.toY);
    return {
      unitId: u.id,
      fromX: u.x,
      fromY: u.y,
      toX: dest.toX,
      toY: dest.toY,
      path: path.length > 0 ? path : [[u.x, u.y]],
      exactSlot: dest.exactSlot,
      wasHarvesting: Boolean(u.type === 'villager' && u.harvesting)
    };
  });

  if (!rawMoves.some(m => m.toX !== m.fromX || m.toY !== m.fromY)) {
    return null;
  }

  const moves = orderRegimentMovesFrontToBack(rawMoves);
  return {
    anchorId: anchor.id,
    rallyX,
    rallyY,
    minMove,
    moves
  };
}

export function getRegimentReachableTiles(state, unitIds) {
  const validRallyTiles = new Set();
  const plans = new Map();
  if (!state || state.winner || !Array.isArray(unitIds) || unitIds.length === 0) {
    return { minMove: 0, anchorId: null, validRallyTiles, plans };
  }
  if (isMandatorySacrificeActive(state, state.activeTeam)) {
    return { minMove: 0, anchorId: null, validRallyTiles, plans };
  }

  const units = [];
  const seen = new Set();
  for (const id of unitIds) {
    if (seen.has(id)) continue;
    const u = getUnitById(state, id);
    if (!u || u.team !== state.activeTeam || u.moved || u.acted || u.buildingTargetId || UNIT_TYPES[u.type]?.automated) {
      return { minMove: 0, anchorId: null, validRallyTiles, plans };
    }
    seen.add(id);
    units.push(u);
  }
  if (units.length === 0 || units.length > MAX_REGIMENT_SIZE) {
    return { minMove: 0, anchorId: null, validRallyTiles, plans };
  }

  const anchor = units[0];
  const memberIdSet = new Set(units.map(u => u.id));
  const minMove = Math.min(...units.map(u => UNIT_TYPES[u.type].move));
  const { visibleUnits } = computeVisibility(state, state.activeTeam);
  const memberReach = new Map();
  for (const u of units) {
    memberReach.set(u.id, getRegimentMemberReachable(state, u, minMove, memberIdSet, visibleUnits));
  }

  const precomputed = { units, memberIdSet, minMove, memberReach };
  const anchorReach = memberReach.get(anchor.id);

  for (const key of anchorReach.stoppable) {
    const [rx, ry] = key.split(',').map(Number);
    if (rx === anchor.x && ry === anchor.y) continue;
    const plan = planRegimentMarch(state, unitIds, rx, ry, precomputed);
    if (plan) {
      validRallyTiles.add(key);
      plans.set(key, plan);
    }
  }

  return {
    minMove,
    anchorId: anchor.id,
    validRallyTiles,
    plans
  };
}

export function executeRegimentMarch(state, plan) {
  if (!state || state.winner || !plan || !Array.isArray(plan.moves) || plan.moves.length === 0) {
    return { ok: false, reason: 'Invalid regiment march plan.' };
  }
  if (isMandatorySacrificeActive(state, state.activeTeam)) {
    return { ok: false, reason: 'Over Population Capacity — Sacrifice surplus units first.' };
  }

  const team = state.activeTeam;
  const memberIds = new Set(plan.moves.map(m => m.unitId));
  for (const m of plan.moves) {
    const u = getUnitById(state, m.unitId);
    if (!u || u.team !== team || u.moved || u.acted || u.buildingTargetId) {
      return { ok: false, reason: 'One or more regiment units can no longer move.' };
    }
    if (u.x !== m.fromX || u.y !== m.fromY) {
      return { ok: false, reason: 'Regiment formation changed before marching.' };
    }
  }

  const preVis = computeVisibility(state, team);
  const preVisibleEnemies = new Set(
    [...preVis.visibleUnits].filter(id => {
      const u = getUnitById(state, id);
      return Boolean(u && u.team !== team);
    })
  );

  // Check for Fog-of-War forest ambushes in front-to-back move order
  const ordered = orderRegimentMovesFrontToBack(plan.moves);
  const executedMoves = [];
  const undoRecords = [];
  let ambushed = false;
  let ambushedUnitId = null;

  // Track where units will end up so cyclic swaps never cause unit overlap
  for (let idx = 0; idx < ordered.length; idx++) {
    const m = ordered[idx];
    const u = getUnitById(state, m.unitId);
    if (!u) continue;

    let hitAmbushStep = -1;
    for (let i = 1; i < m.path.length; i++) {
      const [px, py] = m.path[i];
      const occ = getUnitAt(state, px, py);
      if (occ && occ.team !== u.team) {
        hitAmbushStep = i;
        break;
      }
    }

    if (hitAmbushStep >= 0) {
      const [stopX, stopY] = m.path[hitAmbushStep - 1];
      const movedTile = stopX !== u.x || stopY !== u.y;
      if (movedTile && u.type === 'villager') u.harvesting = false;
      u.facing = u.team === 1 ? 1 : -1;
      u.x = stopX;
      u.y = stopY;
      u.moved = true;
      u.acted = true;
      ambushed = true;
      ambushedUnitId = u.id;
      executedMoves.push({
        unitId: u.id,
        fromX: m.fromX,
        fromY: m.fromY,
        toX: stopX,
        toY: stopY,
        path: m.path.slice(0, hitAmbushStep),
        ambushed: true
      });
      // Halt the rest of the regiment immediately so trailing units don't walk into the trap
      break;
    }

    // Check if destination is temporarily occupied by another later member of this same march (swap cycle)
    const occAtDest = getUnitAt(state, m.toX, m.toY);
    if (occAtDest && occAtDest.id !== u.id && !memberIds.has(occAtDest.id)) {
      return { ok: false, reason: 'Destination became occupied.' };
    }

    const movedTile = m.toX !== u.x || m.toY !== u.y;
    if (movedTile && u.type === 'villager') {
      u.harvesting = false;
    }
    u.facing = u.team === 1 ? 1 : -1;
    u.x = m.toX;
    u.y = m.toY;
    u.moved = true;
    if (Array.isArray(m.path) && m.path.length >= 2) {
      const prevStep = m.path[m.path.length - 2];
      u.lastMovePrevTile = { x: prevStep[0], y: prevStep[1] };
    } else {
      u.lastMovePrevTile = null;
    }

    executedMoves.push({
      unitId: u.id,
      fromX: m.fromX,
      fromY: m.fromY,
      toX: m.toX,
      toY: m.toY,
      path: m.path,
      ambushed: false
    });
    undoRecords.push({
      unitId: u.id,
      fromX: m.fromX,
      fromY: m.fromY,
      wasHarvesting: Boolean(m.wasHarvesting)
    });
  }

  // Determine post-march status (Option 3A + Edge Cases #1 & #2):
  // - Ranged units (Move-or-Fire) -> acted = true (never queued)
  // - Villagers -> queued if they can build, harvest, repair, build walls, or attack (so you can build on the go!)
  // - Wagons -> queued if carrying cargo with open drop tiles
  // - Melee combat units -> queued ONLY if an enemy target is in attack range; otherwise Wait (acted = true)
  const actionQueue = [];
  for (const em of executedMoves) {
    if (em.ambushed) continue;
    const u = getUnitById(state, em.unitId);
    if (!u) continue;
    const uDef = UNIT_TYPES[u.type];
    const movedTile = em.toX !== em.fromX || em.toY !== em.fromY;

    if (uDef.ranged && movedTile) {
      u.acted = true;
      continue;
    }

    let needsAction = false;
    if (u.type === 'villager') {
      const canAtk = getAttackTargets(state, u.id, false).length > 0;
      const canBuild = getBuildableByVillager(state, u.id).length > 0;
      const canHarvest = Boolean(getVillagerHarvestOption(state, u.id));
      const canRepair = Boolean(getRepairableBuildingForVillager(state, u.id));
      const canWall = canVillagerStartWallBuilder(state, u.id).ok;
      needsAction = canAtk || canBuild || canHarvest || canRepair || canWall;
    } else if (u.type === 'wagon') {
      needsAction = u.cargo.length > 0 && getWagonDropTiles(state, u.id).length > 0;
    } else if (uDef.power > 0 && !uDef.ranged) {
      needsAction = getAttackTargets(state, u.id, false).length > 0;
    }

    if (needsAction) {
      u.acted = false;
      actionQueue.push(u.id);
    } else {
      u.acted = true;
    }
  }

  const postVis = computeVisibility(state, team);
  const revealedNewEnemy = [...postVis.visibleUnits].some(id => {
    if (preVisibleEnemies.has(id)) return false;
    const u = getUnitById(state, id);
    return Boolean(u && u.team !== team);
  });

  return {
    ok: true,
    executedMoves,
    ambushed,
    ambushedUnitId,
    actionQueue,
    revealedNewEnemy,
    undoRecords
  };
}

export function undoRegimentMarch(state, undoRecords) {
  if (!state || state.winner || !Array.isArray(undoRecords) || undoRecords.length === 0) {
    return { ok: false, reason: 'Nothing to undo.' };
  }
  if (isMandatorySacrificeActive(state, state.activeTeam)) {
    return { ok: false, reason: 'Over Population Capacity — Sacrifice surplus units first.' };
  }

  const memberIds = new Set(undoRecords.map(r => r.unitId));
  for (const r of undoRecords) {
    const u = getUnitById(state, r.unitId);
    if (!u || u.team !== state.activeTeam || u.buildingTargetId) {
      return { ok: false, reason: 'Cannot undo regiment march.' };
    }
    if (r.fromX < 0 || r.fromX >= state.size || r.fromY < 0 || r.fromY >= state.size) {
      return { ok: false, reason: 'Invalid origin coordinates.' };
    }
    const occ = getUnitAt(state, r.fromX, r.fromY);
    if (occ && !memberIds.has(occ.id)) {
      return { ok: false, reason: 'An origin tile is now occupied.' };
    }
  }

  // Atomic restoration so column marches never collide on undo
  for (const r of undoRecords) {
    const u = getUnitById(state, r.unitId);
    u.x = r.fromX;
    u.y = r.fromY;
    u.lastMovePrevTile = null;
    u.moved = false;
    u.acted = false;
    if (u.type === 'villager') {
      u.harvesting = Boolean(r.wasHarvesting);
    }
  }

  return { ok: true, restoredCount: undoRecords.length };
}

export function getWagonDropTiles(state, wagonId) {
  const wagon = getUnitById(state, wagonId);
  if (!wagon || !(UNIT_TYPES[wagon.type]?.capacity > 0) || !Array.isArray(wagon.cargo) || wagon.cargo.length === 0) {
    return [];
  }
  if (isMandatorySacrificeActive(state, wagon.team)) return [];
  const tiles = [];
  for (const [dx, dy] of [[0, -1], [1, 0], [0, 1], [-1, 0]]) {
    const nx = wagon.x + dx;
    const ny = wagon.y + dy;
    if (nx < 0 || nx >= state.size || ny < 0 || ny >= state.size) continue;
    const b = getBuildingAt(state, nx, ny);
    if (b && (b.type === 'wall' || b.team !== wagon.team)) continue;
    if (getUnitAt(state, nx, ny)) continue;
    tiles.push({ x: nx, y: ny });
  }
  return tiles;
}

export function unloadWagon(state, wagonId, cargoIndex, dropX, dropY) {
  const wagon = getUnitById(state, wagonId);
  if (!wagon || wagon.team !== state.activeTeam || !(UNIT_TYPES[wagon.type]?.capacity > 0)) {
    return { ok: false, reason: 'Invalid transport.' };
  }
  if (isMandatorySacrificeActive(state, wagon.team)) {
    return { ok: false, reason: 'Over Population Capacity — Sacrifice surplus units first.' };
  }
  if (!Array.isArray(wagon.cargo) || cargoIndex < 0 || cargoIndex >= wagon.cargo.length) {
    return { ok: false, reason: 'No passenger in slot.' };
  }
  const validDrops = getWagonDropTiles(state, wagonId);
  if (!validDrops.some(t => t.x === dropX && t.y === dropY)) {
    return { ok: false, reason: 'Invalid drop square.' };
  }

  const [passenger] = wagon.cargo.splice(cargoIndex, 1);
  passenger.x = dropX;
  passenger.y = dropY;
  passenger.moved = true;
  passenger.acted = true;
  state.units.push(passenger);
  // DEC-045: Loading and unloading never exhausts a transport vehicle!
  return { ok: true, unit: passenger };
}

/**
 * Combat Targeting, Preview & Execution (REQ-008, REQ-013, Section 9.1)
 */
export function getAttackTargets(state, attackerId, isTower = false) {
  if (isMandatorySacrificeActive(state, state.activeTeam)) return [];
  let team, ax, ay, minR, maxR;
  if (isTower) {
    const tower = getBuildingById(state, attackerId);
    if (!tower || tower.type !== 'tower' || tower.underConstruction || tower.acted || tower.team !== state.activeTeam) {
      return [];
    }
    const bStats = getEffectiveBuildingStats(state, tower.team, 'tower');
    team = tower.team;
    ax = tower.x;
    ay = tower.y;
    minR = bStats.minRange;
    maxR = bStats.maxRange;
  } else {
    const unit = getUnitById(state, attackerId);
    if (!unit || unit.acted || unit.team !== state.activeTeam) return [];
    const uStats = getEffectiveUnitStats(state, unit.team, unit.type);
    if (!uStats || uStats.power <= 0) return [];
    // If ranged unit moved onto a new square, unit.acted is already true; if it stayed in place, it can fire
    team = unit.team;
    ax = unit.x;
    ay = unit.y;
    minR = uStats.minRange;
    maxR = uStats.maxRange;
  }

  const { visibleTiles, visibleUnits } = computeVisibility(state, team);
  const targets = [];

  for (let y = 0; y < state.size; y++) {
    for (let x = 0; x < state.size; x++) {
      const d = Math.abs(x - ax) + Math.abs(y - ay);
      if (d < minR || d > maxR) continue;
      if (!visibleTiles.has(`${x},${y}`)) continue;

      const enemyUnit = getUnitAt(state, x, y);
      if (enemyUnit && enemyUnit.team !== team && visibleUnits.has(enemyUnit.id)) {
        targets.push({ x, y, targetType: 'unit', targetId: enemyUnit.id });
        continue;
      }

      const enemyBldg = getBuildingAt(state, x, y);
      if (enemyBldg && enemyBldg.team !== team) {
        targets.push({ x, y, targetType: 'building', targetId: enemyBldg.id });
      }
    }
  }
  return targets;
}

/**
 * Looks up declarative unit-vs-unit & unit-vs-class modifiers from COMBAT_MATCHUPS (DEC-018).
 */
export function getUnitMatchupModifier(attackerType, defenderType) {
  const entry = COMBAT_MATCHUPS[attackerType];
  if (!entry) return { mult: 1.0, ignoreArmorRatio: 0 };

  let mult = 1.0;
  let ignoreArmorRatio = 0;
  const defClass = UNIT_TYPES[defenderType]?.unitClass;

  if (defClass && entry.vsClass && entry.vsClass[defClass]) {
    const cMod = entry.vsClass[defClass];
    if (cMod.mult) mult *= cMod.mult;
    if (cMod.ignoreArmorRatio) ignoreArmorRatio = Math.max(ignoreArmorRatio, cMod.ignoreArmorRatio);
  }
  if (entry.vsUnit && entry.vsUnit[defenderType]) {
    const uMod = entry.vsUnit[defenderType];
    if (uMod.mult) mult *= uMod.mult;
    if (uMod.ignoreArmorRatio) ignoreArmorRatio = Math.max(ignoreArmorRatio, uMod.ignoreArmorRatio);
  }
  return { mult, ignoreArmorRatio };
}

function calculateSingleStrike({ attacker, isTower, attackerPlayer, defender, isBuilding, state }) {
  let basePower;
  let hpScale = 1.0;
  let mult = 1.0;
  let ignoreArmorRatio = 0;

  if (isTower) {
    const tStats = getEffectiveBuildingStats(state, attacker.team, 'tower');
    basePower = tStats ? tStats.power : BUILDING_TYPES.tower.power;
    if (hasTech(state, attacker.team, 'sci_6')) {
      ignoreArmorRatio = Math.max(ignoreArmorRatio, 0.5);
    }
    if (!isBuilding && UNIT_TYPES[defender.type].unitClass === 'siege') {
      // Ballistics (sci_4) doubles Guard Tower anti-siege damage (0.25x -> 0.5x)
      mult *= hasTech(state, attacker.team, 'sci_4') ? 0.5 : 0.25;
    }
    if (isBuilding) {
      mult *= 0.5;
    }
  } else {
    const aDef = UNIT_TYPES[attacker.type];
    const aStats = getEffectiveUnitStats(state, attacker.team, attacker.type);
    basePower = isBuilding && aStats.buildingPower ? aStats.buildingPower : aStats.power;
    hpScale = attacker.hp / 10;

    // Vikings Commander Power: 1.5x melee damage for non-ranged units (REQ-009)
    if (!aDef.ranged && attackerPlayer.meleeBoostActive) {
      mult *= 1.5;
    }

    if (aDef.unitClass === 'siege' && hasTech(state, attacker.team, 'sci_6')) {
      ignoreArmorRatio = Math.max(ignoreArmorRatio, 0.5);
    }

    if (isBuilding) {
      if (aDef.unitClass === 'siege') {
        const isWallOrTower = defender.type === 'wall' || defender.type === 'gate' || defender.type === 'tower';
        const defHasCitadel = hasTech(state, defender.team, 'sci_5');
        let siegeMult;
        if (isWallOrTower) {
          siegeMult = aDef.wallTowerMult || 3.0;
          if (defHasCitadel) {
            siegeMult = siegeMult >= 3.0 ? 2.0 : Math.max(1.25, siegeMult - 0.25);
          }
        } else {
          siegeMult = aDef.buildingMult || 2.0;
          if (defHasCitadel) {
            siegeMult = siegeMult >= 2.0 ? 1.5 : Math.max(1.25, siegeMult - 0.25);
          }
        }
        mult *= siegeMult;
      } else {
        mult *= 0.5;
      }
    } else {
      // Declarative Option B Rock-Paper-Scissors Counter Wheel (DEC-018)
      const mod = getUnitMatchupModifier(attacker.type, defender.type);
      let matchupMult = mod.mult;
      if (
        matchupMult > 1 &&
        (aDef.unitClass === 'soldier' || aDef.unitClass === 'stable') &&
        hasTech(state, attacker.team, 'mil_7')
      ) {
        // War Doctrine (mil_7): +25% bonus to Barracks/Stables counter-wheel advantage (e.g. 1.5x -> 1.75x)
        matchupMult += 0.25;
      }
      mult *= matchupMult;
      ignoreArmorRatio = Math.max(ignoreArmorRatio, mod.ignoreArmorRatio);
    }
  }

  let targetArmor = 0;
  let terrainStars = 0;
  if (isBuilding) {
    const defBStats = getEffectiveBuildingStats(state, defender.team, defender.type);
    const rawArmor = defBStats ? defBStats.armor : BUILDING_TYPES[defender.type].armor;
    targetArmor = rawArmor * (1 - ignoreArmorRatio);
    terrainStars = 0;
  } else {
    const defUStats = getEffectiveUnitStats(state, defender.team, defender.type);
    const rawArmor = defUStats ? defUStats.armor : UNIT_TYPES[defender.type].armor;
    targetArmor = rawArmor * (1 - ignoreArmorRatio);
    const bUnder = getBuildingAt(state, defender.x, defender.y);
    if (bUnder && !bUnder.underConstruction) {
      const bUnderStats = getEffectiveBuildingStats(state, bUnder.team, bUnder.type);
      terrainStars = bUnderStats ? bUnderStats.stars : BUILDING_TYPES[bUnder.type].stars;
    } else {
      terrainStars = TERRAIN_TYPES[state.grid[defender.y][defender.x]].stars;
    }
  }

  const raw = basePower * hpScale * mult * (10 / (10 + targetArmor + terrainStars));
  return Math.max(1, Math.round(raw));
}

export function previewCombat(state, attackerId, targetX, targetY, isTower = false) {
  const attacker = isTower ? getBuildingById(state, attackerId) : getUnitById(state, attackerId);
  if (!attacker) return null;

  const enemyUnit = getUnitAt(state, targetX, targetY);
  const enemyBldg = getBuildingAt(state, targetX, targetY);
  const isBuilding = !(enemyUnit && enemyUnit.team !== attacker.team);
  const defender = isBuilding ? enemyBldg : enemyUnit;
  if (!defender || defender.team === attacker.team) return null;

  const attackerPlayer = state.players[attacker.team];
  const defenderPlayer = state.players[defender.team];

  const damage = calculateSingleStrike({
    attacker,
    isTower,
    attackerPlayer,
    defender,
    isBuilding,
    state
  });

  const defenderEndHp = Math.max(0, defender.hp - damage);
  let counterDamage = 0;

  // Counterattack only occurs on adjacent melee unit-vs-unit combat when defender survives & can melee
  const dist = Math.abs(attacker.x - targetX) + Math.abs(attacker.y - targetY);
  if (
    !isTower &&
    !isBuilding &&
    dist === 1 &&
    !UNIT_TYPES[attacker.type].ranged &&
    defenderEndHp > 0 &&
    !UNIT_TYPES[defender.type].ranged &&
    UNIT_TYPES[defender.type].power > 0
  ) {
    counterDamage = calculateSingleStrike({
      attacker: { ...defender, hp: defenderEndHp },
      isTower: false,
      attackerPlayer: defenderPlayer,
      defender: attacker,
      isBuilding: false,
      state
    });
  }

  const attackerEndHp = isTower ? attacker.hp : Math.max(0, attacker.hp - counterDamage);

  const attackerTerrain = state.grid[attacker.y][attacker.x];
  const defenderTerrain = state.grid[targetY][targetX];
  const attBldgUnder = !isTower ? getBuildingAt(state, attacker.x, attacker.y) : null;
  const attackerBuildingType = attBldgUnder && !attBldgUnder.underConstruction ? attBldgUnder.type : null;
  const defBldgUnder = !isBuilding ? getBuildingAt(state, targetX, targetY) : null;
  const defenderBuildingType = defBldgUnder && !defBldgUnder.underConstruction ? defBldgUnder.type : null;

  const attEffStats = isTower
    ? getEffectiveBuildingStats(state, attacker.team, 'tower')
    : getEffectiveUnitStats(state, attacker.team, attacker.type);
  const defEffStats = isBuilding
    ? getEffectiveBuildingStats(state, defender.team, defender.type)
    : getEffectiveUnitStats(state, defender.team, defender.type);

  const attackerMaxHp = attEffStats ? attEffStats.hp : (isTower ? BUILDING_TYPES.tower.hp : UNIT_TYPES[attacker.type].hp);
  const defenderMaxHp = defEffStats ? defEffStats.hp : (isBuilding ? BUILDING_TYPES[defender.type].hp : UNIT_TYPES[defender.type].hp);

  const attackerArmorTier = isTower ? 'base' : getTeamMilitaryArmorTier(state, attacker.team);
  const defenderArmorTier = isBuilding ? 'base' : getTeamMilitaryArmorTier(state, defender.team);

  const attackerTerrainStars = isTower
    ? (attEffStats ? attEffStats.stars : BUILDING_TYPES.tower.stars)
    : attackerBuildingType
    ? (getEffectiveBuildingStats(state, attBldgUnder.team, attackerBuildingType)?.stars ?? BUILDING_TYPES[attackerBuildingType].stars)
    : (TERRAIN_TYPES[attackerTerrain]?.stars ?? 1);

  const defenderTerrainStars = isBuilding
    ? (defEffStats ? defEffStats.stars : BUILDING_TYPES[defender.type].stars)
    : defenderBuildingType
    ? (getEffectiveBuildingStats(state, defBldgUnder.team, defenderBuildingType)?.stars ?? BUILDING_TYPES[defenderBuildingType].stars)
    : (TERRAIN_TYPES[defenderTerrain]?.stars ?? 1);

  const attackerIncendiary = Boolean(
    (isTower || UNIT_TYPES[attacker.type]?.unitClass === 'siege') && hasTech(state, attacker.team, 'sci_6')
  );

  const modTags = [];
  if (!isTower) {
    const aDef = UNIT_TYPES[attacker.type];
    if (aDef && !aDef.ranged && attackerPlayer?.meleeBoostActive) {
      modTags.push('⚡ 1.5× Berserker Fury');
    }
    if (isBuilding) {
      if (aDef?.unitClass === 'siege') {
        const isWallOrTower = defender.type === 'wall' || defender.type === 'gate' || defender.type === 'tower';
        const defHasCitadel = hasTech(state, defender.team, 'sci_5');
        let siegeMult = isWallOrTower ? (aDef.wallTowerMult || 3.0) : (aDef.buildingMult || 2.0);
        if (defHasCitadel) {
          siegeMult = isWallOrTower
            ? (siegeMult >= 3.0 ? 2.0 : Math.max(1.25, siegeMult - 0.25))
            : (siegeMult >= 2.0 ? 1.5 : Math.max(1.25, siegeMult - 0.25));
        }
        modTags.push(`🏰 ${siegeMult}× Siege`);
      }
    } else {
      const mod = getUnitMatchupModifier(attacker.type, defender.type);
      let matchupMult = mod.mult;
      if (
        matchupMult > 1 &&
        aDef &&
        (aDef.unitClass === 'soldier' || aDef.unitClass === 'stable') &&
        hasTech(state, attacker.team, 'mil_7')
      ) {
        matchupMult += 0.25;
      }
      if (matchupMult > 1.01) {
        modTags.push(`⚔️ ${Number(matchupMult.toFixed(2))}× Advantage`);
      } else if (mod.ignoreArmorRatio > 0) {
        modTags.push(`🛡️ Pierces ${Math.round(mod.ignoreArmorRatio * 100)}% Armor`);
      } else if (matchupMult < 0.99) {
        modTags.push(`⚠️ ${Number(matchupMult.toFixed(2))}× Resisted`);
      }
    }
  }
  if (attackerIncendiary) {
    modTags.push('🔥 Incendiary');
  }
  const strikeModifierTag = modTags.length > 0 ? modTags.slice(0, 2).join(' · ') : null;

  return {
    attackerId: attacker.id,
    isTower,
    attackerType: attacker.type,
    attackerUnitClass: isTower ? 'building' : UNIT_TYPES[attacker.type].unitClass,
    attackerFaction: attacker.faction,
    attackerTeam: attacker.team,
    fromX: attacker.x,
    fromY: attacker.y,
    targetX,
    targetY,
    defenderId: defender.id,
    isBuilding,
    defenderType: defender.type,
    defenderUnitClass: isBuilding ? 'building' : UNIT_TYPES[defender.type].unitClass,
    defenderFaction: defender.faction,
    defenderTeam: defender.team,
    terrain: defenderTerrain,
    attackerTerrain,
    attackerBuildingType,
    defenderBuildingType,
    attackerTerrainStars,
    defenderTerrainStars,
    attackerArmorTier,
    defenderArmorTier,
    attackerMaxHp,
    defenderMaxHp,
    attackerStartHp: attacker.hp,
    attackerEndHp,
    defenderStartHp: defender.hp,
    defenderEndHp,
    damage,
    counterDamage,
    defenderDestroyed: defenderEndHp <= 0,
    attackerDestroyed: !isTower && attackerEndHp <= 0,
    attackerIncendiary,
    strikeModifierTag,
    projectileType:
      isTower || attacker.type === 'archer' || attacker.type === 'cavalry_archer'
        ? 'arrow'
        : attacker.type === 'slinger'
        ? 'stone'
        : attacker.type === 'ballista'
        ? 'bolt'
        : attacker.type === 'catapult' || attacker.type === 'trebuchet'
        ? 'boulder'
        : null
  };
}

/**
 * One-Tap Move & Attack Shortcut (DEC-036):
 * For an unmoved melee unit, finds the best reachable orthogonally adjacent square to attack `(targetX, targetY)`,
 * preferring highest Terrain Cover stars and breaking ties by shortest walk distance.
 */
export function findBestMoveAndAttackApproach(state, unitId, targetX, targetY) {
  if (!state || state.winner) return null;
  const unit = getUnitById(state, unitId);
  if (!unit || unit.team !== state.activeTeam || unit.moved || unit.acted) return null;
  if (isMandatorySacrificeActive(state, unit.team)) return null;

  const uDef = UNIT_TYPES[unit.type];
  if (!uDef || uDef.power <= 0 || uDef.ranged || uDef.automated) return null;

  const { visibleTiles, visibleUnits } = computeVisibility(state, unit.team);
  if (!visibleTiles.has(`${targetX},${targetY}`)) return null;

  const enemyUnit = getUnitAt(state, targetX, targetY);
  const enemyBldg = getBuildingAt(state, targetX, targetY);
  const hasVisibleEnemyUnit = Boolean(enemyUnit && enemyUnit.team !== unit.team && visibleUnits.has(enemyUnit.id));
  const hasVisibleEnemyBldg = Boolean(enemyBldg && enemyBldg.team !== unit.team);
  if (!hasVisibleEnemyUnit && !hasVisibleEnemyBldg) return null;

  const { dist, parent, stoppable } = getReachableTiles(state, unit.id);
  const candidates = [];
  for (const [dx, dy] of [[0, -1], [1, 0], [0, 1], [-1, 0]]) {
    const ax = targetX + dx;
    const ay = targetY + dy;
    if (ax < 0 || ax >= state.size || ay < 0 || ay >= state.size) continue;
    const key = `${ax},${ay}`;
    if (!stoppable.has(key)) continue;
    const occ = getUnitAt(state, ax, ay);
    if (occ && occ.id !== unit.id) continue;
    const stars = TERRAIN_TYPES[state.grid[ay][ax]]?.stars || 0;
    const steps = dist.get(key) ?? Infinity;
    candidates.push({ x: ax, y: ay, stars, steps });
  }

  if (candidates.length === 0) return null;

  candidates.sort((a, b) => b.stars - a.stars || a.steps - b.steps);
  const best = candidates[0];
  const path = buildPath(parent, best.x, best.y);

  const origX = unit.x;
  const origY = unit.y;
  let forecast = null;
  try {
    unit.x = best.x;
    unit.y = best.y;
    forecast = previewCombat(state, unit.id, targetX, targetY, false);
  } finally {
    unit.x = origX;
    unit.y = origY;
  }
  if (!forecast) return null;

  return {
    fromX: origX,
    fromY: origY,
    moveX: best.x,
    moveY: best.y,
    targetX,
    targetY,
    path,
    coverStars: best.stars,
    forecast
  };
}

export function executeCombat(state, attackerId, targetX, targetY, isTower = false) {
  const targets = getAttackTargets(state, attackerId, isTower);
  if (!targets.some(t => t.x === targetX && t.y === targetY)) {
    return { ok: false, reason: 'Target out of range.' };
  }

  const result = previewCombat(state, attackerId, targetX, targetY, isTower);
  if (!result) return { ok: false, reason: 'Invalid combat target.' };

  const attacker = isTower ? getBuildingById(state, attackerId) : getUnitById(state, attackerId);
  const defender = result.isBuilding
    ? getBuildingById(state, result.defenderId)
    : getUnitById(state, result.defenderId);

  if (state.stats) {
    if (state.stats[attacker.team]) {
      state.stats[attacker.team].damageDealt += result.damage;
    }
    if (result.counterDamage > 0 && state.stats[defender.team]) {
      state.stats[defender.team].damageDealt += result.counterDamage;
    }
  }

  const cancelRepairIfRepairerDied = deadUnit => {
    if (!deadUnit || deadUnit.type !== 'villager') return;
    const bAt = getBuildingAt(state, deadUnit.x, deadUnit.y);
    if (bAt && bAt.team === deadUnit.team && bAt.underRepair && (!bAt.repairerId || bAt.repairerId === deadUnit.id)) {
      bAt.underRepair = false;
      bAt.repairTurnsLeft = 0;
      bAt.repairerId = null;
    }
  };

  defender.hp = result.defenderEndHp;
  let combatMilestone = null;
  if (result.defenderDestroyed) {
    if (result.isBuilding) {
      state.buildings = state.buildings.filter(b => b.id !== defender.id);
      if (state.stats && state.stats[attacker.team]) {
        state.stats[attacker.team].buildingsRazed += 1;
      }
      if (defender.type === 'grand_academy' && !defender.underConstruction) {
        // Dramatic "Burning of the Library of Alexandria" event: permanently halts future research & Scrolls
        const defRes = ensurePlayerResearch(state.players[defender.team]);
        defRes.academyDestroyed = true;
        defRes.active = null;
        defRes.scrolls = 0;
        defRes.daysUntilScroll = 0;
        result.academyDestroyed = true;
        result.academyDestroyedTeam = defender.team;
        combatMilestone = {
          team: attacker.team,
          kind: 'raze',
          label: `🔥 ${attacker.team === 1 ? 'You' : 'AI'} burned the Grand Academy — knowledge lost forever!`
        };
      } else if (defender.type !== 'wall' && defender.type !== 'gate') {
        combatMilestone = {
          team: attacker.team,
          kind: 'raze',
          label: `${attacker.team === 1 ? 'You' : 'AI'} razed ${BUILDING_TYPES[defender.type].name}`
        };
      }
    } else {
      cancelRepairIfRepairerDied(defender);
      if (defender.type === 'donkey') {
        const lootedCoins = Math.max(0, Number(defender.routeReward) || 0);
        if (lootedCoins > 0) {
          state.players[attacker.team].resources.coin += lootedCoins;
          if (state.stats && state.stats[attacker.team]) {
            state.stats[attacker.team].harvested.coin =
              (state.stats[attacker.team].harvested.coin || 0) + lootedCoins;
          }
          result.lootedCoins = lootedCoins;
          combatMilestone = {
            team: attacker.team,
            kind: 'plunder',
            label: `${attacker.team === 1 ? 'You' : 'AI'} ambushed Trade Donkey (+${lootedCoins} Coin)`
          };
        }
      }
      const cargoLost = Array.isArray(defender.cargo) ? defender.cargo.length : 0;
      state.units = state.units.filter(u => u.id !== defender.id);
      if (state.stats && state.stats[defender.team]) {
        state.stats[defender.team].unitsLost += 1 + cargoLost;
      }
    }
  }

  if (isTower) {
    attacker.acted = true;
  } else {
    if (attacker.type === 'villager') {
      attacker.harvesting = false;
    }
    attacker.hp = result.attackerEndHp;
    attacker.moved = true;
    attacker.acted = true;
    if (result.attackerDestroyed) {
      cancelRepairIfRepairerDied(attacker);
      const attCargoLost = Array.isArray(attacker.cargo) ? attacker.cargo.length : 0;
      state.units = state.units.filter(u => u.id !== attacker.id);
      if (state.stats && state.stats[attacker.team]) {
        state.stats[attacker.team].unitsLost += 1 + attCargoLost;
      }
    }
  }

  // Clear over-cap grace immediately if unit/tower casualties brought either team back within capacity
  getPopulationStatus(state, 1);
  getPopulationStatus(state, 2);

  recordTimelineSnapshot(state, combatMilestone);
  checkWinCondition(state);
  return { ok: true, combatResult: result };
}

/**
 * Selects the automatic Guard Tower target at turn start (DEC-044):
 * Fires on any visible enemy unit in firing range with priority:
 * 1. Siege units first (unitClass === 'siege': Ram, Ballista, Catapult, Trebuchet)
 * 2. Strongest unit in firing range by remaining HP × effective Power (tie-breaking by higher HP, higher Power, closer distance).
 */
export function pickAutoTowerTarget(state, tower) {
  if (!state || !tower || tower.type !== 'tower' || tower.underConstruction || tower.acted) {
    return null;
  }
  const targets = getAttackTargets(state, tower.id, true);
  const candidates = [];
  for (const t of targets) {
    if (t.targetType !== 'unit') continue;
    const u = getUnitById(state, t.targetId);
    if (!u || u.team === tower.team) continue;
    const uDef = UNIT_TYPES[u.type];
    const uStats = getEffectiveUnitStats(state, u.team, u.type) || uDef;
    const isSiege = uDef?.unitClass === 'siege' ? 1 : 0;
    const power = Math.max(0, Number(uStats?.power) || 0);
    const hp = Math.max(0, Number(u.hp) || 0);
    const strength = power * hp;
    const dist = Math.abs(u.x - tower.x) + Math.abs(u.y - tower.y);
    candidates.push({
      x: u.x,
      y: u.y,
      targetType: 'unit',
      targetId: u.id,
      isSiege,
      strength,
      hp,
      power,
      dist
    });
  }
  if (candidates.length === 0) return null;
  candidates.sort((a, b) => {
    if (b.isSiege !== a.isSiege) return b.isSiege - a.isSiege;
    if (b.strength !== a.strength) return b.strength - a.strength;
    if (b.hp !== a.hp) return b.hp - a.hp;
    if (b.power !== a.power) return b.power - a.power;
    return a.dist - b.dist;
  });
  return candidates[0];
}

/**
 * Automatically fires all completed, un-acted Guard Towers for `team` at turn start (DEC-044).
 * Records `tower_autofire` entries on `state.turnEvents` and returns the fired event list.
 */
export function autoFireTeamGuardTowers(state, team) {
  if (!state || state.winner || team !== state.activeTeam) return [];
  if (isMandatorySacrificeActive(state, team)) return [];

  const myTowers = state.buildings.filter(
    b => b.team === team && b.type === 'tower' && !b.underConstruction && !b.acted
  );
  const firedEvents = [];

  for (const tower of myTowers) {
    if (state.winner) break;
    if (tower.acted) continue;
    const target = pickAutoTowerTarget(state, tower);
    if (!target) continue;
    const res = executeCombat(state, tower.id, target.x, target.y, true);
    if (res.ok && res.combatResult) {
      const ev = {
        type: 'tower_autofire',
        team,
        towerId: tower.id,
        towerX: tower.x,
        towerY: tower.y,
        targetX: target.x,
        targetY: target.y,
        combatResult: res.combatResult
      };
      if (Array.isArray(state.turnEvents)) {
        state.turnEvents.push(ev);
      }
      firedEvents.push(ev);
    }
  }

  return firedEvents;
}


/**
 * Explicit Civilian Harvesting (DEC-033 + Grand Academy Sheep Pastures & Deep-Vein Mining):
 * Returns the terrain/pasture gathering action for a Villager:
 * - Friendly completed Sheep Pasture (meatCharges > 0) -> `Shepherd` (+1 Meat/turn)
 * - Forest (`forest`) -> `Chop Wood` (+1 Wood/turn)
 * - Flock of Deer (`food_deer`) / Flock of Bunnies (`food_bunnies`) -> `Hunt` (+1 Meat/turn)
 * - Orchard & Grain (`food`) -> `Harvest` (+1 Meat/turn)
 * - Gold Mountain (`mountain`) or Deep-Vein Rocky Mountain (`mountain_plain` with eco_7) -> `Mine Gold` (+1 Coin/turn)
 */
export function getVillagerHarvestOption(state, villagerId) {
  if (!state) return null;
  const v = getUnitById(state, villagerId);
  if (!v || v.type !== 'villager' || v.acted || v.team !== state.activeTeam) return null;
  if (isMandatorySacrificeActive(state, v.team)) return null;

  const bHere = getBuildingAt(state, v.x, v.y);
  if (bHere) {
    if (
      bHere.type === 'sheep_pasture' &&
      bHere.team === v.team &&
      !bHere.underConstruction &&
      (bHere.meatCharges || 0) > 0
    ) {
      return {
        actionLabel: 'Shepherd',
        icon: '🐑',
        resource: 'meat',
        resourceLabel: 'Meat',
        sprite: 'icon_resource_meat.png',
        terrainId: 'sheep_pasture',
        terrainName: 'Sheep Pasture',
        buildingId: bHere.id,
        remainingCharges: bHere.meatCharges || 0,
        maxCharges: BUILDING_TYPES.sheep_pasture.maxMeat || 10,
        alreadyActive: Boolean(v.harvesting)
      };
    }
    return null;
  }

  const terrainId = state.grid[v.y]?.[v.x];
  const tDef = TERRAIN_TYPES[terrainId];
  const exhaustOn = state.resourceExhaustion !== false;

  // Deep-Vein Mining (eco_7): allows mining depleted Rocky Mountains for +10 Coin
  if (terrainId === 'mountain_plain' && hasTech(state, v.team, 'eco_7')) {
    const deepLeft = getDeepVeinCharges(state, v.team, v.x, v.y);
    if (deepLeft > 0) {
      return {
        actionLabel: 'Mine Deep Gold',
        icon: '⛏️',
        resource: 'coin',
        resourceLabel: 'Coin',
        sprite: 'icon_resource_coin.png',
        terrainId,
        terrainName: 'Deep-Vein Mountain',
        remainingCharges: deepLeft,
        isDeepVein: true,
        alreadyActive: Boolean(v.harvesting)
      };
    }
    return null;
  }

  if (!tDef?.resource) return null;

  let remainingCharges = exhaustOn ? getTileCharges(state, v.x, v.y) : null;
  if (terrainId === 'mountain' && exhaustOn && hasTech(state, v.team, 'eco_7')) {
    remainingCharges += getDeepVeinCharges(state, v.team, v.x, v.y);
  }

  if (terrainId === 'forest') {
    return {
      actionLabel: 'Chop Wood',
      icon: '🪓',
      resource: 'wood',
      resourceLabel: 'Wood',
      sprite: 'icon_resource_wood.png',
      terrainId,
      terrainName: tDef.name,
      remainingCharges,
      alreadyActive: Boolean(v.harvesting)
    };
  }
  if (terrainId === 'mountain') {
    return {
      actionLabel: 'Mine Gold',
      icon: '⛏️',
      resource: 'coin',
      resourceLabel: 'Coin',
      sprite: 'icon_resource_coin.png',
      terrainId,
      terrainName: tDef.name,
      remainingCharges,
      alreadyActive: Boolean(v.harvesting)
    };
  }
  if (terrainId === 'food_deer' || terrainId === 'food_bunnies') {
    return {
      actionLabel: 'Hunt',
      icon: terrainId === 'food_deer' ? '🦌' : '🐇',
      resource: 'meat',
      resourceLabel: 'Meat',
      sprite: 'icon_resource_meat.png',
      terrainId,
      terrainName: tDef.name,
      remainingCharges,
      alreadyActive: Boolean(v.harvesting)
    };
  }
  return {
    actionLabel: 'Harvest',
    icon: '🌾',
    resource: 'meat',
    resourceLabel: 'Meat',
    sprite: 'icon_resource_meat.png',
    terrainId,
    terrainName: tDef.name,
    remainingCharges,
    alreadyActive: Boolean(v.harvesting)
  };
}

export function startVillagerHarvest(state, villagerId) {
  const v = getUnitById(state, villagerId);
  if (v && isMandatorySacrificeActive(state, v.team)) {
    return { ok: false, reason: 'Over Population Capacity — Sacrifice surplus units first.' };
  }
  const option = getVillagerHarvestOption(state, villagerId);
  if (!option) {
    return { ok: false, reason: 'No harvestable resource on this square.' };
  }
  v.harvesting = true;
  v.moved = true;
  v.acted = true;
  return { ok: true, option };
}

/**
 * Villager Construction, 1-Turn Building Repair, Walls, Self-Demolition & Spawning (REQ-003, REQ-005, REQ-012, REQ-015)
 */
export function getBuildableByVillager(state, villagerId) {
  const v = getUnitById(state, villagerId);
  if (!v || v.type !== 'villager' || v.acted || v.team !== state.activeTeam) return [];
  if (isMandatorySacrificeActive(state, v.team)) return [];
  if (getBuildingAt(state, v.x, v.y)) return [];

  const terrain = state.grid[v.y][v.x];
  const tDef = TERRAIN_TYPES[terrain];
  if (terrain === 'town_site') return ['town'];
  if (terrain === 'prairie' || Boolean(tDef?.natureCategory)) {
    const list = ['house', 'barracks', 'stables', 'workshop', 'tower'];
    if (isBuildingUnlockedForTeam(state, v.team, 'grand_academy')) {
      list.push('grand_academy');
    }
    if (isBuildingUnlockedForTeam(state, v.team, 'sheep_pasture')) {
      list.push('sheep_pasture');
    }
    return list;
  }
  return [];
}

export function startVillagerBuild(state, villagerId, buildingType) {
  const v = getUnitById(state, villagerId);
  if (v && isMandatorySacrificeActive(state, v.team)) {
    return { ok: false, reason: 'Over Population Capacity — Sacrifice surplus units first.' };
  }
  const allowed = getBuildableByVillager(state, villagerId);
  if (!allowed.includes(buildingType)) {
    return { ok: false, reason: 'Cannot build that structure on this square.' };
  }
  const bDef = BUILDING_TYPES[buildingType];
  const popCost = bDef.popCost || 0;
  if (popCost > 0) {
    const pop = getPopulationStatus(state, v.team);
    if (pop.current + popCost > pop.cap) {
      return {
        ok: false,
        reason: `Population cap reached (${pop.current}/${pop.cap}). Build a House or Town first.`
      };
    }
  }
  const cost = getEffectiveBuildingCost(state, v.team, buildingType);
  if (!canAfford(state, v.team, cost)) {
    return { ok: false, reason: 'Insufficient Wood or Coin.' };
  }

  spendResources(state, v.team, cost);

  const curTerrain = state.grid[v.y][v.x];
  const curDef = TERRAIN_TYPES[curTerrain];
  const clearedBaby = Boolean(curDef?.isBaby);
  const clearedNature = Boolean(curDef?.natureCategory);
  if (clearedNature) {
    state.grid[v.y][v.x] = 'prairie';
    if (state.tileCharges?.[v.y]) state.tileCharges[v.y][v.x] = 0;
    if (state.babyTurns?.[v.y]) state.babyTurns[v.y][v.x] = 0;
    assignPrairieVariantAt(state, v.x, v.y);
  }

  let variant;
  if (buildingType === 'house') {
    const p = state.players[v.team];
    p.houseVariantSeq = (p.houseVariantSeq || 0) + 1;
    variant = ((p.houseVariantSeq - 1) % 2) + 1;
  }

  const bStats = getEffectiveBuildingStats(state, v.team, buildingType);
  const targetMaxHp = bStats ? bStats.hp : bDef.hp;
  const site = {
    id: state.nextId++,
    x: v.x,
    y: v.y,
    team: v.team,
    faction: v.faction,
    type: buildingType,
    hp: Math.min(10, targetMaxHp),
    maxHp: targetMaxHp,
    acted: true,
    underConstruction: true,
    turnsLeft: 1,
    builderId: v.id,
    shapeIndex: 0,
    ...(buildingType === 'sheep_pasture' ? { meatCharges: 0 } : {}),
    ...(variant ? { variant } : {})
  };
  state.buildings.push(site);
  v.harvesting = false;
  v.moved = true;
  v.acted = true;
  return { ok: true, building: site, cost, clearedBaby, clearedNature, clearedTerrain: clearedNature ? curTerrain : null };
}

/**
 * Computes scaled Wood & Coin repair cost for a damaged building:
 * scales proportionally with missing HP fraction and is strictly <= the effective cost of rebuilding it.
 * Masonry (sci_2) halves repair costs on all repairable buildings (Walls/Gates remain unrepairable).
 */
export function getBuildingRepairCost(state, team, building) {
  if (!building) return null;
  const bDef = BUILDING_TYPES[building.type];
  if (!bDef || bDef.impassable || bDef.unrepairable) return null;
  const maxHp = building.maxHp || bDef.hp;
  const missingHp = Math.max(0, maxHp - building.hp);
  if (missingHp <= 0) return { wood: 0, coin: 0 };

  const baseCap = bDef.repairMaxCost || bDef.cost || { wood: 0, coin: 0 };
  const maxAllowed = getEffectiveCost(state, team, baseCap);
  const frac = Math.min(1, missingHp / maxHp);

  let wood = Math.min(maxAllowed.wood, Math.round(maxAllowed.wood * frac));
  let coin = Math.min(maxAllowed.coin, Math.round(maxAllowed.coin * frac));
  if (hasTech(state, team, 'sci_2')) {
    wood = wood > 0 ? Math.floor(wood / 2) : 0;
    coin = coin > 0 ? Math.floor(coin / 2) : 0;
  }
  if (wood + coin === 0) {
    if (maxAllowed.wood > 0) wood = 1;
    else if (maxAllowed.coin > 0) coin = 1;
  }
  return { wood, coin };
}

export function getRepairableBuildingForVillager(state, villagerId) {
  const v = getUnitById(state, villagerId);
  if (!v || v.type !== 'villager' || v.acted || v.team !== state.activeTeam) return null;
  if (isMandatorySacrificeActive(state, v.team)) return null;

  const b = getBuildingAt(state, v.x, v.y);
  if (!b || b.team !== v.team || b.underConstruction || b.underRepair) return null;

  const bDef = BUILDING_TYPES[b.type];
  if (!bDef || bDef.impassable || bDef.unrepairable) return null;

  const maxHp = b.maxHp || bDef.hp;
  if (b.hp >= maxHp) return null;

  const cost = getBuildingRepairCost(state, v.team, b);
  return {
    building: b,
    cost,
    affordable: canAfford(state, v.team, cost),
    missingHp: maxHp - b.hp,
    maxHp
  };
}

export function startVillagerRepair(state, villagerId) {
  const v = getUnitById(state, villagerId);
  if (v && isMandatorySacrificeActive(state, v.team)) {
    return { ok: false, reason: 'Over Population Capacity — Sacrifice surplus units first.' };
  }
  const info = getRepairableBuildingForVillager(state, villagerId);
  if (!info) {
    return { ok: false, reason: 'No damaged owned building here to repair.' };
  }
  if (!info.affordable) {
    return { ok: false, reason: 'Insufficient Wood or Coin to repair.' };
  }

  spendResources(state, v.team, info.cost);
  info.building.underRepair = true;
  info.building.repairTurnsLeft = 1;
  info.building.repairerId = v.id;
  v.harvesting = false;
  v.moved = true;
  v.acted = true;
  return {
    ok: true,
    building: info.building,
    cost: info.cost,
    missingHp: info.missingHp,
    maxHp: info.maxHp
  };
}

const MOBILE_WILDLIFE_TERRAINS = new Set([
  'food_deer',
  'food_bunnies',
  'food_deer_baby',
  'food_bunnies_baby'
]);

/**
 * When a Wall is built over a terrain feature (DEC-040):
 * - Mobile wildlife (Deer / Bunnies, adult or baby) attempts to flee to an open touching Plains tile
 *   (checking 4 orthogonal neighbors first, then 4 diagonals, skipping any reserved blueprint tiles),
 *   preserving remaining harvest charges / baby timers. If completely boxed in, the wildlife is eliminated.
 * - Stationary nature (Forest / Orchard, adult or baby) is cleared cleanly to Plains.
 */
export function clearOrDisplaceTerrainForWall(state, x, y, reservedKeys = null) {
  const prevTerrain = state.grid[y][x];
  const tDef = TERRAIN_TYPES[prevTerrain];
  const clearedForest = prevTerrain === 'forest';
  const clearedBaby = Boolean(tDef?.isBaby);
  const isWildlife = MOBILE_WILDLIFE_TERRAINS.has(prevTerrain);
  const isNature = Boolean(tDef?.natureCategory);

  if (!isNature) {
    return { prevTerrain, clearedForest: false, clearedBaby: false, displaced: null, eliminatedWildlife: false };
  }

  let displaced = null;
  let eliminatedWildlife = false;

  if (isWildlife) {
    const prevCharges = state.tileCharges?.[y]?.[x] || 0;
    const prevBabyTurns = state.babyTurns?.[y]?.[x] || 0;
    const prevVariant = state.tileVariants?.[y]?.[x] || 0;
    const dirs = [
      [0, -1], [1, 0], [0, 1], [-1, 0],
      [-1, -1], [1, -1], [1, 1], [-1, 1]
    ];
    for (const [dx, dy] of dirs) {
      const nx = x + dx;
      const ny = y + dy;
      if (nx < 0 || nx >= state.size || ny < 0 || ny >= state.size) continue;
      if (reservedKeys && reservedKeys.has(`${nx},${ny}`)) continue;
      if (state.grid[ny][nx] !== 'prairie') continue;
      if (getBuildingAt(state, nx, ny) || getUnitAt(state, nx, ny)) continue;

      state.grid[ny][nx] = prevTerrain;
      if (state.tileCharges?.[ny]) state.tileCharges[ny][nx] = prevCharges;
      if (state.babyTurns?.[ny]) state.babyTurns[ny][nx] = prevBabyTurns;
      if (state.tileVariants?.[ny]) state.tileVariants[ny][nx] = prevVariant;
      displaced = { terrain: prevTerrain, fromX: x, fromY: y, toX: nx, toY: ny };
      break;
    }
    if (!displaced) {
      eliminatedWildlife = true;
    }
  }

  state.grid[y][x] = 'prairie';
  if (state.tileCharges?.[y]) state.tileCharges[y][x] = 0;
  if (state.babyTurns?.[y]) state.babyTurns[y][x] = 0;
  assignPrairieVariantAt(state, x, y);

  return {
    prevTerrain,
    clearedForest,
    clearedBaby,
    clearedNature: true,
    displaced,
    eliminatedWildlife
  };
}

export function getWallBlueprintBuildDays(tileCount) {
  const n = Math.max(0, Number(tileCount) || 0);
  if (n === 0) return 0;
  return Math.max(1, Math.ceil(n / WALL_TILES_PER_DAY));
}

export function isValidWallBlueprintTile(state, team, x, y, ignoreUnitId = null) {
  if (!state || isMandatorySacrificeActive(state, team)) return false;
  if (x < 0 || x >= state.size || y < 0 || y >= state.size) return false;
  if (getBuildingAt(state, x, y)) return false;
  const occ = getUnitAt(state, x, y);
  if (occ && occ.id !== ignoreUnitId) return false;

  const { visibleTiles } = computeVisibility(state, team);
  if (!visibleTiles.has(`${x},${y}`)) return false;

  const terrain = state.grid[y][x];
  const tDef = TERRAIN_TYPES[terrain];
  // Walls cannot be built over Water, any Mountain (Gold Ore or Rocky), or Town Sites
  if (!tDef || terrain === 'water' || tDef.isMountain || terrain === 'town_site') return false;
  return true;
}

/**
 * Checks whether (x, y) is a legal tile for a Villager to step back onto after laying a wall blueprint:
 * any visible, unoccupied tile outside the blueprint that a Civilian can normally travel to (including Water,
 * Mountains, Forests, Food, Plains, Town Sites, and owned traversable buildings/completed Gates).
 */
export function isValidVillagerStepBackTile(state, villager, x, y, blueprintKeySet = null) {
  if (!state || !villager) return false;
  if (x < 0 || x >= state.size || y < 0 || y >= state.size) return false;
  const key = `${x},${y}`;
  if (blueprintKeySet && blueprintKeySet.has(key)) return false;

  const { visibleTiles } = computeVisibility(state, villager.team);
  if (!visibleTiles.has(key)) return false;

  const occ = getUnitAt(state, x, y);
  if (occ && occ.id !== villager.id) return false;

  const terrain = state.grid[y][x];
  const tDef = TERRAIN_TYPES[terrain];
  if (!tDef || !Number.isFinite(tDef.moveCost?.civilian)) return false;

  const bldg = getBuildingAt(state, x, y);
  if (bldg) {
    if (bldg.type === 'wall') return false;
    if (bldg.team !== villager.team) return false;
    if (bldg.type === 'gate' && bldg.underConstruction) return false;
  }

  return true;
}

/**
 * Resolves the exact tile a Villager will step back onto after confirming a root-anchored wall blueprint:
 * 1) The exact previous tile the Villager walked from this turn (if provided/recorded and still legal & outside blueprint).
 * 2) Otherwise, the legal tile orthogonally adjacent to the root square (falling back to adjacent to any blueprint tile)
 *    that is closest to the player's HQ (tie-breaking by proximity to root, then terrain defense cover).
 * Returns null if zero legal step-back tiles exist.
 */
export function resolveWallBuilderStepBackTile(state, villagerId, tiles = [], preferredPrevTile = null) {
  const v = getUnitById(state, villagerId);
  if (!state || !v || v.type !== 'villager') return null;

  const bpList =
    Array.isArray(tiles) && tiles.length > 0 ? tiles : [{ x: v.x, y: v.y }];
  const bpSet = new Set(bpList.map(t => `${t.x},${t.y}`));
  bpSet.add(`${v.x},${v.y}`);

  const prev = preferredPrevTile || v.lastMovePrevTile || null;
  if (
    prev &&
    typeof prev.x === 'number' &&
    typeof prev.y === 'number' &&
    isValidVillagerStepBackTile(state, v, prev.x, prev.y, bpSet)
  ) {
    return { x: prev.x, y: prev.y };
  }

  const hq = state.buildings.find(b => b.team === v.team && b.type === 'hq');
  const hqX = hq ? hq.x : v.team === 1 ? 2 : state.size - 3;
  const hqY = hq ? hq.y : v.team === 1 ? state.size - 3 : 2;

  const collectCandidates = anchors => {
    const seen = new Set();
    const out = [];
    for (const a of anchors) {
      for (const [dx, dy] of [[0, -1], [1, 0], [0, 1], [-1, 0]]) {
        const nx = a.x + dx;
        const ny = a.y + dy;
        const key = `${nx},${ny}`;
        if (seen.has(key)) continue;
        seen.add(key);
        if (isValidVillagerStepBackTile(state, v, nx, ny, bpSet)) {
          out.push({ x: nx, y: ny });
        }
      }
    }
    return out;
  };

  let candidates = collectCandidates([{ x: v.x, y: v.y }]);
  if (candidates.length === 0 && bpList.length > 1) {
    candidates = collectCandidates(bpList);
  }
  if (candidates.length === 0) return null;

  candidates.sort((a, b) => {
    const dHqA = Math.abs(a.x - hqX) + Math.abs(a.y - hqY);
    const dHqB = Math.abs(b.x - hqX) + Math.abs(b.y - hqY);
    if (dHqA !== dHqB) return dHqA - dHqB;
    const dRootA = Math.abs(a.x - v.x) + Math.abs(a.y - v.y);
    const dRootB = Math.abs(b.x - v.x) + Math.abs(b.y - v.y);
    if (dRootA !== dRootB) return dRootA - dRootB;
    const starsA = TERRAIN_TYPES[state.grid[a.y][a.x]]?.stars || 0;
    const starsB = TERRAIN_TYPES[state.grid[b.y][b.x]]?.stars || 0;
    return starsB - starsA;
  });

  return candidates[0];
}

/**
 * Checks whether all blueprint tiles form a contiguous orthogonal graph anchored at the Villager's standing square
 * (`tiles[0]` must be `(villager.x, villager.y)`).
 */
export function isWallBlueprintConnectedToVillager(villager, tiles) {
  if (!villager || !Array.isArray(tiles) || tiles.length === 0) return false;
  if (!tiles[0] || tiles[0].x !== villager.x || tiles[0].y !== villager.y) return false;

  const tileSet = new Set();
  for (const t of tiles) {
    if (!t || typeof t.x !== 'number' || typeof t.y !== 'number') return false;
    const key = `${t.x},${t.y}`;
    if (tileSet.has(key)) return false;
    tileSet.add(key);
  }

  const rootKey = `${villager.x},${villager.y}`;
  const visited = new Set([rootKey]);
  const queue = [[villager.x, villager.y]];
  while (queue.length > 0) {
    const [cx, cy] = queue.shift();
    for (const [dx, dy] of [[0, -1], [1, 0], [0, 1], [-1, 0]]) {
      const key = `${cx + dx},${cy + dy}`;
      if (tileSet.has(key) && !visited.has(key)) {
        visited.add(key);
        queue.push([cx + dx, cy + dy]);
      }
    }
  }
  return visited.size === tileSet.size;
}

export function getValidNextWallBlueprintTiles(state, villagerId, currentTiles = []) {
  const valid = new Set();
  const v = getUnitById(state, villagerId);
  if (!v || v.type !== 'villager' || v.acted || v.buildingTargetId || v.team !== state.activeTeam) {
    return valid;
  }
  if (isMandatorySacrificeActive(state, v.team)) return valid;

  const baseTiles =
    Array.isArray(currentTiles) && currentTiles.length > 0
      ? currentTiles
      : [{ x: v.x, y: v.y }];

  const unitCost = getEffectiveBuildingCost(state, v.team, 'wall');
  const nextCount = baseTiles.length + 1;
  const nextTotalCost = {
    wood: (unitCost.wood || 0) * nextCount,
    coin: (unitCost.coin || 0) * nextCount
  };
  if (!canAfford(state, v.team, nextTotalCost)) return valid;

  const existingSet = new Set(baseTiles.map(t => `${t.x},${t.y}`));
  for (const a of baseTiles) {
    for (const [dx, dy] of [[0, -1], [1, 0], [0, 1], [-1, 0]]) {
      const nx = a.x + dx;
      const ny = a.y + dy;
      const key = `${nx},${ny}`;
      if (existingSet.has(key)) continue;
      if (isValidWallBlueprintTile(state, v.team, nx, ny, v.id)) {
        valid.add(key);
      }
    }
  }
  return valid;
}

export function canVillagerStartWallBuilder(state, villagerId, preferredPrevTile = null) {
  const v = getUnitById(state, villagerId);
  if (!v || v.type !== 'villager' || v.acted || v.buildingTargetId || v.team !== state.activeTeam) {
    return {
      ok: false,
      unitCost: { wood: 1, coin: 2 },
      maxAffordable: 0,
      canBuildHere: false,
      hasStepBack: false
    };
  }
  if (isMandatorySacrificeActive(state, v.team)) {
    return {
      ok: false,
      unitCost: { wood: 1, coin: 2 },
      maxAffordable: 0,
      canBuildHere: false,
      hasStepBack: false
    };
  }
  const unitCost = getEffectiveBuildingCost(state, v.team, 'wall');
  const res = state.players[v.team].resources;
  const maxByWood = unitCost.wood > 0 ? Math.floor(res.wood / unitCost.wood) : 99;
  const maxByCoin = unitCost.coin > 0 ? Math.floor(res.coin / unitCost.coin) : 99;
  const maxAffordable = Math.max(0, Math.min(maxByWood, maxByCoin));
  const canBuildHere = isValidWallBlueprintTile(state, v.team, v.x, v.y, v.id);
  const stepBack = canBuildHere
    ? resolveWallBuilderStepBackTile(state, v.id, [{ x: v.x, y: v.y }], preferredPrevTile)
    : null;
  const hasStepBack = Boolean(stepBack);
  return {
    ok: maxAffordable >= 1 && canBuildHere && hasStepBack,
    unitCost,
    maxAffordable,
    canBuildHere,
    hasStepBack
  };
}

export function startVillagerWallBlueprint(state, villagerId, tiles, preferredPrevTile = null) {
  const v = getUnitById(state, villagerId);
  if (!v || v.type !== 'villager' || v.acted || v.buildingTargetId || v.team !== state.activeTeam) {
    return { ok: false, reason: 'Villager cannot start building walls right now.' };
  }
  if (isMandatorySacrificeActive(state, v.team)) {
    return { ok: false, reason: 'Over Population Capacity — Sacrifice surplus units first.' };
  }
  if (!Array.isArray(tiles) || tiles.length === 0) {
    return { ok: false, reason: 'Wall blueprint must start on the Villager square.' };
  }
  if (!isWallBlueprintConnectedToVillager(v, tiles)) {
    return { ok: false, reason: 'Wall blueprint must form a contiguous line starting on the Villager square.' };
  }
  for (const t of tiles) {
    if (!isValidWallBlueprintTile(state, v.team, t.x, t.y, v.id)) {
      return { ok: false, reason: 'One or more wall tiles cannot be built on.' };
    }
  }

  const stepBackTile = resolveWallBuilderStepBackTile(state, v.id, tiles, preferredPrevTile);
  if (!stepBackTile) {
    return { ok: false, reason: 'No open adjacent square for the Villager to step back onto.' };
  }

  const unitCost = getEffectiveBuildingCost(state, v.team, 'wall');
  const totalCost = {
    wood: (unitCost.wood || 0) * tiles.length,
    coin: (unitCost.coin || 0) * tiles.length
  };
  if (!canAfford(state, v.team, totalCost)) {
    return { ok: false, reason: 'Insufficient Wood or Coin for this wall blueprint.' };
  }

  spendResources(state, v.team, totalCost);

  // Reserve ONLY the blueprint tiles (NOT stepBackTile) so wildlife fleeing to an open Plains tile
  // is allowed to land on the exact tile the Villager steps back onto.
  const reservedKeys = new Set(tiles.map(t => `${t.x},${t.y}`));
  const buildDays = getWallBlueprintBuildDays(tiles.length);
  const wallMaxHp = getEffectiveBuildingStats(state, v.team, 'wall')?.hp || BUILDING_TYPES.wall.hp;
  const created = [];
  const displacedWildlife = [];
  let eliminatedWildlifeCount = 0;
  let clearedNatureCount = 0;

  for (const t of tiles) {
    const clearRes = clearOrDisplaceTerrainForWall(state, t.x, t.y, reservedKeys);
    if (clearRes.displaced) displacedWildlife.push(clearRes.displaced);
    if (clearRes.eliminatedWildlife) eliminatedWildlifeCount++;
    if (clearRes.clearedNature) clearedNatureCount++;

    const wall = {
      id: state.nextId++,
      x: t.x,
      y: t.y,
      team: v.team,
      faction: v.faction,
      type: 'wall',
      hp: Math.min(10, wallMaxHp),
      maxHp: wallMaxHp,
      acted: true,
      underConstruction: true,
      turnsLeft: buildDays,
      builderId: v.id,
      shapeIndex: 0
    };
    state.buildings.push(wall);
    created.push(wall);
  }

  v.x = stepBackTile.x;
  v.y = stepBackTile.y;
  v.lastMovePrevTile = null;
  v.harvesting = false;
  v.moved = true;
  v.acted = true;
  v.buildingTargetId = created[0].id;
  recordTimelineSnapshot(state);

  return {
    ok: true,
    buildings: created,
    stepBackTile,
    totalCost,
    buildDays,
    displacedWildlife,
    eliminatedWildlifeCount,
    clearedNatureCount
  };
}

export function canPlaceWallAt(state, team, x, y) {
  if (isMandatorySacrificeActive(state, team)) return false;
  if (x < 0 || x >= state.size || y < 0 || y >= state.size) return false;
  if (getBuildingAt(state, x, y) || getUnitAt(state, x, y)) return false;

  const { visibleTiles } = computeVisibility(state, team);
  if (!visibleTiles.has(`${x},${y}`)) return false;

  const terrain = state.grid[y][x];
  const tDef = TERRAIN_TYPES[terrain];
  // Walls cannot be built over Water, any Mountain (Gold Ore or Rocky), or Town Sites
  if (!tDef || terrain === 'water' || tDef.isMountain || terrain === 'town_site') return false;
  // Walls can be built directly on Prairie (Plains), Forest, or growing Baby tiles anywhere in Line of Sight
  if (terrain === 'prairie' || terrain === 'forest' || tDef.isBaby) return true;

  // Remaining terrain (Food/Orchard/Deer/Bunnies): allowed when orthogonally adjacent to an existing Wall or Gate
  for (const [dx, dy] of [[0, -1], [1, 0], [0, 1], [-1, 0]]) {
    const nb = getBuildingAt(state, x + dx, y + dy);
    if (nb && (nb.type === 'wall' || nb.type === 'gate')) return true;
  }
  return false;
}

export function placeWall(state, team, x, y) {
  if (team !== state.activeTeam) return { ok: false, reason: 'Not your turn.' };
  if (isMandatorySacrificeActive(state, team)) {
    return { ok: false, reason: 'Over Population Capacity — Sacrifice surplus units first.' };
  }
  if (!canPlaceWallAt(state, team, x, y)) {
    return { ok: false, reason: 'Walls cannot be built on Water, Mountains, or Town sites.' };
  }
  const cost = getEffectiveBuildingCost(state, team, 'wall');
  if (!canAfford(state, team, cost)) {
    return { ok: false, reason: 'Need Wood & Coin to build Wall.' };
  }

  spendResources(state, team, cost);

  // Building a Wall over wildlife flees/eliminates it; Forest/Orchards/Babies clear cleanly to Prairie
  const clearRes = clearOrDisplaceTerrainForWall(state, x, y);

  const wallMaxHp = getEffectiveBuildingStats(state, team, 'wall')?.hp || BUILDING_TYPES.wall.hp;
  const wall = {
    id: state.nextId++,
    x,
    y,
    team,
    faction: state.players[team].faction,
    type: 'wall',
    hp: wallMaxHp,
    maxHp: wallMaxHp,
    acted: false,
    underConstruction: false,
    turnsLeft: 0,
    builderId: null,
    shapeIndex: 0
  };
  state.buildings.push(wall);
  if (state.stats && state.stats[team]) {
    state.stats[team].buildingsBuilt += 1;
  }
  recordTimelineSnapshot(state);
  return {
    ok: true,
    building: wall,
    cost,
    clearedForest: clearRes.clearedForest,
    clearedBaby: clearRes.clearedBaby,
    displaced: clearRes.displaced,
    eliminatedWildlife: clearRes.eliminatedWildlife
  };
}

export function flipWallOrientation(state, team, x, y) {
  const b = getBuildingAt(state, x, y);
  if (!b || b.type !== 'wall' || b.team !== team) return { ok: false };
  b.shapeIndex = ((b.shapeIndex || 0) + 1) % WALL_SHAPES.length;
  return { ok: true, shapeIndex: b.shapeIndex, label: WALL_SHAPES[b.shapeIndex].label };
}

/**
 * Returns 4-bit orthogonal connection mask (1=N, 2=E, 4=S, 8=W) of adjacent friendly Walls and Gates.
 */
export function getWallConnectionMask(state, x, y, team) {
  let mask = 0;
  const isSameFort = (nx, ny) => {
    const nb = getBuildingAt(state, nx, ny);
    return Boolean(nb && nb.team === team && (nb.type === 'wall' || nb.type === 'gate'));
  };
  if (y > 0 && isSameFort(x, y - 1)) mask |= 1;
  if (x < state.size - 1 && isSameFort(x + 1, y)) mask |= 2;
  if (y < state.size - 1 && isSameFort(x, y + 1)) mask |= 4;
  if (x > 0 && isSameFort(x - 1, y)) mask |= 8;
  return mask;
}

/**
 * Checks whether an owned Wall at (x, y) is eligible to convert into a Gate.
 * Corners (2 perpendicular neighbors), T-intersections (3), and 4-way crosses (4) CANNOT become Gates —
 * ONLY straight horizontal or vertical walls can convert into Gates.
 */
export function getGateConversionInfo(state, x, y, team) {
  const b = getBuildingAt(state, x, y);
  if (!b || b.type !== 'wall' || b.team !== team || b.underConstruction) {
    return { canConvert: false, reason: 'No completed owned Stone Wall here.' };
  }

  const connMask = getWallConnectionMask(state, x, y, team);
  const hasHConn = Boolean(connMask & (2 | 8));
  const hasVConn = Boolean(connMask & (1 | 4));

  if (hasHConn && hasVConn) {
    return {
      canConvert: false,
      reason: 'Corners & intersections cannot become Gates — only horizontal or vertical walls.'
    };
  }

  const ovMask = WALL_SHAPES[b.shapeIndex || 0].mask;
  if (ovMask !== null && Boolean(ovMask & (2 | 8)) && Boolean(ovMask & (1 | 4))) {
    return {
      canConvert: false,
      reason: 'Flip this wall to a straight Horizontal or Vertical shape before converting to a Gate.'
    };
  }

  let orientation = 'horizontal';
  if (hasVConn) {
    orientation = 'vertical';
  } else if (hasHConn) {
    orientation = 'horizontal';
  } else if (ovMask === 5) {
    orientation = 'vertical';
  }

  return { canConvert: true, orientation };
}

export function convertWallToGate(state, team, x, y) {
  if (team !== state.activeTeam) return { ok: false, reason: 'Not your turn.' };
  if (isMandatorySacrificeActive(state, team)) {
    return { ok: false, reason: 'Over Population Capacity — Sacrifice surplus units first.' };
  }
  const info = getGateConversionInfo(state, x, y, team);
  if (!info.canConvert) {
    return { ok: false, reason: info.reason };
  }

  const b = getBuildingAt(state, x, y);
  b.type = 'gate';
  b.orientation = info.orientation;
  b.shapeIndex = 0;
  return { ok: true, building: b, orientation: b.orientation };
}

export function convertGateToWall(state, team, x, y) {
  if (team !== state.activeTeam) return { ok: false, reason: 'Not your turn.' };
  if (isMandatorySacrificeActive(state, team)) {
    return { ok: false, reason: 'Over Population Capacity — Sacrifice surplus units first.' };
  }
  const b = getBuildingAt(state, x, y);
  if (!b || b.type !== 'gate' || b.team !== team) {
    return { ok: false, reason: 'No owned Wall Gate here.' };
  }
  if (getUnitAt(state, x, y)) {
    return { ok: false, reason: 'Move unit out of the Gate before sealing it back into a Wall.' };
  }

  const wasVertical = getGateOrientation(state, b) === 'vertical';
  b.type = 'wall';
  b.shapeIndex = wasVertical && getWallConnectionMask(state, x, y, team) === 0 ? 2 : 0;
  delete b.orientation;
  return { ok: true, building: b };
}

export function getGateOrientation(state, gate) {
  const connMask = getWallConnectionMask(state, gate.x, gate.y, gate.team);
  const hasH = Boolean(connMask & (2 | 8));
  const hasV = Boolean(connMask & (1 | 4));
  if (hasV && !hasH) return 'vertical';
  if (hasH && !hasV) return 'horizontal';
  return gate.orientation === 'vertical' ? 'vertical' : 'horizontal';
}

export function flipGateOrientation(state, team, x, y) {
  const b = getBuildingAt(state, x, y);
  if (!b || b.type !== 'gate' || b.team !== team) return { ok: false };
  const connMask = getWallConnectionMask(state, x, y, team);
  if (connMask !== 0) {
    return { ok: false, reason: 'Connected Gate orientation is aligned automatically with its wall line.' };
  }
  b.orientation = b.orientation === 'vertical' ? 'horizontal' : 'vertical';
  return { ok: true, orientation: b.orientation };
}

export function demolishBuilding(state, team, x, y) {
  if (team !== state.activeTeam) return { ok: false, reason: 'Not your turn.' };
  const b = getBuildingAt(state, x, y);
  if (!b || b.team !== team) return { ok: false, reason: 'No owned building here.' };
  if (b.type === 'hq') return { ok: false, reason: 'Cannot demolish your Headquarters.' };
  if (BUILDING_TYPES[b.type]?.demolishable === false) {
    return { ok: false, reason: `Cannot demolish your ${BUILDING_TYPES[b.type].name}.` };
  }
  const relievesPop = (BUILDING_TYPES[b.type]?.popCost || 0) > 0;
  if (isMandatorySacrificeActive(state, team) && !relievesPop) {
    return {
      ok: false,
      reason: 'Over Population Capacity — Sacrifice surplus units (or demolish a Guard Tower) first.'
    };
  }

  state.buildings = state.buildings.filter(item => item.id !== b.id);

  // If this was an under-construction site linked to a Villager, free the Villager's lock if no other linked sites remain
  if (b.underConstruction && b.builderId) {
    const stillBuilding = state.buildings.find(
      item => item.team === team && item.underConstruction && item.builderId === b.builderId
    );
    const builder = getUnitById(state, b.builderId);
    if (builder) {
      builder.buildingTargetId = stillBuilding ? stillBuilding.id : null;
    }
  }

  // If self-demolishing a House or Town pushes active player over cap, begin their 1-turn grace period
  const pop = getPopulationStatus(state, team);
  if (pop.overCap && !state.players[team].overCapGrace && !state.players[team].mustSacrifice) {
    state.players[team].overCapGrace = true;
  }

  return { ok: true, demolished: b, popStatus: getPopulationStatus(state, team) };
}

export function spawnUnit(state, team, buildingX, buildingY, unitType) {
  if (team !== state.activeTeam) return { ok: false, reason: 'Not your turn.' };
  if (isMandatorySacrificeActive(state, team)) {
    return { ok: false, reason: 'Over Population Capacity — Sacrifice surplus units first.' };
  }
  const b = getBuildingAt(state, buildingX, buildingY);
  if (!b || b.team !== team || b.underConstruction || b.acted) {
    return { ok: false, reason: 'Building unavailable this turn.' };
  }
  const bDef = BUILDING_TYPES[b.type];
  if (!bDef.spawns.includes(unitType)) {
    return { ok: false, reason: 'Building cannot train this unit.' };
  }
  if (!isUnitUnlockedForTeam(state, team, unitType)) {
    const reqId = UNIT_TYPES[unitType]?.requiresTech;
    const reqName = reqId && RESEARCH_TREE[reqId] ? RESEARCH_TREE[reqId].name : 'Grand Academy research';
    return { ok: false, reason: `Requires ${reqName} at the Grand Academy.` };
  }
  if (getUnitAt(state, buildingX, buildingY)) {
    return { ok: false, reason: 'Building tile is occupied.' };
  }

  const pop = getPopulationStatus(state, team);
  if (pop.current >= pop.cap) {
    return {
      ok: false,
      reason: `Population cap reached (${pop.current}/${pop.cap}). Build a House or Town.`
    };
  }

  const uDef = UNIT_TYPES[unitType];
  const cost = getEffectiveUnitCost(state, team, unitType);
  if (!canAfford(state, team, cost)) {
    return { ok: false, reason: 'Insufficient Meat or Coin.' };
  }

  spendResources(state, team, cost);
  const unit = {
    id: state.nextId++,
    x: buildingX,
    y: buildingY,
    team,
    faction: state.players[team].faction,
    type: unitType,
    hp: uDef.hp,
    maxHp: uDef.hp,
    moved: true,
    acted: true, // Newly spawned units wait until next turn
    harvesting: false,
    facing: team === 1 ? 1 : -1,
    cargo: []
  };
  state.units.push(unit);
  b.acted = true;
  if (state.stats && state.stats[team]) {
    state.stats[team].unitsTrained += 1;
  }
  recordTimelineSnapshot(state);
  return { ok: true, unit, cost };
}

/**
 * Kingdom Trade Donkey Economy:
 * - Requires holding N completed Towns (~36% of map's total Town sites: 2 on Small, 3 on Medium, 4 on Large).
 * - At most 1 Trade Donkey per player (including 1 in the 2-day HQ spawn queue); counts as 1 Population.
 * - Moves automatically along terrain-cost shortest paths between HQ & owned Towns, picking each next hub at random.
 * - Completing a route awards M = max(2, round(routeDistance * 0.5)) Coin; destroying an enemy Donkey awards M Coin to the attacker.
 */
export function getMapTownSiteCount(state) {
  if (!state || !Array.isArray(state.grid)) return 0;
  let siteCount = 0;
  for (let y = 0; y < state.size; y++) {
    for (let x = 0; x < state.size; x++) {
      if (state.grid[y][x] === 'town_site') siteCount++;
    }
  }
  const builtTowns = Array.isArray(state.buildings)
    ? state.buildings.filter(b => b.type === 'town').length
    : 0;
  return Math.max(siteCount, builtTowns);
}

export function getRequiredTownsForDonkey(state) {
  const total = getMapTownSiteCount(state);
  if (total <= 2) return 1;
  return Math.min(total, Math.max(2, Math.round(total * 0.36)));
}

export function getTeamCompletedTownCount(state, team) {
  if (!state || !Array.isArray(state.buildings)) return 0;
  return state.buildings.filter(b => b.team === team && b.type === 'town' && !b.underConstruction).length;
}

export function computeDonkeyRouteReward(routeDistance) {
  return Math.max(2, Math.round(Math.max(1, Number(routeDistance) || 1) * 0.5));
}

function nextDonkeyRandom(state) {
  state.donkeyRngSeq = (Number(state.donkeyRngSeq) || 0) + 1;
  const seed = Number(state.matchConfig?.seed) || 1;
  let h = (seed ^ Math.imul(state.donkeyRngSeq, 0x9e3779b1)) >>> 0;
  h = Math.imul(h ^ (h >>> 16), 0x7feb352d) >>> 0;
  h = Math.imul(h ^ (h >>> 15), 0x846ca68b) >>> 0;
  h = (h ^ (h >>> 16)) >>> 0;
  return h / 4294967296;
}

export function findDonkeyShortestPath(state, team, fromX, fromY, toX, toY) {
  if (fromX === toX && fromY === toY) {
    return { path: [[fromX, fromY]], totalCost: 0, stepDistance: 0 };
  }
  const N = state.size;
  const { visibleUnits } = computeVisibility(state, team);
  const bestCost = new Map();
  const bestSteps = new Map();
  const parent = new Map();
  const startKey = `${fromX},${fromY}`;
  bestCost.set(startKey, 0);
  bestSteps.set(startKey, 0);

  // Simple priority queue over grid nodes (<= 576 cells on 24x24)
  const open = [{ x: fromX, y: fromY, cost: 0, steps: 0 }];

  while (open.length > 0) {
    let bestIdx = 0;
    for (let i = 1; i < open.length; i++) {
      if (
        open[i].cost < open[bestIdx].cost ||
        (open[i].cost === open[bestIdx].cost && open[i].steps < open[bestIdx].steps)
      ) {
        bestIdx = i;
      }
    }
    const cur = open.splice(bestIdx, 1)[0];
    const curKey = `${cur.x},${cur.y}`;
    if (cur.cost > (bestCost.get(curKey) ?? Infinity)) continue;
    if (cur.x === toX && cur.y === toY) {
      const path = buildPath(parent, toX, toY);
      return { path, totalCost: cur.cost, stepDistance: Math.max(1, path.length - 1) };
    }

    for (const [dx, dy] of [[0, -1], [1, 0], [0, 1], [-1, 0]]) {
      const nx = cur.x + dx;
      const ny = cur.y + dy;
      if (nx < 0 || nx >= N || ny < 0 || ny >= N) continue;

      const bAt = getBuildingAt(state, nx, ny);
      if (bAt) {
        if (bAt.type === 'wall') continue;
        if (bAt.team !== team) continue;
      }

      const occ = getUnitAt(state, nx, ny);
      if (occ && occ.team !== team && visibleUnits.has(occ.id)) continue;

      const stepCost = TERRAIN_TYPES[state.grid[ny][nx]]?.moveCost?.civilian ?? 1;
      if (!Number.isFinite(stepCost)) continue;

      const nextCost = cur.cost + stepCost;
      const nextSteps = cur.steps + 1;
      const nKey = `${nx},${ny}`;
      const prevCost = bestCost.get(nKey);
      const prevSteps = bestSteps.get(nKey) ?? Infinity;
      if (prevCost === undefined || nextCost < prevCost || (nextCost === prevCost && nextSteps < prevSteps)) {
        bestCost.set(nKey, nextCost);
        bestSteps.set(nKey, nextSteps);
        parent.set(nKey, [cur.x, cur.y]);
        open.push({ x: nx, y: ny, cost: nextCost, steps: nextSteps });
      }
    }
  }

  return null;
}

export function assignNextDonkeyRoute(state, donkey, excludeHubId = null) {
  if (!state || !donkey) return null;
  const hubs = state.buildings.filter(
    b => b.team === donkey.team && (b.type === 'hq' || b.type === 'town') && !b.underConstruction
  );
  let candidates = hubs.filter(
    b => b.id !== excludeHubId && !(b.x === donkey.x && b.y === donkey.y)
  );
  if (candidates.length === 0) {
    candidates = hubs.filter(b => !(b.x === donkey.x && b.y === donkey.y));
  }
  if (candidates.length === 0) {
    donkey.originHubId = excludeHubId;
    donkey.targetHubId = null;
    donkey.targetX = donkey.x;
    donkey.targetY = donkey.y;
    donkey.routeDistance = 0;
    donkey.routeReward = 0;
    return null;
  }

  const evaluated = candidates.map(hub => ({
    hub,
    route: findDonkeyShortestPath(state, donkey.team, donkey.x, donkey.y, hub.x, hub.y)
  }));
  const reachable = evaluated.filter(item => item.route !== null);
  const pool = reachable.length > 0 ? reachable : evaluated;
  const pick = pool[Math.floor(nextDonkeyRandom(state) * pool.length)];
  const stepDist = pick.route
    ? pick.route.stepDistance
    : Math.max(1, Math.abs(pick.hub.x - donkey.x) + Math.abs(pick.hub.y - donkey.y));
  const reward =
    computeDonkeyRouteReward(stepDist) + (hasTech(state, donkey.team, 'eco_4') ? 1 : 0);

  donkey.originHubId = excludeHubId;
  donkey.targetHubId = pick.hub.id;
  donkey.targetX = pick.hub.x;
  donkey.targetY = pick.hub.y;
  donkey.routeDistance = stepDist;
  donkey.routeReward = reward;
  return { hub: pick.hub, stepDistance: stepDist, reward };
}

export function getDonkeySpawnStatus(state, team) {
  const hq = state.buildings.find(b => b.team === team && b.type === 'hq') || null;
  const activeDonkey = state.units.find(u => u.team === team && u.type === 'donkey') || null;
  const spawning = Boolean(hq && hq.spawningDonkey);
  const turnsLeft = spawning ? hq.donkeyTurnsLeft || 1 : 0;
  const ownedTowns = getTeamCompletedTownCount(state, team);
  const requiredTowns = getRequiredTownsForDonkey(state);
  const totalMapTowns = getMapTownSiteCount(state);
  const cost = getEffectiveCost(state, team, UNIT_TYPES.donkey.cost);
  const affordable = canAfford(state, team, cost);
  const pop = getPopulationStatus(state, team);
  const hqBusy = Boolean(hq && hq.acted);
  const meetsTownReq = ownedTowns >= requiredTowns;
  const spawnTurns = hasTech(state, team, 'eco_4') ? 1 : UNIT_TYPES.donkey.spawnTurns;
  const canSpawn = Boolean(
    hq &&
      !activeDonkey &&
      !spawning &&
      !hqBusy &&
      meetsTownReq &&
      !pop.atCap &&
      affordable &&
      !isMandatorySacrificeActive(state, team)
  );
  return {
    hq,
    activeDonkey,
    spawning,
    turnsLeft,
    spawnTurns,
    ownedTowns,
    requiredTowns,
    totalMapTowns,
    cost,
    affordable,
    atPopCap: pop.atCap,
    hqBusy,
    meetsTownReq,
    canSpawn
  };
}

export function startDonkeySpawn(state, team) {
  if (team !== state.activeTeam) return { ok: false, reason: 'Not your turn.' };
  if (isMandatorySacrificeActive(state, team)) {
    return { ok: false, reason: 'Over Population Capacity — Sacrifice surplus units first.' };
  }
  const st = getDonkeySpawnStatus(state, team);
  if (!st.hq) return { ok: false, reason: 'Headquarters unavailable.' };
  if (st.activeDonkey || st.spawning) {
    return { ok: false, reason: 'At most 1 Trade Donkey allowed per player.' };
  }
  if (!st.meetsTownReq) {
    return {
      ok: false,
      reason: `Requires ${st.requiredTowns} completed Towns (currently holding ${st.ownedTowns}/${st.requiredTowns}).`
    };
  }
  if (st.hqBusy) {
    return { ok: false, reason: 'Headquarters has already acted this turn.' };
  }
  if (st.atPopCap) {
    const pop = getPopulationStatus(state, team);
    return {
      ok: false,
      reason: `Population cap reached (${pop.current}/${pop.cap}). Build a House or Town.`
    };
  }
  if (!st.affordable) {
    return { ok: false, reason: 'Insufficient Meat or Coin.' };
  }

  spendResources(state, team, st.cost);
  st.hq.spawningDonkey = true;
  st.hq.donkeyTurnsLeft = st.spawnTurns;
  st.hq.acted = true;
  recordTimelineSnapshot(state);
  return {
    ok: true,
    hq: st.hq,
    cost: st.cost,
    turnsLeft: st.hq.donkeyTurnsLeft
  };
}

function findOpenDonkeySpawnTile(state, hq) {
  if (!getUnitAt(state, hq.x, hq.y)) {
    return { x: hq.x, y: hq.y };
  }
  for (const [dx, dy] of [[0, -1], [1, 0], [0, 1], [-1, 0]]) {
    const nx = hq.x + dx;
    const ny = hq.y + dy;
    if (nx < 0 || nx >= state.size || ny < 0 || ny >= state.size) continue;
    if (getUnitAt(state, nx, ny)) continue;
    const bAt = getBuildingAt(state, nx, ny);
    if (bAt && (bAt.type === 'wall' || bAt.team !== hq.team)) continue;
    return { x: nx, y: ny };
  }
  return null;
}

function advanceTeamDonkeyOnTurnStart(state, team) {
  const hq = state.buildings.find(b => b.team === team && b.type === 'hq');
  if (hq && hq.spawningDonkey) {
    hq.donkeyTurnsLeft = (hq.donkeyTurnsLeft || 1) - 1;
    if (hq.donkeyTurnsLeft <= 0) {
      const existing = state.units.find(u => u.team === team && u.type === 'donkey');
      if (existing) {
        hq.spawningDonkey = false;
        hq.donkeyTurnsLeft = 0;
      } else {
        const spawnPos = findOpenDonkeySpawnTile(state, hq);
        if (spawnPos) {
          hq.spawningDonkey = false;
          hq.donkeyTurnsLeft = 0;
          const dStats = getEffectiveUnitStats(state, team, 'donkey');
          const dMaxHp = dStats ? dStats.hp : UNIT_TYPES.donkey.hp;
          const donkey = {
            id: state.nextId++,
            x: spawnPos.x,
            y: spawnPos.y,
            team,
            faction: state.players[team].faction,
            type: 'donkey',
            hp: dMaxHp,
            maxHp: dMaxHp,
            moved: true,
            acted: true,
            facing: team === 1 ? 1 : -1,
            cargo: [],
            originHubId: hq.id,
            targetHubId: null,
            targetX: spawnPos.x,
            targetY: spawnPos.y,
            routeDistance: 0,
            routeReward: 0
          };
          state.units.push(donkey);
          assignNextDonkeyRoute(state, donkey, hq.id);
          if (state.stats && state.stats[team]) {
            state.stats[team].unitsTrained += 1;
          }
          state.turnEvents.push({
            type: 'donkey_spawn',
            unitId: donkey.id,
            team,
            x: spawnPos.x,
            y: spawnPos.y,
            targetHubId: donkey.targetHubId,
            reward: donkey.routeReward
          });
        } else {
          hq.donkeyTurnsLeft = 0;
        }
      }
    }
  }

  const donkey = state.units.find(u => u.team === team && u.type === 'donkey');
  if (!donkey) return;
  donkey.moved = true;
  donkey.acted = true;
  donkey.facing = team === 1 ? 1 : -1;

  let targetHub = donkey.targetHubId ? getBuildingById(state, donkey.targetHubId) : null;
  if (!targetHub || targetHub.team !== team || targetHub.underConstruction) {
    assignNextDonkeyRoute(state, donkey, null);
    targetHub = donkey.targetHubId ? getBuildingById(state, donkey.targetHubId) : null;
  }
  if (!targetHub) return;

  const route = findDonkeyShortestPath(state, team, donkey.x, donkey.y, targetHub.x, targetHub.y);
  if (!route || route.path.length < 2) return;

  const dStats = getEffectiveUnitStats(state, team, 'donkey');
  const moveBudget = dStats ? dStats.move : UNIT_TYPES.donkey.move;
  let spent = 0;
  let reachedIdx = 0;
  let stopIdx = 0;
  for (let i = 1; i < route.path.length; i++) {
    const [px, py] = route.path[i];
    const stepCost = TERRAIN_TYPES[state.grid[py][px]]?.moveCost?.civilian ?? 1;
    if (spent + stepCost > moveBudget) break;
    const occ = getUnitAt(state, px, py);
    if (occ && occ.team !== team) {
      // Halted before hidden enemy ambush
      break;
    }
    spent += stepCost;
    reachedIdx = i;
    if (!occ || occ.id === donkey.id) {
      stopIdx = i;
    }
  }

  if (stopIdx > 0) {
    const [nx, ny] = route.path[stopIdx];
    const walkPath = route.path.slice(0, stopIdx + 1);
    donkey.x = nx;
    donkey.y = ny;
    state.turnEvents.push({
      type: 'donkey_move',
      unitId: donkey.id,
      team,
      path: walkPath
    });
  }

  const onHub = donkey.x === targetHub.x && donkey.y === targetHub.y;
  const hubOccupiedByAlly =
    reachedIdx === route.path.length - 1 &&
    Boolean(getUnitAt(state, targetHub.x, targetHub.y)?.team === team) &&
    Math.abs(donkey.x - targetHub.x) + Math.abs(donkey.y - targetHub.y) === 1;

  if (onHub || hubOccupiedByAlly) {
    const payout = Math.max(0, Number(donkey.routeReward) || 0);
    if (payout > 0) {
      state.players[team].resources.coin += payout;
      if (state.stats && state.stats[team]) {
        state.stats[team].harvested.coin = (state.stats[team].harvested.coin || 0) + payout;
      }
      state.turnEvents.push({
        type: 'donkey_deliver',
        unitId: donkey.id,
        team,
        x: donkey.x,
        y: donkey.y,
        hubX: targetHub.x,
        hubY: targetHub.y,
        hubType: targetHub.type,
        amount: payout
      });
    }
    assignNextDonkeyRoute(state, donkey, targetHub.id);
  }
}

/**
 * Dynamic Scarcity Market Trading (REQ-004, CRIT-011)
 * Trade actions: 'sell_meat' (Meat -> 1 Coin), 'sell_wood' (Wood -> 1 Coin),
 *                'buy_meat'  (Coin -> 1 Meat), 'buy_wood'  (Coin -> 1 Wood)
 */
export function getMarketRates(state, team) {
  const p = state.players[team];
  const r = p.resources;
  const mp = p.marketPressure;
  const resState = ensurePlayerResearch(p);
  const maxRate = hasTech(state, team, 'eco_1') ? 3 : 4;
  const freeTradeReady = hasTech(state, team, 'eco_5') && !resState.freeTradeUsedToday;

  const calcRate = (sellAmt, buyAmt, pressureSteps) => {
    if (freeTradeReady) return 1;
    let rate = 2; // Base 2 -> 1
    if (sellAmt >= 8 || (buyAmt > 0 && sellAmt >= buyAmt * 3)) rate += 1;
    rate += Math.floor(pressureSteps / 2);
    return Math.min(maxRate, Math.max(2, rate));
  };

  return {
    sell_meat: { give: 'meat', giveAmt: calcRate(r.meat, r.coin, mp.sellMeat), get: 'coin', getAmt: 1, isFreeTrade: freeTradeReady },
    sell_wood: { give: 'wood', giveAmt: calcRate(r.wood, r.coin, mp.sellWood), get: 'coin', getAmt: 1, isFreeTrade: freeTradeReady },
    buy_meat:  { give: 'coin', giveAmt: calcRate(r.coin, r.meat, mp.buyMeat),  get: 'meat', getAmt: 1, isFreeTrade: freeTradeReady },
    buy_wood:  { give: 'coin', giveAmt: calcRate(r.coin, r.wood, mp.buyWood),  get: 'wood', getAmt: 1, isFreeTrade: freeTradeReady }
  };
}

export function executeMarketTrade(state, team, tradeKey) {
  if (team !== state.activeTeam) return { ok: false, reason: 'Not your turn.' };
  if (isMandatorySacrificeActive(state, team)) {
    return { ok: false, reason: 'Over Population Capacity — Sacrifice surplus units first.' };
  }
  const rates = getMarketRates(state, team);
  const offer = rates[tradeKey];
  if (!offer) return { ok: false, reason: 'Unknown trade.' };

  const p = state.players[team];
  if (p.resources[offer.give] < offer.giveAmt) {
    return { ok: false, reason: `Need ${offer.giveAmt} ${offer.give}.` };
  }

  p.resources[offer.give] -= offer.giveAmt;
  p.resources[offer.get] += offer.getAmt;

  const resState = ensurePlayerResearch(p);
  if (offer.isFreeTrade) {
    resState.freeTradeUsedToday = true;
  } else if (tradeKey === 'sell_meat') {
    p.marketPressure.sellMeat = Math.min(4, p.marketPressure.sellMeat + 1);
    p.marketPressure.buyMeat = Math.max(0, p.marketPressure.buyMeat - 1);
  } else if (tradeKey === 'sell_wood') {
    p.marketPressure.sellWood = Math.min(4, p.marketPressure.sellWood + 1);
    p.marketPressure.buyWood = Math.max(0, p.marketPressure.buyWood - 1);
  } else if (tradeKey === 'buy_meat') {
    p.marketPressure.buyMeat = Math.min(4, p.marketPressure.buyMeat + 1);
    p.marketPressure.sellMeat = Math.max(0, p.marketPressure.sellMeat - 1);
  } else if (tradeKey === 'buy_wood') {
    p.marketPressure.buyWood = Math.min(4, p.marketPressure.buyWood + 1);
    p.marketPressure.sellWood = Math.max(0, p.marketPressure.sellWood - 1);
  }

  return { ok: true, offer };
}

/**
 * 7-Turn Commander Powers (REQ-009, CRIT-012)
 */
export function activateCommanderPower(state, team) {
  if (team !== state.activeTeam) return { ok: false, reason: 'Not your turn.' };
  if (isMandatorySacrificeActive(state, team)) {
    return { ok: false, reason: 'Over Population Capacity — Sacrifice surplus units first.' };
  }
  const p = state.players[team];
  if (p.powerCooldown > 0) {
    return { ok: false, reason: `Power on cooldown (${p.powerCooldown} turns left).` };
  }

  p.powerCooldown = POWER_COOLDOWN;

  let towerEvents = [];
  if (p.faction === 'egyptians') {
    for (const u of state.units) {
      if (u.team === team) {
        if (UNIT_TYPES[u.type]?.automated) continue;
        const lockedOnJob = state.buildings.some(
          b =>
            (b.underConstruction && b.builderId === u.id) ||
            (b.underRepair && b.repairerId === u.id)
        );
        if (!lockedOnJob) {
          u.moved = false;
          u.acted = false;
        }
      }
    }
    for (const b of state.buildings) {
      if (b.team === team && !b.underConstruction) {
        b.acted = false;
      }
    }
    towerEvents = autoFireTeamGuardTowers(state, team);
  } else if (p.faction === 'vikings') {
    p.meleeBoostActive = true;
  } else if (p.faction === 'greeks') {
    p.costDiscountActive = true;
  }

  const powerName = FACTIONS[p.faction].powerName;
  if (state.stats && state.stats[team]) {
    state.stats[team].powersUsed += 1;
  }
  recordTimelineSnapshot(state, {
    team,
    kind: 'power',
    label: `${team === 1 ? 'You' : 'AI'} unleashed ${powerName}`
  });

  return { ok: true, faction: p.faction, powerName, towerEvents };
}

/**
 * Returns turn-start healing info for a unit:
 * - Standing directly on an owned completed HQ or Town: +2 HP/turn
 * - Standing orthogonally adjacent (up/down/left/right) to an owned completed HQ or Town: +1 HP/turn
 */
export function getUnitTurnHealInfo(state, unit) {
  if (!state || !unit) return null;
  const hasFieldEng = hasTech(state, unit.team, 'sci_3');
  const hasWarDoctrine = hasTech(state, unit.team, 'mil_7');
  const getBuildingHeal = (b, adjacent) => {
    if (!b || b.team !== unit.team || b.underConstruction) return 0;
    if (b.type === 'hq' || b.type === 'town') {
      const base = adjacent ? (BUILDING_TYPES[b.type]?.adjacentHeals || 0) : (BUILDING_TYPES[b.type]?.heals || 0);
      return base + (hasFieldEng ? 1 : 0);
    }
    if (hasWarDoctrine && (b.type === 'barracks' || b.type === 'stables')) {
      return adjacent ? 1 : 2;
    }
    return adjacent ? (BUILDING_TYPES[b.type]?.adjacentHeals || 0) : (BUILDING_TYPES[b.type]?.heals || 0);
  };

  const bUnder = getBuildingAt(state, unit.x, unit.y);
  const directAmt = getBuildingHeal(bUnder, false);
  if (directAmt > 0) {
    return {
      amount: directAmt,
      building: bUnder,
      adjacent: false
    };
  }
  let bestAdj = null;
  for (const [dx, dy] of [[0, -1], [1, 0], [0, 1], [-1, 0]]) {
    const nb = getBuildingAt(state, unit.x + dx, unit.y + dy);
    const amt = getBuildingHeal(nb, true);
    if (amt > 0 && (!bestAdj || amt > bestAdj.amount)) {
      bestAdj = { amount: amt, building: nb, adjacent: true };
    }
  }
  return bestAdj;
}

/**
 * Income Forecast, Turn Progression & Win Condition (REQ-002, REQ-010, REQ-015)
 */
export function getProjectedIncome(state, team) {
  const income = { meat: 0, wood: 0, coin: 0 };
  for (const u of state.units) {
    if (u.team !== team || u.type !== 'villager' || !u.harvesting) continue;
    const bHere = getBuildingAt(state, u.x, u.y);
    if (bHere) {
      if (bHere.type === 'sheep_pasture' && bHere.team === team && !bHere.underConstruction && (bHere.meatCharges || 0) > 0) {
        income.meat += 1;
      }
      continue;
    }
    const tId = state.grid[u.y][u.x];
    if (tId === 'mountain_plain' && hasTech(state, team, 'eco_7') && getDeepVeinCharges(state, team, u.x, u.y) > 0) {
      income.coin += 1;
      continue;
    }
    const res = TERRAIN_TYPES[tId].resource;
    if (res) income[res] += 1;
  }
  return income;
}

function nextNatureRandom(state) {
  state.natureRngSeq = (Number(state.natureRngSeq) || 0) + 1;
  const seed = Number(state.matchConfig?.seed) || 1;
  let h = (seed ^ Math.imul(state.natureRngSeq, 0x85ebca6b) ^ 0x27d4eb2d) >>> 0;
  h = Math.imul(h ^ (h >>> 16), 0x7feb352d) >>> 0;
  h = Math.imul(h ^ (h >>> 15), 0x846ca68b) >>> 0;
  h = (h ^ (h >>> 16)) >>> 0;
  return h / 4294967296;
}

/**
 * Global Nature Cycle (runs at the dawn of each new Day when state.resourceExhaustion !== false):
 * - Daily: ticks growing Baby tiles (-1 day; Forest saplings mature in 2 days when Sustainable Forestry is researched).
 * - Every 10th Day (Days 10, 20, 30...): partially harvested (< 10/10) renewable Forest/Food tiles left to nature
 *   recover +3 harvestable inventory (up to 10/10). They cannot spawn babies until back at 10/10.
 * - Mid-Cycle (Days 5, 15, 25...): untouched/full 10/10 Adult Forest & Food tiles left to nature roll to
 *   sprout 1 matching Baby onto an adjacent empty Plains square when within crowding caps (Forest <= 4, Food <= 2).
 */
export function advanceNatureCycleOnNewDay(state) {
  if (!state || state.resourceExhaustion === false) return;
  const N = state.size;
  if (!Array.isArray(state.tileCharges) || state.tileCharges.length !== N) {
    state.tileCharges = createInitialTileCharges(state.grid);
  }
  if (!Array.isArray(state.babyTurns) || state.babyTurns.length !== N) {
    state.babyTurns = createEmptyBabyTurns(N);
  }
  if (!Array.isArray(state.tileVariants) || state.tileVariants.length !== N) {
    state.tileVariants = generateTileVariants(state.grid, state.matchConfig?.seed || 1);
  }

  const maturedToday = new Set();
  const fastForestRegrowth = hasTech(state, 1, 'eco_3') || hasTech(state, 2, 'eco_3');

  // 1. Tick & mature existing Baby tiles
  for (let y = 0; y < N; y++) {
    for (let x = 0; x < N; x++) {
      const tId = state.grid[y][x];
      const tDef = TERRAIN_TYPES[tId];
      if (!tDef?.isBaby) continue;

      const curLeft = state.babyTurns[y][x] > 0 ? state.babyTurns[y][x] : NATURE_BABY_GROW_TURNS;
      const tickStep = tId === 'forest_baby' && fastForestRegrowth ? 2 : 1;
      const nextLeft = curLeft - tickStep;
      if (nextLeft > 0) {
        state.babyTurns[y][x] = nextLeft;
        continue;
      }

      const adultId = tDef.maturesInto;
      const occ = getUnitAt(state, x, y);
      if (
        adultId === 'forest' &&
        occ &&
        UNIT_TYPES[occ.type]?.unitClass === 'siege' &&
        !hasTech(state, occ.team, 'sci_3')
      ) {
        // Wait 1 day so Siege unit without Field Engineering is never trapped on impassable Forest
        state.babyTurns[y][x] = 1;
        continue;
      }

      state.grid[y][x] = adultId;
      state.babyTurns[y][x] = 0;
      state.tileCharges[y][x] = MAX_RESOURCE_CHARGES;
      maturedToday.add(`${x},${y}`);
      state.turnEvents.push({
        type: 'nature_mature',
        x,
        y,
        babyTerrain: tId,
        adultTerrain: adultId
      });
    }
  }

  // 2. Every 10th Day (Days 10, 20, 30...): partially harvested (< 10/10) renewable tiles left to nature recover +3
  if (state.day > 1 && state.day % NATURE_CYCLE_TURNS === 0) {
    for (let y = 0; y < N; y++) {
      for (let x = 0; x < N; x++) {
        if (maturedToday.has(`${x},${y}`)) continue;
        const tId = state.grid[y][x];
        const tDef = TERRAIN_TYPES[tId];
        if (!tDef || tDef.isBaby || !tDef.natureCategory || !tDef.resource) continue;

        if (getBuildingAt(state, x, y)) continue;
        const occ = getUnitAt(state, x, y);
        if (occ && occ.type === 'villager' && occ.harvesting) continue;

        const curCharges = getTileCharges(state, x, y);
        if (curCharges > 0 && curCharges < MAX_RESOURCE_CHARGES) {
          const nextCharges = Math.min(MAX_RESOURCE_CHARGES, curCharges + NATURE_RECOVERY_AMOUNT);
          const gained = nextCharges - curCharges;
          state.tileCharges[y][x] = nextCharges;
          if (gained > 0) {
            state.turnEvents.push({
              type: 'nature_recover',
              x,
              y,
              terrain: tId,
              amount: gained,
              charges: nextCharges
            });
          }
        }
      }
    }
  }

  // 3. Mid-Cycle Sprouting (Days 5, 15, 25...): full 10/10 unworked Adult Forest & Food tiles roll to spawn Babies
  if (state.day >= NATURE_BABY_GROW_TURNS && state.day % NATURE_CYCLE_TURNS === NATURE_BABY_GROW_TURNS) {
    const parents = [];
    for (let y = 0; y < N; y++) {
      for (let x = 0; x < N; x++) {
        const tId = state.grid[y][x];
        const tDef = TERRAIN_TYPES[tId];
        if (!tDef?.babyTerrain || tDef.isBaby) continue;
        if (getBuildingAt(state, x, y)) continue;
        const occ = getUnitAt(state, x, y);
        if (occ && occ.type === 'villager' && occ.harvesting) continue;
        if (getTileCharges(state, x, y) < MAX_RESOURCE_CHARGES) continue;
        parents.push([x, y]);
      }
    }

    for (let i = parents.length - 1; i > 0; i--) {
      const j = Math.floor(nextNatureRandom(state) * (i + 1));
      [parents[i], parents[j]] = [parents[j], parents[i]];
    }

    const seed = state.matchConfig?.seed || 1;
    const forestVariantCount = TERRAIN_TYPES.forest.sprites?.length || 5;
    const prolifCfg = getProliferationConfig(state);
    const currentCounts = countNatureCategoryTiles(state.grid);
    const initialCounts =
      state.natureInitialCounts || countNatureCategoryTiles(state.matchConfig?.initialGrid || state.grid);

    for (const [px, py] of parents) {
      const pId = state.grid[py][px];
      const pDef = TERRAIN_TYPES[pId];
      if (!pDef?.babyTerrain) continue;

      const cat = pDef.natureCategory;
      if (cat === 'forest' || cat === 'food') {
        const cap = Math.ceil((initialCounts[cat] || 0) * prolifCfg.carryingCapMult);
        if (cap > 0 && currentCounts[cat] >= cap) continue;
      }

      let sameCatNeighbors = 0;
      const openPlains = [];

      for (let dy = -1; dy <= 1; dy++) {
        for (let dx = -1; dx <= 1; dx++) {
          if (dx === 0 && dy === 0) continue;
          const nx = px + dx;
          const ny = py + dy;
          if (nx < 0 || nx >= N || ny < 0 || ny >= N) continue;

          const nId = state.grid[ny][nx];
          const nDef = TERRAIN_TYPES[nId];
          if (nDef?.natureCategory === pDef.natureCategory) {
            sameCatNeighbors++;
          } else if (nId === 'prairie' && !getBuildingAt(state, nx, ny) && !getUnitAt(state, nx, ny)) {
            openPlains.push([nx, ny]);
          }
        }
      }

      const maxNeighbors = NATURE_CROWDING_CAP[pDef.natureCategory] ?? 2;
      if (sameCatNeighbors > maxNeighbors || openPlains.length === 0) continue;
      if (nextNatureRandom(state) >= prolifCfg.spawnChance) continue;

      const [bx, by] = openPlains[Math.floor(nextNatureRandom(state) * openPlains.length)];
      state.grid[by][bx] = pDef.babyTerrain;
      state.tileCharges[by][bx] = 0;
      state.babyTurns[by][bx] =
        pDef.babyTerrain === 'forest_baby' && fastForestRegrowth ? 2 : NATURE_BABY_GROW_TURNS;
      if (cat === 'forest' || cat === 'food') {
        currentCounts[cat]++;
      }
      if (pDef.babyTerrain === 'forest_baby') {
        state.tileVariants[by][bx] = getTerrainVariantIndex(
          seed,
          px,
          py,
          forestVariantCount,
          state.tileVariants
        );
      }
      state.turnEvents.push({
        type: 'nature_sprout',
        x: bx,
        y: by,
        parentX: px,
        parentY: py,
        babyTerrain: pDef.babyTerrain
      });
    }
  }
}

export function endTurn(state) {
  if (state.winner) return state;
  if (!canEndTurn(state, state.activeTeam).ok) return state;

  const prevPlayer = state.players[state.activeTeam];
  prevPlayer.meleeBoostActive = false;
  prevPlayer.costDiscountActive = false;
  recordTimelineSnapshot(state);

  // Switch active player
  state.activeTeam = state.activeTeam === 1 ? 2 : 1;
  const isNewDay = state.activeTeam === 1;
  if (isNewDay) {
    state.day += 1;
  }

  const nextTeam = state.activeTeam;
  const nextPlayer = state.players[nextTeam];
  const nextRes = ensurePlayerResearch(nextPlayer);
  nextRes.freeTradeUsedToday = false;
  state.turnEvents = [];

  // 0. Advance Global Nature Cycle at the dawn of each new Day (baby maturation, +3 recovery & mid-cycle baby sprouting)
  if (isNewDay) {
    advanceNatureCycleOnNewDay(state);
  }

  // 1. Tick 7-turn Commander Power cooldown
  if (nextPlayer.powerCooldown > 0) {
    nextPlayer.powerCooldown = Math.max(0, nextPlayer.powerCooldown - 1);
  }

  // 1b. AI Difficulty per-turn resource tribute (Emperor Hard-only bonuses)
  if (nextTeam === 2) {
    const diffDef = AI_DIFFICULTIES[state.aiDifficulty || 'skirmish'] || AI_DIFFICULTIES.skirmish;
    for (const [resKey, bonusKey] of [
      ['coin', 'turnCoinBonus'],
      ['meat', 'turnMeatBonus'],
      ['wood', 'turnWoodBonus']
    ]) {
      const amt = diffDef[bonusKey] || 0;
      if (amt > 0) {
        nextPlayer.resources[resKey] += amt;
        if (state.stats && state.stats[2]) {
          state.stats[2].harvested[resKey] = (state.stats[2].harvested[resKey] || 0) + amt;
        }
      }
    }
  }

  // 2. Decay market trade pressure (every day with Market Guilds eco_1; every 2 days otherwise)
  if (hasTech(state, nextTeam, 'eco_1') || state.day % 2 === 1) {
    for (const k of Object.keys(nextPlayer.marketPressure)) {
      nextPlayer.marketPressure[k] = Math.max(0, nextPlayer.marketPressure[k] - 1);
    }
  }

  // 2b. Tick standing Grand Academy research & Scroll cadence BEFORE newly built Academy finishes this dawn
  const existingAcademy = state.buildings.find(
    b => b.team === nextTeam && b.type === 'grand_academy' && !b.underConstruction
  );
  if (existingAcademy && !nextRes.academyDestroyed) {
    if (nextRes.active && nextRes.active.id) {
      nextRes.active.daysLeft = (nextRes.active.daysLeft || 1) - 1;
      if (nextRes.active.daysLeft <= 0) {
        const doneId = nextRes.active.id;
        nextRes.active = null;
        applyTechCompletionEffects(state, nextTeam, doneId);
      }
    }
    if (nextRes.daysUntilScroll > 0) {
      nextRes.daysUntilScroll -= 1;
      if (nextRes.daysUntilScroll <= 0) {
        nextRes.scrolls += 1;
        nextRes.scrollsEarned += 1;
        nextRes.daysUntilScroll = getNextScrollCadenceDays(nextRes.scrollsEarned);
        state.turnEvents.push({
          type: 'scroll_awarded',
          team: nextTeam,
          scrolls: nextRes.scrolls,
          scrollsEarned: nextRes.scrollsEarned,
          nextInDays: nextRes.daysUntilScroll,
          x: existingAcademy.x,
          y: existingAcademy.y
        });
      }
    }
  }

  // 3. Complete Under-Construction & Under-Repair buildings & free Villager (DEC-005, DEC-040)
  for (const b of state.buildings) {
    if (b.team === nextTeam && b.underConstruction) {
      b.turnsLeft -= 1;
      if (b.turnsLeft <= 0) {
        b.underConstruction = false;
        b.turnsLeft = 0;
        b.builderId = null;
        const bStats = getEffectiveBuildingStats(state, nextTeam, b.type);
        const fullHp = bStats ? bStats.hp : BUILDING_TYPES[b.type].hp;
        b.hp = fullHp;
        b.maxHp = fullHp;
        b.acted = false;
        if (b.type === 'sheep_pasture') {
          b.meatCharges = BUILDING_TYPES.sheep_pasture.regenPerDay || 2;
        }
        if (b.type === 'grand_academy') {
          nextRes.academyBuilt = true;
          nextRes.scrolls += RESEARCH_SCROLL_CONFIG.initialScrollsOnBuild;
          nextRes.scrollsEarned = Math.max(1, nextRes.scrollsEarned + RESEARCH_SCROLL_CONFIG.initialScrollsOnBuild);
          nextRes.daysUntilScroll = getNextScrollCadenceDays(nextRes.scrollsEarned);
          state.turnEvents.push({
            type: 'academy_complete',
            team: nextTeam,
            x: b.x,
            y: b.y,
            scrolls: nextRes.scrolls,
            nextInDays: nextRes.daysUntilScroll
          });
          recordTimelineSnapshot(state, {
            team: nextTeam,
            kind: 'academy',
            label: `${nextTeam === 1 ? 'You' : 'AI'} built the Grand Academy`
          });
        }
        state.turnEvents.push({ type: 'build_complete', x: b.x, y: b.y, buildingType: b.type });
        if (state.stats && state.stats[nextTeam]) {
          state.stats[nextTeam].buildingsBuilt += 1;
        }
      }
    } else if (b.team === nextTeam && b.underRepair) {
      b.repairTurnsLeft = (b.repairTurnsLeft || 1) - 1;
      if (b.repairTurnsLeft <= 0) {
        const prevHp = b.hp;
        const bStats = getEffectiveBuildingStats(state, nextTeam, b.type);
        const fullHp = bStats ? bStats.hp : BUILDING_TYPES[b.type].hp;
        b.underRepair = false;
        b.repairTurnsLeft = 0;
        b.repairerId = null;
        b.hp = fullHp;
        b.maxHp = fullHp;
        b.acted = false;
        state.turnEvents.push({
          type: 'repair_complete',
          x: b.x,
          y: b.y,
          buildingType: b.type,
          restored: Math.max(0, fullHp - prevHp)
        });
      } else {
        b.acted = false;
      }
    } else if (b.team === nextTeam) {
      b.acted = false;
    }
  }

  // Track which Sheep Pastures are actively harvested this turn so unharvested ones regenerate +2 Meat/day
  const harvestedPastureIds = new Set();

  // 4. Refresh units, apply HQ/Town/War Doctrine healing, and auto-harvest +1 resources
  for (const u of state.units) {
    if (u.team !== nextTeam) continue;
    const isAutomated = Boolean(UNIT_TYPES[u.type]?.automated);
    const activeBuildSite =
      u.type === 'villager'
        ? state.buildings.find(b => b.team === nextTeam && b.underConstruction && b.builderId === u.id)
        : null;
    if (activeBuildSite) {
      // Multi-day construction (e.g. 4-6+ tile Wall Blueprint): keep Villager busy until construction finishes
      u.buildingTargetId = activeBuildSite.id;
      u.moved = true;
      u.acted = true;
      u.harvesting = false;
    } else {
      if (u.buildingTargetId) u.buildingTargetId = null;
      u.moved = isAutomated;
      u.acted = isAutomated;
    }
    u.lastMovePrevTile = null;
    u.facing = u.team === 1 ? 1 : -1;

    const bUnder = getBuildingAt(state, u.x, u.y);
    if (u.hp < u.maxHp) {
      const healInfo = getUnitTurnHealInfo(state, u);
      if (healInfo && healInfo.amount > 0) {
        const healed = Math.min(u.maxHp - u.hp, healInfo.amount);
        u.hp += healed;
        state.turnEvents.push({ type: 'heal', x: u.x, y: u.y, amount: healed, adjacent: healInfo.adjacent });
      }
    }

    if (u.type === 'villager') {
      if (bUnder) {
        if (
          u.harvesting &&
          bUnder.type === 'sheep_pasture' &&
          bUnder.team === nextTeam &&
          !bUnder.underConstruction
        ) {
          const curMeat = bUnder.meatCharges || 0;
          if (curMeat > 0) {
            harvestedPastureIds.add(bUnder.id);
            nextPlayer.resources.meat += 1;
            if (state.stats && state.stats[nextTeam]) {
              state.stats[nextTeam].harvested.meat = (state.stats[nextTeam].harvested.meat || 0) + 1;
            }
            const remaining = Math.max(0, curMeat - 1);
            bUnder.meatCharges = remaining;
            state.turnEvents.push({
              type: 'harvest',
              team: nextTeam,
              x: u.x,
              y: u.y,
              resource: 'meat',
              amount: 1,
              remaining,
              fromPasture: true
            });
            if (remaining <= 0) {
              u.harvesting = false;
            }
          } else {
            u.harvesting = false;
          }
        } else {
          u.harvesting = false;
        }
      } else if (u.harvesting) {
        const tId = state.grid[u.y][u.x];
        const tDef = TERRAIN_TYPES[tId];
        // Deep-Vein Mining on depleted Rocky Mountain (eco_7)
        if (tId === 'mountain_plain' && hasTech(state, nextTeam, 'eco_7')) {
          const deepLeft = getDeepVeinCharges(state, nextTeam, u.x, u.y);
          if (deepLeft > 0) {
            nextPlayer.resources.coin += 1;
            if (state.stats && state.stats[nextTeam]) {
              state.stats[nextTeam].harvested.coin = (state.stats[nextTeam].harvested.coin || 0) + 1;
            }
            const nextDeep = Math.max(0, deepLeft - 1);
            nextRes.deepVeinByTile[`${u.x},${u.y}`] = nextDeep;
            state.turnEvents.push({
              type: 'harvest',
              team: nextTeam,
              x: u.x,
              y: u.y,
              resource: 'coin',
              amount: 1,
              remaining: nextDeep,
              isDeepVein: true
            });
            if (nextDeep <= 0) {
              u.harvesting = false;
            }
          } else {
            u.harvesting = false;
          }
        } else {
          const res = tDef?.resource;
          if (!res) {
            u.harvesting = false;
          } else {
            nextPlayer.resources[res] += 1;
            if (state.stats && state.stats[nextTeam]) {
              state.stats[nextTeam].harvested[res] = (state.stats[nextTeam].harvested[res] || 0) + 1;
            }

            if (state.resourceExhaustion !== false) {
              let consumeCharge = true;
              if (tId === 'forest' && hasTech(state, nextTeam, 'eco_3')) {
                nextRes.forestHarvestCounter = (nextRes.forestHarvestCounter || 0) + 1;
                if (nextRes.forestHarvestCounter % 2 === 0) {
                  consumeCharge = false; // Sustainable Forestry: every 2nd Wood harvest preserves tile charge
                }
              }

              const curCharges = getTileCharges(state, u.x, u.y);
              const remaining = consumeCharge ? Math.max(0, curCharges - 1) : curCharges;
              state.tileCharges[u.y][u.x] = remaining;
              state.turnEvents.push({
                type: 'harvest',
                team: nextTeam,
                x: u.x,
                y: u.y,
                resource: res,
                amount: 1,
                remaining,
                conserved: !consumeCharge
              });
              if (remaining <= 0) {
                const nextTerrain = tDef.depletesInto || 'prairie';
                state.grid[u.y][u.x] = nextTerrain;
                state.tileCharges[u.y][u.x] = 0;
                // Keep mining seamlessly into Deep-Vein charges if player has Deep-Vein Mining (eco_7)!
                const continueDeepMining =
                  nextTerrain === 'mountain_plain' &&
                  hasTech(state, nextTeam, 'eco_7') &&
                  getDeepVeinCharges(state, nextTeam, u.x, u.y) > 0;
                if (!continueDeepMining) {
                  u.harvesting = false;
                }
                if (state.babyTurns?.[u.y]) state.babyTurns[u.y][u.x] = 0;
                if (nextTerrain === 'prairie') {
                  assignPrairieVariantAt(state, u.x, u.y);
                }
                state.turnEvents.push({
                  type: 'resource_depleted',
                  team: nextTeam,
                  x: u.x,
                  y: u.y,
                  resource: res,
                  prevTerrain: tId,
                  newTerrain: nextTerrain
                });
              }
            } else {
              state.turnEvents.push({
                type: 'harvest',
                team: nextTeam,
                x: u.x,
                y: u.y,
                resource: res,
                amount: 1,
                remaining: null
              });
            }
          }
        }
      }
    }
  }

  // 4a. Regenerate +2 Meat/day (up to 10) on any completed Sheep Pasture NOT harvested this turn
  const pastureMax = BUILDING_TYPES.sheep_pasture.maxMeat || 10;
  const pastureRegen = BUILDING_TYPES.sheep_pasture.regenPerDay || 2;
  for (const b of state.buildings) {
    if (b.team !== nextTeam || b.type !== 'sheep_pasture' || b.underConstruction) continue;
    if (harvestedPastureIds.has(b.id)) continue;
    // Also skip regenerating on the exact dawn the pasture just finished building (already seeded to +2)
    if (state.turnEvents.some(ev => ev.type === 'build_complete' && ev.x === b.x && ev.y === b.y && ev.buildingType === 'sheep_pasture')) {
      continue;
    }
    const prev = b.meatCharges || 0;
    if (prev < pastureMax) {
      const next = Math.min(pastureMax, prev + pastureRegen);
      b.meatCharges = next;
      state.turnEvents.push({
        type: 'pasture_regen',
        team: nextTeam,
        x: b.x,
        y: b.y,
        amount: next - prev,
        meatCharges: next
      });
    }
  }

  // 4b. Tick HQ Trade Donkey spawn & step active Trade Donkey along shortest path
  advanceTeamDonkeyOnTurnStart(state, nextTeam);

  // 5. Evaluate 1-Turn Over-Capacity Grace Flag AFTER new Houses/Towns completed (DEC-020)
  const curPop = countTeamPopulation(state, nextTeam);
  const curCap = getPopulationCap(state, nextTeam);
  if (curPop <= curCap) {
    nextPlayer.overCapGrace = false;
    nextPlayer.mustSacrifice = false;
  } else if (!nextPlayer.overCapGrace) {
    nextPlayer.overCapGrace = true;
    nextPlayer.mustSacrifice = false;
    state.turnEvents.push({
      type: 'over_cap_grace',
      current: curPop,
      cap: curCap,
      deficit: curPop - curCap
    });
  } else {
    nextPlayer.mustSacrifice = true;
    state.turnEvents.push({
      type: 'must_sacrifice',
      current: curPop,
      cap: curCap,
      deficit: curPop - curCap
    });
  }

  // 6. Auto-fire completed Guard Towers at start of turn (Siege first, then strongest remaining HP × Power — DEC-044)
  autoFireTeamGuardTowers(state, nextTeam);

  recordTimelineSnapshot(state);
  checkWinCondition(state);
  return state;
}

export function countTeamUnits(state, team) {
  let count = 0;
  for (const u of state.units) {
    if (u.team === team) {
      count += 1 + (u.cargo ? u.cargo.length : 0);
    }
  }
  return count;
}

export function checkWinCondition(state) {
  if (state.winner) return state.winner;

  for (const team of [1, 2]) {
    const enemyTeam = team === 1 ? 2 : 1;
    const hasHq = state.buildings.some(b => b.team === team && b.type === 'hq');
    if (!hasHq) {
      state.winner = enemyTeam;
      state.winReason = `${FACTIONS[state.players[team].faction].name} Headquarters was destroyed!`;
      recordTimelineSnapshot(state, {
        team: enemyTeam,
        kind: 'victory',
        label: `${enemyTeam === 1 ? 'Victory' : 'Defeat'} — HQ Destroyed`
      });
      return state.winner;
    }
    if (countTeamUnits(state, team) === 0) {
      state.winner = enemyTeam;
      state.winReason = `All ${FACTIONS[state.players[team].faction].name} units were eliminated!`;
      recordTimelineSnapshot(state, {
        team: enemyTeam,
        kind: 'victory',
        label: `${enemyTeam === 1 ? 'Victory' : 'Defeat'} — Army Eliminated`
      });
      return state.winner;
    }
  }
  return null;
}

/**
 * Returns a human-readable current activity & work status object for any unit on the map.
 */
export function describeUnitActivity(state, unit) {
  if (!unit) return null;
  const terrainKey = state.grid[unit.y][unit.x];
  const tDef = TERRAIN_TYPES[terrainKey];
  const bHere = getBuildingAt(state, unit.x, unit.y);
  const healInfo = unit.hp < unit.maxHp ? getUnitTurnHealInfo(state, unit) : null;
  const exhaustOn = state.resourceExhaustion !== false;

  if (unit.type === 'donkey') {
    const targetHub = unit.targetHubId ? getBuildingById(state, unit.targetHubId) : null;
    const reward = Math.max(0, Number(unit.routeReward) || 0);
    if (targetHub) {
      const destLabel =
        targetHub.type === 'hq'
          ? 'Headquarters'
          : `Town [${targetHub.x}, ${targetHub.y}]`;
      return {
        icon: '💰',
        title: `Trade Route → ${destLabel}`,
        detail: `Carrying ${reward} Coin (${unit.routeDistance || 0}-tile shortest path · Enemies loot ${reward} Coin if destroyed)`,
        tone: 'gold',
        mapBadge: '💰'
      };
    }
    return {
      icon: '🫏',
      title: 'Awaiting Kingdom Town Route',
      detail: 'Build or secure a Town to open a trade route',
      tone: 'neutral',
      mapBadge: '💰'
    };
  }

  if (unit.type === 'villager' && bHere && bHere.underRepair) {
    const bName = BUILDING_TYPES[bHere.type].name;
    const fullHp = bHere.maxHp || BUILDING_TYPES[bHere.type].hp;
    return {
      icon: '🔧',
      title: `Repairing ${bName}`,
      detail: `Restores full ${fullHp} HP at the start of your next turn`,
      tone: 'sky',
      mapBadge: '🔧'
    };
  }

  if (bHere && bHere.type === 'gate') {
    return {
      icon: '🚪',
      title: 'Holding Open Wall Gate',
      detail: 'Gate stays open while occupied (+3★ Defense Cover)',
      tone: 'gold',
      mapBadge: null
    };
  }

  if (unit.type === 'villager') {
    const linkedWallSites = state.buildings.filter(
      b => b.team === unit.team && b.type === 'wall' && b.underConstruction && b.builderId === unit.id
    );
    if (linkedWallSites.length > 0) {
      const maxTurns = Math.max(...linkedWallSites.map(b => b.turnsLeft || 1));
      return {
        icon: '🔨',
        title: `Building ${linkedWallSites.length} Wall${linkedWallSites.length > 1 ? 's' : ''}`,
        detail: `Completes in ${maxTurns} day${maxTurns > 1 ? 's' : ''}`,
        tone: 'sky',
        mapBadge: '🔨'
      };
    }
    if (bHere && bHere.underConstruction) {
      const bName = BUILDING_TYPES[bHere.type].name;
      const tLeft = bHere.turnsLeft || 1;
      return {
        icon: '🔨',
        title: `Constructing ${bName}`,
        detail: tLeft > 1 ? `Completes in ${tLeft} days` : 'Completes at the start of your next turn',
        tone: 'sky',
        mapBadge: '🔨'
      };
    }
    if (
      bHere &&
      bHere.team === unit.team &&
      !bHere.underConstruction &&
      !bHere.underRepair &&
      !BUILDING_TYPES[bHere.type]?.unrepairable &&
      bHere.hp < (bHere.maxHp || BUILDING_TYPES[bHere.type].hp)
    ) {
      const bName = BUILDING_TYPES[bHere.type].name;
      return {
        icon: '🔧',
        title: `On Damaged ${bName} (${bHere.hp}/${bHere.maxHp || BUILDING_TYPES[bHere.type].hp} HP)`,
        detail: 'Ready to repair to full HP in 1 turn',
        tone: 'sky',
        mapBadge: null
      };
    }
    if (
      bHere &&
      bHere.type === 'sheep_pasture' &&
      bHere.team === unit.team &&
      !bHere.underConstruction
    ) {
      const mLeft = bHere.meatCharges || 0;
      const mMax = BUILDING_TYPES.sheep_pasture.maxMeat || 10;
      if (unit.harvesting && mLeft > 0) {
        return {
          icon: '🐑',
          title: 'Shepherding Sheep Pasture',
          detail: `Collecting +1 Meat/turn (${mLeft}/${mMax} Meat stored · pauses +2/d regen while worked)`,
          tone: 'emerald',
          mapBadge: '🐑'
        };
      }
      return {
        icon: '🐑',
        title: `On Sheep Pasture (${mLeft}/${mMax} Meat)`,
        detail:
          mLeft > 0
            ? 'Select Shepherd for +1 Meat/turn, or leave unworked to regenerate +2 Meat/day'
            : 'Pasture empty — leave unworked so flock regenerates +2 Meat/day',
        tone: 'neutral',
        mapBadge: null
      };
    }
    if (!bHere && terrainKey === 'mountain') {
      const surfaceLeft = exhaustOn ? getTileCharges(state, unit.x, unit.y) : null;
      const deepLeft = exhaustOn && hasTech(state, unit.team, 'eco_7') ? getDeepVeinCharges(state, unit.team, unit.x, unit.y) : 0;
      const left = exhaustOn ? surfaceLeft + deepLeft : null;
      if (unit.harvesting) {
        return {
          icon: '⛏️',
          title: 'Mining Gold Mountain',
          detail: exhaustOn
            ? `Actively collecting +1 Coin/turn (${left} ore left${deepLeft > 0 ? ', incl. Deep-Vein' : ''})`
            : 'Actively collecting +1 Coin (Gold) every turn',
          tone: 'gold',
          mapBadge: '🪙'
        };
      }
      return {
        icon: '⛰️',
        title: 'Standing on Gold Mountain (Idle)',
        detail: exhaustOn
          ? `Not mining · Select Mine Gold for +1 Coin/turn (${left} left)`
          : 'Not mining · Select Mine Gold for +1 Coin/turn',
        tone: 'neutral',
        mapBadge: null
      };
    }
    if (!bHere && terrainKey === 'mountain_plain') {
      const deepLeft = hasTech(state, unit.team, 'eco_7') ? getDeepVeinCharges(state, unit.team, unit.x, unit.y) : 0;
      if (deepLeft > 0) {
        if (unit.harvesting) {
          return {
            icon: '⛏️',
            title: 'Deep-Vein Gold Mining',
            detail: `Collecting +1 Coin/turn from deep shafts (${deepLeft}/${MAX_RESOURCE_CHARGES} left)`,
            tone: 'gold',
            mapBadge: '🪙'
          };
        }
        return {
          icon: '⛰️',
          title: 'Deep-Vein Mountain (Idle)',
          detail: `Deep-Vein Mining active · Select Mine Deep Gold (+1 Coin/turn · ${deepLeft}/${MAX_RESOURCE_CHARGES} left)`,
          tone: 'gold',
          mapBadge: null
        };
      }
      return {
        icon: '⛰️',
        title: 'High-Ground Lookout (No Ore)',
        detail: 'Traversable mountain (+4★ Cover & +1 Sight · Not mineable)',
        tone: 'neutral',
        mapBadge: null
      };
    }
    if (!bHere && terrainKey === 'forest') {
      const left = exhaustOn ? getTileCharges(state, unit.x, unit.y) : null;
      if (unit.harvesting) {
        return {
          icon: '🪓',
          title: 'Chopping Forest',
          detail: exhaustOn
            ? `Actively collecting +1 Wood/turn (${left}/${MAX_RESOURCE_CHARGES} wood left)`
            : 'Actively collecting +1 Wood every turn',
          tone: 'emerald',
          mapBadge: '🪵'
        };
      }
      return {
        icon: '🌲',
        title: 'Standing in Forest (Idle)',
        detail: exhaustOn
          ? `Not chopping · Select Chop Wood for +1 Wood/turn (${left}/${MAX_RESOURCE_CHARGES} left)`
          : 'Not chopping · Select Chop Wood for +1 Wood/turn',
        tone: 'neutral',
        mapBadge: null
      };
    }
    if (!bHere && tDef && tDef.resource === 'meat') {
      const left = exhaustOn ? getTileCharges(state, unit.x, unit.y) : null;
      const foodIcon = terrainKey === 'food_deer' ? '🦌' : terrainKey === 'food_bunnies' ? '🐇' : '🌾';
      if (unit.harvesting) {
        const foodTitle =
          terrainKey === 'food_deer'
            ? 'Hunting Flock of Deer'
            : terrainKey === 'food_bunnies'
            ? 'Hunting Flock of Bunnies'
            : 'Harvesting Orchard & Grain';
        return {
          icon: foodIcon,
          title: foodTitle,
          detail: exhaustOn
            ? `Actively collecting +1 Meat/turn (${left}/${MAX_RESOURCE_CHARGES} food left)`
            : 'Actively collecting +1 Meat (Food) every turn',
          tone: 'amber',
          mapBadge: '🥩'
        };
      }
      const idleTitle =
        terrainKey === 'food_deer'
          ? 'Standing near Flock of Deer (Idle)'
          : terrainKey === 'food_bunnies'
          ? 'Standing near Flock of Bunnies (Idle)'
          : 'Standing in Orchard & Grain (Idle)';
      const verbLabel = terrainKey === 'food_deer' || terrainKey === 'food_bunnies' ? 'Hunt' : 'Harvest';
      return {
        icon: foodIcon,
        title: idleTitle,
        detail: exhaustOn
          ? `Idle · Select ${verbLabel} for +1 Meat/turn (${left}/${MAX_RESOURCE_CHARGES} left)`
          : `Idle · Select ${verbLabel} for +1 Meat/turn`,
        tone: 'neutral',
        mapBadge: null
      };
    }
    if (!bHere && tDef?.isBaby) {
      const daysLeft = getBabyTurnsLeft(state, unit.x, unit.y);
      const adultName = TERRAIN_TYPES[tDef.maturesInto]?.name || 'Mature Resource';
      return {
        icon: '🌱',
        title: `On ${tDef.name} (Matures in ${daysLeft}d)`,
        detail: `Grows into ${adultName} in ${daysLeft} day${daysLeft === 1 ? '' : 's'} (or build here to clear to Plains)`,
        tone: 'emerald',
        mapBadge: null
      };
    }
    if (!bHere && terrainKey === 'town_site') {
      return {
        icon: '🏘️',
        title: 'Positioned on Town Site',
        detail: 'Ready to construct a Town (spawns Villagers & heals)',
        tone: 'sky',
        mapBadge: null
      };
    }
    if (healInfo) {
      return {
        icon: '⛺',
        title: healInfo.adjacent
          ? `Recuperating near ${BUILDING_TYPES[healInfo.building.type].name}`
          : `Resting at ${BUILDING_TYPES[healInfo.building.type].name}`,
        detail: `Recovering +${healInfo.amount} HP at the start of your turn`,
        tone: 'emerald',
        mapBadge: null
      };
    }
    return {
      icon: '💤',
      title: 'Idle Civilian',
      detail: 'Move onto Forest, Gold Mountain, or Food tiles to gather, or build on Prairie',
      tone: 'neutral',
      mapBadge: null
    };
  }

  if (unit.type === 'wagon') {
    const cap = UNIT_TYPES.wagon.capacity || 2;
    if (unit.cargo && unit.cargo.length > 0) {
      const names = unit.cargo.map(c => UNIT_TYPES[c.type].name).join(', ');
      return {
        icon: '🛞',
        title: `Transporting Units (${unit.cargo.length}/${cap})`,
        detail: `Aboard: ${names}`,
        tone: 'sky',
        mapBadge: null
      };
    }
    return {
      icon: '🛞',
      title: 'Empty Transport Wagon',
      detail: 'Move a Villager or Soldier onto this Wagon to load',
      tone: 'neutral',
      mapBadge: null
    };
  }

  if (healInfo) {
    return {
      icon: '➕',
      title: healInfo.adjacent
        ? `Recuperating near ${BUILDING_TYPES[healInfo.building.type].name}`
        : `Garrisoned & Healing (${BUILDING_TYPES[healInfo.building.type].name})`,
      detail: `Recovering +${healInfo.amount} HP at the start of your turn`,
      tone: 'emerald',
      mapBadge: null
    };
  }
  if (!bHere && terrainKey === 'forest') {
    return {
      icon: '🌲',
      title: 'Concealed in Forest',
      detail: 'Hidden from distant enemies (+2★ Defense Cover)',
      tone: 'emerald',
      mapBadge: null
    };
  }
  if (!bHere && tDef && tDef.isMountain) {
    return {
      icon: '⛰️',
      title: 'High-Ground Lookout',
      detail: '+4★ Defense Cover & +1 bonus Sight range',
      tone: 'gold',
      mapBadge: null
    };
  }

  return {
    icon: '⚔️',
    title: `Stationed on ${bHere ? BUILDING_TYPES[bHere.type].name : tDef.name}`,
    detail: `Receiving ${bHere ? BUILDING_TYPES[bHere.type].stars : tDef.stars}★ Defense Cover`,
    tone: 'neutral',
    mapBadge: null
  };
}

/**
 * Produces a deep-cloned, versioned JSON-safe snapshot of game state for localStorage slots.
 */
export function serializeGameState(state) {
  if (!state) return null;
  const rawStats = state.stats || createInitialStats();
  return {
    schemaVersion: 1,
    size: state.size,
    mapDensity: state.mapDensity || 'medium',
    aiDifficulty: state.aiDifficulty || 'skirmish',
    aiPlaystyle: state.aiPlaystyle || 'balanced',
    aiMemory: state.aiMemory ? JSON.parse(JSON.stringify(state.aiMemory)) : null,
    resourceExhaustion: state.resourceExhaustion !== false,
    proliferationRate: PROLIFERATION_RATES[state.proliferationRate] ? state.proliferationRate : 'medium',
    matchConfig: state.matchConfig
      ? {
          ...state.matchConfig,
          resourceExhaustion:
            typeof state.matchConfig.resourceExhaustion === 'boolean'
              ? state.matchConfig.resourceExhaustion
              : state.resourceExhaustion !== false,
          proliferationRate: PROLIFERATION_RATES[state.matchConfig.proliferationRate]
            ? state.matchConfig.proliferationRate
            : PROLIFERATION_RATES[state.proliferationRate]
            ? state.proliferationRate
            : 'medium',
          initialGrid: Array.isArray(state.matchConfig.initialGrid)
            ? state.matchConfig.initialGrid.map(row => [...row])
            : undefined,
          initialTileVariants: Array.isArray(state.matchConfig.initialTileVariants)
            ? state.matchConfig.initialTileVariants.map(row => [...row])
            : undefined
        }
      : null,
    grid: state.grid.map(row => [...row]),
    tileVariants: Array.isArray(state.tileVariants)
      ? state.tileVariants.map(row => [...row])
      : undefined,
    tileCharges: Array.isArray(state.tileCharges)
      ? state.tileCharges.map(row => [...row])
      : undefined,
    babyTurns: Array.isArray(state.babyTurns)
      ? state.babyTurns.map(row => [...row])
      : undefined,
    natureInitialCounts: state.natureInitialCounts
      ? {
          forest: Number(state.natureInitialCounts.forest) || 0,
          food: Number(state.natureInitialCounts.food) || 0
        }
      : countNatureCategoryTiles(state.matchConfig?.initialGrid || state.grid),
    day: state.day,
    activeTeam: state.activeTeam,
    fogOfWar: Boolean(state.fogOfWar),
    winner: state.winner ?? null,
    winReason: state.winReason ?? null,
    nextId: state.nextId,
    donkeyRngSeq: Number(state.donkeyRngSeq) || 0,
    natureRngSeq: Number(state.natureRngSeq) || 0,
    players: {
      1: {
        ...state.players[1],
        resources: { ...state.players[1].resources },
        marketPressure: { ...state.players[1].marketPressure },
        research: cloneResearchState(state.players[1].research)
      },
      2: {
        ...state.players[2],
        resources: { ...state.players[2].resources },
        marketPressure: { ...state.players[2].marketPressure },
        research: cloneResearchState(state.players[2].research)
      }
    },
    stats: {
      1: {
        ...createEmptyTeamStats(),
        ...(rawStats[1] || {}),
        harvested: { meat: 0, wood: 0, coin: 0, ...((rawStats[1] && rawStats[1].harvested) || {}) }
      },
      2: {
        ...createEmptyTeamStats(),
        ...(rawStats[2] || {}),
        harvested: { meat: 0, wood: 0, coin: 0, ...((rawStats[2] && rawStats[2].harvested) || {}) }
      },
      timeline: Array.isArray(rawStats.timeline)
        ? rawStats.timeline.map(entry => ({
            ...entry,
            events: Array.isArray(entry.events) ? entry.events.map(ev => ({ ...ev })) : []
          }))
        : []
    },
    buildings: state.buildings.map(b => ({ ...b })),
    units: state.units.map(u => ({
      ...u,
      cargo: Array.isArray(u.cargo) ? u.cargo.map(c => ({ ...c })) : []
    }))
  };
}

function cloneResearchState(raw) {
  const base = createInitialResearchState();
  if (!raw || typeof raw !== 'object') return base;
  return {
    academyBuilt: Boolean(raw.academyBuilt),
    academyDestroyed: Boolean(raw.academyDestroyed),
    scrolls: Math.max(0, Number(raw.scrolls) || 0),
    scrollsEarned: Math.max(0, Number(raw.scrollsEarned) || 0),
    daysUntilScroll: Math.max(0, Number(raw.daysUntilScroll) || 0),
    unlocked: Array.isArray(raw.unlocked) ? raw.unlocked.filter(id => Boolean(RESEARCH_TREE[id])) : [],
    active:
      raw.active && typeof raw.active === 'object' && RESEARCH_TREE[raw.active.id]
        ? { id: raw.active.id, daysLeft: Math.max(1, Number(raw.active.daysLeft) || 1) }
        : null,
    freeTradeUsedToday: Boolean(raw.freeTradeUsedToday),
    forestHarvestCounter: Math.max(0, Number(raw.forestHarvestCounter) || 0),
    deepVeinByTile:
      raw.deepVeinByTile && typeof raw.deepVeinByTile === 'object'
        ? { ...raw.deepVeinByTile }
        : {}
  };
}

/**
 * Validates and hydrates a saved game snapshot back into an independent playable state object.
 */
export function deserializeGameState(snapshot) {
  if (
    !snapshot ||
    typeof snapshot.size !== 'number' ||
    !Array.isArray(snapshot.grid) ||
    snapshot.grid.length !== snapshot.size ||
    !snapshot.players ||
    !snapshot.players[1] ||
    !snapshot.players[2] ||
    !Array.isArray(snapshot.buildings) ||
    !Array.isArray(snapshot.units)
  ) {
    return null;
  }

  const resolvedDiff = AI_DIFFICULTIES[snapshot.aiDifficulty] ? snapshot.aiDifficulty : 'skirmish';
  const resolvedStyle = AI_PLAYSTYLES[snapshot.aiPlaystyle] ? snapshot.aiPlaystyle : 'balanced';
  const resolvedExhaustion =
    typeof snapshot.resourceExhaustion === 'boolean'
      ? snapshot.resourceExhaustion
      : snapshot.matchConfig && typeof snapshot.matchConfig.resourceExhaustion === 'boolean'
      ? snapshot.matchConfig.resourceExhaustion
      : true;
  const resolvedProliferation = PROLIFERATION_RATES[snapshot.proliferationRate]
    ? snapshot.proliferationRate
    : snapshot.matchConfig && PROLIFERATION_RATES[snapshot.matchConfig.proliferationRate]
    ? snapshot.matchConfig.proliferationRate
    : 'medium';
  const rawStats = snapshot.stats || createInitialStats();
  const fallbackSeed = (snapshot.matchConfig && snapshot.matchConfig.seed) || 1;
  const hydratedVariants =
    Array.isArray(snapshot.tileVariants) && snapshot.tileVariants.length === snapshot.size
      ? snapshot.tileVariants.map(row => [...row])
      : generateTileVariants(snapshot.grid, fallbackSeed);
  const hydratedCharges =
    Array.isArray(snapshot.tileCharges) && snapshot.tileCharges.length === snapshot.size
      ? snapshot.tileCharges.map(row => [...row])
      : createInitialTileCharges(snapshot.grid);
  const hydratedBabyTurns =
    Array.isArray(snapshot.babyTurns) && snapshot.babyTurns.length === snapshot.size
      ? snapshot.babyTurns.map(row => [...row])
      : createEmptyBabyTurns(snapshot.size);

  const hydrated = {
    size: snapshot.size,
    mapDensity: snapshot.mapDensity || 'medium',
    aiDifficulty: resolvedDiff,
    aiPlaystyle: resolvedStyle,
    aiMemory:
      snapshot.aiMemory && typeof snapshot.aiMemory === 'object'
        ? JSON.parse(JSON.stringify(snapshot.aiMemory))
        : null,
    resourceExhaustion: resolvedExhaustion,
    proliferationRate: resolvedProliferation,
    matchConfig: snapshot.matchConfig
      ? {
          ...snapshot.matchConfig,
          resourceExhaustion:
            typeof snapshot.matchConfig.resourceExhaustion === 'boolean'
              ? snapshot.matchConfig.resourceExhaustion
              : resolvedExhaustion,
          proliferationRate: PROLIFERATION_RATES[snapshot.matchConfig.proliferationRate]
            ? snapshot.matchConfig.proliferationRate
            : resolvedProliferation,
          aiDifficulty: snapshot.matchConfig.aiDifficulty || resolvedDiff,
          aiPlaystyle: snapshot.matchConfig.aiPlaystyle || resolvedStyle,
          initialGrid: Array.isArray(snapshot.matchConfig.initialGrid)
            ? snapshot.matchConfig.initialGrid.map(row => [...row])
            : undefined,
          initialTileVariants: Array.isArray(snapshot.matchConfig.initialTileVariants)
            ? snapshot.matchConfig.initialTileVariants.map(row => [...row])
            : hydratedVariants.map(row => [...row])
        }
      : null,
    grid: snapshot.grid.map(row => [...row]),
    tileVariants: hydratedVariants,
    tileCharges: hydratedCharges,
    babyTurns: hydratedBabyTurns,
    natureInitialCounts:
      snapshot.natureInitialCounts &&
      typeof snapshot.natureInitialCounts.forest === 'number' &&
      typeof snapshot.natureInitialCounts.food === 'number'
        ? {
            forest: snapshot.natureInitialCounts.forest,
            food: snapshot.natureInitialCounts.food
          }
        : countNatureCategoryTiles(snapshot.matchConfig?.initialGrid || snapshot.grid),
    day: Math.max(1, Number(snapshot.day) || 1),
    activeTeam: snapshot.activeTeam === 2 ? 2 : 1,
    fogOfWar: Boolean(snapshot.fogOfWar),
    winner: snapshot.winner ?? null,
    winReason: snapshot.winReason ?? null,
    nextId: Math.max(1, Number(snapshot.nextId) || 100),
    donkeyRngSeq: Number(snapshot.donkeyRngSeq) || 0,
    natureRngSeq: Number(snapshot.natureRngSeq) || 0,
    players: {
      1: {
        team: 1,
        faction: FACTIONS[snapshot.players[1].faction] ? snapshot.players[1].faction : 'egyptians',
        resources: { ...STARTING_RESOURCES, ...(snapshot.players[1].resources || {}) },
        powerCooldown: Number(snapshot.players[1].powerCooldown) || 0,
        meleeBoostActive: Boolean(snapshot.players[1].meleeBoostActive),
        costDiscountActive: Boolean(snapshot.players[1].costDiscountActive),
        houseVariantSeq: Number(snapshot.players[1].houseVariantSeq) || 0,
        overCapGrace: Boolean(snapshot.players[1].overCapGrace),
        mustSacrifice: Boolean(snapshot.players[1].mustSacrifice),
        marketPressure: {
          sellMeat: 0,
          sellWood: 0,
          buyMeat: 0,
          buyWood: 0,
          ...(snapshot.players[1].marketPressure || {})
        },
        research: cloneResearchState(snapshot.players[1].research)
      },
      2: {
        team: 2,
        faction: FACTIONS[snapshot.players[2].faction] ? snapshot.players[2].faction : 'greeks',
        resources: { ...STARTING_RESOURCES, ...(snapshot.players[2].resources || {}) },
        powerCooldown: Number(snapshot.players[2].powerCooldown) || 0,
        meleeBoostActive: Boolean(snapshot.players[2].meleeBoostActive),
        costDiscountActive: Boolean(snapshot.players[2].costDiscountActive),
        houseVariantSeq: Number(snapshot.players[2].houseVariantSeq) || 0,
        overCapGrace: Boolean(snapshot.players[2].overCapGrace),
        mustSacrifice: Boolean(snapshot.players[2].mustSacrifice),
        marketPressure: {
          sellMeat: 0,
          sellWood: 0,
          buyMeat: 0,
          buyWood: 0,
          ...(snapshot.players[2].marketPressure || {})
        },
        research: cloneResearchState(snapshot.players[2].research)
      }
    },
    stats: {
      1: {
        ...createEmptyTeamStats(),
        ...(rawStats[1] || {}),
        harvested: { meat: 0, wood: 0, coin: 0, ...((rawStats[1] && rawStats[1].harvested) || {}) }
      },
      2: {
        ...createEmptyTeamStats(),
        ...(rawStats[2] || {}),
        harvested: { meat: 0, wood: 0, coin: 0, ...((rawStats[2] && rawStats[2].harvested) || {}) }
      },
      timeline: Array.isArray(rawStats.timeline)
        ? rawStats.timeline.map(entry => ({
            ...entry,
            events: Array.isArray(entry.events) ? entry.events.map(ev => ({ ...ev })) : []
          }))
        : []
    },
    buildings: snapshot.buildings.map(b => ({ ...b })),
    units: snapshot.units.map(u => ({
      ...u,
      harvesting:
        typeof u.harvesting === 'boolean'
          ? u.harvesting
          : Boolean(
              u.type === 'villager' &&
                !snapshot.buildings.some(b => b.x === u.x && b.y === u.y) &&
                TERRAIN_TYPES[snapshot.grid[u.y]?.[u.x]]?.resource
            ),
      facing: u.team === 1 ? 1 : -1,
      cargo: Array.isArray(u.cargo)
        ? u.cargo.map(c => ({ ...c, facing: (c.team || u.team) === 1 ? 1 : -1 }))
        : []
    })),
    turnEvents: []
  };

  if (hydrated.stats.timeline.length === 0) {
    recordTimelineSnapshot(hydrated);
  }
  return hydrated;
}

