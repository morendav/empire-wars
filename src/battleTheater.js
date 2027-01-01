// Advance Wars–Style Split-Screen Battle Animation Theater (Option A · 3-Layer Depth)
// Renders Attacker (Left) vs. Defender (Right) with terrain backdrops (A/B pairs),
// depth-sorted squad/building sprites, foreground cover overlays (A/B pairs),
// studio combat SFX, and two-stage tap-to-skip (1st tap -> counterattack, 2nd tap -> exit).

import {
  FACTIONS,
  TERRAIN_TYPES,
  UNIT_TYPES,
  BUILDING_TYPES,
  getUnitSpriteFilename,
  getBuildingSpriteFilename
} from './constants.js?v=20261229e';
import { unitAudio } from './audio.js?v=20261231e';

export const BATTLE_ANIM_STORAGE_KEY = 'empire_wars_battle_animations';

const CANVAS_W = 920;
const CANVAS_H = 480;
const DIV_W = 8;
const PANE_W = (CANVAS_W - DIV_W) / 2;

const BACKDROP_META = {
  prairie:        { name: 'Prairie',        bg: 'battle_bg_prairie',        fg: null },
  meadow_orchard: { name: 'Meadow Orchard', bg: 'battle_bg_meadow_orchard', fg: null },
  forest:         { name: 'Forest',         bg: 'battle_bg_forest',         fg: 'battle_fg_forest' },
  mountain_gold:  { name: 'Gold Mountain',  bg: 'battle_bg_mountain_gold',  fg: 'battle_fg_mountain' },
  mountain_plain: { name: 'Rocky Mountain', bg: 'battle_bg_mountain_plain', fg: 'battle_fg_mountain' },
  water:          { name: 'River Ford',     bg: 'battle_bg_water',          fg: 'battle_fg_water' },
  settlement:     { name: 'Settlement',     bg: 'battle_bg_settlement',     fg: 'battle_fg_fortification' }
};

/**
 * Maps any Empire Wars TERRAIN_TYPES id (plus building presence) to one of the 7 battle backdrop keys.
 */
export function mapTerrainToBackdrop(terrainId, hasBuilding = false) {
  if (hasBuilding || terrainId === 'town_site') return 'settlement';
  if (terrainId === 'forest') return 'forest';
  if (terrainId === 'mountain') return 'mountain_gold';
  if (terrainId === 'mountain_plain') return 'mountain_plain';
  if (terrainId === 'water') return 'water';
  if (terrainId === 'food' || terrainId === 'food_deer' || terrainId === 'food_bunnies') {
    return 'meadow_orchard';
  }
  return 'prairie';
}

/**
 * Maps unit/building HP to visible squad body count:
 * - Infantry: 1–5 bodies (ceil(hp / 2))
 * - Cavalry / Scouts: 1–3 riders (ceil(hp / 3.34))
 * - Ballista: 1–2 engines (ceil(hp / 5))
 * - Heavy Siege (Ram, Catapult, Trebuchet), Wagon, Donkey, Buildings: 1 centerpiece sprite
 */
export function getBattleBodyCount(unitType, hp, isBuilding = false) {
  if (hp <= 0) return 0;
  if (isBuilding) return 1;
  if (unitType === 'donkey' || unitType === 'wagon') return 1;
  const uDef = UNIT_TYPES[unitType];
  if (!uDef) return 1;
  if (uDef.unitClass === 'siege') {
    return unitType === 'ballista' ? Math.min(2, Math.ceil(hp / 5)) : 1;
  }
  if (uDef.unitClass === 'stable') {
    return Math.min(3, Math.ceil(hp / 3.34));
  }
  return Math.min(5, Math.ceil(hp / 2));
}

function getFormationSlots(maxBodies, unitType, isBuilding) {
  if (isBuilding) {
    if (unitType === 'wall' || unitType === 'gate') return [{ x: 0.5, y: 0.77, s: 3.15 }];
    if (unitType === 'tower') return [{ x: 0.48, y: 0.82, s: 2.35 }];
    return [{ x: 0.48, y: 0.81, s: 2.42 }];
  }
  const uDef = UNIT_TYPES[unitType];
  if (maxBodies === 1) {
    const big = uDef?.unitClass === 'siege' || unitType === 'wagon';
    return [{ x: 0.5, y: 0.74, s: big ? 1.48 : 1.05 }];
  }
  if (maxBodies === 2) {
    return [
      { x: 0.36, y: 0.64, s: 1.08 },
      { x: 0.6, y: 0.77, s: 1.22 }
    ];
  }
  if (maxBodies === 3) {
    return [
      { x: 0.3, y: 0.62, s: 0.92 },
      { x: 0.58, y: 0.66, s: 0.98 },
      { x: 0.42, y: 0.79, s: 1.1 }
    ];
  }
  // Classic 5-body staggered 2-back / 3-front Advance Wars wedge
  return [
    { x: 0.25, y: 0.6, s: 0.76 },
    { x: 0.54, y: 0.61, s: 0.78 },
    { x: 0.2, y: 0.73, s: 0.86 },
    { x: 0.45, y: 0.74, s: 0.88 },
    { x: 0.7, y: 0.78, s: 0.94 }
  ];
}

/**
 * Pure helper for two-stage tap-to-skip semantics:
 * - If counterattack exists and we are still before the counterattack starts -> 'jump_to_counter'
 * - Otherwise (already in counterattack phase, or single-strike battle) -> 'finish'
 */
export function resolveTapSkipAction(simState) {
  if (!simState || simState.done) return 'finish';
  if (simState.hasCounter && simState.t < simState.counterStart) {
    return 'jump_to_counter';
  }
  return 'finish';
}

/**
 * Computes Advance Wars–style 5-act pacing timestamps (seconds) for any battle matchup:
 * 1. Scene establish + Attacker entrance march/trot/roll from off-screen left (Defender already set)
 * 2. Brief ready/settle beat so player can read squads, terrain, armor tiers & matchup badge
 * 3. Attacker wind-up/charge -> projectile flight or ram roll -> impact + damage absorption
 * 4. Counterattack beat -> Defender counter-charge -> counter-impact + return (if melee counter exists)
 * 5. Readable outro hold (longer when a unit or building is destroyed)
 */
export function computeBattleTimeline({
  isRanged = false,
  isBuildingAttacker = false,
  unitType = 'swordsman',
  projType = 'arrow',
  hasCounter = false,
  defenderDestroyed = false,
  attackerDestroyed = false
} = {}) {
  const uDef = !isBuildingAttacker ? UNIT_TYPES[unitType] : null;
  const isRam = !isBuildingAttacker && unitType === 'ram';
  const isMounted = !isBuildingAttacker && (unitType === 'cavalry' || unitType === 'cavalry_archer' || unitType === 'scout');
  const isWheeled = !isBuildingAttacker && (uDef?.unitClass === 'siege' || unitType === 'wagon');

  const enterStart = 0.14;
  let enterDur = 0.64; // Infantry crisp march into formation
  if (isBuildingAttacker) enterDur = 0; // Guard Tower stands already established
  else if (isWheeled) enterDur = 0.72; // Siege engines / Wagons roll smoothly onto screen
  else if (isMounted) enterDur = 0.56; // Cavalry / Scouts trot swiftly into position

  const enterEnd = enterStart + enterDur;
  const settleDur = isBuildingAttacker ? 0.48 : 0.28;
  const actionStart = enterEnd + settleDur;

  let launchT = actionStart;
  let projDur = 0;
  let hit1T = actionStart + 0.66;

  if (isRanged) {
    const windupDur = isBuildingAttacker ? 0.08 : (projType === 'boulder' ? 0.34 : 0.30);
    launchT = actionStart + windupDur;
    projDur = projType === 'boulder' ? 0.56 : (projType === 'bolt' ? 0.34 : 0.44);
    hit1T = launchT + projDur;
  } else if (isRam) {
    launchT = actionStart;
    hit1T = actionStart + 0.68;
  } else if (isMounted) {
    launchT = actionStart;
    hit1T = actionStart + 0.64;
  } else {
    launchT = actionStart;
    hit1T = actionStart + 0.66;
  }

  const strike1End = hit1T + 0.56;
  const counterPause = 0.28;
  const counterStart = strike1End + counterPause;
  const hit2T = counterStart + 0.62;
  const strike2End = hit2T + 0.50;
  const anyKo = Boolean(defenderDestroyed || attackerDestroyed);
  const outroDur = anyKo ? 0.85 : 0.62;
  const totalT = hasCounter ? strike2End + outroDur : strike1End + outroDur;

  return {
    enterStart,
    enterEnd,
    enterDur,
    actionStart,
    launchT,
    projDur,
    hit1T,
    strike1End,
    counterStart,
    hit2T,
    strike2End,
    outroDur,
    totalT
  };
}

function roundRect(c, x, y, w, h, r) {
  c.beginPath();
  c.moveTo(x + r, y);
  c.lineTo(x + w - r, y);
  c.quadraticCurveTo(x + w, y, x + w, y + r);
  c.lineTo(x + w, y + h - r);
  c.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  c.lineTo(x + r, y + h);
  c.quadraticCurveTo(x, y + h, x, y + h - r);
  c.lineTo(x, y + r);
  c.quadraticCurveTo(x, y, x + r, y);
  c.closePath();
}

export class BattleTheater {
  constructor({
    battleAssetsBase = './assets/battle',
    spritesBase = './assets/sprites',
    assetVersion = '20261231a'
  } = {}) {
    this.battleAssetsBase = battleAssetsBase;
    this.spritesBase = spritesBase;
    this.assetVersion = assetVersion;
    this.enabled = this._loadEnabled();

    this._imgCache = new Map();
    this._overlayEl = null;
    this._canvasEl = null;
    this._ctx = null;
    this._hintEl = null;
    this._tintCanvas = null;
    this._tintCtx = null;

    this._sim = null;
    this._rafId = null;
    this._lastTs = 0;
    this._lastTapMs = 0;
    this._resolveActive = null;
    this._keyHandler = null;
    this._timers = [];
  }

  _loadEnabled() {
    try {
      if (typeof localStorage === 'undefined') return true;
      const stored = localStorage.getItem(BATTLE_ANIM_STORAGE_KEY);
      return stored === null ? true : stored !== 'false';
    } catch {
      return true;
    }
  }

  setEnabled(enabled) {
    this.enabled = Boolean(enabled);
    try {
      if (typeof localStorage !== 'undefined') {
        localStorage.setItem(BATTLE_ANIM_STORAGE_KEY, String(this.enabled));
      }
    } catch {
      // Ignore private-mode storage errors
    }
    return this.enabled;
  }

  toggleEnabled() {
    return this.setEnabled(!this.enabled);
  }

  get isActive() {
    return Boolean(this._sim && !this._sim.done);
  }

  _loadImage(url) {
    if (this._imgCache.has(url)) return this._imgCache.get(url);
    const entry = { img: null, ready: false, promise: null };
    if (typeof Image === 'undefined') {
      entry.promise = Promise.resolve(null);
      this._imgCache.set(url, entry);
      return entry;
    }
    const img = new Image();
    entry.img = img;
    entry.promise = new Promise(resolve => {
      img.onload = () => {
        entry.ready = true;
        resolve(img);
      };
      img.onerror = () => {
        entry.ready = false;
        resolve(null);
      };
    });
    img.src = `${url}?v=${this.assetVersion}`;
    this._imgCache.set(url, entry);
    return entry;
  }

