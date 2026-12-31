// High-DPI Viewport Camera Renderer with Pinch-Zoom, Pan, Desaturated Exhausted Cache & Animated Gates
import {
  FACTIONS,
  TERRAIN_TYPES,
  UNIT_TYPES,
  BUILDING_TYPES,
  WALL_SHAPES,
  getTerrainVariantIndex,
  getUnitSpriteFilename
} from './constants.js?v=20261229e';
import {
  computeVisibility,
  buildPath,
  describeUnitActivity,
  getWallConnectionMask,
  getGateOrientation,
  getTeamMilitaryArmorTier,
  getEffectiveBuildingStats,
  getGrandAcademyStatus
} from './engine.js?v=20261230f';

const FALLBACK_TERRAIN_COLORS = {
  prairie: '#84cc16',
  food: '#a3e635',
  food_deer: '#84cc16',
  food_bunnies: '#a3e635',
  food_baby: '#a3e635',
  food_deer_baby: '#a3e635',
  food_bunnies_baby: '#a3e635',
  forest: '#15803d',
  forest_baby: '#65a30d',
  water: '#0284c7',
  mountain: '#a16207',
  mountain_plain: '#78716c',
  town_site: '#78716c'
};

function drawRoundedBox(ctx, x, y, w, h, r) {
  const rad = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + rad, y);
  ctx.lineTo(x + w - rad, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + rad);
  ctx.lineTo(x + w, y + h - rad);
  ctx.quadraticCurveTo(x + w, y + h, x + w - rad, y + h);
  ctx.lineTo(x + rad, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - rad);
  ctx.lineTo(x, y + rad);
  ctx.quadraticCurveTo(x, y, x + rad, y);
  ctx.closePath();
}

export class BattlefieldRenderer {
  constructor(canvas, vfx) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.vfx = vfx;
    this.images = {};
    this.grayCache = {};
    this.gateAnim = {}; // buildingId -> openProgress [0..1]
    this.lastRenderTs = performance.now();
    this.tileSize = 64; // World coordinate units per tile
    this.showGrid = true;
    this.totalAssets = 0;
    this.loadedAssets = 0;
    this.failedAssets = 0;

