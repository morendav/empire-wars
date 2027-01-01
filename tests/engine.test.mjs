import test from 'node:test';
import assert from 'node:assert/strict';
import {
  createGameState,
  getUnitAt,
  getBuildingAt,
  computeVisibility,
  canUnitBoardTransport,
  getReachableTiles,
  moveUnit,
  undoUnitMove,
  canAddUnitToRegiment,
  planRegimentMarch,
  getRegimentReachableTiles,
  executeRegimentMarch,
  undoRegimentMarch,
  unloadWagon,
  findBestMoveAndAttackApproach,
  pickAutoTowerTarget,
  autoFireTeamGuardTowers,
  executeCombat,
  previewCombat,
  getVillagerHarvestOption,
  startVillagerHarvest,
  getProjectedIncome,
  startVillagerBuild,
  getBuildingRepairCost,
  getRepairableBuildingForVillager,
  startVillagerRepair,
  getUnitTurnHealInfo,
  canPlaceWallAt,
  placeWall,
  getWallBlueprintBuildDays,
  isValidWallBlueprintTile,
  isWallBlueprintConnectedToVillager,
  resolveWallBuilderStepBackTile,
  getValidNextWallBlueprintTiles,
  canVillagerStartWallBuilder,
  startVillagerWallBlueprint,
  flipWallOrientation,
  getGateConversionInfo,
  convertWallToGate,
  convertGateToWall,
  getGateOrientation,
  demolishBuilding,
  spawnUnit,
  getMarketRates,
  executeMarketTrade,
  activateCommanderPower,
  describeUnitActivity,
  getUnitMatchupModifier,
  serializeGameState,
  deserializeGameState,
  getBuildableByVillager,
  getPopulationCap,
  countTeamPopulation,
  getPopulationStatus,
  getPopulationRoster,
  isMandatorySacrificeActive,
  canEndTurn,
  sacrificeUnit,
  restartGameState,
  waitUnit,
  getStandingAttackRange,
  getEnemyThreatRange,
  computeTeamArmyValue,
  getRequiredTownsForDonkey,
  computeDonkeyRouteReward,
  getDonkeySpawnStatus,
  startDonkeySpawn,
  getTileCharges,
  getBabyTurnsLeft,
  countNatureCategoryTiles,
  getProliferationConfig,
  advanceNatureCycleOnNewDay,
  hasTech,
  getTeamMilitaryArmorTier,
  isUnitUnlockedForTeam,
  isBuildingUnlockedForTeam,
  getEffectiveUnitStats,
  getEffectiveBuildingStats,
  getEffectiveUnitCost,
  getEffectiveBuildingCost,
  getDeepVeinCharges,
  getGrandAcademyStatus,
  canResearchTech,
  startResearch,
  endTurn
} from '../src/engine.js';
import {
  BUILDING_TYPES,
  UNIT_TYPES,
  TERRAIN_TYPES,
  MAX_RESOURCE_CHARGES,
  NATURE_SPAWN_CHANCE,
  NATURE_CARRYING_CAPACITY_MULT,
  PROLIFERATION_RATES,
  PROLIFERATION_RATE_ORDER,
  RESEARCH_TREE,
  WALL_TILES_PER_DAY,
  getNextScrollCadenceDays,
  getTerrainSpriteFilename,
  getUnitSpriteFilename
} from '../src/constants.js';
import { runAiTurn } from '../src/ai.js';
import {
  COMBAT_SFX_CATEGORIES,
  TERRAIN_MARCH_SFX_CATEGORIES,
  getTerrainMarchSfxCategory,
  getCombatSfxFilename
} from '../src/audio.js';
import {
  mapTerrainToBackdrop,
  getBattleBodyCount,
  resolveTapSkipAction,
  computeBattleTimeline,
  BattleTheater
} from '../src/battleTheater.js';

test('CRIT-003 & CRIT-008: Starting state, 16x16 grid, orthogonal movement & Siege restrictions', () => {
  const s = createGameState({ playerFaction: 'egyptians', aiFaction: 'greeks', seed: 42 });
  assert.equal(s.size, 16);
  assert.deepEqual(s.players[1].resources, { meat: 4, wood: 4, coin: 4 });
  assert.equal(s.buildings.filter(b => b.team === 1 && b.type === 'hq').length, 1);
  assert.equal(s.units.filter(u => u.team === 1 && u.type === 'villager').length, 2);

  // Place a Catapult next to Forest, Water, and Mountain and verify Siege cannot enter any of them
  s.grid[8][8] = 'prairie';
  s.grid[8][9] = 'forest';
  s.grid[7][8] = 'water';
  s.grid[9][8] = 'mountain';
  s.grid[8][7] = 'prairie';
  const cat = { id: 900, x: 8, y: 8, team: 1, faction: 'egyptians', type: 'catapult', hp: 10, maxHp: 10, moved: false, acted: false, cargo: [] };
  s.units.push(cat);

  const reach = getReachableTiles(s, 900);
  assert.equal(reach.stoppable.has('9,8'), false);
  assert.equal(reach.stoppable.has('8,7'), false);
  assert.equal(reach.stoppable.has('8,9'), false);
  assert.equal(reach.stoppable.has('7,8'), true);
  // Diagonal (7,7) from (8,8) costs 2 orthogonal steps, not 1 diagonal step
  assert.equal(reach.dist.get('7,7'), 2);
});

test('CRIT-002 & CRIT-003: Non-exhaustible +1 harvesting & 1-turn building construction freeing Villager', () => {
  const s = createGameState({ seed: 7 });
  const [v1, v2] = s.units.filter(u => u.team === 1);
  s.grid[10][2] = 'forest';
  s.grid[10][3] = 'mountain';
  s.grid[10][4] = 'food';
  v1.x = 2; v1.y = 10;
  assert.equal(startVillagerHarvest(s, v1.id).ok, true);

  // V2 builds a Barracks on Prairie (3, 12)
  s.grid[12][3] = 'prairie';
  v2.x = 3; v2.y = 12;
  const bRes = startVillagerBuild(s, v2.id, 'barracks');
  assert.equal(bRes.ok, true);
  assert.equal(bRes.building.underConstruction, true);
  assert.equal(v2.acted, true);

  // Cycle P1 -> P2 -> P1 (1 full round)
  endTurn(s); // AI turn start
  endTurn(s); // P1 Day 2 start

  // Barracks finished & v2 is freed!
  const built = getBuildingAt(s, 3, 12);
  assert.equal(built.underConstruction, false);
  assert.equal(built.hp, 15);
  assert.equal(v2.acted, false);
  // v1 harvested +1 Wood on Forest without depleting Forest
  assert.equal(s.players[1].resources.wood, 4 - 3 + 1);
  assert.equal(s.grid[10][2], 'forest');

  // Harvest Gold & Food on subsequent turns
  v1.x = 3; v1.y = 10;
  v2.x = 4; v2.y = 10;
  assert.equal(startVillagerHarvest(s, v1.id).ok, true);
  assert.equal(startVillagerHarvest(s, v2.id).ok, true);
  const prevCoin = s.players[1].resources.coin;
  const prevMeat = s.players[1].resources.meat;
  endTurn(s);
  endTurn(s);
  assert.equal(s.players[1].resources.coin, prevCoin + 1);
  assert.equal(s.players[1].resources.meat, prevMeat + 1);
});

test('CRIT-005, CRIT-014 & DEC-017: Non-traversable Walls, Forest-to-Prairie clearing, Water/Mountain block, orientation flip & Self-Demolition', () => {
  const s = createGameState({ fogOfWar: false, seed: 11 });
  s.players[1].resources = { meat: 10, wood: 10, coin: 10 };
  s.grid[6][6] = 'prairie';
  s.grid[6][7] = 'forest';
  s.grid[6][8] = 'water';
  s.grid[5][6] = 'mountain';

  // Walls CANNOT be placed on Water or Mountain, even when adjacent to an existing Wall
  assert.equal(canPlaceWallAt(s, 1, 8, 6), false);
  assert.equal(canPlaceWallAt(s, 1, 6, 5), false);

  // Can place standalone Wall on Prairie AND directly on Forest
  const w1 = placeWall(s, 1, 6, 6);
  assert.equal(w1.ok, true);
  assert.equal(canPlaceWallAt(s, 1, 8, 6), false); // Still blocked on Water
  assert.equal(canPlaceWallAt(s, 1, 6, 5), false); // Still blocked on Mountain

  // Building a Wall over Forest (7,6) permanently converts Forest into Prairie!
  assert.equal(canPlaceWallAt(s, 1, 7, 6), true);
  const w2 = placeWall(s, 1, 7, 6);
  assert.equal(w2.ok, true);
  assert.equal(w2.clearedForest, true);
  assert.equal(s.grid[6][7], 'prairie');

  // Friendly AND enemy units are completely blocked from traversing Walls (DEC-015)
  const sp = { id: 910, x: 6, y: 7, team: 1, faction: 'egyptians', type: 'spearman', hp: 10, maxHp: 10, moved: false, acted: false, cargo: [] };
  s.units.push(sp);
  const reach = getReachableTiles(s, 910);
  assert.equal(reach.stoppable.has('6,6'), false);
  assert.equal(reach.stoppable.has('7,6'), false);

  // Flip Wall orientation freely
  const flip = flipWallOrientation(s, 1, 6, 6);
  assert.equal(flip.ok, true);
  assert.equal(flip.shapeIndex, 1);

  // Demolish own Wall restores traversal (and cleared Forest stays Prairie); HQ cannot be demolished
  const hq = s.buildings.find(b => b.team === 1 && b.type === 'hq');
  assert.equal(demolishBuilding(s, 1, hq.x, hq.y).ok, false);
  assert.equal(demolishBuilding(s, 1, 7, 6).ok, true);
  assert.equal(getBuildingAt(s, 7, 6), null);
  assert.equal(s.grid[6][7], 'prairie');
  assert.equal(demolishBuilding(s, 1, 6, 6).ok, true);
  assert.equal(getReachableTiles(s, 910).stoppable.has('6,6'), true);
});

test('CRIT-006: Wagon loads and unloads up to 2 Soldiers and rejects non-Soldiers', () => {
  const s = createGameState({ fogOfWar: false, seed: 19 });
  for (let x = 5; x <= 9; x++) s.grid[8][x] = 'prairie';
  const wagon = { id: 801, x: 7, y: 8, team: 1, faction: 'egyptians', type: 'wagon', hp: 10, maxHp: 10, moved: false, acted: false, cargo: [] };
  const k1 = { id: 802, x: 6, y: 8, team: 1, faction: 'egyptians', type: 'knight', hp: 10, maxHp: 10, moved: false, acted: false, cargo: [] };
  const a1 = { id: 803, x: 8, y: 8, team: 1, faction: 'egyptians', type: 'archer', hp: 10, maxHp: 10, moved: false, acted: false, cargo: [] };
  const cav = { id: 804, x: 5, y: 8, team: 1, faction: 'egyptians', type: 'cavalry', hp: 10, maxHp: 10, moved: false, acted: false, cargo: [] };
  s.units.push(wagon, k1, a1, cav);

  // Cavalry (Stable class) cannot load into Wagon
  assert.equal(getReachableTiles(s, 804).stoppable.has('7,8'), false);
  // Knight & Archer (Soldier class) load into Wagon
  assert.equal(moveUnit(s, 802, 7, 8).loadedIntoWagon, 801);
  assert.equal(moveUnit(s, 803, 7, 8).loadedIntoWagon, 801);
  assert.equal(wagon.cargo.length, 2);

  // Wagon moves fast (5 tiles) and unloads Knight
  moveUnit(s, 801, 9, 8);
  const un = unloadWagon(s, 801, 0, 8, 8);
  assert.equal(un.ok, true);
  assert.equal(un.unit.type, 'knight');
  assert.equal(un.unit.acted, true);
});

test('CRIT-007, CRIT-009 & CRIT-015: Ranged Move-or-Fire, Melee counterattack, Siege 3x vs Wall/Tower & Guard Tower vs Siege', () => {
  const s = createGameState({ fogOfWar: false, seed: 23 });
  s.grid[5][5] = 'prairie';
  s.grid[5][6] = 'prairie';
  s.grid[5][8] = 'prairie';

  const archer = { id: 701, x: 5, y: 5, team: 1, faction: 'egyptians', type: 'archer', hp: 10, maxHp: 10, moved: false, acted: false, cargo: [] };
  const enemySp = { id: 702, x: 8, y: 5, team: 2, faction: 'greeks', type: 'spearman', hp: 10, maxHp: 10, moved: false, acted: false, cargo: [] };
  s.units.push(archer, enemySp);

  // Ranged fires at range 3 with ZERO counterattack & returns decoupled CombatResult payload
  const shot = executeCombat(s, 701, 8, 5, false);
  assert.equal(shot.ok, true);
  assert.equal(shot.combatResult.projectileType, 'arrow');
  assert.equal(shot.combatResult.counterDamage, 0);
  assert.ok(shot.combatResult.damage >= 5);

  // Next turn: moving Archer ends its action (Move OR Fire)
  archer.moved = false; archer.acted = false;
  moveUnit(s, 701, 6, 5);
  assert.equal(archer.acted, true);

  // Catapult 1-shots 10 HP Enemy Wall (3x multiplier)
  const cat = { id: 703, x: 5, y: 7, team: 1, faction: 'egyptians', type: 'catapult', hp: 10, maxHp: 10, moved: false, acted: false, cargo: [] };
  const eWall = { id: 704, x: 8, y: 7, team: 2, faction: 'greeks', type: 'wall', hp: 10, maxHp: 10, acted: false, underConstruction: false };
  const pTower = { id: 705, x: 5, y: 9, team: 1, faction: 'egyptians', type: 'tower', hp: 15, maxHp: 15, acted: false, underConstruction: false };
  const eRam = { id: 706, x: 6, y: 9, team: 2, faction: 'greeks', type: 'ram', hp: 10, maxHp: 10, moved: false, acted: false, cargo: [] };
  s.units.push(cat, eRam);
  s.buildings.push(eWall, pTower);

  const siegeHit = executeCombat(s, 703, 8, 7, false);
  assert.equal(siegeHit.ok, true);
  assert.equal(siegeHit.combatResult.defenderDestroyed, true);

  // Guard tower deals heavy damage to Spearman (>= 6) but low scratch damage to Siege Ram (<= 2)
  const vsInf = previewCombat(s, 705, 8, 5, true); // out of range preview check -> put Spearman at (7,9)
  enemySp.x = 7; enemySp.y = 9; enemySp.hp = 10;
  const towerVsInf = previewCombat(s, 705, 7, 9, true);
  const towerVsRam = previewCombat(s, 705, 6, 9, true);
  assert.ok(towerVsInf.damage >= 6);
  assert.ok(towerVsRam.damage <= 2);
});

test('CRIT-007 & CRIT-009: Forest stealth & Scout 2-tile detection', () => {
  const s = createGameState({ fogOfWar: true, seed: 31 });
  s.grid[8][8] = 'forest';
  s.grid[8][6] = 'prairie';
  const hiddenEnemy = { id: 601, x: 8, y: 8, team: 2, faction: 'vikings', type: 'spearman', hp: 10, maxHp: 10, moved: false, acted: false, cargo: [] };
  const pSpearman = { id: 602, x: 6, y: 8, team: 1, faction: 'egyptians', type: 'spearman', hp: 10, maxHp: 10, moved: false, acted: false, cargo: [] };
  s.units.push(hiddenEnemy, pSpearman);

  // Distance 2: Spearman sees tile (8,8) (vision 3), but CANNOT see enemy hidden in Forest!
  let vis = computeVisibility(s, 1);
  assert.equal(vis.visibleTiles.has('8,8'), true);
  assert.equal(vis.visibleUnits.has(601), false);

  // Replace Spearman at distance 2 with Scout -> Scout spots Forest stealth within 2 tiles!
  pSpearman.type = 'scout';
  vis = computeVisibility(s, 1);
  assert.equal(vis.visibleUnits.has(601), true);
});

test('CRIT-011 & CRIT-012: Scarcity Market & all 3 Faction 7-Turn Commander Powers', () => {
  // 1. Greeks half-off rounded up
  const sg = createGameState({ playerFaction: 'greeks', fogOfWar: false, seed: 5 });
  activateCommanderPower(sg, 1);
  assert.equal(sg.players[1].powerCooldown, 7);
  assert.equal(sg.players[1].costDiscountActive, true);
  // Villager normally costs 2 Meat, 1 Coin -> ceil(2/2)=1 Meat, ceil(1/2)=1 Coin
  const hq = sg.buildings.find(b => b.team === 1 && b.type === 'hq');
  const sp = spawnUnit(sg, 1, hq.x, hq.y, 'villager');
  assert.equal(sp.ok, true);
  assert.deepEqual(sp.cost, { meat: 1, coin: 1 });

  // 2. Egyptians full unit action reset
  const se = createGameState({ playerFaction: 'egyptians', seed: 5 });
  const v = se.units.find(u => u.team === 1);
  v.acted = true; v.moved = true;
  activateCommanderPower(se, 1);
  assert.equal(v.acted, false);
  assert.equal(activateCommanderPower(se, 1).ok, false); // On 7-turn cooldown!

  // 3. Vikings 1.5x melee damage boost
  const sv = createGameState({ playerFaction: 'vikings', fogOfWar: false, seed: 5 });
  sv.grid[5][5] = 'prairie'; sv.grid[5][6] = 'prairie';
  sv.units.push(
    { id: 501, x: 5, y: 5, team: 1, faction: 'vikings', type: 'knight', hp: 10, maxHp: 10, moved: false, acted: false, cargo: [] },
    { id: 502, x: 6, y: 5, team: 2, faction: 'greeks', type: 'spearman', hp: 10, maxHp: 10, moved: false, acted: false, cargo: [] }
  );
  const baseDmg = previewCombat(sv, 501, 6, 5, false).damage;
  activateCommanderPower(sv, 1);
  const boostDmg = previewCombat(sv, 501, 6, 5, false).damage;
  assert.ok(boostDmg > baseDmg);

  // 4. Scarcity market shifts rate upward when stockpiled / spammed
  sv.players[1].resources = { meat: 12, wood: 4, coin: 2 };
  const r0 = getMarketRates(sv, 1).sell_meat.giveAmt;
  assert.ok(r0 >= 3);
  executeMarketTrade(sv, 1, 'sell_meat');
  executeMarketTrade(sv, 1, 'sell_meat');
  assert.ok(getMarketRates(sv, 1).sell_meat.giveAmt >= r0);
});

test('CRIT-001 & CRIT-013: AI multi-turn simulation & win conditions (unit elimination ignores buildings)', () => {
  const s = createGameState({ playerFaction: 'vikings', aiFaction: 'egyptians', seed: 99 });
  for (let turn = 0; turn < 6; turn++) {
    endTurn(s); // AI turn
    const evs = runAiTurn(s);
    assert.ok(Array.isArray(evs));
    endTurn(s); // Player turn
  }
  assert.equal(s.day, 7);

  // Eliminating all AI units triggers immediate victory even if AI still has Walls/Buildings
  s.buildings.push({ id: 999, x: 10, y: 10, team: 2, faction: 'egyptians', type: 'wall', hp: 10, maxHp: 10 });
  s.units = s.units.filter(u => u.team !== 2);
  endTurn(s);
  assert.equal(s.winner, 1);
});

test('DEC-016: Configurable Map Sizes (16x16, 20x20, 24x24) & describeUnitActivity live work descriptions', () => {
  const sSmall = createGameState({ mapSize: 'small', seed: 101 });
  const sMed = createGameState({ mapSize: 'medium', seed: 101 });
  const sLarge = createGameState({ mapSize: 'large', seed: 101 });

  assert.equal(sSmall.size, 16);
  assert.equal(sMed.size, 20);
  assert.equal(sLarge.size, 24);
  assert.equal(sLarge.grid.length, 24);
  assert.equal(sLarge.grid[0].length, 24);

  // Rotational symmetry holds on 24x24 Large map
  for (let y = 0; y < 24; y++) {
    for (let x = 0; x < 24; x++) {
      assert.equal(sLarge.grid[y][x], sLarge.grid[23 - y][23 - x]);
    }
  }

  const villager = sLarge.units.find(u => u.team === 1 && u.type === 'villager');
  sLarge.grid[villager.y][villager.x] = 'mountain';
  let act = describeUnitActivity(sLarge, villager);
  assert.equal(act.title, 'Standing on Gold Mountain (Idle)');
  assert.equal(act.mapBadge, null);

  villager.harvesting = true;
  act = describeUnitActivity(sLarge, villager);
  assert.equal(act.title, 'Mining Gold Mountain');
  assert.equal(act.mapBadge, '🪙');

  sLarge.grid[villager.y][villager.x] = 'forest';
  act = describeUnitActivity(sLarge, villager);
  assert.equal(act.title, 'Chopping Forest');
  assert.equal(act.mapBadge, '🪵');

  sLarge.grid[villager.y][villager.x] = 'food';
  act = describeUnitActivity(sLarge, villager);
  assert.equal(act.title, 'Harvesting Orchard & Grain');
  assert.equal(act.mapBadge, '🥩');

  sLarge.grid[villager.y][villager.x] = 'prairie';
  startVillagerBuild(sLarge, villager.id, 'barracks');
  assert.equal(villager.harvesting, false);
  act = describeUnitActivity(sLarge, villager);
  assert.equal(act.title, 'Constructing Barracks');
  assert.equal(act.mapBadge, '🔨');
});

test('DEC-017: Low, Medium & High Map Density non-prairie tile caps scale cleanly with map size', () => {
  const countFeatures = grid =>
    grid.reduce((acc, row) => acc + row.filter(cell => cell !== 'prairie').length, 0);

  for (const [sizeKey, n] of [['small', 16], ['medium', 20], ['large', 24]]) {
    const low = createGameState({ mapSize: sizeKey, mapDensity: 'low', seed: 77 });
    const med = createGameState({ mapSize: sizeKey, mapDensity: 'medium', seed: 77 });
    const high = createGameState({ mapSize: sizeKey, mapDensity: 'high', seed: 77 });

    const cLow = countFeatures(low.grid);
    const cMed = countFeatures(med.grid);
    const cHigh = countFeatures(high.grid);

    assert.ok(cLow < cMed, `${sizeKey}: expected Low (${cLow}) < Medium (${cMed})`);
    assert.ok(cMed < cHigh, `${sizeKey}: expected Medium (${cMed}) < High (${cHigh})`);
    assert.ok(cLow <= Math.round(n * n * 0.14), `${sizeKey}: Low exceeds 14% cap`);
    assert.ok(cMed <= Math.round(n * n * 0.24), `${sizeKey}: Medium exceeds 24% cap`);
    assert.ok(cHigh <= Math.round(n * n * 0.36), `${sizeKey}: High exceeds 36% cap`);
  }
});

test('DEC-018 & CRIT-016: Option B Counter Wheel (COMBAT_MATCHUPS) & Save/Load state serialization round-trip', () => {
  const s = createGameState({ playerFaction: 'egyptians', aiFaction: 'vikings', fogOfWar: false, seed: 88 });
  for (let y = 5; y <= 9; y++) {
    for (let x = 5; x <= 10; x++) s.grid[y][x] = 'prairie';
  }

  // Verify declarative matchup modifiers
  assert.deepEqual(getUnitMatchupModifier('spearman', 'cavalry'), { mult: 1.5, ignoreArmorRatio: 0 });
  assert.deepEqual(getUnitMatchupModifier('cavalry', 'archer'), { mult: 1.4, ignoreArmorRatio: 0 });
  assert.deepEqual(getUnitMatchupModifier('cavalry', 'catapult'), { mult: 1.4, ignoreArmorRatio: 0 });
  assert.deepEqual(getUnitMatchupModifier('archer', 'spearman'), { mult: 1.4, ignoreArmorRatio: 0 });
  assert.deepEqual(getUnitMatchupModifier('archer', 'knight'), { mult: 1.25, ignoreArmorRatio: 0.5 });

  const spearman = { id: 951, x: 5, y: 5, team: 1, faction: 'egyptians', type: 'spearman', hp: 10, maxHp: 10, moved: false, acted: false, cargo: [] };
  const eCavalry = { id: 952, x: 6, y: 5, team: 2, faction: 'vikings', type: 'cavalry', hp: 10, maxHp: 10, moved: false, acted: false, cargo: [] };
  const cavalry  = { id: 953, x: 5, y: 6, team: 1, faction: 'egyptians', type: 'cavalry', hp: 10, maxHp: 10, moved: false, acted: false, cargo: [] };
  const eArcher  = { id: 954, x: 6, y: 6, team: 2, faction: 'vikings', type: 'archer', hp: 10, maxHp: 10, moved: false, acted: false, cargo: [] };
  const archer   = { id: 955, x: 5, y: 7, team: 1, faction: 'egyptians', type: 'archer', hp: 10, maxHp: 10, moved: false, acted: false, cargo: [] };
  const eSpear   = { id: 956, x: 7, y: 7, team: 2, faction: 'vikings', type: 'spearman', hp: 10, maxHp: 10, moved: false, acted: false, cargo: [] };
  const eKnight  = { id: 957, x: 8, y: 7, team: 2, faction: 'vikings', type: 'knight', hp: 10, maxHp: 10, moved: false, acted: false, cargo: [] };
  s.units.push(spearman, eCavalry, cavalry, eArcher, archer, eSpear, eKnight);

  // 1. Spearman 1.5x vs Cavalry deals >= 6 HP (more than against unbonused armor-3 target)
  const spVsCav = previewCombat(s, 951, 6, 5, false);
  assert.ok(spVsCav.damage >= 6, `Spearman vs Cavalry expected >= 6 dmg, got ${spVsCav.damage}`);

  // 2. Cavalry 1.4x vs Archer deals >= 9 HP with 0 counterattack
  const cavVsArch = previewCombat(s, 953, 6, 6, false);
  assert.ok(cavVsArch.damage >= 9, `Cavalry vs Archer expected >= 9 dmg, got ${cavVsArch.damage}`);
  assert.equal(cavVsArch.counterDamage, 0);

  // 3. Archer 1.4x vs Spearman deals >= 8 HP; Archer 1.25x + 50% armor-pierce vs Knight deals >= 6 HP
  const archVsSpear = previewCombat(s, 955, 7, 7, false);
  const archVsKnight = previewCombat(s, 955, 8, 7, false);
  assert.ok(archVsSpear.damage >= 8, `Archer vs Spearman expected >= 8 dmg, got ${archVsSpear.damage}`);
  assert.ok(archVsKnight.damage >= 6, `Archer vs Knight expected >= 6 dmg, got ${archVsKnight.damage}`);

  // 4. Serialize & Deserialize round-trip preserves full campaign state independently
  s.day = 5;
  s.players[1].resources = { meat: 9, wood: 7, coin: 11 };
  const wagon = {
    id: 958,
    x: 5,
    y: 8,
    team: 1,
    faction: 'egyptians',
    type: 'wagon',
    hp: 8,
    maxHp: 10,
    moved: false,
    acted: false,
    cargo: [{ id: 959, type: 'knight', hp: 9, maxHp: 10, team: 1, faction: 'egyptians' }]
  };
  s.units.push(wagon);

  const jsonStr = JSON.stringify(serializeGameState(s));
  const restored = deserializeGameState(JSON.parse(jsonStr));
  assert.ok(restored);
  assert.equal(restored.day, 5);
  assert.deepEqual(restored.players[1].resources, { meat: 9, wood: 7, coin: 11 });
  const restoredWagon = restored.units.find(u => u.id === 958);
  assert.equal(restoredWagon.cargo.length, 1);
  assert.equal(restoredWagon.cargo[0].type, 'knight');

  // Mutating live state does not mutate serialized snapshot
  s.day = 99;
  assert.equal(restored.day, 5);
  assert.equal(deserializeGameState(null), null);
});

