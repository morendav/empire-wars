// Core constants, faction definitions, and approved balance tables (DEC-012, DEC-015, DEC-016)

export const GRID_SIZE = 16;
export const MAP_SIZES = {
  small:  { id: 'small',  size: 16, label: 'Small (16×16)',  desc: 'Fast skirmish (256 tiles)' },
  medium: { id: 'medium', size: 20, label: 'Medium (20×20)', desc: 'Balanced theater (400 tiles)' },
  large:  { id: 'large',  size: 24, label: 'Large (24×24)',  desc: 'Grand campaign (576 tiles)' }
};
export const MAP_DENSITY_ORDER = ['low', 'medium', 'high'];
export const MAP_DENSITIES = {
  low: {
    id: 'low',
    index: 0,
    label: 'Low',
    capRatio: 0.14,
    desc: 'Open plains — fewer forests, hills & water obstacles'
  },
  medium: {
    id: 'medium',
    index: 1,
    label: 'Medium',
    capRatio: 0.24,
    desc: 'Balanced mix of resources, cover & open lanes'
  },
  high: {
    id: 'high',
    index: 2,
    label: 'High',
    capRatio: 0.36,
    desc: 'Dense forests, gold mountains, orchards & lakes'
  }
};
export const POWER_COOLDOWN = 7;
export const STARTING_RESOURCES = { meat: 4, wood: 4, coin: 4 };

export const AI_DIFFICULTY_ORDER = ['skirmish', 'veteran', 'emperor'];
export const AI_DIFFICULTIES = {
  skirmish: {
    id: 'skirmish',
    label: 'Skirmish',
    desc: 'Relaxed entry pace (symmetric start, straightforward tactics & light defenses)',
    startBonus: 0,
    turnCoinBonus: 0,
    turnMeatBonus: 0,
    turnWoodBonus: 0,
    maxMilitarySpawnsPerTurn: 99,
    tradePasses: 2,
    powerMinDay: 4,
    focusFireWeight: 0.65,
    smartTactics: false,
    masterTactics: false
  },
  veteran: {
    id: 'veteran',
    label: 'Veteran',
    desc: 'Symmetric economy with active scouting, counter-builds & regiment tactics',
    startBonus: 0,
    turnCoinBonus: 0,
    turnMeatBonus: 0,
    turnWoodBonus: 0,
    maxMilitarySpawnsPerTurn: 99,
    tradePasses: 4,
    powerMinDay: 2,
    focusFireWeight: 1.15,
    smartTactics: true,
    masterTactics: false
  },
  emperor: {
    id: 'emperor',
    label: 'Emperor',
    desc: 'Ruthless tactician (+3 start resources, +2 Coin/+1 Meat/+1 Wood/day & lethal regiments)',
    startBonus: 3,
    turnCoinBonus: 2,
    turnMeatBonus: 1,
    turnWoodBonus: 1,
    maxMilitarySpawnsPerTurn: 99,
    tradePasses: 5,
    powerMinDay: 1,
    focusFireWeight: 1.55,
    smartTactics: true,
    masterTactics: true
  }
};

export const AI_PLAYSTYLE_ORDER = ['balanced', 'aggressive', 'defensive'];
export const AI_PLAYSTYLES = {
  balanced: {
    id: 'balanced',
    label: 'Balanced',
    desc: 'Steady expansion, tactical walls/towers & combined-arms regiments'
  },
  aggressive: {
    id: 'aggressive',
    label: 'Aggressive',
    desc: 'Active Scouts, periodic multi-size strike regiments & forward choke walls'
  },
  defensive: {
    id: 'defensive',
    label: 'Defensive',
    desc: 'Fortified Town/HQ wall-and-gate bastions, 2× Towers/center & large garrisons'
  }
};

export const FACTIONS = {
  egyptians: {
    id: 'egyptians',
    spritePrefix: 'egyptian',
    name: 'Egyptians',
    commander: 'Pharaoh Ramesses',
    color: '#d99b26',
    colorLight: '#fde68a',
    colorDark: '#78350f',
    portrait: 'portrait_commander_egyptian.png',
    powerName: 'Sun Decree',
    powerDesc: 'Reset all friendly units and towers that have acted so they can act again this turn.'
  },
  greeks: {
    id: 'greeks',
    spritePrefix: 'greek',
    name: 'Greeks',
    commander: 'Strategos Pericles',
    color: '#2563eb',
    colorLight: '#93c5fd',
    colorDark: '#1e3a8a',
    portrait: 'portrait_commander_greek.png',
    powerName: 'Polis Patronage',
    powerDesc: '50% off (rounded up) all unit and building resource costs this turn.'
  },
  vikings: {
    id: 'vikings',
    spritePrefix: 'viking',
    name: 'Vikings',
    commander: 'Jarl Ragnar',
    color: '#16a34a',
    colorLight: '#86efac',
    colorDark: '#14532d',
    portrait: 'portrait_commander_viking.png',
    powerName: 'Berserker Fury',
    powerDesc: 'All friendly non-ranged (melee) units deal 1.5x damage this turn.'
  }
};

