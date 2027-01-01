// Unit Vocal Bark Audio Manager for Empire Wars
// Uses Web Audio API (with HTML5 Audio fallback), shuffle-bag variety,
// subtle pitch jitter, and rapid-click cooldown for natural, non-repetitive playback.
import { FACTIONS, UNIT_TYPES } from './constants.js?v=20261229b';

const STORAGE_KEY = 'empire_wars_sfx_enabled';
export const VOCAL_VARIANTS = [1, 2, 3, 4, 5, 6];
const ARCHETYPES = ['civilian', 'infantry', 'cavalry', 'siege'];
const TRIGGERS = ['select', 'move'];

export const ARCHETYPE_BY_UNIT_CLASS = {
  civilian: 'civilian',
  soldier: 'infantry',
  stable: 'cavalry',
  siege: 'siege'
};

export function getUnitVocalArchetype(unitType) {
  if (!unitType) return null;
  if (unitType === 'wagon') return 'cavalry';
  const def = UNIT_TYPES[unitType];
  if (!def) return null;
  return ARCHETYPE_BY_UNIT_CLASS[def.unitClass] || null;
}

export function getUnitVocalFilename(factionId, unitType, trigger, variant = 1) {
  const faction = FACTIONS[factionId];
  const archetype = getUnitVocalArchetype(unitType);
  if (!faction || !archetype) return null;
  if (trigger !== 'select' && trigger !== 'move') return null;
  const v = VOCAL_VARIANTS.includes(variant) ? variant : 1;
  return `sfx_${faction.spritePrefix}_${archetype}_${trigger}_${v}.mp3`;
}

/**
 * Draws the next clip variant from a Fisher-Yates shuffle bag for `key`.
 * Plays every variant once before reshuffling, and guarantees the first clip
 * of a freshly shuffled bag never matches the last clip of the previous bag.
 */
export function drawFromShuffleBag(key, bagMap, lastPlayedMap, rng = Math.random) {
  let bag = bagMap.get(key);
  if (!bag || bag.length === 0) {
    bag = [...VOCAL_VARIANTS];
    for (let i = bag.length - 1; i > 0; i--) {
      const j = Math.floor(rng() * (i + 1));
      [bag[i], bag[j]] = [bag[j], bag[i]];
    }
    const prev = lastPlayedMap.get(key);
    // Avoid back-to-back repeat across bag boundary (next drawn item is bag[bag.length - 1])
    if (prev !== undefined && bag.length > 1 && bag[bag.length - 1] === prev) {
      const swapIdx = Math.floor(rng() * (bag.length - 1));
      [bag[bag.length - 1], bag[swapIdx]] = [bag[swapIdx], bag[bag.length - 1]];
    }
    bagMap.set(key, bag);
  }
  const chosen = bag.pop();
  lastPlayedMap.set(key, chosen);
  return chosen;
}

/**
 * Computes a subtle ±4% playback rate jitter (0.96–1.04) so repeated clips feel organic.
 */
export function computePitchJitter(jitter = 0.04, rng = Math.random) {
  return 1 + (rng() * 2 - 1) * jitter;
}

export class UnitAudioManager {
  constructor({
    basePath = './assets/audio/',
    volume = 0.85,
    pitchJitter = 0.04,
    rapidSelectWindowMs = 1100,
    rapidSelectPlayChance = 0.75
  } = {}) {
    this.basePath = basePath;
    this.volume = volume;
    this.pitchJitter = pitchJitter;
    this.rapidSelectWindowMs = rapidSelectWindowMs;
    this.rapidSelectPlayChance = rapidSelectPlayChance;
    this.enabled = this._loadEnabled();
    this._ctx = null;
    this._gainNode = null;
    this._bufferCache = new Map();
    this._inFlight = new Map();
    this._htmlCache = new Map();
    this._shuffleBags = new Map();
    this._lastVariant = new Map();
    this._lastSelectPlayTs = 0;
    this._activeSource = null;
    this._activeHtmlAudio = null;
    this._playSeq = 0;

    this._installUnlockListeners();
  }

  _loadEnabled() {
    try {
      if (typeof localStorage === 'undefined') return true;
      const stored = localStorage.getItem(STORAGE_KEY);
      return stored === null ? true : stored !== 'false';
    } catch {
      return true;
    }
  }