test('DEC-019: Straight-only Horizontal/Vertical Wall-to-Gate conversion, Corner/T/Cross rejection & Friendly Gate Traversal', () => {
  const s = createGameState({ fogOfWar: false, seed: 44 });
  s.players[1].resources = { meat: 20, wood: 30, coin: 30 };
  for (let y = 4; y <= 10; y++) {
    for (let x = 4; x <= 10; x++) s.grid[y][x] = 'prairie';
  }

  // Build an L + Cross wall structure:
  // Horizontal segment: (5,6), (6,6), (7,6), (8,6)
  // Vertical segment crossing at (7,6) and turning at corner (5,6): (5,7), (7,5), (7,7), (7,8)
  for (const [wx, wy] of [[5, 6], [6, 6], [7, 6], [8, 6], [5, 7], [7, 5], [7, 7], [7, 8]]) {
    assert.equal(placeWall(s, 1, wx, wy).ok, true);
  }

  // 1. Corner (5,6) [E+S] CANNOT become a Gate!
  assert.equal(getGateConversionInfo(s, 5, 6, 1).canConvert, false);
  assert.equal(convertWallToGate(s, 1, 5, 6).ok, false);

  // 2. 4-Way Cross (7,6) [N+E+S+W] CANNOT become a Gate!
  assert.equal(getGateConversionInfo(s, 7, 6, 1).canConvert, false);
  assert.equal(convertWallToGate(s, 1, 7, 6).ok, false);

  // 3. T-Junction: add (6,7) -> now (5,7) has N(5,6)+E(6,7) [Corner] and (7,7) has N(7,6)+S(7,8)+W(6,7) [T-Junction]
  assert.equal(placeWall(s, 1, 6, 7).ok, true);
  assert.equal(getGateConversionInfo(s, 7, 7, 1).canConvert, false);
  assert.equal(convertWallToGate(s, 1, 7, 7).ok, false);

  // 4. Straight Horizontal Wall (6,6) [W(5,6)+E(7,6) ONLY — clean (6,7) first so (6,6) has no South neighbor!]
  demolishBuilding(s, 1, 6, 7);
  const hInfo = getGateConversionInfo(s, 6, 6, 1);
  assert.equal(hInfo.canConvert, true);
  assert.equal(hInfo.orientation, 'horizontal');
  const hGate = convertWallToGate(s, 1, 6, 6);
  assert.equal(hGate.ok, true);
  assert.equal(hGate.building.type, 'gate');
  assert.equal(getGateOrientation(s, hGate.building), 'horizontal');

  // 5. Straight Vertical Wall (7,7) [N(7,6)+S(7,8) ONLY] CAN become a Vertical Gate!
  const vInfo = getGateConversionInfo(s, 7, 7, 1);
  assert.equal(vInfo.canConvert, true);
  assert.equal(vInfo.orientation, 'vertical');
  const vGate = convertWallToGate(s, 1, 7, 7);
  assert.equal(vGate.ok, true);
  assert.equal(getGateOrientation(s, vGate.building), 'vertical');

  // 6. Friendly unit CAN walk onto and through the Horizontal Gate (6,6), while solid Wall (8,6) remains blocked!
  const friendlySp = { id: 971, x: 6, y: 5, team: 1, faction: 'egyptians', type: 'spearman', hp: 10, maxHp: 10, moved: false, acted: false, cargo: [] };
  const enemySp    = { id: 972, x: 6, y: 7, team: 2, faction: 'greeks',    type: 'spearman', hp: 10, maxHp: 10, moved: false, acted: false, cargo: [] };
  s.units.push(friendlySp, enemySp);

  const friendlyReach = getReachableTiles(s, 971);
  assert.equal(friendlyReach.stoppable.has('6,6'), true);  // Friendly Gate is traversable & stoppable!
  assert.equal(friendlyReach.stoppable.has('8,6'), false); // Regular Wall remains untraversable!

  // Move friendly Spearman into the Gate (6,6) -> activity reads "Holding Open Wall Gate", and cannot seal Gate while occupied!
  assert.equal(moveUnit(s, 971, 6, 6).ok, true);
  assert.equal(describeUnitActivity(s, friendlySp).title, 'Holding Open Wall Gate');
  assert.equal(convertGateToWall(s, 1, 6, 6).ok, false);

  // Enemy unit CANNOT walk through Player 1's Gate!
  s.activeTeam = 2;
  s.units = s.units.filter(u => u.id !== 971); // even when unoccupied, enemy cannot enter enemy Gate!
  const enemyReach = getReachableTiles(s, 972);
  assert.equal(enemyReach.stoppable.has('6,6'), false);

  // Back on Player 1's turn, unoccupied Gate can seal back into a solid Wall!
  s.activeTeam = 1;
  assert.equal(convertGateToWall(s, 1, 6, 6).ok, true);
  assert.equal(getBuildingAt(s, 6, 6).type, 'wall');
});

test('DEC-020 & CRIT-017: Population Cap (HQ +5 / Town +3 / House +5), Plains-only alternating Houses, 1-Turn Grace Flag & Unit Sacrificing', () => {
  const s = createGameState({ fogOfWar: false, seed: 55 });
  s.players[1].resources = { meat: 40, wood: 40, coin: 40 };
  for (let y = 5; y <= 11; y++) {
    for (let x = 5; x <= 11; x++) s.grid[y][x] = 'prairie';
  }

  // 1. Initial population ratio is 2 / 5 (1 HQ = +5, 2 starting Villagers)
  assert.equal(getPopulationCap(s, 1), 5);
  assert.deepEqual(
    { current: getPopulationStatus(s, 1).current, cap: getPopulationStatus(s, 1).cap },
    { current: 2, cap: 5 }
  );

  // 2. Houses are NOT buildable on Mountain, Water, or Town Site (Plains & nature tiles allowed per DEC-038)
  const v1 = s.units.filter(u => u.team === 1 && u.type === 'villager')[0];
  const v2 = s.units.filter(u => u.team === 1 && u.type === 'villager')[1];
  v1.x = 6; v1.y = 6;
  v2.x = 7; v2.y = 6;

  s.grid[6][6] = 'mountain';
  assert.equal(getBuildableByVillager(s, v1.id).includes('house'), false);
  assert.equal(startVillagerBuild(s, v1.id, 'house').ok, false);

  s.grid[6][6] = 'prairie';
  assert.equal(getBuildableByVillager(s, v1.id).includes('house'), true);

  // 3. Building 2 Houses alternates sprite variants 1 -> 2, and under-construction Houses grant +0 until completed next turn!
  const h1Res = startVillagerBuild(s, v1.id, 'house');
  const h2Res = startVillagerBuild(s, v2.id, 'house');
  assert.equal(h1Res.ok, true);
  assert.equal(h2Res.ok, true);
  assert.equal(h1Res.building.variant, 1);
  assert.equal(h2Res.building.variant, 2);
  assert.equal(getPopulationCap(s, 1), 5); // Still 5 while under construction!

  // Advance round (Player -> AI -> Player) so both Houses complete -> cap becomes 5 + 5 + 5 = 15!
  endTurn(s); // AI turn
  endTurn(s); // Back to Player turn (Day 2)
  assert.equal(getPopulationCap(s, 1), 15);

  // 3rd House alternates back to variant 1; completed Town adds +3 (-> 18 before 3rd house finishes)
  s.buildings.push({
    id: 1201,
    x: 9,
    y: 9,
    team: 1,
    faction: 'egyptians',
    type: 'town',
    hp: 15,
    maxHp: 15,
    acted: false,
    underConstruction: false,
    turnsLeft: 0
  });
  assert.equal(getPopulationCap(s, 1), 18);

  // 4. Spawning is blocked when currentPop >= popCap (including Wagon passengers!)
  s.buildings = s.buildings.filter(b => !(b.team === 1 && (b.type === 'house' || b.type === 'town')));
  assert.equal(getPopulationCap(s, 1), 5);
  // Add a Barracks and a Wagon holding 2 Knights -> 2 Villagers + 1 Wagon + 2 Knights aboard = 5 / 5!
  s.buildings.push({
    id: 1202,
    x: 8,
    y: 8,
    team: 1,
    faction: 'egyptians',
    type: 'barracks',
    hp: 15,
    maxHp: 15,
    acted: false,
    underConstruction: false,
    turnsLeft: 0
  });
  s.units.push({
    id: 1203,
    x: 8,
    y: 7,
    team: 1,
    faction: 'egyptians',
    type: 'wagon',
    hp: 10,
    maxHp: 10,
    moved: false,
    acted: false,
    cargo: [
      { id: 1204, type: 'knight', hp: 10, maxHp: 10, team: 1, faction: 'egyptians' },
      { id: 1205, type: 'spearman', hp: 10, maxHp: 10, team: 1, faction: 'egyptians' }
    ]
  });
  assert.equal(getPopulationStatus(s, 1).current, 5);
  assert.equal(getPopulationStatus(s, 1).atCap, true);
  assert.equal(spawnUnit(s, 1, 8, 8, 'spearman').ok, false); // Blocked by 5/5 Pop Cap!

  // 5. 1-Turn Over-Capacity Grace Lifecycle:
  // Suppose Player had a House (+5 -> cap 10) and 7 units, and AI destroys Player's House during AI's turn!
  const raidedHouse = {
    id: 1206,
    x: 10,
    y: 6,
    team: 1,
    faction: 'egyptians',
    type: 'house',
    variant: 1,
    hp: 12,
    maxHp: 12,
    acted: false,
    underConstruction: false,
    turnsLeft: 0
  };
  s.buildings.push(raidedHouse);
  s.units.push(
    { id: 1207, x: 9, y: 6, team: 1, faction: 'egyptians', type: 'spearman', hp: 10, maxHp: 10, moved: false, acted: false, cargo: [] },
    { id: 1208, x: 9, y: 7, team: 1, faction: 'egyptians', type: 'archer', hp: 10, maxHp: 10, moved: false, acted: false, cargo: [] }
  );
  assert.equal(getPopulationStatus(s, 1).current, 7);
  assert.equal(getPopulationStatus(s, 1).cap, 10);

  endTurn(s); // Enter AI turn
  // Enemy destroys raidedHouse on AI's turn -> Player drops to 7 / 5!
  s.buildings = s.buildings.filter(b => b.id !== 1206);
  endTurn(s); // Enter Player's Turn 1 of Over-Capacity (Grace Turn!)

  let pop = getPopulationStatus(s, 1);
  assert.equal(pop.current, 7);
  assert.equal(pop.cap, 5);
  assert.equal(pop.overCapGrace, true);
  assert.equal(pop.mustSacrifice, false);
  // During Grace Turn, Player CAN still move units and CAN end turn!
  assert.equal(canEndTurn(s, 1).ok, true);

  // Case A: Player does NOT build a House during their Grace Turn and ends turn ->
  // On their SECOND turn over capacity, Mandatory Start-of-Turn Sacrifice engages!
  endTurn(s); // AI turn
  endTurn(s); // Back to Player turn (Turn 2 over capacity!)
  pop = getPopulationStatus(s, 1);
  assert.equal(pop.mustSacrifice, true);
  assert.equal(isMandatorySacrificeActive(s, 1), true);
  assert.equal(canEndTurn(s, 1).ok, false);
  assert.equal(moveUnit(s, 1207, 9, 5).ok, false); // Non-sacrifice actions paused!

  // Exhausted unit CAN still be sacrificed (0 resource refund), and sacrificing 2 units unlocks the turn!
  const beforeMeat = s.players[1].resources.meat;
  const spUnit = s.units.find(u => u.id === 1207);
  spUnit.moved = true;
  spUnit.acted = true;

  assert.equal(sacrificeUnit(s, 1, 1207).ok, true);
  assert.equal(s.players[1].resources.meat, beforeMeat); // 0 refund!
  assert.equal(isMandatorySacrificeActive(s, 1), true);  // Still 6 / 5 (1 deficit left)

  assert.equal(sacrificeUnit(s, 1, 1208).ok, true);      // Now 5 / 5!
  assert.equal(isMandatorySacrificeActive(s, 1), false);
  assert.equal(getPopulationStatus(s, 1).overCapGrace, false);
  assert.equal(canEndTurn(s, 1).ok, true);

  // Case B: Verify that building a House during the 1-Turn Grace Period automatically clears the flag next turn!
  s.units.push(
    { id: 1209, x: 10, y: 7, team: 1, faction: 'egyptians', type: 'spearman', hp: 10, maxHp: 10, moved: false, acted: false, cargo: [] }
  );
  endTurn(s); // AI turn
  endTurn(s); // Player enters Grace Turn at 6 / 5!
  assert.equal(getPopulationStatus(s, 1).overCapGrace, true);
  assert.equal(getPopulationStatus(s, 1).mustSacrifice, false);

  v1.x = 6; v1.y = 8; v1.moved = false; v1.acted = false;
  s.grid[8][6] = 'prairie';
  assert.equal(startVillagerBuild(s, v1.id, 'house').ok, true);
  endTurn(s); // AI turn
  endTurn(s); // Player's new House completes FIRST (6 / 10) -> Grace flag clears with zero mandatory sacrifice!
  pop = getPopulationStatus(s, 1);
  assert.equal(pop.cap, 10);
  assert.equal(pop.overCapGrace, false);
  assert.equal(pop.mustSacrifice, false);
});

test('DEC-021: 3-variant Food diversity (Orchard, Deer, Bunnies) & 2:1 Gold Ore vs. Traversable Rocky Mountain ratio', () => {
  const s = createGameState({ mapSize: 'large', mapDensity: 'medium', fogOfWar: true, seed: 2026 });

  let foodOrchard = 0;
  let foodDeer = 0;
  let foodBunnies = 0;
  let oreMountains = 0;
  let plainMountains = 0;

  for (let y = 0; y < s.size; y++) {
    for (let x = 0; x < s.size; x++) {
      const cell = s.grid[y][x];
      if (cell === 'food') foodOrchard++;
      else if (cell === 'food_deer') foodDeer++;
      else if (cell === 'food_bunnies') foodBunnies++;
      else if (cell === 'mountain') oreMountains++;
      else if (cell === 'mountain_plain') plainMountains++;
    }
  }

  // 1. All 3 Food visuals spawn across the map
  assert.ok(foodOrchard > 0, 'Expected Orchard & Grain food tiles');
  assert.ok(foodDeer > 0, 'Expected Flock of Deer food tiles');
  assert.ok(foodBunnies > 0, 'Expected Flock of Bunnies food tiles');

  // 2. Guaranteed starter mountain adjacent to HQ [0, N - 3] is always mineable Gold Ore,
  //    and total mountains obey the 2 Gold Ore : 1 Traversable Rocky Mountain ratio!
  assert.equal(s.grid[s.size - 3][0], 'mountain');
  assert.ok(plainMountains > 0, 'Expected traversable non-mineable Rocky Mountains');
  const totalMountainPairs = (oreMountains + plainMountains) / 2;
  assert.equal(plainMountains / 2, Math.round(totalMountainPairs / 3));

  // 3. Flock of Deer & Flock of Bunnies yield non-exhaustible +1 Meat/turn with meat icon, while Rocky Mountain yields 0 Coin
  const testState = createGameState({ fogOfWar: true, seed: 12 });
  testState.units = [];
  testState.players[1].resources = { meat: 0, wood: 0, coin: 0 };

  testState.grid[6][6] = 'food_deer';
  testState.grid[6][7] = 'food_bunnies';
  testState.grid[6][8] = 'mountain_plain';

  const vDeer = { id: 1301, x: 6, y: 6, team: 1, faction: 'egyptians', type: 'villager', hp: 10, maxHp: 10, moved: false, acted: false, harvesting: true, cargo: [] };
  const vBun  = { id: 1302, x: 7, y: 6, team: 1, faction: 'egyptians', type: 'villager', hp: 10, maxHp: 10, moved: false, acted: false, harvesting: true, cargo: [] };
  const vRock = { id: 1303, x: 8, y: 6, team: 1, faction: 'egyptians', type: 'villager', hp: 10, maxHp: 10, moved: false, acted: false, harvesting: false, cargo: [] };
  const eDummy = { id: 1304, x: 2, y: 2, team: 2, faction: 'greeks', type: 'villager', hp: 10, maxHp: 10, moved: false, acted: false, cargo: [] };
  testState.units.push(vDeer, vBun, vRock, eDummy);

  assert.equal(describeUnitActivity(testState, vDeer).mapBadge, '🥩');
  assert.equal(describeUnitActivity(testState, vBun).mapBadge, '🥩');
  assert.equal(describeUnitActivity(testState, vRock).mapBadge, null);

  // Rocky Mountain at (x=8, y=6) grants +1 Vision bonus (Villager base vision 3 + 1 = 4 tiles -> sees (8, 10))
  const { visibleTiles } = computeVisibility(testState, 1);
  assert.equal(visibleTiles.has('8,10'), true);

  // Rocky Mountain at (x=8, y=6) blocks Siege traversal and Wall placement, but allows foot/mounted traversal
  testState.fogOfWar = false;
  assert.equal(canPlaceWallAt(testState, 1, 8, 6), false);
  testState.grid[6][9] = 'prairie';
  testState.grid[7][8] = 'prairie';
  const catapult = { id: 1305, x: 9, y: 6, team: 1, faction: 'egyptians', type: 'catapult', hp: 10, maxHp: 10, moved: false, acted: false, cargo: [] };
  const spearman = { id: 1306, x: 8, y: 7, team: 1, faction: 'egyptians', type: 'spearman', hp: 10, maxHp: 10, moved: false, acted: false, cargo: [] };
  testState.units = testState.units.filter(u => u.id !== 1303); // vacate (8,6) to test traversal onto Rocky Mountain
  testState.units.push(catapult, spearman);

  assert.equal(getReachableTiles(testState, 1305).stoppable.has('8,6'), false); // Siege blocked!
  assert.equal(getReachableTiles(testState, 1306).stoppable.has('8,6'), true);  // Foot unit can climb Rocky Mountain!

  // Put vRock back on (8,6) and run 2 full rounds to verify Deer + Bunnies add +2 Meat/turn non-exhaustibly and Rocky Mountain adds 0 Coin!
  testState.units = [vDeer, vBun, vRock, eDummy];
  endTurn(testState); // AI
  endTurn(testState); // Player turn 2
  assert.equal(testState.players[1].resources.meat, 2);
  assert.equal(testState.players[1].resources.coin, 0);

  endTurn(testState); // AI
  endTurn(testState); // Player turn 3 (non-exhaustible!)
  assert.equal(testState.players[1].resources.meat, 4);
  assert.equal(testState.players[1].resources.coin, 0);
});

test('DEC-022 & CRIT-018: restartGameState deterministically restores exact Day 1 seed, cleared forests, and factions across Save/Load', () => {
  const s = createGameState({
    playerFaction: 'vikings',
    aiFaction: 'egyptians',
    mapSize: 'medium',
    mapDensity: 'high',
    fogOfWar: false,
    seed: 7777
  });
  const day1GridSnapshot = s.grid.map(row => [...row]);

  // Clear a starter Forest tile with a Wall, spend resources, spawn a unit, and advance turns
  const forestY = s.size - 5;
  const forestX = 1;
  assert.equal(s.grid[forestY][forestX], 'forest');
  assert.equal(placeWall(s, 1, forestX, forestY).ok, true);
  assert.equal(s.grid[forestY][forestX], 'prairie');

  endTurn(s);
  endTurn(s);
  assert.equal(s.day, 2);

  // Round-trip through serialize/deserialize and then restart!
  const loaded = deserializeGameState(JSON.parse(JSON.stringify(serializeGameState(s))));
  const restarted = restartGameState(loaded);

  assert.equal(restarted.day, 1);
  assert.equal(restarted.activeTeam, 1);
  assert.equal(restarted.players[1].faction, 'vikings');
  assert.equal(restarted.players[2].faction, 'egyptians');
  assert.deepEqual(restarted.players[1].resources, { meat: 4, wood: 4, coin: 4 });
  assert.equal(restarted.buildings.length, 2); // Only the 2 starting HQs
  assert.equal(restarted.units.length, 4);     // Only the 4 starting Villagers
  assert.deepEqual(restarted.grid, day1GridSnapshot);
});

test('DEC-024 & CRIT-019: Enemy Threat Range Preview preserves ranged dead-zones, melee Move+1 reach, Guard Tower rings, and Fog safety', () => {
  const s = createGameState({ fogOfWar: true, mapSize: 'small', seed: 101 });
  for (let y = 0; y < s.size; y++) {
    for (let x = 0; x < s.size; x++) s.grid[y][x] = 'prairie';
  }

  // Fog-hidden enemy in far corner (14, 2) must return null when Player only has vision near bottom-left
  const farEnemy = s.units.find(u => u.team === 2);
  assert.equal(getEnemyThreatRange(s, 1, farEnemy.id, false), null);

  // Place a friendly Scout at (6, 8) (vision 5) so enemies at (8, 8) are clearly spotted!
  s.units.push({
    id: 3001,
    x: 6,
    y: 8,
    team: 1,
    faction: 'egyptians',
    type: 'scout',
    hp: 10,
    maxHp: 10,
    moved: false,
    acted: false,
    cargo: []
  });

  // 1. Enemy Archer at (8, 8): Move-or-Fire (Range 2..3 from (8,8), Dead-Zone at distance 1!)
  s.units.push({
    id: 3002,
    x: 8,
    y: 8,
    team: 2,
    faction: 'greeks',
    type: 'archer',
    hp: 10,
    maxHp: 10,
    moved: false,
    acted: false,
    cargo: []
  });
  const archerThreat = getEnemyThreatRange(s, 1, 3002, false);
  assert.ok(archerThreat);
  assert.equal(archerThreat.isRanged, true);
  // Distance 1 tiles are in deadZoneTiles and NOT in attackTiles
  assert.equal(archerThreat.deadZoneTiles.has('8,7'), true);
  assert.equal(archerThreat.attackTiles.has('8,7'), false);
  // Distance 2 and 3 tiles ARE in attackTiles
  assert.equal(archerThreat.attackTiles.has('8,6'), true);
  assert.equal(archerThreat.attackTiles.has('8,5'), true);
  // Distance 4 tile is NOT in Archer's Range 2-3 fire ring
  assert.equal(archerThreat.attackTiles.has('8,4'), false);
  // Move reach (Move 3 on prairie) includes '8,5' in moveTiles
  assert.equal(archerThreat.moveTiles.has('8,5'), true);

  // 2. Enemy Spearman at (9, 8): Melee Move 3 + Range 1 -> reaches distance 4 (e.g. (9, 4))!
  s.units.push({
    id: 3003,
    x: 9,
    y: 8,
    team: 2,
    faction: 'greeks',
    type: 'spearman',
    hp: 10,
    maxHp: 10,
    moved: false,
    acted: false,
    cargo: []
  });
  const spearThreat = getEnemyThreatRange(s, 1, 3003, false);
  assert.ok(spearThreat);
  assert.equal(spearThreat.isRanged, false);
  assert.equal(spearThreat.deadZoneTiles.size, 0);
  assert.equal(spearThreat.moveTiles.has('9,5'), true);
  assert.equal(spearThreat.attackTiles.has('9,4'), true); // Move 3 to (9,5) + Range 1 strike at (9,4)!

  // 3. Enemy Guard Tower at (10, 8): Static Range 1..3
  s.buildings.push({
    id: 3004,
    x: 10,
    y: 8,
    team: 2,
    faction: 'greeks',
    type: 'tower',
    hp: 15,
    maxHp: 15,
    acted: false,
    underConstruction: false,
    turnsLeft: 0
  });
  const towerThreat = getEnemyThreatRange(s, 1, 3004, true);
  assert.ok(towerThreat);
  assert.equal(towerThreat.moveTiles.size, 0);
  assert.equal(towerThreat.attackTiles.has('10,7'), true);
  assert.equal(towerThreat.attackTiles.has('10,5'), true);
  assert.equal(towerThreat.attackTiles.has('10,4'), false);
});

test('DEC-024 & CRIT-021: Match statistics ledger & Army Value Timeline track harvest, training, combat, powers, Save/Load & Restart', () => {
  const s = createGameState({
    playerFaction: 'vikings',
    aiFaction: 'greeks',
    fogOfWar: false,
    mapSize: 'small',
    seed: 2026
  });

  // Day 1 baseline snapshot: 2 Villagers each -> 60 army value each
  assert.equal(computeTeamArmyValue(s, 1), 60);
  assert.equal(s.stats.timeline.length, 1);
  assert.equal(s.stats.timeline[0].p1Value, 60);

  // Train 1 Villager at Player HQ, place 1 Stone Wall, and activate Berserker Fury
  const p1Hq = s.buildings.find(b => b.team === 1 && b.type === 'hq');
  assert.equal(spawnUnit(s, 1, p1Hq.x, p1Hq.y, 'villager').ok, true);
  assert.equal(s.stats[1].unitsTrained, 1);

  assert.equal(placeWall(s, 1, p1Hq.x + 2, p1Hq.y).ok, true);
  assert.equal(s.stats[1].buildingsBuilt, 1);

  assert.equal(activateCommanderPower(s, 1).ok, true);
  assert.equal(s.stats[1].powersUsed, 1);

  // Station a Villager on Forest, command Chop Wood, and advance full turn to verify harvest & Day 2 timeline entry
  const v1 = s.units.find(u => u.team === 1 && u.type === 'villager' && !(u.x === p1Hq.x && u.y === p1Hq.y));
  s.grid[v1.y][v1.x] = 'forest';
  assert.equal(startVillagerHarvest(s, v1.id).ok, true);
  endTurn(s); // AI turn
  endTurn(s); // Back to Player Day 2
  assert.equal(s.day, 2);
  assert.ok(s.stats[1].harvested.wood >= 1);
  assert.ok(s.stats.timeline.some(pt => pt.day === 2));

  // Combat tracking: place Player Knight adjacent to wounded Enemy Scout & Wall
  s.units.push({
    id: 4001,
    x: 6,
    y: 6,
    team: 1,
    faction: 'vikings',
    type: 'knight',
    hp: 10,
    maxHp: 10,
    moved: false,
    acted: false,
    cargo: []
  });
  s.units.push({
    id: 4002,
    x: 6,
    y: 5,
    team: 2,
    faction: 'greeks',
    type: 'scout',
    hp: 3,
    maxHp: 10,
    moved: false,
    acted: false,
    cargo: []
  });
  const atk = executeCombat(s, 4001, 6, 5, false);
  assert.equal(atk.ok, true);
  assert.ok(s.stats[1].damageDealt >= 3);
  assert.equal(s.stats[2].unitsLost, 1);

  // Round-trip through serialize/deserialize preserves stats & timeline
  const loaded = deserializeGameState(JSON.parse(JSON.stringify(serializeGameState(s))));
  assert.equal(loaded.stats[1].unitsTrained, 1);
  assert.equal(loaded.stats[1].powersUsed, 1);
  assert.equal(loaded.stats[2].unitsLost, 1);
  assert.ok(loaded.stats.timeline.length >= 2);

  // Restart resets stats cleanly back to Day 1
  const restarted = restartGameState(loaded);
  assert.equal(restarted.stats[1].unitsTrained, 0);
  assert.equal(restarted.stats[1].damageDealt, 0);
  assert.equal(restarted.stats.timeline.length, 1);
});

test('DEC-024 & CRIT-022: AI Difficulty Tiers (Skirmish default/Veteran/Emperor) & Playstyles (Defensive/Aggressive/Balanced) run cleanly', () => {
  const defaultState = createGameState({ seed: 505 });
  assert.equal(defaultState.aiDifficulty, 'skirmish');

  const skirmishState = createGameState({
    aiDifficulty: 'skirmish',
    aiPlaystyle: 'defensive',
    seed: 505
  });
  const veteranState = createGameState({
    aiDifficulty: 'veteran',
    aiPlaystyle: 'balanced',
    seed: 505
  });
  const emperorState = createGameState({
    aiDifficulty: 'emperor',
    aiPlaystyle: 'aggressive',
    seed: 505
  });

  // Skirmish & Veteran start with symmetric 4/4/4 resources (no Skirmish handicap); Emperor starts with 7/7/7 (+3 Hard-only)
  assert.deepEqual(skirmishState.players[1].resources, { meat: 4, wood: 4, coin: 4 });
  assert.deepEqual(skirmishState.players[2].resources, { meat: 4, wood: 4, coin: 4 });
  assert.deepEqual(veteranState.players[2].resources, { meat: 4, wood: 4, coin: 4 });
  assert.deepEqual(emperorState.players[2].resources, { meat: 7, wood: 7, coin: 7 });

  // Multi-turn simulation across all 3 playstyles executes cleanly without throwing and persists across Save/Load
  for (const style of ['balanced', 'aggressive', 'defensive']) {
    const sim = createGameState({
      playerFaction: 'egyptians',
      aiFaction: 'vikings',
      aiDifficulty: 'emperor',
      aiPlaystyle: style,
      mapSize: 'small',
      seed: 909
    });
    for (let turn = 0; turn < 4 && !sim.winner; turn++) {
      endTurn(sim); // Switch to AI (Team 2)
      const events = runAiTurn(sim);
      assert.ok(Array.isArray(events));
      if (!sim.winner) endTurn(sim); // Back to Player (Team 1)
    }
    const rehydrated = deserializeGameState(JSON.parse(JSON.stringify(serializeGameState(sim))));
    assert.equal(rehydrated.aiDifficulty, 'emperor');
    assert.equal(rehydrated.aiPlaystyle, style);
    const restarted = restartGameState(rehydrated);
    assert.equal(restarted.aiDifficulty, 'emperor');
    assert.equal(restarted.aiPlaystyle, style);
  }
});