export const MAX_RESOURCE_CHARGES = 10;
export const NATURE_RECOVERY_AMOUNT = 3;
export const NATURE_CYCLE_TURNS = 10;
export const NATURE_BABY_GROW_TURNS = 5;
export const NATURE_SPAWN_CHANCE = 0.45;
export const NATURE_CARRYING_CAPACITY_MULT = 1.3;
export const PROLIFERATION_RATE_ORDER = ['low', 'medium', 'high'];
export const PROLIFERATION_RATES = {
  low: {
    id: 'low',
    index: 0,
    label: 'Low',
    spawnChance: 0.3,
    carryingCapMult: 1.1,
    desc: 'Sparse regrowth (30% sprout · 1.10× cap) — resources tighten steadily'
  },
  medium: {
    id: 'medium',
    index: 1,
    label: 'Medium',
    spawnChance: 0.45,
    carryingCapMult: 1.3,
    desc: 'Balanced & lively (45% sprout · 1.30× cap) without crowding the center'
  },
  high: {
    id: 'high',
    index: 2,
    label: 'High',
    spawnChance: 0.65,
    carryingCapMult: 1.55,
    desc: 'Lush, fast-rebounding forests & wildlife (65% sprout · 1.55× cap)'
  }
};
export const NATURE_CROWDING_CAP = {
  forest: 4,
  food: 2
};
export const MAX_REGIMENT_SIZE = 6;
export const REGIMENT_MAX_SPREAD = 5;

export const TERRAIN_TYPES = {
  prairie: {
    id: 'prairie',
    name: 'Prairie',
    sprite: 'terrain_prairie.jpg',
    sprites: [
      'terrain_prairie.jpg',
      'terrain_prairie_2.jpg',
      'terrain_prairie_3.jpg',
      'terrain_prairie_4.jpg',
      'terrain_prairie_5.jpg'
    ],
    stars: 1,
    moveCost: { civilian: 1, soldier: 1, stable: 1, siege: 1 },
    resource: null,
    visionBonus: 0
  },
  food: {
    id: 'food',
    name: 'Orchard & Grain',
    sprite: 'terrain_food.jpg',
    stars: 1,
    moveCost: { civilian: 1, soldier: 1, stable: 1, siege: 1 },
    resource: 'meat',
    depletesInto: 'prairie',
    natureCategory: 'food',
    babyTerrain: 'food_baby',
    visionBonus: 0
  },
  food_deer: {
    id: 'food_deer',
    name: 'Flock of Deer',
    sprite: 'terrain_food_deer.jpg',
    stars: 1,
    moveCost: { civilian: 1, soldier: 1, stable: 1, siege: 1 },
    resource: 'meat',
    depletesInto: 'prairie',
    natureCategory: 'food',
    babyTerrain: 'food_deer_baby',
    visionBonus: 0
  },
  food_bunnies: {
    id: 'food_bunnies',
    name: 'Flock of Bunnies',
    sprite: 'terrain_food_bunnies.jpg',
    stars: 1,
    moveCost: { civilian: 1, soldier: 1, stable: 1, siege: 1 },
    resource: 'meat',
    depletesInto: 'prairie',
    natureCategory: 'food',
    babyTerrain: 'food_bunnies_baby',
    visionBonus: 0
  },
  food_baby: {
    id: 'food_baby',
    name: 'Young Orchard',
    sprite: 'terrain_food_orchard_baby.jpg',
    stars: 1,
    moveCost: { civilian: 1, soldier: 1, stable: 1, siege: 1 },
    resource: null,
    isBaby: true,
    maturesInto: 'food',
    natureCategory: 'food',
    visionBonus: 0
  },
  food_deer_baby: {
    id: 'food_deer_baby',
    name: 'Young Fawns',
    sprite: 'terrain_food_deer_baby.jpg',
    stars: 1,
    moveCost: { civilian: 1, soldier: 1, stable: 1, siege: 1 },
    resource: null,
    isBaby: true,
    maturesInto: 'food_deer',
    natureCategory: 'food',
    visionBonus: 0
  },
  food_bunnies_baby: {
    id: 'food_bunnies_baby',
    name: 'Baby Bunnies',
    sprite: 'terrain_food_bunnies_baby.jpg',
    stars: 1,
    moveCost: { civilian: 1, soldier: 1, stable: 1, siege: 1 },
    resource: null,
    isBaby: true,
    maturesInto: 'food_bunnies',
    natureCategory: 'food',
    visionBonus: 0
  },
  forest: {
    id: 'forest',
    name: 'Forest',
    sprite: 'terrain_forest.jpg',
    sprites: [
      'terrain_forest.jpg',
      'terrain_forest_2.jpg',
      'terrain_forest_3.jpg',
      'terrain_forest_4.jpg',
      'terrain_forest_5.jpg'
    ],
    stars: 2,
    moveCost: { civilian: 1, soldier: 1, stable: 2, siege: Infinity },
    resource: 'wood',
    depletesInto: 'prairie',
    natureCategory: 'forest',
    babyTerrain: 'forest_baby',
    stealth: true,
    visionBonus: 0
  },
  forest_baby: {
    id: 'forest_baby',
    name: 'Young Saplings',
    sprite: 'terrain_forest_1_baby.jpg',
    sprites: [
      'terrain_forest_1_baby.jpg',
      'terrain_forest_2_baby.jpg',
      'terrain_forest_3_baby.jpg',
      'terrain_forest_4_baby.jpg',
      'terrain_forest_5_baby.jpg'
    ],
    stars: 1,
    moveCost: { civilian: 1, soldier: 1, stable: 1, siege: 1 },
    resource: null,
    isBaby: true,
    maturesInto: 'forest',
    natureCategory: 'forest',
    visionBonus: 0
  },
  water: {
    id: 'water',
    name: 'River / Lake',
    sprite: 'terrain_water.jpg',
    sprites: ['terrain_water.jpg', 'terrain_water_2.jpg', 'terrain_water_3.jpg'],
    stars: 0,
    moveCost: { civilian: 2, soldier: 2, stable: 2, siege: Infinity },
    resource: null,
    visionBonus: 0
  },
  mountain: {
    id: 'mountain',
    name: 'Gold Mountain',
    sprite: 'terrain_mountain_gold.jpg',
    stars: 4,
    moveCost: { civilian: 2, soldier: 2, stable: 3, siege: Infinity },
    resource: 'coin',
    depletesInto: 'mountain_plain',
    visionBonus: 1,
    isMountain: true
  },
  mountain_plain: {
    id: 'mountain_plain',
    name: 'Rocky Mountain',
    sprite: 'terrain_mountain_plain.jpg',
    stars: 4,
    moveCost: { civilian: 2, soldier: 2, stable: 3, siege: Infinity },
    resource: null,
    visionBonus: 1,
    isMountain: true
  },
  town_site: {
    id: 'town_site',
    name: 'Unoccupied Town',
    sprite: 'terrain_town_unoccupied.jpg',
    stars: 3,
    moveCost: { civilian: 1, soldier: 1, stable: 1, siege: 1 },
    resource: null,
    visionBonus: 0
  }
};