  _installUnlockListeners() {
    if (typeof window === 'undefined') return;
    const unlock = () => {
      this.unlock();
    };
    window.addEventListener('pointerdown', unlock, { passive: true });
    window.addEventListener('touchstart', unlock, { passive: true });
    window.addEventListener('click', unlock, { passive: true });
    window.addEventListener('keydown', unlock, { passive: true });
  }

  _ensureContext() {
    if (this._ctx) return this._ctx;
    if (typeof window === 'undefined') return null;
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return null;
    try {
      this._ctx = new AudioCtx();
      this._gainNode = this._ctx.createGain();
      this._gainNode.gain.value = this.volume;
      this._gainNode.connect(this._ctx.destination);
      return this._ctx;
    } catch {
      return null;
    }
  }

  unlock() {
    const ctx = this._ensureContext();
    if (ctx && ctx.state === 'suspended') {
      ctx.resume().catch(() => {});
    }
  }

  setEnabled(enabled) {
    this.enabled = Boolean(enabled);
    if (!this.enabled) {
      this.stop();
    } else {
      this.unlock();
    }
    try {
      if (typeof localStorage !== 'undefined') {
        localStorage.setItem(STORAGE_KEY, String(this.enabled));
      }
    } catch {
      // Ignore storage errors in private browsing modes
    }
    return this.enabled;
  }

  toggleEnabled() {
    return this.setEnabled(!this.enabled);
  }

  stop() {
    if (this._activeSource) {
      try {
        this._activeSource.stop();
        this._activeSource.disconnect();
      } catch {
        // Ignore already-stopped source
      }
      this._activeSource = null;
    }
    if (this._activeHtmlAudio) {
      try {
        this._activeHtmlAudio.pause();
        this._activeHtmlAudio.currentTime = 0;
      } catch {
        // Ignore audio state errors
      }
      this._activeHtmlAudio = null;
    }
  }

  async _loadBuffer(src) {
    if (this._bufferCache.has(src)) return this._bufferCache.get(src);
    if (this._inFlight.has(src)) return this._inFlight.get(src);

    const ctx = this._ensureContext();
    if (!ctx || typeof fetch === 'undefined') return null;

    const promise = fetch(src)
      .then(res => {
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        return res.arrayBuffer();
      })
      .then(arr => ctx.decodeAudioData(arr))
      .then(buf => {
        this._bufferCache.set(src, buf);
        this._inFlight.delete(src);
        return buf;
      })
      .catch(() => {
        this._inFlight.delete(src);
        return null;
      });

    this._inFlight.set(src, promise);
    return promise;
  }

  preloadFaction(factionId) {
    if (!this.enabled || typeof fetch === 'undefined') return;
    const faction = FACTIONS[factionId];
    if (!faction) return;
    for (const arch of ARCHETYPES) {
      for (const trig of TRIGGERS) {
        for (const v of VOCAL_VARIANTS) {
          const src = `${this.basePath}sfx_${faction.spritePrefix}_${arch}_${trig}_${v}.mp3`;
          this._loadBuffer(src);
        }
      }
    }
  }

  _playHtmlFallback(src, playbackRate) {
    if (typeof Audio === 'undefined') return;
    let clip = this._htmlCache.get(src);
    if (!clip) {
      clip = new Audio(src);
      clip.preload = 'auto';
      this._htmlCache.set(src, clip);
    }
    this.stop();
    clip.volume = this.volume;
    try {
      clip.playbackRate = playbackRate;
      clip.currentTime = 0;
    } catch {
      // Ignore if metadata not loaded yet
    }
    this._activeHtmlAudio = clip;
    const p = clip.play();
    if (p && typeof p.catch === 'function') {
      p.catch(() => {});
    }
  }