test('Terrain Diversity: Shuffled-bag map gen guarantees all 5 Prairie, 5 Forest & 3 Water variants locally with anti-clumping', async () => {
  assert.equal(TERRAIN_TYPES.prairie.sprites.length, 5);
  assert.equal(TERRAIN_TYPES.forest.sprites.length, 5);
  assert.equal(TERRAIN_TYPES.water.sprites.length, 3);

  for (const seed of [42, 999, 20261227, 1798351007919, 1798351031676]) {
    const s = createGameState({ mapSize: 'medium', mapDensity: 'medium', seed });
    const seenAll = { prairie: new Set(), forest: new Set(), water: new Set() };
    const p1Hq = { x: 2, y: s.size - 3 };
    const nearestForests = [];
    const nearestWaters = [];

    for (let y = 0; y < s.size; y++) {
      for (let x = 0; x < s.size; x++) {
        const tId = s.grid[y][x];
        const sp = getTerrainSpriteFilename(tId, s.matchConfig.seed, x, y, s.tileVariants);
        if (seenAll[tId]) seenAll[tId].add(sp);

        // Zero orthogonally adjacent Prairie tiles ever repeat the exact same Plains sprite!
        if (tId === 'prairie') {
          if (x > 0 && s.grid[y][x - 1] === 'prairie') {
            const leftSp = getTerrainSpriteFilename('prairie', s.matchConfig.seed, x - 1, y, s.tileVariants);
            assert.notEqual(sp, leftSp, `Adjacent Prairie at [${x},${y}] & [${x - 1},${y}] should vary`);
          }
          if (y > 0 && s.grid[y - 1][x] === 'prairie') {
            const topSp = getTerrainSpriteFilename('prairie', s.matchConfig.seed, x, y - 1, s.tileVariants);
            assert.notEqual(sp, topSp, `Adjacent Prairie at [${x},${y}] & [${x},${y - 1}] should vary`);
          }
        } else if (tId === 'forest') {
          nearestForests.push({ d: Math.abs(x - p1Hq.x) + Math.abs(y - p1Hq.y), sp });
        } else if (tId === 'water') {
          nearestWaters.push({ d: Math.abs(x - p1Hq.x) + Math.abs(y - p1Hq.y), sp });
        }
      }
    }

    assert.equal(seenAll.prairie.size, 5, `Seed ${seed}: All 5 Prairie variants must appear`);
    assert.equal(seenAll.forest.size, 5, `Seed ${seed}: All 5 Forest variants must appear`);
    assert.equal(seenAll.water.size, 3, `Seed ${seed}: All 3 Water variants must appear`);

    nearestForests.sort((a, b) => a.d - b.d);
    nearestWaters.sort((a, b) => a.d - b.d);
    assert.equal(
      new Set(nearestForests.slice(0, 6).map(item => item.sp)).size,
      5,
      `Seed ${seed}: Nearest Forests around Player HQ should showcase all 5 Forest icons`
    );
    assert.equal(
      new Set(nearestWaters.slice(0, 3).map(item => item.sp)).size,
      3,
      `Seed ${seed}: Nearest 3 Waters around Player HQ should showcase all 3 Water icons`
    );
  }
});

test('Same-Type Unit Combining (Join): 3+2 -> 5 HP, Option A overflow refund, -1 pop relief & Villager/Wagon guardrails', async () => {
  const { canCombineUnits, previewUnitCombine } = await import('../src/engine.js');
  const s = createGameState({ fogOfWar: false, mapSize: 'small', seed: 303 });
  for (let y = 0; y < s.size; y++) {
    for (let x = 0; x < s.size; x++) s.grid[y][x] = 'prairie';
  }
  s.units = [];

  // 1. Exact sum <= 10 HP: 3 HP + 2 HP Spearmen -> 5 HP, no overflow refund, -1 population, turn exhausted
  const sp1 = { id: 501, x: 5, y: 5, team: 1, faction: 'egyptians', type: 'spearman', hp: 3, maxHp: 10, moved: false, acted: false, cargo: [] };
  const sp2 = { id: 502, x: 6, y: 5, team: 1, faction: 'egyptians', type: 'spearman', hp: 2, maxHp: 10, moved: false, acted: false, cargo: [] };
  s.units.push(sp1, sp2);

  const reach1 = getReachableTiles(s, 501);
  assert.ok(reach1.stoppable.has('6,5'));
  assert.ok(reach1.mergeable.has('6,5'));

  const startRes = { ...s.players[1].resources };
  const m1 = moveUnit(s, 501, 6, 5);
  assert.equal(m1.ok, true);
  assert.equal(m1.mergedIntoId, 502);
  assert.equal(m1.newHp, 5);
  assert.equal(m1.overflowHp, 0);
  assert.deepEqual(m1.refund, { meat: 0, coin: 0 });
  assert.deepEqual(s.players[1].resources, startRes);
  assert.equal(s.units.length, 1);
  assert.equal(sp2.hp, 5);
  assert.equal(sp2.moved, true);
  assert.equal(sp2.acted, true);

  // 2. Option A Overflow Refund: two Knights (cost 4M, 4C) at 8 HP + 7 HP -> 10 HP (+5 overflow -> +2M, +2C)
  const kn1 = { id: 503, x: 3, y: 3, team: 1, faction: 'egyptians', type: 'knight', hp: 8, maxHp: 10, moved: false, acted: false, cargo: [] };
  const kn2 = { id: 504, x: 4, y: 3, team: 1, faction: 'egyptians', type: 'knight', hp: 7, maxHp: 10, moved: false, acted: false, cargo: [] };
  s.units.push(kn1, kn2);
  const prevKn = previewUnitCombine(kn1, kn2);
  assert.equal(prevKn.newHp, 10);
  assert.equal(prevKn.overflowHp, 5);
  assert.equal(prevKn.refundMeat, 2);
  assert.equal(prevKn.refundCoin, 2);

  const m2 = moveUnit(s, 503, 4, 3);
  assert.equal(m2.ok, true);
  assert.equal(kn2.hp, 10);
  assert.equal(s.players[1].resources.meat, startRes.meat + 2);
  assert.equal(s.players[1].resources.coin, startRes.coin + 2);

  // 3. Minimum +1 Coin rule when overflow >= 2 HP on low-coin unit (Spearman 2M, 1C at 8 HP + 4 HP -> overflow 2 -> +1M, +1C)
  const sp3 = { id: 505, x: 8, y: 8, team: 1, faction: 'egyptians', type: 'spearman', hp: 8, maxHp: 10, moved: false, acted: false, cargo: [] };
  const sp4 = { id: 506, x: 8, y: 9, team: 1, faction: 'egyptians', type: 'spearman', hp: 4, maxHp: 10, moved: false, acted: false, cargo: [] };
  const prevSp = previewUnitCombine(sp3, sp4);
  assert.equal(prevSp.overflowHp, 2);
  assert.equal(prevSp.refundCoin, 1);

  // 4. Guardrails: two full 10-HP units, cross-type units, constructing Villagers, and >2 passenger Wagons cannot combine
  const fullA = { id: 507, x: 1, y: 1, team: 1, faction: 'egyptians', type: 'archer', hp: 10, maxHp: 10, cargo: [] };
  const fullB = { id: 508, x: 1, y: 2, team: 1, faction: 'egyptians', type: 'archer', hp: 10, maxHp: 10, cargo: [] };
  assert.equal(canCombineUnits(fullA, fullB), false);
  assert.equal(canCombineUnits({ ...fullA, hp: 4 }, sp3), false);

  const v1 = { id: 509, x: 2, y: 6, team: 1, faction: 'egyptians', type: 'villager', hp: 5, maxHp: 10, moved: false, acted: false, cargo: [] };
  const v2 = { id: 510, x: 2, y: 7, team: 1, faction: 'egyptians', type: 'villager', hp: 4, maxHp: 10, moved: false, acted: false, cargo: [] };
  s.units.push(v1, v2);
  startVillagerBuild(s, 510, 'house');
  assert.equal(canCombineUnits(v1, v2, s), false);
  assert.equal(getReachableTiles(s, 509).mergeable.has('2,7'), false);

  // Wagons with 1 + 1 = 2 passengers CAN combine (preserving both passengers), while 2 + 1 = 3 CANNOT
  const w1 = { id: 511, x: 10, y: 10, team: 1, faction: 'egyptians', type: 'wagon', hp: 4, maxHp: 10, moved: false, acted: false, cargo: [{ id: 601, type: 'spearman', hp: 10 }] };
  const w2 = { id: 512, x: 11, y: 10, team: 1, faction: 'egyptians', type: 'wagon', hp: 5, maxHp: 10, moved: false, acted: false, cargo: [{ id: 602, type: 'archer', hp: 8 }] };
  const wFull = { id: 513, x: 12, y: 10, team: 1, faction: 'egyptians', type: 'wagon', hp: 5, maxHp: 10, moved: false, acted: false, cargo: [{ id: 603, type: 'spearman', hp: 10 }, { id: 604, type: 'knight', hp: 10 }] };
  assert.equal(canCombineUnits(w1, wFull), false);
  assert.equal(canCombineUnits(w1, w2), true);
  s.units.push(w1, w2);
  const mw = moveUnit(s, 511, 11, 10);
  assert.equal(mw.ok, true);
  assert.equal(mw.mergedIntoId, 512);
  assert.equal(w2.hp, 9);
  assert.equal(w2.cargo.length, 2);
});

test('HQ & Town Healing: +1 HP/turn for orthogonally adjacent friendly units (+2 HP/turn on tile, non-stacking)', () => {
  const s = createGameState({ playerFaction: 'egyptians', aiFaction: 'greeks', mapSize: 'small', seed: 91 });
  const hq = s.buildings.find(b => b.team === 1 && b.type === 'hq');
  s.units = s.units.filter(u => u.team === 2);

  // Place a completed owned Town near HQ so a tile sits adjacent to BOTH HQ and Town
  const town = {
    id: 700,
    x: hq.x + 2,
    y: hq.y,
    team: 1,
    faction: 'egyptians',
    type: 'town',
    hp: 15,
    maxHp: 15,
    acted: false,
    underConstruction: false,
    turnsLeft: 0,
    builderId: null,
    shapeIndex: 0
  };
  s.buildings.push(town);

  // Unit A: directly ON HQ -> +2 HP/turn
  const onHq = { id: 701, x: hq.x, y: hq.y, team: 1, faction: 'egyptians', type: 'knight', hp: 5, maxHp: 10, moved: false, acted: false, facing: 1, cargo: [] };
  // Unit B: orthogonally adjacent to BOTH HQ and Town -> +1 HP/turn (non-stacking)
  const adjBoth = { id: 702, x: hq.x + 1, y: hq.y, team: 1, faction: 'egyptians', type: 'spearman', hp: 6, maxHp: 10, moved: false, acted: false, facing: 1, cargo: [] };
  // Unit C: diagonally adjacent to Town only -> 0 HP/turn
  const diagTown = { id: 703, x: town.x + 1, y: town.y - 1, team: 1, faction: 'egyptians', type: 'archer', hp: 6, maxHp: 10, moved: false, acted: false, facing: 1, cargo: [] };
  // Unit D: wounded Villager harvesting Forest orthogonally adjacent to Town -> heals +1 HP AND gathers +1 Wood
  s.grid[town.y + 1][town.x] = 'forest';
  const adjVillager = { id: 704, x: town.x, y: town.y + 1, team: 1, faction: 'egyptians', type: 'villager', hp: 7, maxHp: 10, moved: false, acted: false, harvesting: true, facing: 1, cargo: [] };

  s.units.push(onHq, adjBoth, diagTown, adjVillager);
  assert.equal(getUnitTurnHealInfo(s, onHq)?.amount, 2);
  assert.equal(getUnitTurnHealInfo(s, adjBoth)?.amount, 1);
  assert.equal(getUnitTurnHealInfo(s, diagTown), null);

  const woodBefore = s.players[1].resources.wood;
  endTurn(s); // AI turn
  endTurn(s); // Player 1 turn start

  assert.equal(onHq.hp, 7);
  assert.equal(adjBoth.hp, 7);
  assert.equal(diagTown.hp, 6);
  assert.equal(adjVillager.hp, 8);
  assert.equal(s.players[1].resources.wood, woodBefore + 1);
});

test('1-Turn Civilian Building Repair: damage-scaled Wood/Coin cost strictly <= rebuild cost & full HP restoration', () => {
  const s = createGameState({ playerFaction: 'greeks', aiFaction: 'vikings', mapSize: 'small', seed: 92 });
  s.players[1].resources = { meat: 20, wood: 30, coin: 30 };

  // 1. Verify repair cost monotonic scaling & strict <= rebuild cost cap across all repairable building types & HP values
  for (const type of ['house', 'town', 'barracks', 'stables', 'workshop', 'tower', 'hq']) {
    const bDef = BUILDING_TYPES[type];
    const maxRef = bDef.repairMaxCost || bDef.cost;
    let prevTotal = 0;
    for (let missing = 1; missing < bDef.hp; missing++) {
      const dummy = { type, hp: bDef.hp - missing, maxHp: bDef.hp };
      const c = getBuildingRepairCost(s, 1, dummy);
      assert.ok(c.wood >= 0 && c.wood <= maxRef.wood, `${type} missing ${missing}: wood ${c.wood} > ${maxRef.wood}`);
      assert.ok(c.coin >= 0 && c.coin <= maxRef.coin, `${type} missing ${missing}: coin ${c.coin} > ${maxRef.coin}`);
      const total = c.wood + c.coin;
      assert.ok(total >= 1, `${type} missing ${missing} should cost at least 1 resource`);
      assert.ok(total >= prevTotal, `${type} repair cost should scale monotonically with damage`);
      prevTotal = total;
    }
  }
  // Both Stone Walls and Wall Gates are unrepairable
  assert.equal(getBuildingRepairCost(s, 1, { type: 'wall', hp: 5, maxHp: 10 }), null);
  assert.equal(getBuildingRepairCost(s, 1, { type: 'gate', hp: 5, maxHp: 10 }), null);

  // Also verify under Greek Athena's Patronage (50%-off rounded up): repair cost never exceeds discounted rebuild cost
  activateCommanderPower(s, 1);
  for (const type of ['house', 'town', 'barracks', 'stables', 'workshop', 'tower']) {
    const bDef = BUILDING_TYPES[type];
    const discWood = Math.ceil(bDef.cost.wood / 2);
    const discCoin = Math.ceil(bDef.cost.coin / 2);
    for (let hp = 1; hp < bDef.hp; hp++) {
      const c = getBuildingRepairCost(s, 1, { type, hp, maxHp: bDef.hp });
      assert.ok(c.wood <= discWood && c.coin <= discCoin);
    }
  }
  s.players[1].costDiscountActive = false;

  // 2. End-to-end 1-turn repair lifecycle on a damaged Barracks (4/15 HP) & House pop-cap preservation
  const barracks = {
    id: 801,
    x: 6,
    y: 6,
    team: 1,
    faction: 'greeks',
    type: 'barracks',
    hp: 4,
    maxHp: 15,
    acted: false,
    underConstruction: false,
    turnsLeft: 0,
    builderId: null,
    shapeIndex: 0
  };
  s.buildings.push(barracks);
  const villager = s.units.find(u => u.team === 1 && u.type === 'villager');
  villager.x = 6;
  villager.y = 6;
  villager.moved = false;
  villager.acted = false;

  const repInfo = getRepairableBuildingForVillager(s, villager.id);
  assert.ok(repInfo);
  assert.equal(repInfo.missingHp, 11);
  assert.ok(repInfo.cost.wood <= BUILDING_TYPES.barracks.cost.wood);
  assert.ok(repInfo.cost.coin <= BUILDING_TYPES.barracks.cost.coin);

  const woodBefore = s.players[1].resources.wood;
  const coinBefore = s.players[1].resources.coin;
  const started = startVillagerRepair(s, villager.id);
  assert.equal(started.ok, true);
  assert.equal(barracks.underRepair, true);
  assert.equal(villager.acted, true);
  assert.equal(s.players[1].resources.wood, woodBefore - started.cost.wood);
  assert.equal(s.players[1].resources.coin, coinBefore - started.cost.coin);
  assert.equal(describeUnitActivity(s, villager).mapBadge, '🔧');

  // Advance through AI turn back to Player 1 turn -> Barracks is restored to 15/15 HP and Villager is free!
  endTurn(s);
  endTurn(s);
  assert.equal(barracks.underRepair, false);
  assert.equal(barracks.hp, 15);
  assert.equal(villager.acted, false);
  assert.ok(s.turnEvents.some(e => e.type === 'repair_complete' && e.buildingType === 'barracks'));
});

test('Advance Wars Fixed Team Unit Facing: Team 1 always faces right (+1) and Team 2 always faces left (-1)', () => {
  const s = createGameState({ playerFaction: 'vikings', aiFaction: 'egyptians', mapSize: 'small', seed: 93, fogOfWar: false });
  for (let y = 0; y < s.size; y++) {
    for (let x = 0; x < s.size; x++) {
      s.grid[y][x] = 'prairie';
    }
  }
  s.units = [
    { id: 901, x: 8, y: 8, team: 1, faction: 'vikings', type: 'cavalry', hp: 10, maxHp: 10, moved: false, acted: false, facing: 1, cargo: [] },
    { id: 902, x: 5, y: 8, team: 2, faction: 'egyptians', type: 'spearman', hp: 10, maxHp: 10, moved: false, acted: false, facing: -1, cargo: [] }
  ];

  // Move Player 1 Cavalry LEFT from x=8 to x=6 and attack enemy to its LEFT at x=5: must stay facing +1 (right)!
  const mv = moveUnit(s, 901, 6, 8);
  assert.equal(mv.ok, true);
  assert.equal(s.units[0].facing, 1);

  const atk = executeCombat(s, 901, 5, 8, false);
  assert.equal(atk.ok, true);
  assert.equal(s.units[0].facing, 1);
  assert.equal(s.units[1].facing, -1);

  // Saved snapshots with legacy flipped facings also normalize on load
  const snap = serializeGameState(s);
  snap.units[0].facing = -1;
  snap.units[1].facing = 1;
  const loaded = deserializeGameState(snap);
  assert.equal(loaded.units[0].facing, 1);
  assert.equal(loaded.units[1].facing, -1);
});

test('DEC-027: Wall 1W+2C cost & unrepairable Gates/Walls, Guard Tower +1 Pop usage, and Kingdom Trade Donkey economy & plunder', () => {
  // 1. Stone Wall cost is { wood: 1, coin: 2 }, and both Stone Walls & Wall Gates are unrepairable
  assert.deepEqual(BUILDING_TYPES.wall.cost, { wood: 1, coin: 2 });
  assert.equal(BUILDING_TYPES.wall.unrepairable, true);
  assert.equal(BUILDING_TYPES.gate.unrepairable, true);

  const sw = createGameState({ fogOfWar: false, mapSize: 'small', seed: 404 });
  sw.players[1].resources = { meat: 10, wood: 10, coin: 1 };
  sw.grid[6][6] = 'prairie';
  assert.equal(placeWall(sw, 1, 6, 6).ok, false); // Needs 2 Coin!
  sw.players[1].resources.coin = 2;
  assert.equal(placeWall(sw, 1, 6, 6).ok, true);
  assert.equal(sw.players[1].resources.wood, 9);
  assert.equal(sw.players[1].resources.coin, 0);

  // Convert Wall to Gate, damage it to 4/10 HP, place Villager on Gate -> repair must be blocked!
  sw.players[1].resources = { meat: 10, wood: 10, coin: 10 };
  assert.equal(convertWallToGate(sw, 1, 6, 6).ok, true);
  const gate = getBuildingAt(sw, 6, 6);
  gate.hp = 4;
  const vOnGate = sw.units.find(u => u.team === 1 && u.type === 'villager');
  vOnGate.x = 6;
  vOnGate.y = 6;
  vOnGate.moved = false;
  vOnGate.acted = false;
  assert.equal(getRepairableBuildingForVillager(sw, vOnGate.id), null);
  assert.equal(startVillagerRepair(sw, vOnGate.id).ok, false);

  // 2. Guard Tower counts +1 against Population Cap, blocks building at cap, and demolishing relieves over-cap sacrifice
  const st = createGameState({ fogOfWar: false, mapSize: 'small', seed: 405 });
  st.players[1].resources = { meat: 30, wood: 30, coin: 30 };
  for (let y = 4; y <= 10; y++) {
    for (let x = 4; x <= 10; x++) st.grid[y][x] = 'prairie';
  }
  const [tv1, tv2] = st.units.filter(u => u.team === 1 && u.type === 'villager');
  tv1.x = 5; tv1.y = 5;
  tv2.x = 6; tv2.y = 5;
  // Starting pop is 2/5. Build 1 Guard Tower -> pop immediately counts as 3/5!
  assert.equal(startVillagerBuild(st, tv1.id, 'tower').ok, true);
  assert.equal(countTeamPopulation(st, 1), 3);
  assert.equal(getPopulationStatus(st, 1).current, 3);

  // Add 2 Spearmen -> 5/5 at cap; tv2 cannot build another Guard Tower at 5/5, though it CAN build a House!
  st.units.push(
    { id: 1401, x: 7, y: 5, team: 1, faction: 'egyptians', type: 'spearman', hp: 10, maxHp: 10, moved: false, acted: false, cargo: [] },
    { id: 1402, x: 8, y: 5, team: 1, faction: 'egyptians', type: 'spearman', hp: 10, maxHp: 10, moved: false, acted: false, cargo: [] }
  );
  assert.equal(getPopulationStatus(st, 1).atCap, true);
  assert.equal(startVillagerBuild(st, tv2.id, 'tower').ok, false);
  assert.equal(startVillagerBuild(st, tv2.id, 'house').ok, true);

  // If mandatory sacrifice is active (e.g. 6/5 after losing a House), demolishing an owned Guard Tower relieves -1 Pop and clears mustSacrifice!
  st.buildings = st.buildings.filter(b => !(b.team === 1 && b.type === 'house'));
  st.units.push({ id: 1403, x: 9, y: 5, team: 1, faction: 'egyptians', type: 'spearman', hp: 10, maxHp: 10, moved: false, acted: false, cargo: [] });
  st.players[1].mustSacrifice = true;
  assert.equal(isMandatorySacrificeActive(st, 1), true);
  assert.equal(demolishBuilding(st, 1, 5, 5).ok, true); // Demolish Guard Tower at (5,5) -> 5/5!
  assert.equal(isMandatorySacrificeActive(st, 1), false);

  // 3. Kingdom Trade Donkey: N scaling across map sizes, M distance reward, 2-day HQ spawn, 1 Pop, automated delivery & enemy plunder!
  const sSmallMed = createGameState({ mapSize: 'small', mapDensity: 'medium', seed: 10 });
  const sMedMed = createGameState({ mapSize: 'medium', mapDensity: 'medium', seed: 10 });
  const sLargeMed = createGameState({ mapSize: 'large', mapDensity: 'medium', seed: 10 });
  assert.equal(getRequiredTownsForDonkey(sSmallMed), 2); // 6 towns -> N = 2 (33.3%)
  assert.equal(getRequiredTownsForDonkey(sMedMed), 3);   // 8 towns -> N = 3 (37.5%)
  assert.equal(getRequiredTownsForDonkey(sLargeMed), 4); // 12 towns -> N = 4 (33.3%)
  assert.equal(computeDonkeyRouteReward(3), 2);          // min 2 Coin
  assert.equal(computeDonkeyRouteReward(8), 4);          // 8 * 0.5 = 4 Coin
  assert.equal(computeDonkeyRouteReward(15), 8);         // round(7.5) = 8 Coin

  // Controlled Small map corridor test for Donkey 2-day spawn, route payout +M, and ambush plunder +M
  const sd = createGameState({ playerFaction: 'egyptians', aiFaction: 'vikings', fogOfWar: false, mapSize: 'small', mapDensity: 'medium', seed: 500 });
  for (let y = 0; y < sd.size; y++) {
    for (let x = 0; x < sd.size; x++) sd.grid[y][x] = 'prairie';
  }
  // Place 6 town_sites so requiredTowns = 2
  for (const [tx, ty] of [[8, 13], [10, 13], [4, 9], [11, 6], [5, 2], [7, 2]]) {
    sd.grid[ty][tx] = 'town_site';
  }
  sd.players[1].resources = { meat: 20, wood: 20, coin: 20 };
  const p1Hq = sd.buildings.find(b => b.team === 1 && b.type === 'hq'); // (2, 13)
  // Move starting villagers clear of HQ corridor
  const p1Vils = sd.units.filter(u => u.team === 1);
  p1Vils[0].x = 1; p1Vils[0].y = 14;
  p1Vils[1].x = 1; p1Vils[1].y = 15;
  // Park AI villagers inertly in corner for deterministic simulation
  const aiVils = sd.units.filter(u => u.team === 2);
  aiVils[0].x = 14; aiVils[0].y = 1;
  aiVils[1].x = 15; aiVils[1].y = 1;

  // With 1 Town held (< N=2), Donkey cannot be spawned!
  sd.buildings.push({
    id: 1501,
    x: 8,
    y: 13, // Manhattan distance 6 from HQ (2, 13) -> M = round(6 * 0.5) = 3 Coin!
    team: 1,
    faction: 'egyptians',
    type: 'town',
    hp: 15,
    maxHp: 15,
    acted: false,
    underConstruction: false,
    turnsLeft: 0
  });
  assert.equal(getDonkeySpawnStatus(sd, 1).meetsTownReq, false);
  assert.equal(startDonkeySpawn(sd, 1).ok, false);

  // Add 2nd completed Town at (10, 13) (distance 8 -> M = 4 Coin) -> now holding 2/2 required Towns!
  sd.buildings.push({
    id: 1502,
    x: 10,
    y: 13,
    team: 1,
    faction: 'egyptians',
    type: 'town',
    hp: 15,
    maxHp: 15,
    acted: false,
    underConstruction: false,
    turnsLeft: 0
  });
  assert.equal(getDonkeySpawnStatus(sd, 1).canSpawn, true);
  const popBefore = countTeamPopulation(sd, 1);
  const spDonkey = startDonkeySpawn(sd, 1);
  assert.equal(spDonkey.ok, true);
  assert.equal(spDonkey.turnsLeft, 2);
  // Counts +1 toward population while incubating & enforces max-1 Donkey rule
  assert.equal(countTeamPopulation(sd, 1), popBefore + 1);
  p1Hq.acted = false;
  assert.equal(startDonkeySpawn(sd, 1).ok, false);

  // End Day 1 -> Day 2 morning: donkeyTurnsLeft ticks from 2 -> 1 (still incubating)
  endTurn(sd);
  endTurn(sd);
  assert.equal(p1Hq.spawningDonkey, true);
  assert.equal(p1Hq.donkeyTurnsLeft, 1);
  assert.equal(sd.units.some(u => u.team === 1 && u.type === 'donkey'), false);

  // End Day 2 -> Day 3 morning: Donkey finishes 2-day spawn, has 5 HP / 0 Armor / 0 Power, and immediately walks 4 tiles toward its target Town!
  endTurn(sd);
  endTurn(sd);
  assert.equal(p1Hq.spawningDonkey, false);
  const donkey = sd.units.find(u => u.team === 1 && u.type === 'donkey');
  assert.ok(donkey);
  assert.equal(donkey.hp, 5);
  assert.equal(UNIT_TYPES.donkey.armor, 0);
  assert.equal(UNIT_TYPES.donkey.power, 0);
  assert.equal(donkey.x, p1Hq.x + 4); // Walked 4 tiles along shortest path from (2,13) to (6,13)
  assert.equal(donkey.y, p1Hq.y);
  const firstLegReward = donkey.routeReward;
  assert.ok(firstLegReward >= 3);

  // End Day 3 -> Day 4 morning: Donkey completes the remaining tiles to its destination Town (distance 6 or 8 <= 8 total), awarding +M Coin and picking a new route!
  const coinBeforeDelivery = sd.players[1].resources.coin;
  endTurn(sd);
  endTurn(sd);
  assert.equal(sd.players[1].resources.coin, coinBeforeDelivery + firstLegReward);
  assert.ok(sd.turnEvents.some(ev => ev.type === 'donkey_deliver' && ev.amount === firstLegReward));
  assert.ok(donkey.routeReward >= 2); // Immediately assigned next leg!

  // Ambush Plunder: Enemy Cavalry attacks and destroys the 5-HP Donkey -> 0 counterattack & Enemy plunders exact routeReward M!
  const plunderM = donkey.routeReward;
  const aiCoinBefore = sd.players[2].resources.coin;
  sd.units.push({
    id: 1599,
    x: donkey.x,
    y: donkey.y - 1,
    team: 2,
    faction: 'vikings',
    type: 'cavalry',
    hp: 10,
    maxHp: 10,
    moved: false,
    acted: false,
    facing: -1,
    cargo: []
  });
  endTurn(sd); // Switch to AI turn (Team 2)
  const ambush = executeCombat(sd, 1599, donkey.x, donkey.y, false);
  assert.equal(ambush.ok, true);
  assert.equal(ambush.combatResult.counterDamage, 0);
  assert.equal(ambush.combatResult.defenderDestroyed, true);
  assert.equal(ambush.combatResult.lootedCoins, plunderM);
  assert.equal(sd.players[2].resources.coin, aiCoinBefore + plunderM);
  assert.equal(sd.units.some(u => u.id === donkey.id), false);
});