export const FOOD_TERRAIN_IDS = ['food', 'food_deer', 'food_bunnies'];

/**
 * Returns the visual variant index [0 .. variantCount - 1] assigned during map generation
 * (`tileVariants[y][x]`), falling back to a deterministic coordinate hash for legacy snapshots.
 */
export function getTerrainVariantIndex(seed, x, y, variantCount, tileVariants = null) {
  if (!variantCount || variantCount <= 1) return 0;
  const assigned = tileVariants && tileVariants[y] && tileVariants[y][x];
  if (typeof assigned === 'number' && assigned >= 0) {
    return assigned % variantCount;
  }
  let h = ((Number(seed) || 1) ^ Math.imul(x + 11, 0x9e3779b1) ^ Math.imul(y + 37, 0x85ebca6b)) >>> 0;
  h = Math.imul(h ^ (h >>> 16), 0x7feb352d) >>> 0;
  h = Math.imul(h ^ (h >>> 15), 0x846ca68b) >>> 0;
  h = (h ^ (h >>> 16)) >>> 0;
  return h % variantCount;
}

export function getTerrainSpriteFilename(terrainId, seed = 1, x = 0, y = 0, tileVariants = null) {
  const tDef = TERRAIN_TYPES[terrainId] || TERRAIN_TYPES.prairie;
  const list = tDef.sprites;
  if (!Array.isArray(list) || list.length <= 1) return tDef.sprite;
  return list[getTerrainVariantIndex(seed, x, y, list.length, tileVariants)];
}

export function getUnitSpriteFilename(factionIdOrPrefix, unitType, armorTier = 'base') {
  const uDef = UNIT_TYPES[unitType];
  if (uDef && uDef.sharedSprite) return uDef.sharedSprite;
  const fObj = FACTIONS[factionIdOrPrefix];
  const prefix = fObj ? fObj.spritePrefix : factionIdOrPrefix;
  const tiers = uDef && Array.isArray(uDef.visualTiers) ? uDef.visualTiers : null;
  if (tiers) {
    if (armorTier === 'iron' && tiers.includes('iron')) {
      return `unit_${prefix}_${unitType}_iron.png`;
    }
    if (armorTier === 'bronze' && tiers.includes('bronze') && tiers.includes('base')) {
      return `unit_${prefix}_${unitType}_bronze.png`;
    }
  }
  return `unit_${prefix}_${unitType}.png`;
}

export function getBuildingSpriteFilename(factionIdOrPrefix, buildingType, variant = 1) {
  const bDef = BUILDING_TYPES[buildingType];
  if (bDef && bDef.sharedSprite) return bDef.sharedSprite;
  if (buildingType === 'wall') return 'building_wall_straight.png';
  if (buildingType === 'gate') return 'building_wall_gate_closed.png';
  const fObj = FACTIONS[factionIdOrPrefix];
  const prefix = fObj ? fObj.spritePrefix : factionIdOrPrefix;
  if (buildingType === 'house') {
    return `building_${prefix}_house_${variant === 2 ? 2 : 1}.png`;
  }
  return `building_${prefix}_${buildingType}.png`;
}

export const WALL_TILES_PER_DAY = 3;

export const RESEARCH_SCROLL_CONFIG = {
  initialScrollsOnBuild: 1,
  tier1CadenceDays: 3,   // Scrolls #2, #3, #4 (3 scrolls every 3 days)
  tier1ScrollLimit: 4,
  tier2CadenceDays: 5,   // Scrolls #5, #6, #7 (3 scrolls every 5 days)
  tier2ScrollLimit: 7,
  lateCadenceDays: 10,   // Scroll #8+ every 10 days
  fastCadenceDays: 3,
  fastScrollLimit: 7
};

export function getNextScrollCadenceDays(scrollsEarned) {
  const earned = Math.max(0, Number(scrollsEarned) || 0);
  if (earned < RESEARCH_SCROLL_CONFIG.tier1ScrollLimit) {
    return RESEARCH_SCROLL_CONFIG.tier1CadenceDays;
  }
  if (earned < RESEARCH_SCROLL_CONFIG.tier2ScrollLimit) {
    return RESEARCH_SCROLL_CONFIG.tier2CadenceDays;
  }
  return RESEARCH_SCROLL_CONFIG.lateCadenceDays;
}

export const RESEARCH_BRANCH_ORDER = ['economy', 'military', 'science'];