  preloadCoreAssets() {
    if (typeof Image === 'undefined') return;
    for (const meta of Object.values(BACKDROP_META)) {
      for (const v of ['A', 'B']) {
        this._loadImage(`${this.battleAssetsBase}/${meta.bg}_${v}.jpg`);
        if (meta.fg) this._loadImage(`${this.battleAssetsBase}/${meta.fg}_${v}.png`);
      }
    }
    for (const f of Object.values(FACTIONS)) {
      if (f.portrait) this._loadImage(`${this.spritesBase}/${f.portrait}`);
    }
    this._loadImage(`${this.spritesBase}/building_wall_straight.png`);
    unitAudio.preloadCombatSfx();
  }

  _ensureDom() {
    if (typeof document === 'undefined') return false;
    if (this._overlayEl && document.body.contains(this._overlayEl)) return true;

    let overlay = document.getElementById('battleTheaterOverlay');
    if (!overlay) {
      overlay = document.createElement('div');
      overlay.id = 'battleTheaterOverlay';
      overlay.className = 'battle-theater-backdrop';
      overlay.setAttribute('role', 'dialog');
      overlay.setAttribute('aria-label', 'Battle Animation');
      overlay.innerHTML = `
        <div class="battle-theater-frame">
          <canvas id="battleTheaterCanvas" width="${CANVAS_W}" height="${CANVAS_H}" class="battle-theater-canvas"></canvas>
        </div>
      `;
      document.body.appendChild(overlay);
    } else {
      overlay.querySelector('#battleTheaterHint')?.remove();
    }

    this._overlayEl = overlay;
    this._canvasEl = overlay.querySelector('#battleTheaterCanvas');
    this._hintEl = null;
    this._ctx = this._canvasEl ? this._canvasEl.getContext('2d') : null;

    if (!this._tintCanvas) {
      this._tintCanvas = document.createElement('canvas');
      this._tintCanvas.width = 160;
      this._tintCanvas.height = 160;
      this._tintCtx = this._tintCanvas.getContext('2d');
    }

    // Use pointerdown ONLY (not click) so mobile touchscreens never fire double events on one tap!
    if (!overlay.dataset.boundSkip) {
      overlay.dataset.boundSkip = '1';
      overlay.addEventListener('pointerdown', e => {
        if (!this._sim) return;
        e.preventDefault();
        e.stopPropagation();
        const now = performance.now();
        if (now - this._lastTapMs < 70) return;
        this._lastTapMs = now;
        this.handleTapSkip();
      });
    }
    return Boolean(this._ctx);
  }

  _clearTimers() {
    for (const id of this._timers) clearTimeout(id);
    this._timers = [];
  }

  _schedule(fn, ms) {
    const id = setTimeout(() => {
      this._timers = this._timers.filter(t => t !== id);
      if (this._sim && !this._sim.done) fn();
    }, ms);
    this._timers.push(id);
  }

  _buildSquad(side, isLeft) {
    const maxBodies = getBattleBodyCount(side.unit, side.maxHp, side.isBuilding);
    const startBodies = getBattleBodyCount(side.unit, side.startHp, side.isBuilding);
    const endBodies = getBattleBodyCount(side.unit, side.endHp, side.isBuilding);
    const slots = getFormationSlots(maxBodies, side.unit, side.isBuilding);
    const activeSlots = slots.slice(Math.max(0, slots.length - startBodies));

    const bodies = activeSlots.map((slot, i) => {
      const px = isLeft ? slot.x * PANE_W : PANE_W + DIV_W + (1 - slot.x) * PANE_W;
      const py = slot.y * CANVAS_H;
      const enterOffsetX = isLeft && !side.isBuilding ? -(px + 135) : 0;
      return {
        idx: i,
        homeX: px,
        homeY: py,
        enterOffsetX,
        x: px + enterOffsetX,
        y: py,
        scale: slot.s,
        scaleX: 1,
        scaleY: 1,
        rot: 0,
        alpha: 1,
        flash: 0,
        alive: true,
        dying: false,
        deathT: 0,
        phase: i * 0.95 + (isLeft ? 0 : 0.4)
      };
    });
    return { bodies, startBodies, endBodies, maxBodies };
  }

  _getSpriteUrl(side) {
    const file = side.isBuilding
      ? getBuildingSpriteFilename(side.faction, side.unit)
      : getUnitSpriteFilename(side.faction, side.unit, side.armorTier || 'base');
    return `${this.spritesBase}/${file}`;
  }

  async playCombat(result) {
    if (!result || !this.enabled || typeof window === 'undefined' || !this._ensureDom()) {
      return;
    }

    // Finish any prior active battle cleanly before starting a new one
    if (this._sim) {
      this.skipAll();
    }

    const attBgKey = mapTerrainToBackdrop(
      result.attackerTerrain || 'prairie',
      Boolean(result.isTower || result.attackerBuildingType)
    );
    const defBgKey = mapTerrainToBackdrop(
      result.terrain || 'prairie',
      Boolean(result.isBuilding || result.defenderBuildingType)
    );
    const attVariant = Math.random() < 0.5 ? 'A' : 'B';
    const defVariant = attBgKey === defBgKey ? (attVariant === 'A' ? 'B' : 'A') : (Math.random() < 0.5 ? 'A' : 'B');

    const attMeta = BACKDROP_META[attBgKey] || BACKDROP_META.prairie;
    const defMeta = BACKDROP_META[defBgKey] || BACKDROP_META.prairie;

    const attMaxHp = result.attackerMaxHp || (result.isTower ? BUILDING_TYPES.tower.hp : UNIT_TYPES[result.attackerType]?.hp || 10);
    const defMaxHp = result.defenderMaxHp || (result.isBuilding ? BUILDING_TYPES[result.defenderType]?.hp || 15 : UNIT_TYPES[result.defenderType]?.hp || 10);

    const cfg = {
      att: {
        faction: result.attackerFaction,
        unit: result.attackerType,
        isBuilding: Boolean(result.isTower),
        armorTier: result.attackerArmorTier || 'base',
        terrainId: result.attackerTerrain || 'prairie',
        terrainStars: result.attackerTerrainStars ?? (result.isTower ? BUILDING_TYPES.tower.stars : (TERRAIN_TYPES[result.attackerTerrain]?.stars ?? 1)),
        bgKey: attBgKey,
        bgMeta: attMeta,
        variant: attVariant,
        bgBuildingType: !result.isTower ? (result.attackerBuildingType || null) : null,
        startHp: result.attackerStartHp,
        endHp: result.attackerEndHp,
        maxHp: Math.max(attMaxHp, result.attackerStartHp || 1)
      },
      def: {
        faction: result.defenderFaction,
        unit: result.defenderType,
        isBuilding: Boolean(result.isBuilding),
        armorTier: result.defenderArmorTier || 'base',
        terrainId: result.terrain || 'prairie',
        terrainStars: result.defenderTerrainStars ?? (result.isBuilding ? (BUILDING_TYPES[result.defenderType]?.stars ?? 3) : (TERRAIN_TYPES[result.terrain]?.stars ?? 1)),
        bgKey: defBgKey,
        bgMeta: defMeta,
        variant: defVariant,
        bgBuildingType: !result.isBuilding ? (result.defenderBuildingType || null) : null,
        startHp: result.defenderStartHp,
        endHp: result.defenderEndHp,
        maxHp: Math.max(defMaxHp, result.defenderStartHp || 1)
      },
      damage: result.damage,
      counterDamage: result.counterDamage || 0,
      projectileType: result.projectileType || null,
      incendiary: Boolean(result.attackerIncendiary),
      strikeTag: result.strikeModifierTag || null
    };

    // Kick off image loads for this scene & wait briefly (up to 350ms) so backdrops render on frame 1
    const urls = [
      `${this.battleAssetsBase}/${attMeta.bg}_${attVariant}.jpg`,
      `${this.battleAssetsBase}/${defMeta.bg}_${defVariant}.jpg`,
      this._getSpriteUrl(cfg.att),
      this._getSpriteUrl(cfg.def)
    ];
    if (attMeta.fg) urls.push(`${this.battleAssetsBase}/${attMeta.fg}_${attVariant}.png`);
    if (defMeta.fg) urls.push(`${this.battleAssetsBase}/${defMeta.fg}_${defVariant}.png`);
    const fAtt = FACTIONS[cfg.att.faction];
    const fDef = FACTIONS[cfg.def.faction];
    if (fAtt?.portrait) urls.push(`${this.spritesBase}/${fAtt.portrait}`);
    if (fDef?.portrait) urls.push(`${this.spritesBase}/${fDef.portrait}`);
    if (cfg.def.unit === 'wall' || cfg.def.unit === 'gate') {
      urls.push(`${this.spritesBase}/building_wall_straight.png`);
    }
    if (cfg.att.bgBuildingType) {
      urls.push(`${this.spritesBase}/${getBuildingSpriteFilename(cfg.att.faction, cfg.att.bgBuildingType)}`);
    }
    if (cfg.def.bgBuildingType) {
      urls.push(`${this.spritesBase}/${getBuildingSpriteFilename(cfg.def.faction, cfg.def.bgBuildingType)}`);
    }

    const loadPromises = urls.map(u => this._loadImage(u).promise);
    await Promise.race([
      Promise.all(loadPromises),
      new Promise(r => setTimeout(r, 350))
    ]);

    unitAudio.preloadCombatSfx();

    const attSquad = this._buildSquad(cfg.att, true);
    const defSquad = this._buildSquad(cfg.def, false);
    const isRanged = Boolean(cfg.projectileType || (cfg.att.isBuilding ? true : UNIT_TYPES[cfg.att.unit]?.ranged));
    const hasCounter = cfg.counterDamage > 0;
    const projType = cfg.projectileType || 'arrow';

    const tl = computeBattleTimeline({
      isRanged,
      isBuildingAttacker: cfg.att.isBuilding,
      unitType: cfg.att.unit,
      projType,
      hasCounter,
      defenderDestroyed: cfg.def.endHp <= 0,
      attackerDestroyed: cfg.att.endHp <= 0
    });

    this._clearTimers();
    this._sim = {
      cfg,
      attSquad,
      defSquad,
      t: 0,
      done: false,
      isRanged,
      hasCounter,
      enterStart: tl.enterStart,
      enterEnd: tl.enterEnd,
      enterDur: tl.enterDur,
      actionStart: tl.actionStart,
      launchT: tl.launchT,
      projDur: tl.projDur,
      hit1T: tl.hit1T,
      strike1End: tl.strike1End,
      counterStart: tl.counterStart,
      hit2T: tl.hit2T,
      strike2End: tl.strike2End,
      totalT: tl.totalT,
      hitstop: 0,
      shakeL: 0,
      shakeR: 0,
      attDispHp: cfg.att.startHp,
      defDispHp: cfg.def.startHp,
      flags: {},
      particles: [],
      projectiles: [],
      slashes: [],
      impacts: [],
      floaters: [],
      stuckArrows: [],
      ambientL: this._createAmbientMotes(cfg.att.bgKey, 0, PANE_W),
      ambientR: this._createAmbientMotes(cfg.def.bgKey, PANE_W + DIV_W, PANE_W)
    };

    this._updateHintText();
    this._overlayEl.classList.add('open');

    this._keyHandler = e => {
      if (!this._sim) return;
      if (e.code === 'Space' || e.code === 'Enter') {
        e.preventDefault();
        e.stopPropagation();
        this.handleTapSkip();
      } else if (e.code === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        this.skipAll();
      }
    };
    window.addEventListener('keydown', this._keyHandler, true);

    return new Promise(resolve => {
      this._resolveActive = resolve;
      this._lastTs = 0;
      this._rafId = requestAnimationFrame(ts => this._frame(ts));
    });
  }

