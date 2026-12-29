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
export const NATURE_SPAWN_CHANCE = 0.4;
export const NATURE_CARRYING_CAPACITY_MULT = 1.25;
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

export function getUnitSpriteFilename(factionIdOrPrefix, unitType) {
  const uDef = UNIT_TYPES[unitType];
  if (uDef && uDef.sharedSprite) return uDef.sharedSprite;
  const fObj = FACTIONS[factionIdOrPrefix];
  const prefix = fObj ? fObj.spritePrefix : factionIdOrPrefix;
  return `unit_${prefix}_${unitType}.png`;
}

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
    cost: { meat: 2, coin: 1 },
    hp: 10,
    power: 6,
    armor: 2,
    move: 3,
    minRange: 1,
    maxRange: 1,
    ranged: false,
    vision: 3,
    desc: 'Anti-cavalry pike infantry; 1.5x bonus damage vs. Cavalry & Scouts.'
  },
  archer: {
    id: 'archer',
    name: 'Archer',
    unitClass: 'soldier',
    cost: { meat: 2, coin: 2 },
    hp: 10,
    power: 7,
    armor: 1,
    move: 3,
    minRange: 2,
    maxRange: 3,
    ranged: true,
    vision: 3,
    desc: 'Indirect ranged (Move OR Fire; 1.4x vs. Spearmen, 1.25x armor-piercing vs. Knights).'
  },
  knight: {
    id: 'knight',
    name: 'Knight',
    unitClass: 'soldier',
    cost: { meat: 4, coin: 4 },
    hp: 10,
    power: 9,
    armor: 5,
    move: 3,
    minRange: 1,
    maxRange: 1,
    ranged: false,
    vision: 3,
    desc: 'Heavy frontline breaker; dominates Spearmen & Cavalry in melee.'
  },
  scout: {
    id: 'scout',
    name: 'Scout',
    unitClass: 'stable',
    cost: { meat: 2, coin: 1 },
    hp: 10,
    power: 4,
    armor: 1,
    move: 6,
    minRange: 1,
    maxRange: 1,
    ranged: false,
    vision: 5,
    desc: 'Fast recon rider; 5-tile sight & spots Forest stealth within 2 tiles.'
  },
  cavalry: {
    id: 'cavalry',
    name: 'Mounted Cavalry',
    unitClass: 'stable',
    cost: { meat: 3, coin: 3 },
    hp: 10,
    power: 8,
    armor: 3,
    move: 5,
    minRange: 1,
    maxRange: 1,
    ranged: false,
    vision: 3,
    desc: 'Fast mounted flanker; 1.4x bonus damage vs. Archers & Siege.'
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
    desc: 'Fast transport; carries up to 2 Soldier-class units.'
  },
  catapult: {
    id: 'catapult',
    name: 'Catapult',
    unitClass: 'siege',
    cost: { meat: 4, coin: 4 },
    hp: 10,
    power: 8,
    armor: 1,
    move: 2,
    minRange: 2,
    maxRange: 4,
    ranged: true,
    vision: 3,
    desc: 'Long-range siege (Move OR Fire; 2x vs. Buildings, 3x vs. Walls/Towers).'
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
    desc: 'Automated kingdom caravan (2-day HQ spawn). Runs shortest paths between HQ & Towns for distance-scaled Coin; enemies loot its route Coin if destroyed.'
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
    spawns: ['spearman', 'archer', 'knight'],
    demolishable: true,
    desc: 'Spawns Soldier-class infantry units.'
  },
  stables: {
    id: 'stables',
    name: 'Stables',
    cost: { wood: 4, coin: 3 },
    hp: 15,
    armor: 3,
    stars: 3,
    vision: 3,
    spawns: ['scout', 'cavalry', 'wagon'],
    demolishable: true,
    desc: 'Spawns fast mounted Stable-class units & Wagons.'
  },
  workshop: {
    id: 'workshop',
    name: 'Workshop',
    cost: { wood: 5, coin: 4 },
    hp: 15,
    armor: 3,
    stars: 3,
    vision: 3,
    spawns: ['catapult', 'ram'],
    demolishable: true,
    desc: 'Spawns heavy building-crushing Siege units.'
  },
  tower: {
    id: 'tower',
    name: 'Guard Tower',
    cost: { wood: 4, coin: 3 },
    hp: 15,
    armor: 4,
    stars: 3,
    vision: 5,
    spawns: [],
    power: 9,
    minRange: 1,
    maxRange: 3,
    popCost: 1,
    demolishable: true,
    desc: 'Fires ranged bolts (Range 1-3); heavy damage to non-Siege units. Uses 1 Population.'
  },
  wall: {
    id: 'wall',
    name: 'Stone Wall',
    cost: { wood: 1, coin: 2 },
    hp: 10,
    armor: 4,
    stars: 4,
    vision: 1,
    spawns: [],
    instant: true,
    impassable: true,
    unrepairable: true,
    demolishable: true,
    desc: 'Instant barrier built in Line of Sight without a Villager (cannot be repaired). Blocks movement; straight segments can convert to Gates.'
  },
  gate: {
    id: 'gate',
    name: 'Wall Gate',
    cost: { wood: 0, coin: 0 },
    hp: 10,
    armor: 4,
    stars: 3,
    vision: 2,
    spawns: [],
    instant: true,
    impassable: false,
    unrepairable: true,
    demolishable: true,
    desc: 'Converted straight wall segment (cannot be repaired). Friendly units can traverse & hold; doors swing open when occupied or walked through.'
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
    strongAgainst: 'Cavalry & Scouts (1.5×)',
    vsUnit: {
      cavalry: { mult: 1.5 },
      scout:   { mult: 1.5 }
    }
  },
  cavalry: {
    strongAgainst: 'Archers & Siege (1.4×)',
    vsUnit: {
      archer: { mult: 1.4 }
    },
    vsClass: {
      siege: { mult: 1.4 }
    }
  },
  archer: {
    strongAgainst: 'Spearmen (1.4×), Knights (1.25× + Armor Pierce)',
    vsUnit: {
      spearman: { mult: 1.4 },
      knight:   { mult: 1.25, ignoreArmorRatio: 0.5 }
    }
  },
  knight: {
    strongAgainst: 'Spearmen & Cavalry in Melee (Heavy Armor)'
  },
  catapult: {
    strongAgainst: 'Walls & Towers (3×), Buildings (2×)'
  },
  ram: {
    strongAgainst: 'Walls & Towers (3×), Buildings (2×)'
  }
};

