// On-Map Battle VFX & Procedural Tween Controller (REQ-013, DEC-014, CRIT-015)
// Consumes decoupled CombatResult payloads; supports instant click-to-fast-forward.

export class VfxManager {
  constructor() {
    this.activeMove = null;
    this.activeMultiMoves = [];
    this.activeMultiMoveResolve = null;
    this.activeCombat = null;
    this.particles = [];
    this.floatingTexts = [];
    this.slashes = [];
    this.screenShake = 0;
    this.playbackPositions = new Map();
    this.playbackHiddenUnitIds = new Set();
    this.playbackPendingGhosts = new Map();
    this.playbackHpOverrides = new Map();
  }

  _entityKey(id, isBuilding = false) {
    return `${isBuilding ? 'b' : 'u'}:${id}`;
  }

  setPlaybackPosition(unitId, x, y) {
    this.playbackPositions.set(unitId, { x, y });
  }

  getPlaybackPosition(unitId) {
    return this.playbackPositions.get(unitId) || null;
  }

  hideUnitDuringPlayback(unitId) {
    this.playbackHiddenUnitIds.add(unitId);
  }

  isHiddenDuringPlayback(unitId) {
    return this.playbackHiddenUnitIds.has(unitId);
  }

  addPlaybackGhost(entity, isBuilding = false) {
    if (!entity) return;
    const key = this._entityKey(entity.id, isBuilding);
    this.playbackPendingGhosts.set(key, {
      ...entity,
      isBuilding: Boolean(isBuilding)
    });
  }

  removePlaybackGhost(id, isBuilding = false) {
    this.playbackPendingGhosts.delete(this._entityKey(id, isBuilding));
  }

  getPlaybackGhosts() {
    return [...this.playbackPendingGhosts.values()];
  }

  setPlaybackHp(id, hp, isBuilding = false) {
    this.playbackHpOverrides.set(this._entityKey(id, isBuilding), hp);
  }

  getPlaybackHp(id, isBuilding = false) {
    return this.playbackHpOverrides.get(this._entityKey(id, isBuilding));
  }

  applyCombatPlaybackResult(result) {
    if (!result) return;
    const defIsBldg = Boolean(result.isBuilding);
    if (result.defenderDestroyed) {
      this.removePlaybackGhost(result.defenderId, defIsBldg);
      this.playbackHpOverrides.delete(this._entityKey(result.defenderId, defIsBldg));
    } else if (this.playbackHpOverrides.has(this._entityKey(result.defenderId, defIsBldg))) {
      this.setPlaybackHp(result.defenderId, result.defenderEndHp, defIsBldg);
    }

    if (!result.isTower) {
      if (result.attackerDestroyed) {
        this.removePlaybackGhost(result.attackerId, false);
        this.playbackHpOverrides.delete(this._entityKey(result.attackerId, false));
      } else if (this.playbackHpOverrides.has(this._entityKey(result.attackerId, false))) {
        this.setPlaybackHp(result.attackerId, result.attackerEndHp, false);
      }
    }
  }

  clearPlaybackOverrides() {
    this.playbackPositions.clear();
    this.playbackHiddenUnitIds.clear();
    this.playbackPendingGhosts.clear();
    this.playbackHpOverrides.clear();
  }

  get isBusy() {
    return Boolean(this.activeMove || this.activeMultiMoves.length > 0 || this.activeCombat);
  }