  playUnitVocal(state, unit, trigger) {
    if (!this.enabled || !state || !unit) return null;
    if (typeof window === 'undefined') return null;

    // Gentle cooldown on rapid consecutive unit selections so rapid clicking feels organic
    if (trigger === 'select') {
      const now = Date.now();
      if (
        now - this._lastSelectPlayTs < this.rapidSelectWindowMs &&
        Math.random() > this.rapidSelectPlayChance
      ) {
        return null;
      }
      this._lastSelectPlayTs = now;
    }

    const factionId = state.players?.[unit.team]?.faction;
    const archetype = getUnitVocalArchetype(unit.type);
    if (!factionId || !archetype) return null;

    const key = `${factionId}:${archetype}:${trigger}`;
    const variant = drawFromShuffleBag(key, this._shuffleBags, this._lastVariant);
    const filename = getUnitVocalFilename(factionId, unit.type, trigger, variant);
    if (!filename) return null;

    const src = `${this.basePath}${filename}`;
    const playbackRate = computePitchJitter(this.pitchJitter);
    const seq = ++this._playSeq;
    const ctx = this._ensureContext();

    if (ctx) {
      if (ctx.state === 'suspended') {
        ctx.resume().catch(() => {});
      }
      const cached = this._bufferCache.get(src);
      if (cached) {
        this._playDecodedBuffer(ctx, cached, playbackRate);
      } else {
        this._loadBuffer(src).then(buf => {
          if (!this.enabled || seq !== this._playSeq) return;
          if (buf) {
            this._playDecodedBuffer(ctx, buf, playbackRate);
          } else {
            this._playHtmlFallback(src, playbackRate);
          }
        });
      }
    } else {
      this._playHtmlFallback(src, playbackRate);
    }
    return filename;
  }

  _playDecodedBuffer(ctx, buffer, playbackRate = 1) {
    this.stop();
    try {
      const source = ctx.createBufferSource();
      source.buffer = buffer;
      source.playbackRate.value = playbackRate;
      source.connect(this._gainNode || ctx.destination);
      source.onended = () => {
        if (this._activeSource === source) {
          this._activeSource = null;
        }
      };
      this._activeSource = source;
      source.start(0);
    } catch {
      // Ignore playback errors
    }
  }

  preloadCombatSfx() {
    if (!this.enabled || typeof fetch === 'undefined') return;
    for (const cat of [...COMBAT_SFX_CATEGORIES, ...TERRAIN_MARCH_SFX_CATEGORIES]) {
      for (const v of getCombatSfxVariants(cat)) {
        this._loadBuffer(`${this.basePath}sfx_combat_${cat}_${v}.mp3`);
      }
    }
  }

  /**
   * Plays a polyphonic combat/march Foley SFX (does not interrupt unit vocals or overlapping impacts),
   * rotating across available variants without back-to-back repeats and with subtle ±4% pitch jitter.
   */
  playCombatSfx(category, { volume = 0.85, jitter = true, rateScale = 1 } = {}) {
    if (!this.enabled || typeof window === 'undefined') return null;
    if (!COMBAT_SFX_CATEGORIES.includes(category) && !TERRAIN_MARCH_SFX_CATEGORIES.includes(category)) {
      return null;
    }

    const variants = getCombatSfxVariants(category);
    const key = `combat:${category}`;
    const prev = this._lastVariant.get(key) || 0;
    const pool = variants.length > 1 ? variants.filter(v => v !== prev) : variants;
    const variant = pool[Math.floor(Math.random() * pool.length)];
    this._lastVariant.set(key, variant);

    const filename = getCombatSfxFilename(category, variant);
    const src = `${this.basePath}${filename}`;
    const playbackRate = (jitter ? computePitchJitter(this.pitchJitter) : 1) * rateScale;
    const gainVal = Math.max(0, Math.min(1, volume * this.volume));
    const ctx = this._ensureContext();

    if (ctx) {
      if (ctx.state === 'suspended') {
        ctx.resume().catch(() => {});
      }
      const playBuf = buf => {
        if (!this.enabled || !buf) return;
        try {
          const source = ctx.createBufferSource();
          source.buffer = buf;
          source.playbackRate.value = playbackRate;
          const g = ctx.createGain();
          g.gain.value = gainVal;
          source.connect(g).connect(ctx.destination);
          source.start(0);
        } catch {
          // Ignore playback errors
        }
      };
      const cached = this._bufferCache.get(src);
      if (cached) {
        playBuf(cached);
      } else {
        this._loadBuffer(src).then(buf => {
          if (buf) playBuf(buf);
          else this._playCombatHtmlFallback(src, gainVal, playbackRate);
        });
      }
    } else {
      this._playCombatHtmlFallback(src, gainVal, playbackRate);
    }
    return filename;
  }

  playTerrainMarchSfx(bgKey, { volume = 0.68, jitter = true, rateScale = 1 } = {}) {
    const category = getTerrainMarchSfxCategory(bgKey);
    return this.playCombatSfx(category, { volume, jitter, rateScale });
  }