    // 2D Rectangular "Cover" Viewport Camera:
    // At zoom = 1.0, the map spans 100% of the wider screen axis so zero empty dark bars ever appear.
    this.camera = {
      zoom: 1.0,
      minZoom: 1.0,
      maxZoom: 4.5,
      panX: 0, // World-space top-left X visible at viewport (0, 0)
      panY: 0  // World-space top-left Y visible at viewport (0, 0)
    };
    this.worldSize = 16 * 64;
    this.cssWidth = 640;
    this.cssHeight = 640;
  }

  buildManifest() {
    const manifest = {};
    for (const t of Object.values(TERRAIN_TYPES)) {
      manifest[`terrain_${t.id}`] = t.sprite;
      if (Array.isArray(t.sprites)) {
        t.sprites.forEach((spFile, idx) => {
          manifest[`terrain_${t.id}_${idx}`] = spFile;
        });
      }
    }

    manifest.under_construction = 'building_under_construction.png';
    manifest.wall_straight = 'building_wall_straight.png';
    manifest.wall_vertical = 'building_wall_vertical.png';
    manifest.wall_vertical_cont = 'building_wall_vertical_cont.png';
    manifest.wall_corner = 'building_wall_corner.png';
    manifest.wall_corner_ne = 'building_wall_corner_ne.png';
    manifest.wall_t = 'building_wall_t.png';
    manifest.wall_t_north = 'building_wall_t_north.png';
    manifest.wall_t_east = 'building_wall_t_east.png';
    manifest.wall_cross = 'building_wall_cross.png';
    manifest.wall_gate_closed = 'building_wall_gate_closed.png';
    manifest.wall_gate_open = 'building_wall_gate_open.png';
    manifest.wall_gate_v_closed = 'building_wall_gate_v_closed.png';
    manifest.wall_gate_v_open = 'building_wall_gate_v_open.png';
    manifest.npc_trading_donkey = 'npc_trading_donkey.png';
    manifest.bldg_sheep_pasture = 'building_sheep_pasture.png';

    const bTypes = ['hq', 'town', 'barracks', 'stables', 'workshop', 'tower', 'grand_academy'];
    const uTypes = [
      'villager',
      'spearman',
      'slinger',
      'axeman',
      'archer',
      'knight',
      'scout',
      'cavalry',
      'cavalry_archer',
      'wagon',
      'ram',
      'ballista',
      'catapult',
      'trebuchet'
    ];
    const bronzeUnits = ['spearman', 'slinger', 'axeman', 'scout', 'cavalry'];
    const ironUnits = ['spearman', 'slinger', 'axeman', 'archer', 'knight', 'scout', 'cavalry', 'cavalry_archer'];

    for (const f of Object.values(FACTIONS)) {
      const p = f.spritePrefix;
      manifest[`portrait_${f.id}`] = f.portrait;
      for (const bt of bTypes) {
        manifest[`bldg_${f.id}_${bt}`] = `building_${p}_${bt}.png`;
      }
      manifest[`bldg_${f.id}_house_1`] = `building_${p}_house_1.png`;
      manifest[`bldg_${f.id}_house_2`] = `building_${p}_house_2.png`;
      for (const ut of uTypes) {
        manifest[`unit_${f.id}_${ut}`] = `unit_${p}_${ut}.png`;
      }
      for (const ut of bronzeUnits) {
        manifest[`unit_${f.id}_${ut}_bronze`] = `unit_${p}_${ut}_bronze.png`;
      }
      for (const ut of ironUnits) {
        manifest[`unit_${f.id}_${ut}_iron`] = `unit_${p}_${ut}_iron.png`;
      }
      manifest[`unit_${f.id}_donkey`] = 'npc_trading_donkey.png';
    }

    manifest.icon_meat = 'icon_resource_meat.png';
    manifest.icon_wood = 'icon_resource_wood.png';
    manifest.icon_coin = 'icon_resource_coin.png';
    return manifest;
  }

  async loadAllAssets(basePath = './assets/sprites') {
    const entries = Object.entries(this.buildManifest());
    entries.sort(([ka], [kb]) => {
      const pa = ka.startsWith('terrain_') ? 0 : ka.startsWith('wall_') ? 1 : 2;
      const pb = kb.startsWith('terrain_') ? 0 : kb.startsWith('wall_') ? 1 : 2;
      return pa - pb;
    });

    this.totalAssets = entries.length;
    this.loadedAssets = 0;
    this.failedAssets = 0;

    let cursor = 0;
    const loadOne = ([key, file]) =>
      new Promise(resolve => {
        let attempt = 0;
        const tryLoad = () => {
          const img = new Image();
          img.decoding = 'async';
          img.onload = () => {
            this.images[key] = img;
            this.loadedAssets++;
            resolve(true);
          };
          img.onerror = () => {
            attempt++;
            if (attempt <= 3) {
              setTimeout(tryLoad, 350 * attempt);
            } else {
              this.failedAssets++;
              resolve(false);
            }
          };
          const bust = attempt > 0 ? `&retry=${attempt}` : '';
          img.src = `${basePath}/${file}?v=20261229b${bust}`;
        };
        tryLoad();
      });

    const workers = Array.from({ length: 8 }, async () => {
      while (cursor < entries.length) {
        const item = entries[cursor++];
        await loadOne(item);
      }
    });

    await Promise.all(workers);
  }

  resolveUnitSpriteKey(state, unit) {
    const armorTier = getTeamMilitaryArmorTier(state, unit.team);
    const uDef = UNIT_TYPES[unit.type];
    const tiers = uDef && Array.isArray(uDef.visualTiers) ? uDef.visualTiers : null;
    if (tiers) {
      if (armorTier === 'iron' && tiers.includes('iron')) {
        const ironKey = `unit_${unit.faction}_${unit.type}_iron`;
        if (this.images[ironKey]) return { key: ironKey, fallbackTier: null };
        return { key: `unit_${unit.faction}_${unit.type}`, fallbackTier: 'iron' };
      }
      if (armorTier === 'bronze' && tiers.includes('bronze') && tiers.includes('base')) {
        const bronzeKey = `unit_${unit.faction}_${unit.type}_bronze`;
        if (this.images[bronzeKey]) return { key: bronzeKey, fallbackTier: null };
        return { key: `unit_${unit.faction}_${unit.type}`, fallbackTier: 'bronze' };
      }
    }
    return { key: `unit_${unit.faction}_${unit.type}`, fallbackTier: null };
  }

  /**
   * Builds and caches a genuinely desaturated charcoal-grayscale copy of a sprite
   * so exhausted (already-moved / already-attacked) units are unmistakable on every device.
   */
  getGrayscaleSprite(key, img) {
    if (this.grayCache[key]) return this.grayCache[key];
    if (!img || !img.complete || img.naturalWidth === 0) return null;
    try {
      const w = img.naturalWidth;
      const h = img.naturalHeight;
      const off = document.createElement('canvas');
      off.width = w;
      off.height = h;
      const octx = off.getContext('2d');
      octx.drawImage(img, 0, 0);
      const idata = octx.getImageData(0, 0, w, h);
      const d = idata.data;
      for (let i = 0; i < d.length; i += 4) {
        if (d[i + 3] === 0) continue;
        const lum = 0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2];
        const darkGray = Math.round(lum * 0.48);
        d[i] = darkGray;
        d[i + 1] = darkGray;
        d[i + 2] = Math.min(255, darkGray + 10); // Slight cool slate tint
      }
      octx.putImageData(idata, 0, 0);
      this.grayCache[key] = off;
      return off;
    } catch {
      return img;
    }
  }

  // Rectangular "Cover" Camera Math (Option 1 — DEC-022)
  getViewportCssSize() {
    const rect = this.canvas.getBoundingClientRect();
    const w = Math.max(1, rect.width || this.cssWidth || 640);
    const h = Math.max(1, rect.height || this.cssHeight || 640);
    this.cssWidth = w;
    this.cssHeight = h;
    return { width: w, height: h };
  }

  getVisibleWorldDims(zoomOverride = this.camera.zoom) {
    const { width, height } = this.getViewportCssSize();
    const z = Math.min(this.camera.maxZoom, Math.max(this.camera.minZoom, zoomOverride));
    const basePxPerWorld = Math.max(width / this.worldSize, height / this.worldSize);
    const pxPerWorld = basePxPerWorld * z;
    return {
      worldW: Math.min(this.worldSize, width / pxPerWorld),
      worldH: Math.min(this.worldSize, height / pxPerWorld),
      pxPerWorld,
      cssWidth: width,
      cssHeight: height
    };
  }

  syncWorldSize(gridCells) {
    this.worldSize = gridCells * this.tileSize;
    this.clampCamera();
  }

  clampCamera() {
    this.camera.zoom = Math.min(this.camera.maxZoom, Math.max(this.camera.minZoom, this.camera.zoom));
    const { worldW, worldH } = this.getVisibleWorldDims(this.camera.zoom);
    const maxPanX = Math.max(0, this.worldSize - worldW);
    const maxPanY = Math.max(0, this.worldSize - worldH);
    this.camera.panX = Math.min(maxPanX, Math.max(0, this.camera.panX));
    this.camera.panY = Math.min(maxPanY, Math.max(0, this.camera.panY));
  }

  cancelCameraTween() {
    if (!this.cameraTween) return;
    const tw = this.cameraTween;
    if (tw.fallbackTimer) clearTimeout(tw.fallbackTimer);
    this.cameraTween = null;
    if (tw.resolve && !tw.resolved) {
      tw.resolved = true;
      tw.resolve(false);
    }
  }

  skipCameraTween() {
    if (!this.cameraTween) return;
    const tw = this.cameraTween;
    if (tw.fallbackTimer) clearTimeout(tw.fallbackTimer);
    this.camera.zoom = tw.toZoom;
    this.camera.panX = tw.toPanX;
    this.camera.panY = tw.toPanY;
    this.clampCamera();
    this.cameraTween = null;
    if (tw.resolve && !tw.resolved) {
      tw.resolved = true;
      tw.resolve(true);
    }
  }

  resetCamera(gridCells, focusTile = null, initialZoom = 1.0) {
    this.cancelCameraTween();
    this.worldSize = gridCells * this.tileSize;
    this.camera.zoom = Math.min(this.camera.maxZoom, Math.max(1.0, initialZoom));
    if (focusTile) {
      this.centerOnTile(focusTile.x, focusTile.y);
    } else {
      const { worldW, worldH } = this.getVisibleWorldDims(this.camera.zoom);
      this.camera.panX = Math.max(0, (this.worldSize - worldW) / 2);
      this.camera.panY = Math.max(0, (this.worldSize - worldH) / 2);
      this.clampCamera();
    }
  }

  centerOnTile(gx, gy) {
    this.cancelCameraTween();
    const { worldW, worldH } = this.getVisibleWorldDims(this.camera.zoom);
    const targetWorldX = (gx + 0.5) * this.tileSize;
    const targetWorldY = (gy + 0.5) * this.tileSize;
    this.camera.panX = targetWorldX - worldW / 2;
    this.camera.panY = targetWorldY - worldH / 2;
    this.clampCamera();
  }

  isTileInViewport(gx, gy, marginFracX = 0, marginFracY = 0) {
    const { worldW, worldH } = this.getVisibleWorldDims(this.camera.zoom);
    if (worldW <= 0 || worldH <= 0) return true;
    const wx = (gx + 0.5) * this.tileSize;
    const wy = (gy + 0.5) * this.tileSize;
    const mx = marginFracX >= 0 ? Math.max(this.tileSize * 0.5, worldW * marginFracX) : worldW * marginFracX;
    const my = marginFracY >= 0 ? Math.max(this.tileSize * 0.5, worldH * marginFracY) : worldH * marginFracY;
    return (
      wx >= this.camera.panX + mx &&
      wx <= this.camera.panX + worldW - mx &&
      wy >= this.camera.panY + my &&
      wy <= this.camera.panY + worldH - my
    );
  }

  isPathInViewport(path) {
    if (!Array.isArray(path)) return false;
    return path.some(([px, py]) => this.isTileInViewport(px, py, -0.05, -0.05));
  }

  /**
   * Smoothly glides the camera to frame an active enemy attack (`fromX,fromY` -> `targetX,targetY`)
   * using an organic cosine ease-in-out S-curve. Skips immediately (0ms) if both combatants are
   * already comfortably on screen so consecutive skirmish hits add zero turn friction.
   */
  panToBattleFocus(fromX, fromY, targetX, targetY) {
    if (
      this.isTileInViewport(targetX, targetY, 0.13, 0.15) &&
      this.isTileInViewport(fromX, fromY, 0.11, 0.13)
    ) {
      return Promise.resolve(false);
    }

    const zoom = this.camera.zoom;
    const { worldW, worldH } = this.getVisibleWorldDims(zoom);
    if (worldW <= 0 || worldH <= 0) return Promise.resolve(false);

    const focusX = targetX * 0.6 + fromX * 0.4;
    const focusY = targetY * 0.6 + fromY * 0.4;
    const maxPanX = Math.max(0, this.worldSize - worldW);
    const maxPanY = Math.max(0, this.worldSize - worldH);
    const endPanX = Math.min(maxPanX, Math.max(0, (focusX + 0.5) * this.tileSize - worldW / 2));
    const endPanY = Math.min(maxPanY, Math.max(0, (focusY + 0.5) * this.tileSize - worldH / 2));

    const tileDist = Math.hypot(endPanX - this.camera.panX, endPanY - this.camera.panY) / this.tileSize;
    if (tileDist < 0.45) {
      return Promise.resolve(false);
    }

    this.cancelCameraTween();
    const durationMs = Math.round(Math.min(410, Math.max(215, 190 + tileDist * 14)));
    const resolveAfterMs = Math.max(0, durationMs - 45);

    return new Promise(resolve => {
      const tw = {
        startTs: performance.now(),
        durationMs,
        resolveAfterMs,
        curve: 'organic',
        fromZoom: zoom,
        toZoom: zoom,
        fromPanX: this.camera.panX,
        toPanX: endPanX,
        fromPanY: this.camera.panY,
        toPanY: endPanY,
        resolve,
        resolved: false,
        fallbackTimer: null
      };
      tw.fallbackTimer = setTimeout(() => {
        if (this.cameraTween === tw) {
          this.skipCameraTween();
        }
      }, durationMs + 90);
      this.cameraTween = tw;
    });
  }

  /**
   * Smoothly glides and zooms the camera to zero in on (gx, gy).
   */
  animateToTile(gx, gy, targetZoom, durationMs = 260) {
    this.cancelCameraTween();
    const endZoom = Math.min(this.camera.maxZoom, Math.max(this.camera.minZoom, targetZoom));
    const { worldW, worldH } = this.getVisibleWorldDims(endZoom);
    const maxPanX = Math.max(0, this.worldSize - worldW);
    const maxPanY = Math.max(0, this.worldSize - worldH);
    const endPanX = Math.min(maxPanX, Math.max(0, (gx + 0.5) * this.tileSize - worldW / 2));
    const endPanY = Math.min(maxPanY, Math.max(0, (gy + 0.5) * this.tileSize - worldH / 2));

    this.cameraTween = {
      startTs: performance.now(),
      durationMs,
      curve: 'easeOut',
      fromZoom: this.camera.zoom,
      toZoom: endZoom,
      fromPanX: this.camera.panX,
      toPanX: endPanX,
      fromPanY: this.camera.panY,
      toPanY: endPanY,
      resolve: null,
      resolved: true,
      fallbackTimer: null
    };
  }

  updateCameraTween(now) {
    if (!this.cameraTween) return false;
    const tw = this.cameraTween;
    const elapsed = Math.max(0, now - tw.startTs);
    const rawT = Math.min(1, elapsed / tw.durationMs);
    const ease =
      tw.curve === 'organic'
        ? 0.5 - 0.5 * Math.cos(Math.PI * rawT) // Harmonic ease-in-out S-curve (organic acceleration & cushion)
        : 1 - Math.pow(1 - rawT, 3); // Cubic ease-out
    this.camera.zoom = tw.fromZoom + (tw.toZoom - tw.fromZoom) * ease;
    this.camera.panX = tw.fromPanX + (tw.toPanX - tw.fromPanX) * ease;
    this.camera.panY = tw.fromPanY + (tw.toPanY - tw.fromPanY) * ease;
    this.clampCamera();
    if (tw.resolve && !tw.resolved && elapsed >= (tw.resolveAfterMs ?? tw.durationMs)) {
      tw.resolved = true;
      tw.resolve(true);
    }
    if (rawT >= 1) {
      if (tw.fallbackTimer) clearTimeout(tw.fallbackTimer);
      if (tw.resolve && !tw.resolved) {
        tw.resolved = true;
        tw.resolve(true);
      }
      this.cameraTween = null;
    }
    return true;
  }

  /**
   * Zooms smoothly around a normalized viewport anchor [0..1, 0..1] (e.g. pinch midpoint or cursor).
   */
  zoomAtNormalized(newZoom, normX = 0.5, normY = 0.5) {
    this.cancelCameraTween();
    const clampedZoom = Math.min(this.camera.maxZoom, Math.max(this.camera.minZoom, newZoom));
    const oldDims = this.getVisibleWorldDims(this.camera.zoom);
    const worldAnchorX = this.camera.panX + normX * oldDims.worldW;
    const worldAnchorY = this.camera.panY + normY * oldDims.worldH;

    this.camera.zoom = clampedZoom;
    const newDims = this.getVisibleWorldDims(clampedZoom);
    this.camera.panX = worldAnchorX - normX * newDims.worldW;
    this.camera.panY = worldAnchorY - normY * newDims.worldH;
    this.clampCamera();
  }

  panByCssPixels(deltaCssX, deltaCssY) {
    this.cancelCameraTween();
    const { worldW, worldH, cssWidth, cssHeight } = this.getVisibleWorldDims();
    if (cssWidth <= 0 || cssHeight <= 0) return;
    this.camera.panX -= deltaCssX * (worldW / cssWidth);
    this.camera.panY -= deltaCssY * (worldH / cssHeight);
    this.clampCamera();
  }

  clientToGrid(clientX, clientY, gridCells) {
    const rect = this.canvas.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return { x: 0, y: 0 };
    const nx = (clientX - rect.left) / rect.width;
    const ny = (clientY - rect.top) / rect.height;
    const { worldW, worldH } = this.getVisibleWorldDims();
    const wx = this.camera.panX + nx * worldW;
    const wy = this.camera.panY + ny * worldH;
    return {
      x: Math.min(gridCells - 1, Math.max(0, Math.floor(wx / this.tileSize))),
      y: Math.min(gridCells - 1, Math.max(0, Math.floor(wy / this.tileSize)))
    };
  }

  /**
   * Converts a grid square center (gx + 0.5, gy + 0.5) to CSS pixel coordinates relative to #battleCanvas.
   */
  gridToCanvasCss(gx, gy) {
    const { worldW, worldH, pxPerWorld, cssWidth, cssHeight } = this.getVisibleWorldDims();
    const wx = (gx + 0.5) * this.tileSize;
    const wy = (gy + 0.5) * this.tileSize;
    return {
      x: ((wx - this.camera.panX) / worldW) * cssWidth,
      y: ((wy - this.camera.panY) / worldH) * cssHeight,
      tileCss: this.tileSize * pxPerWorld,
      canvasWidth: cssWidth,
      canvasHeight: cssHeight
    };
  }

  /**
   * Maps a wall's 4-neighbor bitmask (1=N, 2=E, 4=S, 8=W) to an upright 2.5D perspective sprite
   * and optional horizontal mirror (`flipX`), NEVER rotating front-facing stone masonry 90° or 180°.
   */
  getWallSpriteTransform(state, b) {
    const realMask = getWallConnectionMask(state, b.x, b.y, b.team);
    const ovMask = WALL_SHAPES[b.shapeIndex || 0].mask;
    const mask = ovMask !== null ? ovMask : realMask;
    const continuesSouth = (realMask & 4) !== 0 && (mask & 4) !== 0;

    switch (mask) {
      case 1:
      case 4:
      case 5:
        return { key: continuesSouth ? 'wall_vertical_cont' : 'wall_vertical', flipX: false };
      case 2:
      case 8:
      case 10:
      case 0:
        return { key: 'wall_straight', flipX: false };
      case 6:  // E + S (top-left corner)
        return { key: 'wall_corner', flipX: false };
      case 12: // W + S (top-right corner — horizontal mirror of E + S)
        return { key: 'wall_corner', flipX: true };
      case 3:  // N + E (bottom-left corner)
        return { key: 'wall_corner_ne', flipX: false };
      case 9:  // N + W (bottom-right corner — horizontal mirror of N + E)
        return { key: 'wall_corner_ne', flipX: true };
      case 14: // W + E + S (T-junction branching South)
        return { key: 'wall_t', flipX: false };
      case 11: // W + E + N (T-junction branching North)
        return { key: 'wall_t_north', flipX: false };
      case 7:  // N + S + E (T-junction branching East)
        return { key: 'wall_t_east', flipX: false };
      case 13: // N + S + W (T-junction branching West — horizontal mirror of N + S + E)
        return { key: 'wall_t_east', flipX: true };
      case 15: // N + E + S + W (4-way cross)
        return { key: 'wall_cross', flipX: false };
      default:
        return { key: 'wall_straight', flipX: false };
    }
  }

  /**
   * Computes smooth [0..1] gate open progress: opens automatically when any unit stands on the Gate
   * OR walks within 0.92 tiles of the Gate during movement, and swings shut once vacated.
   */
  updateAndGetGateOpenProgress(state, gate, dtSec) {
    let shouldOpen = false;
    for (const u of state.units) {
      if (u.team !== gate.team && !(u.x === gate.x && u.y === gate.y)) continue;
      const utf = this.vfx.getEntityTransform(u.id, false);
      const ux = utf ? utf.overrideX : u.x;
      const uy = utf ? utf.overrideY : u.y;
      if (Math.hypot(ux - gate.x, uy - gate.y) < 0.92) {
        shouldOpen = true;
        break;
      }
    }

    const prev = this.gateAnim[gate.id];
    if (prev === undefined) {
      const initVal = shouldOpen ? 1 : 0;
      this.gateAnim[gate.id] = initVal;
      return initVal;
    }

    const speed = shouldOpen ? 6.8 : 4.4;
    const next = shouldOpen
      ? Math.min(1, prev + dtSec * speed)
      : Math.max(0, prev - dtSec * speed);
    this.gateAnim[gate.id] = next;
    return next;
  }

  /**
   * Draws an upright 2.5D horizontal or vertical Gate centered at local (0, 0) with procedural double-door swing.
   */
  drawAnimatedGate(ctx, T, openProgress, orient = 'horizontal') {
    const isVert = orient === 'vertical';
    const closedImg = isVert ? this.images.wall_gate_v_closed : this.images.wall_gate_closed;
    const openImg = isVert ? this.images.wall_gate_v_open : this.images.wall_gate_open;
    const hasClosed = Boolean(closedImg && closedImg.complete && closedImg.naturalWidth > 0);
    const hasOpen = Boolean(openImg && openImg.complete && openImg.naturalWidth > 0);

    if (!hasClosed && !hasOpen) {
      ctx.fillStyle = '#78350f';
      ctx.fillRect(-T / 2 + 8, -T / 2 + 16, T - 16, T - 32);
      return;
    }

    if (openProgress <= 0.02 && hasClosed) {
      ctx.drawImage(closedImg, -T / 2, -T / 2, T, T);
      return;
    }
    if (openProgress >= 0.98 && hasOpen) {
      ctx.drawImage(openImg, -T / 2, -T / 2, T, T);
      return;
    }

    if (hasOpen) {
      ctx.drawImage(openImg, -T / 2, -T / 2, T, T);
    }
    if (hasClosed) {
      const sw = closedImg.naturalWidth;
      const sh = closedImg.naturalHeight;
      if (isVert) {
        // Vertical 2.5D gate: fold North & South oak door leaves toward the two upright gatehouse towers
        const leafFrac = 0.095;
        const foldH = leafFrac * T * (1 - openProgress);
        if (foldH > 0.5) {
          ctx.save();
          ctx.globalAlpha *= 1 - openProgress * 0.35;
          ctx.drawImage(
            closedImg,
            0,
            0.405 * sh,
            sw,
            leafFrac * sh,
            -T / 2,
            -T / 2 + 0.405 * T,
            T,
            foldH
          );
          ctx.drawImage(
            closedImg,
            0,
            0.5 * sh,
            sw,
            leafFrac * sh,
            -T / 2,
            -T / 2 + 0.595 * T - foldH,
            T,
            foldH
          );
          ctx.restore();
        }
      } else {
        // Horizontal 2.5D gate: fold left & right oak door leaves inward toward the archway jambs (0.435 & 0.565)
        const leafFrac = 0.065;
        const foldW = leafFrac * T * (1 - openProgress);
        if (foldW > 0.5) {
          ctx.save();
          ctx.globalAlpha *= 1 - openProgress * 0.35;
          ctx.drawImage(
            closedImg,
            0.435 * sw,
            0,
            leafFrac * sw,
            sh,
            -T / 2 + 0.435 * T,
            -T / 2,
            foldW,
            T
          );
          ctx.drawImage(
            closedImg,
            0.5 * sw,
            0,
            leafFrac * sw,
            sh,
            -T / 2 + 0.565 * T - foldW,
            -T / 2,
            foldW,
            T
          );
          ctx.restore();
        }
      }
    }
  }

  render(state, uiState) {
    const ctx = this.ctx;
    if (!ctx) return;
    const nowTs = performance.now();
    const dtSec = Math.min(0.08, Math.max(0.001, (nowTs - this.lastRenderTs) / 1000));
    this.lastRenderTs = nowTs;

    const T = this.tileSize;
    const N = state.size;
    this.syncWorldSize(N);

    // Match physical Retina device pixels across the exact rectangular playable map viewport
    const { worldW, worldH, cssWidth, cssHeight } = this.getVisibleWorldDims();
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const maxPhys = Math.max(cssWidth, cssHeight) * dpr;
    const capRatio = maxPhys > 1920 ? 1920 / maxPhys : 1;
    const targetW = Math.max(64, Math.round(cssWidth * dpr * capRatio));
    const targetH = Math.max(64, Math.round(cssHeight * dpr * capRatio));
    if (this.canvas.width !== targetW || this.canvas.height !== targetH) {
      this.canvas.width = targetW;
      this.canvas.height = targetH;
    }

    const scaleX = this.canvas.width / worldW;
    const scaleY = this.canvas.height / worldH;

    // Frustum culling bounds in tile indices
    const minTileX = Math.max(0, Math.floor(this.camera.panX / T) - 1);
    const maxTileX = Math.min(N - 1, Math.ceil((this.camera.panX + worldW) / T) + 1);
    const minTileY = Math.max(0, Math.floor(this.camera.panY / T) - 1);
    const maxTileY = Math.min(N - 1, Math.ceil((this.camera.panY + worldH) / T) + 1);

    ctx.save();
    ctx.fillStyle = '#78b833';
    ctx.fillRect(0, 0, this.canvas.width, this.canvas.height);

    // Apply Rectangular Camera Viewport Transform (world -> physical canvas pixels)
    ctx.scale(scaleX, scaleY);
    ctx.translate(-this.camera.panX, -this.camera.panY);

    if (this.vfx.screenShake > 0) {
      const sx = (Math.random() - 0.5) * this.vfx.screenShake * 1.4;
      const sy = (Math.random() - 0.5) * this.vfx.screenShake * 1.4;
      ctx.translate(sx, sy);
    }

    const { visibleTiles, visibleUnits } = computeVisibility(state, 1);
    const activeCr = this.vfx.activeCombat?.result;
    if (activeCr && (activeCr.defenderTeam === 1 || activeCr.attackerTeam === 1)) {
      visibleTiles.add(`${activeCr.targetX},${activeCr.targetY}`);
      visibleTiles.add(`${activeCr.fromX},${activeCr.fromY}`);
      if (!activeCr.isTower && activeCr.attackerId) visibleUnits.add(activeCr.attackerId);
      if (!activeCr.isBuilding && activeCr.defenderId) visibleUnits.add(activeCr.defenderId);
    }

    // LAYER 1: Tiled Terrain Squares (frustum-culled with 3-variant Prairie, Forest & Water diversity)
    const mapSeed = state.matchConfig?.seed || 1;
    for (let y = minTileY; y <= maxTileY; y++) {
      for (let x = minTileX; x <= maxTileX; x++) {
        const bx = x * T, by = y * T;
        const tId = state.grid[y][x];
        const tDef = TERRAIN_TYPES[tId];
        let img = this.images[`terrain_${tId}`];
        if (tDef && Array.isArray(tDef.sprites) && tDef.sprites.length > 1) {
          const vIdx = getTerrainVariantIndex(mapSeed, x, y, tDef.sprites.length, state.tileVariants);
          img = this.images[`terrain_${tId}_${vIdx}`] || img;
        }
        if (img && img.complete && img.naturalWidth > 0) {
          ctx.drawImage(img, bx, by, T, T);
        } else {
          ctx.fillStyle = FALLBACK_TERRAIN_COLORS[tId] || '#84cc16';
          ctx.fillRect(bx, by, T, T);
        }

        if (tId === 'water') {
          ctx.fillStyle = 'rgba(232, 206, 130, 0.85)';
          if (x > 0 && state.grid[y][x - 1] !== 'water') ctx.fillRect(bx, by, 4, T);
          if (x < N - 1 && state.grid[y][x + 1] !== 'water') ctx.fillRect(bx + T - 4, by, 4, T);
          if (y > 0 && state.grid[y - 1][x] !== 'water') ctx.fillRect(bx, by, T, 4);
          if (y < N - 1 && state.grid[y + 1][x] !== 'water') ctx.fillRect(bx, by + T - 4, T, 4);
        }

        if (this.showGrid) {
          ctx.strokeStyle = 'rgba(15, 23, 42, 0.16)';
          ctx.lineWidth = 1;
          ctx.strokeRect(bx, by, T, T);
        }
      }
    }

    // LAYER 2: Ground Tactical Overlays
    if (uiState.wallBuildMode) {
      if (uiState.wallValidTiles) {
        for (const key of uiState.wallValidTiles) {
          const [wx, wy] = key.split(',').map(Number);
          if (wx < minTileX || wx > maxTileX || wy < minTileY || wy > maxTileY) continue;
          ctx.fillStyle = 'rgba(34, 197, 94, 0.25)';
          ctx.fillRect(wx * T + 2, wy * T + 2, T - 4, T - 4);
          ctx.strokeStyle = 'rgba(187, 247, 208, 0.88)';
          ctx.lineWidth = 2;
          ctx.strokeRect(wx * T + 3, wy * T + 3, T - 6, T - 6);
        }
      }
      if (Array.isArray(uiState.wallBlueprintTiles) && uiState.wallBlueprintTiles.length > 0) {
        const wallPreviewImg = this.images.wall_straight;
        uiState.wallBlueprintTiles.forEach((bp, idx) => {
          if (bp.x < minTileX || bp.x > maxTileX || bp.y < minTileY || bp.y > maxTileY) return;
          const bx = bp.x * T;
          const by = bp.y * T;
          const isRoot = idx === 0;
          ctx.save();
          ctx.fillStyle = isRoot ? 'rgba(56, 189, 248, 0.38)' : 'rgba(56, 189, 248, 0.3)';
          ctx.fillRect(bx + 2, by + 2, T - 4, T - 4);
          if (wallPreviewImg && wallPreviewImg.complete && wallPreviewImg.naturalWidth > 0) {
            ctx.globalAlpha = 0.62;
            ctx.drawImage(wallPreviewImg, bx + 4, by + 4, T - 8, T - 8);
            ctx.globalAlpha = 1;
          }
          ctx.setLineDash(isRoot ? [] : [5, 3]);
          ctx.strokeStyle = isRoot ? '#fde047' : '#38bdf8';
          ctx.lineWidth = isRoot ? 2.8 : 2.5;
          ctx.strokeRect(bx + 3, by + 3, T - 6, T - 6);
          ctx.setLineDash([]);
          drawRoundedBox(ctx, bx + T - 19, by + 3, 16, 15, 4);
          ctx.fillStyle = 'rgba(15, 23, 42, 0.92)';
          ctx.fill();
          ctx.strokeStyle = isRoot ? '#fde047' : '#7dd3fc';
          ctx.lineWidth = 1.4;
          ctx.stroke();
          ctx.fillStyle = isRoot ? '#fef08a' : '#e0f2fe';
          ctx.font = '900 9.5px system-ui, -apple-system, sans-serif';
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.fillText(String(idx + 1), bx + T - 11, by + 11);
          ctx.restore();
        });
      }
      // Live translucent Villager step-back preview (DEC-043)
      if (uiState.wallBuilderUnitId && uiState.wallStepBackPreview) {
        const bUnit = state.units.find(u => u.id === uiState.wallBuilderUnitId);
        const sb = uiState.wallStepBackPreview;
        if (bUnit && sb.x >= minTileX && sb.x <= maxTileX && sb.y >= minTileY && sb.y <= maxTileY) {
          const sx = sb.x * T;
          const sy = sb.y * T;
          const { key: uKey } = this.resolveUnitSpriteKey(state, bUnit);
          const vImg = this.images[uKey];
          ctx.save();
          ctx.fillStyle = 'rgba(250, 204, 21, 0.22)';
          ctx.fillRect(sx + 2, sy + 2, T - 4, T - 4);
          ctx.setLineDash([4, 3]);
          ctx.strokeStyle = '#fde047';
          ctx.lineWidth = 2.4;
          drawRoundedBox(ctx, sx + 3, sy + 3, T - 6, T - 6, 7);
          ctx.stroke();
          ctx.setLineDash([]);
          if (vImg && vImg.complete && vImg.naturalWidth > 0) {
            ctx.globalAlpha = 0.62;
            ctx.drawImage(vImg, sx + T * 0.04, sy + T * 0.02, T * 0.92, T * 0.92);
            ctx.globalAlpha = 1;
          }
          drawRoundedBox(ctx, sx + T - 19, sy + 3, 16, 15, 4);
          ctx.fillStyle = 'rgba(15, 23, 42, 0.9)';
          ctx.fill();
          ctx.strokeStyle = '#fde047';
          ctx.lineWidth = 1.3;
          ctx.stroke();
          ctx.font = '10px system-ui, -apple-system, sans-serif';
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.fillText('👷', sx + T - 11, sy + 11);
          ctx.restore();
        }
      }
    } else if (uiState.wagonDropTiles && uiState.wagonDropTiles.length > 0) {
      for (const t of uiState.wagonDropTiles) {
        ctx.fillStyle = 'rgba(250, 204, 21, 0.28)';
        ctx.fillRect(t.x * T + 2, t.y * T + 2, T - 4, T - 4);
        ctx.strokeStyle = '#fde047';
        ctx.lineWidth = 2.5;
        ctx.strokeRect(t.x * T + 3, t.y * T + 3, T - 6, T - 6);
      }
    } else if (uiState.regimentMode && uiState.regimentReachable && uiState.regimentReachable.validRallyTiles) {
      // DEC-039: Regiment Rally Squares (Blue) + Live Elastic Formation Landing Footprint (Gold)
      for (const key of uiState.regimentReachable.validRallyTiles) {
        const [rx, ry] = key.split(',').map(Number);
        if (rx < minTileX || rx > maxTileX || ry < minTileY || ry > maxTileY) continue;
        ctx.fillStyle = 'rgba(56, 189, 248, 0.23)';
        ctx.fillRect(rx * T + 2, ry * T + 2, T - 4, T - 4);
        ctx.strokeStyle = 'rgba(186, 230, 253, 0.88)';
        ctx.lineWidth = 1.9;
        ctx.strokeRect(rx * T + 3, ry * T + 3, T - 6, T - 6);
      }

      const previewPlan =
        uiState.pendingRegimentMarch ||
        (uiState.hoverTile &&
        uiState.regimentReachable.plans.get(`${uiState.hoverTile.x},${uiState.hoverTile.y}`)) ||
        null;
      if (previewPlan && Array.isArray(previewPlan.moves)) {
        const orderIndex = new Map((uiState.regimentUnitIds || []).map((id, i) => [id, i + 1]));
        for (const m of previewPlan.moves) {
          const lx = m.toX * T;
          const ly = m.toY * T;
          const isLeader = m.unitId === previewPlan.anchorId;
          ctx.fillStyle = isLeader ? 'rgba(250, 204, 21, 0.40)' : 'rgba(250, 204, 21, 0.28)';
          ctx.fillRect(lx + 2, ly + 2, T - 4, T - 4);
          ctx.strokeStyle = isLeader ? '#fde047' : '#fbbf24';
          ctx.lineWidth = isLeader ? 3.1 : 2.4;
          ctx.strokeRect(lx + 3, ly + 3, T - 6, T - 6);

          // Numbered slot pin showing exact landing tile for each regiment member
          const slotNum = orderIndex.get(m.unitId) || 1;
          drawRoundedBox(ctx, lx + T - 19, ly + 3, 16, 15, 4);
          ctx.fillStyle = 'rgba(15, 23, 42, 0.92)';
          ctx.fill();
          ctx.strokeStyle = '#fde047';
          ctx.lineWidth = 1.4;
          ctx.stroke();
          ctx.fillStyle = '#fef08a';
          ctx.font = '900 9.5px system-ui, -apple-system, sans-serif';
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.fillText(String(slotNum), lx + T - 11, ly + 11);
        }
      }
    } else if (!uiState.standingRangePreview && uiState.reachable && uiState.reachable.stoppable) {
      for (const key of uiState.reachable.stoppable) {
        const [rx, ry] = key.split(',').map(Number);
        if (rx < minTileX || rx > maxTileX || ry < minTileY || ry > maxTileY) continue;
        if (uiState.selectedTile && rx === uiState.selectedTile.x && ry === uiState.selectedTile.y) continue;
        const isPendingDest = uiState.pendingMove && uiState.pendingMove.toX === rx && uiState.pendingMove.toY === ry;
        const isMergeDest = Boolean(uiState.reachable.mergeable && uiState.reachable.mergeable.has(key));
        ctx.fillStyle = isPendingDest
          ? 'rgba(250, 204, 21, 0.38)'
          : isMergeDest
          ? 'rgba(34, 197, 94, 0.30)'
          : 'rgba(56, 189, 248, 0.25)';
        ctx.fillRect(rx * T + 2, ry * T + 2, T - 4, T - 4);
        ctx.strokeStyle = isPendingDest
          ? '#fde047'
          : isMergeDest
          ? '#4ade80'
          : 'rgba(186, 230, 253, 0.9)';
        ctx.lineWidth = isPendingDest ? 3 : isMergeDest ? 2.6 : 2;
        ctx.strokeRect(rx * T + 3, ry * T + 3, T - 6, T - 6);

        if (isMergeDest) {
          drawRoundedBox(ctx, rx * T + T - 26, ry * T + 3, 23, 13, 3);
          ctx.fillStyle = 'rgba(20, 83, 45, 0.92)';
          ctx.fill();
          ctx.strokeStyle = '#86efac';
          ctx.lineWidth = 1.2;
          ctx.stroke();
          ctx.fillStyle = '#dcfce7';
          ctx.font = '900 8.5px system-ui, -apple-system, sans-serif';
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.fillText('+HP', rx * T + T - 14.5, ry * T + 10);
        }
      }
    }

    // LAYER 3: Buildings, Upright 2.5D Connected Walls & Animated Gates (top-to-bottom Y-sorted)
    const dyingGhosts = this.vfx.getDyingGhosts();
    const playbackGhosts = this.vfx.getPlaybackGhosts();
    const seenBuildingIds = new Set(state.buildings.map(b => b.id));
    const buildingsToDraw = [...state.buildings];
    for (const g of [...dyingGhosts, ...playbackGhosts]) {
      if (g.isBuilding && !seenBuildingIds.has(g.id)) {
        seenBuildingIds.add(g.id);
        buildingsToDraw.push(g);
      }
    }
    buildingsToDraw.sort((a, b) => a.y - b.y || a.x - b.x);

    for (const b of buildingsToDraw) {
      if (b.x < minTileX - 1 || b.x > maxTileX + 1 || b.y < minTileY - 1 || b.y > maxTileY + 1) continue;
      const tf = this.vfx.getEntityTransform(b.id, true);
      const gx = tf && tf.overrideX !== undefined ? tf.overrideX : b.x;
      const gy = tf && tf.overrideY !== undefined ? tf.overrideY : b.y;
      const bx = gx * T, by = gy * T;
      const fac = FACTIONS[b.faction];

      ctx.save();
      if (tf) ctx.globalAlpha = tf.alpha;

      if (b.type === 'wall') {
        if (b.underConstruction) {
          const scaffImg = this.images.under_construction;
          ctx.save();
          ctx.fillStyle = 'rgba(245, 158, 11, 0.20)';
          ctx.fillRect(bx + 3, by + 3, T - 6, T - 6);
          ctx.setLineDash([4, 3]);
          ctx.strokeStyle = '#f59e0b';
          ctx.lineWidth = 2;
          ctx.strokeRect(bx + 3.5, by + 3.5, T - 7, T - 7);
          ctx.setLineDash([]);
          if (scaffImg && scaffImg.complete && scaffImg.naturalWidth > 0) {
            ctx.translate(bx + T / 2, by + T / 2 - 2);
            if (tf && tf.scale !== 1) ctx.scale(tf.scale, tf.scale);
            ctx.drawImage(scaffImg, -T * 0.46, -T * 0.46, T * 0.92, T * 0.92);
          }
          ctx.restore();

          // Days remaining badge for multi-day wall blueprints
          const tLeft = Math.max(1, b.turnsLeft || 1);
          drawRoundedBox(ctx, bx + T - 22, by + 3, 19, 14, 3);
          ctx.fillStyle = 'rgba(15, 23, 42, 0.92)';
          ctx.fill();
          ctx.strokeStyle = '#fbbf24';
          ctx.lineWidth = 1.2;
          ctx.stroke();
          ctx.fillStyle = '#fef08a';
          ctx.font = '800 9px system-ui, -apple-system, sans-serif';
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.fillText(`${tLeft}d`, bx + T - 12.5, by + 10.5);
        } else {
          const { key: wKey, flipX } = this.getWallSpriteTransform(state, b);
          const wImg = this.images[wKey];
          if (wImg && wImg.complete && wImg.naturalWidth > 0) {
            ctx.save();
            ctx.translate(bx + T / 2, by + T / 2);
            if (flipX) ctx.scale(-1, 1);
            if (tf && tf.scale !== 1) ctx.scale(tf.scale, tf.scale);
            ctx.drawImage(wImg, -T / 2, -T / 2, T, T);
            ctx.restore();
          } else {
            ctx.fillStyle = '#94a3b8';
            ctx.fillRect(bx + 8, by + 8, T - 16, T - 16);
          }
        }

        ctx.fillStyle = b.team === 1 ? fac.color : '#ef4444';
        ctx.strokeStyle = '#0f172a';
        ctx.lineWidth = 1.6;
        ctx.beginPath();
        ctx.arc(bx + T / 2, by + T * 0.52, 4.0, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
      } else if (b.type === 'gate') {
        const orient = getGateOrientation(state, b);
        const openProg = tf ? 0 : this.updateAndGetGateOpenProgress(state, b, dtSec);

        ctx.save();
        ctx.translate(bx + T / 2, by + T / 2);
        if (tf && tf.scale !== 1) ctx.scale(tf.scale, tf.scale);
        this.drawAnimatedGate(ctx, T, openProg, orient);

        // Place ownership emblem on the flanking gatehouse tower so the doorway stays clear
        ctx.fillStyle = b.team === 1 ? fac.color : '#ef4444';
        ctx.strokeStyle = '#0f172a';
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        if (orient === 'vertical') {
          ctx.arc(0, -T * 0.21, 3.8, 0, Math.PI * 2);
        } else {
          ctx.arc(-T * 0.19, -T * 0.05, 3.8, 0, Math.PI * 2);
        }
        ctx.fill();
        ctx.stroke();
        ctx.restore();
      } else {
        const houseVar = b.variant === 2 ? 2 : 1;
        const bKey = b.underConstruction
          ? 'under_construction'
          : b.type === 'sheep_pasture'
          ? 'bldg_sheep_pasture'
          : b.type === 'house'
          ? `bldg_${b.faction}_house_${houseVar}`
          : `bldg_${b.faction}_${b.type}`;
        const rawImg = this.images[bKey];
        const bCanAct = BUILDING_TYPES[b.type].spawns.length > 0 || b.type === 'tower';
        const bExhausted = bCanAct && b.team === 1 && state.activeTeam === 1 && b.acted && !b.underConstruction && !tf;
        const bImg = bExhausted ? this.getGrayscaleSprite(bKey, rawImg) : rawImg;

        if (bImg && (bImg instanceof HTMLCanvasElement || (bImg.complete && bImg.naturalWidth > 0))) {
          ctx.save();
          ctx.translate(bx + T / 2, by + T / 2 - 4);
          if (tf && tf.scale !== 1) ctx.scale(tf.scale, tf.scale);
          if (bExhausted) ctx.globalAlpha = 0.82;
          ctx.drawImage(bImg, -T * 0.54, -T * 0.54, T * 1.08, T * 1.08);
          ctx.restore();
        } else {
          ctx.fillStyle = b.type === 'sheep_pasture' ? '#5c4024' : (b.team === 1 ? fac.color : '#dc2626');
          ctx.strokeStyle = b.type === 'grand_academy' ? '#fcd34d' : '#0f172a';
          ctx.lineWidth = b.type === 'grand_academy' ? 2.5 : 1.8;
          drawRoundedBox(ctx, bx + 8, by + 8, T - 16, T - 16, 8);
          ctx.fill();
          ctx.stroke();
          ctx.font = '22px system-ui, sans-serif';
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          const fallbackGlyph =
            b.type === 'grand_academy' ? '🏛️' : b.type === 'sheep_pasture' ? '🐑' : BUILDING_TYPES[b.type].name[0];
          ctx.fillStyle = '#fef9c3';
          ctx.fillText(fallbackGlyph, bx + T / 2, by + T / 2 + 1);
        }

        ctx.fillStyle = bExhausted ? '#64748b' : (b.team === 1 ? fac.color : '#ef4444');
        ctx.strokeStyle = '#0f172a';
        ctx.lineWidth = 1.8;
        drawRoundedBox(ctx, bx + 4, by + 4, 10, 10, 2);
        ctx.fill();
        ctx.stroke();

        // Live Sheep Pasture Meat stock pill (top-right) so players can rotate Villagers easily
        if (b.type === 'sheep_pasture' && !b.underConstruction) {
          const mStock = b.meatCharges || 0;
          ctx.fillStyle = mStock >= 8 ? 'rgba(20, 83, 45, 0.94)' : 'rgba(15, 23, 42, 0.9)';
          drawRoundedBox(ctx, bx + T - 26, by + 3, 23, 15, 4);
          ctx.fill();
          ctx.strokeStyle = mStock >= 8 ? '#4ade80' : '#fbbf24';
          ctx.lineWidth = 1.3;
          ctx.stroke();
          ctx.fillStyle = mStock >= 8 ? '#bbf7d0' : '#fde68a';
          ctx.font = '800 9px system-ui, sans-serif';
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.fillText(`🐑${mStock}`, bx + T - 14.5, by + 10.5);
        }

        // Grand Academy Scrolls-ready / Researching mini-badge (top-right)
        if (b.type === 'grand_academy' && b.team === 1 && !b.underConstruction) {
          const acSt = getGrandAcademyStatus(state, 1);
          if (acSt.active) {
            ctx.fillStyle = 'rgba(12, 74, 110, 0.94)';
            drawRoundedBox(ctx, bx + T - 26, by + 3, 23, 15, 4);
            ctx.fill();
            ctx.strokeStyle = '#38bdf8';
            ctx.lineWidth = 1.4;
            ctx.stroke();
            ctx.fillStyle = '#bae6fd';
            ctx.font = '800 9px system-ui, sans-serif';
            ctx.textAlign = 'center';
            ctx.textBaseline = 'middle';
            ctx.fillText(`${acSt.active.daysLeft}d`, bx + T - 14.5, by + 10.5);
          } else if (acSt.scrolls > 0) {
            ctx.fillStyle = 'rgba(120, 53, 15, 0.95)';
            drawRoundedBox(ctx, bx + T - 26, by + 3, 23, 15, 4);
            ctx.fill();
            ctx.strokeStyle = '#fcd34d';
            ctx.lineWidth = 1.4;
            ctx.stroke();
            ctx.fillStyle = '#fef08a';
            ctx.font = '800 9px system-ui, sans-serif';
            ctx.textAlign = 'center';
            ctx.textBaseline = 'middle';
            ctx.fillText(`📜${acSt.scrolls}`, bx + T - 14.5, by + 10.5);
          }
        }
      }

      if (tf && tf.flash > 0) {
        ctx.fillStyle = `rgba(255, 255, 255, ${tf.flash * 0.65})`;
        ctx.fillRect(bx + 4, by + 4, T - 8, T - 8);
      }

      const curHp = tf && tf.overrideHp !== undefined ? tf.overrideHp : b.hp;
      const maxHp = b.maxHp || getEffectiveBuildingStats(state, b.team, b.type)?.hp || BUILDING_TYPES[b.type].hp;
      if ((curHp < maxHp || b.underConstruction || b.underRepair) && curHp > 0) {
        const barW = T - 12;
        const pct = Math.max(0, Math.min(1, curHp / maxHp));
        ctx.fillStyle = 'rgba(15, 23, 42, 0.88)';
        ctx.fillRect(bx + 6, by + T - 9, barW, 6);
        ctx.fillStyle = b.underConstruction || b.underRepair ? '#38bdf8' : (b.team === 1 ? '#22c55e' : '#ef4444');
        ctx.fillRect(bx + 7, by + T - 8, (barW - 2) * pct, 4);
      }
      ctx.restore();
    }

    // LAYER 4: Attack Target Reticles
    let drewPendingAtkReticle = false;
    if (uiState.attackTargets && uiState.attackTargets.length > 0) {
      for (const t of uiState.attackTargets) {
        const bx = t.x * T, by = t.y * T;
        const isPendingAtk =
          uiState.pendingAttack &&
          uiState.pendingAttack.targetX === t.x &&
          uiState.pendingAttack.targetY === t.y;
        if (isPendingAtk) drewPendingAtkReticle = true;
        ctx.fillStyle = isPendingAtk ? 'rgba(250, 204, 21, 0.36)' : 'rgba(239, 68, 68, 0.28)';
        ctx.fillRect(bx + 2, by + 2, T - 4, T - 4);
        ctx.strokeStyle = isPendingAtk ? '#fde047' : '#ef4444';
        ctx.lineWidth = isPendingAtk ? 3.2 : 2.5;
        ctx.strokeRect(bx + 3, by + 3, T - 6, T - 6);
      }
    }
    // DEC-036: Highlight remote target of a staged One-Tap Move & Attack
    if (uiState.pendingAttack && !drewPendingAtkReticle) {
      const bx = uiState.pendingAttack.targetX * T;
      const by = uiState.pendingAttack.targetY * T;
      ctx.fillStyle = 'rgba(239, 68, 68, 0.34)';
      ctx.fillRect(bx + 2, by + 2, T - 4, T - 4);
      ctx.strokeStyle = '#ef4444';
      ctx.lineWidth = 3.2;
      ctx.strokeRect(bx + 2.5, by + 2.5, T - 5, T - 5);
      ctx.strokeStyle = '#fde047';
      ctx.lineWidth = 1.8;
      ctx.strokeRect(bx + 5.5, by + 5.5, T - 11, T - 11);
    }

    // LAYER 5: Orthogonal Red Movement Path Arrow (locked Pending Move, Regiment March, Move & Attack, OR hover preview)
    if (uiState.regimentMode) {
      const previewPlan =
        uiState.pendingRegimentMarch ||
        (uiState.hoverTile &&
          uiState.regimentReachable?.plans?.get(`${uiState.hoverTile.x},${uiState.hoverTile.y}`)) ||
        null;
      if (previewPlan && Array.isArray(previewPlan.moves)) {
        for (const m of previewPlan.moves) {
          if (m.path && m.path.length >= 2) {
            this.drawPathArrow(ctx, m.path);
          }
        }
      }
    } else if (uiState.pendingMove && uiState.pendingMove.path && uiState.pendingMove.path.length >= 2) {
      this.drawPathArrow(ctx, uiState.pendingMove.path);
    } else if (uiState.pendingAttack && uiState.pendingAttack.path && uiState.pendingAttack.path.length >= 2) {
      this.drawPathArrow(ctx, uiState.pendingAttack.path);
    } else if (
      !uiState.standingRangePreview &&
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

    // LAYER 6: Units (with high-contrast desaturated grayscale exhausted state + Bronze/Iron tier visuals + work badge!)
    const activeCombat = this.vfx.activeCombat;
    const activeMove = this.vfx.activeMove;
    const activeMultiMoveIds = new Set((this.vfx.activeMultiMoves || []).map(m => m.unitId));
    const unitsToDraw = [];
    const seenUnitIds = new Set();
    for (const u of state.units) {
      if (this.vfx.isHiddenDuringPlayback(u.id)) continue;
      if (uiState.wallBuildMode && uiState.wallBuilderUnitId === u.id) continue;
      const held = this.vfx.getPlaybackPosition(u.id);
      const showUnit =
        u.team === 1 ||
        visibleUnits.has(u.id) ||
        (activeMove && activeMove.unitId === u.id) ||
        activeMultiMoveIds.has(u.id) ||
        (held && visibleTiles.has(`${Math.round(held.x)},${Math.round(held.y)}`));
      if (showUnit) {
        seenUnitIds.add(u.id);
        unitsToDraw.push(u);
      }
    }
    for (const g of [...dyingGhosts, ...playbackGhosts]) {
      if (g.isBuilding || seenUnitIds.has(g.id)) continue;
      const held = this.vfx.getPlaybackPosition(g.id);
      const gxCheck = held ? Math.round(held.x) : g.x;
      const gyCheck = held ? Math.round(held.y) : g.y;
      if (
        g.team === 1 ||
        visibleTiles.has(`${gxCheck},${gyCheck}`) ||
        (activeMove && activeMove.unitId === g.id) ||
        (activeCombat && (activeCombat.result.defenderId === g.id || activeCombat.result.attackerId === g.id))
      ) {
        seenUnitIds.add(g.id);
        unitsToDraw.push(g);
      }
    }

    for (const u of unitsToDraw) {
      const tf = this.vfx.getEntityTransform(u.id, false);
      const gx = tf && tf.overrideX !== undefined ? tf.overrideX : u.x;
      const gy = (tf && tf.overrideY !== undefined ? tf.overrideY : u.y) + (tf && tf.hopY ? tf.hopY : 0);
      if (gx < minTileX - 1 || gx > maxTileX + 1 || gy < minTileY - 1 || gy > maxTileY + 1) continue;
      if (state.fogOfWar && u.team !== 1 && tf && !activeCombat) {
        if (!visibleTiles.has(`${Math.round(gx)},${Math.round(gy)}`)) continue;
      }
      const bx = gx * T, by = gy * T;
      const { key: uKey, fallbackTier } = this.resolveUnitSpriteKey(state, u);
      const rawImg = this.images[uKey];
      const fac = FACTIONS[u.faction];
      const isAutomated = Boolean(UNIT_TYPES[u.type]?.automated);
      const isExhausted = !isAutomated && u.team === 1 && state.activeTeam === 1 && u.acted && !tf;
      const drawImg = isExhausted ? this.getGrayscaleSprite(uKey, rawImg) : rawImg;

      ctx.save();
      if (tf) ctx.globalAlpha = tf.alpha;

      // Ground shadow
      ctx.fillStyle = isExhausted ? 'rgba(15, 23, 42, 0.16)' : 'rgba(15, 23, 42, 0.3)';
      ctx.beginPath();
      ctx.ellipse(bx + T / 2, by + T - 7, T * 0.28, T * 0.08, 0, 0, Math.PI * 2);
      ctx.fill();

      ctx.save();
      ctx.translate(bx + T / 2, by + T / 2 - 3);
      if (tf && tf.rot) ctx.rotate(tf.rot);
      const uScale = tf ? tf.scale : 1;
      // Advance Wars fixed team facing: Team 1 (Player) always faces right (+1), Team 2 (AI) always faces left (-1)
      ctx.scale((u.team === 2 ? -1 : 1) * uScale, uScale);
      if (isExhausted) {
        ctx.globalAlpha = 0.72;
      }
      if (drawImg && (drawImg instanceof HTMLCanvasElement || (drawImg.complete && drawImg.naturalWidth > 0))) {
        ctx.drawImage(drawImg, -T * 0.48, -T * 0.48, T * 0.96, T * 0.96);
      } else {
        ctx.fillStyle = isExhausted ? '#475569' : (u.team === 1 ? fac.color : '#dc2626');
        ctx.strokeStyle = fallbackTier === 'iron' ? '#cbd5e1' : fallbackTier === 'bronze' ? '#f59e0b' : '#0f172a';
        ctx.lineWidth = 2.6;
        ctx.beginPath();
        ctx.arc(0, 0, T * 0.28, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = '#ffffff';
        ctx.font = 'bold 12px system-ui, sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        const shortCode =
          u.type === 'cavalry_archer' ? 'CA' : u.type === 'ballista' ? 'Ba' : u.type === 'trebuchet' ? 'Tr' : UNIT_TYPES[u.type].name.slice(0, 2);
        ctx.fillText(shortCode, 0, 1);
      }
      ctx.restore();

      // Subtle Bronze / Iron metallic shield pip when upgraded PNG is not yet present
      if (fallbackTier && !tf && !u.isBuilding) {
        ctx.fillStyle = fallbackTier === 'iron' ? '#334155' : '#92400e';
        ctx.strokeStyle = fallbackTier === 'iron' ? '#e2e8f0' : '#fcd34d';
        ctx.lineWidth = 1.4;
        drawRoundedBox(ctx, bx + T - 17, by + 3, 14, 13, 3);
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = fallbackTier === 'iron' ? '#f8fafc' : '#fef3c7';
        ctx.font = '900 8px system-ui, sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(fallbackTier === 'iron' ? 'Fe' : 'Br', bx + T - 10, by + 9.5);
      }

      if (tf && tf.flash > 0) {
        ctx.fillStyle = `rgba(255, 240, 240, ${tf.flash * 0.6})`;
        ctx.beginPath();
        ctx.arc(bx + T / 2, by + T / 2, T * 0.34, 0, Math.PI * 2);
        ctx.fill();
      }

      // DEC-039: Gold Regiment Selection Ring + Numbered Badge (1..6) OR Queued Post-March Amber Ring
      const regIdx =
        uiState.regimentMode && Array.isArray(uiState.regimentUnitIds)
          ? uiState.regimentUnitIds.indexOf(u.id)
          : -1;
      const inRegQueue =
        !uiState.regimentMode &&
        Array.isArray(uiState.regimentQueue) &&
        uiState.regimentQueue.includes(u.id);

      if (regIdx >= 0) {
        ctx.strokeStyle = regIdx === 0 ? '#fde047' : '#f59e0b';
        ctx.lineWidth = regIdx === 0 ? 3.2 : 2.6;
        drawRoundedBox(ctx, bx + 2.5, by + 2.5, T - 5, T - 5, 7);
        ctx.stroke();

        ctx.fillStyle = regIdx === 0 ? '#eab308' : '#0f172a';
        drawRoundedBox(ctx, bx + 3, by + 3, 17, 16, 4);
        ctx.fill();
        ctx.strokeStyle = '#fef08a';
        ctx.lineWidth = 1.6;
        ctx.stroke();
        ctx.fillStyle = regIdx === 0 ? '#0f172a' : '#fef08a';
        ctx.font = '900 10px system-ui, sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(String(regIdx + 1), bx + 11.5, by + 11.5);
      } else {
        if (inRegQueue && uiState.selectedUnitId !== u.id) {
          ctx.strokeStyle = 'rgba(251, 191, 36, 0.85)';
          ctx.lineWidth = 2.2;
          drawRoundedBox(ctx, bx + 3, by + 3, T - 6, T - 6, 7);
          ctx.stroke();
        }
        // Top-left Action Readiness / Team Badge:
        // - Ready Player Unit: Vivid glowing green ring + bright faction dot
        // - Exhausted Player Unit: Dark charcoal "ZZZ / ✓" spent pill so you NEVER confuse ready vs spent!
        if (isExhausted) {
          ctx.fillStyle = 'rgba(15, 23, 42, 0.92)';
          drawRoundedBox(ctx, bx + 3, by + 3, 16, 15, 4);
          ctx.fill();
          ctx.strokeStyle = '#64748b';
          ctx.lineWidth = 1.4;
          ctx.stroke();
          ctx.fillStyle = '#94a3b8';
          ctx.font = '900 10px system-ui, sans-serif';
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.fillText('✓', bx + 11, by + 11);
        } else {
          ctx.fillStyle = u.team === 1 ? (isAutomated ? '#eab308' : '#22c55e') : '#ef4444';
          ctx.strokeStyle = u.team === 1 ? '#ffffff' : '#0f172a';
          ctx.lineWidth = 2;
          ctx.beginPath();
          ctx.arc(bx + 10, by + 10, 5, 0, Math.PI * 2);
          ctx.fill();
          ctx.stroke();
        }
      }

      // Bottom-left Live Activity Mini-Badge for working Villagers & Trade Donkeys (🪙 / 🪵 / 🥩 / 🔨 / 🔧 / 💰)
      if (!tf && (u.type === 'villager' || u.type === 'donkey') && !u.isBuilding) {
        const act = describeUnitActivity(state, u);
        if (act && act.mapBadge) {
          ctx.fillStyle = 'rgba(15, 23, 42, 0.88)';
          drawRoundedBox(ctx, bx + 3, by + T - 19, 17, 16, 4);
          ctx.fill();
          ctx.strokeStyle = '#e5a93b';
          ctx.lineWidth = 1.3;
          ctx.stroke();
          ctx.font = '10px system-ui, sans-serif';
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.fillText(act.mapBadge, bx + 11.5, by + T - 10.5);
        }
      }

      // Wagon passenger count badge (top-right)
      if (u.type === 'wagon' && u.cargo && u.cargo.length > 0) {
        ctx.fillStyle = '#0f172a';
        drawRoundedBox(ctx, bx + T - 22, by + 3, 19, 14, 3);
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

      // Corner HP Number Badge when damaged below max HP
      const dispHp = tf && tf.overrideHp !== undefined ? tf.overrideHp : u.hp;
      const unitMaxHp = u.maxHp || UNIT_TYPES[u.type]?.hp || 10;
      if (dispHp > 0 && dispHp < unitMaxHp) {
        ctx.fillStyle = '#0f172a';
        drawRoundedBox(ctx, bx + T - 19, by + T - 18, 16, 15, 3);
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

    // Ghost destination silhouette while awaiting Move / Cancel confirmation
    if (uiState.pendingMove) {
      const pm = uiState.pendingMove;
      const movingUnit = state.units.find(u => u.id === pm.unitId);
      if (movingUnit) {
        const uImg = this.images[`unit_${movingUnit.faction}_${movingUnit.type}`];
        if (uImg && uImg.complete && uImg.naturalWidth > 0) {
          ctx.save();
          ctx.globalAlpha = 0.55;
          ctx.translate((pm.toX + 0.5) * T, (pm.toY + 0.5) * T - 3);
          if (movingUnit.team === 2) {
            ctx.scale(-1, 1);
          }
          ctx.drawImage(uImg, -T * 0.48, -T * 0.48, T * 0.96, T * 0.96);
          ctx.restore();
        }
      }
    }

    // LAYER 7: Fog of War Veil
    if (state.fogOfWar) {
      for (let y = minTileY; y <= maxTileY; y++) {
        for (let x = minTileX; x <= maxTileX; x++) {
          if (!visibleTiles.has(`${x},${y}`)) {
            ctx.fillStyle = 'rgba(15, 23, 42, 0.58)';
            ctx.fillRect(x * T, y * T, T, T);
          }
        }
      }
    }

    // LAYER 7.5: 2nd-Click Standing Attack Range (Current Position Only) OR Enemy Threat Range Preview
    if (uiState.standingRangePreview) {
      const sr = uiState.standingRangePreview;
      const targetKeySet = new Set(
        (uiState.attackTargets || []).map(t => `${t.x},${t.y}`)
      );

      if (sr.blindSpotTiles && sr.blindSpotTiles.size > 0) {
        ctx.save();
        ctx.setLineDash([5, 4]);
        for (const key of sr.blindSpotTiles) {
          const [dx, dy] = key.split(',').map(Number);
          if (dx < minTileX || dx > maxTileX || dy < minTileY || dy > maxTileY) continue;
          ctx.strokeStyle = 'rgba(253, 224, 71, 0.92)';
          ctx.lineWidth = 2;
          ctx.strokeRect(dx * T + 5, dy * T + 5, T - 10, T - 10);
        }
        ctx.restore();
      }

      if (sr.rangeTiles && sr.rangeTiles.size > 0) {
        for (const key of sr.rangeTiles) {
          const [ax, ay] = key.split(',').map(Number);
          if (ax < minTileX || ax > maxTileX || ay < minTileY || ay > maxTileY) continue;
          const hasLiveTarget = targetKeySet.has(key);
          ctx.fillStyle = hasLiveTarget ? 'rgba(239, 68, 68, 0.42)' : 'rgba(239, 68, 68, 0.30)';
          ctx.fillRect(ax * T + 2, ay * T + 2, T - 4, T - 4);
          ctx.strokeStyle = hasLiveTarget ? '#fde047' : 'rgba(252, 165, 165, 0.92)';
          ctx.lineWidth = hasLiveTarget ? 2.8 : 2.1;
          ctx.strokeRect(ax * T + 3, ay * T + 3, T - 6, T - 6);
        }
      }
    } else if (uiState.threatPreview) {
      const tp = uiState.threatPreview;

      if (tp.moveTiles && tp.moveTiles.size > 0) {
        for (const key of tp.moveTiles) {
          if (tp.attackTiles && tp.attackTiles.has(key)) continue;
          const [mx, my] = key.split(',').map(Number);
          if (mx < minTileX || mx > maxTileX || my < minTileY || my > maxTileY) continue;
          ctx.fillStyle = 'rgba(245, 158, 11, 0.24)';
          ctx.fillRect(mx * T + 2, my * T + 2, T - 4, T - 4);
          ctx.strokeStyle = 'rgba(251, 191, 36, 0.82)';
          ctx.lineWidth = 1.8;
          ctx.strokeRect(mx * T + 3, my * T + 3, T - 6, T - 6);
        }
      }

      if (tp.deadZoneTiles && tp.deadZoneTiles.size > 0) {
        ctx.save();
        ctx.setLineDash([5, 4]);
        for (const key of tp.deadZoneTiles) {
          const [dx, dy] = key.split(',').map(Number);
          if (dx < minTileX || dx > maxTileX || dy < minTileY || dy > maxTileY) continue;
          ctx.strokeStyle = 'rgba(253, 224, 71, 0.92)';
          ctx.lineWidth = 2;
          ctx.strokeRect(dx * T + 5, dy * T + 5, T - 10, T - 10);
        }
        ctx.restore();
      }

      if (tp.attackTiles && tp.attackTiles.size > 0) {
        for (const key of tp.attackTiles) {
          const [ax, ay] = key.split(',').map(Number);
          if (ax < minTileX || ax > maxTileX || ay < minTileY || ay > maxTileY) continue;
          ctx.fillStyle = 'rgba(239, 68, 68, 0.30)';
          ctx.fillRect(ax * T + 2, ay * T + 2, T - 4, T - 4);
          ctx.strokeStyle = 'rgba(252, 165, 165, 0.92)';
          ctx.lineWidth = 2.1;
          ctx.strokeRect(ax * T + 3, ay * T + 3, T - 6, T - 6);
        }
      }
    }

    // LAYER 8: Selection 4-Corner Tactical Cursor & Next-Unit Spotlight Beacon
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
        ctx.strokeStyle = uiState.threatPreview || uiState.standingRangePreview ? '#f87171' : '#fde047';
        ctx.lineWidth = 2.2;
        ctx.stroke();
      }
    }

    if (uiState.focusPulse) {
      const now = performance.now();
      if (now < uiState.focusPulse.until) {
        const dur = uiState.focusPulse.until - uiState.focusPulse.start;
        const t = Math.max(0, Math.min(1, (now - uiState.focusPulse.start) / dur));
        const cx = (uiState.focusPulse.x + 0.5) * T;
        const cy = (uiState.focusPulse.y + 0.5) * T;
        // Converging outer target ring + pulsing inner gold halo
        const outerR = T * (1.25 - 0.55 * Math.min(1, t * 1.6));
        const alpha = 1 - Math.pow(t, 1.5);
        ctx.save();
        ctx.strokeStyle = `rgba(253, 224, 71, ${alpha.toFixed(3)})`;
        ctx.lineWidth = 3.5;
        ctx.beginPath();
        ctx.arc(cx, cy, outerR, 0, Math.PI * 2);
        ctx.stroke();

        ctx.strokeStyle = `rgba(74, 222, 128, ${(alpha * 0.85).toFixed(3)})`;
        ctx.lineWidth = 2.2;
        ctx.beginPath();
        ctx.arc(cx, cy, T * (0.48 + 0.22 * Math.sin(t * Math.PI * 3)), 0, Math.PI * 2);
        ctx.stroke();
        ctx.restore();
      } else {
        uiState.focusPulse = null;
      }
    }

    // LAYER 9: Procedural Projectiles, Slash Arcs, Particles & Floating Numbers
    this.vfx.drawOverlays(ctx, T);

    // LAYER 10: Pre-Attack Hover Forecast Tooltip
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
      drawRoundedBox(ctx, tx, ty, tw, 19, 5);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#fef2f2';
      ctx.textAlign = 'left';
      ctx.textBaseline = 'middle';
      ctx.fillText(label, tx + 7, ty + 10);
    }

    ctx.restore();

    // LAYER 11 (Screen-space HUD pill): Non-blocking streaming sprite progress
    if (this.totalAssets > 0 && this.loadedAssets + this.failedAssets < this.totalAssets) {
      ctx.save();
      const txt = `Loading art ${this.loadedAssets}/${this.totalAssets}...`;
      ctx.font = 'bold 14px system-ui, sans-serif';
      const w = ctx.measureText(txt).width + 24;
      ctx.fillStyle = 'rgba(15, 23, 42, 0.88)';
      drawRoundedBox(ctx, 14, 14, w, 30, 8);
      ctx.fill();
      ctx.strokeStyle = '#e5a93b';
      ctx.lineWidth = 1.6;
      ctx.stroke();
      ctx.fillStyle = '#fde68a';
      ctx.textAlign = 'left';
      ctx.textBaseline = 'middle';
      ctx.fillText(txt, 26, 29);
      ctx.restore();
    }
  }

  /**
   * Renders the Corner Minimap / Radar Overview (REQ-018, CRIT-020):
   * Terrain colors, Fog of War dimming, buildings, friendly & spotted enemy units (`visibleUnits` only),
   * and a live gold viewport rectangle tracking the current camera frustum.
   */
  renderMinimap(minimapCanvas, state) {
    if (!minimapCanvas || !state) return;
    const mCtx = minimapCanvas.getContext('2d');
    if (!mCtx) return;

    const N = state.size;
    const cssSize = minimapCanvas.clientWidth || 100;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const targetPx = Math.max(64, Math.round(cssSize * dpr));
    if (minimapCanvas.width !== targetPx || minimapCanvas.height !== targetPx) {
      minimapCanvas.width = targetPx;
      minimapCanvas.height = targetPx;
    }

    const W = minimapCanvas.width;
    const H = minimapCanvas.height;
    const cell = W / N;
    const { visibleTiles, visibleUnits } = computeVisibility(state, 1);

    const RADAR_TERRAIN = {
      prairie: '#65a326',
      food: '#92be2a',
      food_deer: '#8db929',
      food_bunnies: '#95c12e',
      food_baby: '#7db129',
      food_deer_baby: '#7db129',
      food_bunnies_baby: '#7db129',
      forest: '#2b6320',
      forest_baby: '#4d8728',
      water: '#2382c4',
      mountain: '#c6922c',
      mountain_plain: '#7a756c',
      town_site: '#a8997b'
    };

    mCtx.clearRect(0, 0, W, H);

    // 1. Terrain & Fog of War
    for (let y = 0; y < N; y++) {
      for (let x = 0; x < N; x++) {
        const tId = state.grid[y][x];
        mCtx.fillStyle = RADAR_TERRAIN[tId] || '#65a326';
        mCtx.fillRect(
          Math.floor(x * cell),
          Math.floor(y * cell),
          Math.ceil(cell),
          Math.ceil(cell)
        );
        if (state.fogOfWar && !visibleTiles.has(`${x},${y}`)) {
          mCtx.fillStyle = 'rgba(10, 16, 26, 0.52)';
          mCtx.fillRect(
            Math.floor(x * cell),
            Math.floor(y * cell),
            Math.ceil(cell),
            Math.ceil(cell)
          );
        }
      }
    }

    // 2. Buildings (Walls subtle, Production/HQ bright)
    for (const b of state.buildings) {
      const inSight = !state.fogOfWar || visibleTiles.has(`${b.x},${b.y}`);
      const cx = (b.x + 0.5) * cell;
      const cy = (b.y + 0.5) * cell;
      if (b.type === 'wall' || b.type === 'gate') {
        mCtx.fillStyle = b.team === 1 ? 'rgba(226, 232, 240, 0.85)' : inSight ? 'rgba(248, 113, 113, 0.8)' : 'rgba(148, 163, 184, 0.45)';
        mCtx.fillRect(cx - cell * 0.4, cy - cell * 0.4, Math.max(1.5, cell * 0.8), Math.max(1.5, cell * 0.8));
      } else {
        const sz = b.type === 'hq' ? Math.max(4.5, cell * 1.35) : Math.max(3.2, cell * 0.95);
        mCtx.fillStyle = b.team === 1 ? '#fbbf24' : inSight ? '#ef4444' : 'rgba(239, 68, 68, 0.55)';
        mCtx.fillRect(cx - sz / 2, cy - sz / 2, sz, sz);
        if (b.type === 'hq') {
          mCtx.strokeStyle = '#ffffff';
          mCtx.lineWidth = Math.max(1, dpr * 0.8);
          mCtx.strokeRect(cx - sz / 2, cy - sz / 2, sz, sz);
        }
      }
    }

    // 3. Units (Friendly cyan-white, Spotted Enemies crimson — fogged enemies strictly hidden!)
    const minimapSeenUnits = new Set();
    const minimapUnits = [];
    for (const u of state.units) {
      if (this.vfx.isHiddenDuringPlayback(u.id)) continue;
      minimapSeenUnits.add(u.id);
      minimapUnits.push(u);
    }
    for (const g of this.vfx.getPlaybackGhosts()) {
      if (!g.isBuilding && !minimapSeenUnits.has(g.id)) {
        minimapSeenUnits.add(g.id);
        minimapUnits.push(g);
      }
    }
    for (const u of minimapUnits) {
      const tf = this.vfx.getEntityTransform(u.id, false);
      const ux = tf && tf.overrideX !== undefined ? tf.overrideX : u.x;
      const uy = tf && tf.overrideY !== undefined ? tf.overrideY : u.y;
      if (u.team !== 1) {
        if (tf && tf.overrideX !== undefined) {
          if (state.fogOfWar && !visibleTiles.has(`${Math.round(ux)},${Math.round(uy)}`)) continue;
        } else if (!visibleUnits.has(u.id) && !visibleTiles.has(`${Math.round(ux)},${Math.round(uy)}`)) {
          continue;
        }
      }
      const cx = (ux + 0.5) * cell;
      const cy = (uy + 0.5) * cell;
      const r = Math.max(2.2, cell * 0.46);
      mCtx.beginPath();
      mCtx.arc(cx, cy, r, 0, Math.PI * 2);
      mCtx.fillStyle = u.team === 1 ? '#38bdf8' : '#ef4444';
      mCtx.fill();
      mCtx.strokeStyle = '#0f172a';
      mCtx.lineWidth = Math.max(0.9, dpr * 0.65);
      mCtx.stroke();
    }

    // 4. Live Camera Viewport Box
    const { worldW, worldH } = this.getVisibleWorldDims();
    const worldTotal = N * this.tileSize;
    if (worldTotal > 0) {
      const vx = (this.camera.panX / worldTotal) * W;
      const vy = (this.camera.panY / worldTotal) * H;
      const vw = Math.min(W, (worldW / worldTotal) * W);
      const vh = Math.min(H, (worldH / worldTotal) * H);
      mCtx.strokeStyle = 'rgba(15, 23, 42, 0.85)';
      mCtx.lineWidth = Math.max(2.4, dpr * 1.8);
      mCtx.strokeRect(vx, vy, vw, vh);
      mCtx.strokeStyle = '#fde047';
      mCtx.lineWidth = Math.max(1.3, dpr * 1.05);
      mCtx.strokeRect(vx, vy, vw, vh);
    }
  }

  minimapClientToGrid(minimapCanvas, clientX, clientY, gridSize) {
    const rect = minimapCanvas.getBoundingClientRect();
    const nx = rect.width > 0 ? Math.max(0, Math.min(0.999, (clientX - rect.left) / rect.width)) : 0.5;
    const ny = rect.height > 0 ? Math.max(0, Math.min(0.999, (clientY - rect.top) / rect.height)) : 0.5;
    return {
      x: Math.max(0, Math.min(gridSize - 1, Math.floor(nx * gridSize))),
      y: Math.max(0, Math.min(gridSize - 1, Math.floor(ny * gridSize)))
    };
  }

  drawPathArrow(ctx, path) {
    const T = this.tileSize;
    ctx.save();
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    for (const [lw, col] of [[12, '#0f172a'], [7.5, '#ef4444']]) {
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
    ctx.moveTo(12, 0);
    ctx.lineTo(-4, -11);
    ctx.lineTo(-4, 11);
    ctx.closePath();
    ctx.fillStyle = '#ef4444';
    ctx.fill();
    ctx.lineWidth = 2.4;
    ctx.strokeStyle = '#0f172a';
    ctx.stroke();
    ctx.restore();
  }
}