  skipActive() {
    if (this.activeMove) {
      const m = this.activeMove;
      if (this.playbackPositions.has(m.unitId) && m.path && m.path.length > 0) {
        const last = m.path[m.path.length - 1];
        this.playbackPositions.set(m.unitId, { x: last[0], y: last[1] });
      }
      const done = m.resolve;
      this.activeMove = null;
      done();
    }
    if (this.activeMultiMoves.length > 0) {
      for (const m of this.activeMultiMoves) {
        if (this.playbackPositions.has(m.unitId) && m.path && m.path.length > 0) {
          const last = m.path[m.path.length - 1];
          this.playbackPositions.set(m.unitId, { x: last[0], y: last[1] });
        }
      }
      const done = this.activeMultiMoveResolve;
      this.activeMultiMoves = [];
      this.activeMultiMoveResolve = null;
      if (done) done();
    }
    if (this.activeCombat) {
      const c = this.activeCombat;
      if (!c.hit1Spawned) {
        this.addFloatingText(c.result.targetX, c.result.targetY, `-${c.result.damage}`, '#ef4444');
      }
      if (c.result.counterDamage > 0 && !c.hit2Spawned) {
        this.addFloatingText(c.result.fromX, c.result.fromY, `-${c.result.counterDamage}`, '#f97316');
      }
      this.applyCombatPlaybackResult(c.result);
      const done = c.resolve;
      this.activeCombat = null;
      this.screenShake = 0;
      done();
    }
  }

  addFloatingText(gridX, gridY, text, color = '#fde047', scale = 1) {
    this.floatingTexts.push({
      x: gridX + 0.5,
      y: gridY + 0.25,
      text,
      color,
      scale,
      age: 0,
      life: 950
    });
  }

  spawnBurst(gridX, gridY, kind = 'sparks') {
    const cx = gridX + 0.5;
    const cy = gridY + 0.5;
    if (kind === 'sparks') {
      for (let i = 0; i < 10; i++) {
        const a = (Math.PI * 2 * i) / 10 + Math.random() * 0.3;
        const spd = 0.7 + Math.random() * 1.1;
        this.particles.push({
          x: cx,
          y: cy,
          vx: Math.cos(a) * spd,
          vy: Math.sin(a) * spd,
          r: 3 + Math.random() * 2.5,
          color: i % 2 === 0 ? '#fef08a' : '#fb923c',
          age: 0,
          life: 320
        });
      }
    } else if (kind === 'dust') {
      for (let i = 0; i < 6; i++) {
        this.particles.push({
          x: cx + (Math.random() - 0.5) * 0.35,
          y: cy + 0.22 + (Math.random() - 0.5) * 0.15,
          vx: (Math.random() - 0.5) * 0.45,
          vy: -0.25 - Math.random() * 0.3,
          r: 6 + Math.random() * 5,
          color: 'rgba(214, 196, 156, 0.78)',
          age: 0,
          life: 420
        });
      }
    } else if (kind === 'death' || kind === 'rubble') {
      for (let i = 0; i < 14; i++) {
        const a = Math.random() * Math.PI * 2;
        const spd = 0.35 + Math.random() * 1.25;
        this.particles.push({
          x: cx + (Math.random() - 0.5) * 0.25,
          y: cy + (Math.random() - 0.5) * 0.25,
          vx: Math.cos(a) * spd,
          vy: Math.sin(a) * spd - 0.35,
          r: kind === 'rubble' ? 4 + Math.random() * 4 : 7 + Math.random() * 7,
          color: kind === 'rubble' ? (i % 2 ? '#94a3b8' : '#cbd5e1') : 'rgba(226, 232, 240, 0.85)',
          age: 0,
          life: 540
        });
      }
    }
  }

  playMove(unitId, path, { hasGate = false, ghostUnit = null } = {}) {
    if (!path || path.length < 2) return Promise.resolve();
    const stepMs = hasGate ? 185 : 115;
    const maxMs = hasGate ? 820 : 480;
    const minMs = hasGate ? 340 : 0;
    return new Promise(resolve => {
      this.activeMove = {
        unitId,
        path,
        ghostUnit,
        elapsed: 0,
        duration: Math.max(minMs, Math.min(maxMs, (path.length - 1) * stepMs)),
        resolve
      };
    });
  }

