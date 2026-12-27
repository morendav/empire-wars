// Symmetric balanced procedural map generator supporting Small/Medium/Large sizes & Low/Medium/High density caps
import { GRID_SIZE, MAP_DENSITIES, FOOD_TERRAIN_IDS, TERRAIN_TYPES } from './constants.js?v=20261227h';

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
 * Simple shuffled-bag picker over [0 .. variantCount - 1] with neighbor anti-clumping:
 * deals every variant evenly before refilling, preferring a variant not used by adjacent neighbors.
 */
function createDiverseBag(variantCount, rng) {
  let bag = [];
  const refill = () => {
    bag = Array.from({ length: variantCount }, (_, i) => i);
    for (let i = bag.length - 1; i > 0; i--) {
      const j = Math.floor(rng() * (i + 1));
      [bag[i], bag[j]] = [bag[j], bag[i]];
    }
  };

  return (avoidSet = null) => {
    if (bag.length === 0) refill();
    if (avoidSet && avoidSet.size > 0) {
      for (let i = bag.length - 1; i >= 0; i--) {
        if (!avoidSet.has(bag[i])) {
          return bag.splice(i, 1)[0];
        }
      }
      // If remaining card(s) in bag all match adjacent neighbors, pick a non-neighbor variant directly
      const choices = [];
      for (let v = 0; v < variantCount; v++) {
        if (!avoidSet.has(v)) choices.push(v);
      }
      if (choices.length > 0) {
        return choices[Math.floor(rng() * choices.length)];
      }
    }
    return bag.pop();
  };
}

/**
 * Assigns randomized, evenly distributed visual variants for Prairie (0..4), Forest (0..4), and Water (0..2):
 * - Prairie deals from a 5-variant shuffled bag while avoiding orthogonal left/top Plains neighbors.
 * - Forest (5 variants) and Water (3 variants) deal from shuffled bags ordered outward from Player 1's base
 *   so all variants appear immediately in the starting neighborhood as well as across the full map.
 */
export function generateTileVariants(grid, seedOrRng = 1) {
  const N = grid.length;
  const rng = typeof seedOrRng === 'function' ? seedOrRng : mulberry32((Number(seedOrRng) || 1) ^ 0x5bf03635);
  const variants = Array.from({ length: N }, () => Array(N).fill(-1));

  const prairieCount = TERRAIN_TYPES.prairie.sprites?.length || 5;
  const pickPrairie = createDiverseBag(prairieCount, rng);
  for (let y = 0; y < N; y++) {
    for (let x = 0; x < N; x++) {
      if (grid[y][x] !== 'prairie') continue;
      const avoid = new Set();
      if (x > 0 && grid[y][x - 1] === 'prairie' && variants[y][x - 1] >= 0) {
        avoid.add(variants[y][x - 1]);
      }
      if (y > 0 && grid[y - 1][x] === 'prairie' && variants[y - 1][x] >= 0) {
        avoid.add(variants[y - 1][x]);
      }
      variants[y][x] = pickPrairie(avoid);
    }
  }

  const p1BaseX = 2;
  const p1BaseY = Math.max(0, N - 3);
  for (const terrainType of ['forest', 'water']) {
    const coords = [];
    for (let y = 0; y < N; y++) {
      for (let x = 0; x < N; x++) {
        if (grid[y][x] === terrainType) coords.push([x, y]);
      }
    }
    // Order outward from Player 1's HQ so the very first forests and waters near base showcase every icon
    coords.sort(
      (a, b) =>
        Math.abs(a[0] - p1BaseX) +
        Math.abs(a[1] - p1BaseY) -
        (Math.abs(b[0] - p1BaseX) + Math.abs(b[1] - p1BaseY))
    );

    const featureCount = TERRAIN_TYPES[terrainType]?.sprites?.length || 3;
    const pickFeature = createDiverseBag(featureCount, rng);
    for (const [fx, fy] of coords) {
      const avoid = new Set();
      for (let dy = -1; dy <= 1; dy++) {
        for (let dx = -1; dx <= 1; dx++) {
          if (dx === 0 && dy === 0) continue;
          const nx = fx + dx;
          const ny = fy + dy;
          if (nx >= 0 && nx < N && ny >= 0 && ny < N && grid[ny][nx] === terrainType && variants[ny][nx] >= 0) {
            avoid.add(variants[ny][nx]);
          }
        }
      }
      variants[fy][fx] = pickFeature(avoid);
    }
  }

  for (let y = 0; y < N; y++) {
    for (let x = 0; x < N; x++) {
      if (variants[y][x] < 0) variants[y][x] = 0;
    }
  }
  return variants;
}

/**
 * Generates a rotationally symmetric N x N map (N = 16, 20, or 24) with a strict
 * non-prairie terrain cap scaled by map area (N * N) and density ('low' | 'medium' | 'high').
 * - Food fixtures randomly draw across Orchard & Grain, Flock of Deer, and Flock of Bunnies.
 * - Prairie, Forest, and Water tiles draw from shuffled 3-variant bags with neighbor anti-clumping.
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

  // 2. Symmetric neutral Town sites scaled by map size (16, 20, 24)
  const baseTowns = [
    [5, hy - 2],
    [2, Math.max(4, hy - 6)]
  ];
  if (densityCfg.id !== 'low' || N >= 20) {
    baseTowns.push([Math.min(N - 4, 8), Math.max(4, hy - 3)]);
  }
  if (N >= 20) {
    baseTowns.push([6, Math.max(4, hy - 6)]);
  }
  if (N >= 24) {
    baseTowns.push([9, hy - 6]);
    if (densityCfg.id !== 'low') baseTowns.push([3, Math.floor(N * 0.42)]);
  }
  for (const [tx, ty] of baseTowns) {
    setSym(tx, ty, 'town_site');
  }

  // 3. Diagonal winding central river with wider dry fords on Low density
  for (let i = 0; i < N; i++) {
    const wave = Math.round(Math.sin((i / (N - 1)) * Math.PI * (N >= 20 ? 3 : 2)) * 1.3);
    const rx = i;
    const ry = Math.min(N - 1, Math.max(0, N - 1 - i + wave));
    const mod = i % 5;
    const isFord =
      densityCfg.id === 'low'
        ? mod !== 1 || Math.abs(i - Math.floor(N / 2)) <= 1
        : mod === 3 || mod === 4 || Math.abs(i - Math.floor(N / 2)) <= 1;
    if (!isFord && grid[ry][rx] === 'prairie' && countNonPrairie() + 2 <= maxNonPrairieTiles) {
      setSym(rx, ry, 'water');
      if (
        densityCfg.id === 'high' &&
        ry + 1 < N &&
        i % 2 === 1 &&
        grid[ry + 1][rx] === 'prairie' &&
        countNonPrairie() + 2 <= maxNonPrairieTiles
      ) {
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

  // 6. Deal diverse visual tile variants (0..2) for Prairie, Forest, and Water
  const tileVariants = generateTileVariants(grid, rng);

  return {
    size: N,
    density: densityCfg.id,
    maxNonPrairieTiles,
    nonPrairieTiles: curNonPrairie,
    grid,
    tileVariants,
    p1Hq,
    p2Hq,
    p1Villagers: [{ x: p1Hq.x, y: p1Hq.y - 1 }, { x: p1Hq.x + 1, y: p1Hq.y }],
    p2Villagers: [{ x: p2Hq.x, y: p2Hq.y + 1 }, { x: p2Hq.x - 1, y: p2Hq.y }]
  };
}
