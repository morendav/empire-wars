// High-DPI HTML5 Canvas Renderer loading all 62 Empire Wars assets
import { FACTIONS, TERRAIN_TYPES, BUILDING_TYPES, WALL_SHAPES } from './constants.js';
import { getBuildingAt, computeVisibility, buildPath } from './engine.js';

export class BattlefieldRenderer {
  constructor(canvas, vfx) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.vfx = vfx;
    this.images = {};
    this.tileSize = 64; // 16 * 64 = 1024x1024 internal crisp resolution
    this.showGrid = true;
  }

  async loadAllAssets(basePath = './assets/sprites') {
    const manifest = {};

    // 6 Terrains
    for (const t of Object.values(TERRAIN_TYPES)) {
      manifest[`terrain_${t.id}`] = t.sprite;
    }

    // Shared Buildings & Walls
    manifest.under_construction = 'building_under_construction.png';
    manifest.wall_straight = 'building_wall_straight.png';
    manifest.wall_corner = 'building_wall_corner.png';
    manifest.wall_t = 'building_wall_t.png';
    manifest.wall_cross = 'building_wall_cross.png';

    // 3 Factions x (6 Buildings + 9 Units + 1 Portrait)
    const bTypes = ['hq', 'town', 'barracks', 'stables', 'workshop', 'tower'];
    const uTypes = ['villager', 'spearman', 'archer', 'knight', 'scout', 'cavalry', 'wagon', 'catapult', 'ram'];

    for (const f of Object.values(FACTIONS)) {
      const p = f.spritePrefix;
      manifest[`portrait_${f.id}`] = f.portrait;
      for (const bt of bTypes) {
        manifest[`bldg_${f.id}_${bt}`] = `building_${p}_${bt}.png`;
      }
      for (const ut of uTypes) {
        manifest[`unit_${f.id}_${ut}`] = `unit_${p}_${ut}.png`;
      }
    }

    // 3 Resource Icons
    manifest.icon_meat = 'icon_resource_meat.png';
    manifest.icon_wood = 'icon_resource_wood.png';
    manifest.icon_coin = 'icon_resource_coin.png';

    await Promise.all(
      Object.entries(manifest).map(
        ([key, file]) =>
          new Promise((resolve, reject) => {
            const img = new Image();
            img.onload = () => {
              this.images[key] = img;
              resolve();
            };
            img.onerror = () => reject(new Error(`Failed to load ${file}`));
            img.src = `${basePath}/${file}`;
          })
      )
    );
  }

  getWallSpriteAndRotation(state, b) {
    const ovMask = WALL_SHAPES[b.shapeIndex || 0].mask;
    let mask = ovMask;
    if (mask === null) {
      mask = 0;
      const isSameWall = (x, y) => {
        const nb = getBuildingAt(state, x, y);
        return nb && nb.type === 'wall' && nb.team === b.team;
      };
      if (b.y > 0 && isSameWall(b.x, b.y - 1)) mask |= 1;
      if (b.x < state.size - 1 && isSameWall(b.x + 1, b.y)) mask |= 2;
      if (b.y < state.size - 1 && isSameWall(b.x, b.y + 1)) mask |= 4;
      if (b.x > 0 && isSameWall(b.x - 1, b.y)) mask |= 8;
    }

    const HP = Math.PI / 2;
    switch (mask) {
      case 1: case 4: case 5:  return ['wall_straight', HP];
      case 2: case 8: case 10: case 0: return ['wall_straight', 0];
      case 3:  return ['wall_corner', 0];
      case 6:  return ['wall_corner', HP];
      case 12: return ['wall_corner', HP * 2];
      case 9:  return ['wall_corner', HP * 3];
      case 14: return ['wall_t', 0];
      case 13: return ['wall_t', HP];
      case 11: return ['wall_t', HP * 2];
      case 7:  return ['wall_t', HP * 3];
      case 15: return ['wall_cross', 0];
      default: return ['wall_straight', 0];
    }
  }

  render(state, uiState) {
    const ctx = this.ctx;
    const T = this.tileSize;
    const N = state.size;
    if (this.canvas.width !== N * T || this.canvas.height !== N * T) {
      this.canvas.width = N * T;
      this.canvas.height = N * T;
    }

    ctx.save();
    ctx.clearRect(0, 0, this.canvas.width, this.canvas.height);

    // Camera micro-shake on heavy impacts
    if (this.vfx.screenShake > 0) {
      const sx = (Math.random() - 0.5) * this.vfx.screenShake * 1.4;
      const sy = (Math.random() - 0.5) * this.vfx.screenShake * 1.4;
      ctx.translate(sx, sy);
    }

    const { visibleTiles, visibleUnits } = computeVisibility(state, 1);

    // LAYER 1: Tiled Terrain Squares
    for (let y = 0; y < N; y++) {
      for (let x = 0; x < N; x++) {
        const bx = x * T, by = y * T;
        const tId = state.grid[y][x];
        const img = this.images[`terrain_${tId}`];
        if (img) ctx.drawImage(img, bx, by, T, T);

        if (tId === 'water') {
          ctx.fillStyle = 'rgba(232, 206, 130, 0.85)';
          if (x > 0 && state.grid[y][x - 1] !== 'water') ctx.fillRect(bx, by, 4, T);
          if (x < N - 1 && state.grid[y][x + 1] !== 'water') ctx.fillRect(bx + T - 4, by, 4, T);
          if (y > 0 && state.grid[y - 1][x] !== 'water') ctx.fillRect(bx, by, T, 4);
          if (y < N - 1 && state.grid[y + 1][x] !== 'water') ctx.fillRect(bx, by + T - 4, T, 4);
        }

        if (this.showGrid) {
          ctx.strokeStyle = 'rgba(15, 23, 42, 0.14)';
          ctx.lineWidth = 1;
          ctx.strokeRect(bx, by, T, T);
        }
      }
    }

    // LAYER 2: Ground Tactical Overlays (Move Range, Wall Build Mode, Wagon Drop Squares)
    if (uiState.wallBuildMode && uiState.wallValidTiles) {
      for (const key of uiState.wallValidTiles) {
        const [wx, wy] = key.split(',').map(Number);
        ctx.fillStyle = 'rgba(34, 197, 94, 0.25)';
        ctx.fillRect(wx * T + 2, wy * T + 2, T - 4, T - 4);
        ctx.strokeStyle = 'rgba(187, 247, 208, 0.85)';
        ctx.lineWidth = 2;
        ctx.strokeRect(wx * T + 3, wy * T + 3, T - 6, T - 6);
      }
    } else if (uiState.wagonDropTiles && uiState.wagonDropTiles.length > 0) {
      for (const t of uiState.wagonDropTiles) {
        ctx.fillStyle = 'rgba(250, 204, 21, 0.28)';
        ctx.fillRect(t.x * T + 2, t.y * T + 2, T - 4, T - 4);
        ctx.strokeStyle = '#fde047';
        ctx.lineWidth = 2.5;
        ctx.strokeRect(t.x * T + 3, t.y * T + 3, T - 6, T - 6);
      }
    } else if (uiState.reachable && uiState.reachable.stoppable) {
      for (const key of uiState.reachable.stoppable) {
        const [rx, ry] = key.split(',').map(Number);
        if (uiState.selectedTile && rx === uiState.selectedTile.x && ry === uiState.selectedTile.y) continue;
        ctx.fillStyle = 'rgba(56, 189, 248, 0.24)';
        ctx.fillRect(rx * T + 2, ry * T + 2, T - 4, T - 4);
        ctx.strokeStyle = 'rgba(186, 230, 253, 0.88)';
        ctx.lineWidth = 2;
        ctx.strokeRect(rx * T + 3, ry * T + 3, T - 6, T - 6);
      }
    }

    // LAYER 3: Buildings & Connected Rotated Walls (including mid-death building ghosts)
    const dyingGhosts = this.vfx.getDyingGhosts();
    const buildingsToDraw = [
      ...state.buildings,
      ...dyingGhosts.filter(g => g.isBuilding)
    ];

    for (const b of buildingsToDraw) {
      const tf = this.vfx.getEntityTransform(b.id, true);
      const gx = tf ? tf.overrideX : b.x;
      const gy = tf ? tf.overrideY : b.y;
      const bx = gx * T, by = gy * T;
      const fac = FACTIONS[b.faction];

      ctx.save();
      if (tf) ctx.globalAlpha = tf.alpha;

      if (b.type === 'wall') {
        const [wKey, rot] = this.getWallSpriteAndRotation(state, b);
        const wImg = this.images[wKey];
        if (wImg) {
          ctx.save();
          ctx.translate(bx + T / 2, by + T / 2);
          ctx.rotate(rot);
          if (tf && tf.scale !== 1) ctx.scale(tf.scale, tf.scale);
          ctx.drawImage(wImg, -T / 2, -T / 2, T, T);
          ctx.restore();

          // Team crest pip at hub
          ctx.fillStyle = b.team === 1 ? fac.color : '#ef4444';
          ctx.strokeStyle = '#0f172a';
          ctx.lineWidth = 1.6;
          ctx.beginPath();
          ctx.arc(bx + T / 2, by + T / 2, 4.2, 0, Math.PI * 2);
          ctx.fill();
          ctx.stroke();
        }
      } else {
        const bKey = b.underConstruction ? 'under_construction' : `bldg_${b.faction}_${b.type}`;
        const bImg = this.images[bKey];
        if (bImg) {
          ctx.save();
          ctx.translate(bx + T / 2, by + T / 2 - 4);
          if (tf && tf.scale !== 1) ctx.scale(tf.scale, tf.scale);
          ctx.drawImage(bImg, -T * 0.54, -T * 0.54, T * 1.08, T * 1.08);
          ctx.restore();
        }
        // Team banner badge top-left of building
        ctx.fillStyle = b.team === 1 ? fac.color : '#ef4444';
        ctx.strokeStyle = '#0f172a';
        ctx.lineWidth = 1.8;
        ctx.beginPath();
        ctx.roundRect(bx + 4, by + 4, 10, 10, 2);
        ctx.fill();
        ctx.stroke();
      }

      if (tf && tf.flash > 0) {
        ctx.fillStyle = `rgba(255, 255, 255, ${tf.flash * 0.65})`;
        ctx.fillRect(bx + 4, by + 4, T - 8, T - 8);
      }

      // Building HP bar when damaged or under construction
      const curHp = tf && tf.overrideHp !== undefined ? tf.overrideHp : b.hp;
      const maxHp = BUILDING_TYPES[b.type].hp;
      if ((curHp < maxHp || b.underConstruction) && curHp > 0) {
        const barW = T - 12;
        const pct = Math.max(0, Math.min(1, curHp / maxHp));
        ctx.fillStyle = 'rgba(15, 23, 42, 0.88)';
        ctx.fillRect(bx + 6, by + T - 9, barW, 6);
        ctx.fillStyle = b.underConstruction ? '#38bdf8' : (b.team === 1 ? '#22c55e' : '#ef4444');
        ctx.fillRect(bx + 7, by + T - 8, (barW - 2) * pct, 4);
      }
      ctx.restore();
    }

    // LAYER 4: Attack Target Reticles
    if (uiState.attackTargets && uiState.attackTargets.length > 0) {
      for (const t of uiState.attackTargets) {
        const bx = t.x * T, by = t.y * T;
        ctx.fillStyle = 'rgba(239, 68, 68, 0.26)';
        ctx.fillRect(bx + 2, by + 2, T - 4, T - 4);
        ctx.strokeStyle = '#ef4444';
        ctx.lineWidth = 2.5;
        ctx.strokeRect(bx + 3, by + 3, T - 6, T - 6);
      }
    }

    // LAYER 5: Advance Wars Orthogonal Red Movement Path Arrow
    if (
      uiState.reachable &&
      uiState.reachable.stoppable &&
      uiState.hoverTile &&
      !uiState.wallBuildMode &&
      !(uiState.wagonDropTiles && uiState.wagonDropTiles.length)
    ) {
      const hKey = `${uiState.hoverTile.x},${uiState.hoverTile.y}`;
      if (uiState.reachable.stoppable.has(hKey)) {
        const path = buildPath(uiState.reachable.parent, uiState.hoverTile.x, uiState.hoverTile.y);
        if (path.length >= 2) {
          this.drawPathArrow(ctx, path);
        }
      }
    }

    // LAYER 6: Units (including mid-death ghosts)
    const unitsToDraw = [
      ...state.units.filter(u => u.team === 1 || visibleUnits.has(u.id)),
      ...dyingGhosts.filter(g => !g.isBuilding && (g.team === 1 || visibleTiles.has(`${g.x},${g.y}`)))
    ];

    for (const u of unitsToDraw) {
      const tf = this.vfx.getEntityTransform(u.id, false);
      const gx = tf ? tf.overrideX : u.x;
      const gy = (tf ? tf.overrideY : u.y) + (tf ? tf.hopY : 0);
      const bx = gx * T, by = gy * T;
      const uImg = this.images[`unit_${u.faction}_${u.type}`];
      if (!uImg) continue;

      ctx.save();
      if (tf) ctx.globalAlpha = tf.alpha;

      // Ground shadow
      ctx.fillStyle = 'rgba(15, 23, 42, 0.28)';
      ctx.beginPath();
      ctx.ellipse(bx + T / 2, by + T - 7, T * 0.28, T * 0.08, 0, 0, Math.PI * 2);
      ctx.fill();

      // Unit sprite (dimmed slightly if already acted on active player's turn)
      ctx.save();
      ctx.translate(bx + T / 2, by + T / 2 - 3);
      if (tf && tf.rot) ctx.rotate(tf.rot);
      const scale = tf ? tf.scale : 1;
      ctx.scale((u.facing === -1 ? -1 : 1) * scale, scale);
      if (u.team === 1 && state.activeTeam === 1 && u.acted && !tf) {
        ctx.filter = 'brightness(0.68) saturate(0.75)';
      }
      ctx.drawImage(uImg, -T * 0.48, -T * 0.48, T * 0.96, T * 0.96);
      ctx.restore();

      // Hit flash overlay
      if (tf && tf.flash > 0) {
        ctx.fillStyle = `rgba(255, 240, 240, ${tf.flash * 0.6})`;
        ctx.beginPath();
        ctx.arc(bx + T / 2, by + T / 2, T * 0.34, 0, Math.PI * 2);
        ctx.fill();
      }

      // Team pip (top-left)
      const fac = FACTIONS[u.faction];
      ctx.fillStyle = u.team === 1 ? fac.color : '#ef4444';
      ctx.strokeStyle = '#0f172a';
      ctx.lineWidth = 1.8;
      ctx.beginPath();
      ctx.arc(bx + 10, by + 10, 4.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      // Wagon passenger count badge (top-right)
      if (u.type === 'wagon' && u.cargo && u.cargo.length > 0) {
        ctx.fillStyle = '#0f172a';
        ctx.beginPath();
        ctx.roundRect(bx + T - 22, by + 3, 19, 14, 3);
        ctx.fill();
        ctx.strokeStyle = '#38bdf8';
        ctx.lineWidth = 1.5;
        ctx.stroke();
        ctx.fillStyle = '#e0f2fe';
        ctx.font = 'bold 9px system-ui, sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(`${u.cargo.length}/2`, bx + T - 12.5, by + 10.5);
      }

      // Classic Advance Wars Corner HP Number Badge (1-9)
      const dispHp = tf && tf.overrideHp !== undefined ? tf.overrideHp : u.hp;
      if (dispHp > 0 && dispHp < 10) {
        ctx.fillStyle = '#0f172a';
        ctx.beginPath();
        ctx.roundRect(bx + T - 19, by + T - 18, 16, 15, 3);
        ctx.fill();
        ctx.strokeStyle = '#ffffff';
        ctx.lineWidth = 1.6;
        ctx.stroke();
        ctx.fillStyle = '#fde047';
        ctx.font = '900 10px system-ui, sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(String(dispHp), bx + T - 11, by + T - 10);
      }

      ctx.restore();
    }

    // LAYER 7: Fog of War Veil
    if (state.fogOfWar) {
      for (let y = 0; y < N; y++) {
        for (let x = 0; x < N; x++) {
          if (!visibleTiles.has(`${x},${y}`)) {
            ctx.fillStyle = 'rgba(15, 23, 42, 0.58)';
            ctx.fillRect(x * T, y * T, T, T);
          }
        }
      }
    }

    // LAYER 8: Selection 4-Corner Tactical Cursor
    if (uiState.selectedTile) {
      const sx = uiState.selectedTile.x * T;
      const sy = uiState.selectedTile.y * T;
      for (const [dx, dy, ix, iy] of [[3, 3, 1, 1], [T - 3, 3, -1, 1], [3, T - 3, 1, -1], [T - 3, T - 3, -1, -1]]) {
        ctx.strokeStyle = '#0f172a';
        ctx.lineWidth = 4.5;
        ctx.beginPath();
        ctx.moveTo(sx + dx, sy + dy + iy * 12);
        ctx.lineTo(sx + dx, sy + dy);
        ctx.lineTo(sx + dx + ix * 12, sy + dy);
        ctx.stroke();
        ctx.strokeStyle = '#fde047';
        ctx.lineWidth = 2.2;
        ctx.stroke();
      }
    }

    // LAYER 9: Procedural Projectiles, Slash Arcs, Particles & Floating Numbers
    this.vfx.drawOverlays(ctx, T);

    // LAYER 10: Pre-Attack Hover Forecast Tooltip ("Hit -6 · Counter -1")
    if (uiState.hoverForecast) {
      const hf = uiState.hoverForecast;
      const label =
        hf.counterDamage > 0
          ? `Hit -${hf.damage} HP · Counter -${hf.counterDamage}`
          : `Hit -${hf.damage} HP${hf.defenderDestroyed ? ' (KO!)' : ''}`;
      ctx.font = 'bold 11px system-ui, sans-serif';
      const tw = ctx.measureText(label).width + 14;
      const tx = Math.min(N * T - tw - 4, Math.max(4, (hf.targetX + 0.5) * T - tw / 2));
      const ty = Math.max(4, hf.targetY * T - 22);

      ctx.fillStyle = 'rgba(15, 23, 42, 0.94)';
      ctx.strokeStyle = '#f87171';
      ctx.lineWidth = 1.8;
      ctx.beginPath();
      ctx.roundRect(tx, ty, tw, 19, 5);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#fef2f2';
      ctx.textAlign = 'left';
      ctx.textBaseline = 'middle';
      ctx.fillText(label, tx + 7, ty + 10);
    }

    ctx.restore();
  }

  drawPathArrow(ctx, path) {
    const T = this.tileSize;
    ctx.save();
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    for (const [lw, col] of [[11, '#0f172a'], [7, '#ef4444']]) {
      ctx.strokeStyle = col;
      ctx.lineWidth = lw;
      ctx.beginPath();
      path.forEach(([px, py], i) => {
        const cx = px * T + T / 2, cy = py * T + T / 2;
        if (i === 0) ctx.moveTo(cx, cy);
        else ctx.lineTo(cx, cy);
      });
      ctx.stroke();
    }
    const [ex, ey] = path[path.length - 1];
    const [px, py] = path[path.length - 2];
    ctx.translate(ex * T + T / 2, ey * T + T / 2);
    ctx.rotate(Math.atan2(ey - py, ex - px));
    ctx.beginPath();
    ctx.moveTo(11, 0);
    ctx.lineTo(-4, -10);
    ctx.lineTo(-4, 10);
    ctx.closePath();
    ctx.fillStyle = '#ef4444';
    ctx.fill();
    ctx.lineWidth = 2.2;
    ctx.strokeStyle = '#0f172a';
    ctx.stroke();
    ctx.restore();
  }
}