test('DEC-028: Resource Exhaustion (10 harvests), Toggle OFF mode, 1-to-1 Baby Regrowth, +3 Recovery & 2 vs 4 Crowding Caps', () => {
  // 1. Default ON vs. Toggle OFF (infinite harvest + no baby sprouting)
  const sDefault = createGameState({ seed: 601 });
  assert.equal(sDefault.resourceExhaustion, true);

  const sOff = createGameState({ resourceExhaustion: false, mapSize: 'small', seed: 602 });
  assert.equal(sOff.resourceExhaustion, false);
  for (let y = 0; y < sOff.size; y++) {
    for (let x = 0; x < sOff.size; x++) sOff.grid[y][x] = 'prairie';
  }
  sOff.grid[6][6] = 'forest';
  sOff.grid[8][8] = 'food_bunnies'; // Untouched nature tile when toggle is OFF
  const vOff = sOff.units.find(u => u.team === 1 && u.type === 'villager');
  vOff.x = 6; vOff.y = 6;
  assert.equal(startVillagerHarvest(sOff, vOff.id).ok, true);
  for (let i = 0; i < 14; i++) {
    endTurn(sOff); // AI
    endTurn(sOff); // Player
  }
  assert.equal(sOff.grid[6][6], 'forest'); // Never exhausts when OFF!
  for (let dy = -1; dy <= 1; dy++) {
    for (let dx = -1; dx <= 1; dx++) {
      if (dx === 0 && dy === 0) continue;
      assert.equal(sOff.grid[8 + dy][8 + dx], 'prairie'); // Zero baby tiles spawned when OFF!
    }
  }

  // 2. Exact 10-Harvest Depletion: Forest & Food -> Prairie, Gold Mountain -> Rocky Mountain (mountain_plain)
  const sDep = createGameState({ fogOfWar: false, mapSize: 'small', seed: 603 });
  for (let y = 0; y < sDep.size; y++) {
    for (let x = 0; x < sDep.size; x++) {
      sDep.grid[y][x] = 'prairie';
      sDep.tileCharges[y][x] = 0;
    }
  }
  sDep.grid[5][5] = 'forest';
  sDep.tileCharges[5][5] = 10;
  sDep.grid[5][7] = 'mountain';
  sDep.tileCharges[5][7] = 10;
  sDep.grid[5][9] = 'food_deer';
  sDep.tileCharges[5][9] = 10;

  const p1Hq = sDep.buildings.find(b => b.team === 1 && b.type === 'hq');
  sDep.units = [
    { id: 1601, x: 5, y: 5, team: 1, faction: 'egyptians', type: 'villager', hp: 10, maxHp: 10, moved: false, acted: false, harvesting: true, cargo: [] },
    { id: 1602, x: 7, y: 5, team: 1, faction: 'egyptians', type: 'villager', hp: 10, maxHp: 10, moved: false, acted: false, harvesting: true, cargo: [] },
    { id: 1603, x: 9, y: 5, team: 1, faction: 'egyptians', type: 'villager', hp: 10, maxHp: 10, moved: false, acted: false, harvesting: true, cargo: [] },
    { id: 1604, x: 14, y: 1, team: 2, faction: 'greeks', type: 'villager', hp: 10, maxHp: 10, moved: false, acted: false, harvesting: false, cargo: [] }
  ];
  assert.ok(p1Hq);

  // Harvest 9 times -> charges drop from 10 to 1, tiles still intact
  for (let turn = 1; turn <= 9; turn++) {
    endTurn(sDep);
    endTurn(sDep);
  }
  assert.equal(getTileCharges(sDep, 5, 5), 1);
  assert.equal(getTileCharges(sDep, 7, 5), 1);
  assert.equal(getTileCharges(sDep, 9, 5), 1);
  assert.equal(sDep.grid[5][5], 'forest');
  assert.equal(sDep.grid[5][7], 'mountain');
  assert.equal(sDep.grid[5][9], 'food_deer');

  // 10th harvest depletes all three: Forest -> Prairie, Gold Mountain -> Rocky Mountain, Deer -> Prairie!
  endTurn(sDep);
  endTurn(sDep);
  assert.equal(sDep.grid[5][5], 'prairie');
  assert.equal(sDep.grid[5][7], 'mountain_plain');
  assert.equal(sDep.grid[5][9], 'prairie');
  assert.equal(sDep.turnEvents.filter(ev => ev.type === 'resource_depleted').length, 3);

  // 3. 1-to-1 Species Inheritance (Bunnies -> Baby Bunnies -> Bunnies; Deer -> Fawns -> Deer; Orchard -> Young Orchard -> Orchard;
  //    Forest variant 3 [golden birch] -> Young Saplings variant 3 -> Forest variant 3!)
  const sNat = createGameState({ fogOfWar: false, mapSize: 'medium', seed: 604 });
  for (let y = 0; y < sNat.size; y++) {
    for (let x = 0; x < sNat.size; x++) {
      sNat.grid[y][x] = 'prairie';
      sNat.tileCharges[y][x] = 0;
      sNat.babyTurns[y][x] = 0;
    }
  }
  sNat.units = [
    { id: 1701, x: 1, y: 18, team: 1, faction: 'egyptians', type: 'villager', hp: 10, maxHp: 10, moved: false, acted: false, cargo: [] },
    { id: 1702, x: 18, y: 1, team: 2, faction: 'greeks', type: 'villager', hp: 10, maxHp: 10, moved: false, acted: false, cargo: [] }
  ];

  // Place isolated untouched 10/10 parents across the map so multiple 50% rolls succeed on Day 5/15
  const parentSetups = [
    { x: 4, y: 4, type: 'food_bunnies', expectedBaby: 'food_bunnies_baby', expectedAdult: 'food_bunnies' },
    { x: 9, y: 4, type: 'food_deer', expectedBaby: 'food_deer_baby', expectedAdult: 'food_deer' },
    { x: 14, y: 4, type: 'food', expectedBaby: 'food_baby', expectedAdult: 'food' },
    { x: 4, y: 10, type: 'forest', variant: 3, expectedBaby: 'forest_baby', expectedAdult: 'forest' },
    { x: 14, y: 10, type: 'forest', variant: 4, expectedBaby: 'forest_baby', expectedAdult: 'forest' }
  ];
  for (const p of parentSetups) {
    sNat.grid[p.y][p.x] = p.type;
    sNat.tileCharges[p.y][p.x] = MAX_RESOURCE_CHARGES;
    if (typeof p.variant === 'number') {
      sNat.tileVariants[p.y][p.x] = p.variant;
    }
  }
  // Also verify Gold Mountains & Water NEVER spawn babies
  sNat.grid[15][9] = 'mountain';
  sNat.tileCharges[15][9] = MAX_RESOURCE_CHARGES;
  sNat.grid[15][14] = 'water';

  // Step through Days 2..5 (Sprout #1 on Day 5) and if any species skipped the 50% coin flip, try extra sprout cycles
  // Verify every sprouted baby strictly matches its exact parent species AND matures 5 days later into that exact adult!
  const verifiedSpecies = new Set();
  for (const cycleSeed of [604, 605, 606, 607, 608, 609, 610, 611, 612, 613, 614, 615]) {
    sNat.matchConfig.seed = cycleSeed;
    sNat.natureRngSeq = 0;
    for (let y = 0; y < sNat.size; y++) {
      for (let x = 0; x < sNat.size; x++) {
        sNat.grid[y][x] = 'prairie';
        sNat.tileCharges[y][x] = 0;
        sNat.babyTurns[y][x] = 0;
      }
    }
    for (const p of parentSetups) {
      sNat.grid[p.y][p.x] = p.type;
      sNat.tileCharges[p.y][p.x] = MAX_RESOURCE_CHARGES;
      if (typeof p.variant === 'number') sNat.tileVariants[p.y][p.x] = p.variant;
    }
    sNat.grid[15][9] = 'mountain';
    sNat.tileCharges[15][9] = MAX_RESOURCE_CHARGES;
    sNat.grid[15][14] = 'water';

    sNat.day = 5;
    sNat.turnEvents = [];
    advanceNatureCycleOnNewDay(sNat);

    // Mountain (x=9,y=15) and Water (x=14,y=15) must NEVER spawn any babies around them
    for (const [cx, cy] of [[9, 15], [14, 15]]) {
      for (let dy = -1; dy <= 1; dy++) {
        for (let dx = -1; dx <= 1; dx++) {
          if (dx === 0 && dy === 0) continue;
          assert.equal(sNat.grid[cy + dy][cx + dx], 'prairie');
        }
      }
    }

    const sprouted = [...sNat.turnEvents.filter(ev => ev.type === 'nature_sprout')];
    for (const sp of sprouted) {
      const parentCfg = parentSetups.find(p => p.x === sp.parentX && p.y === sp.parentY);
      assert.ok(parentCfg);
      assert.equal(sNat.grid[sp.y][sp.x], parentCfg.expectedBaby);
      assert.equal(getBabyTurnsLeft(sNat, sp.x, sp.y), 5);
      if (parentCfg.type === 'forest') {
        assert.equal(sNat.tileVariants[sp.y][sp.x], parentCfg.variant);
        assert.equal(
          getTerrainSpriteFilename('forest_baby', cycleSeed, sp.x, sp.y, sNat.tileVariants),
          `terrain_forest_${parentCfg.variant + 1}_baby.jpg`
        );
      }
    }

    // Advance 5 days (Days 6, 7, 8, 9, 10) -> all sprouted babies must mature on Day 10 into exact parent Adult + variant!
    for (let d = 6; d <= 10; d++) {
      sNat.day = d;
      sNat.turnEvents = [];
      advanceNatureCycleOnNewDay(sNat);
    }
    for (const sp of sprouted) {
      const parentCfg = parentSetups.find(p => p.x === sp.parentX && p.y === sp.parentY);
      assert.equal(sNat.grid[sp.y][sp.x], parentCfg.expectedAdult);
      assert.equal(getTileCharges(sNat, sp.x, sp.y), 10);
      if (parentCfg.type === 'forest') {
        assert.equal(sNat.tileVariants[sp.y][sp.x], parentCfg.variant);
        verifiedSpecies.add(`forest_${parentCfg.variant}`);
      } else {
        verifiedSpecies.add(parentCfg.type);
      }
    }
  }
  assert.equal(verifiedSpecies.has('food_bunnies'), true);
  assert.equal(verifiedSpecies.has('food_deer'), true);
  assert.equal(verifiedSpecies.has('food'), true);
  assert.equal(verifiedSpecies.has('forest_3'), true);
  assert.equal(verifiedSpecies.has('forest_4'), true);

  // 4. Ever-Harvested (< 10/10) Rule & +3 Recovery Every 10 Days:
  //    A harvested tile at 6/10 NEVER spawns babies on Day 5 (across 20 seeds), recovers +3 -> 9/10 on Day 10,
  //    still NEVER spawns babies on Day 15 (9/10 < 10/10), recovers +1 -> 10/10 on Day 20, and CAN spawn again on Day 25!
  const sRec = createGameState({ fogOfWar: false, mapSize: 'small', seed: 700 });
  for (let y = 0; y < sRec.size; y++) {
    for (let x = 0; x < sRec.size; x++) {
      sRec.grid[y][x] = 'prairie';
      sRec.tileCharges[y][x] = 0;
    }
  }
  sRec.units = [];
  sRec.grid[7][7] = 'forest';
  sRec.tileCharges[7][7] = 6; // Previously harvested 4 times

  for (let testSeed = 1; testSeed <= 20; testSeed++) {
    sRec.matchConfig.seed = testSeed;
    sRec.natureRngSeq = 0;
    sRec.day = 5;
    sRec.turnEvents = [];
    advanceNatureCycleOnNewDay(sRec);
    assert.equal(sRec.turnEvents.some(ev => ev.type === 'nature_sprout'), false);
  }

  // Day 10: recovers +3 (6 -> 9/10)
  sRec.day = 10;
  sRec.turnEvents = [];
  advanceNatureCycleOnNewDay(sRec);
  assert.equal(getTileCharges(sRec, 7, 7), 9);

  // Day 15: at 9/10 (< 10/10), STILL cannot spawn babies!
  for (let testSeed = 1; testSeed <= 20; testSeed++) {
    sRec.matchConfig.seed = testSeed;
    sRec.natureRngSeq = 0;
    sRec.day = 15;
    sRec.turnEvents = [];
    advanceNatureCycleOnNewDay(sRec);
    assert.equal(sRec.turnEvents.some(ev => ev.type === 'nature_sprout'), false);
  }

  // Day 20: recovers back to full 10/10!
  sRec.day = 20;
  advanceNatureCycleOnNewDay(sRec);
  assert.equal(getTileCharges(sRec, 7, 7), 10);

  // Day 25: back at 10/10 -> regains ability to sprout babies!
  let sproutedAfterFullRecovery = false;
  for (let testSeed = 1; testSeed <= 20; testSeed++) {
    sRec.matchConfig.seed = testSeed;
    sRec.natureRngSeq = 0;
    sRec.day = 25;
    sRec.turnEvents = [];
    advanceNatureCycleOnNewDay(sRec);
    if (sRec.turnEvents.some(ev => ev.type === 'nature_sprout')) {
      sproutedAfterFullRecovery = true;
      break;
    }
  }
  assert.equal(sproutedAfterFullRecovery, true);

  // 5. Crowding Caps (Food <= 2 neighbors vs. Forest <= 4 neighbors), Siege Safety & Building/Wall Clearing on Baby Tiles
  const sCrowd = createGameState({ fogOfWar: false, mapSize: 'small', seed: 800 });
  sCrowd.players[1].resources = { meat: 20, wood: 20, coin: 20 };
  const resetCrowdGrid = () => {
    for (let y = 0; y < sCrowd.size; y++) {
      for (let x = 0; x < sCrowd.size; x++) {
        sCrowd.grid[y][x] = 'prairie';
        sCrowd.tileCharges[y][x] = 0;
        sCrowd.babyTurns[y][x] = 0;
      }
    }
    sCrowd.units = [];
  };

  // Food center at (4,4) with 3 food neighbors (> 2) -> blocked across all seeds!
  // Forest center at (10,10) with 4 forest neighbors (<= 4) -> allowed! With 5 forest neighbors (> 4) -> blocked!
  let forestWith4Sprouted = false;
  for (let testSeed = 1; testSeed <= 25; testSeed++) {
    resetCrowdGrid();
    sCrowd.matchConfig.seed = testSeed;
    sCrowd.natureRngSeq = 0;

    // Food center (4,4) + 3 neighbors (3,4), (5,4), (4,3)
    for (const [fx, fy] of [[4, 4], [3, 4], [5, 4], [4, 3]]) {
      sCrowd.grid[fy][fx] = 'food_deer';
      sCrowd.tileCharges[fy][fx] = 10;
    }
    // Forest center (10,10) + 4 neighbors (9,10), (11,10), (10,9), (10,11)
    for (const [tx, ty] of [[10, 10], [9, 10], [11, 10], [10, 9], [10, 11]]) {
      sCrowd.grid[ty][tx] = 'forest';
      sCrowd.tileCharges[ty][tx] = 10;
    }

    sCrowd.day = 5;
    sCrowd.turnEvents = [];
    advanceNatureCycleOnNewDay(sCrowd);

    // Center Food (4,4) has 3 food neighbors -> must NEVER be parent of a sprout!
    assert.equal(
      sCrowd.turnEvents.some(ev => ev.type === 'nature_sprout' && ev.parentX === 4 && ev.parentY === 4),
      false
    );
    if (sCrowd.turnEvents.some(ev => ev.type === 'nature_sprout' && ev.parentX === 10 && ev.parentY === 10)) {
      forestWith4Sprouted = true;
    }
  }
  assert.equal(forestWith4Sprouted, true, 'Forest with 4 neighbors (<= 4 cap) must be allowed to grow');

  // Forest center (10,10) with 5 neighbors (> 4 cap) -> must NEVER sprout!
  for (let testSeed = 1; testSeed <= 25; testSeed++) {
    resetCrowdGrid();
    sCrowd.matchConfig.seed = testSeed;
    sCrowd.natureRngSeq = 0;
    for (const [tx, ty] of [[10, 10], [9, 10], [11, 10], [10, 9], [10, 11], [9, 9]]) {
      sCrowd.grid[ty][tx] = 'forest';
      sCrowd.tileCharges[ty][tx] = 10;
    }
    sCrowd.day = 5;
    sCrowd.turnEvents = [];
    advanceNatureCycleOnNewDay(sCrowd);
    assert.equal(
      sCrowd.turnEvents.some(ev => ev.type === 'nature_sprout' && ev.parentX === 10 && ev.parentY === 10),
      false
    );
  }

  // Siege unit parked on maturing forest_baby delays maturation by 1 day until moved; Walls & Houses clear baby tiles to Prairie
  resetCrowdGrid();
  sCrowd.grid[6][6] = 'forest_baby';
  sCrowd.babyTurns[6][6] = 1;
  sCrowd.units.push({
    id: 1801,
    x: 6,
    y: 6,
    team: 1,
    faction: 'egyptians',
    type: 'catapult',
    hp: 10,
    maxHp: 10,
    moved: false,
    acted: false,
    cargo: []
  });
  sCrowd.day = 10;
  advanceNatureCycleOnNewDay(sCrowd);
  assert.equal(sCrowd.grid[6][6], 'forest_baby'); // Waits while Catapult occupies square!
  sCrowd.units = [];
  sCrowd.day = 11;
  advanceNatureCycleOnNewDay(sCrowd);
  assert.equal(sCrowd.grid[6][6], 'forest'); // Matures as soon as Catapult vacates!

  // Building a Wall or House on a Baby tile clears it cleanly to Prairie
  sCrowd.grid[8][8] = 'food_bunnies_baby';
  sCrowd.babyTurns[8][8] = 4;
  assert.equal(canPlaceWallAt(sCrowd, 1, 8, 8), true);
  assert.equal(placeWall(sCrowd, 1, 8, 8).ok, true);
  assert.equal(sCrowd.grid[8][8], 'prairie');

  sCrowd.grid[8][9] = 'food_deer_baby';
  sCrowd.babyTurns[8][9] = 3;
  sCrowd.units.push({
    id: 1802,
    x: 9,
    y: 8,
    team: 1,
    faction: 'egyptians',
    type: 'villager',
    hp: 10,
    maxHp: 10,
    moved: false,
    acted: false,
    cargo: []
  });
  assert.equal(getBuildableByVillager(sCrowd, 1802).includes('house'), true);
  assert.equal(startVillagerBuild(sCrowd, 1802, 'house').ok, true);
  assert.equal(sCrowd.grid[8][9], 'prairie');

  // Round-trip through serialize/deserialize preserves resourceExhaustion, tileCharges & babyTurns
  sCrowd.grid[3][3] = 'forest_baby';
  sCrowd.babyTurns[3][3] = 3;
  const restored = deserializeGameState(JSON.parse(JSON.stringify(serializeGameState(sCrowd))));
  assert.equal(restored.resourceExhaustion, true);
  assert.equal(restored.grid[3][3], 'forest_baby');
  assert.equal(getBabyTurnsLeft(restored, 3, 3), 3);
});

test('DEC-032: getStandingAttackRange shows current-position range ONLY (Catapult 2-4, Archer 2-3, Infantry 1 adjacent, Wagon null) & post-move Wait commit', () => {
  const s = createGameState({ fogOfWar: false, mapSize: 'small', seed: 901 });
  s.units = [
    { id: 901, x: 8, y: 8, team: 1, faction: 'egyptians', type: 'catapult', hp: 10, maxHp: 10, moved: false, acted: false, cargo: [] },
    { id: 902, x: 8, y: 8, team: 1, faction: 'egyptians', type: 'archer', hp: 10, maxHp: 10, moved: false, acted: false, cargo: [] },
    { id: 903, x: 8, y: 8, team: 1, faction: 'egyptians', type: 'spearman', hp: 10, maxHp: 10, moved: false, acted: false, cargo: [] },
    { id: 904, x: 8, y: 8, team: 1, faction: 'egyptians', type: 'wagon', hp: 10, maxHp: 10, moved: false, acted: false, cargo: [] },
    { id: 905, x: 4, y: 4, team: 1, faction: 'egyptians', type: 'villager', hp: 10, maxHp: 10, moved: false, acted: false, cargo: [] }
  ];
  for (let y = 0; y < s.size; y++) {
    for (let x = 0; x < s.size; x++) s.grid[y][x] = 'prairie';
  }

  // 1. Catapult at (8,8): Range 2..4 diamond from current position ONLY (8+12+16 = 36 tiles), 4 blind-spot tiles at dist 1
  const catRange = getStandingAttackRange(s, 901, false);
  assert.ok(catRange);
  assert.equal(catRange.minRange, 2);
  assert.equal(catRange.maxRange, 4);
  assert.equal(catRange.rangeTiles.size, 36);
  assert.equal(catRange.blindSpotTiles.size, 4);
  assert.equal(catRange.blindSpotTiles.has('8,7'), true);
  assert.equal(catRange.rangeTiles.has('8,7'), false);
  assert.equal(catRange.rangeTiles.has('8,4'), true); // dist 4
  assert.equal(catRange.rangeTiles.has('8,3'), false); // dist 5 (no post-move hypothetical tiles!)

  // 2. Archer at (8,8): Range 2..3 diamond from current position ONLY (8+12 = 20 tiles), 4 blind-spot tiles at dist 1
  const archRange = getStandingAttackRange(s, 902, false);
  assert.ok(archRange);
  assert.equal(archRange.minRange, 2);
  assert.equal(archRange.maxRange, 3);
  assert.equal(archRange.rangeTiles.size, 20);
  assert.equal(archRange.blindSpotTiles.size, 4);
  assert.equal(archRange.rangeTiles.has('8,5'), true); // dist 3
  assert.equal(archRange.rangeTiles.has('8,4'), false); // dist 4

  // 3. Infantry (Spearman) at (8,8): STRICTLY the 4 orthogonally adjacent tiles (Range 1) — zero hypothetical post-move squares!
  const infRange = getStandingAttackRange(s, 903, false);
  assert.ok(infRange);
  assert.equal(infRange.minRange, 1);
  assert.equal(infRange.maxRange, 1);
  assert.equal(infRange.rangeTiles.size, 4);
  assert.equal(infRange.blindSpotTiles.size, 0);
  assert.deepEqual(
    [...infRange.rangeTiles].sort(),
    ['7,8', '8,7', '8,9', '9,8'].sort()
  );

  // 4. 0-Attack Transport (Wagon) returns null
  assert.equal(getStandingAttackRange(s, 904, false), null);

  // 5. Guard Tower at (6,6): Range 1..3 (4+8+12 = 24 tiles), 0 blind-spot tiles
  s.buildings.push({ id: 990, x: 6, y: 6, team: 1, faction: 'egyptians', type: 'tower', hp: 15, maxHp: 15, acted: false });
  const towRange = getStandingAttackRange(s, 990, true);
  assert.ok(towRange);
  assert.equal(towRange.rangeTiles.size, 24);
  assert.equal(towRange.blindSpotTiles.size, 0);

  // 6. Post-move Wait commit lifecycle: moving sets moved=true, acted=false; committing Wait sets acted=true
  const mv = moveUnit(s, 905, 5, 4);
  assert.equal(mv.ok, true);
  const v = s.units.find(u => u.id === 905);
  assert.equal(v.moved, true);
  assert.equal(v.acted, false);
  assert.equal(waitUnit(s, 905), true);
  assert.equal(v.acted, true);
});

test('DEC-033: Explicit Terrain-Specific Civilian Harvesting (Chop Wood / Hunt / Harvest / Mine Gold), Wait without Harvesting & Persistent Auto-Repeat until Moved or Stopped', () => {
  const s = createGameState({ fogOfWar: false, mapSize: 'small', seed: 933 });
  for (let y = 0; y < s.size; y++) {
    for (let x = 0; x < s.size; x++) {
      s.grid[y][x] = 'prairie';
      s.tileCharges[y][x] = 0;
    }
  }

  s.grid[5][4] = 'forest';
  s.tileCharges[5][4] = 10;
  s.grid[5][5] = 'mountain';
  s.tileCharges[5][5] = 10;
  s.grid[5][6] = 'food_deer';
  s.tileCharges[5][6] = 10;
  s.grid[5][7] = 'food_bunnies';
  s.tileCharges[5][7] = 10;
  s.grid[5][8] = 'food';
  s.tileCharges[5][8] = 10;
  s.grid[5][9] = 'mountain_plain';

  s.units = [
    { id: 3301, x: 4, y: 6, team: 1, faction: 'egyptians', type: 'villager', hp: 10, maxHp: 10, moved: false, acted: false, harvesting: false, cargo: [] },
    { id: 3302, x: 14, y: 1, team: 2, faction: 'greeks', type: 'villager', hp: 10, maxHp: 10, moved: false, acted: false, harvesting: false, cargo: [] }
  ];
  const v = s.units[0];

  // 1. Exact terrain-specific action labels
  v.x = 4; v.y = 5;
  assert.equal(getVillagerHarvestOption(s, v.id)?.actionLabel, 'Chop Wood');
  v.x = 5; v.y = 5;
  assert.equal(getVillagerHarvestOption(s, v.id)?.actionLabel, 'Mine Gold');
  v.x = 6; v.y = 5;
  assert.equal(getVillagerHarvestOption(s, v.id)?.actionLabel, 'Hunt');
  v.x = 7; v.y = 5;
  assert.equal(getVillagerHarvestOption(s, v.id)?.actionLabel, 'Hunt');
  v.x = 8; v.y = 5;
  assert.equal(getVillagerHarvestOption(s, v.id)?.actionLabel, 'Harvest');
  v.x = 9; v.y = 5;
  assert.equal(getVillagerHarvestOption(s, v.id), null);

  // 2. Moving onto Forest and clicking Wait (or clicking off) does NOT harvest anything!
  v.x = 4; v.y = 6;
  assert.equal(moveUnit(s, v.id, 4, 5).ok, true);
  assert.equal(waitUnit(s, v.id), true);
  assert.equal(v.harvesting, false);
  assert.equal(describeUnitActivity(s, v).mapBadge, null);
  assert.equal(getProjectedIncome(s, 1).wood, 0);

  const woodBeforeIdle = s.players[1].resources.wood;
  endTurn(s); // AI
  endTurn(s); // Player Day 2
  assert.equal(s.players[1].resources.wood, woodBeforeIdle);
  assert.equal(getTileCharges(s, 4, 5), 10); // Untouched 10/10!

  // Also verify an idle non-harvesting Villager on a partially harvested tile does NOT block +3 nature recovery
  s.tileCharges[5][4] = 6;
  s.day = 10;
  advanceNatureCycleOnNewDay(s);
  assert.equal(getTileCharges(s, 4, 5), 9);

  // 3. Clicking Chop Wood starts persistent auto-repeating harvesting across multiple turns without repeating
  const startRes = startVillagerHarvest(s, v.id);
  assert.equal(startRes.ok, true);
  assert.equal(startRes.option.actionLabel, 'Chop Wood');
  assert.equal(v.harvesting, true);
  assert.equal(v.acted, true);
  assert.equal(describeUnitActivity(s, v).mapBadge, '🪵');
  assert.equal(getProjectedIncome(s, 1).wood, 1);

  // Serialization preserves harvesting: true vs false
  const roundTrip = deserializeGameState(serializeGameState(s));
  assert.equal(roundTrip.units.find(u => u.id === v.id).harvesting, true);
  assert.equal(roundTrip.units.find(u => u.id === 3302).harvesting, false);

  // Advance 3 consecutive full turns WITHOUT touching the Villager -> harvests +3 Wood automatically!
  const woodStart = s.players[1].resources.wood;
  for (let i = 0; i < 3; i++) {
    endTurn(s);
    endTurn(s);
  }
  assert.equal(s.players[1].resources.wood, woodStart + 3);
  assert.equal(getTileCharges(s, 4, 5), 6);
  assert.equal(v.harvesting, true);

  // 4. Clicking Wait on the Villager stops harvesting while remaining on the Forest square
  assert.equal(waitUnit(s, v.id), true);
  assert.equal(v.harvesting, false);
  const woodAfterStop = s.players[1].resources.wood;
  endTurn(s);
  endTurn(s);
  assert.equal(s.players[1].resources.wood, woodAfterStop);
  assert.equal(getTileCharges(s, 4, 5), 6);

  // 5. Moving an actively harvesting Villager to another resource square stops the previous harvest until explicitly ordered again
  assert.equal(startVillagerHarvest(s, v.id).ok, true);
  assert.equal(v.harvesting, true);
  endTurn(s);
  endTurn(s);
  assert.equal(moveUnit(s, v.id, 5, 5).ok, true); // Move from Forest (4,5) to Gold Mountain (5,5)
  assert.equal(v.harvesting, false);
  assert.equal(waitUnit(s, v.id), true);
  const coinBefore = s.players[1].resources.coin;
  endTurn(s);
  endTurn(s);
  assert.equal(s.players[1].resources.coin, coinBefore); // Sat idle on Gold Mountain!

  // Now command Mine Gold with 1 charge left -> harvests +1 Coin and clears harvesting=false upon 0/10 depletion
  s.tileCharges[5][5] = 1;
  assert.equal(startVillagerHarvest(s, v.id).option.actionLabel, 'Mine Gold');
  endTurn(s);
  endTurn(s);
  assert.equal(s.players[1].resources.coin, coinBefore + 1);
  assert.equal(s.grid[5][5], 'mountain_plain');
  assert.equal(v.harvesting, false);
});