  playMultiMove(moveList) {
    const valid = (moveList || []).filter(m => m && m.path && m.path.length >= 2);
    if (valid.length === 0) return Promise.resolve();
    return new Promise(resolve => {
      this.activeMultiMoves = valid.map(m => {
        const stepMs = m.hasGate ? 185 : 115;
        const maxMs = m.hasGate ? 820 : 480;
        const minMs = m.hasGate ? 340 : 180;
        return {
          unitId: m.unitId,
          path: m.path,
          elapsed: 0,
          duration: Math.max(minMs, Math.min(maxMs, (m.path.length - 1) * stepMs))
        };
      });
      this.activeMultiMoveResolve = resolve;
    });
  }

  playCombat(result) {
    const isRanged = Boolean(result.projectileType);
    const hasCounter = result.counterDamage > 0;
    const hit1Time = isRanged ? 280 : 190;
    const endPhase1 = hit1Time + 260;
    const counterStrikeStart = endPhase1 + 120;
    const hit2Time = counterStrikeStart + 170;
    const totalDuration = hasCounter ? hit2Time + 260 : endPhase1 + (result.defenderDestroyed ? 160 : 40);

    return new Promise(resolve => {
      this.activeCombat = {
        result,
        isRanged,
        hasCounter,
        hit1Time,
        endPhase1,
        counterStrikeStart,
        hit2Time,
        totalDuration,
        elapsed: 0,
        chargeDustSpawned: false,
        hit1Spawned: false,
        hit2Spawned: false,
        resolve
      };
    });
  }

  update(dtMs) {
    // Update screen shake decay
    if (this.screenShake > 0) {
      this.screenShake = Math.max(0, this.screenShake - dtMs * 0.035);
    }

    // Update unit walk tween
    if (this.activeMove) {
      this.activeMove.elapsed += dtMs;
      if (this.activeMove.elapsed >= this.activeMove.duration) {
        const m = this.activeMove;
        if (this.playbackPositions.has(m.unitId) && m.path && m.path.length > 0) {
          const last = m.path[m.path.length - 1];
          this.playbackPositions.set(m.unitId, { x: last[0], y: last[1] });
        }
        const done = m.resolve;
        this.activeMove = null;
        done();
      }
    }

    // Update simultaneous Regiment march tweens
    if (this.activeMultiMoves.length > 0) {
      let allDone = true;
      for (const m of this.activeMultiMoves) {
        m.elapsed = Math.min(m.duration, m.elapsed + dtMs);
        if (m.elapsed < m.duration) allDone = false;
      }
      if (allDone) {
        for (const m of this.activeMultiMoves) {
          if (this.playbackPositions.has(m.unitId) && m.path && m.path.length > 0) {
            const last = m.path[m.path.length - 1];
            this.playbackPositions.set(m.unitId, { x: last[0], y: last[1] });
          }
        }
        const done = this.activeMultiMoveResolve;
        this.activeMultiMoves = [];
        this.activeMultiMoveResolve = null;
        if (done) done();
      }
    }

    // Update combat timeline
    if (this.activeCombat) {
      const c = this.activeCombat;
      const r = c.result;
      c.elapsed += dtMs;

      const isChargeUnit = ['cavalry', 'scout', 'ram'].includes(r.attackerType);
      if (!c.isRanged && isChargeUnit && !c.chargeDustSpawned && c.elapsed >= 40) {
        c.chargeDustSpawned = true;
        this.spawnBurst(r.fromX, r.fromY, 'dust');
      }

      if (!c.hit1Spawned && c.elapsed >= c.hit1Time) {
        c.hit1Spawned = true;
        this.screenShake =
          r.attackerUnitClass === 'siege' || r.attackerType === 'knight' || r.attackerType === 'axeman'
            ? 8
            : 5;
        this.addFloatingText(r.targetX, r.targetY, `-${r.damage}`, '#ef4444', 1.15);
        this.spawnBurst(r.targetX, r.targetY, r.isBuilding ? 'rubble' : 'sparks');

        if (!c.isRanged && !isChargeUnit) {
          this.slashes.push({
            x: r.targetX + 0.5,
            y: r.targetY + 0.48,
            angle: Math.atan2(r.targetY - r.fromY, r.targetX - r.fromX),
            age: 0,
            life: 210
          });
        }

        if (r.defenderDestroyed) {
          this.spawnBurst(r.targetX, r.targetY, r.isBuilding ? 'rubble' : 'death');
        }
      }

      if (c.hasCounter && !c.hit2Spawned && c.elapsed >= c.hit2Time) {
        c.hit2Spawned = true;
        this.screenShake = 5;
        this.addFloatingText(r.fromX, r.fromY, `-${r.counterDamage}`, '#fb923c', 1.05);
        this.spawnBurst(r.fromX, r.fromY, 'sparks');
        this.slashes.push({
          x: r.fromX + 0.5,
          y: r.fromY + 0.48,
          angle: Math.atan2(r.fromY - r.targetY, r.fromX - r.targetX),
          age: 0,
          life: 210
        });
        if (r.attackerDestroyed) {
          this.spawnBurst(r.fromX, r.fromY, 'death');
        }
      }

      if (c.elapsed >= c.totalDuration) {
        this.applyCombatPlaybackResult(c.result);
        const done = c.resolve;
        this.activeCombat = null;
        done();
      }
    }

    // Update particles, slashes & floating damage/harvest numbers
    const dtSec = dtMs / 1000;
    this.particles = this.particles.filter(p => {
      p.age += dtMs;
      p.x += p.vx * dtSec;
      p.y += p.vy * dtSec;
      return p.age < p.life;
    });

    this.slashes = this.slashes.filter(s => {
      s.age += dtMs;
      return s.age < s.life;
    });

    this.floatingTexts = this.floatingTexts.filter(ft => {
      ft.age += dtMs;
      ft.y -= 0.55 * dtSec;
      return ft.age < ft.life;
    });
  }

