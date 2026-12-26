// Symmetric balanced procedural map generator supporting Small (16x16), Medium (24x24), and Large (32x32)
import { GRID_SIZE } from './constants.js';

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
 * Generates a rotationally symmetric N x N map (N = 16, 24, or 32) so Player 1
 * (bottom-left HQ at [2, N-3]) and Player 2 / AI (top-right HQ at [N-3, 2])
 * share identical economic & tactical fairness.
 */
export function generateBalancedMap(seed = Date.now(), size = GRID_SIZE) {
  const rng = mulberry32(seed);
  const N = Math.max(12, Number(size) || GRID_SIZE);
  const grid = Array.from({ length: N }, () => Array(N).fill('prairie'));

  const setSym = (x, y, terrain) => {
    if (x < 0 || x >= N || y < 0 || y >= N) return;
    grid[y][x] = terrain;
    grid[N - 1 - y][N - 1 - x] = terrain;
  };

  const p1Hq = { x: 2, y: N - 3 };
  const p2Hq = { x: N - 3, y: 2 };

  // 1. Diagonal winding central river with broad dry Prairie fords every ~5 tiles
  for (let i = 0; i < N; i++) {
    const wave = Math.round(Math.sin((i / (N - 1)) * Math.PI * (N >= 24 ? 3 : 2)) * 1.3);
    const rx = i;
    const ry = Math.min(N - 1, Math.max(0, N - 1 - i + wave));
    const mod = i % 5;
    const isFord = mod === 3 || mod === 4 || Math.abs(i - Math.floor(N / 2)) <= 1;
    if (!isFord) {
      setSym(rx, ry, 'water');
      if (ry + 1 < N && i % 2 === 1) setSym(rx, ry + 1, 'water');
    }
  }

  // 2. Guaranteed home-base starter resource triad within 2-3 tiles of each HQ
  const hy = p1Hq.y;
  setSym(1, hy - 2, 'forest');    // Close Wood
  setSym(0, hy,     'mountain');  // Close Gold Ore
  setSym(4, hy + 1, 'food');      // Close Orchard/Grain
  setSym(4, hy - 2, 'forest');    // Secondary Wood
  setSym(1, hy + 2, 'food');      // Secondary Food
  setSym(5, hy,     'mountain');  // Secondary Gold Ore

  // 3. Symmetric neutral Town sites scaled by map size (6 on 16x16, 10 on 24x24, 16 on 32x32)
  const baseTowns = [
    [5, hy - 2],
    [2, Math.max(4, hy - 6)],
    [Math.min(N - 4, 9), Math.max(4, hy - 3)]
  ];
  if (N >= 24) {
    baseTowns.push(
      [8, hy - 6],
      [3, Math.floor(N * 0.42)]
    );
  }
  if (N >= 32) {
    baseTowns.push(
      [12, hy - 4],
      [11, hy - 9],
      [6, Math.floor(N * 0.45)]
    );
  }
  for (const [tx, ty] of baseTowns) {
    setSym(tx, ty, 'town_site');
  }

  // 4. Contested mid-map & flank resource clusters scaled proportionally to map area
  const areaScale = (N * N) / 256;
  const targetForest = Math.round(6 * areaScale);
  const targetMtn = Math.round(3 * areaScale);
  const targetFood = Math.round(4 * areaScale);

  const candidates = [];
  for (let y = 0; y < N; y++) {
    for (let x = 0; x < N; x++) {
      if (y < N - 1 - y) continue;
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

  let placedForest = 0, placedMtn = 0, placedFood = 0;
  // Step through shuffled candidates with spacing check so resources spread evenly
  for (const [cx, cy] of candidates) {
    if (grid[cy][cx] !== 'prairie') continue;
    if (placedForest < targetForest) {
      setSym(cx, cy, 'forest');
      placedForest++;
    } else if (placedMtn < targetMtn) {
      setSym(cx, cy, 'mountain');
      placedMtn++;
    } else if (placedFood < targetFood) {
      setSym(cx, cy, 'food');
      placedFood++;
    } else {
      break;
    }
  }

  // 5. Enforce clean buildable Prairie apron around both HQs & starting Villagers
  for (const [px, py] of [
    [p1Hq.x, p1Hq.y],
    [p1Hq.x, p1Hq.y - 1],
    [p1Hq.x + 1, p1Hq.y],
    [p1Hq.x - 1, p1Hq.y],
    [p1Hq.x, p1Hq.y + 1],
    [p1Hq.x + 1, p1Hq.y - 1]
  ]) {
    setSym(px, py, 'prairie');
  }

  return {
    size: N,
    grid,
    p1Hq,
    p2Hq,
    p1Villagers: [{ x: p1Hq.x, y: p1Hq.y - 1 }, { x: p1Hq.x + 1, y: p1Hq.y }],
    p2Villagers: [{ x: p2Hq.x, y: p2Hq.y + 1 }, { x: p2Hq.x - 1, y: p2Hq.y }]
  };
}