export const RESEARCH_BRANCHES = {
  economy: { id: 'economy', name: 'Economy', accent: '#f59e0b', desc: 'Market, Villagers, Trade Caravans, Pastures & Deep Mining' },
  military: { id: 'military', name: 'Military', accent: '#ef4444', desc: 'Barracks & Stables Armor Tiers, Unlocks, Speed & Doctrine' },
  science: { id: 'science', name: 'Science', accent: '#38bdf8', desc: 'Vision, Fortifications, Guard Towers & Workshop Siegecraft' }
};

export const RESEARCH_TREE = {
  // ===== ECONOMY BRANCH =====
  eco_1: {
    id: 'eco_1',
    branch: 'economy',
    tier: 1,
    days: 1,
    requires: null,
    name: 'Market Guilds',
    icon: 'market',
    cost: { wood: 2, coin: 2 },
    desc: 'Caps Market scarcity rates at 3:1 (instead of 4:1) and makes trade pressure decay twice as fast each turn.'
  },
  eco_2: {
    id: 'eco_2',
    branch: 'economy',
    tier: 2,
    days: 1,
    requires: 'eco_1',
    name: 'Improved Tools',
    icon: 'tools',
    cost: { wood: 2, coin: 3 },
    desc: 'Villagers gain +1 Movement (3 → 4) and +2 Armor retroactively.'
  },
  eco_3: {
    id: 'eco_3',
    branch: 'economy',
    tier: 3,
    days: 1,
    requires: 'eco_2',
    name: 'Sustainable Forestry',
    icon: 'forestry',
    cost: { wood: 3, coin: 3 },
    desc: 'Harvesting Forests only consumes a Wood charge every 2nd harvest (doubling forest lifespan), and young Forest saplings mature twice as fast (5 → 2 turns).'
  },
  eco_4: {
    id: 'eco_4',
    branch: 'economy',
    tier: 4,
    days: 2,
    requires: 'eco_3',
    name: 'Armored Caravans',
    icon: 'caravan',
    cost: { wood: 3, coin: 4 },
    desc: 'Trade Donkeys spawn in 1 day (instead of 2), move +1 tile faster (4 → 5), gain +3 HP & +2 Armor, and earn +1 bonus Coin per delivery.'
  },
  eco_5: {
    id: 'eco_5',
    branch: 'economy',
    tier: 5,
    days: 2,
    requires: 'eco_4',
    name: 'Free Trade',
    icon: 'trade',
    cost: { wood: 4, coin: 4 },
    desc: 'Your first Market trade each turn is 1:1 (normal scarcity applies to additional trades), and building construction costs drop by 1 Coin (min 1).'
  },
  eco_6: {
    id: 'eco_6',
    branch: 'economy',
    tier: 6,
    days: 2,
    requires: 'eco_5',
    name: 'Animal Husbandry',
    icon: 'husbandry',
    cost: { wood: 4, coin: 5 },
    visualTag: 'Unlocks Sheep Pasture',
    desc: 'Villagers can build destructible Sheep Pastures on Prairie tiles. Unharvested Pastures generate +2 Meat/day (max 10); harvesting yields 1 Meat/day and depletes 1/day.'
  },
  eco_7: {
    id: 'eco_7',
    branch: 'economy',
    tier: 7,
    days: 2,
    requires: 'eco_6',
    name: 'Deep-Vein Mining',
    icon: 'mining',
    cost: { wood: 5, coin: 6 },
    desc: 'All Mountains across the map—including already-depleted Rocky Mountains—become mineable for an additional 10 Coin charges each.'
  },

  // ===== MILITARY BRANCH (Barracks & Stables Only) =====
  mil_1: {
    id: 'mil_1',
    branch: 'military',
    tier: 1,
    days: 1,
    requires: null,
    name: 'Bronze Metallurgy',
    icon: 'bronze',
    cost: { meat: 2, coin: 2 },
    visualTag: 'Bronze Unit Visuals',
    desc: 'All Barracks & Stables units gain +1 Armor retroactively. Barracks & Stables combat units visually upgrade to Bronze gear.'
  },
  mil_2: {
    id: 'mil_2',
    branch: 'military',
    tier: 2,
    days: 1,
    requires: 'mil_1',
    name: 'Archery Craft',
    icon: 'archery',
    cost: { meat: 2, coin: 3 },
    visualTag: 'Unlocks Archer',
    desc: 'Unlocks the Archer at Barracks (higher damage, 2–3 range, and armor-piercing over the starter Slinger).'
  },
  mil_3: {
    id: 'mil_3',
    branch: 'military',
    tier: 3,
    days: 1,
    requires: 'mil_2',
    name: 'Conscription',
    icon: 'conscription',
    cost: { meat: 3, coin: 3 },
    desc: 'Reduces the Meat cost of training Barracks and Stables units by 1 (minimum 1 Meat).'
  },
  mil_4: {
    id: 'mil_4',
    branch: 'military',
    tier: 4,
    days: 2,
    requires: 'mil_3',
    name: 'Forced March',
    icon: 'march',
    cost: { meat: 3, coin: 4 },
    desc: 'All Barracks and Stables units gain +1 Movement retroactively (Infantry 3 → 4, Cavalry/Wagons 5 → 6, Scouts 6 → 7).'
  },
  mil_5: {
    id: 'mil_5',
    branch: 'military',
    tier: 5,
    days: 2,
    requires: 'mil_4',
    name: 'Fortified Units',
    icon: 'fortified_units',
    cost: { meat: 4, coin: 5 },
    visualTag: 'Unlocks Knight & Cav Archer',
    desc: 'Unlocks both Knights at Barracks (heavy armored upgrade over Axeman) and Cavalry Archers at Stables.'
  },
  mil_6: {
    id: 'mil_6',
    branch: 'military',
    tier: 6,
    days: 2,
    requires: 'mil_5',
    name: 'Iron Forging',
    icon: 'iron',
    cost: { meat: 4, coin: 5 },
    visualTag: 'Iron Age Unit Visuals',
    desc: 'All Barracks & Stables units gain +1 Armor (+2 total) and +1 Power (combat units) retroactively, upgrading combat units to forged Iron gear.'
  },
  mil_7: {
    id: 'mil_7',
    branch: 'military',
    tier: 7,
    days: 2,
    requires: 'mil_6',
    name: 'War Doctrine',
    icon: 'doctrine',
    cost: { meat: 5, coin: 6 },
    desc: 'Reduces Barracks & Stables Coin cost by 1 (min 1), boosts counter-wheel bonuses by +25%, and friendly units on or adjacent to Barracks/Stables heal (+2 on tile, +1 adjacent).'
  },

  // ===== SCIENCE BRANCH (Workshop, Fortifications & Vision) =====
  sci_1: {
    id: 'sci_1',
    branch: 'science',
    tier: 1,
    days: 1,
    requires: null,
    name: 'Cartography',
    icon: 'cartography',
    cost: { wood: 2, coin: 2 },
    desc: 'Guard Towers gain +2 Vision and detect Forest stealth within 2 tiles; Scouts gain +1 Vision (5 → 6) and detect Forest stealth from 4 tiles away; Towns & HQ gain +1 Vision.'
  },
  sci_2: {
    id: 'sci_2',
    branch: 'science',
    tier: 2,
    days: 1,
    requires: 'sci_1',
    name: 'Masonry',
    icon: 'masonry',
    cost: { wood: 3, coin: 2 },
    desc: 'Guard Towers, Walls, Gates, Towns, and HQ gain +3 Armor, and repairing damaged repairable buildings costs 50% less (Walls remain unrepairable).'
  },
  sci_3: {
    id: 'sci_3',
    branch: 'science',
    tier: 3,
    days: 1,
    requires: 'sci_2',
    name: 'Field Engineering',
    icon: 'engineering',
    cost: { wood: 3, coin: 3 },
    desc: 'Siege units can traverse Forests and Rivers (instead of being blocked), and HQ & Towns heal friendly units +1 extra HP/turn (+3 on tile, +2 adjacent).'
  },
  sci_4: {
    id: 'sci_4',
    branch: 'science',
    tier: 4,
    days: 2,
    requires: 'sci_3',
    name: 'Ballistics',
    icon: 'ballistics',
    cost: { wood: 4, coin: 4 },
    visualTag: 'Unlocks Catapult',
    desc: 'Unlocks the Catapult at the Workshop; Guard Towers gain +1 Attack Range (1–3 → 1–4) and deal 0.5× damage vs. Siege (up from 0.25×).'
  },
  sci_5: {
    id: 'sci_5',
    branch: 'science',
    tier: 5,
    days: 2,
    requires: 'sci_4',
    name: 'Citadel Fortifications',
    icon: 'citadel',
    cost: { wood: 4, coin: 5 },
    desc: 'Guard Towers, Walls, Gates, Towns, and HQ gain +5 Max HP (immediately added), units on Towns/HQ/Gates gain +1 Cover Star, and enemy Siege multipliers drop (3× → 2×, 2× → 1.5×).'
  },
  sci_6: {
    id: 'sci_6',
    branch: 'science',
    tier: 6,
    days: 2,
    requires: 'sci_5',
    name: 'Alchemy & Incendiary',
    icon: 'alchemy',
    cost: { wood: 5, coin: 5 },
    desc: 'Guard Towers and all Workshop Siege units gain +2 Power and ignore 50% of target Armor.'
  },
  sci_7: {
    id: 'sci_7',
    branch: 'science',
    tier: 7,
    days: 2,
    requires: 'sci_6',
    name: 'Grand Siegecraft',
    icon: 'siegecraft',
    cost: { wood: 6, coin: 6 },
    visualTag: 'Unlocks Trebuchet',
    desc: 'Unlocks the Trebuchet at the Workshop (Range 3–5, outranges even upgraded Guard Towers), and all Siege units gain +1 Movement (2 → 3).'
  }
};