test('DEC-034: getPopulationRoster Idle:Used ratios, 0-count omission, Wagon passengers as used, Guard Towers & Option A 3-case subtitles', () => {
  const s = createGameState({ fogOfWar: false, mapSize: 'small', seed: 934 });

  // 1. Prompt Scenario: 5 Civilians all chopping wood (0:5), 2 Archers (1 unmoved, 1 moved -> 1:1), 3 Spearmen all attacked (0:3)
  s.units = [
    { id: 3401, x: 1, y: 10, team: 1, faction: 'egyptians', type: 'villager', hp: 10, maxHp: 10, moved: false, acted: false, harvesting: true, cargo: [] },
    { id: 3402, x: 2, y: 10, team: 1, faction: 'egyptians', type: 'villager', hp: 10, maxHp: 10, moved: false, acted: false, harvesting: true, cargo: [] },
    { id: 3403, x: 3, y: 10, team: 1, faction: 'egyptians', type: 'villager', hp: 10, maxHp: 10, moved: false, acted: false, harvesting: true, cargo: [] },
    { id: 3404, x: 4, y: 10, team: 1, faction: 'egyptians', type: 'villager', hp: 10, maxHp: 10, moved: false, acted: false, harvesting: true, cargo: [] },
    { id: 3405, x: 5, y: 10, team: 1, faction: 'egyptians', type: 'villager', hp: 10, maxHp: 10, moved: false, acted: false, harvesting: true, cargo: [] },
    { id: 3406, x: 6, y: 10, team: 1, faction: 'egyptians', type: 'archer', hp: 10, maxHp: 10, moved: false, acted: false, cargo: [] },
    { id: 3407, x: 7, y: 10, team: 1, faction: 'egyptians', type: 'archer', hp: 10, maxHp: 10, moved: true, acted: true, cargo: [] },
    { id: 3408, x: 8, y: 10, team: 1, faction: 'egyptians', type: 'spearman', hp: 10, maxHp: 10, moved: true, acted: true, cargo: [] },
    { id: 3409, x: 9, y: 10, team: 1, faction: 'egyptians', type: 'spearman', hp: 10, maxHp: 10, moved: true, acted: true, cargo: [] },
    { id: 3410, x: 10, y: 10, team: 1, faction: 'egyptians', type: 'spearman', hp: 10, maxHp: 10, moved: true, acted: true, cargo: [] },
    { id: 3499, x: 14, y: 1, team: 2, faction: 'greeks', type: 'villager', hp: 10, maxHp: 10, moved: false, acted: false, harvesting: false, cargo: [] }
  ];

  const r1 = getPopulationRoster(s, 1);
  // Strictly 3 rows — zero-count Knights, Scouts, Cavalry, Wagons, Catapults, Rams, Donkey, and Guard Towers are omitted!
  assert.deepEqual(
    r1.map(r => ({ key: r.key, idle: r.idle, used: r.used, subtitle: r.subtitle })),
    [
      { key: 'villager', idle: 0, used: 5, subtitle: 'All 5 working' },
      { key: 'spearman', idle: 0, used: 3, subtitle: 'All 3 used' },
      { key: 'archer', idle: 1, used: 1, subtitle: '1 ready · 1 used' }
    ]
  );
  assert.equal(r1.find(r => r.key === 'archer').idleTargets[0].id, 3406);

  // 2. Add 1 idle Civilian (making 1:5), 2 ready Cavalry (All 2 ready), 1 ready Wagon carrying 1 Knight + 1 Spearman inside (passengers = used),
  //    1 live Trade Donkey (0:1 Auto-caravan), and 2 Guard Towers (1 ready, 1 fired -> 1:1)
  s.units.push(
    { id: 3411, x: 1, y: 11, team: 1, faction: 'egyptians', type: 'villager', hp: 10, maxHp: 10, moved: false, acted: false, harvesting: false, cargo: [] },
    { id: 3412, x: 2, y: 11, team: 1, faction: 'egyptians', type: 'cavalry', hp: 10, maxHp: 10, moved: false, acted: false, cargo: [] },
    { id: 3413, x: 3, y: 11, team: 1, faction: 'egyptians', type: 'cavalry', hp: 10, maxHp: 10, moved: false, acted: false, cargo: [] },
    {
      id: 3414,
      x: 4,
      y: 11,
      team: 1,
      faction: 'egyptians',
      type: 'wagon',
      hp: 10,
      maxHp: 10,
      moved: false,
      acted: false,
      cargo: [
        { id: 3415, team: 1, faction: 'egyptians', type: 'knight', hp: 9, maxHp: 10, moved: false, acted: false, cargo: [] },
        { id: 3416, team: 1, faction: 'egyptians', type: 'spearman', hp: 8, maxHp: 10, moved: false, acted: false, cargo: [] }
      ]
    },
    { id: 3417, x: 5, y: 11, team: 1, faction: 'egyptians', type: 'donkey', hp: 5, maxHp: 5, moved: true, acted: true, cargo: [] }
  );
  s.buildings.push(
    { id: 3501, x: 6, y: 11, team: 1, faction: 'egyptians', type: 'tower', hp: 15, maxHp: 15, acted: false, underConstruction: false },
    { id: 3502, x: 7, y: 11, team: 1, faction: 'egyptians', type: 'tower', hp: 15, maxHp: 15, acted: true, underConstruction: false }
  );

  const r2 = getPopulationRoster(s, 1);
  assert.deepEqual(
    r2.map(r => ({ key: r.key, idle: r.idle, used: r.used, subtitle: r.subtitle })),
    [
      { key: 'villager', idle: 1, used: 5, subtitle: '1 idle · 5 working' },
      { key: 'spearman', idle: 0, used: 4, subtitle: 'All 4 used' }, // 3 on map + 1 inside Wagon
      { key: 'archer', idle: 1, used: 1, subtitle: '1 ready · 1 used' },
      { key: 'knight', idle: 0, used: 1, subtitle: '1 used' }, // passenger inside Wagon counted as used!
      { key: 'cavalry', idle: 2, used: 0, subtitle: 'All 2 ready' },
      { key: 'wagon', idle: 1, used: 0, subtitle: '1 ready' },
      { key: 'donkey', idle: 0, used: 1, subtitle: 'Auto-caravan' },
      { key: 'tower', idle: 1, used: 1, subtitle: '1 ready · 1 used' }
    ]
  );

  // Sum of all roster rows equals total population usage 100%
  const sumRosterPop = r2.reduce((acc, row) => acc + row.total, 0);
  assert.equal(sumRosterPop, countTeamPopulation(s, 1));
  assert.equal(r2.find(r => r.key === 'tower').idleTargets[0].id, 3501);
});

test('DEC-036 & DEC-037: One-Tap Move & Attack best-cover approach and Pre-Action Undo Move', () => {
  const s = createGameState({
    playerFaction: 'egyptians',
    aiFaction: 'greeks',
    mapSize: 'small',
    fogOfWar: false,
    seed: 137
  });
  for (let y = 0; y < s.size; y++) {
    for (let x = 0; x < s.size; x++) {
      s.grid[y][x] = 'prairie';
    }
  }
  s.units = [];
  s.buildings = s.buildings.filter(b => b.type === 'hq');

  // Set up Forest (2-star cover) at (5,4) and Prairie (1-star) at (4,5) adjacent to enemy Spearman at (5,5)
  s.grid[4][5] = 'forest';

  const myKnight = {
    id: 4001,
    x: 3,
    y: 5,
    team: 1,
    faction: 'egyptians',
    type: 'knight',
    hp: 10,
    maxHp: 10,
    moved: false,
    acted: false,
    cargo: []
  };
  const enemySpear = {
    id: 4002,
    x: 5,
    y: 5,
    team: 2,
    faction: 'greeks',
    type: 'spearman',
    hp: 10,
    maxHp: 10,
    moved: false,
    acted: false,
    cargo: []
  };
  const myArcher = {
    id: 4003,
    x: 2,
    y: 5,
    team: 1,
    faction: 'egyptians',
    type: 'archer',
    hp: 10,
    maxHp: 10,
    moved: false,
    acted: false,
    cargo: []
  };
  const myWagon = {
    id: 4004,
    x: 3,
    y: 6,
    team: 1,
    faction: 'egyptians',
    type: 'wagon',
    hp: 10,
    maxHp: 10,
    moved: false,
    acted: false,
    cargo: []
  };
  const farEnemy = {
    id: 4005,
    x: 11,
    y: 5,
    team: 2,
    faction: 'greeks',
    type: 'spearman',
    hp: 10,
    maxHp: 10,
    moved: false,
    acted: false,
    cargo: []
  };
  s.units.push(myKnight, enemySpear, myArcher, myWagon, farEnemy);

  // 1. Knight (Move 4) prefers Forest (5,4, cover 2) over closer Prairie (4,5, cover 1)
  const app = findBestMoveAndAttackApproach(s, 4001, 5, 5);
  assert.ok(app, 'Knight should find Move & Attack approach to enemy Spearman');
  assert.equal(app.moveX, 5);
  assert.equal(app.moveY, 4);
  assert.equal(app.coverStars, 2);
  assert.ok(app.path.length >= 2);
  assert.deepEqual(app.path[0], [3, 5]);
  assert.deepEqual(app.path[app.path.length - 1], [5, 4]);
  assert.ok(app.forecast && app.forecast.damage > 0);
  // Original knight coordinates must remain untouched by forecast calculation
  assert.equal(myKnight.x, 3);
  assert.equal(myKnight.y, 5);

  // 2. When cover is tied (remove Forest), Knight breaks ties by shortest walk distance -> (4,5)
  s.grid[4][5] = 'prairie';
  const appTie = findBestMoveAndAttackApproach(s, 4001, 5, 5);
  assert.ok(appTie);
  assert.equal(appTie.moveX, 4);
  assert.equal(appTie.moveY, 5);

  // 3. Guardrails: Ranged Archer, 0-power Wagon, and out-of-reach enemy return null
  assert.equal(findBestMoveAndAttackApproach(s, 4003, 5, 5), null);
  assert.equal(findBestMoveAndAttackApproach(s, 4004, 5, 5), null);
  assert.equal(findBestMoveAndAttackApproach(s, 4001, 11, 5), null);

  // 4. Works against Enemy Buildings as well
  const enemyHouse = {
    id: 4101,
    x: 6,
    y: 6,
    team: 2,
    faction: 'greeks',
    type: 'house',
    hp: 10,
    maxHp: 10,
    acted: false,
    underConstruction: false
  };
  s.buildings.push(enemyHouse);
  const appBldg = findBestMoveAndAttackApproach(s, 4001, 6, 6);
  assert.ok(appBldg, 'Melee unit should support One-Tap Move & Attack on enemy buildings');
  assert.equal(appBldg.targetX, 6);
  assert.equal(appBldg.targetY, 6);
  assert.equal(appBldg.forecast.isBuilding, true);

  // 5. DEC-037: Undo Move restores Villager position, moved=false, acted=false, and prior harvesting state
  s.grid[7][2] = 'forest';
  const vil = {
    id: 4006,
    x: 2,
    y: 7,
    team: 1,
    faction: 'egyptians',
    type: 'villager',
    hp: 10,
    maxHp: 10,
    moved: false,
    acted: false,
    harvesting: true,
    cargo: []
  };
  s.units.push(vil);
  const mv = moveUnit(s, 4006, 4, 7);
  assert.equal(mv.ok, true);
  assert.equal(vil.x, 4);
  assert.equal(vil.y, 7);
  assert.equal(vil.moved, true);
  assert.equal(vil.acted, false);
  assert.equal(vil.harvesting, false);

  const undid = undoUnitMove(s, 4006, 2, 7, true);
  assert.equal(undid.ok, true);
  assert.equal(vil.x, 2);
  assert.equal(vil.y, 7);
  assert.equal(vil.moved, false);
  assert.equal(vil.acted, false);
  assert.equal(vil.harvesting, true);

  // 6. Undo Move is rejected once unit has acted (e.g. Wait)
  moveUnit(s, 4006, 4, 7);
  waitUnit(s, 4006);
  const blockedUndo = undoUnitMove(s, 4006, 2, 7, true);
  assert.equal(blockedUndo.ok, false);
});

test('DEC-038: Build over Forest/Orchard/Deer/Bunnies (clears to Plains) & 1.30x Medium Global Carrying Capacity (45% sprout)', () => {
  assert.equal(NATURE_SPAWN_CHANCE, 0.45);
  assert.equal(NATURE_CARRYING_CAPACITY_MULT, 1.3);

  const s = createGameState({
    playerFaction: 'egyptians',
    aiFaction: 'greeks',
    mapSize: 'small',
    seed: 202
  });
  s.players[1].resources = { meat: 50, wood: 50, coin: 50 };
  s.buildings = s.buildings.filter(b => b.type === 'hq');
  s.units = [];

  // 1. Civilians can build on forest, food (Orchard), food_deer, and food_bunnies, clearing each to prairie
  const buildableNatureTerrains = ['forest', 'food', 'food_deer', 'food_bunnies'];
  buildableNatureTerrains.forEach((tId, idx) => {
    const x = 3 + idx * 2;
    const y = 6;
    s.grid[y][x] = tId;
    s.tileCharges[y][x] = MAX_RESOURCE_CHARGES;
    const v = {
      id: 5000 + idx,
      x,
      y,
      team: 1,
      faction: 'egyptians',
      type: 'villager',
      hp: 10,
      maxHp: 10,
      moved: false,
      acted: false,
      cargo: []
    };
    s.units.push(v);
    const opts = getBuildableByVillager(s, v.id);
    assert.ok(opts.includes('house'), `Villager should be able to build House on ${tId}`);
    assert.ok(opts.includes('barracks'), `Villager should be able to build Barracks on ${tId}`);
    const res = startVillagerBuild(s, v.id, 'house');
    assert.equal(res.ok, true);
    assert.equal(res.clearedNature, true);
    assert.equal(res.clearedTerrain, tId);
    assert.equal(s.grid[y][x], 'prairie');
    assert.equal(getTileCharges(s, x, y), 0);
  });

  // Mountains & Water remain non-buildable
  s.grid[8][3] = 'mountain';
  s.grid[8][5] = 'mountain_rock';
  s.grid[8][7] = 'water';
  const vMtn = { id: 5010, x: 3, y: 8, team: 1, faction: 'egyptians', type: 'villager', hp: 10, maxHp: 10, moved: false, acted: false, cargo: [] };
  const vRock = { id: 5011, x: 5, y: 8, team: 1, faction: 'egyptians', type: 'villager', hp: 10, maxHp: 10, moved: false, acted: false, cargo: [] };
  s.units.push(vMtn, vRock);
  assert.deepEqual(getBuildableByVillager(s, 5010), []);
  assert.deepEqual(getBuildableByVillager(s, 5011), []);

  // 2. Global Carrying Capacity (Medium 1.30x initial count per category) caps Forest & Food proliferation
  const capState = createGameState({
    playerFaction: 'egyptians',
    aiFaction: 'greeks',
    mapSize: 'small',
    seed: 303
  });
  for (let y = 0; y < capState.size; y++) {
    for (let x = 0; x < capState.size; x++) {
      capState.grid[y][x] = 'prairie';
      capState.tileCharges[y][x] = 0;
      capState.babyTurns[y][x] = 0;
    }
  }
  capState.buildings = [];
  capState.units = [];
  // Set initial counts = 4 each -> Medium cap = Math.ceil(4 * 1.30) = 6 each
  capState.natureInitialCounts = { forest: 4, food: 4 };
  // Place 6 full-charge Forests (already at cap 6) and 4 full-charge Deer (2 slots below cap 6)
  const forestCoords = [[2, 2], [5, 2], [8, 2], [11, 2], [2, 5], [5, 5]];
  for (const [fx, fy] of forestCoords) {
    capState.grid[fy][fx] = 'forest';
    capState.tileCharges[fy][fx] = MAX_RESOURCE_CHARGES;
  }
  const foodCoords = [[2, 9], [5, 9], [8, 9], [11, 9]];
  for (const [dx, dy] of foodCoords) {
    capState.grid[dy][dx] = 'food_deer';
    capState.tileCharges[dy][dx] = MAX_RESOURCE_CHARGES;
  }

  // Run multiple Day-5 cycles to give RNG plenty of chances
  for (let cycle = 0; cycle < 5; cycle++) {
    capState.day = 5 + cycle * 10;
    advanceNatureCycleOnNewDay(capState);
  }
  const afterCounts = countNatureCategoryTiles(capState.grid);
  assert.equal(afterCounts.forest, 6, 'Forest at 1.30x cap (6) must not sprout any additional babies');
  assert.ok(afterCounts.food <= 6, 'Food must never exceed 1.30x cap (6)');
  assert.equal(afterCounts.food, 6, 'Food below cap (4 -> 6) should sprout up to cap 6 and then stop');

  // 3. natureInitialCounts persists across Save/Load round-trip
  const rt = deserializeGameState(serializeGameState(capState));
  assert.deepEqual(rt.natureInitialCounts, { forest: 4, food: 4 });
});

test('DEC-039: Regiment Multi-Unit Selection, Elastic March, Column Non-Collapse, River Guard, Option 3A Queue & Undo March', () => {
  const s = createGameState({
    playerFaction: 'egyptians',
    aiFaction: 'greeks',
    mapSize: 'small',
    fogOfWar: false,
    seed: 404
  });
  for (let y = 0; y < s.size; y++) {
    for (let x = 0; x < s.size; x++) {
      s.grid[y][x] = 'prairie';
    }
  }
  s.buildings = [];
  s.units = [];

  const uScout = { id: 6001, x: 4, y: 6, team: 1, faction: 'egyptians', type: 'scout', hp: 10, maxHp: 10, moved: false, acted: false, cargo: [] };
  const uKnight = { id: 6002, x: 4, y: 7, team: 1, faction: 'egyptians', type: 'knight', hp: 10, maxHp: 10, moved: false, acted: false, cargo: [] };
  const uSpear = { id: 6003, x: 4, y: 8, team: 1, faction: 'egyptians', type: 'spearman', hp: 10, maxHp: 10, moved: false, acted: false, cargo: [] };
  const uDonkey = { id: 6004, x: 5, y: 6, team: 1, faction: 'egyptians', type: 'donkey', hp: 5, maxHp: 5, moved: false, acted: false, cargo: [] };
  const uFar = { id: 6005, x: 12, y: 6, team: 1, faction: 'egyptians', type: 'spearman', hp: 10, maxHp: 10, moved: false, acted: false, cargo: [] };
  s.units.push(uScout, uKnight, uSpear, uDonkey, uFar);

  // 1. Selection guardrails: Donkey excluded, >5 tiles excluded, valid nearby units accepted
  assert.equal(canAddUnitToRegiment(s, [6001], 6004).ok, false);
  assert.equal(canAddUnitToRegiment(s, [6001], 6005).ok, false);
  assert.equal(canAddUnitToRegiment(s, [6001], 6002).ok, true);
  assert.equal(canAddUnitToRegiment(s, [6001, 6002], 6003).ok, true);

  // 2. Shared movement cap = min(Scout 5, Knight 4, Spearman 3) = 3!
  const reach = getRegimentReachableTiles(s, [6001, 6002, 6003]);
  assert.equal(reach.minMove, 3);
  assert.equal(reach.validRallyTiles.has('7,6'), true);  // 3 tiles east -> valid
  assert.equal(reach.validRallyTiles.has('8,6'), false); // 4 tiles east -> blocked by Spearman's Move 3!

  // 3. Open ground keeps exact 3-unit vertical line formation
  const openPlan = planRegimentMarch(s, [6001, 6002, 6003], 7, 6);
  assert.ok(openPlan);
  const byId = new Map(openPlan.moves.map(m => [m.unitId, m]));
  assert.deepEqual([byId.get(6001).toX, byId.get(6001).toY], [7, 6]);
  assert.deepEqual([byId.get(6002).toX, byId.get(6002).toY], [7, 7]);
  assert.deepEqual([byId.get(6003).toX, byId.get(6003).toY], [7, 8]);

  // 4. Elastic obstacle flow: Mountain on Knight's exact slot (7,7) -> Knight flows around while Scout & Spearman hold exact slots
  s.grid[7][7] = 'mountain';
  const elasticPlan = planRegimentMarch(s, [6001, 6002, 6003], 7, 6);
  assert.ok(elasticPlan, 'Elastic regiment should flow around a single Mountain obstacle');
  const eById = new Map(elasticPlan.moves.map(m => [m.unitId, m]));
  assert.deepEqual([eById.get(6001).toX, eById.get(6001).toY], [7, 6]);
  assert.deepEqual([eById.get(6003).toX, eById.get(6003).toY], [7, 8]);
  assert.notDeepEqual([eById.get(6002).toX, eById.get(6002).toY], [7, 7]);
  assert.equal(Math.abs(eById.get(6002).toX - 7) + Math.abs(eById.get(6002).toY - 7), 1);
  s.grid[7][7] = 'prairie';

  // 5. Hard Rule #3: Column march of 2 damaged same-type Spearmen NEVER merges/collapses them!
  const colLead = { id: 6010, x: 2, y: 2, team: 1, faction: 'egyptians', type: 'spearman', hp: 4, maxHp: 10, moved: false, acted: false, cargo: [] };
  const colTrail = { id: 6011, x: 1, y: 2, team: 1, faction: 'egyptians', type: 'spearman', hp: 5, maxHp: 10, moved: false, acted: false, cargo: [] };
  s.units.push(colLead, colTrail);
  const colPlan = planRegimentMarch(s, [6010, 6011], 3, 2);
  assert.ok(colPlan);
  const colRes = executeRegimentMarch(s, colPlan);
  assert.equal(colRes.ok, true);
  assert.equal(getUnitAt(s, 3, 2)?.id, 6010);
  assert.equal(getUnitAt(s, 2, 2)?.id, 6011);
  assert.equal(colLead.hp, 4);
  assert.equal(colTrail.hp, 5);

  // 6. Edge Case #4: River stranding guard (Catapult cannot cross Water -> rallying across river is rejected!)
  const sRiv = createGameState({ fogOfWar: false, mapSize: 'small', seed: 405 });
  for (let y = 0; y < sRiv.size; y++) {
    for (let x = 0; x < sRiv.size; x++) {
      sRiv.grid[y][x] = x === 6 ? 'water' : 'prairie';
    }
  }
  sRiv.buildings = [];
  sRiv.units = [
    { id: 6101, x: 5, y: 5, team: 1, faction: 'egyptians', type: 'spearman', hp: 10, maxHp: 10, moved: false, acted: false, cargo: [] },
    { id: 6102, x: 5, y: 6, team: 1, faction: 'egyptians', type: 'catapult', hp: 10, maxHp: 10, moved: false, acted: false, cargo: [] }
  ];
  assert.equal(planRegimentMarch(sRiv, [6101, 6102], 7, 5), null, 'Must reject cross-river rally that strands Catapult');

  // 7. Option 3A Post-March Queue + Edge Cases #1 (Ranged Wait) & #2 (Villager Queued) + Undo March
  const sQ = createGameState({ fogOfWar: false, mapSize: 'small', seed: 406 });
  for (let y = 0; y < sQ.size; y++) {
    for (let x = 0; x < sQ.size; x++) {
      sQ.grid[y][x] = 'prairie';
    }
  }
  sQ.buildings = [];
  sQ.grid[4][3] = 'forest';
  const qSpear = { id: 6201, x: 3, y: 2, team: 1, faction: 'egyptians', type: 'spearman', hp: 10, maxHp: 10, moved: false, acted: false, cargo: [] };
  const qArcher = { id: 6202, x: 3, y: 3, team: 1, faction: 'egyptians', type: 'archer', hp: 10, maxHp: 10, moved: false, acted: false, cargo: [] };
  const qVil = { id: 6203, x: 3, y: 4, team: 1, faction: 'egyptians', type: 'villager', hp: 10, maxHp: 10, moved: false, acted: false, harvesting: true, cargo: [] };
  const qKnight = { id: 6204, x: 2, y: 5, team: 1, faction: 'egyptians', type: 'knight', hp: 10, maxHp: 10, moved: false, acted: false, cargo: [] };
  const qEnemy = { id: 6299, x: 6, y: 2, team: 2, faction: 'greeks', type: 'spearman', hp: 10, maxHp: 10, moved: false, acted: false, cargo: [] };
  sQ.units = [qSpear, qArcher, qVil, qKnight, qEnemy];

  // Rally to (5,2) (2 tiles east): Spearman lands at (5,2) adjacent to enemy (6,2), Archer at (5,3), Villager at (5,4), Knight at (4,5)
  const qPlan = planRegimentMarch(sQ, [6201, 6202, 6203, 6204], 5, 2);
  assert.ok(qPlan);
  const qRes = executeRegimentMarch(sQ, qPlan);
  assert.equal(qRes.ok, true);
  // Archer (ranged Move-or-Fire) and Knight (no adjacent enemy) finish immediately as Wait (acted = true)
  assert.equal(qArcher.acted, true);
  assert.equal(qKnight.acted, true);
  // Spearman (enemy adjacent) and Villager (buildable Plains) are queued (acted = false)!
  assert.equal(qSpear.acted, false);
  assert.equal(qVil.acted, false);
  assert.equal(qVil.harvesting, false);
  assert.deepEqual([...qRes.actionQueue].sort((a, b) => a - b), [6201, 6203]);

  // Undo March reverts ALL 4 units (including auto-waited Archer & Knight) and restores Villager harvesting!
  const undoRes = undoRegimentMarch(sQ, qRes.undoRecords);
  assert.equal(undoRes.ok, true);
  assert.equal(undoRes.restoredCount, 4);
  assert.deepEqual([qSpear.x, qSpear.y, qSpear.moved, qSpear.acted], [3, 2, false, false]);
  assert.deepEqual([qArcher.x, qArcher.y, qArcher.moved, qArcher.acted], [3, 3, false, false]);
  assert.deepEqual([qVil.x, qVil.y, qVil.moved, qVil.acted, qVil.harvesting], [3, 4, false, false, true]);
  assert.deepEqual([qKnight.x, qKnight.y, qKnight.moved, qKnight.acted], [2, 5, false, false]);

  // 8. Fog-of-War Forest Ambush halts ambushed lead unit AND halts trailing regiment member cleanly
  const sAmb = createGameState({ fogOfWar: true, mapSize: 'small', seed: 407 });
  for (let y = 0; y < sAmb.size; y++) {
    for (let x = 0; x < sAmb.size; x++) {
      sAmb.grid[y][x] = 'prairie';
    }
  }
  sAmb.buildings = [];
  sAmb.grid[5][6] = 'forest';
  const aLead = { id: 6301, x: 4, y: 5, team: 1, faction: 'egyptians', type: 'spearman', hp: 10, maxHp: 10, moved: false, acted: false, cargo: [] };
  const aTrail = { id: 6302, x: 3, y: 5, team: 1, faction: 'egyptians', type: 'spearman', hp: 10, maxHp: 10, moved: false, acted: false, cargo: [] };
  const hiddenEnemy = { id: 6399, x: 6, y: 5, team: 2, faction: 'greeks', type: 'spearman', hp: 10, maxHp: 10, moved: false, acted: false, cargo: [] };
  sAmb.units = [aLead, aTrail, hiddenEnemy];

  const ambPlan = planRegimentMarch(sAmb, [6301, 6302], 7, 5);
  assert.ok(ambPlan, 'Hidden Forest enemy should not leak in Fog-of-War planning');
  const ambRes = executeRegimentMarch(sAmb, ambPlan);
  assert.equal(ambRes.ok, true);
  assert.equal(ambRes.ambushed, true);
  assert.equal(ambRes.ambushedUnitId, 6301);
  assert.deepEqual([aLead.x, aLead.y, aLead.acted], [5, 5, true]);
  assert.deepEqual([aTrail.x, aTrail.y, aTrail.moved, aTrail.acted], [3, 5, false, false]);
});
// Helper: advance N full days (P1 -> AI -> P1)
function advanceFullDays(state, days) {
  for (let i = 0; i < days; i++) {
    endTurn(state); // P1 -> P2
    endTurn(state); // P2 -> P1 (next day)
  }
}