  _updateHintText() {
    if (!this._hintEl || !this._sim) return;
    if (this._sim.hasCounter && this._sim.t < this._sim.counterStart) {
      this._hintEl.textContent = 'Tap to skip to counterattack · Tap twice to skip all';
    } else {
      this._hintEl.textContent = 'Tap to continue';
    }
  }

  /**
   * Two-stage tap-to-skip:
   * - 1st tap during Attacker entrance/strike jumps straight to Defender counterattack (if any)
   * - 2nd tap (or 1st tap when no counterattack) finishes and closes immediately
   */
  handleTapSkip() {
    if (!this._sim) return;
    const action = resolveTapSkipAction(this._sim);
    if (action === 'jump_to_counter') {
      this._snapAttackerStrikeAndJumpToCounter();
      this._updateHintText();
    } else {
      this.skipAll();
    }
  }

  _snapAttackerStrikeAndJumpToCounter() {
    const sim = this._sim;
    if (!sim) return;
    this._clearTimers();
    sim.hitstop = 0;
    sim.flags.enterStarted = true;
    sim.flags.chargeStarted = true;
    sim.flags.launchSfx = true;
    sim.flags.volleySpawned = true;
    sim.flags.impact1Sfx = true;
    sim.flags.hit1 = true;
    sim.defDispHp = sim.cfg.def.endHp;
    sim.shakeR = 0;
    sim.projectiles = [];
    sim.slashes = [];
    sim.impacts = [];
    sim.particles = [];
    sim.floaters = [];

    // Apply defender casualties cleanly so only surviving defenders counterattack
    const defKills = sim.defSquad.startBodies - sim.defSquad.endBodies;
    this._applyCasualties(sim.defSquad, defKills, false, true);

    // Return attacker bodies cleanly to home formation
    for (const b of sim.attSquad.bodies) {
      b.x = b.homeX;
      b.y = b.homeY;
      b.rot = 0;
      b.scaleX = 1;
      b.scaleY = 1;
      b.flash = 0;
    }
    for (const b of sim.defSquad.bodies) {
      if (b.alive) {
        b.x = b.homeX;
        b.y = b.homeY;
        b.rot = 0;
        b.flash = 0;
      }
    }

    // Jump timeline right into the start of Defender's counterattack
    sim.t = sim.counterStart;
  }

  skipAll() {
    if (!this._sim) return;
    this._finish();
  }

  _finish() {
    this._clearTimers();
    if (this._rafId) {
      cancelAnimationFrame(this._rafId);
      this._rafId = null;
    }
    if (this._keyHandler) {
      window.removeEventListener('keydown', this._keyHandler, true);
      this._keyHandler = null;
    }
    if (this._overlayEl) {
      this._overlayEl.classList.remove('open');
    }
    if (this._sim) {
      this._sim.done = true;
    }
    this._sim = null;
    const done = this._resolveActive;
    this._resolveActive = null;
    if (done) done();
  }

  _frame(ts) {
    if (!this._sim) return;
    if (!this._lastTs) this._lastTs = ts;
    const dt = Math.min(0.05, (ts - this._lastTs) / 1000);
    this._lastTs = ts;

    this._update(dt);
    if (!this._sim) return; // Completed inside _update
    this._render();
    this._rafId = requestAnimationFrame(nextTs => this._frame(nextTs));
  }

  _applyCasualties(squad, countToKill, isLeft, instant = false) {
    let killed = 0;
    for (let i = squad.bodies.length - 1; i >= 0 && killed < countToKill; i--) {
      const b = squad.bodies[i];
      if (b.alive && !b.dying) {
        b.alive = false;
        b.dying = !instant;
        b.deathT = instant ? 1 : 0;
        if (instant) b.alpha = 0;
        else {
          this._spawnParticles(b.x, b.y - 26, 'smoke', 10, isLeft ? -1 : 1);
          this._spawnParticles(b.x, b.y - 26, 'sparks', 6, isLeft ? -1 : 1);
        }
        killed++;
      }
    }
  }

  _createAmbientMotes(bgKey, x0, w) {
    const motes = [];
    const count = bgKey === 'water' ? 12 : 14;
    for (let i = 0; i < count; i++) {
      motes.push({
        x: x0 + Math.random() * w,
        y: 78 + Math.random() * (CANVAS_H - 110),
        vx: bgKey === 'forest' ? (10 + Math.random() * 14) :
            bgKey === 'mountain_gold' || bgKey === 'mountain_plain' ? (32 + Math.random() * 28) :
            bgKey === 'settlement' ? (-6 + Math.random() * 12) :
            (12 + Math.random() * 16),
        vy: bgKey === 'forest' ? (14 + Math.random() * 14) :
            bgKey === 'settlement' ? -(16 + Math.random() * 18) :
            bgKey === 'water' ? 0 :
            (-4 + Math.random() * 8),
        size: 2.5 + Math.random() * 4.5,
        phase: Math.random() * Math.PI * 2,
        tint: i % 3
      });
    }
    return motes;
  }

  _spawnParticles(x, y, kind, count = 10, dir = 1) {
    const sim = this._sim;
    if (!sim) return;
    for (let i = 0; i < count; i++) {
      const a = Math.random() * Math.PI * 2;
      const spd = 45 + Math.random() * 140;
      let color = '#fef08a';
      let r = 4 + Math.random() * 4;
      let life = 0.35 + Math.random() * 0.2;
      let vyBias = -30;
      let grav = 240;

      if (kind === 'dust') {
        color = 'rgba(226, 206, 166, 0.85)'; r = 7 + Math.random() * 9; life = 0.45 + Math.random() * 0.25; vyBias = -55; grav = 40;
      } else if (kind === 'water') {
        color = 'rgba(186, 240, 255, 0.9)'; r = 4 + Math.random() * 5; life = 0.35 + Math.random() * 0.2; vyBias = -110; grav = 380;
      } else if (kind === 'sparks') {
        color = i % 2 === 0 ? '#fef08a' : '#fb923c'; r = 3 + Math.random() * 3.5; life = 0.28 + Math.random() * 0.18; vyBias = -60; grav = 220;
      } else if (kind === 'armor') {
        color = i % 2 === 0 ? '#f8fafc' : '#93c5fd'; r = 2.6 + Math.random() * 2.8; life = 0.24 + Math.random() * 0.16; vyBias = -95; grav = 280;
      } else if (kind === 'rubble') {
        color = i % 3 === 0 ? '#94a3b8' : (i % 3 === 1 ? '#cbd5e1' : '#78716c'); r = 5 + Math.random() * 6; life = 0.55 + Math.random() * 0.25; vyBias = -160; grav = 480;
      } else if (kind === 'fire') {
        color = i % 2 === 0 ? '#f97316' : '#fde047'; r = 6 + Math.random() * 8; life = 0.32 + Math.random() * 0.22; vyBias = -90; grav = -40;
      } else if (kind === 'smoke') {
        color = 'rgba(241, 245, 249, 0.88)'; r = 10 + Math.random() * 14; life = 0.52 + Math.random() * 0.25; vyBias = -65; grav = -25;
      } else if (kind === 'hitpuff') {
        color = i % 2 === 0 ? 'rgba(255, 247, 237, 0.78)' : 'rgba(226, 214, 194, 0.72)'; r = 8 + Math.random() * 10; life = 0.34 + Math.random() * 0.18; vyBias = -45; grav = -15;
      }
      sim.particles.push({
        x, y,
        vx: Math.cos(a) * spd + dir * (kind === 'sparks' || kind === 'armor' ? 75 : 15),
        vy: Math.sin(a) * spd * 0.65 + vyBias,
        r, color, age: 0, life, grav
      });
    }
  }

  _spawnVolley() {
    const sim = this._sim;
    if (!sim) return;
    const cfg = sim.cfg;
    const uId = cfg.att.unit;
    const projType = cfg.projectileType || 'arrow';
    const living = sim.attSquad.bodies.filter(b => b.alive);
    const targets = sim.defSquad.bodies.filter(b => b.alive);
    if (living.length === 0 || targets.length === 0) return;

    const count = cfg.att.isBuilding ? 5 : living.length;
    for (let i = 0; i < count; i++) {
      const src = living[i % living.length];
      const tgt = targets[i % targets.length];
      const sx = src.x + 28;
      const sy = cfg.att.isBuilding ? src.y - 115 + (i % 3) * 14 : src.y - 52;
      const ex = tgt.x + (Math.random() - 0.5) * 34;
      const ey = tgt.y - (cfg.def.isBuilding ? 72 : 36) + (Math.random() - 0.5) * 26;
      const delay = i * 0.032;
      const dur = Math.max(0.18, (sim.projDur || (projType === 'boulder' ? 0.44 : (projType === 'bolt' ? 0.28 : 0.36))) - delay * 0.5);
      const arcH = projType === 'boulder' ? 165 : (projType === 'bolt' ? 28 : (projType === 'stone' ? 105 : 88));
      sim.projectiles.push({
        type: projType,
        incendiary: cfg.incendiary && (cfg.att.isBuilding || UNIT_TYPES[uId]?.unitClass === 'siege'),
        sx, sy, ex, ey,
        age: -delay, dur, arcH,
        landed: false
      });
    }
  }

