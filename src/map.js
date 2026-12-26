// Symmetric 16x16 balanced procedural map generator (REQ-007, CRIT-008)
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
 * Generates a rotationally symmetric 16x16 map so Player 1 (bottom-left HQ at 2,13)
 * and Player 2 / AI (top-right HQ at 13,2) have identical economic & tactical fairness.
 */
export function generateBalancedMap(seed = Date.now()) {
  const rng = mulberry32(seed);
  const N = GRID_SIZE;
  const grid = Array.from({ length: N }, () => Array(N).fill('prairie'));

  const setSym = (x, y, terrain) => {
    if (x < 0 || x >= N || y < 0 || y >= N) return;
    grid[y][x] = terrain;
    grid[N - 1 - y][N - 1 - x] = terrain;
  };

  // 1. Diagonal winding central river (top-left toward bottom-right) with 3 broad Prairie fords
  // Runs roughly along x + y ≈ 15 with gentle meander so Siege units have clear Prairie corridors
  for (let i = 0; i < N; i++) {
    const offset = Math.round(Math.sin((i / (N - 1)) * Math.PI * 2) * 1.2);
    const rx = i;
    const ry = Math.min(N - 1, Math.max(0, N - 1 - i + offset));
    // Leave wide dry Prairie land bridges at i = 3..4, i = 7..8 (center), and i = 11..12
    const isFord = (i >= 3 && i <= 4) || (i >= 7 && i <= 8) || (i >= 11 && i <= 12);
    if (!isFord) {
      setSym(rx, ry, 'water');
      if (ry + 1 < N && i % 3 === 1) setSym(rx, ry + 1, 'water');
    }
  }

  // 2. Guaranteed home-base starter resource triad within 2-3 tiles of each HQ (P1 HQ = 2,13)
  // P1 HQ neighborhood: (2,13) = prairie, villagers at (2,12) and (3,13)
  setSym(1, 11, 'forest');    // Close Wood
  setSym(0, 13, 'mountain');  // Close Gold Ore
  setSym(4, 14, 'food');      // Close Orchard/Grain
  setSym(4, 11, 'forest');    // Secondary Wood
  setSym(1, 15, 'food');      // Secondary Food
  setSym(5, 13, 'mountain');  // Secondary Gold Ore

  // 3. Symmetric neutral Town sites (6 total: 1 natural expansion, 1 flank expansion, 1 contested mid each)
  const townCoords = [
    [5, 11],  // Natural expansion near base
    [2, 7],   // Western flank town
    [9, 10]   // Southern contested river-crossing town
  ];
  for (const [tx, ty] of townCoords) {
    setSym(tx, ty, 'town_site');
  }

  // 4. Contested mid-map & flank resource clusters (randomized per seed while keeping symmetry)
  const candidates = [];
  for (let y = 0; y < N; y++) {
    for (let x = 0; x < N; x++) {
      // Only sample one half of the board (y > N - 1 - y || (y === N - 1 - y && x <= N - 1 - x))
      if (y < N - 1 - y) continue;
      const distP1 = Math.abs(x - 2) + Math.abs(y - 13);
      const distP2 = Math.abs(x - 13) + Math.abs(y - 2);
      if (distP1 <= 3 || distP2 <= 3) continue; // Keep immediate HQ apron open for building!
      if (grid[y][x] !== 'prairie') continue;
      candidates.push([x, y]);
    }
  }

  // Shuffle candidates deterministically
  for (let i = candidates.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [candidates[i], candidates[j]] = [candidates[j], candidates[i]];
  }

  let placedForest = 0, placedMtn = 0, placedFood = 0;
  for (const [cx, cy] of candidates) {
    if (grid[cy][cx] !== 'prairie') continue;
    if (placedForest < 6) {
      setSym(cx, cy, 'forest');
      placedForest++;
    } else if (placedMtn < 3) {
      setSym(cx, cy, 'mountain');
      placedMtn++;
    } else if (placedFood < 4) {
      setSym(cx, cy, 'food');
      placedFood++;
    }
  }

  // 5. Enforce clean buildable Prairie apron around both HQs & starting Villagers
  for (const [px, py] of [[2, 13], [2, 12], [3, 13], [1, 13], [2, 14], [3, 12]]) {
    setSym(px, py, 'prairie');
  }

  return {
    size: N,
    grid,
    p1Hq: { x: 2, y: 13 },
    p2Hq: { x: 13, y: 2 },
    p1Villagers: [{ x: 2, y: 12 }, { x: 3, y: 13 }],
    p2Villagers: [{ x: 13, y: 3 }, { x: 12, y: 2 }]
  };
}