test('Grand Academy: uniqueOnce build, Scrolls 5d->10d cadence, 1d/2d research durations & Library of Alexandria permanent destruction', () => {
  const s = createGameState({ fogOfWar: false, mapSize: 'small', seed: 2026 });
  for (let y = 0; y < s.size; y++) {
    for (let x = 0; x < s.size; x++) s.grid[y][x] = 'prairie';
  }
  s.players[1].resources = { meat: 30, wood: 30, coin: 30 };
  s.players[2].resources = { meat: 30, wood: 30, coin: 30 };
  const [v1, v2] = s.units.filter(u => u.team === 1 && u.type === 'villager');
  v1.x = 5; v1.y = 10;
  v2.x = 6; v2.y = 10;

  // Before building: 0 Scrolls, cannot research
  assert.equal(getGrandAcademyStatus(s, 1).scrolls, 0);
  assert.equal(canResearchTech(s, 1, 'eco_1').ok, false);
  assert.equal(isBuildingUnlockedForTeam(s, 1, 'grand_academy'), true);

  // Build Grand Academy (5W/4C) -> uniqueOnce prevents queuing a 2nd one simultaneously
  const b1 = startVillagerBuild(s, v1.id, 'grand_academy');
  assert.equal(b1.ok, true);
  assert.equal(b1.building.maxHp, 15);
  assert.equal(BUILDING_TYPES.grand_academy.armor, 3);
  assert.equal(isBuildingUnlockedForTeam(s, 1, 'grand_academy'), false);
  assert.equal(startVillagerBuild(s, v2.id, 'grand_academy').ok, false);

  // Day 2: Grand Academy completes! Awards 1 Scroll immediately and starts the 3-day early Scroll clock (DEC-041)
  advanceFullDays(s, 1);
  const ac = s.buildings.find(b => b.team === 1 && b.type === 'grand_academy');
  assert.ok(ac && !ac.underConstruction);
  assert.equal(demolishBuilding(s, 1, ac.x, ac.y).ok, false); // Cannot self-demolish
  let st = getGrandAcademyStatus(s, 1);
  assert.equal(st.standing, true);
  assert.equal(st.scrolls, 1);
  assert.equal(st.scrollsEarned, 1);
  assert.equal(st.nextCadenceDays, 3);
  assert.equal(st.daysUntilScroll, 3);
  assert.equal(s.turnEvents.some(ev => ev.type === 'academy_complete'), true);

  // Prerequisite enforced: cannot jump to eco_2 before eco_1
  assert.equal(canResearchTech(s, 1, 'eco_2').ok, false);

  // Start eco_1 (Tier 1 -> 1 day duration), spends 1 Scroll
  const r1 = startResearch(s, 1, 'eco_1');
  assert.equal(r1.ok, true);
  assert.equal(r1.daysLeft, 1);
  assert.equal(getGrandAcademyStatus(s, 1).scrolls, 0);

  // Complete eco_1 on Day 3
  advanceFullDays(s, 1);
  assert.equal(hasTech(s, 1, 'eco_1'), true);
  assert.equal(s.turnEvents.some(ev => ev.type === 'research_complete' && ev.techId === 'eco_1'), true);

  // Verify DEC-041 staggered cadence:
  //   Scrolls #2, #3, #4 -> 3 days each (+3, +6, +9 after completion)
  //   Scrolls #5, #6, #7 -> 5 days each (+14, +19, +24 after completion)
  //   Scrolls #8+        -> 10 days each (+34, +44...)
  // We are currently 1 day past completion (daysUntilScroll === 2).
  assert.equal(getGrandAcademyStatus(s, 1).daysUntilScroll, 2);
  advanceFullDays(s, 2); // +3 days since completion -> Scroll #2!
  assert.equal(getGrandAcademyStatus(s, 1).scrollsEarned, 2);
  assert.equal(getGrandAcademyStatus(s, 1).scrolls, 1);
  assert.equal(getGrandAcademyStatus(s, 1).nextCadenceDays, 3);
  assert.equal(getGrandAcademyStatus(s, 1).daysUntilScroll, 3);

  // Fast-forward 6 more days (2 intervals of 3 days) -> Scrolls #3 & #4!
  advanceFullDays(s, 6);
  st = getGrandAcademyStatus(s, 1);
  assert.equal(st.scrollsEarned, 4);
  assert.equal(st.scrolls, 3); // 4 earned - 1 spent on eco_1
  assert.equal(st.nextCadenceDays, 5); // Mid-game 5d pace starts after Scroll #4!
  assert.equal(st.daysUntilScroll, 5);

  // Fast-forward 15 more days (3 intervals of 5 days) -> Scrolls #5, #6, #7!
  advanceFullDays(s, 15);
  st = getGrandAcademyStatus(s, 1);
  assert.equal(st.scrollsEarned, 7);
  assert.equal(st.scrolls, 6); // 7 earned - 1 spent on eco_1
  assert.equal(st.nextCadenceDays, 10); // Late-game 10d pace starts after Scroll #7!
  assert.equal(st.daysUntilScroll, 10);

  // 5 days later: NO new scroll yet (5 days remaining)
  advanceFullDays(s, 5);
  assert.equal(getGrandAcademyStatus(s, 1).scrollsEarned, 7);
  assert.equal(getGrandAcademyStatus(s, 1).daysUntilScroll, 5);

  // 5 more days (total +10): Scroll #8 awarded!
  advanceFullDays(s, 5);
  assert.equal(getGrandAcademyStatus(s, 1).scrollsEarned, 8);
  assert.equal(getGrandAcademyStatus(s, 1).scrolls, 7);

  // Research eco_2 (1d), eco_3 (1d), and verify eco_4 (Tier 4) takes 2 full days!
  assert.equal(startResearch(s, 1, 'eco_2').daysLeft, 1);
  advanceFullDays(s, 1);
  assert.equal(hasTech(s, 1, 'eco_2'), true);
  assert.equal(startResearch(s, 1, 'eco_3').daysLeft, 1);
  advanceFullDays(s, 1);
  assert.equal(hasTech(s, 1, 'eco_3'), true);

  const r4 = startResearch(s, 1, 'eco_4');
  assert.equal(r4.ok, true);
  assert.equal(r4.daysLeft, 2);
  // Cannot start a second research while one is active
  assert.equal(canResearchTech(s, 1, 'mil_1').ok, false);
  advanceFullDays(s, 1);
  assert.equal(hasTech(s, 1, 'eco_4'), false);
  assert.equal(getGrandAcademyStatus(s, 1).active.daysLeft, 1);

  // Library of Alexandria Destruction: Enemy Ram destroys the standing Grand Academy mid-research!
  ac.hp = 1;
  v1.x = 2; v1.y = 10;
  v2.x = 3; v2.y = 10;
  s.units.push({
    id: 9101,
    x: ac.x + 1,
    y: ac.y,
    team: 2,
    faction: 'greeks',
    type: 'ram',
    hp: 10,
    maxHp: 10,
    moved: false,
    acted: false,
    cargo: []
  });
  endTurn(s); // Switch to Team 2
  const destroyRes = executeCombat(s, 9101, ac.x, ac.y, false);
  assert.equal(destroyRes.ok, true);
  assert.equal(destroyRes.combatResult.defenderDestroyed, true);
  assert.equal(destroyRes.combatResult.academyDestroyed, true);

  // Verify permanent Alexandria consequences: active canceled, Scrolls zeroed, cannot rebuild, unlocked techs preserved!
  const burned = getGrandAcademyStatus(s, 1);
  assert.equal(burned.destroyed, true);
  assert.equal(burned.standing, false);
  assert.equal(burned.scrolls, 0);
  assert.equal(burned.active, null);
  assert.equal(isBuildingUnlockedForTeam(s, 1, 'grand_academy'), false);
  assert.equal(canResearchTech(s, 1, 'mil_1').ok, false);
  assert.equal(hasTech(s, 1, 'eco_1'), true);
  assert.equal(hasTech(s, 1, 'eco_2'), true);
  assert.equal(hasTech(s, 1, 'eco_3'), true);
  assert.equal(hasTech(s, 1, 'eco_4'), false);

  // Advancing 15 days produces ZERO new Scrolls for the burned empire
  endTurn(s); // Back to P1
  advanceFullDays(s, 15);
  assert.equal(getGrandAcademyStatus(s, 1).scrolls, 0);
});

test('Grand Academy Economy Branch (eco_1..eco_7): Market Guilds, Tools, Sustainable Forestry, Caravans, Free Trade, Sheep Pastures & Deep-Vein Mining', () => {
  const s = createGameState({ fogOfWar: false, mapSize: 'small', seed: 2027 });
  for (let y = 0; y < s.size; y++) {
    for (let x = 0; x < s.size; x++) {
      s.grid[y][x] = 'prairie';
      s.tileCharges[y][x] = 0;
      s.babyTurns[y][x] = 0;
    }
  }
  s.players[1].resources = { meat: 50, wood: 50, coin: 50 };
  const unlock = id => {
    if (!s.players[1].research.unlocked.includes(id)) s.players[1].research.unlocked.push(id);
  };

  // eco_1 Market Guilds: caps scarcity ratio at 3:1 & decays pressure every single day
  unlock('eco_1');
  for (let i = 0; i < 6; i++) {
    assert.equal(executeMarketTrade(s, 1, 'sell_wood').ok, true);
  }
  assert.equal(getMarketRates(s, 1).sell_wood.giveAmt, 3); // Capped at 3:1 instead of 4:1!
  const pressureBefore = s.players[1].marketPressure.sellWood;
  advanceFullDays(s, 1);
  assert.equal(s.players[1].marketPressure.sellWood, pressureBefore - 1); // Decays every day!

  // eco_2 Improved Tools: Villager retroactively gets Move 4 & Armor 2
  assert.equal(getEffectiveUnitStats(s, 1, 'villager').move, 3);
  assert.equal(getEffectiveUnitStats(s, 1, 'villager').armor, 0);
  unlock('eco_2');
  assert.equal(getEffectiveUnitStats(s, 1, 'villager').move, 4);
  assert.equal(getEffectiveUnitStats(s, 1, 'villager').armor, 2);

  // eco_3 Sustainable Forestry: forest charge consumed only every 2nd harvest & saplings mature in 2 days
  unlock('eco_3');
  s.grid[6][6] = 'forest';
  s.tileCharges[6][6] = 10;
  const v = s.units.find(u => u.team === 1 && u.type === 'villager');
  v.x = 6; v.y = 6;
  assert.equal(startVillagerHarvest(s, v.id).ok, true);
  const woodStart = s.players[1].resources.wood;
  advanceFullDays(s, 4); // 4 harvests -> +4 Wood, but only 2 charges consumed (10 -> 8)!
  assert.equal(s.players[1].resources.wood, woodStart + 4);
  assert.equal(getTileCharges(s, 6, 6), 8);

  // Verify forest_baby sprouts with 2 turnsLeft when eco_3 is unlocked
  s.grid[10][10] = 'forest';
  s.tileCharges[10][10] = 10;
  let saw2DaySapling = false;
  for (let seed = 1; seed <= 20; seed++) {
    s.matchConfig.seed = seed;
    s.natureRngSeq = 0;
    for (let dy = -1; dy <= 1; dy++) {
      for (let dx = -1; dx <= 1; dx++) {
        if (dx === 0 && dy === 0) continue;
        s.grid[10 + dy][10 + dx] = 'prairie';
        s.babyTurns[10 + dy][10 + dx] = 0;
      }
    }
    s.day = 5;
    s.turnEvents = [];
    advanceNatureCycleOnNewDay(s);
    const sp = s.turnEvents.find(ev => ev.type === 'nature_sprout' && ev.parentX === 10 && ev.parentY === 10);
    if (sp) {
      assert.equal(getBabyTurnsLeft(s, sp.x, sp.y), 2);
      saw2DaySapling = true;
      break;
    }
  }
  assert.equal(saw2DaySapling, true);

  // eco_4 Armored Caravans: 1d Donkey spawn, +3 HP (8), +1 Move (5), +2 Armor (2), +1 Coin bonus
  for (const [tx, ty] of [[8, 13], [10, 13], [4, 9], [11, 6], [5, 2], [7, 2]]) {
    s.grid[ty][tx] = 'town_site';
  }
  s.buildings.push(
    { id: 8001, x: 8, y: 13, team: 1, faction: 'egyptians', type: 'town', hp: 15, maxHp: 15, acted: false },
    { id: 8002, x: 10, y: 13, team: 1, faction: 'egyptians', type: 'town', hp: 15, maxHp: 15, acted: false }
  );
  unlock('eco_4');
  assert.equal(getEffectiveUnitStats(s, 1, 'donkey').hp, 8);
  assert.equal(getEffectiveUnitStats(s, 1, 'donkey').move, 5);
  assert.equal(getEffectiveUnitStats(s, 1, 'donkey').armor, 2);
  const dSpawn = startDonkeySpawn(s, 1);
  assert.equal(dSpawn.ok, true);
  assert.equal(dSpawn.turnsLeft, 1); // 1-day spawn instead of 2!
  advanceFullDays(s, 1);
  const donkey = s.units.find(u => u.team === 1 && u.type === 'donkey');
  assert.ok(donkey);
  assert.equal(donkey.hp, 8);
  assert.equal(donkey.maxHp, 8);

  // eco_5 Free Trade: 1st trade each turn is 1:1 + buildings cost -1 Coin (min 1)
  unlock('eco_5');
  assert.equal(getMarketRates(s, 1).sell_wood.giveAmt, 1);
  assert.equal(getMarketRates(s, 1).sell_wood.isFreeTrade, true);
  assert.equal(executeMarketTrade(s, 1, 'sell_wood').ok, true);
  assert.equal(getMarketRates(s, 1).sell_wood.isFreeTrade, false);
  assert.ok(getMarketRates(s, 1).sell_wood.giveAmt >= 2);
  assert.deepEqual(getEffectiveBuildingCost(s, 1, 'wall'), { wood: 1, coin: 1 });
  assert.deepEqual(getEffectiveBuildingCost(s, 1, 'house'), { wood: 2, coin: 1 }); // Min 1 Coin!
  assert.deepEqual(getEffectiveBuildingCost(s, 1, 'barracks'), { wood: 3, coin: 1 });

  // eco_6 Animal Husbandry: Sheep Pasture (+2 Meat/day unharvested up to 10; harvesting yields +1 & depletes 1, pauses regen)
  assert.equal(isBuildingUnlockedForTeam(s, 1, 'sheep_pasture'), false);
  unlock('eco_6');
  assert.equal(isBuildingUnlockedForTeam(s, 1, 'sheep_pasture'), true);
  const v2 = s.units.filter(u => u.team === 1 && u.type === 'villager')[1];
  v2.x = 4; v2.y = 12; v2.moved = false; v2.acted = false; v2.harvesting = false;
  assert.equal(startVillagerBuild(s, v2.id, 'sheep_pasture').ok, true);
  advanceFullDays(s, 1); // Pasture completes and grazes its first +2 Meat!
  const pasture = getBuildingAt(s, 4, 12);
  assert.ok(pasture && pasture.type === 'sheep_pasture' && !pasture.underConstruction);
  const startStock = pasture.meatCharges;
  // Move villager away so pasture is unharvested
  assert.equal(moveUnit(s, v2.id, 4, 11).ok, true);
  advanceFullDays(s, 3); // 3 unharvested days -> +6 Meat stored (capped at 10)
  assert.equal(pasture.meatCharges, Math.min(10, startStock + 6));
  advanceFullDays(s, 4); // Caps cleanly at 10
  assert.equal(pasture.meatCharges, 10);
  // Move villager back onto pasture and harvest: yields +1 Meat, drops 10 -> 9 (no +2 regen while actively harvested!)
  assert.equal(moveUnit(s, v2.id, 4, 12).ok, true);
  assert.equal(getVillagerHarvestOption(s, v2.id)?.terrainId, 'sheep_pasture');
  assert.equal(startVillagerHarvest(s, v2.id).ok, true);
  const meatBefore = s.players[1].resources.meat;
  advanceFullDays(s, 1);
  assert.equal(s.players[1].resources.meat, meatBefore + 1);
  assert.equal(pasture.meatCharges, 9);

  // eco_7 Deep-Vein Mining: depleted mountain_plain becomes mineable for +10 extra Coin for Team 1 ONLY
  s.grid[8][4] = 'mountain_plain';
  s.tileCharges[8][4] = 0;
  v2.harvesting = false; v2.x = 4; v2.y = 8; v2.moved = false; v2.acted = false;
  assert.equal(getVillagerHarvestOption(s, v2.id), null);
  unlock('eco_7');
  assert.equal(getDeepVeinCharges(s, 1, 4, 8), 10);
  assert.equal(getDeepVeinCharges(s, 2, 4, 8), 0); // Team 2 does NOT have eco_7
  const dvOpt = getVillagerHarvestOption(s, v2.id);
  assert.ok(dvOpt && dvOpt.isDeepVein && dvOpt.resource === 'coin');
  assert.equal(startVillagerHarvest(s, v2.id).ok, true);
  const coinStart = s.players[1].resources.coin;
  advanceFullDays(s, 1);
  assert.equal(s.players[1].resources.coin, coinStart + 1);
  assert.equal(getDeepVeinCharges(s, 1, 4, 8), 9);
});

test('Grand Academy Military Branch (mil_1..mil_7): Starter Roster, Bronze/Iron Tiers, Bundled Unlocks, Wagon Buffs & Barracks/Stables Healing', () => {
  const s = createGameState({ fogOfWar: false, mapSize: 'small', seed: 2028 });
  for (let y = 0; y < s.size; y++) {
    for (let x = 0; x < s.size; x++) s.grid[y][x] = 'prairie';
  }
  s.players[1].resources = { meat: 50, wood: 50, coin: 50 };
  const unlock = id => {
    if (!s.players[1].research.unlocked.includes(id)) s.players[1].research.unlocked.push(id);
  };

  // Place completed Barracks & Stables
  s.buildings.push(
    { id: 8101, x: 4, y: 10, team: 1, faction: 'egyptians', type: 'barracks', hp: 10, maxHp: 10, acted: false },
    { id: 8102, x: 6, y: 10, team: 1, faction: 'egyptians', type: 'stables', hp: 10, maxHp: 10, acted: false }
  );

  // Starter unlocks: Spearman, Slinger, Axeman unlocked; Archer, Knight, Cavalry Archer locked
  assert.equal(isUnitUnlockedForTeam(s, 1, 'spearman'), true);
  assert.equal(isUnitUnlockedForTeam(s, 1, 'slinger'), true);
  assert.equal(isUnitUnlockedForTeam(s, 1, 'axeman'), true);
  assert.equal(isUnitUnlockedForTeam(s, 1, 'archer'), false);
  assert.equal(isUnitUnlockedForTeam(s, 1, 'knight'), false);
  assert.equal(isUnitUnlockedForTeam(s, 1, 'cavalry_archer'), false);
  assert.equal(spawnUnit(s, 1, 4, 10, 'archer').ok, false);
  assert.equal(spawnUnit(s, 1, 4, 10, 'slinger').ok, true);

  // mil_1 Bronze Metallurgy: +1 Armor on Barracks & Stables (including Wagon!), Bronze sprites for starters only
  unlock('mil_1');
  assert.equal(getTeamMilitaryArmorTier(s, 1), 'bronze');
  assert.equal(getEffectiveUnitStats(s, 1, 'spearman').armor, UNIT_TYPES.spearman.armor + 1);
  assert.equal(getEffectiveUnitStats(s, 1, 'wagon').armor, UNIT_TYPES.wagon.armor + 1);
  assert.equal(getEffectiveUnitStats(s, 1, 'ballista').armor, UNIT_TYPES.ballista.armor); // Siege unaffected!
  assert.equal(getUnitSpriteFilename('egyptians', 'spearman', 'bronze'), 'unit_egyptian_spearman_bronze.png');
  assert.equal(getUnitSpriteFilename('egyptians', 'wagon', 'bronze'), 'unit_egyptian_wagon.png'); // Wagon sprite unchanged!
  assert.equal(getUnitSpriteFilename('egyptians', 'archer', 'bronze'), 'unit_egyptian_archer.png'); // Archer base already bronze!

  // mil_2 Archery Craft: unlocks Archer
  unlock('mil_2');
  assert.equal(isUnitUnlockedForTeam(s, 1, 'archer'), true);

  // mil_3 Conscription: -1 Meat cost (min 1) on Barracks & Stables
  unlock('mil_3');
  assert.equal(getEffectiveUnitCost(s, 1, 'axeman').meat, Math.max(1, UNIT_TYPES.axeman.cost.meat - 1));
  assert.equal(getEffectiveUnitCost(s, 1, 'spearman').meat, 1); // Min 1

  // mil_4 Forced March: +1 Move on Barracks & Stables (including Wagon!)
  unlock('mil_4');
  assert.equal(getEffectiveUnitStats(s, 1, 'spearman').move, UNIT_TYPES.spearman.move + 1);
  assert.equal(getEffectiveUnitStats(s, 1, 'wagon').move, UNIT_TYPES.wagon.move + 1);

  // mil_5 Fortified Units: unlocks BOTH Knight & Cavalry Archer together!
  unlock('mil_5');
  assert.equal(isUnitUnlockedForTeam(s, 1, 'knight'), true);
  assert.equal(isUnitUnlockedForTeam(s, 1, 'cavalry_archer'), true);

  // mil_6 Iron Forging: +2 total Armor & +1 Power for combat units (Wagon stays 0 Power), Iron sprites
  unlock('mil_6');
  assert.equal(getTeamMilitaryArmorTier(s, 1), 'iron');
  assert.equal(getEffectiveUnitStats(s, 1, 'knight').armor, UNIT_TYPES.knight.armor + 2); // Uncapped: full +2 benefit!
  assert.equal(getEffectiveUnitStats(s, 1, 'knight').power, UNIT_TYPES.knight.power + 1);
  assert.equal(getEffectiveUnitStats(s, 1, 'axeman').armor, UNIT_TYPES.axeman.armor + 2);
  assert.equal(getEffectiveUnitStats(s, 1, 'wagon').armor, UNIT_TYPES.wagon.armor + 2);
  assert.equal(getEffectiveUnitStats(s, 1, 'wagon').power, 0);
  assert.equal(getUnitSpriteFilename('greeks', 'archer', 'iron'), 'unit_greek_archer_iron.png');
  assert.equal(getUnitSpriteFilename('vikings', 'knight', 'iron'), 'unit_viking_knight_iron.png');
  assert.equal(getUnitSpriteFilename('egyptians', 'cavalry_archer', 'iron'), 'unit_egyptian_cavalry_archer_iron.png');
  assert.equal(getUnitSpriteFilename('egyptians', 'wagon', 'iron'), 'unit_egyptian_wagon.png');

  // mil_7 War Doctrine: -1 Coin cost (min 1), +25% counter-wheel bonus, Barracks/Stables healing (+2 on / +1 adj)
  const spAtt = { id: 8203, x: 9, y: 10, team: 1, faction: 'egyptians', type: 'spearman', hp: 10, maxHp: 10, moved: false, acted: false, cargo: [] };
  const cavDef = { id: 8204, x: 10, y: 10, team: 2, faction: 'greeks', type: 'cavalry', hp: 10, maxHp: 10, moved: false, acted: false, cargo: [] };
  s.units.push(spAtt, cavDef);
  const preDoctrineDmg = previewCombat(s, 8203, 10, 10, false).damage;
  unlock('mil_7');
  assert.equal(getEffectiveUnitCost(s, 1, 'knight').coin, Math.max(1, UNIT_TYPES.knight.cost.coin - 1));
  const postDoctrineDmg = previewCombat(s, 8203, 10, 10, false).damage;
  assert.ok(postDoctrineDmg > preDoctrineDmg, `War Doctrine should boost counter-wheel damage (${postDoctrineDmg} > ${preDoctrineDmg})`);

  const woundedOn = { id: 8201, x: 4, y: 10, team: 1, faction: 'egyptians', type: 'axeman', hp: 5, maxHp: 10, moved: false, acted: false, cargo: [] };
  const woundedAdj = { id: 8202, x: 7, y: 10, team: 1, faction: 'egyptians', type: 'cavalry', hp: 5, maxHp: 10, moved: false, acted: false, cargo: [] };
  s.units.push(woundedOn, woundedAdj);
  assert.equal(getUnitTurnHealInfo(s, woundedOn).amount, 2);
  assert.equal(getUnitTurnHealInfo(s, woundedAdj).amount, 1);
});

test('Grand Academy Science Branch (sci_1..sci_7): Base Fortification Rebalance, Cartography, Masonry, Field Eng, Ballistics, Citadel, Alchemy & Trebuchet', () => {
  const s = createGameState({ fogOfWar: true, mapSize: 'small', seed: 2029 });
  for (let y = 0; y < s.size; y++) {
    for (let x = 0; x < s.size; x++) s.grid[y][x] = 'prairie';
  }
  s.players[1].resources = { meat: 50, wood: 50, coin: 50 };
  s.units = [];
  const unlock = id => {
    if (!s.players[1].research.unlocked.includes(id)) s.players[1].research.unlocked.push(id);
  };

  // Pre-Masonry base defense rebalance
  assert.equal(BUILDING_TYPES.wall.hp, 8);
  assert.equal(BUILDING_TYPES.wall.armor, 1);
  assert.equal(BUILDING_TYPES.gate.hp, 8);
  assert.equal(BUILDING_TYPES.gate.armor, 1);
  assert.equal(BUILDING_TYPES.tower.hp, 12);
  assert.equal(BUILDING_TYPES.tower.armor, 1);
  assert.equal(isUnitUnlockedForTeam(s, 1, 'ballista'), true);
  assert.equal(isUnitUnlockedForTeam(s, 1, 'catapult'), false);
  assert.equal(isUnitUnlockedForTeam(s, 1, 'trebuchet'), false);

  // sci_1 Cartography: Scout detects Forest stealth at 4 tiles; Tower gets +2 Vision (5) & 2-tile stealth detect
  s.grid[6][10] = 'forest';
  s.grid[10][8] = 'forest';
  const hiddenEnemy1 = { id: 8301, x: 10, y: 6, team: 2, faction: 'greeks', type: 'spearman', hp: 10, maxHp: 10, moved: false, acted: false, cargo: [] };
  const hiddenEnemy2 = { id: 8302, x: 8, y: 10, team: 2, faction: 'greeks', type: 'spearman', hp: 10, maxHp: 10, moved: false, acted: false, cargo: [] };
  const scout = { id: 8303, x: 6, y: 6, team: 1, faction: 'egyptians', type: 'scout', hp: 10, maxHp: 10, moved: false, acted: false, cargo: [] };
  const tower = { id: 8304, x: 6, y: 10, team: 1, faction: 'egyptians', type: 'tower', hp: 12, maxHp: 12, acted: false };
  const wall = { id: 8305, x: 6, y: 11, team: 1, faction: 'egyptians', type: 'wall', hp: 8, maxHp: 8, acted: false };
  s.units.push(hiddenEnemy1, hiddenEnemy2, scout);
  s.buildings.push(tower, wall);

  assert.equal(computeVisibility(s, 1).visibleUnits.has(8301), false); // dist 4 > base 2
  assert.equal(computeVisibility(s, 1).visibleUnits.has(8302), false); // dist 2 > base tower 1
  unlock('sci_1');
  assert.equal(computeVisibility(s, 1).visibleUnits.has(8301), true); // Scout 4-tile forest detect!
  assert.equal(computeVisibility(s, 1).visibleUnits.has(8302), true); // Tower 2-tile forest detect!

  // sci_2 Masonry: +3 Armor on fortifiable buildings & 50% cheaper repair; Walls remain unrepairable!
  tower.hp = 6; // Damaged by 50%
  const repairBefore = getBuildingRepairCost(s, 1, tower);
  unlock('sci_2');
  assert.equal(getEffectiveBuildingStats(s, 1, 'tower').armor, 4);
  assert.equal(getEffectiveBuildingStats(s, 1, 'wall').armor, 4);
  const repairAfter = getBuildingRepairCost(s, 1, tower);
  assert.ok(repairAfter.wood + repairAfter.coin <= repairBefore.wood + repairBefore.coin);
  assert.equal(BUILDING_TYPES.wall.unrepairable, true);
  assert.equal(BUILDING_TYPES.gate.unrepairable, true);

  // sci_3 Field Engineering: Siege crosses Forest & Water at move cost 2; HQ/Town heal +3/+2
  s.grid[8][8] = 'prairie';
  s.grid[8][9] = 'forest';
  s.grid[7][8] = 'water';
  const ballista = { id: 8306, x: 8, y: 8, team: 1, faction: 'egyptians', type: 'ballista', hp: 10, maxHp: 10, moved: false, acted: false, cargo: [] };
  s.units.push(ballista);
  assert.equal(getReachableTiles(s, 8306).stoppable.has('9,8'), false);
  assert.equal(getReachableTiles(s, 8306).stoppable.has('8,7'), false);
  unlock('sci_3');
  assert.equal(getReachableTiles(s, 8306).dist.get('9,8'), 2);
  assert.equal(getReachableTiles(s, 8306).dist.get('8,7'), 2);
  const p1Hq = s.buildings.find(b => b.team === 1 && b.type === 'hq');
  const woundedAtHq = { id: 8307, x: p1Hq.x, y: p1Hq.y, team: 1, faction: 'egyptians', type: 'spearman', hp: 4, maxHp: 10, moved: false, acted: false, cargo: [] };
  s.units.push(woundedAtHq);
  assert.equal(getUnitTurnHealInfo(s, woundedAtHq).amount, 3);

  // sci_4 Ballistics: unlocks Catapult, Guard Tower gains Range 1-4 and 0.5x vs Siege
  assert.equal(getStandingAttackRange(s, 8304, true).maxRange, 3);
  unlock('sci_4');
  assert.equal(isUnitUnlockedForTeam(s, 1, 'catapult'), true);
  assert.equal(getStandingAttackRange(s, 8304, true).maxRange, 4);

  // sci_5 Citadel Fortifications: retroactively grants +5 Max & Current HP via research completion + reduces enemy siege multiplier (3x->2x)
  const enemyCat = { id: 8308, x: 6, y: 8, team: 2, faction: 'greeks', type: 'catapult', hp: 10, maxHp: 10, moved: false, acted: false, cargo: [] };
  s.units.push(enemyCat);
  const preCitadelDmg = previewCombat(s, 8308, wall.x, wall.y, false).damage;
  s.players[1].research.scrolls = 1;
  s.buildings.push({ id: 8399, x: 3, y: 12, team: 1, faction: 'egyptians', type: 'grand_academy', hp: 15, maxHp: 15, acted: false });
  const wallHpBefore = wall.hp;
  const hqMaxBefore = p1Hq.maxHp;
  assert.equal(startResearch(s, 1, 'sci_5').ok, true);
  advanceFullDays(s, 2); // Tier 5 takes 2 days
  assert.equal(hasTech(s, 1, 'sci_5'), true);
  assert.equal(wall.maxHp, 13);
  assert.equal(wall.hp, wallHpBefore + 5);
  assert.equal(p1Hq.maxHp, hqMaxBefore + 5);
  const postCitadelDmg = previewCombat(s, 8308, wall.x, wall.y, false).damage;
  assert.ok(postCitadelDmg < preCitadelDmg, `Citadel should reduce Siege damage (${postCitadelDmg} < ${preCitadelDmg})`);

  // sci_6 Alchemy & Incendiary: Guard Tower & Siege +2 Power & 50% Armor Pierce
  const towerPowBefore = getEffectiveBuildingStats(s, 1, 'tower').power;
  const enemyKnight = { id: 8310, x: 6, y: 9, team: 2, faction: 'greeks', type: 'knight', hp: 10, maxHp: 10, moved: false, acted: false, cargo: [] };
  s.units.push(enemyKnight);
  const preAlchemyTowerDmg = previewCombat(s, 8304, enemyKnight.x, enemyKnight.y, true).damage;
  unlock('sci_6');
  assert.equal(getEffectiveBuildingStats(s, 1, 'tower').power, towerPowBefore + 2);
  assert.equal(getEffectiveUnitStats(s, 1, 'catapult').power, UNIT_TYPES.catapult.power + 2);
  const postAlchemyTowerDmg = previewCombat(s, 8304, enemyKnight.x, enemyKnight.y, true).damage;
  assert.ok(postAlchemyTowerDmg > preAlchemyTowerDmg, 'Alchemy +2 Power & 50% Armor Pierce increases Tower damage vs armored Knight');

  // sci_7 Grand Siegecraft: unlocks Trebuchet (Range 3-5) & +1 Siege Move
  unlock('sci_7');
  assert.equal(isUnitUnlockedForTeam(s, 1, 'trebuchet'), true);
  assert.equal(getEffectiveUnitStats(s, 1, 'trebuchet').minRange, 3);
  assert.equal(getEffectiveUnitStats(s, 1, 'trebuchet').maxRange, 5);
  assert.equal(getEffectiveUnitStats(s, 1, 'catapult').move, UNIT_TYPES.catapult.move + 1);
  assert.equal(getEffectiveUnitStats(s, 1, 'ram').move, UNIT_TYPES.ram.move + 1);

  const treb = { id: 8309, x: 2, y: 8, team: 1, faction: 'egyptians', type: 'trebuchet', hp: 10, maxHp: 10, moved: false, acted: false, cargo: [] };
  s.units.push(treb);
  const trebRange = getStandingAttackRange(s, 8309, false);
  assert.equal(trebRange.minRange, 3);
  assert.equal(trebRange.maxRange, 5);
  assert.equal(trebRange.rangeTiles.has('7,8'), true); // Dist 5!
  assert.equal(trebRange.blindSpotTiles.has('4,8'), true); // Dist 2 blind spot!
  const trebHit = executeCombat(s, 8309, 6, 8, false); // Dist 4 vs enemy Catapult
  assert.equal(trebHit.ok, true);
  assert.equal(trebHit.combatResult.projectileType, 'boulder');
});