  _update(dt) {
    const sim = this._sim;
    if (!sim) return;

    if (sim.hitstop > 0) {
      sim.hitstop = Math.max(0, sim.hitstop - dt);
      return;
    }

    sim.t += dt;
    sim.shakeL = Math.max(0, sim.shakeL - dt * 28);
    sim.shakeR = Math.max(0, sim.shakeR - dt * 28);

    const cfg = sim.cfg;
    const attU = !cfg.att.isBuilding ? UNIT_TYPES[cfg.att.unit] : null;
    const defU = !cfg.def.isBuilding ? UNIT_TYPES[cfg.def.unit] : null;
    const t = sim.t;
    const SFX_PREROLL = 0.05;

    const isRam = !cfg.att.isBuilding && cfg.att.unit === 'ram';
    const isChargeUnit = !cfg.att.isBuilding && (cfg.att.unit === 'cavalry' || cfg.att.unit === 'scout');
    const isMountedAtt = !cfg.att.isBuilding && (cfg.att.unit === 'cavalry' || cfg.att.unit === 'cavalry_archer' || cfg.att.unit === 'scout');
    const attRigid = cfg.att.isBuilding || attU?.unitClass === 'siege' || cfg.att.unit === 'wagon';

    // --- Act 1: Attacker Entrance cue (mounted hooves, siege roll, or terrain-matched footstep march) ---
    if (!sim.flags.enterStarted && sim.enterDur > 0 && t >= sim.enterStart) {
      sim.flags.enterStarted = true;
      if (isMountedAtt) {
        unitAudio.playCombatSfx('cavalry', { volume: 0.36 });
      } else if (attRigid) {
        unitAudio.playCombatSfx('siege_launch', { volume: 0.32, rateScale: 0.78 });
      } else {
        unitAudio.playTerrainMarchSfx(cfg.att.bgKey, { volume: 0.70 });
      }
    }

    // --- Act 2: Attacker Launch / Movement SFX (pre-rolled 50ms so peak locks to motion onset / arm snap) ---
    if (!sim.flags.launchSfx && t >= Math.max(sim.enterEnd, sim.launchT - SFX_PREROLL)) {
      sim.flags.launchSfx = true;
      unitAudio.playCombatLaunchSfx(cfg.att.unit, cfg.att.isBuilding);
    }

    // Visual charge dust / ranged volley spawn locked to actionStart & launchT
    if (!sim.flags.chargeStarted && t >= sim.actionStart) {
      sim.flags.chargeStarted = true;
      if (!sim.isRanged) {
        for (const b of sim.attSquad.bodies) {
          this._spawnParticles(b.x, b.y - 4, cfg.att.bgKey === 'water' ? 'water' : 'dust', 5, -1);
        }
      }
    }
    if (sim.isRanged && !sim.flags.volleySpawned && t >= sim.launchT) {
      sim.flags.volleySpawned = true;
      this._spawnVolley();
      if (attU?.unitClass === 'siege') {
        for (const b of sim.attSquad.bodies) this._spawnParticles(b.x, b.y - 10, 'dust', 10, -1);
      }
    }

    for (const b of sim.attSquad.bodies) {
      if (!b.alive) continue;
      let dx = 0, dy = 0, rot = 0, sx = 1, sy = 1;
      if (!attRigid) sy = 1 + Math.sin(t * 4.5 + b.phase) * 0.018;

      if (sim.enterDur > 0 && t < sim.enterStart) {
        // Hold off-screen left until curtain opens
        dx = b.enterOffsetX;
      } else if (sim.enterDur > 0 && t < sim.enterEnd) {
        // Advance Wars entrance: march / gallop / roll into formation from off-screen left
        const p = Math.min(1, (t - sim.enterStart) / sim.enterDur);
        const ease = 1 - Math.pow(1 - p, 2.2);
        dx = b.enterOffsetX * (1 - ease);
        if (attRigid) {
          dy = 0;
          rot = 0;
          if (Math.random() < 0.24) {
            this._spawnParticles(b.homeX + dx - 30, b.homeY - 4, cfg.att.bgKey === 'water' ? 'water' : 'dust', 1, -1);
          }
        } else if (isMountedAtt) {
          dy = -Math.abs(Math.sin(p * Math.PI * 4 + b.phase)) * 15 * (1 - p * 0.3);
          rot = 0.06 * (1 - p * 0.5);
          if (Math.random() < 0.22) {
            this._spawnParticles(b.homeX + dx - 18, b.homeY - 3, cfg.att.bgKey === 'water' ? 'water' : 'dust', 1, -1);
          }
        } else {
          dy = -Math.abs(Math.sin(p * Math.PI * 5 + b.phase)) * 10 * (1 - p * 0.25);
          rot = 0.05 * (1 - p * 0.5);
          if (Math.random() < 0.14) {
            this._spawnParticles(b.homeX + dx - 10, b.homeY - 3, cfg.att.bgKey === 'water' ? 'water' : 'dust', 1, -1);
          }
        }
      } else if (t >= sim.actionStart && t < sim.strike1End) {
        if (isRam) {
          const reach = Math.max(80, (PANE_W - 62) - b.homeX);
          if (t < sim.hit1T) {
            const p = Math.min(1, Math.max(0, (t - sim.actionStart) / (sim.hit1T - sim.actionStart)));
            const accel = p * p * (1.35 - 0.35 * p);
            dx = reach * Math.min(1, accel);
            if (p > 0 && Math.random() < 0.35) {
              this._spawnParticles(b.homeX + dx - 38, b.homeY - 4, cfg.att.bgKey === 'water' ? 'water' : 'dust', 1, -1);
            }
          } else {
            const p = Math.min(1, (t - sim.hit1T) / (sim.strike1End - sim.hit1T));
            const ease = 1 - Math.pow(1 - p, 2);
            dx = reach * (1 - ease);
            if (p < 0.22) {
              const c = Math.sin((p / 0.22) * Math.PI);
              sx = 1 - 0.07 * c;
              sy = 1 + 0.04 * c;
            }
          }
        } else if (sim.isRanged && !cfg.att.isBuilding) {
          const isHeavySiegeRanged = cfg.att.unit === 'catapult' || cfg.att.unit === 'trebuchet';
          if (t < sim.launchT) {
            const p = Math.max(0, (t - sim.actionStart) / Math.max(0.05, sim.launchT - sim.actionStart));
            if (isHeavySiegeRanged) {
              // Deep timber compression & tension rattle before arm snap
              dx = -5 * p + Math.sin(t * 78) * 1.8 * p;
              rot = -0.04 * p;
              sx = 1 + 0.04 * p;
              sy = 1 - 0.05 * p;
            } else {
              dx = -11 * p + Math.sin(t * 70) * 1.6;
              rot = -0.08 * p;
              sx = 1 - 0.05 * p; sy = 1 + 0.05 * p;
            }
          } else if (t < sim.launchT + 0.26) {
            const p = (t - sim.launchT) / 0.26;
            const rec = Math.sin(p * Math.PI);
            if (isHeavySiegeRanged) {
              // Heavy wheeled recoil kickback & counterweight rock
              dx = -24 * rec;
              dy = -6 * Math.sin(p * Math.PI) * (1 - p);
              rot = -0.10 * rec;
              sx = 1 - 0.06 * rec;
              sy = 1 + 0.07 * rec;
            } else {
              dx = -18 * rec;
              rot = -0.14 * rec;
              sx = 1 + 0.1 * rec; sy = 1 - 0.07 * rec;
            }
          }
        } else if (!sim.isRanged) {
          const maxReach = Math.max(40, (PANE_W - 46) - b.homeX);
          const reach = Math.min(maxReach + 18, isChargeUnit ? 175 : 135);
          const lungeDur = 0.14;
          if (t < sim.hit1T - lungeDur) {
            const p = Math.min(1, Math.max(0, (t - sim.actionStart) / Math.max(0.1, sim.hit1T - lungeDur - sim.actionStart)));
            dx = reach * 0.72 * p;
            dy = -Math.abs(Math.sin(p * Math.PI * (isChargeUnit ? 3 : 4) + b.phase)) * (isChargeUnit ? 18 : 13);
            rot = (isChargeUnit ? 0.08 : 0.05) + Math.sin(p * Math.PI * 6) * 0.05;
          } else if (t < sim.hit1T) {
            const p = (t - (sim.hit1T - lungeDur)) / lungeDur;
            dx = reach * (0.64 + 0.42 * p);
            dy = -Math.sin(p * Math.PI) * 14;
            rot = 0.2 * p;
            sx = 1 + 0.15 * p; sy = 1 - 0.1 * p;
          } else {
            const p = Math.min(1, (t - sim.hit1T) / (sim.strike1End - sim.hit1T));
            const ease = 1 - Math.pow(1 - p, 2);
            dx = reach * 1.06 * (1 - ease);
            dy = -Math.abs(Math.sin(p * Math.PI * 2)) * 8;
            rot = 0.14 * (1 - ease);
          }
        }
      }
      b.x = b.homeX + dx;
      b.y = b.homeY + dy;
      b.rot = rot;
      b.scaleX = sx;
      b.scaleY = sy;
    }

    // Impact 1 SFX (pre-rolled 50ms so transient peak hits dead-on at hit1T)
    if (!sim.flags.impact1Sfx && t >= sim.hit1T - SFX_PREROLL) {
      sim.flags.impact1Sfx = true;
      unitAudio.playCombatImpactSfx(cfg.att.unit, cfg.def.unit, {
        isTower: cfg.att.isBuilding,
        isBuilding: cfg.def.isBuilding,
        isIncendiary: cfg.incendiary
      });
    }

    // Impact 1 visual trigger
    if (!sim.flags.hit1 && t >= sim.hit1T) {
      sim.flags.hit1 = true;
      const heavy = attU?.unitClass === 'siege' || cfg.att.unit === 'knight' || cfg.att.unit === 'axeman' || cfg.att.unit === 'cavalry';
      sim.hitstop = heavy ? 0.06 : 0.035;
      sim.shakeR = heavy ? 14 : 9;
      if (cfg.def.endHp <= 0) {
        this._schedule(() => unitAudio.playCombatSfx('defeat', { volume: 0.72 }), 90);
      }

      const defArmored = !cfg.def.isBuilding && cfg.def.endHp > 0 && (cfg.def.armorTier !== 'base' || cfg.def.terrainStars >= 3);
      for (const b of sim.defSquad.bodies) {
        if (!b.alive) continue;
        b.flash = 1;
        const iy = b.y - (cfg.def.isBuilding ? 88 : 38);
        sim.impacts.push({ x: b.x, y: iy, r: (cfg.def.isBuilding ? 64 : 36) * Math.min(1.5, b.scale), fiery: cfg.incendiary, age: 0, life: 0.30 });
        if (cfg.def.isBuilding) {
          this._spawnParticles(b.x, iy, 'rubble', 18, 1);
          this._spawnParticles(b.x, iy, 'hitpuff', 10, 1);
          if (cfg.incendiary) this._spawnParticles(b.x, iy, 'fire', 16, 1);
        } else {
          this._spawnParticles(b.x, iy, cfg.incendiary ? 'fire' : 'sparks', heavy ? 10 : 6, 1);
          this._spawnParticles(b.x, iy, 'hitpuff', 5, 1);
          if (defArmored) this._spawnParticles(b.x - 12, iy, 'armor', 5, -1);
          if (cfg.def.bgKey === 'water') this._spawnParticles(b.x, b.y - 6, 'water', 8, 1);
        }
      }
      if (!sim.isRanged && !isRam) {
        const style = (cfg.att.unit === 'spearman' || cfg.att.unit === 'cavalry')
          ? 'thrust'
          : (cfg.att.unit === 'axeman' || cfg.att.unit === 'knight')
          ? 'cleave'
          : 'slash';
        for (const target of sim.defSquad.bodies.filter(b => b.alive).slice(0, 3)) {
          sim.slashes.push({ x: target.x - 10, y: target.y - 42, dir: 1, style, age: 0, life: 0.28 });
        }
      }

      const kills = sim.defSquad.startBodies - sim.defSquad.endBodies;
      this._applyCasualties(sim.defSquad, kills, false, false);
      sim.floaters.push({ x: PANE_W + DIV_W + PANE_W * 0.48, y: CANVAS_H * 0.46, text: `-${cfg.damage}`, color: '#ef4444', age: 0, life: 1.25, scale: 1.25 });
    }

    if (sim.flags.hit1) {
      const p = Math.min(1, (t - sim.hit1T) / 0.42);
      sim.defDispHp = cfg.def.startHp + (cfg.def.endHp - cfg.def.startHp) * p;
    }

    // --- Act 4: Defender Counterattack ---
    if (sim.hasCounter && t >= sim.counterStart - SFX_PREROLL && !sim.flags.counterLaunchSfx) {
      sim.flags.counterLaunchSfx = true;
      if (cfg.def.unit === 'cavalry' || cfg.def.unit === 'scout') {
        unitAudio.playCombatSfx('cavalry', { volume: 0.72 });
      } else if (cfg.def.unit === 'ram') {
        unitAudio.playCombatSfx('siege_launch', { volume: 0.56, rateScale: 0.82 });
      }
    }

    if (sim.hasCounter && t >= sim.counterStart) {
      if (!sim.flags.counterStarted) {
        sim.flags.counterStarted = true;
        this._updateHintText();
        for (const b of sim.defSquad.bodies) {
          if (b.alive) this._spawnParticles(b.x, b.y - 4, cfg.def.bgKey === 'water' ? 'water' : 'dust', 5, 1);
        }
      }
      const isDefRam = cfg.def.unit === 'ram';
      const isDefCharge = cfg.def.unit === 'cavalry' || cfg.def.unit === 'scout';
      const defReturnDur = Math.max(0.34, sim.strike2End - sim.hit2T);
      for (const b of sim.defSquad.bodies) {
        if (!b.alive) continue;
        let dx = 0, dy = 0, rot = 0, sx = 1, sy = 1;
        const distToDiv = Math.max(40, b.homeX - (PANE_W + DIV_W + 46));
        const reach = Math.min(distToDiv + 18, isDefCharge ? 170 : 130);
        if (t >= sim.strike2End) {
          // Hold cleanly in formation during outro
          sy = isDefRam ? 1 : 1 + Math.sin(t * 4.2 + b.phase) * 0.018;
        } else if (isDefRam) {
          if (t < sim.hit2T) {
            const p = Math.min(1, (t - sim.counterStart) / (sim.hit2T - sim.counterStart));
            dx = -reach * (p * p);
          } else {
            const p = Math.min(1, (t - sim.hit2T) / defReturnDur);
            dx = -reach * (1 - p);
          }
        } else if (t < sim.hit2T - 0.13) {
          const p = Math.min(1, (t - sim.counterStart) / (sim.hit2T - sim.counterStart - 0.13));
          dx = -reach * 0.72 * p;
          dy = -Math.abs(Math.sin(p * Math.PI * 3 + b.phase)) * 14;
          rot = -0.07;
        } else if (t < sim.hit2T) {
          const p = (t - (sim.hit2T - 0.13)) / 0.13;
          dx = -reach * (0.64 + 0.42 * p);
          dy = -Math.sin(p * Math.PI) * 14;
          rot = -0.2 * p;
          sx = 1 + 0.15 * p; sy = 1 - 0.1 * p;
        } else {
          const p = Math.min(1, (t - sim.hit2T) / defReturnDur);
          const ease = 1 - Math.pow(1 - p, 2);
          dx = -reach * 1.06 * (1 - ease);
          dy = -Math.abs(Math.sin(p * Math.PI * 2)) * 7;
          rot = -0.14 * (1 - ease);
        }
        b.x = b.homeX + dx;
        b.y = b.homeY + dy;
        b.rot = rot;
        b.scaleX = sx;
        b.scaleY = sy;
      }

      if (!sim.flags.impact2Sfx && t >= sim.hit2T - SFX_PREROLL) {
        sim.flags.impact2Sfx = true;
        unitAudio.playCombatImpactSfx(cfg.def.unit, cfg.att.unit, {
          isTower: false,
          isBuilding: false,
          isIncendiary: false
        });
      }

      if (!sim.flags.hit2 && t >= sim.hit2T) {
        sim.flags.hit2 = true;
        sim.hitstop = 0.05;
        sim.shakeL = 11;
        if (cfg.att.endHp <= 0) {
          this._schedule(() => unitAudio.playCombatSfx('defeat', { volume: 0.72 }), 90);
        }
        const style = (cfg.def.unit === 'spearman' || cfg.def.unit === 'cavalry')
          ? 'thrust'
          : (cfg.def.unit === 'axeman' || cfg.def.unit === 'knight')
          ? 'cleave'
          : 'slash';
        const attArmored = cfg.att.endHp > 0 && (cfg.att.armorTier !== 'base' || cfg.att.terrainStars >= 3);
        for (const b of sim.attSquad.bodies) {
          if (!b.alive) continue;
          b.flash = 1;
          sim.impacts.push({ x: b.x, y: b.y - 38, r: 34 * b.scale, fiery: false, age: 0, life: 0.28 });
          this._spawnParticles(b.x, b.y - 36, 'sparks', 8, -1);
          this._spawnParticles(b.x, b.y - 36, 'hitpuff', 5, -1);
          if (attArmored) this._spawnParticles(b.x + 12, b.y - 36, 'armor', 5, 1);
        }
        if (!isDefRam) {
          for (const target of sim.attSquad.bodies.filter(b => b.alive).slice(0, 3)) {
            sim.slashes.push({ x: target.x + 10, y: target.y - 42, dir: -1, style, age: 0, life: 0.28 });
          }
        }
        const attKills = sim.attSquad.startBodies - sim.attSquad.endBodies;
        this._applyCasualties(sim.attSquad, attKills, true, false);
        sim.floaters.push({ x: PANE_W * 0.52, y: CANVAS_H * 0.46, text: `-${cfg.counterDamage}`, color: '#fb923c', age: 0, life: 1.25, scale: 1.2 });
      }

      if (sim.flags.hit2) {
        const p = Math.min(1, (t - sim.hit2T) / 0.42);
        sim.attDispHp = cfg.att.startHp + (cfg.att.endHp - cfg.att.startHp) * p;
      }
    }

    // Drift per-pane terrain ambient motes smoothly
    for (const [motes, x0] of [[sim.ambientL, 0], [sim.ambientR, PANE_W + DIV_W]]) {
      if (!motes) continue;
      for (const m of motes) {
        m.x += m.vx * dt;
        m.y += m.vy * dt;
        if (m.x > x0 + PANE_W + 12) m.x = x0 - 10;
        if (m.x < x0 - 12) m.x = x0 + PANE_W + 10;
        if (m.y > CANVAS_H - 18) m.y = 76;
        if (m.y < 72) m.y = CANVAS_H - 22;
      }
    }

    // Idle, recoil, and dying motion
    for (const [squad, isLeft, sideCfg, uDef] of [
      [sim.attSquad, true, cfg.att, attU],
      [sim.defSquad, false, cfg.def, defU]
    ]) {
      const isBldg = Boolean(sideCfg.isBuilding);
      const isRigid = isBldg || uDef?.unitClass === 'siege' || sideCfg.unit === 'wagon';
      for (const b of squad.bodies) {
        if (b.flash > 0) b.flash = Math.max(0, b.flash - dt * 4.8);
        if (b.dying) {
          b.deathT = Math.min(1, b.deathT + dt * 2.2);
          if (isBldg) {
            b.x = b.homeX + Math.sin(b.deathT * 52) * 7 * (1 - b.deathT);
            b.y = b.homeY + b.deathT * 26;
            b.rot = 0;
            b.scaleX = 1 + b.deathT * 0.08;
            b.scaleY = Math.max(0.25, 1 - b.deathT * 0.65);
            b.alpha = Math.max(0, 1 - b.deathT * 1.1);
          } else {
            const dir = isLeft ? -1 : 1;
            b.x = b.homeX + dir * b.deathT * 52;
            b.y = b.homeY - Math.sin(b.deathT * Math.PI) * 34 + b.deathT * 14;
            b.rot = dir * b.deathT * 0.85;
            b.alpha = Math.max(0, 1 - b.deathT * 1.15);
          }
          if (b.deathT >= 1) b.dying = false;
        } else if (b.alive && !isLeft && (!sim.hasCounter || t < sim.counterStart)) {
          if (isBldg) {
            b.x = b.homeX + (b.flash > 0 ? Math.sin(t * 95) * 8 * b.flash : 0);
            b.y = b.homeY;
            b.rot = 0;
            b.scaleX = 1;
            b.scaleY = 1;
          } else {
            const kb = b.flash > 0 ? Math.sin(b.flash * Math.PI) * 16 : 0;
            b.x = b.homeX + kb;
            b.y = b.homeY;
            b.rot = b.flash > 0 ? (isRigid ? 0.04 : 0.12) * b.flash : 0;
            b.scaleX = 1;
            b.scaleY = isRigid ? 1 : 1 + Math.sin(t * 4.2 + b.phase) * 0.018;
          }
        } else if (b.alive && isLeft && b.flash > 0) {
          b.x = b.homeX - Math.sin(b.flash * Math.PI) * 16;
          b.rot = (isRigid ? -0.04 : -0.12) * b.flash;
        }
      }
    }

    // Projectiles
    for (const p of sim.projectiles) {
      p.age += dt;
      if (p.age > 0 && p.age < p.dur && p.incendiary && Math.random() < 0.75) {
        const f = p.age / p.dur;
        const px = p.sx + (p.ex - p.sx) * f;
        const py = p.sy + (p.ey - p.sy) * f - Math.sin(f * Math.PI) * p.arcH;
        sim.particles.push({
          x: px, y: py,
          vx: (Math.random() - 0.5) * 35, vy: -30 - Math.random() * 40,
          r: 5 + Math.random() * 5, color: Math.random() < 0.5 ? '#f97316' : '#fde047',
          age: 0, life: 0.25, grav: -20
        });
      }
      if (!p.landed && p.age >= p.dur) {
        p.landed = true;
        if (p.type === 'boulder') {
          this._spawnParticles(p.ex, p.ey, 'rubble', 18, 1);
          this._spawnParticles(p.ex, p.ey, 'smoke', 10, 1);
          if (p.incendiary) this._spawnParticles(p.ex, p.ey, 'fire', 18, 1);
        } else if (p.type === 'arrow' || p.type === 'bolt') {
          sim.stuckArrows.push({ x: p.ex, y: p.ey + 18, angle: 0.35 + (Math.random() - 0.5) * 0.25, isBolt: p.type === 'bolt', age: 0 });
          this._spawnParticles(p.ex, p.ey, 'sparks', 4, 1);
        } else {
          this._spawnParticles(p.ex, p.ey, 'dust', 6, 1);
        }
      }
    }
    sim.projectiles = sim.projectiles.filter(p => !p.landed);

    for (const s of sim.slashes) s.age += dt;
    sim.slashes = sim.slashes.filter(s => s.age < s.life);

    for (const imp of sim.impacts) imp.age += dt;
    sim.impacts = sim.impacts.filter(imp => imp.age < imp.life);

    for (const pt of sim.particles) {
      pt.age += dt;
      pt.x += pt.vx * dt;
      pt.y += pt.vy * dt;
      pt.vy += pt.grav * dt;
    }
    sim.particles = sim.particles.filter(pt => pt.age < pt.life);

    for (const fl of sim.floaters) {
      fl.age += dt;
      fl.y -= 36 * dt;
    }
    sim.floaters = sim.floaters.filter(fl => fl.age < fl.life);

    if (sim.t >= sim.totalT) {
      this._finish();
    }
  }