export const RESEARCH_BRANCH_NODES = {
  economy: ['eco_1', 'eco_2', 'eco_3', 'eco_4', 'eco_5', 'eco_6', 'eco_7'],
  military: ['mil_1', 'mil_2', 'mil_3', 'mil_4', 'mil_5', 'mil_6', 'mil_7'],
  science: ['sci_1', 'sci_2', 'sci_3', 'sci_4', 'sci_5', 'sci_6', 'sci_7']
};

export const UNIT_TYPES = {
  villager: {
    id: 'villager',
    name: 'Villager',
    unitClass: 'civilian',
    cost: { meat: 2, coin: 1 },
    hp: 10,
    power: 2,
    armor: 0,
    move: 3,
    minRange: 1,
    maxRange: 1,
    ranged: false,
    vision: 3,
    desc: 'Harvests +1 resource/turn; builds structures in 1 turn.'
  },
  spearman: {
    id: 'spearman',
    name: 'Spearman',
    unitClass: 'soldier',
    visualTiers: ['base', 'bronze', 'iron'],
    cost: { meat: 2, coin: 1 },
    hp: 10,
    power: 6,
    armor: 2,
    move: 3,
    minRange: 1,
    maxRange: 1,
    ranged: false,
    vision: 3,
    desc: 'Anti-cavalry pike infantry; 1.5x bonus damage vs. Cavalry, Cavalry Archers & Scouts.'
  },
  slinger: {
    id: 'slinger',
    name: 'Slinger',
    unitClass: 'soldier',
    visualTiers: ['base', 'bronze', 'iron'],
    cost: { meat: 2, coin: 1 },
    hp: 10,
    power: 5,
    armor: 1,
    move: 3,
    minRange: 2,
    maxRange: 2,
    ranged: true,
    vision: 3,
    desc: 'Starter ranged skirmisher (Range 2; Move OR Fire; 1.3x vs. Spearmen, 1.2x vs. Axemen).'
  },
  axeman: {
    id: 'axeman',
    name: 'Axeman',
    unitClass: 'soldier',
    visualTiers: ['base', 'bronze', 'iron'],
    cost: { meat: 3, coin: 2 },
    hp: 10,
    power: 8,
    armor: 3,
    move: 3,
    minRange: 1,
    maxRange: 1,
    ranged: false,
    vision: 3,
    desc: 'Starter heavy axe infantry; strong frontline bruiser (1.2x vs. Spearmen).'
  },
  archer: {
    id: 'archer',
    name: 'Archer',
    unitClass: 'soldier',
    requiresTech: 'mil_2',
    visualTiers: ['bronze', 'iron'],
    cost: { meat: 2, coin: 2 },
    hp: 10,
    power: 7,
    armor: 1,
    move: 3,
    minRange: 2,
    maxRange: 3,
    ranged: true,
    vision: 3,
    desc: 'Unlocked by Archery Craft. Indirect ranged (Range 2–3; 1.4x vs. Spearmen, 1.35x vs. Axemen, 1.25x armor-piercing vs. Knights).'
  },
  knight: {
    id: 'knight',
    name: 'Knight',
    unitClass: 'soldier',
    requiresTech: 'mil_5',
    visualTiers: ['bronze', 'iron'],
    cost: { meat: 4, coin: 4 },
    hp: 10,
    power: 9,
    armor: 5,
    move: 3,
    minRange: 1,
    maxRange: 1,
    ranged: false,
    vision: 3,
    desc: 'Unlocked by Fortified Units. Heavy frontline breaker; dominates Spearmen, Axemen & Cavalry in melee.'
  },
  scout: {
    id: 'scout',
    name: 'Scout',
    unitClass: 'stable',
    visualTiers: ['base', 'bronze', 'iron'],
    cost: { meat: 2, coin: 1 },
    hp: 10,
    power: 4,
    armor: 1,
    move: 6,
    minRange: 1,
    maxRange: 1,
    ranged: false,
    vision: 5,
    desc: 'Fast recon rider; 5-tile sight & spots Forest stealth within 2 tiles (4 tiles with Cartography).'
  },
  cavalry: {
    id: 'cavalry',
    name: 'Mounted Cavalry',
    unitClass: 'stable',
    visualTiers: ['base', 'bronze', 'iron'],
    cost: { meat: 3, coin: 3 },
    hp: 10,
    power: 8,
    armor: 3,
    move: 5,
    minRange: 1,
    maxRange: 1,
    ranged: false,
    vision: 3,
    desc: 'Fast mounted flanker; 1.4x bonus damage vs. Slingers, Archers, Cavalry Archers & Siege.'
  },
  cavalry_archer: {
    id: 'cavalry_archer',
    name: 'Cavalry Archer',
    unitClass: 'stable',
    requiresTech: 'mil_5',
    visualTiers: ['bronze', 'iron'],
    cost: { meat: 3, coin: 3 },
    hp: 10,
    power: 6,
    armor: 2,
    move: 5,
    minRange: 2,
    maxRange: 2,
    ranged: true,
    vision: 4,
    desc: 'Unlocked by Fortified Units. Fast mounted skirmisher (Move 5, Range 2; Move OR Fire; 1.3x vs. Spearmen & Axemen).'
  },
  wagon: {
    id: 'wagon',
    name: 'Wagon',
    unitClass: 'stable',
    cost: { meat: 2, coin: 2 },
    hp: 10,
    power: 0,
    armor: 2,
    move: 5,
    minRange: 0,
    maxRange: 0,
    ranged: false,
    vision: 3,
    capacity: 2,
    desc: 'Fast transport; carries up to 2 Soldiers or Civilians.'
  },
  ram: {
    id: 'ram',
    name: 'Battering Ram',
    unitClass: 'siege',
    cost: { meat: 3, coin: 3 },
    hp: 10,
    power: 4,
    buildingPower: 9,
    armor: 5,
    move: 2,
    minRange: 1,
    maxRange: 1,
    ranged: false,
    vision: 2,
    desc: 'High-armor breacher (2x vs. Buildings, 3x vs. Walls/Towers).'
  },
  ballista: {
    id: 'ballista',
    name: 'Ballista',
    unitClass: 'siege',
    cost: { meat: 3, coin: 3 },
    hp: 10,
    power: 7,
    buildingPower: 5,
    armor: 1,
    move: 2,
    minRange: 2,
    maxRange: 3,
    ranged: true,
    vision: 3,
    buildingMult: 1.5,
    wallTowerMult: 1.5,
    desc: 'Mobile giant bolt-thrower (Range 2–3; Move OR Fire; armor-piercing vs. Knights & Axemen, 1.5x vs. Buildings).'
  },
  catapult: {
    id: 'catapult',
    name: 'Catapult',
    unitClass: 'siege',
    requiresTech: 'sci_4',
    cost: { meat: 4, coin: 4 },
    hp: 10,
    power: 8,
    armor: 1,
    move: 2,
    minRange: 2,
    maxRange: 4,
    ranged: true,
    vision: 3,
    desc: 'Unlocked by Ballistics. Long-range siege (Range 2–4; Move OR Fire; 2x vs. Buildings, 3x vs. Walls/Towers).'
  },
  trebuchet: {
    id: 'trebuchet',
    name: 'Trebuchet',
    unitClass: 'siege',
    requiresTech: 'sci_7',
    cost: { meat: 5, coin: 5 },
    hp: 10,
    power: 10,
    armor: 1,
    move: 2,
    minRange: 3,
    maxRange: 5,
    ranged: true,
    vision: 4,
    desc: 'Unlocked by Grand Siegecraft. Apex siege engine (Range 3–5; outranges Guard Towers; 2x vs. Buildings, 3x vs. Walls/Towers).'
  },
  donkey: {
    id: 'donkey',
    name: 'Trade Donkey',
    unitClass: 'civilian',
    sharedSprite: 'npc_trading_donkey.png',
    automated: true,
    spawnTurns: 2,
    cost: { meat: 2, coin: 2 },
    hp: 5,
    power: 0,
    armor: 0,
    move: 4,
    minRange: 0,
    maxRange: 0,
    ranged: false,
    vision: 3,
    desc: 'Automated kingdom caravan (2-day HQ spawn; 1-day with Armored Caravans). Runs shortest paths between HQ & Towns for distance-scaled Coin; enemies loot its route Coin if destroyed.'
  }
};