test('Grand Academy Save/Load Round-Trip, Roster Coverage & AI Multi-Turn Research Simulation', () => {
  const s = createGameState({ fogOfWar: false, mapSize: 'small', aiDifficulty: 'emperor', aiPlaystyle: 'balanced', seed: 2030 });
  s.players[1].resources = { meat: 25, wood: 25, coin: 25 };
  s.players[2].resources = { meat: 25, wood: 25, coin: 25 };
  s.players[1].research.scrolls = 2;
  s.players[1].research.scrollsEarned = 3;
  s.players[1].research.unlocked = ['eco_1', 'mil_1'];
  s.players[1].research.active = { id: 'mil_2', daysLeft: 1 };
  s.players[1].research.deepVeinByTile['4,4'] = 7;
  s.players[1].research.forestHarvestCounter = 1;
  s.buildings.push({ id: 9501, x: 3, y: 12, team: 1, faction: 'egyptians', type: 'sheep_pasture', hp: 8, maxHp: 8, meatCharges: 6, acted: false });

  // Add all 5 new unit types and verify getPopulationRoster reports them cleanly
  s.units.push(
    { id: 9601, x: 4, y: 12, team: 1, faction: 'egyptians', type: 'slinger', hp: 10, maxHp: 10, moved: false, acted: false, cargo: [] },
    { id: 9602, x: 5, y: 12, team: 1, faction: 'egyptians', type: 'axeman', hp: 10, maxHp: 10, moved: false, acted: false, cargo: [] },
    { id: 9603, x: 6, y: 12, team: 1, faction: 'egyptians', type: 'cavalry_archer', hp: 10, maxHp: 10, moved: false, acted: false, cargo: [] },
    { id: 9604, x: 7, y: 12, team: 1, faction: 'egyptians', type: 'ballista', hp: 10, maxHp: 10, moved: false, acted: false, cargo: [] },
    { id: 9605, x: 8, y: 12, team: 1, faction: 'egyptians', type: 'trebuchet', hp: 10, maxHp: 10, moved: false, acted: false, cargo: [] }
  );
  const rosterKeys = getPopulationRoster(s, 1).map(r => r.key);
  for (const k of ['slinger', 'axeman', 'cavalry_archer', 'ballista', 'trebuchet']) {
    assert.equal(rosterKeys.includes(k), true, `Roster should include ${k}`);
  }

  // Save/Load round-trip preserves all Grand Academy & Sheep Pasture state
  const restored = deserializeGameState(JSON.parse(JSON.stringify(serializeGameState(s))));
  assert.equal(restored.players[1].research.scrolls, 2);
  assert.equal(restored.players[1].research.scrollsEarned, 3);
  assert.deepEqual(restored.players[1].research.unlocked, ['eco_1', 'mil_1']);
  assert.deepEqual(restored.players[1].research.active, { id: 'mil_2', daysLeft: 1 });
  assert.equal(restored.players[1].research.deepVeinByTile['4,4'], 7);
  assert.equal(restored.players[1].research.forestHarvestCounter, 1);
  assert.equal(restored.buildings.find(b => b.id === 9501).meatCharges, 6);

  // Give AI a standing Grand Academy + 2 Scrolls and verify runAiTurn actively starts research without crashing across 8 turns
  const aiSim = createGameState({ fogOfWar: false, mapSize: 'small', aiDifficulty: 'emperor', aiPlaystyle: 'aggressive', seed: 2031 });
  aiSim.players[2].resources = { meat: 20, wood: 20, coin: 20 };
  const aiHq = aiSim.buildings.find(b => b.team === 2 && b.type === 'hq');
  aiSim.grid[aiHq.y + 1][aiHq.x] = 'prairie';
  aiSim.buildings.push({
    id: 9701,
    x: aiHq.x,
    y: aiHq.y + 1,
    team: 2,
    faction: aiSim.players[2].faction,
    type: 'grand_academy',
    hp: 15,
    maxHp: 15,
    acted: false,
    underConstruction: false
  });
  aiSim.players[2].research.academyBuilt = true;
  aiSim.players[2].research.scrolls = 2;
  aiSim.players[2].research.scrollsEarned = 2;
  aiSim.players[2].research.daysUntilScroll = 5;

  for (let t = 0; t < 8 && !aiSim.winner; t++) {
    endTurn(aiSim); // Switch to AI (Team 2)
    runAiTurn(aiSim);
    endTurn(aiSim); // Back to P1
  }
  assert.ok(
    aiSim.players[2].research.unlocked.length >= 1 || aiSim.players[2].research.active !== null,
    'AI with standing Grand Academy and Scrolls should research technologies'
  );
  assert.equal(Object.keys(RESEARCH_TREE).length, 21);
});







test('AI Overhaul: Uncapped spawns on Skirmish, Hard-only daily bonuses, All-style Walls/Gates, 2x/Center Towers, Anti-hoarding Market & Counter-AI', () => {
  // 1. Emperor-only daily resource bonus (+2 Coin, +1 Meat, +1 Wood); Skirmish & Veteran get 0 daily cheat
  for (const [diffId, expBonus] of [
    ['skirmish', { meat: 0, wood: 0, coin: 0 }],
    ['veteran', { meat: 0, wood: 0, coin: 0 }],
    ['emperor', { meat: 1, wood: 1, coin: 2 }]
  ]) {
    const st = createGameState({ aiDifficulty: diffId, seed: 77 });
    // Ensure AI villagers aren't harvesting so we isolate the daily turn bonus
    for (const u of st.units) u.harvesting = false;
    const before = { ...st.players[2].resources };
    endTurn(st); // Switch to Team 2 (AI)
    assert.deepEqual(st.players[2].resources, {
      meat: before.meat + expBonus.meat,
      wood: before.wood + expBonus.wood,
      coin: before.coin + expBonus.coin
    });
  }

  // 2. Uncapped military spawns on Skirmish (can spawn from 2+ open military buildings in 1 turn)
  const skUncapped = createGameState({ aiDifficulty: 'skirmish', aiPlaystyle: 'balanced', mapSize: 'small', seed: 101 });
  const aiHq = skUncapped.buildings.find(b => b.team === 2 && b.type === 'hq');
  // Add a House (+5 Pop -> 10 Cap), a Barracks, and a Stables on clear tiles near AI HQ
  skUncapped.buildings.push(
    { id: skUncapped.nextId++, x: aiHq.x - 2, y: aiHq.y, team: 2, faction: 'greeks', type: 'house', hp: 12, maxHp: 12, acted: false, underConstruction: false, turnsLeft: 0 },
    { id: skUncapped.nextId++, x: aiHq.x - 2, y: aiHq.y + 1, team: 2, faction: 'greeks', type: 'barracks', hp: 15, maxHp: 15, acted: false, underConstruction: false, turnsLeft: 0 },
    { id: skUncapped.nextId++, x: aiHq.x - 1, y: aiHq.y + 2, team: 2, faction: 'greeks', type: 'stables', hp: 15, maxHp: 15, acted: false, underConstruction: false, turnsLeft: 0 }
  );
  skUncapped.players[2].resources = { meat: 14, wood: 5, coin: 16 };
  endTurn(skUncapped);
  runAiTurn(skUncapped);
  const skMilAfter = skUncapped.units.filter(u => u.team === 2 && u.type !== 'villager').length;
  assert.ok(skMilAfter >= 2, `Expected Skirmish AI to spawn >= 2 military units in one turn without cap, got ${skMilAfter}`);

  // 3. Anti-hoarding Market: converts stockpiled Coin (16 Coin, 1 Meat, 1 Wood) into needed Meat/Wood & spawns military + eco units
  const marketState = createGameState({ aiDifficulty: 'veteran', aiPlaystyle: 'balanced', mapSize: 'small', seed: 202 });
  const mHq = marketState.buildings.find(b => b.team === 2 && b.type === 'hq');
  marketState.buildings.push(
    { id: marketState.nextId++, x: mHq.x - 2, y: mHq.y, team: 2, faction: 'greeks', type: 'house', hp: 12, maxHp: 12, acted: false, underConstruction: false, turnsLeft: 0 },
    { id: marketState.nextId++, x: mHq.x - 2, y: mHq.y + 1, team: 2, faction: 'greeks', type: 'barracks', hp: 15, maxHp: 15, acted: false, underConstruction: false, turnsLeft: 0 }
  );
  marketState.players[2].resources = { meat: 1, wood: 1, coin: 16 };
  endTurn(marketState);
  runAiTurn(marketState);
  assert.ok(marketState.players[2].resources.coin <= 4, 'AI should trade excess hoarded Coin instead of hoarding it');
  assert.ok(
    marketState.units.some(u => u.team === 2 && u.type !== 'villager'),
    'AI should convert hoarded Coin into Meat to train military units'
  );

  // 4. All Playstyles build Stone Walls / Gates within Fog-of-War LoS, and Defensive builds Walls + Guard Towers (<= 2x Centers) + Units
  for (const style of ['defensive', 'balanced', 'aggressive']) {
    const fortSim = createGameState({
      playerFaction: 'egyptians',
      aiFaction: 'greeks',
      aiDifficulty: 'emperor',
      aiPlaystyle: style,
      fogOfWar: true,
      mapSize: 'medium',
      seed: 404
    });
    for (let t = 0; t < 10 && !fortSim.winner; t++) {
      endTurn(fortSim); // AI turn
      runAiTurn(fortSim);
      if (!fortSim.winner) endTurn(fortSim); // Player turn
    }
    const aiWallsAndGates = fortSim.buildings.filter(
      b => b.team === 2 && (b.type === 'wall' || b.type === 'gate')
    );
    assert.ok(
      aiWallsAndGates.length >= 1,
      `Expected ${style} playstyle to build Stone Walls/Gates under Fog of War, built ${aiWallsAndGates.length}`
    );

    if (style === 'defensive') {
      const aiCenters = 1 + fortSim.buildings.filter(b => b.team === 2 && b.type === 'town' && !b.underConstruction).length;
      const aiTowers = fortSim.buildings.filter(b => b.team === 2 && b.type === 'tower');
      const aiMilitary = fortSim.units.filter(u => u.team === 2 && u.type !== 'villager');
      assert.ok(aiWallsAndGates.length >= 3, `Expected Defensive AI to build >= 3 wall/gate segments, built ${aiWallsAndGates.length}`);
      assert.ok(aiWallsAndGates.some(b => b.type === 'gate'), 'Expected Defensive AI wall line to include a traversable Wall Gate');
      assert.ok(aiTowers.length >= 1, 'Expected Defensive AI to construct Guard Towers');
      assert.ok(aiTowers.length <= 2 * aiCenters, `Defensive Towers (${aiTowers.length}) must respect 2x Centers cap (${2 * aiCenters})`);
      assert.ok(aiMilitary.length >= 2, 'Defensive AI must still build military regiments alongside Towers & Walls');
    }
  }

  // 5. Smart Commander Powers: Vikings holds Berserker Fury out of combat & fires in combat; Egyptians holds Sun Decree on Day 2 with 0 combat units
  const vikSim = createGameState({
    playerFaction: 'egyptians',
    aiFaction: 'vikings',
    aiDifficulty: 'veteran',
    aiPlaystyle: 'aggressive',
    mapSize: 'medium',
    seed: 606
  });
  const vHq = vikSim.buildings.find(b => b.team === 2 && b.type === 'hq');
  vikSim.day = 3;
  vikSim.units.push(
    { id: vikSim.nextId++, x: vHq.x - 1, y: vHq.y + 1, team: 2, faction: 'vikings', type: 'knight', hp: 10, maxHp: 10, moved: false, acted: false, facing: -1, cargo: [] },
    { id: vikSim.nextId++, x: vHq.x - 2, y: vHq.y + 1, team: 2, faction: 'vikings', type: 'spearman', hp: 10, maxHp: 10, moved: false, acted: false, facing: -1, cargo: [] }
  );
  endTurn(vikSim);
  const farEvents = runAiTurn(vikSim);
  assert.equal(
    farEvents.some(e => e.kind === 'power'),
    false,
    'Smart Vikings AI must not waste Berserker Fury when zero enemies are within melee strike distance'
  );

  const egySim = createGameState({
    playerFaction: 'greeks',
    aiFaction: 'egyptians',
    aiDifficulty: 'veteran',
    aiPlaystyle: 'balanced',
    mapSize: 'medium',
    seed: 707
  });
  egySim.day = 2;
  endTurn(egySim);
  const earlyEgyEvents = runAiTurn(egySim);
  assert.equal(
    earlyEgyEvents.some(e => e.kind === 'power'),
    false,
    'Smart Egyptians AI must not burn Sun Decree on Day 2 with zero military units'
  );

  // 6. Scout-Driven Counter-Production: spotting heavy enemy Cavalry makes Veteran AI prioritize Spearman at Barracks
  const counterState = createGameState({
    playerFaction: 'vikings',
    aiFaction: 'greeks',
    aiDifficulty: 'veteran',
    aiPlaystyle: 'aggressive',
    fogOfWar: true,
    mapSize: 'small',
    seed: 808
  });
  const cHq = counterState.buildings.find(b => b.team === 2 && b.type === 'hq');
  const bx = cHq.x - 2;
  const by = cHq.y + 1;
  counterState.grid[by][bx] = 'prairie';
  counterState.buildings.push(
    { id: counterState.nextId++, x: cHq.x - 2, y: cHq.y, team: 2, faction: 'greeks', type: 'house', hp: 12, maxHp: 12, acted: false, underConstruction: false, turnsLeft: 0 },
    { id: counterState.nextId++, x: bx, y: by, team: 2, faction: 'greeks', type: 'barracks', hp: 15, maxHp: 15, acted: false, underConstruction: false, turnsLeft: 0 }
  );
  // Place an AI Scout spotting 3 Player Cavalry units in middle of map
  counterState.grid[7][8] = 'prairie';
  counterState.grid[8][6] = 'prairie';
  counterState.grid[8][7] = 'prairie';
  counterState.grid[9][7] = 'prairie';
  counterState.units.push(
    { id: counterState.nextId++, x: 8, y: 7, team: 2, faction: 'greeks', type: 'scout', hp: 10, maxHp: 10, moved: true, acted: true, facing: -1, cargo: [] },
    { id: counterState.nextId++, x: 6, y: 8, team: 1, faction: 'vikings', type: 'cavalry', hp: 10, maxHp: 10, moved: false, acted: false, facing: 1, cargo: [] },
    { id: counterState.nextId++, x: 7, y: 8, team: 1, faction: 'vikings', type: 'cavalry', hp: 10, maxHp: 10, moved: false, acted: false, facing: 1, cargo: [] },
    { id: counterState.nextId++, x: 7, y: 9, team: 1, faction: 'vikings', type: 'cavalry', hp: 10, maxHp: 10, moved: false, acted: false, facing: 1, cargo: [] }
  );
  // Give enough resources to afford Knight (4M/4C), Archer (2M/2C), or Spearman (2M/1C) — normally Aggressive picks Knight,
  // but spotting 3 Cavalry should counter-pick Spearman!
  counterState.players[2].resources = { meat: 5, wood: 2, coin: 5 };
  endTurn(counterState);
  // Keep Scout stationary in sight of the 3 Cavalry
  const spawnedBefore = new Set(counterState.units.map(u => u.id));
  runAiTurn(counterState);
  const newlySpawnedMil = counterState.units.filter(u => u.team === 2 && !spawnedBefore.has(u.id) && u.type !== 'villager');
  assert.ok(
    newlySpawnedMil.some(u => u.type === 'spearman'),
    `Expected Veteran AI to counter-spawn Spearman when Scout spots 3 enemy Cavalry, spawned: ${newlySpawnedMil.map(u => u.type).join(',')}`
  );
});

test('DEC-040 & DEC-041: Villager Wall Blueprint Builder (3 tiles/day, contiguous adjacency), Wildlife Displacement & Staggered 3/5/10d Scrolls', () => {
  // 1. Duration formula (3 tiles/day -> 1-3 = 1d, 4-6 = 2d, 7-9 = 3d)
  assert.equal(WALL_TILES_PER_DAY, 3);
  assert.equal(getWallBlueprintBuildDays(0), 0);
  assert.equal(getWallBlueprintBuildDays(1), 1);
  assert.equal(getWallBlueprintBuildDays(3), 1);
  assert.equal(getWallBlueprintBuildDays(4), 2);
  assert.equal(getWallBlueprintBuildDays(5), 2);
  assert.equal(getWallBlueprintBuildDays(6), 2);
  assert.equal(getWallBlueprintBuildDays(7), 3);

  // 2. Staggered Grand Academy Scroll Cadence (DEC-041: 3d for Scrolls #2-#4, 5d for #5-#7, 10d for #8+)
  assert.equal(getNextScrollCadenceDays(0), 3);
  assert.equal(getNextScrollCadenceDays(1), 3);
  assert.equal(getNextScrollCadenceDays(2), 3);
  assert.equal(getNextScrollCadenceDays(3), 3);
  assert.equal(getNextScrollCadenceDays(4), 5);
  assert.equal(getNextScrollCadenceDays(5), 5);
  assert.equal(getNextScrollCadenceDays(6), 5);
  assert.equal(getNextScrollCadenceDays(7), 10);
  assert.equal(getNextScrollCadenceDays(12), 10);

  // 3. Villager Wall Blueprint connectivity, multi-day construction & villager locking
  const s = createGameState({ fogOfWar: false, mapSize: 'small', seed: 4041 });
  for (let y = 0; y < s.size; y++) {
    for (let x = 0; x < s.size; x++) {
      s.grid[y][x] = 'prairie';
      s.tileCharges[y][x] = 0;
      s.babyTurns[y][x] = 0;
    }
  }
  s.buildings = s.buildings.filter(b => b.type === 'hq');
  s.units = s.units.filter(u => u.type === 'villager');
  const v = s.units.find(u => u.team === 1);
  // Start Villager at (5, 8) and move right to (6, 8) -> lastMovePrevTile MUST be { x: 5, y: 8 }
  v.x = 5;
  v.y = 8;
  v.moved = false;
  v.acted = false;
  s.players[1].resources = { meat: 10, wood: 20, coin: 30 };

  const mv = moveUnit(s, v.id, 6, 8);
  assert.equal(mv.ok, true);
  assert.deepEqual(v.lastMovePrevTile, { x: 5, y: 8 });

  const startInfo = canVillagerStartWallBuilder(s, v.id);
  assert.equal(startInfo.ok, true);
  assert.equal(startInfo.canBuildHere, true);
  assert.equal(startInfo.hasStepBack, true);
  assert.equal(startInfo.maxAffordable, 15); // min(20/1, 30/2) = 15

  // Root tile #1 MUST be the Villager's own standing square (6, 8); ignoring v.id makes (6, 8) valid!
  assert.equal(isValidWallBlueprintTile(s, 1, v.x, v.y, v.id), true);
  assert.equal(isWallBlueprintConnectedToVillager(v, [{ x: v.x, y: v.y }]), true);

  // Blueprint NOT starting on the Villager's square or disconnected is rejected
  assert.equal(isWallBlueprintConnectedToVillager(v, [{ x: 7, y: 8 }]), false);
  assert.equal(isWallBlueprintConnectedToVillager(v, [{ x: 6, y: 8 }, { x: 8, y: 8 }]), false);
  assert.equal(startVillagerWallBlueprint(s, v.id, [{ x: 8, y: 8 }]).ok, false);

  // Valid next tiles from root (6, 8) are its 4 orthogonal neighbors
  const initialValid = getValidNextWallBlueprintTiles(s, v.id, [{ x: 6, y: 8 }]);
  assert.equal(initialValid.size, 4);
  assert.equal(initialValid.has('6,7'), true);
  assert.equal(initialValid.has('6,9'), true);
  assert.equal(initialValid.has('5,8'), true);
  assert.equal(initialValid.has('7,8'), true);
  assert.equal(initialValid.has('6,8'), false);

  // Place wildlife & stationary nature along the planned 5-tile vertical/L wall starting at root (6, 8):
  // (6, 8) Deer with 7 charges -> can even flee onto (5, 8) Plains where Villager steps back!
  // (6, 7) Orchard -> clears cleanly to Plains
  // (6, 6) Forest -> clears cleanly to Plains
  // (6, 9) & (6, 10) Plains
  s.grid[8][6] = 'food_deer';
  s.tileCharges[8][6] = 7;
  s.grid[7][6] = 'food';
  s.tileCharges[7][6] = 10;
  s.grid[6][6] = 'forest';
  s.tileCharges[6][6] = 9;

  const fiveTiles = [
    { x: 6, y: 8 },
    { x: 6, y: 7 },
    { x: 6, y: 6 },
    { x: 6, y: 9 },
    { x: 6, y: 10 }
  ];
  assert.equal(isWallBlueprintConnectedToVillager(v, fiveTiles), true);
  // Preview step-back MUST choose exact previous move tile (5, 8)!
  assert.deepEqual(resolveWallBuilderStepBackTile(s, v.id, fiveTiles), { x: 5, y: 8 });

  const res5 = startVillagerWallBlueprint(s, v.id, fiveTiles);
  assert.equal(res5.ok, true);
  assert.equal(res5.buildDays, 2);
  assert.equal(res5.buildings.length, 5);
  assert.deepEqual(res5.stepBackTile, { x: 5, y: 8 });
  // Villager automatically moved to (5, 8) and locked for 2 days!
  assert.equal(v.x, 5);
  assert.equal(v.y, 8);
  assert.equal(s.players[1].resources.wood, 15);
  assert.equal(s.players[1].resources.coin, 20);
  assert.equal(v.acted, true);
  assert.equal(v.moved, true);
  assert.ok(v.buildingTargetId != null);
  const actDay0 = describeUnitActivity(s, v);
  assert.equal(actDay0.title, 'Building 5 Walls');
  assert.match(actDay0.detail, /2 days/);

  // Verify every wall site is cleared to prairie (never stuck over deer/orchard/forest) and under construction for 2 days
  for (const pt of fiveTiles) {
    assert.equal(s.grid[pt.y][pt.x], 'prairie');
    const wb = getBuildingAt(s, pt.x, pt.y);
    assert.ok(wb && wb.type === 'wall' && wb.underConstruction === true && wb.turnsLeft === 2);
    assert.equal(getGateConversionInfo(s, pt.x, pt.y, 1).canConvert, false);
  }

  // Verify Deer from (6, 8) fled to an open adjacent Plains square NOT in fiveTiles and preserved its 7 charges!
  assert.equal(res5.displacedWildlife.length, 1);
  const fled = res5.displacedWildlife[0];
  assert.equal(fled.terrain, 'food_deer');
  assert.equal(s.grid[fled.toY][fled.toX], 'food_deer');
  assert.equal(getTileCharges(s, fled.toX, fled.toY), 7);
  assert.equal(fiveTiles.some(t => t.x === fled.toX && t.y === fled.toY), false);

  // Advance 1 full day (P1 -> P2 -> P1): walls now have 1d left, Villager MUST stay locked!
  endTurn(s);
  endTurn(s);
  assert.equal(v.acted, true);
  assert.equal(v.moved, true);
  const actDay1 = describeUnitActivity(s, v);
  assert.equal(actDay1.title, 'Building 5 Walls');
  assert.match(actDay1.detail, /next turn|1 day/i);
  assert.equal(getBuildingAt(s, 6, 8).underConstruction, true);
  assert.equal(getBuildingAt(s, 6, 8).turnsLeft, 1);

  // Advance 1 more full day: all 5 walls complete, Villager is freed, and straight wall can now convert to Gate!
  endTurn(s);
  endTurn(s);
  assert.equal(v.acted, false);
  assert.equal(v.moved, false);
  assert.equal(v.buildingTargetId, null);
  for (const pt of fiveTiles) {
    const wb = getBuildingAt(s, pt.x, pt.y);
    assert.ok(wb && wb.type === 'wall' && wb.underConstruction === false && wb.turnsLeft === 0);
  }
  assert.equal(getGateConversionInfo(s, 6, 8, 1).canConvert, true);

  // 4. Villager standing on a Mountain CANNOT start Build Wall,
  //    but a Villager standing on Plains CAN step back onto Water or Mountain (closest to HQ)!
  const v2 = s.units.find(u => u.team === 1 && u.id !== v.id);
  s.grid[4][3] = 'mountain';
  v2.x = 3;
  v2.y = 4;
  v2.moved = false;
  v2.acted = false;
  v2.lastMovePrevTile = null;
  assert.equal(canVillagerStartWallBuilder(s, v2.id).canBuildHere, false);
  assert.equal(canVillagerStartWallBuilder(s, v2.id).ok, false);

  // Place v2 on Plains (3, 4) surrounded by Water/Mountains -> stepping back onto Water or Mountain is legal!
  s.grid[4][3] = 'prairie';
  s.grid[5][3] = 'water'; // South (closest to P1 HQ at [2, 13]!)
  s.grid[3][3] = 'mountain';
  s.grid[4][2] = 'mountain';
  s.grid[4][4] = 'water';
  assert.equal(canVillagerStartWallBuilder(s, v2.id).ok, true);
  // HQ is at (2, 13); (3, 5) has Manhattan dist 1+8=9, (2, 4) has 0+9=9 -> tie broken by higher stars (mountain=4 > water=0 -> (2, 4))!
  const stepToMtn = resolveWallBuilderStepBackTile(s, v2.id, [{ x: 3, y: 4 }]);
  assert.deepEqual(stepToMtn, { x: 2, y: 4 });
  const mtnStepRes = startVillagerWallBlueprint(s, v2.id, [{ x: 3, y: 4 }]);
  assert.equal(mtnStepRes.ok, true);
  assert.deepEqual({ x: v2.x, y: v2.y }, { x: 2, y: 4 });

  // 5. Zero legal step-back tiles (surrounded on all 4 sides by existing walls) is cleanly rejected
  const bx = 12;
  const by = 4;
  s.grid[by][bx] = 'prairie';
  for (const [dx, dy] of [[0, -1], [1, 0], [0, 1], [-1, 0]]) {
    s.buildings.push({
      id: s.nextId++,
      x: bx + dx,
      y: by + dy,
      team: 1,
      faction: 'egyptians',
      type: 'wall',
      hp: 10,
      maxHp: 10,
      acted: true,
      underConstruction: false,
      turnsLeft: 0
    });
  }
  v.x = bx;
  v.y = by;
  v.moved = false;
  v.acted = false;
  v.lastMovePrevTile = null;
  v.buildingTargetId = null;
  assert.equal(resolveWallBuilderStepBackTile(s, v.id, [{ x: bx, y: by }]), null);
  assert.equal(canVillagerStartWallBuilder(s, v.id).hasStepBack, false);
  assert.equal(startVillagerWallBlueprint(s, v.id, [{ x: bx, y: by }]).ok, false);

  // 6. Wildlife fleeing from root tile CAN land on the exact open Plains step-back tile!
  const wx = 12;
  const wy = 10;
  for (let dy = -1; dy <= 1; dy++) {
    for (let dx = -1; dx <= 1; dx++) {
      if (dx === 0 && dy === 0) continue;
      s.grid[wy + dy][wx + dx] = 'water';
    }
  }
  // Leave ONLY (wx - 1, wy) as open Plains -> both step-back AND fleeing Bunnies land there!
  s.grid[wy][wx - 1] = 'prairie';
  s.grid[wy][wx] = 'food_bunnies';
  s.tileCharges[wy][wx] = 6;
  v.x = wx;
  v.y = wy;
  v.lastMovePrevTile = { x: wx - 1, y: wy };
  const coLandRes = startVillagerWallBlueprint(s, v.id, [{ x: wx, y: wy }]);
  assert.equal(coLandRes.ok, true);
  assert.deepEqual(coLandRes.stepBackTile, { x: wx - 1, y: wy });
  assert.equal(coLandRes.displacedWildlife.length, 1);
  assert.equal(coLandRes.displacedWildlife[0].toX, wx - 1);
  assert.equal(coLandRes.displacedWildlife[0].toY, wy);
  assert.equal(s.grid[wy][wx - 1], 'food_bunnies');
  assert.equal(v.x, wx - 1);
  assert.equal(v.y, wy);
  assert.equal(s.grid[wy][wx], 'prairie');

  // 7. Fog of War: Wall blueprint painting NEVER extends Line of Sight beyond current visibility
  const fogS = createGameState({ fogOfWar: true, mapSize: 'small', seed: 4300 });
  const fv = fogS.units.find(u => u.team === 1 && u.type === 'villager');
  fogS.players[1].resources = { meat: 10, wood: 30, coin: 60 };
  // Far opposite corner is strictly in Fog of War -> must be invalid!
  assert.equal(isValidWallBlueprintTile(fogS, 1, fogS.size - 1, 0, fv.id), false);
});