  /**
   * Returns visual transform overrides for a unit or building during active move/combat tweens.
   */
  getEntityTransform(id, isBuilding = false) {
    // 1. Walking path interpolation (single unit OR simultaneous Regiment march)
    const activeWalk =
      !isBuilding && this.activeMove && this.activeMove.unitId === id
        ? this.activeMove
        : !isBuilding && this.activeMultiMoves.length > 0
        ? this.activeMultiMoves.find(m => m.unitId === id)
        : null;
    if (activeWalk) {
      const m = activeWalk;
      const t = Math.min(1, m.elapsed / m.duration);
      const segs = m.path.length - 1;
      const pos = t * segs;
      const idx = Math.min(segs - 1, Math.floor(pos));
      const frac = pos - idx;
      const [x0, y0] = m.path[idx];
      const [x1, y1] = m.path[idx + 1];
      return {
        overrideX: x0 + (x1 - x0) * frac,
        overrideY: y0 + (y1 - y0) * frac,
        hopY: -Math.abs(Math.sin(pos * Math.PI)) * 0.1,
        rot: 0,
        flash: 0,
        alpha: 1,
        scale: 1,
        overrideHp: this.getPlaybackHp(id, false)
      };
    }

    // 2. Combat lunge, recoil, hit flash, shake & death fade
    if (this.activeCombat) {
      const c = this.activeCombat;
      const r = c.result;

      // Attacker transform
      if (id === r.attackerId && Boolean(isBuilding) === Boolean(r.isTower)) {
        const dirX = Math.sign(r.targetX - r.fromX);
        const dirY = Math.sign(r.targetY - r.fromY);
        let offX = 0, offY = 0, rot = 0, flash = 0, alpha = 1, scale = 1;

        if (c.elapsed < c.endPhase1) {
          if (c.isRanged && !isBuilding) {
            // Slight backward recoil hop when releasing arrow / boulder
            const p = Math.min(1, c.elapsed / 220);
            const recoil = Math.sin(p * Math.PI) * 0.14;
            offX = -dirX * recoil;
            offY = -dirY * recoil - Math.sin(p * Math.PI) * 0.08;
          } else if (!c.isRanged) {
            // Wind-up pullback (0..55ms) -> fast directional lunge -> return
            if (c.elapsed < 55) {
              const p = c.elapsed / 55;
              offX = -dirX * 0.12 * p;
              offY = -dirY * 0.12 * p;
            } else if (c.elapsed < c.hit1Time) {
              const p = (c.elapsed - 55) / (c.hit1Time - 55);
              const reach = ['cavalry', 'scout', 'ram'].includes(r.attackerType) ? 0.52 : 0.42;
              offX = -dirX * 0.12 + dirX * (reach + 0.12) * p;
              offY = -dirY * 0.12 + dirY * (reach + 0.12) * p;
              rot = dirX * 0.16 * p;
            } else {
              const p = Math.min(1, (c.elapsed - c.hit1Time) / 180);
              const reach = ['cavalry', 'scout', 'ram'].includes(r.attackerType) ? 0.52 : 0.42;
              offX = dirX * reach * (1 - p);
              offY = dirY * reach * (1 - p);
              rot = dirX * 0.16 * (1 - p);
            }
          }
        }

        // Counterattack hit reaction on Attacker
        if (c.hasCounter && c.elapsed >= c.hit2Time) {
          const hitElapsed = c.elapsed - c.hit2Time;
          flash = Math.max(0, 1 - hitElapsed / 180);
          offX += Math.sin(hitElapsed * 0.12) * 0.1 * flash;
          if (r.attackerDestroyed) {
            const dp = Math.min(1, hitElapsed / 240);
            alpha = 1 - dp;
            scale = 1 - dp * 0.35;
            rot = -0.45 * dp;
          }
        }

        return {
          overrideX: r.fromX + offX,
          overrideY: r.fromY + offY,
          hopY: 0,
          rot,
          flash,
          alpha,
          scale,
          overrideHp: c.hit2Spawned ? r.attackerEndHp : r.attackerStartHp
        };
      }

      // Defender transform
      if (id === r.defenderId && Boolean(isBuilding) === Boolean(r.isBuilding)) {
        const dirX = Math.sign(r.fromX - r.targetX);
        const dirY = Math.sign(r.fromY - r.targetY);
        let offX = 0, offY = 0, rot = 0, flash = 0, alpha = 1, scale = 1;

        if (c.elapsed >= c.hit1Time && c.elapsed < c.hit1Time + 240) {
          const hitElapsed = c.elapsed - c.hit1Time;
          flash = Math.max(0, 1 - hitElapsed / 190);
          offX += Math.sin(hitElapsed * 0.13) * 0.11 * flash;
        }

        if (r.defenderDestroyed && c.elapsed >= c.hit1Time) {
          const dp = Math.min(1, (c.elapsed - c.hit1Time) / 260);
          alpha = 1 - dp;
          scale = 1 - dp * 0.32;
          rot = isBuilding ? 0 : 0.45 * dp;
        }

        // Survivor melee counterattack lunge
        if (c.hasCounter && c.elapsed >= c.counterStrikeStart && c.elapsed < c.hit2Time + 150) {
          if (c.elapsed < c.hit2Time) {
            const p = (c.elapsed - c.counterStrikeStart) / (c.hit2Time - c.counterStrikeStart);
            offX += dirX * 0.4 * p;
            offY += dirY * 0.4 * p;
            rot = dirX * 0.15 * p;
          } else {
            const p = Math.min(1, (c.elapsed - c.hit2Time) / 150);
            offX += dirX * 0.4 * (1 - p);
            offY += dirY * 0.4 * (1 - p);
            rot = dirX * 0.15 * (1 - p);
          }
        }

        return {
          overrideX: r.targetX + offX,
          overrideY: r.targetY + offY,
          hopY: 0,
          rot,
          flash,
          alpha,
          scale,
          overrideHp: c.hit1Spawned ? r.defenderEndHp : r.defenderStartHp
        };
      }
    }

    // 3. Held pre-move / post-step playback coordinates and pre-combat HP overrides
    const heldPos = !isBuilding && this.playbackPositions.has(id) ? this.playbackPositions.get(id) : null;
    const heldHp = this.getPlaybackHp(id, isBuilding);
    if (heldPos || heldHp !== undefined) {
      return {
        overrideX: heldPos ? heldPos.x : undefined,
        overrideY: heldPos ? heldPos.y : undefined,
        hopY: 0,
        rot: 0,
        flash: 0,
        alpha: 1,
        scale: 1,
        overrideHp: heldHp
      };
    }

    return null;
  }