export const BUILDING_TYPES = {
  hq: {
    id: 'hq',
    name: 'Headquarters',
    cost: { wood: 0, coin: 0 },
    repairMaxCost: { wood: 5, coin: 4 },
    hp: 25,
    armor: 4,
    stars: 4,
    vision: 3,
    spawns: ['villager'],
    heals: 2,
    adjacentHeals: 1,
    popBonus: 5,
    fortifiable: true,
    demolishable: false,
    desc: 'Provides +5 Pop Cap, spawns Villagers & Trade Donkey, and heals +2 HP/turn (+1 HP/turn adjacent). Losing HQ loses the battle.'
  },
  town: {
    id: 'town',
    name: 'Town',
    cost: { wood: 3, coin: 2 },
    hp: 15,
    armor: 3,
    stars: 3,
    vision: 3,
    spawns: ['villager'],
    heals: 2,
    adjacentHeals: 1,
    popBonus: 3,
    fortifiable: true,
    requiresTownSite: true,
    demolishable: true,
    desc: 'Built on unoccupied Town sites. Provides +3 Pop Cap, spawns Villagers & heals +2 HP/turn (+1 HP/turn adjacent).'
  },
  house: {
    id: 'house',
    name: 'House',
    cost: { wood: 2, coin: 1 },
    hp: 12,
    armor: 2,
    stars: 2,
    vision: 2,
    spawns: [],
    popBonus: 5,
    demolishable: true,
    desc: 'Built by a Villager on Plains. Provides +5 Population Cap; spawns nothing.'
  },
  barracks: {
    id: 'barracks',
    name: 'Barracks',
    cost: { wood: 3, coin: 2 },
    hp: 15,
    armor: 3,
    stars: 3,
    vision: 3,
    spawns: ['spearman', 'slinger', 'axeman', 'archer', 'knight'],
    demolishable: true,
    desc: 'Spawns Soldier-class infantry units (unlocks Archer & Knight via Grand Academy).'
  },
  stables: {
    id: 'stables',
    name: 'Stables',
    cost: { wood: 4, coin: 3 },
    hp: 15,
    armor: 3,
    stars: 3,
    vision: 3,
    spawns: ['scout', 'cavalry', 'wagon', 'cavalry_archer'],
    demolishable: true,
    desc: 'Spawns fast mounted Stable-class units & Wagons (unlocks Cavalry Archer via Grand Academy).'
  },
  workshop: {
    id: 'workshop',
    name: 'Workshop',
    cost: { wood: 5, coin: 4 },
    hp: 15,
    armor: 3,
    stars: 3,
    vision: 3,
    spawns: ['ram', 'ballista', 'catapult', 'trebuchet'],
    demolishable: true,
    desc: 'Spawns Siege engines (starts with Battering Ram & Ballista; unlocks Catapult & Trebuchet via Science).'
  },
  grand_academy: {
    id: 'grand_academy',
    name: 'Grand Academy',
    cost: { wood: 5, coin: 4 },
    hp: 15,
    armor: 3,
    stars: 3,
    vision: 3,
    spawns: [],
    uniqueOnce: true,
    demolishable: false,
    desc: 'One-of-a-kind research landmark. Awards 1 Scroll on completion (+1 every 3d early, 5d mid, then 10d late) to unlock Economy, Military & Science tech. Cannot be rebuilt if destroyed!'
  },
  sheep_pasture: {
    id: 'sheep_pasture',
    name: 'Sheep Pasture',
    sharedSprite: 'building_sheep_pasture.png',
    requiresTech: 'eco_6',
    cost: { wood: 2, coin: 2 },
    hp: 10,
    armor: 1,
    stars: 1,
    vision: 2,
    spawns: [],
    maxMeat: 10,
    regenPerDay: 2,
    demolishable: true,
    desc: 'Unlocked by Animal Husbandry. Destructible livestock pen: generates +2 Meat/day (max 10) while unharvested; Villagers harvest +1 Meat/day.'
  },
  tower: {
    id: 'tower',
    name: 'Guard Tower',
    cost: { wood: 4, coin: 3 },
    hp: 12,
    armor: 1,
    stars: 3,
    vision: 5,
    spawns: [],
    power: 9,
    minRange: 1,
    maxRange: 3,
    popCost: 1,
    fortifiable: true,
    demolishable: true,
    desc: 'Fires ranged bolts (Range 1–3; 1–4 with Ballistics); heavy damage to non-Siege units. Uses 1 Population. Fortified by Masonry & Citadel Fortifications.'
  },
  wall: {
    id: 'wall',
    name: 'Stone Wall',
    cost: { wood: 1, coin: 2 },
    hp: 8,
    armor: 1,
    stars: 4,
    vision: 1,
    spawns: [],
    instant: true,
    impassable: true,
    unrepairable: true,
    fortifiable: true,
    demolishable: true,
    desc: 'Instant barrier built in Line of Sight without a Villager (cannot be repaired). Blocks movement; straight segments convert to Gates. Fortified by Masonry & Citadel.'
  },
  gate: {
    id: 'gate',
    name: 'Wall Gate',
    cost: { wood: 0, coin: 0 },
    hp: 8,
    armor: 1,
    stars: 3,
    vision: 2,
    spawns: [],
    instant: true,
    impassable: false,
    unrepairable: true,
    fortifiable: true,
    demolishable: true,
    desc: 'Converted straight wall segment (cannot be repaired). Friendly units traverse & hold; fortified by Masonry & Citadel.'
  }
};

