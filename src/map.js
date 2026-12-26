// Symmetric balanced procedural map generator supporting Small/Medium/Large sizes & Low/Medium/High density caps
import { GRID_SIZE, MAP_DENSITIES, FOOD_TERRAIN_IDS } from './constants.js';

function mulberry32(seed) {
  let a = seed >>> 0;
  return function () {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * Generates a rotationally symmetric N x N map (N = 16, 24, or 32) with a strict
 * non-prairie terrain cap scaled by map area (N * N) and density ('low' | 'medium' | 'high').
 * - Food fixtures randomly draw across Orchard & Grain, Flock of Deer, and Flock of Bunnies.
 * - Mountain fixtures maintain a 2 Gold Ore ('mountain') : 1 Traversable ('mountain_plain') ratio.
 */
export function generateBalancedMap(seed = Date.now(), size = GRID_SIZE, density = 'medium') {
  const rng = mulberry32(seed);
  const N = Math.max(12, Number(size) || GRID_SIZE);
  const densityCfg = MAP_DENSITIES[density] || MAP_DENSITIES.medium;
  const maxNonPrairieTiles = Math.round(N * N * densityCfg.capRatio);

  const grid = Array.from({ length: N }, () => Array(N).fill('prairie'));

  const setSym = (x, y, terrain) => {
    if (x < 0 || x >= N || y < 0 || y >= N) return;
    grid[y][x] = terrain;
    grid[N - 1 - y][N - 1 - x] = terrain;
  };

  // Seeded shuffled bag so food tiles randomly sample across all 3 food visuals evenly
  let foodBag = [];
  const pickRandomFood = () => {
    if (foodBag.length === 0) {
      foodBag = [...FOOD_TERRAIN_IDS];
      for (let i = foodBag.length - 1; i > 0; i--) {
        const j = Math.floor(rng() * (i + 1));
        [foodBag[i], foodBag[j]] = [foodBag[j], foodBag[i]];
      }
    }
    return foodBag.pop();
  };

  const countNonPrairie = () => {
    let count = 0;
    for (let y = 0; y < N; y++) {
      for (let x = 0; x < N; x++) {
        if (grid[y][x] !== 'prairie') count++;
      }
    }
    return count;
  };

  const p1Hq = { x: 2, y: N - 3 };
  const p2Hq = { x: N - 3, y: 2 };
  const hy = p1Hq.y;

  // Track non-starter mountain pair coordinates so we can apply an exact 2:1 Gold Ore : Rocky Mountain split
  const extraMountainPairs = [];

  // 1. Guaranteed close starter resource triad next to each HQ (6 non-prairie tiles total)
  setSym(1, hy - 2, 'forest');         // Starter Wood
  setSym(0, hy,     'mountain');       // Guaranteed close Starter Gold Ore next to HQ
  setSym(4, hy + 1, pickRandomFood()); // Starter Food (Orchard, Deer, or Bunnies)

  if (densityCfg.id !== 'low') {
    setSym(4, hy - 2, 'forest');
    setSym(1, hy + 2, pickRandomFood());
    setSym(5, hy,     'mountain');
    extraMountainPairs.push([5, hy]);
  }

  // 2. Symmetric neutral Town sites scaled by map size
  const baseTowns = [
    [5, hy - 2],
    [2, Math.max(4, hy - 6)]
  ];
  if (densityCfg.id !== 'low' || N >= 24) {
    baseTowns.push([Math.min(N - 4, 9), Math.max(4, hy - 3)]);
  }
  if (N >= 24) {
    baseTowns.push([8, hy - 6]);
    if (densityCfg.id !== 'low') baseTowns.push([3, Math.floor(N * 0.42)]);
  }
  if (N >= 32) {
    baseTowns.push([12, hy - 4], [11, hy - 9]);
    if (densityCfg.id !== 'low') baseTowns.push([6, Math.floor(N * 0.45)]);
  }
  for (const [tx, ty] of baseTowns) {
    setSym(tx, ty, 'town_site');
  }

  // 3. Diagonal winding central river with wider dry fords on Low density
  for (let i = 0; i < N; i++) {
    const wave = Math.round(Math.sin((i / (N - 1)) * Math.PI * (N >= 24 ? 3 : 2)) * 1.3);
    const rx = i;
    const ry = Math.min(N - 1, Math.max(0, N - 1 - i + wave));
    const mod = i % 5;
    const isFord =
      densityCfg.id === 'low'
        ? mod !== 1 || Math.abs(i - Math.floor(N / 2)) <= 1
        : mod === 3 || mod === 4 || Math.abs(i - Math.floor(N / 2)) <= 1;
    if (!isFord && countNonPrairie() + 2 <= maxNonPrairieTiles) {
      setSym(rx, ry, 'water');
      if (densityCfg.id === 'high' && ry + 1 < N && i % 2 === 1 && countNonPrairie() + 2 <= maxNonPrairieTiles) {
        setSym(rx, ry + 1, 'water');
      }
    }
  }

  // Keep HQ & starting Villager apron clear before counting & filling remaining random cap
  const apron = [
    [p1Hq.x, p1Hq.y],
    [p1Hq.x, p1Hq.y - 1],
    [p1Hq.x + 1, p1Hq.y],
    [p1Hq.x - 1, p1Hq.y],
    [p1Hq.x, p1Hq.y + 1],
    [p1Hq.x + 1, p1Hq.y - 1]
  ];
  for (const [px, py] of apron) {
    setSym(px, py, 'prairie');
  }

  const apronKeys = new Set();
  for (const [px, py] of apron) {
    apronKeys.add(`${px},${py}`);
    apronKeys.add(`${N - 1 - px},${N - 1 - py}`);
  }

  // 4. Fill randomly generated non-prairie tiles up to maxNonPrairieTiles cap
  const candidates = [];
  for (let y = 0; y < N; y++) {
    for (let x = 0; x < N; x++) {
      // Only sample lower-half + diagonal midpoint once so symmetric pairs stay unique
      if (y < N - 1 - y || (y === N - 1 - y && x > N - 1 - x)) continue;
      if (apronKeys.has(`${x},${y}`)) continue;
      const distP1 = Math.abs(x - p1Hq.x) + Math.abs(y - p1Hq.y);
      const distP2 = Math.abs(x - p2Hq.x) + Math.abs(y - p2Hq.y);
      if (distP1 <= 3 || distP2 <= 3) continue;
      if (grid[y][x] !== 'prairie') continue;
      candidates.push([x, y]);
    }
  }

  for (let i = candidates.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [candidates[i], candidates[j]] = [candidates[j], candidates[i]];
  }

  let curNonPrairie = countNonPrairie();
  const weightedTypes = ['forest', 'forest', 'forest', 'food', 'food', 'mountain', 'mountain', 'water'];
  let typeCursor = 0;

  for (const [cx, cy] of candidates) {
    if (grid[cy][cx] !== 'prairie') continue;
    const added = cx === N - 1 - cx && cy === N - 1 - cy ? 1 : 2;
    if (curNonPrairie + added > maxNonPrairieTiles) break;

    const baseCategory = weightedTypes[typeCursor % weightedTypes.length];
    typeCursor++;

    if (baseCategory === 'food') {
      setSym(cx, cy, pickRandomFood());
    } else if (baseCategory === 'mountain') {
      setSym(cx, cy, 'mountain');
      extraMountainPairs.push([cx, cy]);
    } else {
      setSym(cx, cy, baseCategory);
    }
    curNonPrairie += added;
  }

  // 5. Enforce 2 Gold Ore ('mountain') : 1 Traversable ('mountain_plain') ratio across total mountains!
  // Total mountain pairs = 1 (starter Gold Ore at [0, hy]) + extraMountainPairs.length.
  const validExtras = extraMountainPairs.filter(([mx, my]) => grid[my][mx] === 'mountain');
  const totalMountainPairs = 1 + validExtras.length;
  const targetPlainPairs = Math.min(validExtras.length, Math.round(totalMountainPairs / 3));

  for (let i = validExtras.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [validExtras[i], validExtras[j]] = [validExtras[j], validExtras[i]];
  }
  for (let i = 0; i < targetPlainPairs; i++) {
    const [mx, my] = validExtras[i];
    setSym(mx, my, 'mountain_plain');
  }

  return {
    size: N,
    density: densityCfg.id,
    maxNonPrairieTiles,
    nonPrairieTiles: curNonPrairie,
    grid,
    p1Hq,
    p2Hq,
    p1Villagers: [{ x: p1Hq.x, y: p1Hq.y - 1 }, { x: p1Hq.x + 1, y: p1Hq.y }],
    p2Villagers: [{ x: p2Hq.x, y: p2Hq.y + 1 }, { x: p2Hq.x - 1, y: p2Hq.y }]
  };
}