  /**
   * Returns any destroyed entity that should still be rendered mid-death-animation.
   */
  getDyingGhosts() {
    const ghosts = [];
    if (this.activeMove && this.activeMove.ghostUnit) {
      ghosts.push(this.activeMove.ghostUnit);
    }
    if (!this.activeCombat) return ghosts;
    const r = this.activeCombat.result;
    if (r.defenderDestroyed) {
      ghosts.push({
        id: r.defenderId,
        isBuilding: r.isBuilding,
        type: r.defenderType,
        faction: r.defenderFaction,
        team: r.defenderTeam,
        x: r.targetX,
        y: r.targetY,
        hp: r.defenderStartHp,
        maxHp: r.defenderStartHp,
        facing: r.defenderTeam === 2 ? -1 : 1
      });
    }
    if (r.attackerDestroyed) {
      ghosts.push({
        id: r.attackerId,
        isBuilding: false,
        type: r.attackerType,
        faction: r.attackerFaction,
        team: r.attackerTeam,
        x: r.fromX,
        y: r.fromY,
        hp: r.attackerStartHp,
        maxHp: r.attackerStartHp,
        facing: r.attackerTeam === 2 ? -1 : 1
      });
    }
    return ghosts;
  }

  /**
   * Renders flying projectiles, melee slash crescents, dust/rubble particles, and floating numbers.
   */
  drawOverlays(ctx, tileSize) {
    const T = tileSize;

    // 1. Flying Arrow / Boulder Projectile
    if (this.activeCombat && this.activeCombat.isRanged && this.activeCombat.elapsed < this.activeCombat.hit1Time) {
      const c = this.activeCombat;
      const r = c.result;
      const t = Math.min(1, c.elapsed / c.hit1Time);
      const sx = (r.fromX + 0.5) * T;
      const sy = (r.fromY + 0.4) * T;
      const ex = (r.targetX + 0.5) * T;
      const ey = (r.targetY + 0.45) * T;

      const gx = sx + (ex - sx) * t;
      const groundY = sy + (ey - sy) * t;
      const arcHeight =
        (r.projectileType === 'boulder'
          ? 0.95
          : r.projectileType === 'bolt'
          ? 0.22
          : r.projectileType === 'stone'
          ? 0.55
          : 0.45) * T;
      const arcOffset = Math.sin(t * Math.PI) * arcHeight;
      const py = groundY - arcOffset;

      // Ground shadow under flying projectile
      ctx.fillStyle = 'rgba(15, 23, 42, 0.28)';
      ctx.beginPath();
      ctx.ellipse(
        gx,
        groundY + T * 0.18,
        r.projectileType === 'boulder' ? 9 : r.projectileType === 'stone' ? 5 : 6,
        3.5,
        0,
        0,
        Math.PI * 2
      );
      ctx.fill();

      if (r.projectileType === 'boulder' || r.projectileType === 'stone') {
        const rad = r.projectileType === 'boulder' ? T * 0.14 : T * 0.085;
        ctx.save();
        ctx.translate(gx, py);
        ctx.rotate(t * Math.PI * 3.5);
        ctx.fillStyle = r.projectileType === 'boulder' ? '#94a3b8' : '#a8a29e';
        ctx.strokeStyle = '#1e293b';
        ctx.lineWidth = r.projectileType === 'boulder' ? 2.5 : 2;
        ctx.beginPath();
        ctx.arc(0, 0, rad, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = '#e2e8f0';
        ctx.beginPath();
        ctx.arc(-rad * 0.3, -rad * 0.3, rad * 0.35, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      } else {
        // Arced feathered arrow or heavy iron-tipped ballista bolt aligned with flight tangent
        const dt = 0.03;
        const t2 = Math.min(1, t + dt);
        const nx = sx + (ex - sx) * t2;
        const ny = sy + (ey - sy) * t2 - Math.sin(t2 * Math.PI) * arcHeight;
        const angle = Math.atan2(ny - py, nx - gx);
        const isBolt = r.projectileType === 'bolt';

        ctx.save();
        ctx.translate(gx, py);
        ctx.rotate(angle);
        ctx.strokeStyle = isBolt ? '#451a03' : '#78350f';
        ctx.lineWidth = isBolt ? 4.5 : 3;
        ctx.beginPath();
        ctx.moveTo(-T * (isBolt ? 0.28 : 0.22), 0);
        ctx.lineTo(T * (isBolt ? 0.2 : 0.16), 0);
        ctx.stroke();
        // Steel tip
        ctx.fillStyle = isBolt ? '#cbd5e1' : '#f8fafc';
        ctx.strokeStyle = '#0f172a';
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.moveTo(T * (isBolt ? 0.29 : 0.23), 0);
        ctx.lineTo(T * (isBolt ? 0.12 : 0.1), isBolt ? -6.5 : -5);
        ctx.lineTo(T * (isBolt ? 0.12 : 0.1), isBolt ? 6.5 : 5);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
        // Fletching feathers
        ctx.strokeStyle = isBolt ? '#fde68a' : '#fef3c7';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(-T * (isBolt ? 0.2 : 0.16), 0);
        ctx.lineTo(-T * (isBolt ? 0.3 : 0.24), isBolt ? -5.5 : -4.5);
        ctx.moveTo(-T * (isBolt ? 0.2 : 0.16), 0);
        ctx.lineTo(-T * (isBolt ? 0.3 : 0.24), isBolt ? 5.5 : 4.5);
        ctx.stroke();
        ctx.restore();
      }
    }

    // 2. Melee Crescent Slash Arcs
    for (const s of this.slashes) {
      const p = s.age / s.life;
      ctx.save();
      ctx.translate(s.x * T, s.y * T);
      ctx.rotate(s.angle);
      ctx.globalAlpha = 1 - p;
      ctx.strokeStyle = '#fef08a';
      ctx.lineWidth = (1 - p * 0.5) * 6;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.arc(0, 0, T * (0.28 + p * 0.14), -Math.PI * 0.42, Math.PI * 0.42);
      ctx.stroke();
      ctx.restore();
    }

    // 3. Sparks, Dust & Rubble Particles
    for (const pt of this.particles) {
      const p = pt.age / pt.life;
      ctx.save();
      ctx.globalAlpha = Math.max(0, 1 - p);
      ctx.fillStyle = pt.color;
      ctx.beginPath();
      ctx.arc(pt.x * T, pt.y * T, pt.r * (1 - p * 0.3), 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    // 4. Floating Damage / Harvest / Heal Numbers
    for (const ft of this.floatingTexts) {
      const p = ft.age / ft.life;
      ctx.save();
      ctx.globalAlpha = p < 0.7 ? 1 : 1 - (p - 0.7) / 0.3;
      const fontSize = Math.round(T * 0.28 * (ft.scale || 1));
      ctx.font = `900 ${fontSize}px system-ui, sans-serif`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.lineWidth = 4;
      ctx.strokeStyle = '#0f172a';
      ctx.strokeText(ft.text, ft.x * T, ft.y * T);
      ctx.fillStyle = ft.color;
      ctx.fillText(ft.text, ft.x * T, ft.y * T);
      ctx.restore();
    }
  }
}