// Bitmask: 1=N, 2=E, 4=S, 8=W; null = automatic adjacency connection
export const WALL_SHAPES = [
  { mask: null, label: 'Auto-Connect' },
  { mask: 10,   label: 'Horizontal' },
  { mask: 5,    label: 'Vertical' },
  { mask: 3,    label: 'Corner NE' },
  { mask: 6,    label: 'Corner SE' },
  { mask: 12,   label: 'Corner SW' },
  { mask: 9,    label: 'Corner NW' },
  { mask: 14,   label: 'T-Junction South' },
  { mask: 13,   label: 'T-Junction West' },
  { mask: 11,   label: 'T-Junction North' },
  { mask: 7,    label: 'T-Junction East' },
  { mask: 15,   label: '4-Way Cross' }
];

export const SAVE_SLOT_COUNT = 3;

/**
 * Centralized Combat Matchup Matrix (DEC-018 — Option B Counter Wheel).
 *
 * ARCHITECTURE & FUTURE REBALANCING NOTE:
 * As new units or new unit classes are added in future iterations, keep all unit-vs-unit
 * and unit-vs-class counter modifiers (`mult` damage multiplier and `ignoreArmorRatio` [0..1])
 * inside this single declarative table so the entire counter ecosystem can be inspected,
 * tuned, and rebalanced in one place without altering combat engine control flow.
 */