  _drawAmbientLayer(x0, w, bgKey, motes, t) {
    if (!motes || motes.length === 0) return;
    const ctx = this._ctx;
    ctx.save();
    for (const m of motes) {
      if (bgKey === 'forest') {
        // Gently tumbling forest leaves
        const swayX = Math.sin(t * 2.4 + m.phase) * 7;
        ctx.save();
        ctx.translate(m.x + swayX, m.y);
        ctx.rotate(t * 1.6 + m.phase);
        ctx.fillStyle = m.tint === 0 ? 'rgba(134, 239, 172, 0.55)' : (m.tint === 1 ? 'rgba(253, 224, 71, 0.45)' : 'rgba(74, 222, 128, 0.48)');
        ctx.beginPath();
        ctx.ellipse(0, 0, m.size * 1.25, m.size * 0.55, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      } else if (bgKey === 'water') {
        // Shimmering horizontal sunlight glints across the river surface
        const wy = CANVAS_H * 0.62 + ((m.y - 78) / (CANVAS_H - 110)) * (CANVAS_H * 0.34);
        const pulse = 0.25 + 0.55 * (0.5 + 0.5 * Math.sin(t * 3.6 + m.phase));
        ctx.fillStyle = `rgba(224, 247, 255, ${pulse * 0.48})`;
        ctx.fillRect(m.x - m.size * 3, wy, m.size * 6, 2);
      } else if (bgKey === 'settlement') {
        // Warm rising brazier embers & soft hearth motes
        const flicker = 0.4 + 0.6 * (0.5 + 0.5 * Math.sin(t * 6.5 + m.phase));
        ctx.fillStyle = m.tint === 0 ? `rgba(251, 146, 60, ${flicker * 0.68})` : `rgba(254, 240, 138, ${flicker * 0.52})`;
        ctx.beginPath();
        ctx.arc(m.x + Math.sin(t * 2 + m.phase) * 5, m.y, m.size * 0.48, 0, Math.PI * 2);
        ctx.fill();
      } else if (bgKey === 'mountain_gold' || bgKey === 'mountain_plain') {
        // Brisk highland wind streaks & occasional gold ore twinkle
        ctx.strokeStyle = bgKey === 'mountain_gold' && m.tint === 0
          ? 'rgba(253, 224, 71, 0.32)'
          : 'rgba(226, 232, 240, 0.22)';
        ctx.lineWidth = 1.4;
        ctx.beginPath();
        ctx.moveTo(m.x - m.size * 4, m.y);
        ctx.lineTo(m.x + m.size * 4, m.y - 2);
        ctx.stroke();
      } else {
        // Prairie & Meadow Orchard: drifting sunlit golden pollen motes
        const pulse = 0.35 + 0.45 * (0.5 + 0.5 * Math.sin(t * 2.8 + m.phase));
        ctx.fillStyle = `rgba(254, 249, 195, ${pulse * 0.55})`;
        ctx.beginPath();
        ctx.arc(m.x, m.y + Math.sin(t * 1.9 + m.phase) * 4, m.size * 0.45, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    ctx.restore();
  }

  _drawGlint(x, y, r, alpha, color = '#fef9c3') {
    if (alpha <= 0.02) return;
    const ctx = this._ctx;
    ctx.save();
    ctx.translate(x, y);
    ctx.globalAlpha = Math.min(1, alpha);
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.moveTo(0, -r);
    ctx.quadraticCurveTo(r * 0.16, -r * 0.16, r, 0);
    ctx.quadraticCurveTo(r * 0.16, r * 0.16, 0, r);
    ctx.quadraticCurveTo(-r * 0.16, r * 0.16, -r, 0);
    ctx.quadraticCurveTo(-r * 0.16, -r * 0.16, 0, -r);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }

  _drawUnitMicroFx(b, side, isLeft, sim, drawX, drawY, baseSize) {
    if (!b.alive) return;
    const ctx = this._ctx;
    const t = sim.t;
    const dir = isLeft ? 1 : -1;
    const u = side.unit;

    // Attacker ranged weapon wind-up & release micro-FX
    if (isLeft && sim.isRanged) {
      if (u === 'archer' || u === 'cavalry_archer') {
        if (t >= sim.actionStart && t < sim.launchT) {
          const p = (t - sim.actionStart) / Math.max(0.05, sim.launchT - sim.actionStart);
          this._drawGlint(drawX + baseSize * 0.34, drawY - baseSize * 0.50, 7 + p * 8, 0.35 + p * 0.65, '#fef08a');
        } else if (t >= sim.launchT && t < sim.launchT + 0.18) {
          const p = (t - sim.launchT) / 0.18;
          ctx.save();
          ctx.strokeStyle = `rgba(254, 243, 199, ${(1 - p) * 0.85})`;
          ctx.lineWidth = (1 - p) * 3.5;
          ctx.beginPath();
          ctx.arc(drawX + baseSize * 0.24, drawY - baseSize * 0.48, 12 + p * 22, -Math.PI * 0.36, Math.PI * 0.36);
          ctx.stroke();
          ctx.restore();
        }
      } else if (u === 'slinger') {
        if (t >= sim.actionStart && t < sim.launchT) {
          const p = (t - sim.actionStart) / Math.max(0.05, sim.launchT - sim.actionStart);
          const cx = drawX + baseSize * 0.04;
          const cy = drawY - baseSize * 0.86;
          const rx = baseSize * 0.20;
          const ry = baseSize * 0.08;
          const ang = t * 28 + b.phase;
          ctx.save();
          ctx.strokeStyle = `rgba(253, 230, 138, ${0.45 + p * 0.4})`;
          ctx.lineWidth = 2.2;
          ctx.beginPath();
          ctx.ellipse(cx, cy, rx, ry, -0.15, 0, Math.PI * 2);
          ctx.stroke();
          ctx.fillStyle = '#e7e5e4';
          ctx.beginPath();
          ctx.arc(cx + Math.cos(ang) * rx, cy + Math.sin(ang) * ry, 4.2, 0, Math.PI * 2);
          ctx.fill();
          ctx.restore();
        }
      } else if (u === 'catapult' || u === 'trebuchet') {
        if (t >= sim.actionStart && t < sim.launchT && sim.cfg.incendiary) {
          const p = (t - sim.actionStart) / Math.max(0.05, sim.launchT - sim.actionStart);
          const fx = drawX - baseSize * 0.22;
          const fy = drawY - baseSize * 0.66;
          const rg = ctx.createRadialGradient(fx, fy, 2, fx, fy, 18 + p * 12);
          rg.addColorStop(0, `rgba(254, 240, 138, ${0.55 + p * 0.35})`);
          rg.addColorStop(0.55, `rgba(249, 115, 22, ${0.38 + p * 0.3})`);
          rg.addColorStop(1, 'rgba(249, 115, 22, 0)');
          ctx.save();
          ctx.fillStyle = rg;
          ctx.beginPath();
          ctx.arc(fx, fy, 18 + p * 12, 0, Math.PI * 2);
          ctx.fill();
          ctx.restore();
        } else if (t >= sim.launchT && t < sim.launchT + 0.22) {
          // Sweeping throwing-arm motion-blur whip arc
          const p = (t - sim.launchT) / 0.22;
          ctx.save();
          ctx.strokeStyle = `rgba(254, 243, 199, ${(1 - p) * 0.78})`;
          ctx.lineWidth = (1 - p) * 9;
          ctx.lineCap = 'round';
          ctx.beginPath();
          ctx.arc(drawX + baseSize * 0.02, drawY - baseSize * 0.42, baseSize * 0.44, -Math.PI * 0.88, -Math.PI * 0.28 + p * 0.2);
          ctx.stroke();
          ctx.strokeStyle = `rgba(217, 119, 6, ${(1 - p) * 0.55})`;
          ctx.lineWidth = (1 - p) * 4;
          ctx.beginPath();
          ctx.arc(drawX + baseSize * 0.02, drawY - baseSize * 0.42, baseSize * 0.38, -Math.PI * 0.85, -Math.PI * 0.3);
          ctx.stroke();
          ctx.restore();
        }
      } else if (u === 'ballista') {
        if (t >= sim.actionStart && t < sim.launchT) {
          const p = (t - sim.actionStart) / Math.max(0.05, sim.launchT - sim.actionStart);
          this._drawGlint(drawX + baseSize * 0.36, drawY - baseSize * 0.44, 7 + p * 8, 0.35 + p * 0.6, '#e2e8f0');
        } else if (t >= sim.launchT && t < sim.launchT + 0.16) {
          const p = (t - sim.launchT) / 0.16;
          ctx.save();
          ctx.strokeStyle = `rgba(254, 240, 138, ${(1 - p) * 0.85})`;
          ctx.lineWidth = (1 - p) * 4;
          ctx.beginPath();
          ctx.moveTo(drawX + baseSize * 0.20, drawY - baseSize * 0.64);
          ctx.lineTo(drawX + baseSize * 0.42 + p * 14, drawY - baseSize * 0.45);
          ctx.lineTo(drawX + baseSize * 0.20, drawY - baseSize * 0.26);
          ctx.stroke();
          ctx.restore();
        }
      } else if (u === 'tower' && side.isBuilding) {
        if (t >= sim.launchT && t < sim.launchT + 0.26) {
          const p = (t - sim.launchT) / 0.26;
          const a = Math.sin(p * Math.PI);
          this._drawGlint(drawX + baseSize * 0.12, drawY - baseSize * 0.68, 12 * a + 4, a * 0.9, '#fef08a');
          this._drawGlint(drawX + baseSize * 0.18, drawY - baseSize * 0.56, 10 * a + 3, a * 0.8, '#fde047');
        }
      }
      return;
    }

    // Melee & Mounted kinetic micro-FX (both Attacker Phase 1 and Defender Phase 2)
    const isAttackingNow = isLeft
      ? (t >= sim.actionStart && t < sim.hit1T)
      : (sim.hasCounter && t >= sim.counterStart && t < sim.hit2T);
    const isInLunge = isLeft
      ? (t >= sim.hit1T - 0.15 && t <= sim.hit1T + 0.04)
      : (sim.hasCounter && t >= sim.hit2T - 0.14 && t <= sim.hit2T + 0.04);

    if ((u === 'cavalry' || u === 'scout') && isAttackingNow) {
      // Sleek horizontal speed-lines trailing behind charging mounts
      ctx.save();
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.34)';
      ctx.lineWidth = 2;
      ctx.lineCap = 'round';
      for (let k = 0; k < 3; k++) {
        const ly = drawY - baseSize * (0.28 + k * 0.18);
        const lx = drawX - dir * (baseSize * 0.32 + ((t * 180 + k * 23) % 28));
        ctx.beginPath();
        ctx.moveTo(lx, ly);
        ctx.lineTo(lx - dir * (22 + k * 8), ly);
        ctx.stroke();
      }
      ctx.restore();
    }

    if (u === 'ram') {
      const impT = isLeft ? sim.hit1T : sim.hit2T;
      if (t >= impT && t < impT + 0.22) {
        const p = (t - impT) / 0.22;
        ctx.save();
        ctx.strokeStyle = `rgba(254, 243, 199, ${(1 - p) * 0.85})`;
        ctx.lineWidth = (1 - p) * 5;
        ctx.beginPath();
        ctx.arc(drawX + dir * baseSize * 0.44, drawY - baseSize * 0.36, 14 + p * 34, -Math.PI * 0.45, Math.PI * 0.45, !isLeft);
        ctx.stroke();
        ctx.restore();
      }
    } else if (isInLunge && !side.isBuilding) {
      // Steel weapon-tip glint right at strike apex
      this._drawGlint(drawX + dir * baseSize * 0.38, drawY - baseSize * 0.46, 12, 0.85, '#fef9c3');
    }
  }

  _drawPane(x0, w, side, squad, isLeft, shake) {
    const ctx = this._ctx;
    const sim = this._sim;
    const sxOff = shake > 0 ? (Math.random() - 0.5) * shake : 0;
    const syOff = shake > 0 ? (Math.random() - 0.5) * shake * 0.7 : 0;

    ctx.save();
    ctx.beginPath();
    ctx.rect(x0, 0, w, CANVAS_H);
    ctx.clip();

    // 1. LAYER 1: Side-View Terrain Backdrop
    const bgEntry = this._loadImage(`${this.battleAssetsBase}/${side.bgMeta.bg}_${side.variant}.jpg`);
    if (bgEntry.ready && bgEntry.img) {
      ctx.save();
      ctx.translate(x0 + w / 2 + sxOff * 0.5, CANVAS_H / 2 + syOff * 0.5);
      if (!isLeft) ctx.scale(-1, 1);
      const drawSize = Math.max(w, CANVAS_H) + 20;
      ctx.drawImage(bgEntry.img, -drawSize / 2, -drawSize / 2, drawSize, drawSize);
      ctx.restore();
    } else {
      ctx.fillStyle = '#38bdf8';
      ctx.fillRect(x0, 0, w, CANVAS_H);
    }

    // 1.5. Living Terrain Atmosphere (leaves, golden pollen, wind streaks, water glints, settlement embers)
    this._drawAmbientLayer(x0, w, side.bgKey, isLeft ? sim.ambientL : sim.ambientR, sim.t);

    // Background structure when a unit is standing on a friendly building
    if (side.bgBuildingType && !side.isBuilding && side.bgBuildingType !== 'wall' && side.bgBuildingType !== 'gate') {
      const bUrl = `${this.spritesBase}/${getBuildingSpriteFilename(side.faction, side.bgBuildingType)}`;
      const bEntry = this._loadImage(bUrl);
      if (bEntry.ready && bEntry.img) {
        ctx.save();
        ctx.globalAlpha = 0.92;
        const bw = 160;
        const bh = 160;
        const bx = isLeft ? x0 + 30 : x0 + w - bw - 30;
        const by = CANVAS_H * 0.25;
        ctx.drawImage(bEntry.img, bx + sxOff * 0.65, by + syOff * 0.65, bw, bh);
        ctx.restore();
      }
    }

    // Animated wading ripples on water tiles
    if (side.bgKey === 'water') {
      ctx.save();
      for (const b of squad.bodies) {
        if (!b.alive && !b.dying) continue;
        const pulse = (sim.t * 1.8 + b.phase) % 1;
        ctx.strokeStyle = `rgba(224, 247, 255, ${(1 - pulse) * 0.65 * b.alpha})`;
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.ellipse(b.x + sxOff, b.y - 4 + syOff, (22 + pulse * 18) * b.scale, (6 + pulse * 5) * b.scale, 0, 0, Math.PI * 2);
        ctx.stroke();
      }
      ctx.restore();
    }

    // 2. LAYER 2: Depth-Sorted Squad Bodies or Grounded Building
    const sprEntry = this._loadImage(this._getSpriteUrl(side));
    const wallEntry = (side.unit === 'wall' || side.unit === 'gate')
      ? this._loadImage(`${this.spritesBase}/building_wall_straight.png`)
      : null;
    const isBldg = Boolean(side.isBuilding);
    const anchorY = (side.unit === 'wall' || side.unit === 'gate') ? 0.68 : (isBldg ? 0.92 : 0.88);
    const sorted = [...squad.bodies].sort((a, b) => a.y - b.y);

    for (const b of sorted) {
      if (b.alpha <= 0.01) continue;
      const baseSize = 114 * b.scale;
      const drawX = b.x + sxOff;
      const drawY = b.y + syOff;

      // Ground shadow for units only — omitted for buildings so structures stay grounded
      if (!isBldg) {
        ctx.save();
        ctx.globalAlpha = b.alpha * (side.bgKey === 'water' ? 0.24 : 0.34);
        ctx.fillStyle = side.bgKey === 'water' ? '#0e7490' : '#0f172a';
        ctx.beginPath();
        ctx.ellipse(drawX, b.homeY - 3 + syOff, baseSize * 0.3, baseSize * 0.09, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }

      if (sprEntry.ready && sprEntry.img) {
        ctx.save();
        ctx.globalAlpha = b.alpha;
        ctx.translate(drawX, drawY);
        ctx.rotate(b.rot);
        const flip = isLeft ? 1 : -1;
        ctx.scale(flip * b.scaleX, b.scaleY);

        if (side.bgKey === 'water' && !isBldg) {
          ctx.beginPath();
          ctx.rect(-baseSize, -baseSize * 1.1, baseSize * 2, baseSize * 1.02);
          ctx.clip();
        }

        const drawSpriteWithFlash = (img, ox, oy, wDraw, hDraw) => {
          ctx.drawImage(img, ox, oy, wDraw, hDraw);
          if (b.flash > 0.05 && this._tintCtx) {
            const tc = this._tintCtx;
            tc.globalCompositeOperation = 'source-over';
            tc.clearRect(0, 0, 160, 160);
            tc.drawImage(img, 0, 0, 160, 160);
            tc.globalCompositeOperation = 'source-atop';
            tc.fillStyle = `rgba(255, 220, 200, ${Math.min(0.75, b.flash * 0.75)})`;
            tc.fillRect(0, 0, 160, 160);
            tc.globalCompositeOperation = 'source-over';
            ctx.drawImage(this._tintCanvas, ox, oy, wDraw, hDraw);
          }
        };

        if (side.unit === 'wall' || side.unit === 'gate') {
          // Seamless edge-to-edge tiling across full pane width (with shake margin)
          const wallImg = (wallEntry && wallEntry.ready && wallEntry.img) ? wallEntry.img : sprEntry.img;
          const segW = 248;
          const segH = 248;
          const oy = -segH * anchorY;
          const step = segW - 2;
          drawSpriteWithFlash(wallImg, -segW * 0.5 - step, oy, segW, segH);
          drawSpriteWithFlash(wallImg, -segW * 0.5 + step, oy, segW, segH);
          drawSpriteWithFlash(sprEntry.img, -segW * 0.5, oy, segW, segH);
        } else {
          drawSpriteWithFlash(sprEntry.img, -baseSize * 0.5, -baseSize * anchorY, baseSize, baseSize);
        }
        ctx.restore();

        // Weapon-specific procedural micro-FX layered crisply over each unit
        this._drawUnitMicroFx(b, side, isLeft, sim, drawX, drawY, baseSize);
      }
    }

    // Stuck arrows in defender ground
    if (!isLeft && sim.stuckArrows.length > 0) {
      ctx.save();
      for (const sa of sim.stuckArrows) {
        ctx.save();
        ctx.translate(sa.x + sxOff, sa.y + syOff);
        ctx.rotate(sa.angle);
        ctx.strokeStyle = sa.isBolt ? '#451a03' : '#78350f';
        ctx.lineWidth = sa.isBolt ? 3.5 : 2.5;
        ctx.beginPath();
        ctx.moveTo(-22, 0); ctx.lineTo(4, 0);
        ctx.stroke();
        ctx.strokeStyle = '#fef3c7';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(-18, 0); ctx.lineTo(-24, -4);
        ctx.moveTo(-18, 0); ctx.lineTo(-24, 4);
        ctx.stroke();
        ctx.restore();
      }
      ctx.restore();
    }

    // 3. LAYER 3: Foreground Cover Overlay (with subtle parallax)
    if (side.bgMeta.fg) {
      const fgEntry = this._loadImage(`${this.battleAssetsBase}/${side.bgMeta.fg}_${side.variant}.png`);
      if (fgEntry.ready && fgEntry.img) {
        ctx.save();
        ctx.translate(x0 + w / 2 + sxOff * 1.25, CANVAS_H / 2 + syOff * 1.25);
        if (!isLeft) ctx.scale(-1, 1);
        const drawSize = Math.max(w, CANVAS_H) + 12;
        ctx.drawImage(fgEntry.img, -drawSize / 2, -drawSize / 2 + 6, drawSize, drawSize);
        ctx.restore();
      }
    }

    // Top contrast vignette for HUD banners
    const grad = ctx.createLinearGradient(0, 0, 0, 92);
    grad.addColorStop(0, 'rgba(15, 23, 42, 0.58)');
    grad.addColorStop(1, 'rgba(15, 23, 42, 0)');
    ctx.fillStyle = grad;
    ctx.fillRect(x0, 0, w, 92);

    ctx.restore();
  }

  _drawHud() {
    const ctx = this._ctx;
    const sim = this._sim;
    const cfg = sim.cfg;

    const drawSideHud = (side, dispHp, isLeft) => {
      const f = FACTIONS[side.faction] || FACTIONS.greeks;
      const labelName = side.isBuilding
        ? (BUILDING_TYPES[side.unit]?.name || side.unit)
        : (UNIT_TYPES[side.unit]?.name || side.unit);
      const uDef = !side.isBuilding ? UNIT_TYPES[side.unit] : null;
      const tName = TERRAIN_TYPES[side.terrainId]?.name || side.bgMeta.name;
      const stars = side.terrainStars ?? 0;
      const x0 = isLeft ? 10 : PANE_W + DIV_W + 10;
      const bw = PANE_W - 20;

      ctx.save();
      ctx.fillStyle = 'rgba(15, 23, 42, 0.86)';
      ctx.strokeStyle = f.color;
      ctx.lineWidth = 2.5;
      roundRect(ctx, x0, 10, bw, 62, 10);
      ctx.fill();
      ctx.stroke();

      const pEntry = f.portrait ? this._loadImage(`${this.spritesBase}/${f.portrait}`) : null;
      const px = isLeft ? x0 + 6 : x0 + bw - 56;
      if (pEntry && pEntry.ready && pEntry.img) {
        ctx.save();
        roundRect(ctx, px, 16, 50, 50, 7);
        ctx.clip();
        ctx.drawImage(pEntry.img, px, 16, 50, 50);
        ctx.restore();
        ctx.strokeStyle = f.colorLight || '#fde68a';
        ctx.lineWidth = 1.5;
        roundRect(ctx, px, 16, 50, 50, 7);
        ctx.stroke();
      }

      const tx = isLeft ? x0 + 64 : x0 + bw - 64;
      ctx.textAlign = isLeft ? 'left' : 'right';
      ctx.fillStyle = '#f8fafc';
      ctx.font = 'bold 14px system-ui, sans-serif';
      const tierTag = (uDef?.visualTiers?.length > 1 && side.armorTier && side.armorTier !== 'base')
        ? ` · ${side.armorTier.toUpperCase()}`
        : '';
      ctx.fillText(`${labelName}${tierTag}`, tx, 28);

      ctx.fillStyle = f.colorLight || '#fde68a';
      ctx.font = '600 11.5px system-ui, sans-serif';
      const starStr = stars > 0 ? '★'.repeat(Math.min(5, stars)) : '0★';
      ctx.fillText(`${tName}  ${starStr}`, tx, 44);

      const barW = bw - 140;
      const barX = isLeft ? x0 + 64 : x0 + bw - 64 - barW;
      const barY = 53;
      const hpRatio = Math.max(0, Math.min(1, dispHp / Math.max(1, side.maxHp)));
      ctx.fillStyle = '#1e293b';
      roundRect(ctx, barX, barY, barW, 11, 4);
      ctx.fill();
      ctx.fillStyle = hpRatio > 0.5 ? '#22c55e' : (hpRatio > 0.25 ? '#eab308' : '#ef4444');
      if (hpRatio > 0) {
        roundRect(ctx, barX, barY, Math.max(6, barW * hpRatio), 11, 4);
        ctx.fill();
      }

      const hpX = isLeft ? x0 + bw - 12 : x0 + 12;
      ctx.textAlign = isLeft ? 'right' : 'left';
      ctx.fillStyle = '#ffffff';
      ctx.font = '900 22px system-ui, sans-serif';
      ctx.fillText(`${Math.ceil(dispHp)}`, hpX, 58);
      ctx.fillStyle = '#94a3b8';
      ctx.font = '700 10px system-ui, sans-serif';
      ctx.fillText('HP', hpX, 34);
      ctx.restore();
    };

    drawSideHud(cfg.att, sim.attDispHp, true);
    drawSideHud(cfg.def, sim.defDispHp, false);

    if (cfg.strikeTag) {
      ctx.save();
      ctx.font = 'bold 12px system-ui, sans-serif';
      const tw = ctx.measureText(cfg.strikeTag).width + 24;
      const px = CANVAS_W / 2 - tw / 2;
      const py = CANVAS_H - 34;
      ctx.fillStyle = 'rgba(15, 23, 42, 0.86)';
      ctx.strokeStyle = '#f59e0b';
      ctx.lineWidth = 1.5;
      roundRect(ctx, px, py, tw, 24, 12);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#fde68a';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(cfg.strikeTag, CANVAS_W / 2, py + 12);
      ctx.restore();
    }

    if (sim.flags.hit1 && cfg.def.endHp <= 0) {
      this._drawDestroyedStamp(PANE_W + DIV_W + PANE_W / 2, CANVAS_H * 0.56);
    }
    if (sim.flags.hit2 && cfg.att.endHp <= 0) {
      this._drawDestroyedStamp(PANE_W / 2, CANVAS_H * 0.56);
    }
  }

  _drawDestroyedStamp(cx, cy) {
    const ctx = this._ctx;
    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(-0.08);
    ctx.fillStyle = 'rgba(153, 27, 27, 0.9)';
    ctx.strokeStyle = '#fecaca';
    ctx.lineWidth = 3;
    roundRect(ctx, -96, -24, 192, 48, 8);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#ffffff';
    ctx.font = '900 22px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('DESTROYED!', 0, 1);
    ctx.restore();
  }

  _drawVfxOverlays() {
    const ctx = this._ctx;
    const sim = this._sim;

    // Organic radial impact starbursts & shockwave rings
    for (const imp of sim.impacts) {
      const p = imp.age / imp.life;
      const inv = 1 - p;
      ctx.save();
      ctx.translate(imp.x, imp.y);
      const rad = imp.r * (0.45 + p * 0.85);
      const rg = ctx.createRadialGradient(0, 0, 0, 0, 0, rad);
      rg.addColorStop(0, imp.fiery ? `rgba(254, 240, 138, ${inv * 0.85})` : `rgba(255, 251, 235, ${inv * 0.8})`);
      rg.addColorStop(0.45, imp.fiery ? `rgba(249, 115, 22, ${inv * 0.55})` : `rgba(253, 186, 116, ${inv * 0.4})`);
      rg.addColorStop(1, 'rgba(255, 255, 255, 0)');
      ctx.fillStyle = rg;
      ctx.beginPath();
      ctx.arc(0, 0, rad, 0, Math.PI * 2);
      ctx.fill();

      ctx.strokeStyle = imp.fiery ? `rgba(251, 146, 60, ${inv * 0.8})` : `rgba(254, 243, 199, ${inv * 0.7})`;
      ctx.lineWidth = Math.max(1, 3.5 * inv);
      ctx.beginPath();
      ctx.arc(0, 0, imp.r * (0.28 + p * 0.95), 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }

    // Projectiles flying across divider
    for (const p of sim.projectiles) {
      if (p.age < 0) continue;
      const f = Math.min(1, p.age / p.dur);
      const gx = p.sx + (p.ex - p.sx) * f;
      const gy = p.sy + (p.ey - p.sy) * f;
      const py = gy - Math.sin(f * Math.PI) * p.arcH;

      if (p.type === 'boulder' || p.type === 'stone') {
        const r = p.type === 'boulder' ? 16 : 7;
        ctx.save();
        ctx.translate(gx, py);
        ctx.rotate(f * Math.PI * 5);
        if (p.incendiary) {
          ctx.shadowColor = '#f97316';
          ctx.shadowBlur = 18;
        }
        ctx.fillStyle = p.incendiary ? '#ea580c' : (p.type === 'boulder' ? '#94a3b8' : '#a8a29e');
        ctx.strokeStyle = '#1e293b';
        ctx.lineWidth = 2.5;
        ctx.beginPath();
        ctx.arc(0, 0, r, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = p.incendiary ? '#fef08a' : '#e2e8f0';
        ctx.beginPath();
        ctx.arc(-r * 0.3, -r * 0.3, r * 0.35, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      } else {
        const f2 = Math.min(1, f + 0.04);
        const nx = p.sx + (p.ex - p.sx) * f2;
        const ny = p.sy + (p.ey - p.sy) * f2 - Math.sin(f2 * Math.PI) * p.arcH;
        const ang = Math.atan2(ny - py, nx - gx);
        const isBolt = p.type === 'bolt';

        ctx.save();
        ctx.translate(gx, py);
        ctx.rotate(ang);
        if (p.incendiary) { ctx.shadowColor = '#f97316'; ctx.shadowBlur = 12; }
        ctx.strokeStyle = isBolt ? '#451a03' : '#78350f';
        ctx.lineWidth = isBolt ? 5 : 3;
        ctx.beginPath();
        ctx.moveTo(isBolt ? -26 : -18, 0);
        ctx.lineTo(isBolt ? 18 : 14, 0);
        ctx.stroke();

        ctx.fillStyle = p.incendiary ? '#fde047' : '#f8fafc';
        ctx.strokeStyle = '#0f172a';
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.moveTo(isBolt ? 28 : 21, 0);
        ctx.lineTo(isBolt ? 11 : 8, isBolt ? -7 : -4.5);
        ctx.lineTo(isBolt ? 11 : 8, isBolt ? 7 : 4.5);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();

        ctx.strokeStyle = '#fef3c7';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(isBolt ? -18 : -13, 0); ctx.lineTo(isBolt ? -28 : -20, -5);
        ctx.moveTo(isBolt ? -18 : -13, 0); ctx.lineTo(isBolt ? -28 : -20, 5);
        ctx.stroke();
        ctx.restore();
      }
    }

    // Melee slashes & spear thrusts
    for (const s of sim.slashes) {
      const p = s.age / s.life;
      ctx.save();
      ctx.translate(s.x, s.y);
      ctx.globalAlpha = 1 - p;
      if (s.style === 'thrust') {
        ctx.strokeStyle = '#fef08a';
        ctx.lineWidth = (1 - p) * 7;
        ctx.lineCap = 'round';
        for (let k = -1; k <= 1; k++) {
          ctx.beginPath();
          ctx.moveTo(-36 * s.dir, k * 14);
          ctx.lineTo((24 + p * 36) * s.dir, k * 10);
          ctx.stroke();
        }
      } else if (s.style === 'cleave') {
        ctx.scale(s.dir, 1);
        ctx.strokeStyle = '#fb923c';
        ctx.lineWidth = (1 - p * 0.4) * 14;
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.arc(-4, 0, 38 + p * 26, -Math.PI * 0.56, Math.PI * 0.56);
        ctx.stroke();
        ctx.strokeStyle = '#fef9c3';
        ctx.lineWidth = (1 - p * 0.4) * 6;
        ctx.beginPath();
        ctx.arc(-4, 0, 38 + p * 26, -Math.PI * 0.52, Math.PI * 0.52);
        ctx.stroke();
      } else {
        ctx.scale(s.dir, 1);
        ctx.strokeStyle = '#fef08a';
        ctx.lineWidth = (1 - p * 0.45) * 9;
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.arc(0, 0, 32 + p * 22, -Math.PI * 0.45, Math.PI * 0.45);
        ctx.stroke();
      }
      ctx.restore();
    }

    // Particles
    for (const pt of sim.particles) {
      const p = pt.age / pt.life;
      ctx.save();
      ctx.globalAlpha = Math.max(0, 1 - p);
      ctx.fillStyle = pt.color;
      ctx.beginPath();
      ctx.arc(pt.x, pt.y, pt.r * (1 - p * 0.25), 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    // Floating Damage Numbers
    for (const fl of sim.floaters) {
      const p = fl.age / fl.life;
      ctx.save();
      ctx.globalAlpha = p < 0.7 ? 1 : (1 - p) / 0.3;
      ctx.font = `900 ${Math.round(34 * fl.scale)}px system-ui, sans-serif`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.lineWidth = 6;
      ctx.strokeStyle = '#0f172a';
      ctx.strokeText(fl.text, fl.x, fl.y);
      ctx.fillStyle = fl.color;
      ctx.fillText(fl.text, fl.x, fl.y);
      ctx.restore();
    }
  }

  _render() {
    const ctx = this._ctx;
    const sim = this._sim;
    if (!ctx || !sim) return;

    ctx.clearRect(0, 0, CANVAS_W, CANVAS_H);
    const introP = Math.min(1, sim.t / 0.22);
    const easeIntro = 1 - Math.pow(1 - introP, 3);

    ctx.save();
    if (introP < 1) {
      const clipH = CANVAS_H * easeIntro;
      ctx.beginPath();
      ctx.rect(0, (CANVAS_H - clipH) / 2, CANVAS_W, clipH);
      ctx.clip();
    }

    this._drawPane(0, PANE_W, sim.cfg.att, sim.attSquad, true, sim.shakeL);
    this._drawPane(PANE_W + DIV_W, PANE_W, sim.cfg.def, sim.defSquad, false, sim.shakeR);

    // Center metallic beveled divider
    const dGrad = ctx.createLinearGradient(PANE_W, 0, PANE_W + DIV_W, 0);
    dGrad.addColorStop(0, '#0f172a');
    dGrad.addColorStop(0.5, '#cbd5e1');
    dGrad.addColorStop(1, '#0f172a');
    ctx.fillStyle = dGrad;
    ctx.fillRect(PANE_W, 0, DIV_W, CANVAS_H);

    // Center VS Emblem
    ctx.save();
    ctx.fillStyle = '#0f172a';
    ctx.strokeStyle = '#f59e0b';
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.arc(CANVAS_W / 2, 41, 16, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#fde68a';
    ctx.font = '900 11px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('VS', CANVAS_W / 2, 42);
    ctx.restore();

    this._drawVfxOverlays();
    this._drawHud();
    ctx.restore();
  }
}

export const battleTheater = new BattleTheater();