test('DEC-042: Natural Proliferation Rate Slider tiers (Low 30%/1.10x, Medium 45%/1.30x, High 65%/1.55x), Cap Enforcement & Persistence', () => {
  assert.deepEqual(PROLIFERATION_RATE_ORDER, ['low', 'medium', 'high']);
  assert.equal(PROLIFERATION_RATES.low.spawnChance, 0.3);
  assert.equal(PROLIFERATION_RATES.low.carryingCapMult, 1.1);
  assert.equal(PROLIFERATION_RATES.medium.spawnChance, 0.45);
  assert.equal(PROLIFERATION_RATES.medium.carryingCapMult, 1.3);
  assert.equal(PROLIFERATION_RATES.high.spawnChance, 0.65);
  assert.equal(PROLIFERATION_RATES.high.carryingCapMult, 1.55);

  // Default state uses Medium
  const defState = createGameState({ mapSize: 'small', seed: 4201 });
  assert.equal(defState.proliferationRate, 'medium');
  assert.equal(getProliferationConfig(defState).id, 'medium');

  // Low vs High carrying cap enforcement on identical initial setup (initial = 10 -> Low cap = 11, High cap = 16)
  const runCapSim = rate => {
    const st = createGameState({ mapSize: 'small', seed: 4202, proliferationRate: rate });
    for (let y = 0; y < st.size; y++) {
      for (let x = 0; x < st.size; x++) {
        st.grid[y][x] = 'prairie';
        st.tileCharges[y][x] = 0;
        st.babyTurns[y][x] = 0;
      }
    }
    st.buildings = [];
    st.units = [];
    st.natureInitialCounts = { forest: 10, food: 0 };
    // Place 10 well-spaced adult forests so crowding never blocks sprouting
    const coords = [
      [1, 1], [4, 1], [7, 1], [10, 1], [13, 1],
      [1, 6], [4, 6], [7, 6], [10, 6], [13, 6]
    ];
    for (const [fx, fy] of coords) {
      st.grid[fy][fx] = 'forest';
      st.tileCharges[fy][fx] = MAX_RESOURCE_CHARGES;
    }
    for (let c = 0; c < 6; c++) {
      st.day = 5 + c * 10;
      advanceNatureCycleOnNewDay(st);
    }
    return countNatureCategoryTiles(st.grid).forest;
  };

  const lowForests = runCapSim('low');
  const highForests = runCapSim('high');
  assert.equal(lowForests, 11, 'Low proliferation (1.10x of 10) must cap at 11 forests');
  assert.equal(highForests, 16, 'High proliferation (1.55x of 10) must grow up to cap 16 forests');

  // Save/Load & Restart preserve proliferationRate (and legacy snapshots default cleanly to 'medium')
  const highState = createGameState({ mapSize: 'small', seed: 4203, proliferationRate: 'high' });
  const saved = serializeGameState(highState);
  assert.equal(saved.proliferationRate, 'high');
  const loaded = deserializeGameState(saved);
  assert.equal(loaded.proliferationRate, 'high');
  const restarted = restartGameState(loaded);
  assert.equal(restarted.proliferationRate, 'high');

  const legacySnap = { ...saved };
  delete legacySnap.proliferationRate;
  if (legacySnap.matchConfig) delete legacySnap.matchConfig.proliferationRate;
  assert.equal(deserializeGameState(legacySnap).proliferationRate, 'medium');
});

test('DEC-044: Guard Towers Auto-Fire at Turn Start (Siege First -> Strongest HP x Power, Fog & Mandatory Sacrifice Guards)', () => {
  const s = createGameState({
    playerFaction: 'egyptians',
    aiFaction: 'greeks',
    mapSize: 'small',
    fogOfWar: false,
    seed: 4401
  });
  for (let y = 0; y < s.size; y++) {
    for (let x = 0; x < s.size; x++) {
      s.grid[y][x] = 'prairie';
    }
  }
  s.buildings = [
    { id: 1, x: 1, y: 1, team: 1, faction: 'egyptians', type: 'hq', hp: 25, maxHp: 25, underConstruction: false, acted: false },
    { id: 2, x: 14, y: 14, team: 2, faction: 'greeks', type: 'hq', hp: 25, maxHp: 25, underConstruction: false, acted: false },
    { id: 3, x: 7, y: 7, team: 1, faction: 'egyptians', type: 'tower', hp: 15, maxHp: 15, underConstruction: false, acted: false },
    // Under-construction tower in firing range must NOT auto-fire
    { id: 4, x: 6, y: 7, team: 1, faction: 'egyptians', type: 'tower', hp: 15, maxHp: 15, underConstruction: true, turnsLeft: 2, acted: false }
  ];
  s.units = [
    { id: 10, x: 1, y: 2, team: 1, faction: 'egyptians', type: 'villager', hp: 10, maxHp: 10, moved: false, acted: false, cargo: [] },
    // Enemy units in range (1-3) of tower at (7,7):
    // Full-HP Knight (Power 9 * 10 = 90) vs damaged Ram (Siege!) -> Siege MUST win priority #1!
    { id: 20, x: 8, y: 7, team: 2, faction: 'greeks', type: 'knight', hp: 10, maxHp: 10, moved: false, acted: false, cargo: [] },
    { id: 21, x: 7, y: 9, team: 2, faction: 'greeks', type: 'ram', hp: 5, maxHp: 10, moved: false, acted: false, cargo: [] },
    { id: 22, x: 9, y: 7, team: 2, faction: 'greeks', type: 'spearman', hp: 10, maxHp: 10, moved: false, acted: false, cargo: [] }
  ];

  // 1. Target priority #1: Siege (Ram) beats full-HP Knight and Spearman
  const tower = s.buildings.find(b => b.id === 3);
  const firstPick = pickAutoTowerTarget(s, tower);
  assert.ok(firstPick);
  assert.equal(firstPick.targetId, 21, 'Guard Tower must prioritize Siege unit (Ram) over non-siege Knight');

  // 2. Target priority #2: Without Siege, strongest by remaining HP x Power wins
  // Damaged Knight (Power 9 * 5 HP = 45) vs Full Spearman (Power 6 * 10 HP = 60) -> Full Spearman (60) beats damaged Knight (45)!
  s.units = s.units.filter(u => u.id !== 21);
  const knight = s.units.find(u => u.id === 20);
  knight.hp = 5;
  const secondPick = pickAutoTowerTarget(s, tower);
  assert.ok(secondPick);
  assert.equal(secondPick.targetId, 22, 'Full-HP Spearman (6*10=60) must beat damaged 5-HP Knight (9*5=45)');

  // Now raise Knight to 8 HP (9*8=72 > 60) -> Knight wins!
  knight.hp = 8;
  const thirdPick = pickAutoTowerTarget(s, tower);
  assert.ok(thirdPick);
  assert.equal(thirdPick.targetId, 20, '8-HP Knight (9*8=72) must beat full-HP Spearman (6*10=60)');

  // 3. endTurn into Team 1 automatically fires completed Guard Tower and logs tower_autofire event
  s.activeTeam = 2;
  tower.acted = true; // Should reset at start of Team 1's turn, then auto-fire!
  const knightHpBefore = knight.hp;
  endTurn(s);
  assert.equal(s.activeTeam, 1);
  assert.equal(tower.acted, true, 'Guard Tower should be marked acted after start-of-turn auto-fire');
  const fireEvs = s.turnEvents.filter(ev => ev.type === 'tower_autofire');
  assert.equal(fireEvs.length, 1, 'Exactly 1 completed tower should auto-fire while under-construction tower stays silent');
  assert.equal(fireEvs[0].towerId, 3);
  assert.equal(fireEvs[0].combatResult.defenderId, 20);
  assert.ok(knight.hp < knightHpBefore, 'Auto-fired Guard Tower must damage the prioritized Knight');

  // 4. Fog of War & Forest Stealth: Enemy hidden in Forest >1 tile away from Tower is NOT auto-targeted
  const fogS = createGameState({
    playerFaction: 'egyptians',
    aiFaction: 'greeks',
    mapSize: 'small',
    fogOfWar: true,
    seed: 4402
  });
  for (let y = 0; y < fogS.size; y++) {
    for (let x = 0; x < fogS.size; x++) {
      fogS.grid[y][x] = 'prairie';
    }
  }
  fogS.grid[7][9] = 'forest';
  fogS.buildings = [
    { id: 1, x: 1, y: 1, team: 1, faction: 'egyptians', type: 'hq', hp: 25, maxHp: 25, underConstruction: false, acted: false },
    { id: 2, x: 14, y: 14, team: 2, faction: 'greeks', type: 'hq', hp: 25, maxHp: 25, underConstruction: false, acted: false },
    { id: 3, x: 7, y: 7, team: 1, faction: 'egyptians', type: 'tower', hp: 15, maxHp: 15, underConstruction: false, acted: false }
  ];
  fogS.units = [
    { id: 10, x: 1, y: 2, team: 1, faction: 'egyptians', type: 'villager', hp: 10, maxHp: 10, moved: false, acted: false, cargo: [] },
    // Hidden in Forest 2 tiles from tower (beyond tower 1-tile stealth reveal without Cartography)
    { id: 25, x: 9, y: 7, team: 2, faction: 'greeks', type: 'knight', hp: 10, maxHp: 10, moved: false, acted: false, cargo: [] }
  ];
  assert.equal(pickAutoTowerTarget(fogS, fogS.buildings[2]), null, 'Tower must not auto-fire at hidden enemy in Forest');

  // 5. Mandatory Sacrifice guard: Towers do not auto-fire while owner is locked in mustSacrifice
  const sacS = createGameState({ fogOfWar: false, mapSize: 'small', seed: 4403 });
  sacS.buildings = [
    { id: 1, x: 1, y: 1, team: 1, faction: 'egyptians', type: 'hq', hp: 25, maxHp: 25, underConstruction: false, acted: false },
    { id: 2, x: 14, y: 14, team: 2, faction: 'greeks', type: 'hq', hp: 25, maxHp: 25, underConstruction: false, acted: false },
    { id: 3, x: 7, y: 7, team: 1, faction: 'egyptians', type: 'tower', hp: 15, maxHp: 15, underConstruction: false, acted: false }
  ];
  // HQ cap = 5; 1 tower (1 pop) + 6 villagers = 7 pop > 5 -> with overCapGrace=true, next endTurn triggers mustSacrifice!
  sacS.players[1].overCapGrace = true;
  sacS.units = [
    { id: 10, x: 1, y: 2, team: 1, faction: 'egyptians', type: 'villager', hp: 10, maxHp: 10, moved: false, acted: false, cargo: [] },
    { id: 11, x: 2, y: 1, team: 1, faction: 'egyptians', type: 'villager', hp: 10, maxHp: 10, moved: false, acted: false, cargo: [] },
    { id: 12, x: 2, y: 2, team: 1, faction: 'egyptians', type: 'villager', hp: 10, maxHp: 10, moved: false, acted: false, cargo: [] },
    { id: 13, x: 1, y: 3, team: 1, faction: 'egyptians', type: 'villager', hp: 10, maxHp: 10, moved: false, acted: false, cargo: [] },
    { id: 14, x: 2, y: 3, team: 1, faction: 'egyptians', type: 'villager', hp: 10, maxHp: 10, moved: false, acted: false, cargo: [] },
    { id: 15, x: 3, y: 1, team: 1, faction: 'egyptians', type: 'villager', hp: 10, maxHp: 10, moved: false, acted: false, cargo: [] },
    { id: 29, x: 8, y: 7, team: 2, faction: 'greeks', type: 'spearman', hp: 10, maxHp: 10, moved: false, acted: false, cargo: [] }
  ];
  sacS.activeTeam = 2;
  endTurn(sacS);
  assert.equal(sacS.players[1].mustSacrifice, true);
  assert.equal(sacS.turnEvents.filter(ev => ev.type === 'tower_autofire').length, 0, 'Tower must not auto-fire during mustSacrifice');
  assert.equal(sacS.units.find(u => u.id === 29).hp, 10);
});

test('Transport Vehicles: Civilians (Villagers) and Soldiers can board and unload from Wagons; automated/mounted/siege excluded', () => {
  const s = createGameState({
    playerFaction: 'egyptians',
    aiFaction: 'greeks',
    mapSize: 'small',
    fogOfWar: false,
    seed: 4501
  });
  for (let y = 0; y < s.size; y++) {
    for (let x = 0; x < s.size; x++) {
      s.grid[y][x] = 'prairie';
    }
  }
  s.grid[6][5] = 'forest';
  s.buildings = [
    { id: 1, x: 1, y: 1, team: 1, faction: 'egyptians', type: 'hq', hp: 25, maxHp: 25, underConstruction: false, acted: false },
    { id: 2, x: 14, y: 14, team: 2, faction: 'greeks', type: 'hq', hp: 25, maxHp: 25, underConstruction: false, acted: false }
  ];
  const wagon = { id: 100, x: 6, y: 6, team: 1, faction: 'egyptians', type: 'wagon', hp: 10, maxHp: 10, moved: false, acted: false, cargo: [] };
  const villager = { id: 101, x: 5, y: 6, team: 1, faction: 'egyptians', type: 'villager', hp: 10, maxHp: 10, moved: false, acted: false, harvesting: true, cargo: [] };
  const spearman = { id: 102, x: 7, y: 6, team: 1, faction: 'egyptians', type: 'spearman', hp: 10, maxHp: 10, moved: false, acted: false, cargo: [] };
  const villager2 = { id: 103, x: 6, y: 5, team: 1, faction: 'egyptians', type: 'villager', hp: 10, maxHp: 10, moved: false, acted: false, cargo: [] };
  const cavalry = { id: 104, x: 6, y: 7, team: 1, faction: 'egyptians', type: 'cavalry', hp: 10, maxHp: 10, moved: false, acted: false, cargo: [] };
  const donkey = { id: 105, x: 5, y: 7, team: 1, faction: 'egyptians', type: 'donkey', hp: 5, maxHp: 5, moved: false, acted: false, cargo: [] };
  s.units = [wagon, villager, spearman, villager2, cavalry, donkey];

  // Eligibility checks
  assert.equal(canUnitBoardTransport(villager, wagon), true, 'Villager (civilian) must be able to board Wagon');
  assert.equal(canUnitBoardTransport(spearman, wagon), true, 'Spearman (soldier) must be able to board Wagon');
  assert.equal(canUnitBoardTransport(cavalry, wagon), false, 'Mounted Cavalry must not board Wagon');
  assert.equal(canUnitBoardTransport(donkey, wagon), false, 'Automated Trade Donkey must not board Wagon');

  // Villager reachable tiles include the Wagon square; boarding clears harvesting state
  const vReach = getReachableTiles(s, villager.id);
  assert.equal(vReach.stoppable.has('6,6'), true, 'Villager should see friendly Wagon tile as stoppable');
  const boardRes1 = moveUnit(s, villager.id, 6, 6);
  assert.equal(boardRes1.ok, true);
  assert.equal(boardRes1.loadedIntoWagon, wagon.id);
  assert.equal(wagon.cargo.length, 1);
  assert.equal(wagon.cargo[0].type, 'villager');
  assert.equal(wagon.cargo[0].harvesting, false, 'Boarding Wagon must clear active harvesting state');

  // Spearman boards 2nd slot -> Wagon is now full (2/2) -> 3rd unit (villager2) cannot board
  const boardRes2 = moveUnit(s, spearman.id, 6, 6);
  assert.equal(boardRes2.ok, true);
  assert.equal(wagon.cargo.length, 2);
  assert.equal(canUnitBoardTransport(villager2, wagon), false, 'Full Wagon (2/2) must reject additional units');
  assert.equal(getReachableTiles(s, villager2.id).stoppable.has('6,6'), false);

  // Loading never exhausts the transport
  assert.equal(wagon.acted, false, 'Loading units into Wagon must NOT exhaust Wagon');

  // Unloading passenger #1 and passenger #2 never exhausts the transport (can still move afterwards!)
  const unloadRes = unloadWagon(s, wagon.id, 0, 5, 6);
  assert.equal(unloadRes.ok, true);
  assert.equal(unloadRes.unit.type, 'villager');
  assert.equal(getUnitAt(s, 5, 6)?.id, villager.id);
  assert.equal(wagon.cargo.length, 1);
  assert.equal(wagon.acted, false, 'Unloading 1st passenger must NOT exhaust Wagon');

  const unloadRes2 = unloadWagon(s, wagon.id, 0, 7, 6);
  assert.equal(unloadRes2.ok, true);
  assert.equal(unloadRes2.unit.type, 'spearman');
  assert.equal(wagon.cargo.length, 0);
  assert.equal(wagon.acted, false, 'Unloading final passenger must NOT exhaust Wagon');

  // Because Wagon has not moved yet, it can still move after unloading both passengers!
  const postUnloadMove = moveUnit(s, wagon.id, 8, 6);
  assert.equal(postUnloadMove.ok, true, 'Unmoved Wagon must still be able to move after unloading');
});

test('Battle Theater: previewCombat metadata, terrain backdrops, body scaling, combat SFX & two-stage tap-to-skip', () => {
  // 1. previewCombat enriches combat results with terrain, armor tier, max HP, incendiary & modifier badges
  const s = createGameState({
    playerFaction: 'vikings',
    aiFaction: 'egyptians',
    mapSize: 'small',
    fogOfWar: false,
    seed: 5501
  });
  for (let y = 0; y < s.size; y++) {
    for (let x = 0; x < s.size; x++) s.grid[y][x] = 'prairie';
  }
  s.grid[6][6] = 'forest';
  s.grid[6][7] = 'mountain';
  s.players[1].research.unlocked = ['mil_1', 'sci_6']; // Bronze tier (mil_1) + Incendiary (sci_6)
  s.players[2].research.unlocked = ['mil_1', 'mil_6']; // Iron tier (mil_6)

  s.units.push(
    { id: 801, x: 6, y: 6, team: 1, faction: 'vikings', type: 'spearman', hp: 10, maxHp: 10, moved: false, acted: false, cargo: [] },
    { id: 802, x: 7, y: 6, team: 2, faction: 'egyptians', type: 'cavalry', hp: 8, maxHp: 10, moved: false, acted: false, cargo: [] },
    { id: 803, x: 4, y: 6, team: 1, faction: 'vikings', type: 'catapult', hp: 10, maxHp: 10, moved: false, acted: false, cargo: [] }
  );
  s.buildings.push({
    id: 810, x: 7, y: 7, team: 2, faction: 'egyptians', type: 'wall', hp: 10, maxHp: 10, underConstruction: false, acted: false
  });

  const meleeCr = previewCombat(s, 801, 7, 6, false);
  assert.ok(meleeCr);
  assert.equal(meleeCr.attackerTerrain, 'forest');
  assert.equal(meleeCr.terrain, 'mountain');
  assert.equal(meleeCr.attackerArmorTier, 'bronze');
  assert.equal(meleeCr.defenderArmorTier, 'iron');
  assert.equal(meleeCr.attackerTerrainStars, TERRAIN_TYPES.forest.stars);
  assert.equal(meleeCr.defenderTerrainStars, TERRAIN_TYPES.mountain.stars);
  assert.equal(meleeCr.attackerMaxHp, 10);
  assert.equal(meleeCr.defenderMaxHp, 10);
  assert.equal(meleeCr.attackerIncendiary, false);
  assert.ok(meleeCr.strikeModifierTag && meleeCr.strikeModifierTag.includes('Advantage'));

  const siegeCr = previewCombat(s, 803, 7, 7, false);
  assert.ok(siegeCr);
  assert.equal(siegeCr.isBuilding, true);
  assert.equal(siegeCr.attackerIncendiary, true);
  assert.ok(siegeCr.strikeModifierTag && siegeCr.strikeModifierTag.includes('Siege') && siegeCr.strikeModifierTag.includes('Incendiary'));

  // 2. Terrain-to-backdrop mapping covers all 7 battle arenas
  assert.equal(mapTerrainToBackdrop('prairie', false), 'prairie');
  assert.equal(mapTerrainToBackdrop('food', false), 'meadow_orchard');
  assert.equal(mapTerrainToBackdrop('food_deer', false), 'meadow_orchard');
  assert.equal(mapTerrainToBackdrop('food_bunnies', false), 'meadow_orchard');
  assert.equal(mapTerrainToBackdrop('forest', false), 'forest');
  assert.equal(mapTerrainToBackdrop('mountain', false), 'mountain_gold');
  assert.equal(mapTerrainToBackdrop('mountain_plain', false), 'mountain_plain');
  assert.equal(mapTerrainToBackdrop('water', false), 'water');
  assert.equal(mapTerrainToBackdrop('town_site', false), 'settlement');
  assert.equal(mapTerrainToBackdrop('prairie', true), 'settlement');

  // 3. Squad body-count scaling (10 HP -> 5 infantry / 3 cavalry / 2 ballista / 1 heavy siege or building)
  assert.equal(getBattleBodyCount('archer', 10, false), 5);
  assert.equal(getBattleBodyCount('archer', 8, false), 4);
  assert.equal(getBattleBodyCount('archer', 7, false), 4);
  assert.equal(getBattleBodyCount('archer', 1, false), 1);
  assert.equal(getBattleBodyCount('archer', 0, false), 0);
  assert.equal(getBattleBodyCount('cavalry', 10, false), 3);
  assert.equal(getBattleBodyCount('cavalry', 6, false), 2);
  assert.equal(getBattleBodyCount('ballista', 10, false), 2);
  assert.equal(getBattleBodyCount('ballista', 4, false), 1);
  assert.equal(getBattleBodyCount('ram', 10, false), 1);
  assert.equal(getBattleBodyCount('catapult', 10, false), 1);
  assert.equal(getBattleBodyCount('wall', 10, true), 1);

  // 4. Two-stage tap-to-skip: 1st tap jumps to counterattack, 2nd tap finishes; single-phase exits on 1st tap
  assert.equal(resolveTapSkipAction({ hasCounter: true, t: 0.35, counterStart: 1.28 }), 'jump_to_counter');
  assert.equal(resolveTapSkipAction({ hasCounter: true, t: 1.28, counterStart: 1.28 }), 'finish');
  assert.equal(resolveTapSkipAction({ hasCounter: true, t: 1.55, counterStart: 1.28 }), 'finish');
  assert.equal(resolveTapSkipAction({ hasCounter: false, t: 0.35, counterStart: 1.28 }), 'finish');

  // 5. BattleTheater toggle & Combat SFX catalogue integrity
  const bt = new BattleTheater();
  assert.equal(bt.enabled, true);
  assert.equal(bt.toggleEnabled(), false);
  assert.equal(bt.toggleEnabled(), true);
  assert.equal(COMBAT_SFX_CATEGORIES.length, 9);
  assert.equal(COMBAT_SFX_CATEGORIES.includes('sling'), false);
  assert.equal(TERRAIN_MARCH_SFX_CATEGORIES.length, 5);
  assert.equal(getCombatSfxFilename('siege_impact', 2), 'sfx_combat_siege_impact_2.mp3');
  assert.equal(getCombatSfxFilename('blade', 1), 'sfx_combat_blade_1.mp3');
  assert.equal(getCombatSfxFilename('march_water', 3), 'sfx_combat_march_water_3.mp3');
  assert.equal(getTerrainMarchSfxCategory('forest'), 'march_forest');
  assert.equal(getTerrainMarchSfxCategory('water'), 'march_water');
  assert.equal(getTerrainMarchSfxCategory('settlement'), 'march_cobble');
  assert.equal(getTerrainMarchSfxCategory('mountain_gold'), 'march_stone');
  assert.equal(getTerrainMarchSfxCategory('prairie'), 'march_grass');

  // 6. 5-Act Advance Wars pacing timeline: entrance march/roll, ready beat, synced impacts & KO outro hold
  const meleeTl = computeBattleTimeline({
    isRanged: false,
    isBuildingAttacker: false,
    unitType: 'swordsman',
    hasCounter: true,
    defenderDestroyed: false,
    attackerDestroyed: false
  });
  assert.ok(meleeTl.enterDur >= 0.6, 'Infantry attacker should march onto screen');
  assert.ok(meleeTl.actionStart > meleeTl.enterEnd + 0.2, 'Should hold a brief ready beat after arriving');
  assert.ok(meleeTl.counterStart > meleeTl.strike1End + 0.2, 'Should pause briefly before Defender counterattacks');
  assert.ok(meleeTl.totalT >= 3.8, 'Full melee exchange with counterattack should breathe cleanly (~4s)');

  const ramTl = computeBattleTimeline({
    isRanged: false,
    isBuildingAttacker: false,
    unitType: 'ram',
    hasCounter: false,
    defenderDestroyed: true
  });
  assert.ok(ramTl.enterDur >= 0.7, 'Battering ram should roll deliberately onto screen');
  assert.ok(ramTl.outroDur >= 0.8, 'Destroyed target should get extended dramatic outro hold');
  assert.ok(ramTl.totalT >= 3.0);

  const catTl = computeBattleTimeline({
    isRanged: true,
    isBuildingAttacker: false,
    unitType: 'catapult',
    projType: 'boulder',
    hasCounter: false
  });
  assert.ok(catTl.launchT > catTl.actionStart + 0.28, 'Catapult should visibly wind up before launching');
  assert.equal(Number((catTl.hit1T - catTl.launchT).toFixed(2)), Number(catTl.projDur.toFixed(2)));

  const towerTl = computeBattleTimeline({
    isRanged: true,
    isBuildingAttacker: true,
    unitType: 'tower',
    projType: 'arrow',
    hasCounter: false
  });
  assert.equal(towerTl.enterDur, 0, 'Guard Tower stands already in place rather than marching in');
  assert.ok(towerTl.actionStart >= 0.6, 'Guard Tower should still hold an establishing beat before firing');
});