export const COMBAT_MATCHUPS = {
  spearman: {
    strongAgainst: 'Cavalry, Cavalry Archers & Scouts (1.5×)',
    vsUnit: {
      cavalry:        { mult: 1.5 },
      cavalry_archer: { mult: 1.5 },
      scout:          { mult: 1.5 }
    }
  },
  slinger: {
    strongAgainst: 'Spearmen (1.3×), Axemen (1.2×)',
    vsUnit: {
      spearman: { mult: 1.3 },
      axeman:   { mult: 1.2 }
    }
  },
  axeman: {
    strongAgainst: 'Spearmen (1.2×)',
    vsUnit: {
      spearman: { mult: 1.2 }
    }
  },
  cavalry: {
    strongAgainst: 'Slingers, Archers, Cavalry Archers & Siege (1.4×)',
    vsUnit: {
      slinger:        { mult: 1.4 },
      archer:         { mult: 1.4 },
      cavalry_archer: { mult: 1.4 }
    },
    vsClass: {
      siege: { mult: 1.4 }
    }
  },
  cavalry_archer: {
    strongAgainst: 'Spearmen & Axemen (1.3×), Slingers (1.25×)',
    vsUnit: {
      spearman: { mult: 1.3 },
      axeman:   { mult: 1.3 },
      slinger:  { mult: 1.25 }
    }
  },
  archer: {
    strongAgainst: 'Spearmen (1.4×), Axemen (1.35×), Knights (1.25× + Armor Pierce)',
    vsUnit: {
      spearman: { mult: 1.4 },
      axeman:   { mult: 1.35 },
      knight:   { mult: 1.25, ignoreArmorRatio: 0.5 }
    }
  },
  knight: {
    strongAgainst: 'Spearmen, Axemen & Cavalry in Melee (Heavy Armor)'
  },
  ballista: {
    strongAgainst: 'Knights (1.3× + Armor Pierce), Axemen & Cavalry (1.25×), Buildings (1.5×)',
    vsUnit: {
      knight:  { mult: 1.3, ignoreArmorRatio: 0.5 },
      axeman:  { mult: 1.25 },
      cavalry: { mult: 1.25 }
    }
  },
  catapult: {
    strongAgainst: 'Walls & Towers (3×), Buildings (2×)'
  },
  trebuchet: {
    strongAgainst: 'Walls & Towers (3×), Buildings (2×)'
  },
  ram: {
    strongAgainst: 'Walls & Towers (3×), Buildings (2×)'
  }
};