  _playCombatHtmlFallback(src, volume, playbackRate) {
    if (typeof Audio === 'undefined') return;
    try {
      const clip = new Audio(src);
      clip.volume = Math.max(0, Math.min(1, volume));
      clip.playbackRate = playbackRate;
      const p = clip.play();
      if (p && typeof p.catch === 'function') p.catch(() => {});
    } catch {
      // Ignore audio errors
    }
  }

  playCombatLaunchSfx(unitType, isTower = false) {
    if (unitType === 'cavalry_archer') {
      this.playCombatSfx('cavalry', { volume: 0.45 });
      return this.playCombatSfx('arrow', { volume: 0.88 });
    }
    if (isTower || unitType === 'archer') {
      return this.playCombatSfx('arrow', { volume: 0.88 });
    }
    if (unitType === 'slinger') {
      // Crisp high-pitched air-whoosh without dedicated sling audio
      return this.playCombatSfx('arrow', { volume: 0.38, rateScale: 1.28 });
    }
    if (unitType === 'ballista') return this.playCombatSfx('ballista', { volume: 0.92 });
    if (unitType === 'catapult' || unitType === 'trebuchet') {
      return this.playCombatSfx('siege_launch', { volume: 0.92 });
    }
    if (unitType === 'ram') {
      // Deep timber rolling/creak as the battering ram accelerates across the battlefield
      return this.playCombatSfx('siege_launch', { volume: 0.56, rateScale: 0.82 });
    }
    if (unitType === 'cavalry' || unitType === 'scout') {
      return this.playCombatSfx('cavalry', { volume: 0.82 });
    }
    return null;
  }

  playCombatImpactSfx(attUnitType, defUnitType, { isTower = false, isBuilding = false, isIncendiary = false } = {}) {
    const attDef = !isTower ? UNIT_TYPES[attUnitType] : null;
    if (isIncendiary && (isTower || attDef?.unitClass === 'siege')) {
      this.playCombatSfx('fire', { volume: 0.92 });
      if (attUnitType === 'catapult' || attUnitType === 'trebuchet' || isBuilding) {
        setTimeout(() => this.playCombatSfx('siege_impact', { volume: 0.65 }), 55);
      }
      return 'fire';
    }
    if (attUnitType === 'catapult' || attUnitType === 'trebuchet' || attUnitType === 'ram') {
      return this.playCombatSfx('siege_impact', { volume: 0.96 });
    }
    if (attUnitType === 'slinger') {
      return this.playCombatSfx('siege_impact', { volume: 0.30, rateScale: 1.52 });
    }
    if (attUnitType === 'spearman' || attUnitType === 'cavalry' || attUnitType === 'scout') {
      return this.playCombatSfx('spear', { volume: 0.9 });
    }
    if (!isTower && attDef && !attDef.ranged) {
      return this.playCombatSfx('blade', { volume: 0.9 });
    }
    if (isBuilding && attUnitType === 'ballista') {
      return this.playCombatSfx('siege_impact', { volume: 0.58 });
    }
    return null;
  }
}

export const COMBAT_SFX_CATEGORIES = [
  'blade',
  'spear',
  'cavalry',
  'arrow',
  'ballista',
  'siege_launch',
  'siege_impact',
  'fire',
  'defeat'
];

export const TERRAIN_MARCH_SFX_CATEGORIES = [
  'march_grass',
  'march_forest',
  'march_stone',
  'march_water',
  'march_cobble'
];

export function getTerrainMarchSfxCategory(bgKey) {
  if (bgKey === 'forest') return 'march_forest';
  if (bgKey === 'mountain_gold' || bgKey === 'mountain_plain') return 'march_stone';
  if (bgKey === 'water') return 'march_water';
  if (bgKey === 'settlement') return 'march_cobble';
  return 'march_grass';
}

export function getCombatSfxVariants(category) {
  return TERRAIN_MARCH_SFX_CATEGORIES.includes(category) ? [1, 2, 3] : [1, 2];
}

export function getCombatSfxFilename(category, variant = 1) {
  const variants = getCombatSfxVariants(category);
  const v = variants.includes(variant) ? variant : 1;
  return `sfx_combat_${category}_${v}.mp3`;
}

export const unitAudio = new UnitAudioManager();
